#include "projects.hpp"

// === Set Pot === //
// --- Chooses the token that is divided by weight. Can only be set once --- //
ACTION projects::setpot(const name& token_contract, const symbol& token_symbol) {
   require_auth(get_self());
   check(is_account(token_contract), "Token contract account does not exist");

   ec::pool_t pools(get_self(), get_self().value);
   ec::pool p = pools.get_or_default();
   check(!p.token_contract, "🪙 The pot token is already set");
   p.token_contract = token_contract;
   p.token_symbol   = token_symbol;
   pools.set(p, get_self());
}//END setpot()

// === Add Project === //
ACTION projects::addproject(const name& owner, const string& title, const string& uri) {
   require_auth(owner);
   check(title.size() > 0 && title.size() <= 64, "📝 Title must be 1 to 64 bytes");
   check(uri.size() <= 256, "📝 Link must be 256 bytes or less");

   ec::pool_t pools(get_self(), get_self().value);
   projects_t projects(get_self(), get_self().value);
   const uint64_t next = projects.available_primary_key();
   projects.emplace(owner, [&](auto& row) {
      row.id     = next ? next : 1;
      row.owner  = owner;
      row.title  = title;
      row.uri    = uri;
      row.f.day  = ec::today();
      row.f.paid = pools.get_or_default().index;
   });
}//END addproject()

// === Set Project === //
// --- Updates the proposal or report link, or hands the project to a new owner --- //
ACTION projects::setproject(const uint32_t& id, const name& new_owner, const string& title, const string& uri) {
   projects_t projects(get_self(), get_self().value);
   auto itr = projects.require_find(id, "🔎 No such project");
   require_auth(itr->owner);
   check(is_account(new_owner), "New owner account does not exist");
   check(title.size() > 0 && title.size() <= 64, "📝 Title must be 1 to 64 bytes");
   check(uri.size() <= 256, "📝 Link must be 256 bytes or less");

   projects.modify(itr, itr->owner, [&](auto& row) {
      row.owner = new_owner;
      row.title = title;
      row.uri   = uri;
   });
}//END setproject()

// === Close Project === //
// --- Stops earning for good. What was already earned can still be collected --- //
ACTION projects::closeproject(const uint32_t& id) {
   projects_t projects(get_self(), get_self().value);
   auto itr = projects.require_find(id, "🔎 No such project");
   require_auth(itr->owner);
   check(itr->f.open, "🚪 Already closed");

   ec::pool_t pools(get_self(), get_self().value);
   ec::pool p = pools.get_or_default();
   projects.modify(itr, same_payer, [&](auto& row) {
      ec::settle(row.f, p, ec::today());
      row.f.open = false;
   });
   p.total -= itr->f.weight;
   pools.set(p, get_self());
}//END closeproject()

// === Support === //
// --- Sets a member's elective list: up to 144 weight, over up to 144 projects --- //
// - Each weight is 1 SUM per day. An empty list withdraws all support
ACTION projects::support(const name& member, const vector<ec::share>& shares) {
   require_auth(member);
   ec::check_shares(shares);
   ec::set_support<projects_t>(get_self(), member, &shares);
}//END support()

// === Resume === //
// --- Restarts the saved list after a pause --- //
ACTION projects::resume(const name& member) {
   require_auth(member);
   ec::set_support<projects_t>(get_self(), member, nullptr);
}//END resume()

// === Sync === //
// --- Pauses an inactive member's support. Anyone can call it --- //
ACTION projects::sync(const name& member) {
   ec::sync_support<projects_t>(get_self(), member);
}//END sync()

// === Credit === //
// --- Records social funds passed on by a leader or area --- //
ACTION projects::credit(const vector<credit_line>& lines) {
   require_auth(ec::COMMUNITY_ACCOUNT);

   projects_t projects(get_self(), get_self().value);
   for (const auto& line : lines) {
      auto itr = projects.require_find(line.id, "🔎 No such project");
      check(itr->f.open, "🚪 A project on this list is closed");
      projects.modify(itr, same_payer, [&](auto& row) {
         row.f.owed += line.sum;
         row.f.pot  += line.pot;
      });
   }
}//END credit()

// === Collect === //
// --- Pays a project everything it is owed, elective and social --- //
ACTION projects::collect(const uint32_t& id) {
   projects_t projects(get_self(), get_self().value);
   auto itr = projects.require_find(id, "🔎 No such project");
   require_auth(itr->owner);

   ec::pool_t pools(get_self(), get_self().value);
   const ec::pool p = pools.get_or_default();
   ec::flow f = itr->f;
   ec::settle(f, p, ec::today());

   const int64_t sum = f.owed > 0 ? f.owed : 0;
   const int64_t pot = f.pot;
   check(sum > 0 || pot > 0, "🌱 Nothing to collect yet");
   f.owed -= sum;
   f.pot   = 0;
   projects.modify(itr, same_payer, [&](auto& row) { row.f = f; });

   if (sum > 0) {
      sumtoken::mint_action(ec::TOKEN_ACCOUNT, { get_self(), "active"_n }).send(itr->owner, asset(sum, sumtoken::SUM));
   }
   if (pot > 0) {
      action(permission_level{get_self(), "active"_n}, p.token_contract, "transfer"_n,
             std::make_tuple(get_self(), itr->owner, asset(pot, p.token_symbol), string("Effective Collective project funding"))).send();
   }
}//END collect()

// === Pot Deposits === //
// --- Send the pot token with the memo "pot" to divide it by weight --- //
void projects::handle_transfer(const name& from, const name& to, const asset& quantity, const string& memo) {
   if (from == get_self() || to != get_self()) return;

   ec::pool_t pools(get_self(), get_self().value);
   ec::pool p = pools.get_or_default();
   check(get_first_receiver() == p.token_contract && quantity.symbol == p.token_symbol, "🪙 This token can't be used here");
   if (from == ec::COMMUNITY_ACCOUNT) return;   // Backs the lines in credit()

   check(memo == "pot", "🪙 Use the memo \"pot\" to fund all projects by weight");
   ec::deposit(p, quantity.amount);
   pools.set(p, get_self());
}//END handle_transfer()

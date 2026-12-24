#include "garden.hpp"
#include <algorithm>

static bool has(const vector<name>& list, const name& item) {
   return std::find(list.begin(), list.end(), item) != list.end();
}

// === Set Stewards === //
// --- Chooses who approves grants, and how many approvals one needs --- //
ACTION garden::setstewards(const vector<name>& stewards, const uint8_t& threshold) {
   require_auth(get_self());
   check(threshold >= 2 && threshold <= stewards.size(), "🌳 A grant needs at least two approvals");
   for (size_t i = 0; i < stewards.size(); ++i) {
      check(is_account(stewards[i]), "Steward account does not exist");
      check(i == 0 || stewards[i - 1] < stewards[i], "🌳 Stewards must be in ascending order, without repeats");
   }
   settings_t(get_self(), get_self().value).set(settings{ .stewards = stewards, .threshold = threshold }, get_self());
}//END setstewards()

// === Propose === //
// --- Proposes a payment, with the proposer's approval --- //
ACTION garden::propose(const name& steward, const name& to, const name& token_contract, const asset& quantity, const string& purpose) {
   require_auth(steward);
   require_steward(steward);
   check(is_account(to), "Recipient account does not exist");
   check(is_account(token_contract), "Token contract account does not exist");
   check(quantity.is_valid() && quantity.amount > 0, "must use a positive quantity");
   check(purpose.size() > 0 && purpose.size() <= 256, "📝 Purpose must be 1 to 256 bytes");

   counter_t counters(get_self(), get_self().value);
   counter c = counters.get_or_default();
   c.last++;
   counters.set(c, get_self());

   grants_t grants(get_self(), get_self().value);
   grants.emplace(steward, [&](auto& row) {
      row.id             = c.last;
      row.to             = to;
      row.token_contract = token_contract;
      row.quantity       = quantity;
      row.purpose        = purpose;
      row.approvals      = {steward};
   });
}//END propose()

// === Approve === //
// --- Adds an approval, and pays the grant when it has enough --- //
ACTION garden::approve(const name& steward, const uint64_t& id) {
   require_auth(steward);
   const settings c = require_steward(steward);

   grants_t grants(get_self(), get_self().value);
   auto itr = grants.require_find(id, "🔎 No such grant");
   check(!has(itr->approvals, steward), "🌳 You already approved this grant");

   // - Approvals from stewards who have since left don't count
   uint8_t count = 1;
   for (const auto& a : itr->approvals) count += has(c.stewards, a);
   if (count < c.threshold) {
      grants.modify(itr, steward, [&](auto& row) { row.approvals.push_back(steward); });
      return;
   }

   const grant g = *itr;
   grants.erase(itr);
   action(permission_level{get_self(), "active"_n}, g.token_contract, "transfer"_n,
          std::make_tuple(get_self(), g.to, g.quantity, g.purpose)).send();
}//END approve()

// === Cancel === //
// --- Withdraws a grant. For the steward who proposed it, or the contract itself --- //
ACTION garden::cancel(const name& steward, const uint64_t& id) {
   require_auth(steward);
   grants_t grants(get_self(), get_self().value);
   auto itr = grants.require_find(id, "🔎 No such grant");
   check(steward == itr->approvals[0] || steward == get_self(), "🌳 Only the proposer can cancel a grant");
   grants.erase(itr);
}//END cancel()

// === Set Plot === //
// --- Adds or updates a plot of land in the public registry --- //
ACTION garden::setplot(const uint64_t& id, const string& title, const string& uri, const uint64_t& square_meters) {
   require_auth(get_self());
   check(title.size() > 0 && title.size() <= 64, "📝 Title must be 1 to 64 bytes");
   check(uri.size() <= 256, "📝 Link must be 256 bytes or less");

   plots_t plots(get_self(), get_self().value);
   auto itr = plots.find(id);
   const auto save = [&](auto& row) {
      row.id            = id;
      row.title         = title;
      row.uri           = uri;
      row.square_meters = square_meters;
   };
   if (itr == plots.end()) plots.emplace(get_self(), save);
   else plots.modify(itr, same_payer, save);
}//END setplot()

// === Helpers === //

garden::settings garden::require_steward(const name& steward) {
   const settings c = settings_t(get_self(), get_self().value).get_or_default();
   check(has(c.stewards, steward), "🌳 Only stewards can do this");
   return c;
}//END require_steward()

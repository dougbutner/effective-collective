#include "sumtoken.hpp"

// === Create === //
// --- Registers SUM. Run once after deploying --- //
ACTION sumtoken::create() {
   require_auth(get_self());

   stats statstable(get_self(), SUM.code().raw());
   check(statstable.find(SUM.code().raw()) == statstable.end(), "∑ already exists");
   statstable.emplace(get_self(), [&](auto& row) {
      row.supply     = asset(0, SUM);
      row.max_supply = asset(asset::max_amount, SUM);   // Bounded by members x 432 per day, not by a cap
      row.issuer     = get_self();
   });
}//END create()

// === Claim === //
// --- Pays a member 144 SUM for each day since their last claim, up to 30 days --- //
// - Claiming also keeps the member's elective and social support active
ACTION sumtoken::claim(const name& member) {
   require_auth(member);
   check(verify::is_verified(member), "👤 Only verified members can claim");

   const uint32_t day = ec::today();
   uint32_t days = 1;

   claims_t claims(get_self(), get_self().value);
   auto itr = claims.find(member.value);
   if (itr == claims.end()) {
      claims.emplace(member, [&](auto& row) { row.member = member; row.last = day; });
   } else {
      days = day - itr->last;
      check(days > 0, "⏳ Already claimed today, come back tomorrow");
      const uint32_t missed = days > ec::ACTIVE_WINDOW ? days - ec::ACTIVE_WINDOW : 0;
      days -= missed;
      claims.modify(itr, same_payer, [&](auto& row) { row.last = day; row.missed += missed; });
   }

   const asset quantity(int64_t(days) * ec::SQUARE, SUM);
   add_supply(quantity);
   add_balance(member, quantity, member);
}//END claim()

// === Mint === //
// --- Creates the SUM a project has collected --- //
ACTION sumtoken::mint(const name& to, const asset& quantity) {
   require_auth(ec::PROJECTS_ACCOUNT);
   check_quantity(quantity);

   add_supply(quantity);
   add_balance(to, quantity, get_self());
}//END mint()

// === Burn === //
ACTION sumtoken::burn(const name& owner, const asset& quantity, const string& memo) {
   require_auth(owner);
   check_quantity(quantity);
   check(memo.size() <= 256, "memo has more than 256 bytes");

   sub_balance(owner, quantity);
   stats statstable(get_self(), SUM.code().raw());
   statstable.modify(statstable.get(SUM.code().raw()), same_payer, [&](auto& row) { row.supply -= quantity; });
}//END burn()

// === Transfer === //
ACTION sumtoken::transfer(const name& from, const name& to, const asset& quantity, const string& memo) {
   require_auth(from);
   check(from != to, "cannot transfer to self");
   check(is_account(to), "to account does not exist");
   check_quantity(quantity);
   check(memo.size() <= 256, "memo has more than 256 bytes");

   require_recipient(from);
   require_recipient(to);

   sub_balance(from, quantity);
   add_balance(to, quantity, has_auth(to) ? to : from);
}//END transfer()

// === Open === //
ACTION sumtoken::open(const name& owner, const symbol& symbol, const name& ram_payer) {
   require_auth(ram_payer);
   check(is_account(owner), "owner account does not exist");
   check(symbol == SUM, "symbol does not exist");

   accounts acnts(get_self(), owner.value);
   if (acnts.find(symbol.code().raw()) == acnts.end()) {
      acnts.emplace(ram_payer, [&](auto& row) { row.balance = asset(0, symbol); });
   }
}//END open()

// === Close === //
ACTION sumtoken::close(const name& owner, const symbol& symbol) {
   require_auth(owner);

   accounts acnts(get_self(), owner.value);
   auto itr = acnts.require_find(symbol.code().raw(), "Balance row already deleted or never existed");
   check(itr->balance.amount == 0, "Cannot close because the balance is not zero");
   acnts.erase(itr);
}//END close()

// === Helpers === //

void sumtoken::check_quantity(const asset& quantity) {
   check(quantity.symbol == SUM, "symbol precision mismatch");
   check(quantity.is_valid() && quantity.amount > 0, "must use a positive quantity");
}//END check_quantity()

void sumtoken::add_supply(const asset& value) {
   stats statstable(get_self(), SUM.code().raw());
   auto itr = statstable.require_find(SUM.code().raw(), "∑ is not created yet");
   check(value.amount <= itr->max_supply.amount - itr->supply.amount, "quantity exceeds available supply");
   statstable.modify(itr, same_payer, [&](auto& row) { row.supply += value; });
}//END add_supply()

void sumtoken::sub_balance(const name& owner, const asset& value) {
   accounts acnts(get_self(), owner.value);
   auto itr = acnts.require_find(value.symbol.code().raw(), "no balance object found");
   check(itr->balance.amount >= value.amount, "overdrawn balance");
   acnts.modify(itr, same_payer, [&](auto& row) { row.balance -= value; });
}//END sub_balance()

void sumtoken::add_balance(const name& owner, const asset& value, const name& ram_payer) {
   accounts acnts(get_self(), owner.value);
   auto itr = acnts.find(value.symbol.code().raw());
   if (itr == acnts.end()) {
      acnts.emplace(ram_payer, [&](auto& row) { row.balance = value; });
   } else {
      acnts.modify(itr, same_payer, [&](auto& row) { row.balance += value; });
   }
}//END add_balance()

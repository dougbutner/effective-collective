#include "verify.hpp"

// === Seed === //
// --- Verifies the founding members, who can then vouch for everyone else --- //
ACTION verify::seed(const vector<name>& accounts) {
   require_auth(get_self());

   members_t members(get_self(), get_self().value);
   for (const auto& account : accounts) {
      check(is_account(account), "👤 Account does not exist");
      members.emplace(get_self(), [&](auto& row) {
         row.account = account;
         row.status  = VERIFIED;
      });
   }
}//END seed()

// === Join === //
// --- Asks to become a member --- //
ACTION verify::join(const name& account, const bool& is_12_or_older) {
   require_auth(account);
   check(is_12_or_older, "🌱 Members must be 12 or older");

   members_t members(get_self(), get_self().value);
   check(members.find(account.value) == members.end(), "👤 This account already joined");
   members.emplace(account, [&](auto& row) { row.account = account; });
}//END join()

// === Vouch === //
// --- A verified member states they know the candidate, and that this is their only account --- //
ACTION verify::vouch(const name& voucher, const name& candidate) {
   require_auth(voucher);

   members_t members(get_self(), get_self().value);
   auto from = members.require_find(voucher.value, "👤 Only members can vouch");
   auto to   = members.require_find(candidate.value, "👤 The candidate needs to join first");

   // - One vouch per day slows down anyone building a ring of fake accounts
   const uint32_t day = ec::today();
   check(from->status == VERIFIED, "👤 Only verified members can vouch");
   check(from->strikes < MAX_STRIKES, "⚠️ Too many people you vouched for were revoked");
   check(from->vouched < day, "⏳ You can vouch once per day");
   check(to->status == PENDING, "👤 The candidate is not waiting for vouches");
   for (const auto& v : to->vouchers) check(v != voucher, "👤 You already vouched for this person");

   members.modify(from, same_payer, [&](auto& row) { row.vouched = day; });
   members.modify(to, voucher, [&](auto& row) {
      row.vouchers.push_back(voucher);
      if (row.vouchers.size() == VOUCHES_NEEDED) row.status = VERIFIED;
   });
}//END vouch()

// === Revoke === //
// --- Removes a duplicate or false account, and gives a strike to everyone who vouched for it --- //
ACTION verify::revoke(const name& account) {
   require_auth(get_self());

   members_t members(get_self(), get_self().value);
   auto itr = members.require_find(account.value, "👤 No such member");
   check(itr->status != REVOKED, "👤 Already revoked");

   for (const auto& v : itr->vouchers) {
      auto voucher = members.find(v.value);
      members.modify(voucher, same_payer, [&](auto& row) { if (row.strikes < MAX_STRIKES) row.strikes++; });
   }
   members.modify(itr, same_payer, [&](auto& row) { row.status = REVOKED; });
}//END revoke()

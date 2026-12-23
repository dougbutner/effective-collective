#pragma once

#include "flow.hpp"
#include "../sumtoken/sumtoken.hpp"
#include "../verify/verify.hpp"

namespace ec {

   // A member's standing support list, already resolved to recipients and weights
   struct supporter {
      eosio::name   member;
      bool          live;       // Counted in the recipients' weights
      uint32_t      missed;     // Inactive days already accounted for
      vector<share> shares;
      uint64_t primary_key()const { return member.value; }
   };

   using supporters_t = eosio::multi_index<"supporters"_n, supporter>;
   using pool_t       = eosio::singleton<"pool"_n, pool>;

   // --- Replace a member's list. Null restarts the saved list after a pause --- //
   template <typename Table>
   void set_support(const eosio::name& self, const eosio::name& member, const vector<share>* shares) {
      const auto activity = sumtoken::get_activity(member);
      eosio::check(activity.active, "⏳ Claim your ∑ first, support follows active members");
      eosio::check(verify::is_verified(member), "👤 Only verified members can support");

      supporters_t supporters(self, self.value);
      auto itr = supporters.find(member.value);
      const bool found = itr != supporters.end();
      const bool live  = found && itr->live;
      if (!shares) eosio::check(found && !live, "▶️ There is no paused support to resume");

      const vector<share> none;
      Table  table(self, self.value);
      pool_t pools(self, self.value);
      pool   p = pools.get_or_default();
      retarget(table, p, live ? itr->shares : none, shares ? *shares : itr->shares, live ? activity.missed - itr->missed : 0);
      pools.set(p, self);

      const auto save = [&](auto& row) {
         row.member = member;
         row.live   = true;
         row.missed = activity.missed;
         if (shares) row.shares = *shares;
      };
      if (found) supporters.modify(itr, member, save);
      else supporters.emplace(member, save);
   }

   // --- Take back what flowed while a member was inactive, and pause them if they still are --- //
   // - Anyone can call this. Being late loses nothing, the exact days are deducted
   template <typename Table>
   void sync_support(const eosio::name& self, const eosio::name& member) {
      supporters_t supporters(self, self.value);
      auto itr = supporters.require_find(member.value, "🔎 This member supports nothing");
      eosio::check(itr->live, "⏸️ Support is already paused");

      const auto     activity = sumtoken::get_activity(member);
      const bool     live     = activity.active && verify::is_verified(member);
      const uint32_t missed   = activity.missed - itr->missed;
      eosio::check(!live || missed > 0, "✅ Already in sync");

      const vector<share> none;
      Table  table(self, self.value);
      pool_t pools(self, self.value);
      pool   p = pools.get_or_default();
      retarget(table, p, itr->shares, live ? itr->shares : none, missed);
      pools.set(p, self);

      supporters.modify(itr, eosio::same_payer, [&](auto& row) {
         row.live   = live;
         row.missed = activity.missed;
      });
   }

}

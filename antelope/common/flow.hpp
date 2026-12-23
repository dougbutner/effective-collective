#pragma once

#include <eosio/asset.hpp>
#include <eosio/eosio.hpp>
#include <eosio/singleton.hpp>
#include <vector>
#include "config.hpp"

/*/
  --- Claimable flow funding ---

  Support is stored as a weight on the recipient, never as a stream of transfers.
  Each recipient works out what it is owed when it collects, so the cost is the
  same for one supporter or one million, and nothing runs daily.

  A weight pays out in two ways:
    1. Minting: 1 weight = 1 new SUM per day (when EC_MINTS is 1).
    2. Pot: any token deposited in the pot is divided by weight.
/*/

namespace ec {

   using std::vector;

   static constexpr uint8_t INDEX_SHIFT = 32;   // Fixed-point bits of the pot index

   // One line of a support list
   struct share {
      uint32_t id;         // Project or node
      uint8_t  weight;     // Out of 144
   };

   // What a recipient has been given and has not collected
   struct flow {
      uint32_t  weight = 0;       // Sum of all supporters' weights
      uint32_t  day    = 0;       // Last day SUM was settled
      int64_t   owed   = 0;       // Uncollected SUM. Below zero after late syncs, repaid by later flow
      int64_t   pot    = 0;       // Uncollected pot tokens
      uint128_t paid   = 0;       // Pot index already settled
      bool      open   = true;    // Closed flows stop earning
   };

   // Totals for the pot, one per contract
   struct pool {
      eosio::name   token_contract;
      eosio::symbol token_symbol;
      uint64_t      total = 0;    // Weight of all open flows
      uint128_t     index = 0;    // Pot tokens per unit of weight, all time, fixed-point
   };

   // --- Bring a flow up to date --- //
   inline void settle(flow& f, const pool& p, const uint32_t& day) {
      if (!f.open) return;
      if (MINTS) f.owed += int64_t(f.weight) * (day - f.day);
      f.pot += int64_t((p.index - f.paid) * f.weight >> INDEX_SHIFT);
      f.day  = day;
      f.paid = p.index;
   }

   // --- Divide a deposit between all open flows --- //
   inline void deposit(pool& p, const int64_t& amount) {
      eosio::check(p.total > 0, "🪴 Nothing has support yet, so the pot can't be divided");
      p.index += (uint128_t(amount) << INDEX_SHIFT) / p.total;
   }

   // --- Ids ascending (no duplicates), no empty lines. Returns the total weight --- //
   inline uint32_t check_shares(const vector<share>& shares) {
      uint32_t total = 0;
      uint32_t last  = 0;
      for (const auto& s : shares) {
         eosio::check(s.id > last, "📋 List ids must be ascending, without repeats");
         eosio::check(s.weight > 0, "📋 Every line needs a weight");
         last   = s.id;
         total += s.weight;
      }
      eosio::check(total <= SQUARE, "📋 A list can't weigh more than 144");
      return total;
   }

   // --- Move a supporter from one list to another --- //
   // - Both lists are sorted, so one pass finds the differences and unchanged lines cost nothing
   // - missed: days the supporter was inactive while still counted, taken back from each recipient
   template <typename Table>
   void retarget(Table& table, pool& p, const vector<share>& before, const vector<share>& after, const uint32_t& missed) {
      const uint32_t day = today();
      auto b = before.begin();
      auto a = after.begin();

      while (b != before.end() || a != after.end()) {
         const bool use_b = b != before.end() && (a == after.end() || b->id <= a->id);
         const bool use_a = a != after.end() && (b == before.end() || a->id <= b->id);
         const uint32_t id       = use_b ? b->id : a->id;
         const uint32_t weight_b = use_b ? b->weight : 0;
         const uint32_t weight_a = use_a ? a->weight : 0;
         if (use_b) ++b;
         if (use_a) ++a;
         if (weight_a == weight_b && missed == 0) continue;

         auto itr = table.require_find(id, "🔎 No such recipient");
         eosio::check(itr->f.open || weight_a <= weight_b, "🚪 A recipient on this list is closed");
         table.modify(itr, eosio::same_payer, [&](auto& row) {
            if (row.f.open) {
               settle(row.f, p, day);
               if (MINTS) row.f.owed -= int64_t(missed) * weight_b;
               p.total = p.total + weight_a - weight_b;
            }
            row.f.weight = row.f.weight + weight_a - weight_b;
         });
      }
   }

}

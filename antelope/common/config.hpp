#pragma once

#include <eosio/eosio.hpp>
#include <eosio/system.hpp>

/*/
  Build-time settings shared by every Effective Collective contract.

  These are compiled in instead of stored in a table, so no action pays for a
  config read. Override any of them at build time, e.g.
    CDT_FLAGS='-DEC_TOKEN="mysumtoken11"' ./build.sh
/*/

// --- Accounts the contracts are deployed to --- //
#ifndef EC_TOKEN
#define EC_TOKEN "effectivesum"
#endif
#ifndef EC_VERIFY
#define EC_VERIFY "effectiveids"
#endif
#ifndef EC_PROJECTS
#define EC_PROJECTS "effectiveprj"
#endif
#ifndef EC_COMMUNITY
#define EC_COMMUNITY "effectivecom"
#endif

// --- 1: every unit of weight creates 1 SUM per day. 0: weights only divide the pot --- //
#ifndef EC_MINTS
#define EC_MINTS 1
#endif

namespace ec {

   static constexpr eosio::name TOKEN_ACCOUNT     = eosio::name(EC_TOKEN);
   static constexpr eosio::name VERIFY_ACCOUNT    = eosio::name(EC_VERIFY);
   static constexpr eosio::name PROJECTS_ACCOUNT  = eosio::name(EC_PROJECTS);
   static constexpr eosio::name COMMUNITY_ACCOUNT = eosio::name(EC_COMMUNITY);

   static constexpr bool     MINTS         = EC_MINTS;
   static constexpr uint32_t SQUARE        = 144;     // Daily SUM per wallet account, and total weight of a full list
   static constexpr uint32_t ACTIVE_WINDOW = 30;      // Days a claim keeps a member active, and the most days one claim can pay
   static constexpr uint32_t DAY_SECONDS   = 86400;

   // Days since the unix epoch, UTC
   inline uint32_t today() {
      return eosio::current_time_point().sec_since_epoch() / DAY_SECONDS;
   }

}

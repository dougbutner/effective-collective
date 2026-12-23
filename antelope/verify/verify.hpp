#pragma once

#include <eosio/eosio.hpp>
#include <vector>
#include "../common/config.hpp"

using namespace eosio;
using std::vector;

/*/
  One person, one account, by social verification.
  No name, birth date, government ID or biometric data is stored.
/*/

class [[eosio::contract("verify")]] verify : public contract {
   public:
      using contract::contract;

      ACTION seed(const vector<name>& accounts);
      ACTION join(const name& account, const bool& is_12_or_older);
      ACTION vouch(const name& voucher, const name& candidate);
      ACTION revoke(const name& account);

      using seed_action   = eosio::action_wrapper<"seed"_n, &verify::seed>;
      using join_action   = eosio::action_wrapper<"join"_n, &verify::join>;
      using vouch_action  = eosio::action_wrapper<"vouch"_n, &verify::vouch>;
      using revoke_action = eosio::action_wrapper<"revoke"_n, &verify::revoke>;

      static constexpr uint8_t VOUCHES_NEEDED = 3;   // Same as Tetra's social verification
      static constexpr uint8_t MAX_STRIKES    = 3;   // Revoked vouchees before a member can't vouch

      static constexpr uint8_t PENDING  = 0;
      static constexpr uint8_t VERIFIED = 1;
      static constexpr uint8_t REVOKED  = 2;

      TABLE member {
         name         account;
         uint8_t      status  = PENDING;
         uint8_t      strikes = 0;     // People this member vouched for who were later revoked
         uint32_t     vouched = 0;     // Day this member last vouched for someone
         vector<name> vouchers;        // Who vouched for this member
         uint64_t primary_key()const { return account.value; }
      };
      using members_t = eosio::multi_index<"members"_n, member>;

      static bool is_verified(const name& account) {
         members_t members(ec::VERIFY_ACCOUNT, ec::VERIFY_ACCOUNT.value);
         auto itr = members.find(account.value);
         return itr != members.end() && itr->status == VERIFIED;
      }
};

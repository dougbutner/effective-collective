#pragma once

#include <eosio/asset.hpp>
#include <eosio/eosio.hpp>
#include <string>
#include "../common/config.hpp"
#include "../verify/verify.hpp"

using namespace eosio;
using std::string;

/*/
  SUM (∑), the Effective Collective currency.

  Balances, transfer, open and close match eosio.token, so wallets and
  exchanges can use it as they are. One ∑ cannot be divided (precision 0).
/*/

class [[eosio::contract("sumtoken")]] sumtoken : public contract {
   public:
      using contract::contract;

      ACTION create();
      ACTION claim(const name& member);
      ACTION mint(const name& to, const asset& quantity);
      ACTION burn(const name& owner, const asset& quantity, const string& memo);
      ACTION transfer(const name& from, const name& to, const asset& quantity, const string& memo);
      ACTION open(const name& owner, const symbol& symbol, const name& ram_payer);
      ACTION close(const name& owner, const symbol& symbol);

      using create_action   = eosio::action_wrapper<"create"_n, &sumtoken::create>;
      using claim_action    = eosio::action_wrapper<"claim"_n, &sumtoken::claim>;
      using mint_action     = eosio::action_wrapper<"mint"_n, &sumtoken::mint>;
      using burn_action     = eosio::action_wrapper<"burn"_n, &sumtoken::burn>;
      using transfer_action = eosio::action_wrapper<"transfer"_n, &sumtoken::transfer>;
      using open_action     = eosio::action_wrapper<"open"_n, &sumtoken::open>;
      using close_action    = eosio::action_wrapper<"close"_n, &sumtoken::close>;

      static constexpr symbol SUM = symbol("SUM", 0);

      TABLE account {
         asset    balance;
         uint64_t primary_key()const { return balance.symbol.code().raw(); }
      };

      TABLE currency_stats {
         asset    supply;
         asset    max_supply;
         name     issuer;
         uint64_t primary_key()const { return supply.symbol.code().raw(); }
      };

      TABLE claimer {
         name     member;
         uint32_t last;           // Day of the last claim
         uint32_t missed = 0;     // Total days spent inactive before the last claim
         uint64_t primary_key()const { return member.value; }
      };

      using accounts = eosio::multi_index<"accounts"_n, account>;
      using stats    = eosio::multi_index<"stat"_n, currency_stats>;
      using claims_t = eosio::multi_index<"claims"_n, claimer>;

      struct activity {
         bool     active = false;   // Claimed within the window
         uint32_t missed = 0;       // Total inactive days, up to today
      };

      static activity get_activity(const name& member) {
         claims_t claims(ec::TOKEN_ACCOUNT, ec::TOKEN_ACCOUNT.value);
         auto itr = claims.find(member.value);
         if (itr == claims.end()) return {};
         const uint32_t day = ec::today();
         const uint32_t end = itr->last + ec::ACTIVE_WINDOW;
         return { day <= end, itr->missed + (day > end ? day - end : 0) };
      }

      static asset get_supply(const symbol_code& sym_code) {
         stats statstable(ec::TOKEN_ACCOUNT, sym_code.raw());
         return statstable.get(sym_code.raw(), "invalid supply symbol code 🤷").supply;
      }

      static asset get_balance(const name& owner, const symbol_code& sym_code) {
         accounts accountstable(ec::TOKEN_ACCOUNT, owner.value);
         return accountstable.get(sym_code.raw(), "no balance with specified symbol 🤷").balance;
      }

   private:
      void add_supply(const asset& value);
      void sub_balance(const name& owner, const asset& value);
      void add_balance(const name& owner, const asset& value, const name& ram_payer);
      void check_quantity(const asset& quantity);
};

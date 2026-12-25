#pragma once

#include <eosio/asset.hpp>
#include <eosio/eosio.hpp>
#include <eosio/singleton.hpp>

using namespace eosio;
using std::string;
using std::vector;

/*/
  Flow funding splitter

  Deploy this on the account that gets paid. Every payment it receives goes on to the recipients on
  its list, in exact percentages, inside the payment's own transaction.

  Shares are parts per million and always total 1,000,000. What rounding leaves, less than one
  smallest unit per recipient, goes to the last recipient, so nothing stays behind.
/*/
CONTRACT splitter : public contract {
   public:
      using contract::contract;

      static constexpr uint32_t WHOLE          = 1'000'000;  // 100%
      static constexpr size_t   MAX_RECIPIENTS = 50;
      static constexpr size_t   MAX_COINS      = 50;

      struct recipient {
         name     to;
         uint32_t share;  // Parts per million
         string   memo;   // For example the memo an exchange asks for. Empty: names the payer
      };

      struct coin {
         name        contract;
         symbol_code code;
      };

      // --- Who is paid. Replaces the whole list --- //
      ACTION setsplit(const vector<recipient>& recipients);

      // --- Split every coin, or only those listed. Neither pauses the splitter --- //
      ACTION setcoins(const bool& all, const vector<coin>& coins);

      // --- Divides coins this account already holds --- //
      ACTION split(const name& contract, const asset& quantity);

      // --- Deletes the settings and frees their RAM, before removing the contract --- //
      ACTION clear();

      // Takes no parameters, because NFT contracts also have a "transfer", with other data
      [[eosio::on_notify("*::transfer")]]
      void on_transfer();

   private:
      TABLE config {
         vector<recipient> recipients;
         bool              all = false;
         vector<coin>      coins;
      };
      typedef singleton<"config"_n, config> config_t;
      typedef multi_index<"config"_n, config> config_abi;  // Makes the table show up in the ABI

      // The standard token table, read from each token's own contract
      TABLE account {
         asset    balance;
         uint64_t primary_key() const { return balance.symbol.code().raw(); }
      };
      typedef multi_index<"accounts"_n, account> accounts_t;

      static bool is_chosen(const config& c, const name& contract, const symbol_code& code);
      void divide(const config& c, const name& contract, const asset& quantity, const string& memo);
};

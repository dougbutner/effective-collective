#pragma once

#include <eosio/asset.hpp>
#include <eosio/eosio.hpp>
#include <eosio/singleton.hpp>
#include <string>
#include <vector>

using namespace eosio;
using std::string;
using std::vector;

/*/
  The Garden Fund buys, conserves and regenerates land.

  It holds any token sent to it. Money leaves only through a grant that enough
  stewards approve, and every plot of land is listed on-chain.
  To receive daily support, register this account as a project.
/*/

class [[eosio::contract("garden")]] garden : public contract {
   public:
      using contract::contract;

      ACTION setstewards(const vector<name>& stewards, const uint8_t& threshold);
      ACTION propose(const name& steward, const name& to, const name& token_contract, const asset& quantity, const string& purpose);
      ACTION approve(const name& steward, const uint64_t& id);
      ACTION cancel(const name& steward, const uint64_t& id);
      ACTION setplot(const uint64_t& id, const string& title, const string& uri, const uint64_t& square_meters);

      using setstewards_action = eosio::action_wrapper<"setstewards"_n, &garden::setstewards>;
      using propose_action     = eosio::action_wrapper<"propose"_n, &garden::propose>;
      using approve_action     = eosio::action_wrapper<"approve"_n, &garden::approve>;
      using cancel_action      = eosio::action_wrapper<"cancel"_n, &garden::cancel>;
      using setplot_action     = eosio::action_wrapper<"setplot"_n, &garden::setplot>;

      TABLE settings {
         vector<name> stewards;
         uint8_t      threshold = 0;
      };

      TABLE grant {
         uint64_t     id;
         name         to;
         name         token_contract;
         asset        quantity;
         string       purpose;
         vector<name> approvals;      // The first is the steward who proposed it
         uint64_t primary_key()const { return id; }
      };

      TABLE plot {
         uint64_t id;
         string   title;
         string   uri;                // Boundaries, deed and reports, e.g. ipfs://
         uint64_t square_meters;
         uint64_t primary_key()const { return id; }
      };

      // The last grant's id. Ids are never used again, so an approval can't land on a newer grant
      TABLE counter { uint64_t last = 0; };

      using settings_t = eosio::singleton<"settings"_n, settings>;
      using counter_t = eosio::singleton<"counter"_n, counter>;
      using grants_t  = eosio::multi_index<"grants"_n, grant>;
      using plots_t   = eosio::multi_index<"plots"_n, plot>;

   private:
      settings require_steward(const name& steward);
};

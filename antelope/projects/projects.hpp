#pragma once

#include <eosio/asset.hpp>
#include <eosio/eosio.hpp>
#include <eosio/singleton.hpp>
#include <string>
#include <vector>
#include "../common/config.hpp"
#include "../common/flow.hpp"
#include "../common/support.hpp"
#include "../sumtoken/sumtoken.hpp"

using namespace eosio;
using std::string;
using std::vector;

/*/
  Public registry of projects, and the elective support members give them.
  Projects collect everything they are owed, from any number of supporters, in one action.
/*/

class [[eosio::contract("projects")]] projects : public contract {
   public:
      using contract::contract;

      // What a leader or area passes on to one project
      struct credit_line {
         uint32_t id;
         int64_t  sum;
         int64_t  pot;
      };

      ACTION setpot(const name& token_contract, const symbol& token_symbol);
      ACTION addproject(const name& owner, const string& title, const string& uri);
      ACTION setproject(const uint32_t& id, const name& new_owner, const string& title, const string& uri);
      ACTION closeproject(const uint32_t& id);
      ACTION support(const name& member, const vector<ec::share>& shares);
      ACTION resume(const name& member);
      ACTION sync(const name& member);
      ACTION credit(const vector<credit_line>& lines);
      ACTION collect(const uint32_t& id);

      [[eosio::on_notify("*::transfer")]]
      void handle_transfer(const name& from, const name& to, const asset& quantity, const string& memo);

      using setpot_action     = eosio::action_wrapper<"setpot"_n, &projects::setpot>;
      using addproject_action = eosio::action_wrapper<"addproject"_n, &projects::addproject>;
      using setproject_action = eosio::action_wrapper<"setproject"_n, &projects::setproject>;
      using closeproject_action = eosio::action_wrapper<"closeproject"_n, &projects::closeproject>;
      using support_action    = eosio::action_wrapper<"support"_n, &projects::support>;
      using resume_action     = eosio::action_wrapper<"resume"_n, &projects::resume>;
      using sync_action       = eosio::action_wrapper<"sync"_n, &projects::sync>;
      using credit_action     = eosio::action_wrapper<"credit"_n, &projects::credit>;
      using collect_action    = eosio::action_wrapper<"collect"_n, &projects::collect>;

      TABLE project {
         uint32_t id;
         name     owner;      // Receives the funds. Can be a multisig account
         string   title;
         string   uri;        // Proposal and reports, e.g. ipfs://
         ec::flow f;
         uint64_t primary_key()const { return id; }
      };

      // Rows live in common/support.hpp. Declared here so the ABI lists them
      TABLE supporter : ec::supporter {};
      TABLE pool : ec::pool {};
      using supporters_abi = eosio::multi_index<"supporters"_n, supporter>;
      using pool_abi       = eosio::singleton<"pool"_n, pool>;

      using projects_t = eosio::multi_index<"projects"_n, project>;
};

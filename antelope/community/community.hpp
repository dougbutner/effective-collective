#pragma once

#include <eosio/asset.hpp>
#include <eosio/eosio.hpp>
#include <eosio/singleton.hpp>
#include <string>
#include <vector>
#include "../common/config.hpp"
#include "../common/flow.hpp"
#include "../common/support.hpp"
#include "../projects/projects.hpp"

using namespace eosio;
using std::string;
using std::vector;

/*/
  Areas, leaders, and the social support members give them.

  A node is anything that can receive social support: an area itself, or a
  leader standing in that area. Every node has a public list of projects, and
  passes everything it receives on to that list. A node can never spend it.

  Levels: 0 community, 1 city, 2 county, 3 state, 4 nation, 5 world
/*/

class [[eosio::contract("community")]] community : public contract {
   public:
      using contract::contract;

      ACTION setpot();
      ACTION addworld(const name& chief, const string& title);
      ACTION addarea(const vector<name>& founders, const name& chief, const uint8_t& level, const uint32_t& parent, const string& title);
      ACTION addleader(const name& leader, const uint32_t& area);
      ACTION setowner(const uint32_t& id, const name& new_owner);
      ACTION setlist(const uint32_t& id, const vector<ec::share>& shares);
      ACTION support(const name& member, const vector<uint32_t>& nodes, const vector<uint8_t>& weights);
      ACTION resume(const name& member);
      ACTION sync(const name& member);
      ACTION route(const uint32_t& id);

      [[eosio::on_notify("*::transfer")]]
      void handle_transfer(const name& from, const name& to, const asset& quantity, const string& memo);

      using setpot_action    = eosio::action_wrapper<"setpot"_n, &community::setpot>;
      using addworld_action  = eosio::action_wrapper<"addworld"_n, &community::addworld>;
      using addarea_action   = eosio::action_wrapper<"addarea"_n, &community::addarea>;
      using addleader_action = eosio::action_wrapper<"addleader"_n, &community::addleader>;
      using setowner_action  = eosio::action_wrapper<"setowner"_n, &community::setowner>;
      using setlist_action   = eosio::action_wrapper<"setlist"_n, &community::setlist>;
      using support_action   = eosio::action_wrapper<"support"_n, &community::support>;
      using resume_action    = eosio::action_wrapper<"resume"_n, &community::resume>;
      using sync_action      = eosio::action_wrapper<"sync"_n, &community::sync>;
      using route_action     = eosio::action_wrapper<"route"_n, &community::route>;

      static constexpr uint8_t  LEVELS   = 6;
      static constexpr uint8_t  WORLD    = 5;    // Level of the world
      static constexpr uint32_t WORLD_ID = 1;    // Id of the world
      static constexpr uint8_t  FOUNDERS = 4;    // Verified members needed to open an area

      // Highest where people live: community, city, county, state, nation, world
      static constexpr uint8_t DEFAULT_WEIGHTS[LEVELS] = {48, 36, 24, 18, 12, 6};

      TABLE area {
         uint32_t id;         // Same id as the area's own node
         uint8_t  level;
         uint32_t parent;     // Can skip levels, for places without a county for example
         string   title;
         uint64_t primary_key()const { return id; }
      };

      TABLE node {
         uint32_t          id;
         uint32_t          area;
         name              owner;     // The leader, or for an area its chiefs' multisig account
         vector<ec::share> list;      // Projects, weights add up to 144
         ec::flow          f;
         uint64_t primary_key()const { return id; }
      };

      // Rows live in common/support.hpp. Declared here so the ABI lists them
      TABLE supporter : ec::supporter {};
      TABLE pool : ec::pool {};
      using supporters_abi = eosio::multi_index<"supporters"_n, supporter>;
      using pool_abi       = eosio::singleton<"pool"_n, pool>;

      using areas_t = eosio::multi_index<"areas"_n, area>;
      using nodes_t = eosio::multi_index<"nodes"_n, node>;

   private:
      uint32_t add_node(const name& payer, const name& owner, const uint32_t& area);
};

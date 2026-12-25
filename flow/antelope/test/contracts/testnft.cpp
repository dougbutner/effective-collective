// NFT contracts also have a "transfer", with item ids instead of an amount
#include <eosio/eosio.hpp>
using namespace eosio;

CONTRACT testnft : public contract {
   public:
      using contract::contract;

      ACTION transfer(name from, name to, std::vector<uint64_t> asset_ids, std::string memo) {
         require_auth(from);
         require_recipient(to);
      }
};

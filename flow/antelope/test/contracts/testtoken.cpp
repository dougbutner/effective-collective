// A plain token for the tests. Like the standard one, the sender pays for a recipient's new row
#include <eosio/asset.hpp>
#include <eosio/eosio.hpp>
using namespace eosio;

CONTRACT testtoken : public contract {
   public:
      using contract::contract;

      ACTION issue(name to, asset quantity) {
         require_auth(get_self());
         add(to, quantity, get_self());
      }

      ACTION transfer(name from, name to, asset quantity, std::string memo) {
         require_auth(from);
         check(is_account(to), "to account does not exist");
         require_recipient(from);
         require_recipient(to);
         accounts table(get_self(), from.value);
         const auto& row = table.get(quantity.symbol.code().raw(), "no balance");
         check(row.balance.amount >= quantity.amount, "overdrawn balance");
         table.modify(row, from, [&](auto& r) { r.balance -= quantity; });
         add(to, quantity, has_auth(to) ? to : from);
      }


   private:
      TABLE account {
         asset    balance;
         uint64_t primary_key() const { return balance.symbol.code().raw(); }
      };
      typedef multi_index<"accounts"_n, account> accounts;

      void add(name to, asset quantity, name payer) {
         accounts table(get_self(), to.value);
         auto itr = table.find(quantity.symbol.code().raw());
         if (itr == table.end()) table.emplace(payer, [&](auto& r) { r.balance = quantity; });
         else table.modify(itr, same_payer, [&](auto& r) { r.balance += quantity; });
      }
};

#include "splitter.hpp"

// === Set Split === //
ACTION splitter::setsplit(const vector<recipient>& recipients) {
   require_auth(get_self());
   check(recipients.size() > 0 && recipients.size() <= MAX_RECIPIENTS, "👥 List 1 to 50 recipients");

   uint64_t total = 0;
   for (size_t i = 0; i < recipients.size(); ++i) {
      const recipient& r = recipients[i];
      check(is_account(r.to), "🔎 There is no account " + r.to.to_string());
      check(r.to != get_self(), "🔁 This account can't pay itself");
      check(r.share > 0, "⚖️ Every share must be above zero");
      check(r.memo.size() <= 200, "📝 A memo has more than 200 bytes");
      for (size_t j = 0; j < i; ++j) check(recipients[j].to != r.to, "👥 " + r.to.to_string() + " is listed twice");
      total += r.share;
   }
   check(total == WHOLE, "⚖️ Shares must total 1000000, which is 100%");

   config_t table(get_self(), get_self().value);
   config c = table.get_or_default();
   c.recipients = recipients;
   table.set(c, get_self());
}//END setsplit()

// === Set Coins === //
ACTION splitter::setcoins(const bool& all, const vector<coin>& coins) {
   require_auth(get_self());
   check(coins.size() <= MAX_COINS, "🪙 List at most 50 coins");

   config_t table(get_self(), get_self().value);
   config c = table.get_or_default();
   c.all   = all;
   c.coins = coins;
   table.set(c, get_self());
}//END setcoins()

// === Split === //
ACTION splitter::split(const name& contract, const asset& quantity) {
   require_auth(get_self());
   check(quantity.is_valid() && quantity.amount > 0, "🪙 The amount must be above zero");

   const config c = config_t(get_self(), get_self().value).get_or_default();
   check(c.recipients.size() > 0, "👥 Set the recipients first");
   divide(c, contract, quantity, "");
}//END split()

// === Clear === //
ACTION splitter::clear() {
   require_auth(get_self());
   config_t(get_self(), get_self().value).remove();
}//END clear()

// === On Transfer === //
// --- Divides each payment as it arrives --- //
void splitter::on_transfer() {
   const size_t size = action_data_size();
   if (size < 33) return;  // Two names, an asset and an empty memo
   vector<char> data(size);
   read_action_data(data.data(), size);
   datastream<const char*> ds(data.data(), size);

   name from, to;
   ds >> from >> to;
   if (to != get_self() || from == get_self()) return;
   // The account's own money coming back, not a payment
   if (from == "eosio.stake"_n || from == "eosio.ram"_n || from == "eosio.rex"_n || from == "eosio.names"_n
       || from == "eosio"_n || from == "core.vaulta"_n) return;

   const config c = config_t(get_self(), get_self().value).get_or_default();
   if (c.recipients.empty()) return;

   int64_t  amount;
   uint64_t raw;
   ds >> amount >> raw;
   const symbol sym(raw);
   const name contract = get_first_receiver();
   if (!sym.is_valid() || amount <= 0 || !is_chosen(c, contract, sym.code())) return;

   // An NFT, or anything else that isn't a token, has no matching balance here
   accounts_t accounts(contract, get_self().value);
   const auto itr = accounts.find(sym.code().raw());
   if (itr == accounts.end() || itr->balance.symbol != sym || itr->balance.amount < amount) return;

   divide(c, contract, asset(amount, sym), from.to_string());
}//END on_transfer()

bool splitter::is_chosen(const config& c, const name& contract, const symbol_code& code) {
   if (c.all) return true;
   for (const auto& coin : c.coins) if (coin.contract == contract && coin.code == code) return true;
   return false;
}

void splitter::divide(const config& c, const name& contract, const asset& quantity, const string& payer) {
   const permission_level self{get_self(), "active"_n};
   int64_t left = quantity.amount;
   for (size_t i = 0; i < c.recipients.size(); ++i) {
      const recipient& r = c.recipients[i];
      const bool last = i + 1 == c.recipients.size();
      const int64_t part = last ? left : int64_t(int128_t(quantity.amount) * r.share / WHOLE);
      if (part == 0) continue;
      left -= part;
      const string memo = r.memo.size() ? r.memo : payer.size() ? "Flow split, paid by " + payer : "Flow split";
      action(self, contract, "transfer"_n, std::make_tuple(get_self(), r.to, asset(part, quantity.symbol), memo)).send();
   }
}

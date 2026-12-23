#include "community.hpp"

// === Set Pot === //
// --- Uses the same pot token as the projects contract --- //
ACTION community::setpot() {
   require_auth(get_self());

   ec::pool_t source(ec::PROJECTS_ACCOUNT, ec::PROJECTS_ACCOUNT.value);
   const ec::pool from = source.get_or_default();
   check(bool(from.token_contract), "🪙 Set the pot token on the projects contract first");

   ec::pool_t pools(get_self(), get_self().value);
   ec::pool p = pools.get_or_default();
   p.token_contract = from.token_contract;
   p.token_symbol   = from.token_symbol;
   pools.set(p, get_self());
}//END setpot()

// === Add World === //
// --- Creates the top area, which catches all support without a lower level. Run once --- //
ACTION community::addworld(const name& chief, const string& title) {
   require_auth(get_self());
   check(is_account(chief), "Chief account does not exist");

   areas_t areas(get_self(), get_self().value);
   check(areas.begin() == areas.end(), "🌍 The world already exists");
   areas.emplace(get_self(), [&](auto& row) {
      row.id     = WORLD_ID;
      row.level  = WORLD;
      row.parent = 0;
      row.title  = title;
   });
   add_node(get_self(), chief, WORLD_ID);
}//END addworld()

// === Add Area === //
// --- Four verified members open a community, city, county, state or nation --- //
ACTION community::addarea(const vector<name>& founders, const name& chief, const uint8_t& level, const uint32_t& parent, const string& title) {
   check(founders.size() == FOUNDERS, "🧭 An area needs four founders");
   name last;
   for (const auto& founder : founders) {
      check(last < founder, "🧭 Founders must be four different members, in ascending order");
      require_auth(founder);
      check(verify::is_verified(founder), "👤 Every founder must be verified");
      last = founder;
   }
   check(is_account(chief), "Chief account does not exist");
   check(title.size() > 0 && title.size() <= 64, "📝 Title must be 1 to 64 bytes");

   areas_t areas(get_self(), get_self().value);
   check(level < areas.get(parent, "🔎 No such parent area").level, "🧭 The parent must be a higher level");
   const uint32_t id = add_node(founders[0], chief, 0);
   areas.emplace(founders[0], [&](auto& row) {
      row.id     = id;
      row.level  = level;
      row.parent = parent;
      row.title  = title;
   });
}//END addarea()

// === Add Leader === //
// --- A verified member stands as a leader in an area --- //
ACTION community::addleader(const name& leader, const uint32_t& area) {
   require_auth(leader);
   check(verify::is_verified(leader), "👤 Only verified members can lead");

   areas_t areas(get_self(), get_self().value);
   areas.get(area, "🔎 No such area");
   add_node(leader, leader, area);
}//END addleader()

// === Set Owner === //
// --- Hands a node over, for example to newly elected chiefs --- //
ACTION community::setowner(const uint32_t& id, const name& new_owner) {
   nodes_t nodes(get_self(), get_self().value);
   auto itr = nodes.require_find(id, "🔎 No such node");
   require_auth(itr->owner);
   check(is_account(new_owner), "New owner account does not exist");
   nodes.modify(itr, same_payer, [&](auto& row) { row.owner = new_owner; });
}//END setowner()

// === Set List === //
// --- Publishes the projects a node funds --- //
// - Anyone can route() before a change, so earlier support follows the earlier list
ACTION community::setlist(const uint32_t& id, const vector<ec::share>& shares) {
   nodes_t nodes(get_self(), get_self().value);
   auto itr = nodes.require_find(id, "🔎 No such node");
   require_auth(itr->owner);
   check(ec::check_shares(shares) == ec::SQUARE, "📋 The list must add up to 144");
   nodes.modify(itr, itr->owner, [&](auto& row) { row.list = shares; });
}//END setlist()

// === Support === //
// --- Sets where a member's social support goes --- //
// - nodes: six ids, community first and world last. 0 skips a level
// - weights: six weights adding up to 144, or empty for the default
// - The weight of a skipped level goes up to the next level that is set, and in the end to the world
ACTION community::support(const name& member, const vector<uint32_t>& nodes, const vector<uint8_t>& weights) {
   require_auth(member);
   check(nodes.size() == LEVELS, "🧭 Give one node per level, 0 to skip it");
   check(weights.empty() || weights.size() == LEVELS, "🧭 Give one weight per level, or none");

   areas_t areas(get_self(), get_self().value);
   nodes_t table(get_self(), get_self().value);

   vector<ec::share> shares;
   uint32_t total = 0;
   uint32_t carry = 0;     // Weight of skipped levels
   uint32_t place = 0;     // Lowest area checked so far
   for (uint8_t level = 0; level < LEVELS; ++level) {
      const uint8_t weight = weights.empty() ? DEFAULT_WEIGHTS[level] : weights[level];
      total += weight;
      carry += weight;

      const uint32_t id = nodes[level] ? nodes[level] : (level == WORLD ? WORLD_ID : 0);
      if (!id) continue;

      // - Areas must contain each other, so nobody supports two cities at once
      const uint32_t target = table.get(id, "🔎 No such node").area;
      if (!place) place = target;
      while (areas.get(place, "🔎 No such area").level < level) place = areas.get(place).parent;
      check(place == target && areas.get(place).level == level, "🧭 These areas are not inside each other");

      if (carry) shares.push_back({id, uint8_t(carry)});
      carry = 0;
   }
   check(total == ec::SQUARE, "🧭 The weights must add up to 144");

   // - Lists are stored by id. Six lines at most, so a plain insertion sort is cheapest
   for (size_t i = 1; i < shares.size(); ++i) {
      for (size_t j = i; j > 0 && shares[j].id < shares[j - 1].id; --j) std::swap(shares[j], shares[j - 1]);
   }
   ec::set_support<nodes_t>(get_self(), member, &shares);
}//END support()

// === Resume === //
// --- Restarts the saved choices after a pause --- //
ACTION community::resume(const name& member) {
   require_auth(member);
   ec::set_support<nodes_t>(get_self(), member, nullptr);
}//END resume()

// === Sync === //
// --- Pauses an inactive member's support. Anyone can call it --- //
ACTION community::sync(const name& member) {
   ec::sync_support<nodes_t>(get_self(), member);
}//END sync()

// === Route === //
// --- Passes everything a node received on to its projects. Anyone can call it --- //
ACTION community::route(const uint32_t& id) {
   nodes_t nodes(get_self(), get_self().value);
   auto itr = nodes.require_find(id, "🔎 No such node");
   check(!itr->list.empty(), "📋 This node has no project list yet");

   ec::pool_t pools(get_self(), get_self().value);
   const ec::pool p = pools.get_or_default();
   ec::flow f = itr->f;
   ec::settle(f, p, ec::today());

   // - Only whole multiples of 144 move, the rest waits, so nothing is lost to rounding
   const int64_t sum = f.owed > 0 ? f.owed / ec::SQUARE : 0;
   const int64_t pot = f.pot / ec::SQUARE;
   check(sum > 0 || pot > 0, "🌱 Nothing to route yet");
   f.owed -= sum * ec::SQUARE;
   f.pot  -= pot * ec::SQUARE;
   nodes.modify(itr, same_payer, [&](auto& row) { row.f = f; });

   vector<projects::credit_line> lines;
   lines.reserve(itr->list.size());
   for (const auto& s : itr->list) lines.push_back({s.id, sum * s.weight, pot * s.weight});
   projects::credit_action(ec::PROJECTS_ACCOUNT, { get_self(), "active"_n }).send(lines);
   if (pot > 0) {
      action(permission_level{get_self(), "active"_n}, p.token_contract, "transfer"_n,
             std::make_tuple(get_self(), ec::PROJECTS_ACCOUNT, asset(pot * ec::SQUARE, p.token_symbol), string("route"))).send();
   }
}//END route()

// === Pot Deposits === //
// --- Send the pot token with the memo "pot" to divide it by social weight --- //
void community::handle_transfer(const name& from, const name& to, const asset& quantity, const string& memo) {
   if (from == get_self() || to != get_self()) return;

   ec::pool_t pools(get_self(), get_self().value);
   ec::pool p = pools.get_or_default();
   check(get_first_receiver() == p.token_contract && quantity.symbol == p.token_symbol, "🪙 This token can't be used here");
   check(memo == "pot", "🪙 Use the memo \"pot\" to fund all areas by weight");
   ec::deposit(p, quantity.amount);
   pools.set(p, get_self());
}//END handle_transfer()

// === Helpers === //

// - area 0 makes the node an area of its own
uint32_t community::add_node(const name& payer, const name& owner, const uint32_t& area) {
   ec::pool_t pools(get_self(), get_self().value);
   nodes_t nodes(get_self(), get_self().value);
   const uint64_t next = nodes.available_primary_key();
   const uint32_t id   = next ? next : WORLD_ID;
   nodes.emplace(payer, [&](auto& row) {
      row.id     = id;
      row.area   = area ? area : id;
      row.owner  = owner;
      row.f.day  = ec::today();
      row.f.paid = pools.get_or_default().index;
   });
   return id;
}//END add_node()

// Token Radar model.
//
// The question this answers: if a protocol that records no token today
// launched one against the record in the snapshot, roughly what would the
// market say it is worth, and what should a farmer actually do about it?
//
// Implied value = TVL x category multiple x momentum x maturity x breadth.
//
// The category multiple is not a guess typed in by hand. It is read off the
// snapshot itself: for every protocol that already records a token with a
// market cap, take mcap / TVL, group by category, and use the median. A
// category with few traded comparables is shrunk toward the global median,
// so a thin sample cannot swing a valuation on its own. Momentum rewards a
// protocol whose TVL is still arriving, maturity rewards one that has run
// for a long time with no token (proven, and overdue), and breadth rewards
// distribution across chains. Everything is a pure function of the snapshot:
// same input bytes, same board bytes.

export interface Protocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: Protocol[];
  watchlist: string[];
}

export interface BoardRow {
  slug: string;
  name: string;
  rank: number;
  implied_value_usd: number;
  farm_steps: string[];
  category: string;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  age_days: number | null;
  watchlist: boolean;
  tier: string;
  multiple: number;
  momentum_factor: number;
  maturity_factor: number;
  breadth_factor: number;
  conviction: number;
  community_pool_scenario_usd: number;
}

export interface BoardMeta {
  as_of: string;
  floor_usd: number;
  universe: number;
  token_recorded: number;
  pre_token_candidates: number;
  watchlist_size: number;
  watchlist_covered: number;
  board_size: number;
  global_multiple: number;
  total_implied_usd: number;
  category_multiples: { category: string; multiple: number; comparables: number }[];
}

// Categories whose "protocol" is really a wrapper, a stake receipt, a bridge
// or an exchange balance sheet. A token for the wrapper is not a launch to
// farm; the underlying already trades. Same exclusion list the watchlist
// rule uses, applied to the whole board so the radar never ranks a receipt.
const WRAPPER_CATEGORIES = new Set([
  "Bridge",
  "Canonical Bridge",
  "Liquid Staking",
  "Liquid Restaking",
  "Restaked BTC",
  "CEX",
]);

const EXCHANGE_PREFIXES = [
  "binance",
  "coinbase",
  "bybit",
  "kraken",
  "bitget",
  "okx",
  "bitfinex",
  "gemini",
];

export function recordsToken(p: Protocol): boolean {
  return p.gecko_id !== null || p.symbol !== null;
}

// A board candidate records no token and is not a wrapped, staked or bridged
// product of one that already trades. Note the wording: the snapshot is
// DefiLlama's record, not proof, so this says "records no token", never
// "has no token".
export function isPreTokenCandidate(p: Protocol): boolean {
  if (recordsToken(p)) return false;
  if (p.category !== null && WRAPPER_CATEGORIES.has(p.category)) return false;
  if (/\b(wrapped|staked|staking)\b/i.test(p.name)) return false;
  if (/\s(v\d+(\.\d+)?|\d+\.\d+)$/i.test(p.name)) return false;
  const lower = p.name.toLowerCase();
  if (EXCHANGE_PREFIXES.some((prefix) => lower.startsWith(prefix))) return false;
  return true;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

function roundTo(value: number, places: number): number {
  const scale = 10 ** places;
  return Math.round(value * scale) / scale;
}

export interface MultipleTable {
  global: number;
  byCategory: Map<string, { multiple: number; comparables: number }>;
}

// Read the mcap/TVL multiple off protocols whose token already trades.
// Shrinkage: a category median from n comparables is blended with the global
// median in log space with a prior weight of 4, so 4 real comparables count
// as much as the prior and 20 mostly speak for themselves.
export function categoryMultiples(protocols: Protocol[]): MultipleTable {
  const ratiosByCategory = new Map<string, number[]>();
  const allRatios: number[] = [];
  for (const p of protocols) {
    if (!recordsToken(p)) continue;
    if (p.mcap_usd === null || p.mcap_usd <= 0 || p.tvl_usd <= 0) continue;
    const ratio = p.mcap_usd / p.tvl_usd;
    if (!Number.isFinite(ratio) || ratio <= 0) continue;
    allRatios.push(ratio);
    const key = p.category ?? "Uncategorised";
    const bucket = ratiosByCategory.get(key);
    if (bucket) bucket.push(ratio);
    else ratiosByCategory.set(key, [ratio]);
  }
  const global = allRatios.length > 0 ? median(allRatios) : 0.25;
  const byCategory = new Map<string, { multiple: number; comparables: number }>();
  const priorWeight = 4;
  for (const [category, ratios] of ratiosByCategory) {
    const own = median(ratios);
    const blended = Math.exp(
      (ratios.length * Math.log(own) + priorWeight * Math.log(global)) /
        (ratios.length + priorWeight),
    );
    byCategory.set(category, {
      multiple: clamp(blended, 0.02, 3),
      comparables: ratios.length,
    });
  }
  return { global: clamp(global, 0.02, 3), byCategory };
}

export function ageDays(listedAt: string | null, asOf: string): number | null {
  if (listedAt === null) return null;
  const start = Date.parse(listedAt + "T00:00:00Z");
  const end = Date.parse(asOf + "T00:00:00Z");
  if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
  const days = Math.floor((end - start) / 86400000);
  return days >= 0 ? days : null;
}

// Seven-day TVL change, squashed through tanh so one wild week (the snapshot
// has a +4,448% print) cannot dominate a valuation. Bounded to roughly
// 0.72x..1.42x; unreported change is neutral, not punished.
export function momentumFactor(change7d: number | null): number {
  if (change7d === null || !Number.isFinite(change7d)) return 1;
  return 1 + 0.42 * Math.tanh(change7d / 30);
}

// How long the protocol has run with no token recorded. A two-week-old
// protocol is unproven (0.85x); the factor rises toward 1.15x as the record
// lengthens, because surviving years without launching is exactly the setup
// a launch radar exists to catch. Unknown listing date sits slightly below
// neutral: no evidence either way.
export function maturityFactor(days: number | null): number {
  if (days === null) return 0.96;
  return 0.85 + 0.3 * (1 - Math.exp(-days / 540));
}

// Distribution: each extra chain is another user base a launch can reach,
// with sharply diminishing returns.
export function breadthFactor(chains: string[]): number {
  const count = Math.max(1, chains.length);
  return Math.min(1.12, 1 + 0.045 * Math.log(count));
}

export function tierOf(impliedUsd: number): string {
  if (impliedUsd >= 100_000_000) return "S";
  if (impliedUsd >= 25_000_000) return "A";
  if (impliedUsd >= 5_000_000) return "B";
  return "C";
}

// A 0..100 read on how hard to lean in, separate from raw implied value:
// mostly scale, then momentum, maturity and breadth. It sizes positions in
// the farm plans; it never reorders the board.
export function convictionScore(
  impliedUsd: number,
  momentum: number,
  maturity: number,
  breadth: number,
): number {
  const scale = clamp((Math.log10(Math.max(impliedUsd, 1)) - 6) / 3.3, 0, 1);
  const score =
    55 * scale +
    20 * clamp((momentum - 0.72) / 0.7, 0, 1) +
    15 * clamp((maturity - 0.85) / 0.3, 0, 1) +
    10 * clamp((breadth - 1) / 0.12, 0, 1);
  return Math.round(clamp(score, 0, 100));
}

interface Scored {
  protocol: Protocol;
  implied: number;
  multiple: number;
  momentum: number;
  maturity: number;
  breadth: number;
  age: number | null;
}

function scoreProtocol(p: Protocol, snapshot: Snapshot, table: MultipleTable): Scored {
  const category = p.category ?? "Uncategorised";
  const entry = table.byCategory.get(category);
  const multiple = entry ? entry.multiple : table.global;
  const momentum = momentumFactor(p.change_7d);
  const age = ageDays(p.listed_at, snapshot.as_of);
  const maturity = maturityFactor(age);
  const breadth = breadthFactor(p.chains);
  const implied = p.tvl_usd * multiple * momentum * maturity * breadth;
  return { protocol: p, implied, multiple, momentum, maturity, breadth, age };
}

// --- Farm plans -----------------------------------------------------------
// One playbook per category family. Every step names an action, a size, a
// cost or a clock. Sizes scale with the tier so the plan for a $500M implied
// launch does not read like the plan for a $6M one, and the gas note follows
// the chain the reader will actually pay on.

function gasNote(chain: string): string {
  const c = chain.toLowerCase();
  if (c === "ethereum") return "budget $5-$40 a transaction at typical gas and batch actions off-peak";
  if (c === "solana") return "fees run under $0.05 a transaction, so small weekly actions are cheap";
  if (c === "bitcoin") return "miner fees swing from $1-$20, so check the mempool before sending";
  if (c === "tron") return "fees are a few dollars without staked energy, near-free with it";
  return "fees usually land at $0.01-$0.50 a transaction, so cadence costs little";
}

function sizeBand(tier: string): string {
  if (tier === "S") return "$1,000-$5,000";
  if (tier === "A") return "$500-$2,500";
  if (tier === "B") return "$250-$1,000";
  return "$100-$500";
}

function coreAction(category: string, name: string, size: string): string {
  switch (category) {
    case "Dexs":
    case "Liquidity Manager":
      return `Provide ${size} of liquidity to ${name}'s deepest pool (the pair you would hold anyway), then make 2-3 real swaps a week through it; impermanent loss is the rent, so avoid pairs you would not hold spot.`;
    case "Lending":
    case "Collateral Markets":
    case "Uncollateralized Lending":
      return `Supply ${size} of a major asset on ${name}, borrow 20-30% against it, and keep health factor above 1.6; a supplied-and-borrowing wallet reads as a real user, a dust deposit does not.`;
    case "Risk Curators":
    case "Onchain Capital Allocator":
    case "Yield Aggregator":
    case "Yield":
    case "Leveraged Farming":
    case "Farm":
      return `Deposit ${size} into ${name}'s flagship vault and leave it compounding for 6-12 weeks; check weekly that the vault's allocations have not drifted into markets you would not touch directly.`;
    case "Derivatives":
    case "Interest Rate Derivatives":
      return `Open a real position on ${name} with ${size} of margin, sized so a normal week cannot liquidate you, and trade 2-4 times a week; volume and open interest are what derivatives launches reward, not idle deposits.`;
    case "Prediction Market":
      return `Trade real markets on ${name} with ${size} of bankroll, split across 5-10 markets you actually have a view on, and provide liquidity where spreads are wide; prediction-market launches reward volume and liquidity, and every position can go to zero, so size like it.`;
    case "Cross Chain Bridge":
      return `Bridge ${size} through ${name} in both directions over 4-8 weeks and use the destination chain when you land; bridge launches reward routed volume, but never bridge more than you can afford to have stuck if a route pauses.`;
    case "RWA":
      return `Mint or buy ${size} of ${name}'s tokenised asset and hold it in your own wallet, completing any KYC the issuer requires; RWA launches reward verified holders, and the paperwork takes 10-30 minutes once.`;
    case "CDP":
    case "CDP Manager":
    case "Dual-Token Stablecoin":
    case "Stablecoin Wrapper":
      return `Lock ${size} of collateral on ${name}, mint its stablecoin against it at a conservative ratio, and put the minted stable to work in a pool; minters who stay through a full market swing are the users a launch remembers.`;
    case "Basis Trading":
      return `Deposit ${size} into ${name}'s basis or delta-neutral vault and hold 6-12 weeks; read how it hedges first, because your return is funding minus the tail risk of the hedge failing.`;
    case "Chain":
      return `Bridge ${size} onto ${name} and use its native apps weekly: a swap, a lend, a mint. Chain launches reward wallets that were active across the ecosystem, not one bridge transaction.`;
    case "Restaking":
    case "Staking Pool":
      return `Stake ${size} through ${name} and keep it staked for 6-12 weeks, claiming and restaking rewards monthly; unstaking queues can take days, so never stake money with a deadline.`;
    case "Insurance":
      return `Buy a small cover policy on ${name} (even $20-$50 of premium) and, if the pool allows, underwrite with ${size}; both sides of an insurance market are scarce users a launch wants to keep.`;
    case "Crypto Card Issuer":
      return `Fund ${size} on ${name}, complete its verification, and spend through the card weekly for 6-12 weeks on purchases you would make anyway; card launches reward real spenders, and the cashback maths only works if the spend was already happening.`;
    case "OTC Marketplace":
      return `Post and fill real orders on ${name} with ${size} of inventory over 4-8 weeks, keeping spreads honest; marketplace launches reward makers who gave the book depth before there was a token paying for it.`;
    case "Payments":
      return `Route real payments through ${name}: fund ${size}, make several genuine transfers over 4-8 weeks, and keep the receiving wallet active; payment launches reward transaction history, not parked balances.`;
    case "Launchpad":
      return `Stake or commit ${size} on ${name} and join at least two launches properly rather than spraying dust across ten; allocation history is the asset here.`;
    case "Governance Incentives":
      return `Deposit ${size} into ${name}'s incentivised market and vote in every round for 6-12 weeks; governance activity is cheap, visible, and exactly what incentive protocols measure.`;
    case "Indexes":
      return `Buy ${size} of ${name}'s index token and hold 6-12 weeks, rebalancing only when the index does; a launch would reward the holders who gave the index its base.`;
    case "Token Locker":
      return `Lock ${size} through ${name} for the longest term you can honestly commit to; lock duration is the one signal that cannot be faked cheaply.`;
    case "CeDeFi":
      return `Fund ${size} on ${name}, complete its verification, and use the product weekly for 6-12 weeks; keep withdrawals tested monthly so you learn the exit before you need it.`;
    case "Anchor BTC":
    case "Decentralized BTC":
      return `Mint ${size} of ${name}'s bitcoin representation and use it in one lending or liquidity market; wrapped-bitcoin launches reward minters who gave the asset utility, not idle holders.`;
    default:
      return `Put ${size} to work in ${name}'s core product the way its own docs describe for a new user, then repeat the main action weekly for 6-12 weeks; genuine repeated use is the signal every launch snapshot looks for.`;
  }
}

export function farmPlan(p: Protocol, tier: string, watchlist: boolean): string[] {
  const chain = p.chains.length > 0 ? p.chains[0] : "its home chain";
  const size = sizeBand(tier);
  const category = p.category ?? "Uncategorised";
  const steps: string[] = [];
  steps.push(
    `Set up a fresh wallet for ${p.name} on ${chain}, fund it with the position size plus a gas reserve, and ${gasNote(chain)}. Fifteen minutes of setup now keeps this farm separate from your main funds.`,
  );
  steps.push(coreAction(category, p.name, size));
  if (p.chains.length > 1) {
    steps.push(
      `After 1-2 weeks, repeat a smaller version of the same action on a second chain ${p.name} supports (${p.chains.slice(1, 3).join(" or ")}); multi-chain users are rarer and usually weighted heavier than single-chain dust.`,
    );
  } else {
    steps.push(
      `After 1-2 weeks, add a second, different action inside ${p.name} (a second pool, vault or market) at half size; breadth inside one protocol beats one oversized deposit when snapshots are weighted.`,
    );
  }
  steps.push(
    `Keep a weekly cadence for 6-12 weeks: one genuine transaction, five minutes checking the position, and a note of what you did. Steady activity over months is the pattern retroactive rewards are built to find; a burst in one weekend is not.`,
  );
  steps.push(
    watchlist
      ? `${p.name} sits on the house watchlist (at or above the $50M floor, no token recorded), so check its official channels weekly for points, quests or a snapshot notice, and keep the position in place through any rumoured date rather than chasing after it.`
      : `${p.name} is below the watchlist floor, which is where early positioning is cheapest: check its official channels every two weeks for points or quests, and add size only if TVL keeps growing.`,
  );
  steps.push(
    `Risk rules: cap this farm at money you can afford to lose entirely, revoke token approvals monthly, and exit if TVL falls more than 30% in a week or an exploit is credibly reported. Keep a little gas in the wallet so a claim, if one comes, is never blocked.`,
  );
  return steps;
}

// --- Board assembly -------------------------------------------------------
// Candidates are every clean pre-token protocol, watchlist members included
// by construction and forced in even if a name filter would drop one. The
// board takes the top `limit` by implied value, but never at the cost of a
// watchlist row: watchlist first, then the best of the rest fills the board.
export function buildBoard(
  snapshot: Snapshot,
  limit = 200,
): { rows: BoardRow[]; meta: BoardMeta } {
  const table = categoryMultiples(snapshot.protocols);
  const watchlistSet = new Set(snapshot.watchlist);
  const bySlug = new Map(snapshot.protocols.map((p) => [p.slug, p]));

  const candidateSlugs = new Set<string>();
  for (const p of snapshot.protocols) {
    if (isPreTokenCandidate(p)) candidateSlugs.add(p.slug);
  }
  for (const slug of snapshot.watchlist) {
    if (bySlug.has(slug)) candidateSlugs.add(slug);
  }

  const scored: Scored[] = [];
  for (const slug of candidateSlugs) {
    const p = bySlug.get(slug);
    if (p) scored.push(scoreProtocol(p, snapshot, table));
  }

  // Stable order: implied value descending, slug ascending as the tie-break.
  // No clock, no randomness, so two runs write identical bytes.
  const byValue = (a: Scored, b: Scored): number => {
    if (b.implied !== a.implied) return b.implied - a.implied;
    return a.protocol.slug < b.protocol.slug ? -1 : 1;
  };
  scored.sort(byValue);

  const watchlistScored = scored.filter((s) => watchlistSet.has(s.protocol.slug));
  const rest = scored.filter((s) => !watchlistSet.has(s.protocol.slug));
  const chosen = [...watchlistScored, ...rest.slice(0, Math.max(0, limit - watchlistScored.length))];
  chosen.sort(byValue);

  const rows: BoardRow[] = chosen.map((s, index) => {
    const p = s.protocol;
    const implied = Math.max(1, Math.round(s.implied));
    const tier = tierOf(implied);
    const onWatchlist = watchlistSet.has(p.slug);
    return {
      slug: p.slug,
      name: p.name,
      rank: index + 1,
      implied_value_usd: implied,
      farm_steps: farmPlan(p, tier, onWatchlist),
      category: p.category ?? "Uncategorised",
      chains: [...p.chains],
      tvl_usd: p.tvl_usd,
      change_7d: p.change_7d,
      age_days: s.age,
      watchlist: onWatchlist,
      tier,
      multiple: roundTo(s.multiple, 4),
      momentum_factor: roundTo(s.momentum, 4),
      maturity_factor: roundTo(s.maturity, 4),
      breadth_factor: roundTo(s.breadth, 4),
      conviction: convictionScore(implied, s.momentum, s.maturity, s.breadth),
      // Scenario, not a promise: if a launch put 10% of supply in community
      // hands at this implied value, this is the pool farmers would split.
      community_pool_scenario_usd: Math.round(implied * 0.1),
    };
  });

  const categoryMultiplesList = [...table.byCategory.entries()]
    .map(([category, entry]) => ({
      category,
      multiple: roundTo(entry.multiple, 4),
      comparables: entry.comparables,
    }))
    .sort((a, b) => (a.category < b.category ? -1 : a.category > b.category ? 1 : 0));

  const meta: BoardMeta = {
    as_of: snapshot.as_of,
    floor_usd: snapshot.floor_usd,
    universe: snapshot.protocols.length,
    token_recorded: snapshot.protocols.filter(recordsToken).length,
    pre_token_candidates: candidateSlugs.size,
    watchlist_size: snapshot.watchlist.length,
    watchlist_covered: rows.filter((r) => r.watchlist).length,
    board_size: rows.length,
    global_multiple: roundTo(table.global, 4),
    total_implied_usd: rows.reduce((sum, r) => sum + r.implied_value_usd, 0),
    category_multiples: categoryMultiplesList,
  };

  return { rows, meta };
}

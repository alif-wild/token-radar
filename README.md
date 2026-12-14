# Token Radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01)
![rank](https://make.fun/badge/token-radar-01/alif-wild/token-radar/rank.svg)
![reward](https://make.fun/badge/token-radar-01/alif-wild/token-radar/reward.svg)

A pre-token protocol launch radar for the make.fun `token-radar-01` bounty.
It reads the sealed DefiLlama snapshot, finds the protocols that record no
token and are not wrapped, staked, bridged or exchange products of one that
already trades, ranks them by an implied launch value, and gives every row a
concrete farm plan: what to do, with how much, what it costs, and how long
to keep doing it.

## The model

```
implied value = TVL × category multiple × momentum × maturity × breadth
```

- **Category multiple** is read off the snapshot itself, not typed in by
  hand: for every protocol whose token already trades with a recorded market
  cap, take `mcap / TVL`, group by category, and use the median. A category
  with few traded comparables is shrunk toward the global median in log
  space (prior weight 4), so a thin sample cannot swing a valuation.
- **Momentum** squashes the 7-day TVL change through `tanh`, bounded to
  roughly 0.72×–1.42×, so one wild week cannot dominate a ranking.
  Unreported change is neutral.
- **Maturity** rises from 0.85× toward 1.15× with how long the protocol has
  run with no token recorded: surviving years without launching is exactly
  the setup a launch radar exists to catch.
- **Breadth** adds up to 1.12× for distribution across chains, with sharply
  diminishing returns.

The board covers the full house watchlist plus the best of the remaining
clean pre-token candidates below the $50M floor — the early ones the radar
exists to find — for about 200 rows. Protocols whose token already trades
never enter the board. “Records no token” is DefiLlama's record, not proof
that none exists, and an implied value is this entry's model claim, not a
prediction that a token will launch.

Every row also carries a conviction score (scale, momentum, maturity,
breadth) that sizes the farm plan, and a scenario figure: if a launch put
10% of supply in community hands at the implied value, the pool farmers
would split. Most protocols never launch; the plans say so and size
accordingly.

## Farm plans

One playbook per category family — liquidity provision for DEXes,
supply-and-borrow for lending, vault deposits for curators and allocators,
real volume for derivatives, mint-and-hold for RWA and CDPs, ecosystem
activity for chains — with position sizes scaled by tier, gas notes that
follow the chain the reader will actually pay on, a weekly cadence over
6–12 weeks, and explicit risk rules (caps, approval revocation, exit
triggers). The dashboard regenerates each plan from the row's category,
chains and tier with the same playbook, so page and board agree.

## Run it

Node 22.18 or later, standard library only, no network:

```sh
mkdir -p out
MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json
```

That writes `out/board.json`, `out/dashboard/` (the page plus its packed
`data.js`), `out/screenshots/`, and `out/dossier.json` via the vendored
`buildDossier`. Output is deterministic: same snapshot in, same bytes out,
with slug as the tie-break and no clock or randomness anywhere in scoring.

Open `out/dashboard/index.html` in a browser. The board is searchable and
filterable by category, chain, tier and watchlist, sortable by rank, TVL,
growth, age and conviction, and every row opens a detail view with the
value breakdown and farm plan. Views are deep-linkable, e.g.
`index.html?watchlist=1`, `index.html?category=Dexs&sort=change`,
`index.html?select=<slug>`, and `index.html?view=detail&select=<slug>` to
lead with one protocol's breakdown and farm plan.

## Layout

- `main.ts` — entrypoint: snapshot in, board + dashboard + dossier out
- `lib/model.ts` — candidate filter, multiples, factors, farm playbooks
- `dashboard/` — `index.html`, `app.css`, `app.js` (data packed by `main.ts`)
- `vendor/makefun-board.ts` — the kit's dossier library, byte for byte
- `screenshots/` — board, detail and filtered views of the dashboard

## Disclaimer

Nothing here is financial advice. Implied values are a model's claim about a
hypothetical launch, farm plans carry smart-contract, market and
eligibility risk, and most pre-token protocols will never issue a token.
Never farm with money you cannot afford to lose.

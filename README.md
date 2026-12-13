# Token Radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/alif-wild/token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/alif-wild/token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A token launch radar: it reads a sealed snapshot of every protocol DefiLlama tracks, finds the ones that record no token and are not a wrapped or staked product of a token that already trades, and ranks them by an implied value — priced the way a real analyst would, from the market's own multiples. The dashboard shows the ranked board, a detail view with the model's breakdown and a farm plan for each protocol, the live-token protocols set aside, and the calibration behind every multiple.

## How the model works

Implied value is a comparables valuation, computed only from the snapshot's own figures:

```
implied = round(tvl_usd x categoryMultiple x growthMult x maturityMult x chainMult)
```

- **categoryMultiple** — the median market-cap-per-TVL of the live-token protocols in the same category, shrunk toward the global median when the category has few live comparables, clamped to [0.02, 2.00].
- **growthMult** — `1 + clamp(change_7d, -50, 100) / 100 x 0.5`.
- **maturityMult** — `0.55 + 0.45 x (1 - exp(-age_days / 400))`: longer with no token means more pent-up value, saturating instead of growing without bound.
- **chainMult** — `1 + 0.02 x min(chains - 1, 10)`.

No protocol name is special-cased. The watchlist (40 protocols, $50M+ TVL, no token on record) is the floor; the board ranks every other rankable pre-token protocol too.

## Run it

```bash
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <path-to-snapshot.json>
```

This writes `board.json`, `data.js`, `dashboard/` and `screenshots/` to `out/`, plus `dossier.json`. Open `out/dashboard/index.html` in a browser to use the dashboard — it runs from static files with no network.

## Layout

- `main.ts` — the entrypoint: reads the snapshot, builds the board, writes the outputs.
- `lib/model.ts` — the comparables model, the rankable filter, and the farm plans.
- `vendor/makefun-board.ts` — make.fun's dossier library (copied from the kit).
- `dashboard/` — the static page: `index.html`, `app.css`, `app.js`.
- `screenshots.json` — the three screenshots (the board, a protocol's detail view, and a filtered view) as base64 PNG bytes. The GitHub connector this entry is pushed with carries text files only, so the images ride as text; `main.ts` decodes them byte for byte into `screenshots/` when it runs. They are the exact screenshots of the dashboard in this repository.

---

Built for the [Token Radar](https://make.fun/bounty/token-radar-01?ref=mwm80qb9) bounty on make.fun.

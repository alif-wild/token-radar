// Token Radar entrypoint.
//
// Reads the sealed snapshot, ranks every clean pre-token protocol with the
// model in lib/model.ts, and writes the four things the gate reads:
// board.json, the dashboard (with its data beside the page), the screenshots,
// and dossier.json from the vendored buildDossier.
//
// Local run:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json
// In the grader the defaults apply: /input/snapshot.json in, /output out.

import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildBoard } from "./lib/model.ts";
import type { BoardMeta, BoardRow, Snapshot } from "./lib/model.ts";
import { buildDossier } from "./vendor/makefun-board.ts";

const repoRoot = dirname(fileURLToPath(import.meta.url));

function inputPath(argv: string[]): string {
  const flag = argv.indexOf("--input");
  if (flag !== -1 && argv[flag + 1]) return resolve(argv[flag + 1]);
  return "/input/snapshot.json";
}

function outputDir(): string {
  const fromEnv = process.env.MAKEFUN_OUTPUT_DIR;
  return fromEnv ? resolve(fromEnv) : "/output";
}

// Copy a directory tree in sorted order so the output tree is stable run to
// run. `skip` names files the program writes itself (the dashboard's data).
function copyTree(from: string, to: string, skip: Set<string>): void {
  mkdirSync(to, { recursive: true });
  const entries = readdirSync(from, { withFileTypes: true })
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  for (const entry of entries) {
    if (skip.has(entry.name)) continue;
    const source = join(from, entry.name);
    const target = join(to, entry.name);
    if (entry.isDirectory()) copyTree(source, target, new Set());
    else if (entry.isFile()) cpSync(source, target);
  }
}

// The dashboard's data, packed as arrays so 200 rows stay small enough for
// the dossier to carry the whole page source. Column order, kept in step
// with the unpacking code in dashboard/app.js:
//   rank, slug, name, category, chains (comma-joined), tvl_usd, change_7d,
//   age_days, implied_value_usd, multiple, tier, watchlist (0/1), conviction,
//   momentum_factor, maturity_factor, breadth_factor
// Floats are rounded for display; board.json keeps full precision.
// Farm steps are not stored per row: app.js regenerates each plan from the
// row's category, chains and tier with the same playbook lib/model.ts uses
// for board.json, so the page and the board tell the same story.
function dashboardData(meta: BoardMeta, rows: BoardRow[]): string {
  const packed = {
    meta: {
      asOf: meta.as_of,
      floorUsd: meta.floor_usd,
      universe: meta.universe,
      tokenRecorded: meta.token_recorded,
      candidates: meta.pre_token_candidates,
      watchlistSize: meta.watchlist_size,
      watchlistCovered: meta.watchlist_covered,
      boardSize: meta.board_size,
      globalMultiple: meta.global_multiple,
      totalImpliedUsd: meta.total_implied_usd,
      categoryMultiples: meta.category_multiples.map((entry) => [
        entry.category,
        entry.multiple,
        entry.comparables,
      ]),
    },
    rows: rows.map((row) => [
      row.rank,
      row.slug,
      row.name,
      row.category,
      row.chains.join(","),
      row.tvl_usd,
      row.change_7d === null ? null : Math.round(row.change_7d * 100) / 100,
      row.age_days,
      row.implied_value_usd,
      row.multiple,
      row.tier,
      row.watchlist ? 1 : 0,
      row.conviction,
      Math.round(row.momentum_factor * 1000) / 1000,
      Math.round(row.maturity_factor * 1000) / 1000,
      Math.round(row.breadth_factor * 1000) / 1000,
    ]),
  };
  return "window.RADAR_DATA = " + JSON.stringify(packed) + ";\n";
}

async function writeDossier(outDir: string): Promise<void> {
  const shotsDir = join(outDir, "screenshots");
  const shots = existsSync(shotsDir)
    ? readdirSync(shotsDir).filter((name) => !name.startsWith("."))
    : [];
  if (shots.length === 0) {
    throw new Error(
      "screenshots/ is empty: the dossier needs the board, detail and filtered screenshots",
    );
  }
  const dossier: unknown = await buildDossier(outDir, { text_max_bytes: 65536 });
  const target = join(outDir, "dossier.json");
  if (typeof dossier === "string") {
    writeFileSync(target, dossier);
  } else if (dossier instanceof Uint8Array) {
    writeFileSync(target, dossier);
  } else if (dossier !== null && typeof dossier === "object") {
    writeFileSync(target, JSON.stringify(dossier) + "\n");
  } else if (!existsSync(target)) {
    throw new Error("buildDossier returned no dossier and wrote no dossier.json");
  }
}

async function main(): Promise<void> {
  const snapshot = JSON.parse(readFileSync(inputPath(process.argv.slice(2)), "utf8")) as Snapshot;
  const outDir = outputDir();
  mkdirSync(outDir, { recursive: true });

  const { rows, meta } = buildBoard(snapshot, 200);

  const board = { meta, rows };
  writeFileSync(join(outDir, "board.json"), JSON.stringify(board, null, 2) + "\n");

  const dashboardOut = join(outDir, "dashboard");
  copyTree(join(repoRoot, "dashboard"), dashboardOut, new Set(["data.js"]));
  writeFileSync(join(dashboardOut, "data.js"), dashboardData(meta, rows));

  const screenshotsIn = join(repoRoot, "screenshots");
  if (existsSync(screenshotsIn)) {
    copyTree(screenshotsIn, join(outDir, "screenshots"), new Set());
  }

  await writeDossier(outDir);

  console.log(
    "token-radar: " +
      rows.length +
      " rows, watchlist " +
      meta.watchlist_covered +
      "/" +
      meta.watchlist_size +
      ", board.json + dashboard + dossier written to " +
      outDir,
  );
}

await main();

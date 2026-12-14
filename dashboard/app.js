// Token Radar dashboard.
//
// Data arrives packed by main.ts in data.js (window.RADAR_DATA). Rows are
// arrays in this order: rank, slug, name, category, chains (comma-joined),
// tvl_usd, change_7d, age_days, implied_value_usd, multiple, tier,
// watchlist (0/1), conviction, momentum_factor, maturity_factor,
// breadth_factor. The community-pool scenario is implied value x 10%.
//
// Farm plans are regenerated here from each row's category, chains and tier
// with the same playbook the model uses for board.json, so the detail view
// and the board always tell the same story. The page makes no network calls.

(function () {
  "use strict";

  var data = window.RADAR_DATA;
  var meta = data.meta;

  var rows = data.rows.map(function (r) {
    return {
      rank: r[0],
      slug: r[1],
      name: r[2],
      category: r[3],
      chains: r[4] ? r[4].split(",") : [],
      tvl: r[5],
      change7d: r[6],
      ageDays: r[7],
      implied: r[8],
      multiple: r[9],
      tier: r[10],
      watchlist: r[11] === 1,
      conviction: r[12],
      momentum: r[13],
      maturity: r[14],
      breadth: r[15],
      poolScenario: Math.round(r[8] * 0.1),
    };
  });

  function esc(text) {
    return String(text)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function money(value) {
    if (value >= 1e9) return "$" + (value / 1e9).toFixed(2) + "B";
    if (value >= 1e6) return "$" + (value / 1e6).toFixed(value >= 1e8 ? 0 : 1) + "M";
    if (value >= 1e3) return "$" + (value / 1e3).toFixed(0) + "k";
    return "$" + value;
  }

  function moneyFull(value) {
    return "$" + value.toLocaleString("en-US");
  }

  function ageLabel(days) {
    if (days === null || days === undefined) return "—";
    if (days >= 730) return (days / 365).toFixed(1) + "y";
    if (days >= 60) return Math.round(days / 30.4) + "mo";
    return days + "d";
  }

  function changeLabel(change) {
    if (change === null || change === undefined) return '<span class="flat">—</span>';
    var cls = change > 0.05 ? "up" : change < -0.05 ? "down" : "flat";
    var sign = change > 0 ? "+" : "";
    var shown = Math.abs(change) >= 100 ? change.toFixed(0) : change.toFixed(1);
    return '<span class="' + cls + '">' + sign + shown + "%</span>";
  }

  // --- Farm playbook (mirrors lib/model.ts) -------------------------------
  function gasNote(chain) {
    var c = chain.toLowerCase();
    if (c === "ethereum") return "budget $5-$40 a transaction at typical gas and batch actions off-peak";
    if (c === "solana") return "fees run under $0.05 a transaction, so small weekly actions are cheap";
    if (c === "bitcoin") return "miner fees swing from $1-$20, so check the mempool before sending";
    if (c === "tron") return "fees are a few dollars without staked energy, near-free with it";
    return "fees usually land at $0.01-$0.50 a transaction, so cadence costs little";
  }

  function sizeBand(tier) {
    if (tier === "S") return "$1,000-$5,000";
    if (tier === "A") return "$500-$2,500";
    if (tier === "B") return "$250-$1,000";
    return "$100-$500";
  }

  function coreAction(row, size) {
    var name = row.name;
    switch (row.category) {
      case "Dexs":
      case "Liquidity Manager":
        return "Provide " + size + " of liquidity to " + name + "'s deepest pool (the pair you would hold anyway), then make 2-3 real swaps a week through it; impermanent loss is the rent, so avoid pairs you would not hold spot.";
      case "Lending":
      case "Collateral Markets":
      case "Uncollateralized Lending":
        return "Supply " + size + " of a major asset on " + name + ", borrow 20-30% against it, and keep health factor above 1.6; a supplied-and-borrowing wallet reads as a real user, a dust deposit does not.";
      case "Risk Curators":
      case "Onchain Capital Allocator":
      case "Yield Aggregator":
      case "Yield":
      case "Leveraged Farming":
      case "Farm":
        return "Deposit " + size + " into " + name + "'s flagship vault and leave it compounding for 6-12 weeks; check weekly that the vault's allocations have not drifted into markets you would not touch directly.";
      case "Derivatives":
      case "Interest Rate Derivatives":
        return "Open a real position on " + name + " with " + size + " of margin, sized so a normal week cannot liquidate you, and trade 2-4 times a week; volume and open interest are what derivatives launches reward, not idle deposits.";
      case "Prediction Market":
        return "Trade real markets on " + name + " with " + size + " of bankroll, split across 5-10 markets you actually have a view on, and provide liquidity where spreads are wide; prediction-market launches reward volume and liquidity, and every position can go to zero, so size like it.";
      case "Cross Chain Bridge":
        return "Bridge " + size + " through " + name + " in both directions over 4-8 weeks and use the destination chain when you land; bridge launches reward routed volume, but never bridge more than you can afford to have stuck if a route pauses.";
      case "RWA":
        return "Mint or buy " + size + " of " + name + "'s tokenised asset and hold it in your own wallet, completing any KYC the issuer requires; RWA launches reward verified holders, and the paperwork takes 10-30 minutes once.";
      case "CDP":
      case "CDP Manager":
      case "Dual-Token Stablecoin":
      case "Stablecoin Wrapper":
        return "Lock " + size + " of collateral on " + name + ", mint its stablecoin against it at a conservative ratio, and put the minted stable to work in a pool; minters who stay through a full market swing are the users a launch remembers.";
      case "Basis Trading":
        return "Deposit " + size + " into " + name + "'s basis or delta-neutral vault and hold 6-12 weeks; read how it hedges first, because your return is funding minus the tail risk of the hedge failing.";
      case "Chain":
        return "Bridge " + size + " onto " + name + " and use its native apps weekly: a swap, a lend, a mint. Chain launches reward wallets that were active across the ecosystem, not one bridge transaction.";
      case "Restaking":
      case "Staking Pool":
        return "Stake " + size + " through " + name + " and keep it staked for 6-12 weeks, claiming and restaking rewards monthly; unstaking queues can take days, so never stake money with a deadline.";
      case "Insurance":
        return "Buy a small cover policy on " + name + " (even $20-$50 of premium) and, if the pool allows, underwrite with " + size + "; both sides of an insurance market are scarce users a launch wants to keep.";
      case "Crypto Card Issuer":
        return "Fund " + size + " on " + name + ", complete its verification, and spend through the card weekly for 6-12 weeks on purchases you would make anyway; card launches reward real spenders, and the cashback maths only works if the spend was already happening.";
      case "OTC Marketplace":
        return "Post and fill real orders on " + name + " with " + size + " of inventory over 4-8 weeks, keeping spreads honest; marketplace launches reward makers who gave the book depth before there was a token paying for it.";
      case "Payments":
        return "Route real payments through " + name + ": fund " + size + ", make several genuine transfers over 4-8 weeks, and keep the receiving wallet active; payment launches reward transaction history, not parked balances.";
      case "Launchpad":
        return "Stake or commit " + size + " on " + name + " and join at least two launches properly rather than spraying dust across ten; allocation history is the asset here.";
      case "Governance Incentives":
        return "Deposit " + size + " into " + name + "'s incentivised market and vote in every round for 6-12 weeks; governance activity is cheap, visible, and exactly what incentive protocols measure.";
      case "Indexes":
        return "Buy " + size + " of " + name + "'s index token and hold 6-12 weeks, rebalancing only when the index does; a launch would reward the holders who gave the index its base.";
      case "Token Locker":
        return "Lock " + size + " through " + name + " for the longest term you can honestly commit to; lock duration is the one signal that cannot be faked cheaply.";
      case "CeDeFi":
        return "Fund " + size + " on " + name + ", complete its verification, and use the product weekly for 6-12 weeks; keep withdrawals tested monthly so you learn the exit before you need it.";
      case "Anchor BTC":
      case "Decentralized BTC":
        return "Mint " + size + " of " + name + "'s bitcoin representation and use it in one lending or liquidity market; wrapped-bitcoin launches reward minters who gave the asset utility, not idle holders.";
      default:
        return "Put " + size + " to work in " + name + "'s core product the way its own docs describe for a new user, then repeat the main action weekly for 6-12 weeks; genuine repeated use is the signal every launch snapshot looks for.";
    }
  }

  function farmPlan(row) {
    var chain = row.chains.length > 0 ? row.chains[0] : "its home chain";
    var size = sizeBand(row.tier);
    var steps = [];
    steps.push(
      "Set up a fresh wallet for " + row.name + " on " + chain +
      ", fund it with the position size plus a gas reserve, and " + gasNote(chain) +
      ". Fifteen minutes of setup now keeps this farm separate from your main funds."
    );
    steps.push(coreAction(row, size));
    if (row.chains.length > 1) {
      steps.push(
        "After 1-2 weeks, repeat a smaller version of the same action on a second chain " +
        row.name + " supports (" + row.chains.slice(1, 3).join(" or ") +
        "); multi-chain users are rarer and usually weighted heavier than single-chain dust."
      );
    } else {
      steps.push(
        "After 1-2 weeks, add a second, different action inside " + row.name +
        " (a second pool, vault or market) at half size; breadth inside one protocol beats one oversized deposit when snapshots are weighted."
      );
    }
    steps.push(
      "Keep a weekly cadence for 6-12 weeks: one genuine transaction, five minutes checking the position, and a note of what you did. Steady activity over months is the pattern retroactive rewards are built to find; a burst in one weekend is not."
    );
    if (row.watchlist) {
      steps.push(
        row.name + " sits on the house watchlist (at or above the $50M floor, no token recorded), so check its official channels weekly for points, quests or a snapshot notice, and keep the position in place through any rumoured date rather than chasing after it."
      );
    } else {
      steps.push(
        row.name + " is below the watchlist floor, which is where early positioning is cheapest: check its official channels every two weeks for points or quests, and add size only if TVL keeps growing."
      );
    }
    steps.push(
      "Risk rules: cap this farm at money you can afford to lose entirely, revoke token approvals monthly, and exit if TVL falls more than 30% in a week or an exploit is credibly reported. Keep a little gas in the wallet so a claim, if one comes, is never blocked."
    );
    return steps;
  }

  // --- Header -------------------------------------------------------------
  document.getElementById("as-of").textContent = meta.asOf;
  document.getElementById("global-multiple").textContent = meta.globalMultiple.toFixed(2);
  document.getElementById("coverage").textContent =
    "watchlist covered " + meta.watchlistCovered + "/" + meta.watchlistSize +
    ", board of " + meta.boardSize + " from " + meta.candidates +
    " clean pre-token candidates in a universe of " + meta.universe +
    " protocols (" + meta.tokenRecorded + " already record a token and are kept off the board)";

  var stats = [
    ["Watchlist covered", meta.watchlistCovered + "<small>/" + meta.watchlistSize + "</small>"],
    ["Board rows", String(meta.boardSize)],
    ["Total implied value", money(meta.totalImpliedUsd)],
    ["Pre-token candidates", String(meta.candidates)],
  ];
  document.getElementById("stats").innerHTML = stats
    .map(function (pair) {
      return "<div><dt>" + esc(pair[0]) + "</dt><dd>" + pair[1] + "</dd></div>";
    })
    .join("");

  var boardCategories = {};
  rows.forEach(function (row) { boardCategories[row.category] = true; });
  var chips = meta.categoryMultiples
    .filter(function (entry) { return boardCategories[entry[0]]; })
    .sort(function (a, b) { return b[1] - a[1]; })
    .slice(0, 12);
  document.getElementById("multiples").innerHTML =
    chips
      .map(function (entry) {
        return "<span>" + esc(entry[0]) + " <b>" + entry[1].toFixed(2) + "×</b> · " + entry[2] + " traded</span>";
      })
      .join("") +
    "<span>categories without traded comparables use the global " + meta.globalMultiple.toFixed(2) + "×</span>";

  // --- Controls -----------------------------------------------------------
  var els = {
    search: document.getElementById("search"),
    category: document.getElementById("category"),
    chain: document.getElementById("chain"),
    tier: document.getElementById("tier"),
    sort: document.getElementById("sort"),
    watchlistOnly: document.getElementById("watchlist-only"),
    reset: document.getElementById("reset"),
    rows: document.getElementById("rows"),
    empty: document.getElementById("empty"),
    count: document.getElementById("result-count"),
    detail: document.getElementById("detail"),
  };

  function fillSelect(select, values, allLabel) {
    select.innerHTML =
      '<option value="">' + esc(allLabel) + "</option>" +
      values
        .map(function (value) {
          return '<option value="' + esc(value) + '">' + esc(value) + "</option>";
        })
        .join("");
  }

  var categories = [];
  var chains = [];
  rows.forEach(function (row) {
    if (categories.indexOf(row.category) === -1) categories.push(row.category);
    row.chains.forEach(function (chain) {
      if (chains.indexOf(chain) === -1) chains.push(chain);
    });
  });
  categories.sort();
  chains.sort();
  fillSelect(els.category, categories, "All categories");
  fillSelect(els.chain, chains, "All chains");

  var selectedSlug = rows.length > 0 ? rows[0].slug : null;

  function visibleRows() {
    var query = els.search.value.trim().toLowerCase();
    var category = els.category.value;
    var chain = els.chain.value;
    var tier = els.tier.value;
    var watchlistOnly = els.watchlistOnly.checked;

    var visible = rows.filter(function (row) {
      if (category && row.category !== category) return false;
      if (chain && row.chains.indexOf(chain) === -1) return false;
      if (tier && row.tier !== tier) return false;
      if (watchlistOnly && !row.watchlist) return false;
      if (query) {
        var haystack = (row.name + " " + row.slug + " " + row.category + " " + row.chains.join(" ")).toLowerCase();
        if (haystack.indexOf(query) === -1) return false;
      }
      return true;
    });

    var key = els.sort.value;
    var byRank = function (a, b) { return a.rank - b.rank; };
    if (key === "tvl") visible.sort(function (a, b) { return b.tvl - a.tvl || byRank(a, b); });
    else if (key === "change") {
      visible.sort(function (a, b) {
        var av = a.change7d === null ? -Infinity : a.change7d;
        var bv = b.change7d === null ? -Infinity : b.change7d;
        return bv - av || byRank(a, b);
      });
    } else if (key === "age") {
      visible.sort(function (a, b) {
        var av = a.ageDays === null ? -1 : a.ageDays;
        var bv = b.ageDays === null ? -1 : b.ageDays;
        return bv - av || byRank(a, b);
      });
    } else if (key === "conviction") {
      visible.sort(function (a, b) { return b.conviction - a.conviction || byRank(a, b); });
    } else visible.sort(byRank);
    return visible;
  }

  function renderBoard() {
    var visible = visibleRows();
    els.count.textContent =
      "Showing " + visible.length + " of " + rows.length + " protocols" +
      (els.watchlistOnly.checked ? " · watchlist only" : "");
    els.empty.hidden = visible.length !== 0;
    els.rows.innerHTML = visible
      .map(function (row) {
        var watch = row.watchlist ? '<span class="watch-dot" title="House watchlist">●</span>' : "";
        return (
          '<tr data-slug="' + esc(row.slug) + '"' +
          (row.slug === selectedSlug ? ' class="selected"' : "") + ">" +
          '<td class="num rank">' + row.rank + "</td>" +
          '<td><span class="proto-name">' + esc(row.name) + "</span>" + watch +
          '<div class="proto-sub">' + esc(row.chains.slice(0, 3).join(" · ")) +
          (row.chains.length > 3 ? " +" + (row.chains.length - 3) : "") + "</div></td>" +
          '<td class="cat">' + esc(row.category) + "</td>" +
          '<td class="num">' + money(row.tvl) + "</td>" +
          '<td class="num">' + changeLabel(row.change7d) + "</td>" +
          '<td class="num">' + ageLabel(row.ageDays) + "</td>" +
          '<td class="num">' + row.multiple.toFixed(2) + "×</td>" +
          '<td class="num implied">' + money(row.implied) + "</td>" +
          '<td><span class="tier tier-' + row.tier + '">' + row.tier + "</span></td>" +
          "</tr>"
        );
      })
      .join("");

    Array.prototype.forEach.call(els.rows.querySelectorAll("tr"), function (tr) {
      tr.addEventListener("click", function () {
        selectedSlug = tr.getAttribute("data-slug");
        renderBoard();
        renderDetail();
      });
    });
  }

  function factorBar(label, value, low, high, note, amber) {
    var pct = Math.max(2, Math.min(100, ((value - low) / (high - low)) * 100));
    return (
      '<div class="factor"><div class="factor-head"><span>' + esc(label) +
      "</span><b>" + value.toFixed(2) + "×</b></div>" +
      '<div class="bar' + (amber ? " amber" : "") + '"><i style="width:' + pct.toFixed(1) + '%"></i></div>' +
      '<div class="factor-head"><span>' + esc(note) + "</span></div></div>"
    );
  }

  function renderDetail() {
    var row = null;
    rows.forEach(function (candidate) {
      if (candidate.slug === selectedSlug) row = candidate;
    });
    if (!row) {
      els.detail.innerHTML = "<p>Select a protocol to see its value breakdown and farm plan.</p>";
      return;
    }
    var steps = farmPlan(row)
      .map(function (step) { return "<li>" + esc(step) + "</li>"; })
      .join("");
    els.detail.innerHTML =
      '<p class="kicker">Rank #' + row.rank + " · Tier " + row.tier +
      (row.watchlist ? " · ● house watchlist" : " · early, below the floor") + "</p>" +
      "<h2>" + esc(row.name) + "</h2>" +
      '<p class="sub">' + esc(row.category) + " · " + esc(row.chains.join(", ")) +
      " · records no token</p>" +
      '<p class="big-value">' + money(row.implied) + "</p>" +
      '<p class="big-label">implied launch value (' + moneyFull(row.implied) +
      ") if the record in the snapshot is what launches</p>" +
      '<dl class="facts">' +
      "<div><dt>TVL</dt><dd>" + moneyFull(row.tvl) + "</dd></div>" +
      "<div><dt>7-day TVL change</dt><dd>" + changeLabel(row.change7d) + "</dd></div>" +
      "<div><dt>Running, no token</dt><dd>" +
      (row.ageDays === null ? "listing date unreported" : ageLabel(row.ageDays) + " (" + row.ageDays + " days)") +
      "</dd></div>" +
      "<div><dt>Conviction</dt><dd>" + row.conviction + "/100</dd></div>" +
      "</dl>" +
      "<h3>Why this value</h3>" +
      factorBar("Category multiple", row.multiple, 0, 1.2,
        row.category + " comparables, shrunk to the " + meta.globalMultiple.toFixed(2) + "× global median", false) +
      factorBar("Momentum", row.momentum, 0.7, 1.45,
        "7-day TVL change through tanh, bounded so one week cannot dominate", false) +
      factorBar("Maturity", row.maturity, 0.85, 1.15,
        "time running with no token recorded; longer is proven and overdue", false) +
      factorBar("Breadth", row.breadth, 1, 1.12,
        row.chains.length + (row.chains.length === 1 ? " chain" : " chains") + " of distribution", true) +
      "<h3>Farm plan</h3>" +
      '<ol class="steps">' + steps + "</ol>" +
      '<p class="scenario">Scenario, not a promise: if a launch put <b>10% of supply</b> in ' +
      "community hands at this implied value, the pool farmers split would be about <b>" +
      money(row.poolScenario) + "</b>. Most protocols never launch; size every farm so that " +
      "outcome is survivable.</p>";
  }

  function render() {
    renderBoard();
    renderDetail();
  }

  ["input", "change"].forEach(function (eventName) {
    els.search.addEventListener(eventName, renderBoard);
    els.category.addEventListener(eventName, renderBoard);
    els.chain.addEventListener(eventName, renderBoard);
    els.tier.addEventListener(eventName, renderBoard);
    els.sort.addEventListener(eventName, renderBoard);
    els.watchlistOnly.addEventListener(eventName, renderBoard);
  });

  els.reset.addEventListener("click", function () {
    els.search.value = "";
    els.category.value = "";
    els.chain.value = "";
    els.tier.value = "";
    els.sort.value = "rank";
    els.watchlistOnly.checked = false;
    renderBoard();
  });

  // Deep links for screenshots and sharing a view: ?category=Dexs,
  // ?watchlist=1, ?select=<slug>, ?sort=change, ?q=<text>, and
  // ?view=detail to lead with one protocol's breakdown and farm plan.
  var params = new URLSearchParams(window.location.search);
  if (params.get("view") === "detail") document.body.classList.add("detail-view");
  if (params.get("q")) els.search.value = params.get("q");
  if (params.get("category")) els.category.value = params.get("category");
  if (params.get("chain")) els.chain.value = params.get("chain");
  if (params.get("tier")) els.tier.value = params.get("tier");
  if (params.get("sort")) els.sort.value = params.get("sort");
  if (params.get("watchlist") === "1") els.watchlistOnly.checked = true;
  if (params.get("select")) {
    var wanted = params.get("select");
    rows.forEach(function (row) {
      if (row.slug === wanted) selectedSlug = wanted;
    });
  }

  render();
})();

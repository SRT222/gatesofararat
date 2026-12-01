/*
 * Gates of Ararat — game engine (pure logic, no DOM).
 * Runs in the browser (window.OlympusEngine) and in Node (module.exports).
 *
 * Mechanics:
 *  - 6×5 grid, pay-anywhere. A win is a cluster of MIN_CLUSTER or more
 *    orthogonally connected matching symbols.
 *  - Winning symbols are removed and the columns refill (tumble). Each
 *    tumble that wins is paid separately.
 *  - Multiplier orbs (2×–500×) can land on any cell. On a winning tumble in
 *    the base game, the orbs on the grid are added together and multiply that
 *    tumble's win, then they're collected.
 *  - Free spins: 4+ Zeus scatters award 15 spins. Orbs collected during free
 *    spins add to a round-long multiplier that persists until the round ends.
 *    3+ scatters during free spins retrigger 5 more spins.
 *  - Ante bet: +25% cost, roughly doubles scatter frequency.
 *  - Bonus buy: 100× bet, starts free spins immediately (4 scatters guaranteed).
 *
 * All paytable numbers are original values, not the real game's.
 */
(function (global) {
  'use strict';

  const COLS = 6;
  const ROWS = 5;
  const MIN_CLUSTER = 8;
  const SCATTER = 'scatter';

  const CONFIG = {
    orbChance: 0.04,          // per-cell chance of a multiplier orb, base game
    orbChanceFree: 0.25,      // per-cell chance of an orb, free spins
    scatterWeight: 1.04,      // relative weight of the scatter in the symbol pool
    anteScatterBoost: 1.2,     // ante bet multiplies scatter weight by this
    anteCost: 0.25,           // ante adds 25% to the bet
    buyCost: 100,             // bonus buy costs 100× bet
    scatterMin: 4,            // scatters needed to trigger free spins
    freeSpinsStart: 15,       // spins awarded on trigger
    retriggerMin: 3,          // scatters needed to retrigger during free spins
    freeSpinsRetrigger: 5,    // spins awarded on retrigger
    maxWinMultiple: 5000,     // a round never pays more than this × bet
    baseWinScale: 0.6,        // scales base-game tumble wins (free spins unaffected)
  };

  // Symbol pay per cluster size, as multiples of bet: [8–9, 10–11, 12+].
  // weight = relative frequency in the symbol pool.
  const SYMBOLS = {
    amphora:  { label: 'Amphora',    icon: '🏺', weight: 2, pay: [11.75, 35.25, 117.5] },
    ring:     { label: 'Ring',       icon: '💍', weight: 3, pay: [7.05, 23.5, 70.5] },
    necklace: { label: 'Necklace',   icon: '📿', weight: 4, pay: [4.7, 14.1, 47] },
    purple:   { label: 'Purple gem', icon: '🟣', weight: 6, pay: [3.53, 9.4, 28.2] },
    red:      { label: 'Red gem',    icon: '🔴', weight: 7, pay: [2.82, 7.05, 23.5] },
    green:    { label: 'Green gem',  icon: '🟢', weight: 8, pay: [2.35, 5.88, 18.8] },
    blue:     { label: 'Blue gem',   icon: '🔵', weight: 9, pay: [1.88, 4.7, 14.1] },
  };

  // Scatter pays (multiple of bet) by scatter count.
  const SCATTER_PAY = { 4: 3, 5: 5, 6: 100 };

  // Multiplier orb values with weights (higher values are rarer).
  const ORB_ENTRIES = [
    [2, 40], [3, 20], [4, 12], [5, 8], [6, 5], [8, 4], [10, 3], [12, 2],
    [15, 1.5], [20, 1.5], [25, 1], [50, 0.5], [100, 0.25], [250, 0.1], [500, 0.05],
  ].map(([value, weight]) => ({ value, weight }));

  // ---------- helpers ----------

  function pickWeighted(entries) {
    let total = 0;
    for (const e of entries) total += e.weight;
    let roll = Math.random() * total;
    for (const e of entries) {
      roll -= e.weight;
      if (roll < 0) return e.value;
    }
    return entries[entries.length - 1].value;
  }

  function payMultiple(sym, size) {
    const pay = SYMBOLS[sym].pay;
    if (size >= 12) return pay[2];
    if (size >= 10) return pay[1];
    return pay[0];
  }

  function randomCell(opts) {
    const entries = Object.keys(SYMBOLS).map((k) => ({ value: k, weight: SYMBOLS[k].weight }));
    entries.push({
      value: SCATTER,
      weight: CONFIG.scatterWeight * (opts.ante ? CONFIG.anteScatterBoost : 1),
    });
    const sym = pickWeighted(entries);
    const orb = Math.random() < opts.orbChance ? pickWeighted(ORB_ENTRIES) : 0;
    return { sym, orb };
  }

  function generateGrid(opts, forceScatters) {
    const grid = [];
    for (let r = 0; r < ROWS; r++) {
      const row = [];
      for (let c = 0; c < COLS; c++) row.push(randomCell(opts));
      grid.push(row);
    }
    if (forceScatters) {
      const positions = [];
      for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) positions.push([r, c]);
      for (let i = 0; i < forceScatters; i++) {
        const j = i + Math.floor(Math.random() * (positions.length - i));
        [positions[i], positions[j]] = [positions[j], positions[i]];
        const [r, c] = positions[i];
        grid[r][c].sym = SCATTER;
      }
    }
    return grid;
  }

  function snapshot(grid) {
    return grid.map((row) => row.map((cell) => ({ sym: cell.sym, orb: cell.orb })));
  }

  function countScatters(grid) {
    let n = 0;
    for (const row of grid) for (const cell of row) if (cell.sym === SCATTER) n++;
    return n;
  }

  function sumOrbs(grid) {
    let total = 0;
    for (const row of grid) for (const cell of row) total += cell.orb;
    return total;
  }

  function clearOrbs(grid) {
    for (const row of grid) for (const cell of row) cell.orb = 0;
  }

  // Orthogonally connected clusters of matching non-scatter symbols.
  function findClusters(grid) {
    const visited = Array.from({ length: ROWS }, () => Array(COLS).fill(false));
    const clusters = [];
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (visited[r][c]) continue;
        const sym = grid[r][c].sym;
        visited[r][c] = true;
        if (sym === SCATTER) continue;
        const cells = [];
        const stack = [[r, c]];
        while (stack.length) {
          const [cr, cc] = stack.pop();
          cells.push([cr, cc]);
          for (const [dr, dc] of dirs) {
            const nr = cr + dr;
            const nc = cc + dc;
            if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS) continue;
            if (visited[nr][nc] || grid[nr][nc].sym !== sym) continue;
            visited[nr][nc] = true;
            stack.push([nr, nc]);
          }
        }
        if (cells.length >= MIN_CLUSTER) clusters.push({ sym, cells });
      }
    }
    return clusters;
  }

  // Remove the given cells, drop the columns down, and refill from the top.
  function removeAndRefill(grid, removed, opts) {
    const removedSet = new Set(removed.map(([r, c]) => r * COLS + c));
    for (let c = 0; c < COLS; c++) {
      const keep = [];
      for (let r = ROWS - 1; r >= 0; r--) {
        if (!removedSet.has(r * COLS + c)) keep.push(grid[r][c]);
      }
      for (let r = ROWS - 1, i = 0; r >= 0; r--, i++) {
        grid[r][c] = i < keep.length ? keep[i] : randomCell(opts);
      }
    }
  }

  // Runs the tumble chain. state is null in the base game, or {mult} in free spins.
  function resolveTumbles(grid, bet, opts, state) {
    let total = 0;
    const steps = [];
    let mult = state ? state.mult : 0;

    for (let guard = 0; guard < 200; guard++) {
      const clusters = findClusters(grid);
      if (!clusters.length) break;

      const before = snapshot(grid);
      const orbSum = sumOrbs(grid);
      let multiplier;
      if (state) {
        mult += orbSum;                 // free spins: orbs stack for the whole round
        multiplier = Math.max(1, mult);
      } else {
        multiplier = Math.max(1, orbSum); // base game: orbs apply to this tumble only
      }

      const clusterMultiple = clusters.reduce(
        (sum, cl) => sum + payMultiple(cl.sym, cl.cells.length), 0);
      const winScale = state ? 1 : CONFIG.baseWinScale;
      const win = bet * clusterMultiple * multiplier * winScale;
      total += win;

      const removed = clusters.flatMap((cl) => cl.cells);
      clearOrbs(grid);                  // orbs on a winning tumble are collected
      removeAndRefill(grid, removed, opts);

      steps.push({
        before,
        removed,
        after: snapshot(grid),
        orbSum,
        multiplier,
        win,
        clusters: clusters.map((cl) => ({ sym: cl.sym, size: cl.cells.length })),
      });
    }

    return { total, steps, mult };
  }

  // One spin. free === null means base game; a number means a free spin with that round multiplier.
  function playSpin({ bet, ante = false, buy = false, free = null }) {
    const inFree = free !== null;
    const opts = {
      ante: ante && !buy,
      orbChance: inFree ? CONFIG.orbChanceFree : CONFIG.orbChance,
    };
    const grid = generateGrid(opts, buy ? CONFIG.scatterMin : 0);
    const initial = snapshot(grid);
    const scatters = countScatters(grid);

    const scatterWin = scatters >= CONFIG.scatterMin
      ? bet * (SCATTER_PAY[Math.min(scatters, 6)] || 0)
      : 0;

    let freeAwarded = 0;
    if (!inFree) {
      if (scatters >= CONFIG.scatterMin) freeAwarded = CONFIG.freeSpinsStart;
    } else if (scatters >= CONFIG.retriggerMin) {
      freeAwarded = CONFIG.freeSpinsRetrigger;
    }

    // Ante only affects the opening grid (trigger odds), not tumble refills.
    const refillOpts = { ante: false, orbChance: opts.orbChance };
    const tumble = resolveTumbles(grid, bet, refillOpts, inFree ? { mult: free } : null);

    return {
      bet,
      inFree,
      initial,
      scatters,
      scatterWin,
      freeAwarded,
      steps: tumble.steps,
      tumbleWin: tumble.total,
      totalWin: scatterWin + tumble.total,
      freeMult: tumble.mult,
    };
  }

  function roundCost(bet, { ante = false, buy = false } = {}) {
    if (buy) return bet * CONFIG.buyCost;
    if (ante) return bet * (1 + CONFIG.anteCost);
    return bet;
  }

  // A full round: base spin, then all free spins it triggers.
  // Total payout is capped at maxWinMultiple × bet; a spin that crosses the cap is trimmed.
  function playRound({ bet, ante = false, buy = false }) {
    const cap = CONFIG.maxWinMultiple * bet;
    const spins = [];
    let total = 0;
    let capped = false;

    const take = (s) => {
      const room = Math.max(0, cap - total);
      if (s.totalWin > room) {
        s.totalWin = room;
        s.capped = true;
        capped = true;
      }
      total += s.totalWin;
      spins.push(s);
    };

    const base = playSpin({ bet, ante, buy });
    take(base);
    let remaining = base.freeAwarded;
    let mult = 0;
    let played = 0;

    while (remaining > 0 && played < 1000 && !capped) {
      remaining--;
      played++;
      const s = playSpin({ bet, free: mult });
      mult = s.freeMult;
      take(s);
      remaining += s.freeAwarded;
    }

    return {
      bet,
      cost: roundCost(bet, { ante, buy }),
      spins,
      totalWin: total,
      freeSpinsPlayed: played,
      triggeredFree: base.freeAwarded > 0 || buy,
    };
  }

  const api = {
    COLS, ROWS, MIN_CLUSTER, SCATTER, CONFIG, SYMBOLS, SCATTER_PAY, ORB_ENTRIES,
    payMultiple, playSpin, playRound, roundCost, findClusters,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else global.OlympusEngine = api;
})(typeof window !== 'undefined' ? window : globalThis);

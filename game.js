/*
 * Gates of Ararat — UI controller. Depends on engine.js and wallet.js.
 */
(function () {
  'use strict';

  const E = window.OlympusEngine;
  const $ = (id) => document.getElementById(id);

  const BET_STEPS = [0.2, 0.5, 1, 2, 5, 10, 20, 50, 100];
  const DEFAULT_BET_INDEX = 2;

  const els = {
    grid: $('grid'),
    fsBanner: $('fs-banner'),
    balance: $('balance'),
    message: $('message'),
    lastWin: $('last-win'),
    mult: $('mult'),
    betDown: $('bet-down'),
    betUp: $('bet-up'),
    bet: $('bet'),
    ante: $('ante'),
    spin: $('spin'),
    buy: $('buy'),
    buyCost: $('buy-cost'),
    autoCount: document.querySelector('#auto-count'),
    autoToggle: $('auto-toggle'),
    fast: $('fast'),
    history: $('history'),
    paytable: $('paytable'),
    resetWallet: $('reset-wallet'),
    withdrawAll: $('withdraw-all'),
  };

  const state = {
    betIndex: DEFAULT_BET_INDEX,
    busy: false,
    autoRunning: false,
    stopRequested: false,
  };

  // ---------- formatting ----------

  function money(credits) {
    return Number(credits).toLocaleString(undefined, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }

  function bet() {
    return BET_STEPS[state.betIndex];
  }

  function setMessage(text, kind) {
    els.message.textContent = text;
    els.message.className = 'message ' + (kind || '');
  }

  // ---------- board ----------

  const cells = [];
  for (let r = 0; r < E.ROWS; r++) {
    const row = [];
    for (let c = 0; c < E.COLS; c++) {
      const el = document.createElement('div');
      el.className = 'cell';
      els.grid.appendChild(el);
      row.push(el);
    }
    cells.push(row);
  }

  function renderGrid(grid) {
    for (let r = 0; r < E.ROWS; r++) {
      for (let c = 0; c < E.COLS; c++) {
        const cell = grid[r][c];
        const el = cells[r][c];
        el.innerHTML = '';
        el.classList.toggle('scatter', cell.sym === E.SCATTER);

        const icon = document.createElement('span');
        icon.className = 'icon';
        icon.textContent = cell.sym === E.SCATTER ? '⚡' : E.SYMBOLS[cell.sym].icon;
        el.appendChild(icon);

        if (cell.orb) {
          const badge = document.createElement('span');
          badge.className = 'orb';
          badge.textContent = '×' + cell.orb;
          el.appendChild(badge);
        }
      }
    }
  }

  function highlight(removed) {
    for (const [r, c] of removed) cells[r][c].classList.add('hit');
  }

  function clearHighlights() {
    for (const row of cells) for (const el of row) el.classList.remove('hit');
  }

  // ---------- timing ----------

  function speed() {
    return els.fast.checked || state.autoRunning ? 0.2 : 1;
  }

  function wait(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms * speed()));
  }

  // ---------- display helpers ----------

  function updateBalance() {
    els.balance.textContent = money(Wallet.balance());
  }

  function updateBetDisplay() {
    els.bet.textContent = money(bet());
    els.buyCost.textContent = '(' + money(bet() * E.CONFIG.buyCost) + ')';
  }

  function setLastWin(amount) {
    els.lastWin.textContent = money(amount);
  }

  function setFreeBanner(spin, freeIndex, total) {
    if (!spin.inFree) {
      els.fsBanner.classList.add('hidden');
      els.mult.textContent = '—';
      return;
    }
    const mult = Math.max(1, spin.freeMult);
    els.fsBanner.textContent = `FREE SPINS ${freeIndex} / ${total} · ×${mult}`;
    els.fsBanner.classList.remove('hidden');
    els.mult.textContent = '×' + mult;
  }

  function setControlsEnabled() {
    const locked = state.busy || state.autoRunning;
    const canSpin = Wallet.canAfford(E.roundCost(bet(), { ante: els.ante.checked }));
    const canBuy = Wallet.canAfford(E.roundCost(bet(), { buy: true }));

    els.spin.disabled = locked || !canSpin;
    els.buy.disabled = locked || !canBuy;
    els.betDown.disabled = locked || state.betIndex === 0;
    els.betUp.disabled = locked || state.betIndex === BET_STEPS.length - 1;
    els.ante.disabled = locked;
    els.autoCount.disabled = state.autoRunning;
    els.autoToggle.disabled = state.busy && !state.autoRunning;
    els.autoToggle.textContent = state.autoRunning ? 'Stop' : 'Start';

    document.querySelectorAll('[data-deposit],[data-withdraw]').forEach((b) => {
      b.disabled = locked;
    });
    els.withdrawAll.disabled = locked || Wallet.balance() <= 0;
    els.resetWallet.disabled = locked;
  }

  function renderHistory() {
    els.history.innerHTML = '';
    const entries = Wallet.history();
    if (!entries.length) {
      const li = document.createElement('li');
      li.textContent = 'No transactions yet.';
      els.history.appendChild(li);
      return;
    }
    for (const entry of entries.slice(0, 40)) {
      const li = document.createElement('li');
      const left = document.createElement('span');
      const right = document.createElement('span');
      const sign = entry.delta > 0 ? '+' : '';
      left.textContent = `${entry.note}`;
      right.className = entry.delta >= 0 ? 'plus' : 'minus';
      right.textContent = `${sign}${Wallet.formatCents(entry.delta)}  (bal ${Wallet.formatCents(entry.balance)})`;
      li.appendChild(left);
      li.appendChild(right);
      els.history.appendChild(li);
    }
  }

  function refresh() {
    updateBalance();
    updateBetDisplay();
    renderHistory();
    setControlsEnabled();
  }

  // ---------- round playback ----------

  async function animateRound(result) {
    const total = result.freeSpinsPlayed;
    let freeIndex = 0;

    for (const spin of result.spins) {
      if (spin.inFree) freeIndex++;
      setFreeBanner(spin, freeIndex, total);
      renderGrid(spin.initial);
      setMessage(spin.inFree ? `Free spin ${freeIndex}` : 'Spinning…');
      await wait(400);

      for (const step of spin.steps) {
        renderGrid(step.before);
        highlight(step.removed);
        const multText = step.multiplier > 1 ? `  ×${step.multiplier}` : '';
        setMessage(`Tumble win ${money(step.win)}${multText}`, 'win');
        await wait(650);
        clearHighlights();
        renderGrid(step.after);
        await wait(300);
      }

      if (spin.scatterWin > 0) {
        setMessage(`${spin.scatters} scatters pay ${money(spin.scatterWin)}`, 'win');
        await wait(600);
      }
      if (spin.freeAwarded > 0) {
        const text = spin.inFree
          ? `Retrigger! +${spin.freeAwarded} free spins`
          : `${spin.scatters} scatters! ${spin.freeAwarded} free spins`;
        setMessage(text, 'win');
        await wait(900);
      }

      if (spin.totalWin > 0) {
        Wallet.credit(spin.totalWin, spin.inFree ? 'Free spin win' : 'Spin win');
      }
      updateBalance();
      setLastWin(spin.totalWin);
      renderHistory();
    }

    setFreeBanner({ inFree: false }, 0, 0);
    setLastWin(result.totalWin);
    if (result.totalWin > 0) {
      setMessage(`Round won ${money(result.totalWin)}!`, 'win');
    } else {
      setMessage('No win this time. Spin again!', 'lose');
    }
  }

  // Plays one round (spin, ante spin, or bonus buy). Returns false if it couldn't be played.
  async function playRound(buy) {
    const opts = { bet: bet(), ante: !buy && els.ante.checked, buy: !!buy };
    const cost = E.roundCost(opts.bet, opts);

    if (!Wallet.canAfford(cost)) {
      setMessage(`Not enough play credits (need ${money(cost)}). Deposit or lower your bet.`, 'lose');
      return false;
    }

    state.busy = true;
    Wallet.debit(cost, buy ? 'Bonus buy' : opts.ante ? 'Ante spin' : 'Spin');
    updateBalance();
    setControlsEnabled();
    renderHistory();
    setLastWin(0);

    const result = E.playRound(opts);
    await animateRound(result);

    state.busy = false;
    refresh();
    return true;
  }

  // ---------- autoplay ----------

  async function startAutoplay() {
    const count = Number(els.autoCount.value);
    if (!count) {
      setMessage('Choose a number of autoplay spins first.');
      return;
    }
    state.autoRunning = true;
    state.stopRequested = false;
    setControlsEnabled();

    let left = count;
    while (left > 0 && !state.stopRequested) {
      const played = await playRound(false);
      if (!played) break;
      left--;
      await wait(250);
    }

    state.autoRunning = false;
    state.stopRequested = false;
    refresh();
    if (left === 0) setMessage('Autoplay finished.');
  }

  // ---------- wiring ----------

  els.spin.addEventListener('click', () => {
    if (!state.busy && !state.autoRunning) playRound(false);
  });

  els.buy.addEventListener('click', () => {
    if (!state.busy && !state.autoRunning) playRound(true);
  });

  els.betDown.addEventListener('click', () => {
    if (state.betIndex > 0) state.betIndex--;
    refresh();
  });

  els.betUp.addEventListener('click', () => {
    if (state.betIndex < BET_STEPS.length - 1) state.betIndex++;
    refresh();
  });

  els.ante.addEventListener('change', refresh);

  els.autoToggle.addEventListener('click', () => {
    if (state.autoRunning) {
      state.stopRequested = true;
      els.autoToggle.disabled = true;
    } else {
      startAutoplay();
    }
  });

  document.querySelectorAll('[data-deposit]').forEach((b) => {
    b.addEventListener('click', () => {
      const amount = Number(b.dataset.deposit);
      Wallet.deposit(amount, 'Play-money deposit');
      setMessage(`Added ${money(amount)} play credits.`);
      refresh();
    });
  });

  document.querySelectorAll('[data-withdraw]').forEach((b) => {
    b.addEventListener('click', () => {
      const amount = Number(b.dataset.withdraw);
      if (!Wallet.withdraw(amount, 'Play-money withdrawal')) {
        setMessage('Not enough play credits to withdraw that.', 'lose');
      } else {
        setMessage(`Withdrew ${money(amount)} play credits.`);
      }
      refresh();
    });
  });

  els.withdrawAll.addEventListener('click', () => {
    const amount = Wallet.balance();
    if (amount > 0 && Wallet.withdraw(amount, 'Play-money withdrawal (all)')) {
      setMessage(`Withdrew all ${money(amount)} play credits.`);
    }
    refresh();
  });

  els.resetWallet.addEventListener('click', () => {
    if (state.busy || state.autoRunning) return;
    if (!window.confirm('Reset the play wallet to 1,000 credits and clear history?')) return;
    Wallet.reset();
    setLastWin(0);
    setMessage('Wallet reset. Good luck!');
    refresh();
  });

  document.addEventListener('keydown', (event) => {
    if (event.code === 'Space' && document.activeElement === document.body) {
      event.preventDefault();
      if (!state.busy && !state.autoRunning) playRound(false);
    }
  });

  // ---------- paytable ----------

  function buildPaytable() {
    const fx = (v) => '× ' + (Number.isInteger(v) ? v : v.toFixed(2).replace(/0+$/, '').replace(/\.$/, ''));
    let html = '<table><thead><tr><th>Symbol</th><th>8–9</th><th>10–11</th><th>12+</th></tr></thead><tbody>';
    for (const key of Object.keys(E.SYMBOLS)) {
      const s = E.SYMBOLS[key];
      html += `<tr><td>${s.icon} ${s.label}</td><td>${fx(s.pay[0])}</td><td>${fx(s.pay[1])}</td><td>${fx(s.pay[2])}</td></tr>`;
    }
    html += '</tbody></table>';
    html += '<ul class="rules">' +
      '<li>Clusters of 8+ matching symbols that touch horizontally or vertically win, anywhere on the board.</li>' +
      '<li>Winning symbols vanish and new ones fall in (tumble). Each tumble pays separately.</li>' +
      '<li>Multiplier orbs (×2 to ×500) add together and multiply the tumble they land on. In base play they clear after each win.</li>' +
      '<li>⚡ Zeus scatters: 4 pay 3× bet and award 15 free spins. 5 pay 5×, 6 pay 100×, all with free spins.</li>' +
      '<li>Free spins: orbs collected during the round stack into one multiplier that stays until the round ends.</li>' +
      '<li>3+ scatters during free spins retrigger 5 more spins.</li>' +
      '<li>Ante bet: +25% cost, roughly doubles free-spin odds.</li>' +
      '<li>Bonus buy: 100× bet to start free spins immediately.</li>' +
      '<li>Max win: 5,000× bet per round.</li>' +
      '</ul>';
    els.paytable.innerHTML = html;
  }

  // ---------- coin sparkles ----------

  // Scatters sparkles in the two bottom corners, where the coin piles are.
  function makeSparkles() {
    const host = $('sparkles');
    if (!host) return;
    for (let i = 0; i < 18; i++) {
      const spark = document.createElement('span');
      spark.className = 'spark';
      const right = i % 2 === 1;
      const x = right ? 80 + Math.random() * 18 : Math.random() * 18;
      const y = 82 + Math.random() * 16;
      spark.style.left = x.toFixed(1) + '%';
      spark.style.top = y.toFixed(1) + '%';
      spark.style.animationDelay = (Math.random() * 2.4).toFixed(2) + 's';
      host.appendChild(spark);
    }
  }

  // ---------- init ----------

  buildPaytable();
  makeSparkles();
  renderGrid(E.playSpin({ bet: 1 }).initial);
  setMessage('Place your bet and spin.');
  refresh();
})();

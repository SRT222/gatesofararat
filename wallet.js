/*
 * Wallet — play-money balance for Gates of Ararat.
 * Balances are stored as whole cents to avoid floating-point drift.
 * This is NOT connected to real money: deposits and withdrawals only change
 * the play balance saved in this browser.
 */
(function (global) {
  'use strict';

  const KEY = 'olympus-wallet-v1';
  const START_CENTS = 100000; // 1,000.00 play credits
  const MAX_HISTORY = 100;

  function fresh() {
    return { balance: START_CENTS, history: [] };
  }

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const data = JSON.parse(raw);
        if (Number.isInteger(data.balance) && data.balance >= 0 && Array.isArray(data.history)) {
          return data;
        }
      }
    } catch (e) {
      // Corrupt or unavailable storage: fall back to a fresh wallet.
    }
    return fresh();
  }

  let state = load();

  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch (e) {
      // Storage unavailable (private mode, etc.). The wallet still works for this visit.
    }
  }

  function toCents(amount) {
    return Math.round(Number(amount) * 100);
  }

  function log(type, deltaCents, note) {
    state.history.unshift({
      time: Date.now(),
      type,
      delta: deltaCents,
      balance: state.balance,
      note: note || '',
    });
    if (state.history.length > MAX_HISTORY) state.history.length = MAX_HISTORY;
  }

  function move(type, amount, note, sign) {
    const cents = toCents(amount);
    if (!(cents > 0)) return false;
    if (sign < 0 && cents > state.balance) return false;
    state.balance += sign * cents;
    log(type, sign * cents, note);
    save();
    return true;
  }

  const Wallet = {
    balance() {
      return state.balance / 100;
    },
    history() {
      return state.history.slice();
    },
    canAfford(amount) {
      return toCents(amount) <= state.balance;
    },
    deposit(amount, note) {
      return move('deposit', amount, note || 'Play-money deposit', +1);
    },
    withdraw(amount, note) {
      return move('withdraw', amount, note || 'Play-money withdrawal', -1);
    },
    debit(amount, note) {
      return move('bet', amount, note || 'Bet', -1);
    },
    credit(amount, note) {
      return move('win', amount, note || 'Win', +1);
    },
    reset() {
      state = fresh();
      save();
    },
    // Formats cents as "1,000.00".
    formatCents(cents) {
      return (cents / 100).toLocaleString(undefined, {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
    },
  };

  global.Wallet = Wallet;
})(typeof window !== 'undefined' ? window : globalThis);

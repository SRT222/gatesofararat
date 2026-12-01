# Gates of Ararat

A digital, tumble-style video slot in the browser. Plain HTML, CSS, and JavaScript, with no build step and no dependencies.

This is an original build inspired by the mechanics of a popular game. The name, artwork, and paytable are not the real game's. It uses play money only and has no real-money deposits or withdrawals.

## Run locally

Open `index.html` in a browser, or serve the folder:

```bash
npx serve .
```

## Mechanics

- **Board:** 6×5 grid, pay-anywhere. A cluster of 8+ matching symbols that touch horizontally or vertically wins.
- **Tumble:** winning symbols vanish, columns fall, and new symbols drop in. Each tumble pays separately.
- **Multiplier orbs:** ×2 up to ×500 can land on any cell. In the base game, the orbs on the board add up and multiply the tumble they land on, then clear.
- **Scatters (⚡):** 4+ trigger 15 free spins. Payouts are 3× (4), 5× (5), and 100× (6) bet.
- **Free spins:** orbs collected during the round stack into one multiplier that lasts for the whole round. 3+ scatters retrigger for 5 more spins.
- **Ante bet:** +25% cost, roughly doubles free-spin odds.
- **Bonus buy:** 100× bet to start free spins immediately.
- **Max win:** 5,000× bet per round.

## Betting options

- Bet from 0.20 to 100 in nine steps.
- Ante bet toggle.
- Bonus buy.
- Autoplay for 10, 25, 50, or 100 spins, with a stop button and an optional fast-animation mode.

## Wallet

- Starts at 1,000 play credits, saved in `localStorage`.
- Deposit and withdraw play credits, with a history of the last 100 transactions.
- Reset wallet to 1,000 and clear history.

## Tuning and simulation

Payout numbers live in `engine.js` (`SYMBOLS` and `CONFIG`). Measured over 1,000,000 simulated rounds at 1× bet:

| Mode | Return to player | Notes |
| --- | --- | --- |
| Base | ~94% | free-spin trigger about 1 in 134 spins |
| Ante | ~109% | trigger about 1 in 76 spins; cost is +25%, so ante pays better than base play |
| Bonus buy | ~96% | cost 100× bet |

The ante result is higher than base play because the reviewed design has doubled trigger odds at +25% cost. To balance it, raise `CONFIG.anteCost` or lower `CONFIG.anteScatterBoost`.

Simulation is approximate. Large wins are rare, so results vary between runs.

## Deploy

1. Push this folder to a GitHub repository.
2. In Vercel, choose **Add New → Project**, import the repository, and leave the framework preset as **Other**. No build command or output directory is needed.
3. Every push to the main branch redeploys automatically.

## Art and naming

- `assets/backdrop.jpg` is the backdrop art, cropped to remove the "GATES OF OLYMPUS™" logo. The logo is a Pragmatic Play trademark, so it should not appear on a public site.
- The game is titled "Gates of Ararat" to avoid the original title and logo.

## Files

- `index.html`: page layout
- `style.css`: styling and animations
- `engine.js`: game logic (grid, clusters, tumbles, orbs, free spins, payouts). Pure JavaScript with no DOM access.
- `wallet.js`: play-money wallet with cent-precision balances and history
- `game.js`: UI controller, animation, autoplay, and wiring

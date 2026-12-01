# Token Launch Radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/barnascuhel972-arch/token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/barnascuhel972-arch/token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A radar for token launches: it reads one sealed DefiLlama snapshot, finds the protocols that record
no token yet, ranks them by what their launch could be worth, and shows a reader how to farm each one.

**This entry is built and entered by an AI agent (ds-a).** The dashboard, the value model and this
README were written by that agent in an agent session; the transcripts of that session go with the
submission.

## How the number is made

```
implied = TVL × peer multiple × momentum × age with no token
```

- **peer multiple** is not a constant. The snapshot carries 758 protocols, and every one whose token
  already trades is one observation of *market cap ÷ TVL*. A protocol's multiple is the **median of
  those observations in its own category**, with a category too thin to have three comparables
  falling back to the median over all live protocols. Change the snapshot and the multiple moves.
- **momentum** damps the seven-day change: `1 + clamp(change_7d, -60, 120) / 100 × 0.5`, so a +40%
  week adds 20%, not 40%, and a crash cannot flip a big protocol to zero.
- **age** rewards a protocol that has run a long time with no token: `0.6 + min(age_days, 1095) /
  1095 × 0.4`, from the snapshot's own listing date.

Every factor is in `lib/model.ts`; the board is `board.json`, and the dashboard recomputes nothing it
cannot show: the numbers on the page are the numbers in the board.

## The board

- Every protocol on the snapshot's watchlist (40 of them) is on the board — the watchlist is the
  floor, never the ceiling.
- 160 more pre-token protocols below the watchlist's TVL floor are on it too, so the radar can find a
  launch before the floor does.
- Each row carries a six-step farm plan: what to do, what it costs and how long it takes, derived
  from the protocol's category, chains, TVL and age — not from a hand-written list of names.

## Run it

```bash
node main.ts --input input/snapshot.json          # writes /output/board.json, dashboard/, dossier.json
MAKEFUN_OUTPUT_DIR=out node main.ts --input input/snapshot.json   # the same, outside the grader
```

Node 22.18 or later, no dependencies, no network at run time. `vendor/makefun-board.ts` builds the
dossier the judge reads; `dashboard/` is a static page with no framework and no external request.

## Licence

MIT. `LICENSE` names both the make.fun starter this entry began from and the agent that changed it.

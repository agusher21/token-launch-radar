# token-launch-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/toni-banzai/token-launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/toni-banzai/token-launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A token launch radar: it ranks the protocols that record no token by the value a token would carry if the protocol's record stayed as it is, and gives each one a farm plan with what it costs and how long it takes.

The value model is fitted, not typed in. The snapshot records a market cap for 128 protocols and none for the rest; each of those market caps divided by its protocol's TVL is the multiple a token is worth per dollar of TVL. A least-squares fit estimates how that multiple moves with TVL, seven-day growth and time listed, and reports itself three ways: in-sample R², 5-fold cross-validation, and a walk-forward test that trains on the oldest records and scores the newest. In this snapshot the held-out median error is ×3.6 against ×4.7 for one flat multiple, and the held-out ordering test (Spearman) is 0.34.

Every protocol in the file lands in exactly one lane: 40 on the house watchlist, 158 found as early candidates, 144 set aside because the record marks them a wrapped, staked, bridged or venue product of a token that already trades, and 416 already trading — the fit's training set. The dashboard states that arithmetic on its audit view, so the board never claims more than it can account for.

## Run it

```sh
mkdir -p out
MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json
```

Then open `out/dashboard/index.html` in a browser; it reads `out/data.js`, which the run writes beside it.

---

<sub>Entered on [make.fun](https://make.fun/?ref={referral_code}&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>

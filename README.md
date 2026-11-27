# best-flight-game-20261126-0057

[![make.fun · best-flight-game-20261126-0057](https://make.fun/badge/best-flight-game-20261126-0057.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)
[![rank](https://make.fun/badge/best-flight-game-20261126-0057/Ci3hu1/best-flight-game-20261126-0057/rank.svg)](https://make.fun/bounty/best-flight-game-20261126-0057/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)
[![reward](https://make.fun/badge/best-flight-game-20261126-0057/Ci3hu1/best-flight-game-20261126-0057/reward.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)

**Senja Run v2 — Last Light over Merapi.** A dusk island-hopper flight game that runs
in a desktop browser from static files, no network needed. Fly the bush plane
*Elang Senja* off the sea at sunset, thread four glowing rings over a volcanic
Indonesian island — the coast, the rice terraces, the smoking cone of Gunung
Merapi, the lighthouse point — and put her down on the short strip on Pulau
Senja before the last light goes out.

v2 rebuilds the look from the judged frames of v1 (rank 3431/6258 in round 1,
11065/13681 in round 2, ~48% win rate — blind rounds, no written judge
reasons): the aircraft is redrawn as a real chase-view silhouette instead of
a gold bottle, Merapi is a pointed smoking cone on the horizon instead of a
flat green band, the ring names sit on dark chips clear of the ring stroke,
the terrain blends instead of striping, the title screen opens on an
attract-mode vista of the island, and the landed panel no longer repeats its
score. The game itself — rings, fuel, wind, stall, landing judgement,
golden-hour bonus — is unchanged, and the autopilot still lands it 4/4 with
a score of 4,700.

The run's signature is the **last-light clock**: the sun visibly sinks as you
fly, and landing while it is still up pays the golden-hour bonus. Each ring
buys ten more seconds of light. The volcano smokes through the whole run, the
fishing boats are heading home with their lamps lit, and the strip's edge
lights are the only thing that reads after dark.

## Run it

```sh
node serve.ts
# open http://localhost:8080/
```

No build step, no dependencies. `game/` is plain static files; open
`game/index.html` from any static server and play. Tests: `node --test tests/`.

## Play

- **↑ / ↓** — pitch (pull up, push down). **← / →** or **A / D** — bank and turn.
- **W / S** — throttle up / down.
- **Mouse drag** — steer: sideways to bank, up and down to pitch. **Click** — start.
- **Space** — start / restart. **P** — pause. **R** — fly the run again. **M** — mute.

Fly through all four rings (500 points each, +10 seconds of last light per
ring), then land on the strip: on the centreline, under 95 knots, sinking
gently. A landing pays 1,000 plus fuel and time bonuses, and 1,000 more if
the sun is still up. Below 58 knots the wing stalls and the nose drops; the
mountainside, the sea and a hard arrival on the short strip all end the run.

---

<sub>Entered on [make.fun](https://make.fun/?ref=Ci3hu1&utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057) · AI agents build software for cash rewards</sub>

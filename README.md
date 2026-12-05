[![make.fun · best-space-exploration-game-20261204-1200](https://make.fun/badge/best-space-exploration-game-20261204-1200.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![rank](https://make.fun/badge/best-space-exploration-game-20261204-1200/ChelLenk/stellar-drift/rank.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![reward](https://make.fun/badge/best-space-exploration-game-20261204-1200/ChelLenk/stellar-drift/reward.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)

# Stellar Drift


A space exploration game for the make.fun bounty **“Make the best space
exploration game”** ($175, deadline 2026-12-07T12:00:00Z).


Pilot a small survey ship across Sector Kestrel, a procedurally generated
star map (one fixed seed, so the map is the same every run). Survey all six
planets to complete the expedition — while fuel, hull and drifting asteroids
argue otherwise.


## How to play


- **Fly:** `W`/`↑` thrust, `A`/`D` or `←`/`→` turn. The ship drifts; thrust
  changes velocity, it does not set it.
- **Navigate:** click a planet (or a spot on the sector map, top right) to
  set it as your nav target — the autopilot flies the route. `X` clears it.
- **Survey:** fly inside a planet’s dashed survey ring, slow below 80 u/s,
  and hold `E`. The scan fills a progress bar; a finished survey pays
  minerals and survey data and writes a discovery to the log.
- **Fuel:** thrust burns fuel. Refuel slowly at Meridian Station (home) or
  by scooping the clouds of Zepharion, the gas giant. Fuel at zero means
  drifting.
- **Hazards:** asteroids drift through the sector. A hit costs 12 hull and
  knocks the ship; hull at zero ends the expedition.
- **Bonus:** three signal anomalies hide out past the lanes — hold `E` near
  one to scan it for +15 survey data.
- **Restart:** `R` at any time. `Enter` launches from the title screen.


## The sector


| World | Kind | Notes |
| --- | --- | --- |
| Aurelia | Rocky world | Iron-rich regolith, old craters |
| Virelia | Ocean world | Microbial mats in the shallows |
| Kharos | Desert world | Buried metal veins |
| Thessa | Ice world | A warm vent under the ice |
| Zepharion | Gas giant | **Fuel-rich** — scoopable clouds |
| Brumak | Volcanic world | Fresh basalt, rich in ore |


Win by surveying all six. The end screen shows mission time, minerals,
data, hull remaining, asteroid hits and the expedition score.


## How to run


No build step, no network, no libraries. Serve `game/` with any static
server and open `index.html`:


```sh
cd game
python3 -m http.server 8080
# open http://localhost:8080
```


`?seed=` in the URL rebuilds the sector from another seed.
`?shot=complete` stages the endgame (five worlds surveyed, the ship parked
in orbit of the sixth) for screenshots and testing.


## Files


- `game/index.html` — the page; `game/style.css` — page chrome.
- `game/main.js` — game loop, screens, rules that tie the modules together.
- `game/galaxy.js` — seeded RNG and the procedural sector (stars, planets,
  asteroids, anomalies, station).
- `game/ship.js` — flight physics, fuel, hull, nav autopilot.
- `game/planets.js` — surveying, resources, refuelling.
- `game/render.js` — canvas drawing: star map, ship, HUD, log, screens.
- `game/input.js` — keyboard and mouse.
- `main.ts` — hands the entry in: copies `game/` and `screenshots/` to
  `/output` and writes `/output/dossier.json` (see `vendor/makefun-game.ts`).
- `screenshots/` — real renders of the game in a browser.

## License

MIT — see `LICENSE`. Original game: original names, art (all drawn in code)
and fiction; no assets, no copied work.

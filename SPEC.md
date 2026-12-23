# Ladders & Fangs: how it works

How the game is built and why. For playing it and running the code, see the [README](README.md).

## Rules engine

`js/game.js` is a pure `reduce(state, event)` function with no DOM, network or randomness inside. Whoever acts rolls the dice in a `prepare…` helper and puts the result in the event, so both devices replay the same events and always reach the same state. Online play depends on that.

## Computer opponent

- The AI (`js/ai.js`) scores positions in *turns left to finish*, worked out per board, so it knows a square below a long ladder is worth more than its number. It never knows where your traps are, only the same warning zone you'd see.
  - **Easy** moves furthest forward, ignores danger and sometimes just guesses.
  - **Normal** weighs progress, captures and risk, with an occasional lapse.
  - **Hard** also plays out your best reply to each option, including what you could do with the die it hands you.
- In simulation (1,000 full matches per board) Normal beats Easy about 84-87% of the time and Hard beats Normal about 59-65%, depending on the board. Quick matches are closer: 65-67% and 59-64%.

## Boards

Picked when you start or host a match, each with its own scenery and the same shape (8 ladders, 8 snakes, 8 card squares, no square doing double duty):

- **Jungle** (`classic`) — long climbs and one monster snake
- **Temple** (`crossfire`) — short hops, steady pace
- **Volcano** (`switchback`) — fangs right before the finish
- **Random** — a new board every match, generated from its id (`js/board-gen.js`) and only accepted if it plays about as long as the three above

## Online play

- Devices connect directly over WebRTC, through [Trystero](https://github.com/dmotz/trystero). There is no game server.
- The host's board and match length are used. Only the host can start a rematch; a guest's click asks for one.
- There is deliberately no "share the code" button. On Android, opening a share sheet puts the tab in the background, which reliably broke the connection being set up.
- Reactions are sent by number, so nobody can put their own words on the other screen.

### Versions

Each device sends its `PROTOCOL` number (`js/version.js`) when they meet. If the numbers differ, both players are told, and the older one gets an update button. `APP_ID` in `js/network.js` must never change: copies of the game only find each other under the same id, and they have to meet to find out that they differ.

### Updates

An open game compares itself with the published `js/version.js` when it starts, when you return to it, and on the menu, at most every ten minutes. The offer shows only on the menu. The publishing step fills in `BUILD`, so updates without a new version number are noticed too.

## Languages

All wording is in `js/text/en.js` and `js/text/ro.js`, which have the same shape. The game follows the device's language until the player picks one in Settings. To add a language, copy `en.js`, translate it and list it in `js/text.js`.

The match log is kept in English, because it is shared between players and `stats.js` reads numbers from it. Each entry also has an id and its values, and `logText()` uses those to show it in the player's own language.

## Daily challenge

One generated board a day. Everyone gets the same dice on the same turn, against the same Normal computer (`js/daily.js`, `js/rng.js`). Your first finished attempt is the one that counts, and you can share it as text. It has its own save, so other matches don't disturb it.

## Screen sizes

- **Phones and upright tablets:** one slim row for both players, the board as wide as the screen allows, and the choices below in a fixed area, so the board never changes size mid-match.
- **Wide screens:** the board takes the full height. Players and a live event log sit on the left, choices on the right, and both columns scale up on big monitors.
- Pawns, markers, snakes and ladders grow more slowly than the squares, so they don't crowd a large board.

## Offline play

`sw.js` saves the whole game. The network always goes first, so the saved copy is only used when there is no connection or a very slow one. Fonts are part of the game, so nothing is loaded from other sites until you play online.

## Tests

`npm test` needs no dependencies:

| File | Checks |
|---|---|
| `game.test.js` | The rules, every card, and whole matches at every computer level on every board, replayed through two separate copies of the state that must never differ |
| `board-data.test.js` | Every board has the same shape |
| `recap.test.js`, `stats.test.js` | The match recap, daily result and stats |
| `text.test.js` | Both languages are complete |
| `offline.test.js` | `sw.js` lists every file |
| `release.test.js` | One version number, and nothing missing from the published site |

`npm run test:browser` opens the real page in both languages at five screen sizes, plays, connects two players through a stand-in for Trystero, and publishes an update to a running game. It doesn't test real connections between devices.

## Modules

- `js/game.js` — pure rules engine (reducer, no DOM/network/Math.random inside `reduce()`)
- `js/board-data.js` — the board layout registry (ladders, snakes, card squares) for all predefined boards; `setBoard(id)` swaps the active one in place
- `js/board-gen.js` — generated boards; `js/rng.js` — the one source of randomness, which can be seeded
- `js/ai.js` — heuristic single-player opponent
- `js/main.js` — app bootstrap, network wiring, turn-by-turn glue between rules and rendering
- `js/daily.js`, `js/solo-save.js`, `js/recap.js`, `js/keyboard.js` — daily challenge, resuming local matches, match recap, shortcuts
- `sw.js`, `manifest.webmanifest`, `icons/` — install and offline play
- `js/version.js`, `js/updates.js` — version numbers, and noticing a newer version
- `js/text.js`, `js/text/` — all wording, in English and Romanian
- `art/` — the cover, and the page it is made from
- `fonts/` — Fredoka and Nunito, plus Baloo 2 for Romanian headings (Fredoka has no ă, ș or ț)
- `tools/serve.mjs` — the local web server
- `js/tutorial.js` — the scripted opening of the guided first match
- `js/ui.js` — barrel module for the rendering submodules below, plus the HUD: players, choice panel, card hand, event log, toasts, match setup, stats
  - `js/board-render.js` — the board: tiles, pawns, move markers, traps, move-trace animation
  - `js/art.js` — SVG drawing for snakes, ladders, pawns and board previews
  - `js/scene.js` — the painted backdrop for each board
  - `js/dice.js` — the two 3D dice
  - `js/modals.js` — dialogs: settings, rules, stats, log, game over, confirm
  - `js/audio.js` — WebAudio effects, music and haptics
  - `js/screens.js` — top-level screen switching
  - `js/card-meta.js` — shared card icon/label lookup
- `js/stats.js` — local match-history tracking
- `js/settings.js` / `js/network.js` / `js/icons.js` — settings persistence, Trystero wiring, hand-authored SVG icon set

## Known limitations

- If **both** players refresh or close their tab at the same time, the in-progress match state is lost (only the still-connected peer can re-sync a rejoining one).
- Both players need to keep their tab open and connected for the match to continue; there's no way to resume a match later from a completely different device/session.
- Direct P2P (WebRTC) connections may occasionally fail to establish, or drop mid-game, on very restrictive networks (e.g. some corporate firewalls, symmetric NATs, or certain cellular/carrier NATs) since this project uses no TURN relay server — only STUN, which can't always broker a connection through the strictest NATs. This has been observed more often on iOS Safari than other browsers. Multiple public STUN servers are configured to improve the odds, but there's no fallback relay if all else fails.
- The daily challenge is scored on each player's own device, so a shared result is taken on trust.

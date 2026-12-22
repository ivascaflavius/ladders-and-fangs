# Ladders & Fangs

A strategy twist on Snakes & Ladders. Play a friend online (P2P, no server), share one device, take on the computer, or try the daily challenge. Installable, and everything except online play works offline.

**Play now:** https://ivascaflavius.github.io/ladders-and-fangs/

## How to play

- Each player has **2 pawns**, both starting off the board. First to get **both to square 100** wins.
- **Two dice, use one.** On your turn there are two dice on the table. Use one of them on either pawn — **the other goes to your opponent**, who then rolls only one fresh die. So every move is two decisions: where you go, and what you hand over.
- **Overshoot 100 and you bounce back**, so no roll is wasted near the finish.
- Land exactly on a rival pawn to send it back to the start, unless the square is **safe** (ladder bottoms, snake heads, square 1 and 100).
- You can't put both your pawns on one square (except 100).
- Land on a **card square** to pick one of **two** cards (max 2 held, both hands are open). If you're more than 30 combined squares behind, you pick from **three**.
  - **Shield** — when a snake bites, choose whether to spend it and stay put.
  - **Swap** — instead of rolling, trade places between one of your pawns and a rival's. Finished pawns are locked.
  - **Double** — after rolling, use *both* dice and pass none on.
  - **Trap** — free to play before rolling. Hide it on an ordinary empty square; a rival who lands there is knocked back **12**. They see a striped six-square zone that contains it, never the exact square. Shield doesn't stop it.
  - **Reroll** — after rolling, throw both dice again (even one you were passed).
  - **Flip** — after rolling, turn one die to its opposite face: 1 and 6, 2 and 5, 3 and 4.

Every option shows what it does before you commit: ladder, fang, capture, card, trap zone, the die it leaves behind, and the **risk** — the exact chance of being captured next turn, counting the die you'd hand over. You can tap the option or its marker on the board.

**Learn to play** on the menu starts a guided first match: seven scripted turns, then you play on against Easy.

### Match length

**Full** is two pawns each. **Quick** is one pawn each and takes about half as many turns. Pick it when you start or host a match.

### Daily challenge

One generated board a day. Everyone gets the same dice on the same turn, against the same Normal computer (`js/daily.js`, `js/rng.js`). Your first finished attempt is the one that counts, and you can share it as text. It has its own save, so other matches don't disturb it.

### Two players, one device

Take turns on the same screen. If the next player has a hidden trap, the board is covered until they take the device. These matches don't count towards your stats.

### Picking up where you left off

Matches against the computer, on one device and the daily are saved after every move (`js/solo-save.js`). Close the tab or leave, then use **Continue match** on the menu. Starting a new match replaces the saved one.

### Keyboard

Space rolls, 1–9 pick a move, Q and W play a card, Esc cancels or pauses.

### Host or Join

- **Host a Game** generates a short room code — read or type it out to your opponent (there's deliberately no "share via link/app" button: on Android, backgrounding the tab to open a share sheet was found to reliably break the in-progress WebRTC handshake, sometimes unrecoverably, so the code is meant to be passed along without ever leaving the tab).
- **Join a Game** connects you to their code.
- The **host's** board choice (see [Boards](#boards) below) is the one used for the match — a joining guest's own pick is ignored.
- No accounts, no server: connections are made peer-to-peer over WebRTC via [Trystero](https://github.com/dmotz/trystero).
- When your opponent's connection drops mid-match, you'll see a reconnect toast the moment they (or you, after a refresh) come back — not just a disconnect notice.
- The speech-bubble button sends one of six preset reactions.
- **Rematch** on the game-over screen starts a fresh match without a trip back to the main menu. In a P2P match the host is authoritative for starting it (a guest's click just asks the host to).

### Play vs Computer

- No opponent handy? **Play vs Computer** starts an instant local match against an AI opponent — no room code, no networking.
- The AI (`js/ai.js`) scores positions in *turns left to finish*, worked out per board, so it knows a square below a long ladder is worth more than its number. It never knows where your traps are, only the same warning zone you'd see.
  - **Easy** moves furthest forward, ignores danger and sometimes just guesses.
  - **Normal** weighs progress, captures and risk, with an occasional lapse.
  - **Hard** also plays out your best reply to each option, including what you could do with the die it hands you.
- In simulation (1,000 full matches per board) Normal beats Easy about 84-87% of the time and Hard beats Normal about 59-65%, depending on the board. Quick matches are closer: 65-67% and 59-64%.

## Theme, sound & settings

- **Dark Theme** toggle (on by default), with a light version of every board.
- **Effects** and **Music** have separate volume sliders; **Sound** mutes everything. All audio is synthesised in the browser. The music has a mood per board and tenses up as someone nears 100.
- The 40-second **turn timer** always runs online. It's off by default in local matches; switch it on in Settings.
- If a match tab is backgrounded while it's your turn to roll, the tab title flashes ("🎲 Your turn!").

### Boards

Picked when you start or host a match, each with its own scenery and the same shape (8 ladders, 8 snakes, 8 card squares, no square doing double duty):

- **Jungle** (`classic`) — long climbs and one monster snake
- **Temple** (`crossfire`) — short hops, steady pace
- **Volcano** (`switchback`) — fangs right before the finish
- **Random** — a new board every match, generated from its id (`js/board-gen.js`) and only accepted if it plays about as long as the three above

In a P2P match the host's board is used — see [Host or Join](#host-or-join).

## Screen sizes

- **Phones and upright tablets:** one slim row for both players, the board as wide as the screen allows, and the choices below in a fixed area, so the board never changes size mid-match.
- **Wide screens:** the board takes the full height. Players and a live event log sit on the left, choices on the right, and both columns scale up on big monitors.
- Pawns, markers, snakes and ladders grow more slowly than the squares, so they don't crowd a large board.

## Match recap

The game-over screen charts who was ahead after every turn and names the turn that swung the match most (`js/recap.js`).

## Match stats

Your own local play history (games played, win rate, win rate vs the AI, longest single ladder climb/snake slide, and how many of your traps have sprung) is kept in `localStorage` and shown on the main menu once you've played at least one match. It's per-browser/device, not synced anywhere.

A **by-board breakdown** (games played and win rate on each board you've actually played) shows up underneath — only boards you've tried appear, in the same order as the board picker.

## Running locally

This is a static site with ES modules, no build step, no bundler:

```
npx serve .
```

(or any other static file server — module imports need `http(s)://`, so opening `index.html` directly via `file://` won't work in most browsers).

## Tests

The rules engine (`js/game.js`) is a pure `reduce(state, event)` function with no DOM/network dependencies, so it's covered by a plain `node:test` suite — no build step or extra dependencies needed:

```
npm test
```

This covers the dice, finishing, landing effects, every card, trap zones, that move previews match what the engine does, that the guided match's script is legal, and — most importantly — whole matches at every AI level on every board, replayed through two independent copies of state that must never diverge. That invariant (both P2P peers always reach identical state from the same event stream) is what the multiplayer model depends on.

`tests/board-data.test.js` covers the board registry itself: switching boards, the unknown-id fallback, and a fairness invariant check (8 ladders/8 snakes/8 card squares, no square doing double duty) run against every predefined board.

`tests/recap.test.js` covers the match recap and the daily result. `tests/offline.test.js` checks that the service worker's file list is complete, so **a new file in `js/` has to be added to `sw.js`**.

`tests/stats.test.js` covers `stats.js`'s per-board breakdown (a tiny in-memory `localStorage` shim stands in, since `node:test` doesn't provide one) — games/wins tracked independently per board, the classic-board fallback when a match has no `boardId`, and backward compatibility with stats saved before this feature existed.

## Tech stack

- Vanilla HTML/CSS/JavaScript (ES modules), no frameworks
- [Trystero](https://github.com/dmotz/trystero) for serverless WebRTC multiplayer (torrent strategy by default)
- No backend, no database — deploys as a static site to GitHub Pages

### Module layout

- `js/game.js` — pure rules engine (reducer, no DOM/network/Math.random inside `reduce()`)
- `js/board-data.js` — the board layout registry (ladders, snakes, card squares) for all predefined boards; `setBoard(id)` swaps the active one in place
- `js/board-gen.js` — generated boards; `js/rng.js` — the one source of randomness, which can be seeded
- `js/ai.js` — heuristic single-player opponent
- `js/main.js` — app bootstrap, network wiring, turn-by-turn glue between rules and rendering
- `js/daily.js`, `js/solo-save.js`, `js/recap.js`, `js/keyboard.js` — daily challenge, resuming local matches, match recap, shortcuts
- `sw.js`, `manifest.webmanifest`, `icons/` — install and offline play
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

- Both players need the same version of the game. A tab still running an older version can't join a new room (they use separate room namespaces), so refresh if a code isn't found.
- If **both** players refresh or close their tab at the same time, the in-progress match state is lost (only the still-connected peer can re-sync a rejoining one).
- Both players need to keep their tab open and connected for the match to continue; there's no way to resume a match later from a completely different device/session.
- Direct P2P (WebRTC) connections may occasionally fail to establish, or drop mid-game, on very restrictive networks (e.g. some corporate firewalls, symmetric NATs, or certain cellular/carrier NATs) since this project uses no TURN relay server — only STUN, which can't always broker a connection through the strictest NATs. This has been observed more often on iOS Safari than other browsers. Multiple public STUN servers are configured to improve the odds, but there's no fallback relay if all else fails.
- The daily challenge is scored on each player's own device, so a shared result is taken on trust.

## License

MIT

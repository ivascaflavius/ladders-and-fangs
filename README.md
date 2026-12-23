![Ladders & Fangs: a jungle board with snakes, ladders and pawns, and a big red snake](art/cover.png)

# Ladders & Fangs

A strategy twist on Snakes & Ladders. Play a friend online (P2P, no server), share one device, take on the computer, or try the daily challenge. In English and Romanian. Installable, and everything except online play works offline.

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

A **Full** match is two pawns each. **Quick** is one pawn each and takes about half as many turns.

## Ways to play

- **Computer:** Easy, Normal or Hard. It never knows where your traps are.
- **One device:** take turns on the same screen. The board is covered if the next player has a hidden trap.
- **Online:** one player hosts and reads out a five-character code, the other types it in. The two devices connect directly.
- **Daily challenge:** one board a day, with the same dice for everyone. Your first finished attempt counts.

There are three boards, **Jungle**, **Temple** and **Volcano**, plus a **Random** one that's new every match. **Learn** on the menu is a guided first match of about two minutes.

Matches that aren't online are saved after every move, so you can close the game and continue later.

## Good to know

- Online, both players need compatible versions. If they differ, the game says who has to update.
- Some networks block direct connections between players. If you can't connect, try another network, such as home Wi-Fi.
- Your name, stats and matches stay on your device. Playing online shows your internet address to the other player and to the services that help you find each other.

## Run it yourself

There's no build step and nothing to install. You need Node 22 or later:

```
npm start
```

Then open http://localhost:8080. Run the tests with:

```
npm test
```

The browser tests need Playwright. Run `npm install` and `npx playwright install chromium` once, then:

```
npm run test:browser
```

### Change it

[SPEC.md](SPEC.md) explains how it all works. Three things to remember:

- List new files in `sw.js`, so they work offline. A test checks this.
- Raise `PROTOCOL` in `js/version.js` whenever game events or the match state change shape.
- Raise `APP_VERSION` there, and the version in `package.json` and `package-lock.json`, when a release is worth a number.

### Publish it

A push to `main` runs all the tests and publishes to GitHub Pages only if they pass. It needs one setting on GitHub: **Settings → Pages → Source → GitHub Actions**. In a fork, change the web addresses in `index.html` and `js/daily.js` too.

## Credits

Design and concept by [Flavius Ivașca](https://github.com/ivascaflavius), built and improved with AI assistance (Claude Code).

Online play uses [Trystero](https://github.com/dmotz/trystero) by Dan Motzenbecker, under the MIT license.

## License

[MIT](LICENSE). The bundled fonts, Fredoka, Nunito and Baloo 2, are under the SIL Open Font License (see [fonts/](fonts)).

# Chess Review Lab

A dark, responsive browser-based chess game review website. It imports PGN, replays a game, and analyzes positions locally with the full Stockfish 19 single-threaded WebAssembly engine (not the Lite build).

## Included
- Paste a PGN and load a game.
- Replay moves on an interactive move timeline and board.
- Analyze every position with Stockfish 19 in a browser Web Worker.
- Show evaluations, principal variations, and approximate Best / Excellent / Good / Inaccuracy / Mistake / Blunder labels.
- PGN analysis runs on the visitor's device; the app has no game-account login or server-side PGN upload.
- Vercel and Netlify build configuration is included.

## Publish

This is a source project, not a hosted website yet. To publish it, upload the project folder to a Git repository and import that repository into a static hosting service. The included `vercel.json` and `netlify.toml` configure the build automatically.

Build settings if the host asks:
- Build command: `npm run build`
- Output folder: `dist`
- Node: 20 or newer

The host installs dependencies. The `postinstall` script copies the Stockfish worker and matching WASM file into `public/engine/` before the build. The full single-threaded engine does not require special cross-origin-isolation headers. It is roughly 95 MB including its WebAssembly binary, so the first visit may take a while to download; browsers can cache it for later visits.

## Run locally

Requires Node.js 20+.

```sh
npm install
npm run dev
```

Production build:

```sh
npm run build
npm run preview
```

## Important accuracy notes

- The included engine is Stockfish.js 19.0.1, the full single-threaded WebAssembly build (`stockfish-19-single.js` + `stockfish-19-single.wasm`), not the Lite build. It uses the full Stockfish 19 engine/network. It is single-threaded for compatibility with static hosting and does not require cross-origin-isolation headers. Expect an approximately 95 MB first-time engine download; browser caching should make later visits faster.
- Move labels are approximate categories calculated from evaluation changes between consecutive positions. They are not official Chess.com labels. Brilliant-move detection and human-style explanations are not implemented in this version; the app shows the engine's evaluation and principal variation instead.
- The project is for importing/reviewing completed games, not for live in-game Chess.com overlays. It does not calculate or display an Elo/rating change because a PGN alone does not provide enough information to calculate a reliable rating change.
- The Stockfish engine is distributed under GPL-3.0. Keep its notices and provide access to the corresponding source when publishing. Source and build information: https://github.com/nmrugg/stockfish.js/tree/v19.0.1 and https://www.npmjs.com/package/stockfish/v/19.0.1 . The upstream engine is at https://github.com/official-stockfish/Stockfish .

## Engine details

The full single-threaded worker and matching WASM file are copied from the pinned `stockfish@19.0.1` package by `scripts/copy-engine.mjs`. The `.js` and `.wasm` files must stay together under `/engine/` when deployed. The package also contains Lite builds, but this project explicitly copies only `stockfish-19-single.js` and `stockfish-19-single.wasm`.

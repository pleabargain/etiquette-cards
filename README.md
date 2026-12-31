# Modern Etiquette — contemporary etiquette cards

A small WebAssembly web app with 60 contemporary etiquette cards across 10 everyday categories.

**Live site:** https://pleabargain.github.io/etiquette-cards/

## What it does

- Pick one of 10 categories, or **All categories**.
- Press **Generate new etiquette** to get a random card. It never repeats the card on screen when another card is available.
- Step through a category one by one with **Previous** / **Next**, or the arrow keys. When you pick a category, the app starts at its first card.
- Press **Share this card** to share the card text and a direct link (`#card=N`). The Web Share API is used when the browser has it; otherwise the text and link are copied to the clipboard. Opening a shared link selects that card and its category.

Categories:

1. Meeting new people
2. Dining
3. Dining in a restaurant
4. Entering and exiting a building
5. Entering and exiting a car
6. Entering and exiting an elevator
7. Smoking and vaping
8. Keeping your voice down
9. When to be quiet
10. Reacting to outrageous clothing

## How it is built

- **Blood** (https://github.com/anomalyco/blood, v0.0.28) compiles `main.blood` to `etiquette.wasm` (`wasm32-unknown-unknown`, cdylib).
- The wasm module holds all cards, category names and blurbs, the catalog JSON, and the selection logic. Exports: `card_count`, `category_count`, `catalog_len`, `catalog_json`, `pick_random`, `next_card`, `previous_card`, `category_of`.
- `index.html`, `styles.css` and `app.js` are a static front end with no dependencies. `app.js` loads `etiquette.wasm` and renders the cards. It has no server and no build step.
- The Blood source has 6 unit tests (`blood test --engine vm`).

## Files

| Path | Purpose |
| --- | --- |
| `main.blood` | Card data, catalog JSON builder, wasm exports and tests |
| `package.blood` | Blood package manifest |
| `etiquette.wasm` | Compiled WebAssembly module (built by `build.sh` and by the deploy workflow) |
| `index.html`, `styles.css`, `app.js` | Web front end |
| `build.sh` | Runs Blood checks, tests and lint, then rebuilds `etiquette.wasm` |
| `.github/workflows/pages.yml` | Builds the wasm with Blood on every push to `main` and deploys the site to GitHub Pages |

## Rebuild

Needs Blood 0.0.28, Clang 16+ with the wasm32 target, and `wasm-ld`.

```sh
curl -fsSL https://blood-lang.org/install.sh | sh
export PATH="$HOME/.blood/bin:$PATH"
./build.sh
```

`build.sh` uses a system `clang`/`wasm-ld` on `PATH`, or a wasi-sdk placed at `~/tools/wasi-sdk-*/bin` or `~/wasi-sdk-*/bin`.

## Deploy

GitHub Pages is set to deploy from GitHub Actions. On each push to `main`, the workflow installs Blood and Clang, runs `./build.sh`, copies `index.html`, `styles.css`, `app.js` and the freshly built `etiquette.wasm` into `_site`, and publishes `_site`.

## Preview locally

```sh
python3 -m http.server 3000
# open http://localhost:3000/
```

Serve the folder over HTTP. Browsers block `fetch` of the wasm file on `file://` pages.

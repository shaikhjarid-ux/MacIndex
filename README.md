# [MacIndex](https://shaikhjarid-ux.github.io/MacIndex/)

A small search page for Mac software and games. Pick Software or Games, type a search, and you get Google web results limited to a hand-picked set of sites. A Support Me button links to the project's GitHub and a crypto support address.

It's a plain static site: no build step, no dependencies.

## Features

- Software / Games switch, with shareable links like `?tab=games&q=hades`
- Google Programmable Search results, restyled for dark mode
- Quick refinements (for example "Apple Silicon") that add words to your Google search. They aren't real filters
- Support Me panel: crypto support address (with copy button) and GitHub link
- Keyboard: `/` or `Ctrl/Cmd+K` to search, `Alt+1` / `Alt+2` to switch mode, `Esc` to clear

## Using it

Type a search and press Enter. Switch between Software and Games with the toggle. Tap a refinement to add its words to the search, tap it again to remove it.

## Configuration

Everything lives in `config.json`:

- `cse.software` and `cse.games`: the Google Programmable Search engine ID (`cx`) and the list of sites that engine searches. A site can be a plain domain (`brew.sh`, which covers its subdomains) or a domain with a path (`github.com/iCHAIT/awesome-macOS`, which covers only that path). The list here should match the engine's "Sites to search" setting in Google, with "Search the entire web" turned off.
- `filters`: the quick refinements for each mode (`label` is the button, `term` is what gets added to the search).
- `suggestions`: the example searches on the home screen.
- `sources`: the direct-search links. `{query}` in a URL is replaced with the search.

You can edit sources without touching the file. Type a command into the search box (they aren't listed anywhere on the page):

| Command | Does |
| --- | --- |
| `/add <software\|games> <url> [name] [--login]` | Add a direct-search source |
| `/remove [software\|games] <name>` | Remove a source |
| `/admin` | Open the Source Manager |
| `/export` | Download `config.json` with your changes |
| `/reset` | Drop your local changes |

For `/add`, search for `TEST` on the site and paste that address; `TEST` (or the value of `?q=`, `?s=` and similar) becomes the search term. These commands work for anyone who types them, but they only change that visitor's own browser. To publish a change, run `/export`, replace `config.json` in the repo and push.

## Files

`index.html`, `styles.css`, `tokens.css` and `app.js` are the page (system fonts only: a serif for the wordmark and headings, a monospace for labels). `engine.html` and `engine.js` load one Google engine inside a frame, so the two engines never share a page. `gsc-override.css` restyles Google's results. `lib.js` holds the helpers the tests also use. `404.html` is shown for any missing address. `_headers` sets security and cache headers, but only on Cloudflare Pages: GitHub Pages ignores it, which is why `index.html` also carries its own Content-Security-Policy tag.

**Updating on GitHub Pages:** keep every file name exactly as above. A file called `app (1).js` is not `app.js` and the page will not load it. The script and style links end in `?v=…`, and `app.js` has a matching `APP_VERSION`; change them together whenever you change those files, so browsers never mix old and new versions.

## Search from your browser's address bar

Add MacIndex as a custom search engine with this address (`%s` is where your browser puts the search): `https://shaikhjarid-ux.github.io/MacIndex/?q=%s`. For games: `https://shaikhjarid-ux.github.io/MacIndex/?tab=games&q=%s`.

## Run locally

```bash
python3 -m http.server 8080
```

Open http://localhost:8080. Opening `index.html` straight from disk won't work, because the page loads `config.json`.

## Deploy

**GitHub Pages** (current): Settings, Pages, deploy from the main branch, root folder. Each push redeploys; it can take a minute or two, and browsers may cache files for about ten minutes, hence the `?v=` numbers above.

**Cloudflare Pages** (optional): connect the repo, framework preset None, no build command, output directory `/`. The `_headers` file then applies.

## Tests

```bash
node --test tests/unit.test.mjs     # Node 20 or newer
python3 tests/e2e.py                # needs: pip install playwright && playwright install chromium
python3 tests/e2e_support.py        # Support Me, refinements, cleaned-up Google results
python3 tests/e2e_layout.py         # layout at 320 / 390 / 768 / 1280px, no-results and error states
BEFORE=/path/to/older/copy python3 tests/e2e_design.py   # grid alignment, centred text, tab underline, status line, and that the Google result cards are unchanged vs an older copy
```

The browser tests swap Google's script for a stand-in, so they test MacIndex, not what Google returns.

## Notes

- If a site changes its search address, edit its URL in `config.json` or the Source Manager.
- Google's ads and "Powered by Google" line are restyled but left visible, as the free engine requires.
- The main page has a strict Content-Security-Policy (in `index.html`, and in `_headers` on Cloudflare). If you add an analytics script, allow it in both.
- MacIndex only links to other sites and isn't affiliated with Apple.


## Two Google engines for Games

`config.json` → `cse.games` has the main engine in `cx` and extra engines in `extraCx` (currently `1468e5d5ac2694c95`, the hybrid/multi-platform sites engine that adds "Mac" OR "macOS" on Google's side). When a tab has extra engines, `engine.html` shows one engine under another inside the same results frame, hides any page an earlier engine already showed, and reports one combined count and height. If one engine is empty or fails, the other's results still show; only when all fail or are empty does the normal error / "no results" message appear. Software has no extra engines and works as before. In the Source Manager (`/admin`), the Games card has an "Extra engine IDs" box (comma separated).

## Install as an app (PWA)

MacIndex is an installable web app, still a plain static site (no backend, no installer): `manifest.json`, `sw.js` and `icons/`.

- Safari on Mac: File → Add to Dock. iPhone/iPad: Share → Add to Home Screen. Chrome / Edge (Mac, Windows, Android): the footer's "Install MacIndex" link uses the browser's own install prompt, or shows where to click if the browser doesn't offer one. Firefox on computers can't install sites, so no link is shown there.
- `sw.js` only keeps MacIndex's own static files. It never caches `engine.html` or anything from Google, so search results are always live. Offline you get the page, not results.
- Bump the version in four places together: `?v=` in `index.html` and `engine.html`, `APP_VERSION` in `app.js`, and `VERSION` in `sw.js`. `python3 tests/e2e_pwa.py` checks they agree.

## Search both categories

A switch under the search box ("Search both categories", with an (i) hint) searches Software and Games together: Software's engine plus Games' engines, results merged and de-duplicated. Choosing a tab turns it off. The choice is kept on the device (`macindex.all`), and a search address carries `all=1`, so a shared link opens the same way. Tests: `python3 tests/e2e_all.py`.

## Link previews

`og-image.png` (1200x630) plus Open Graph / Twitter tags in `index.html`. Previews need absolute addresses, so they point at the GitHub Pages copy; change those two URLs if the site moves.

## Music credits
bg-normal.mp3: Creo - Flow
bg-cute.mp3: 2SCOOPS - Donuts [NCS Release] (NCS: https://ncs.io)

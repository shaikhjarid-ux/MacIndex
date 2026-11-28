# [MacIndex](https://shaikhjarid-ux.github.io/MacIndex/)

A small search page for Mac software and games. Pick Software or Games, type a search, and you get Google web results limited to a hand-picked set of sites. The Sources button shows which sites those are, and has links that open each site's own search.

It's a plain static site: no build step, no dependencies.

## Features

- Software / Games switch, with shareable links like `?tab=games&q=hades`
- Google Programmable Search results, restyled for dark mode
- Quick refinements (for example "Apple Silicon") that add words to your Google search. They aren't real filters
- Sources panel: what Google searches, and which sites you can search directly
- Keyboard: `/` or `Ctrl/Cmd+K` to search, `Alt+1` / `Alt+2` to switch mode, `Esc` to clear

## Using it

Type a search and press Enter. Switch between Software and Games with the toggle. Tap a refinement to add its words to the search, tap it again to remove it. Open **Sources** to see the sites behind the results and to search any of them directly.

## Configuration

Everything lives in `config.json`:

- `cse.software` and `cse.games`: the Google Programmable Search engine ID (`cx`) and the list of sites that engine searches. A site can be a plain domain (`brew.sh`, which covers its subdomains) or a domain with a path (`github.com/iCHAIT/awesome-macOS`, which covers only that path). The list here should match the engine's "Sites to search" setting in Google, with "Search the entire web" turned off. The Sources panel can copy the list in Google's format.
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

`index.html`, `styles.css`, `tokens.css` and `app.js` are the page. `engine.html` and `engine.js` load one Google engine inside a frame, so the two engines never share a page. `gsc-override.css` restyles Google's results. `lib.js` holds the helpers the tests also use. `_headers` sets security and cache headers for Cloudflare Pages.

## Run locally

```bash
python3 -m http.server 8080
```

Open http://localhost:8080. Opening `index.html` straight from disk won't work, because the page loads `config.json`.

## Deploy on Cloudflare Pages

1. Push the repo to GitHub.
2. In the Cloudflare dashboard go to Workers & Pages, Create, Pages, Connect to Git, and choose the repo.
3. Framework preset: None. Build command: leave empty. Build output directory: `/`. Root directory: `/`.
4. Save and deploy. Each push to the main branch redeploys.

## Tests

```bash
node --test tests/unit.test.mjs     # Node 20 or newer
python3 tests/e2e.py                # needs: pip install playwright && playwright install chromium
```

The browser tests swap Google's script for a stand-in, so they test MacIndex, not what Google returns.

## Notes

- If a site changes its search address, edit its URL in `config.json` or the Source Manager.
- Google's ads and "Powered by Google" line are restyled but left visible, as the free engine requires.
- The main page has a strict Content-Security-Policy (see `_headers`). If you enable Cloudflare Web Analytics, its script will be blocked until you allow it there.
- MacIndex only links to other sites and isn't affiliated with Apple.

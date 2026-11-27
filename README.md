# MacIndex

A fast, keyboard-first search engine for **Mac software and games**. One search bar, two modes (Software | Games), and two layers of results:

1. **Web results**: Google Programmable Search over curated, legitimate sources (GitHub, Homebrew, MacUpdate, Mac App Store, Setapp, Steam, GOG, itch.io, Mac Source Ports, Macintosh Garden), restyled to match the dark UI.
2. **Direct Search**: pills that open each site's own search page, pre-filled with your query, in a new tab (so your browser's existing logins and cookies apply).

Static site. No build step, no dependencies. Hosts free on GitHub + Cloudflare Pages.

```
index.html        page structure, sources modal, admin drawer
styles.css        dark UI (Raycast / Linear / macOS look), toasts
gsc-override.css  re-skins Google CSE results
config.json       sources, CSE IDs and domains, filters, PIN
app.js            everything else
_headers          Cloudflare Pages security + cache headers
```

---

## 1. Run it locally

`config.json` is loaded with `fetch`, so open it over HTTP (not by double-clicking `index.html`):

```bash
cd macindex
python3 -m http.server 8080
# open http://localhost:8080
```

Direct Search works immediately. Web results need the two Google engine IDs (next step).

## 2. Create the two Google Programmable Search Engines

Do this twice, once for **Software** and once for **Games**.

1. Go to <https://programmablesearchengine.google.com/> and sign in.
2. Click **Add** (or **Create**).
3. Name it (for example `MacIndex Software`).
4. In **What to search**, choose **Search specific sites** and paste the site list. The easiest way: open MacIndex, click **Sources** (top right), and press **Copy Site List for Google CSE** in the matching section, then paste it. The lists are:
   - **Software:** `github.com`, `formulae.brew.sh`, `macupdate.com`, `apps.apple.com`, `setapp.com`
   - **Games:** `store.steampowered.com`, `gog.com`, `itch.io`, `macsourceports.com`, `macintoshgarden.org`, `apps.apple.com`
5. Create it, then open **Overview** and copy the **Search engine ID** (the `cx` value).
6. Paste it into `config.json`:

```json
"cse": {
  "software": { "cx": "YOUR_SOFTWARE_CX", ... },
  "games":    { "cx": "YOUR_GAMES_CX", ... }
}
```

You can also paste them later from the in-app Source Manager (see "Secret commands").

> The free CSE tier shows ads and a small "Powered by Google" line. MacIndex restyles them to fit but does not hide them, which keeps you within Google's terms.

## 3. Put it on GitHub

```bash
cd macindex
git init
git add .
git commit -m "MacIndex"
git branch -M main
# create an empty repo on github.com first, then:
git remote add origin https://github.com/<you>/macindex.git
git push -u origin main
```

## 4. Deploy on Cloudflare Pages (free)

1. Cloudflare dashboard, **Workers & Pages**, **Create**, **Pages**, **Connect to Git**.
2. Pick your `macindex` repo.
3. Build settings: **Framework preset** `None`, **Build command** empty, **Build output directory** `/` (or leave blank).
4. **Save and Deploy.** You get `https://<project>.pages.dev`. Every `git push` redeploys.

### Use it as your browser's search engine

Add a custom search engine with this URL (`%s` is your query):

```
https://<project>.pages.dev/?q=%s
https://<project>.pages.dev/?tab=games&q=%s
```

Searches are bookmarkable and shareable: `?tab=games&q=hades`.

---

## Keyboard shortcuts

| Key | Action |
| --- | --- |
| `/` or `⌘K` / `Ctrl K` | Focus the search box |
| `Esc` | Clear the box, then blur |
| `Tab` (in the search box) | Switch Software / Games |
| `Alt+1` / `Alt+2` | Software / Games |

---

## Secret commands

Type these into the **search box** and press Enter. They never appear in placeholders, autocomplete or any visible hint, and a wrong PIN just shows "Invalid command." The default PIN is `1234`. **Change it** in `config.json` (or in the Source Manager).

| Command | What it does |
| --- | --- |
| `/add <pin> <software\|games> <url> [Name] [--login]` | Adds a Direct Search pill instantly |
| `/remove <pin> <name>` | Removes a source by name (case-insensitive) |
| `/admin <pin>` | Opens the Source Manager drawer |
| `/export <pin>` | Downloads the full `config.json` |
| `/reset <pin>` | Clears this browser's local edits and goes back to `config.json` |

### `/add` in detail

Search for `TEST` on any site, copy the address, and paste it:

```
/add 1234 software https://example.com/search?q=TEST
/add 1234 games https://some-store.com/find/TEST My Store
/add 1234 games https://forum.example.com/?s=TEST Example Forum --login
```

The converter works in this order:

1. `{query}` already in the URL: kept.
2. `TEST` (any case) anywhere after the domain becomes `{query}`.
3. Otherwise a value for `?q=`, `?s=`, `?query=`, `?keywords=`, `?story=`, `?nm=`, `?search=` (also `term`, `keyword`, `text`) becomes `{query}`.
4. Nothing recognised (for example `/add 1234 games https://example.com`): it falls back to a `site:` web search for that domain, and the toast tells you.

**Name:** if you leave it out, the domain is turned into a title (`example.com` becomes `Example`). `--login` adds a **Login** badge. Adding a name that already exists updates that source.

### Source Manager (`/admin <pin>`)

Edit, reorder and delete every Direct Search template, edit each CSE domain list and `cx` ID, change the PIN, and use the **Paste a TEST URL** converter. **Save changes** applies it in this browser. **Import…** loads a `config.json`.

### Making edits permanent

Changes made with `/add`, `/remove` and `/admin` are stored in **this browser's `localStorage`**, on top of `config.json`, so they survive refreshes right away. To publish them for everyone and every device:

1. Run `/export <pin>`. This downloads an updated `config.json`.
2. Replace the file in your repo, then `git add config.json && git commit -m "Update sources" && git push`.
3. After it deploys, run `/reset <pin>` on the device you edited from, so it drops its local copy and follows the committed file.

### About the PIN

`config.json` is a public file, so anyone who opens `/config.json` can read the PIN. It keeps casual visitors from changing **their own** local view, nothing more. Visitors can never change your deployed site: it only changes when you commit to GitHub.

---

## Customising

- **Sources / filters / suggestions:** edit `config.json` (`{query}` is replaced with the URL-encoded search text).
- **Colors:** CSS variables at the top of `styles.css`.
- **Some sources use a `site:` fallback.** Mac App Store and Setapp don't have a stable public search URL, so they use a Google `site:` search. If you find a better URL, change it in `config.json` or the Source Manager.
- **Mac Source Ports** uses a WordPress-style `?s=` search. If a site changes its search URL, update that entry.

## Troubleshooting

- **"Web results aren't available yet":** the `cx` for that tab is still a placeholder. Direct Search keeps working.
- **No Google results / "Couldn't load Google results":** an ad or script blocker may be blocking `cse.google.com`, or the engine ID is wrong.
- **"Open all" opens only one tab:** allow popups for your site in the browser, then try again.
- **Blank page with "Couldn't load config.json":** serve over HTTP (step 1).

## License / notes

MacIndex links to public websites and does not host or index any software itself. It isn't affiliated with Apple Inc. or any listed site. Use it to find software from sources you're entitled to use.

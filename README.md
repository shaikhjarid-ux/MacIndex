# MacIndex

MacIndex is a search tool for finding Mac software and games. It includes Google search results and direct search links to selected websites.

## Features

- Separate Software and Games searches
- Google search integration
- Direct Search links
- Search filters and suggestions
- Editable search sources

## Files

| File | Purpose |
|---|---|
| `index.html` | Main page |
| `styles.css` | Main styling |
| `gsc-override.css` | Google search styling |
| `app.js` | Search functionality |
| `config.json` | Search configuration |
| `_headers` | Security and caching headers |

## Run locally

Run this in the project folder:

```bash
python3 -m http.server 8080
```

Then open `http://localhost:8080`.

## Source Manager

Use these commands in the search box:

| Command | Action |
|---|---|
| `/admin` | Open Source Manager |
| `/add <software|games> <url> [Name]` | Add a source |
| `/remove <name>` | Remove a source |
| `/export` | Export configuration |
| `/reset` | Reset local changes |

Changes are saved locally. To publish them, export the configuration, replace `config.json` in GitHub and push the changes.

## Deployment

MacIndex can be hosted on [Cloudflare Pages](https://pages.cloudflare.com/).

Connect the GitHub repository, select **None** as the framework preset, leave the build command empty and set the output directory to `/`.

## Customisation

Edit `config.json` to change search sources and settings. Edit `styles.css` to change the appearance.

## Notes

MacIndex does not host software or games. It provides search results and links to external websites.

MacIndex is not affiliated with Apple Inc.

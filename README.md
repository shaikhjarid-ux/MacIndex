MacIndex

MacIndex is a search tool for finding Mac software and games. It has two search modes, Software and Games, with Google results and shortcuts to search individual websites.

Features

- Separate searches for Mac software and games
- Google Programmable Search results
- Direct Search links for individual websites
- Filters for different types of software and games
- Search suggestions
- Keyboard shortcuts
- Source Manager for adding, removing and editing search sources
- Import and export of configuration files

Files

File| Purpose
"index.html"| Main page and layout
"styles.css"| Main styling
"gsc-override.css"| Google search result styling
"app.js"| Search functionality and Source Manager
"config.json"| Search sources, filters, suggestions and Google IDs
"_headers"| Cloudflare Pages security and caching headers

Run locally

MacIndex loads "config.json" using "fetch", so it needs to run through a local web server.

1. Open Terminal.
2. Navigate to the project folder.
3. Run:

python3 -m http.server 8080

4. Open "http://localhost:8080" in your browser.

Google Programmable Search

MacIndex uses two separate Google Programmable Search Engines: one for Software and one for Games.

Create them at "Google Programmable Search Engine" (https://programmablesearchengine.google.com/).

Use the following site lists:

Software

- "github.com/iCHAIT/awesome-macOS"
- "opensource.apple.com"
- "github.com/jaywcjlove/awesome-mac"
- "github.com/serhii-londar/open-source-mac-os-apps"
- "macmenubar.com"
- "brew.sh"
- "github.com/Homebrew/BrewUI"
- "github.com/buresdv/Cork"
- "github.com/alielsokary/CaskHub"
- "www.munki.org/munki"
- "macapps.link/en"
- "applite.app"
- "thriftmac.com"
- "sindresorhus.com/apps/free"

Games

- "www.codeweavers.com/compatibility"
- "applegamingwiki.com"
- "macgamingdb.app"
- "www.macsourceports.com"
- "www.portingkit.com"
- "www.playonmac.com/en"
- "github.com/gauthierpiarrette/highball"
- "github.com/Sikarugir-App/Sikarugir"
- "heroicgameslauncher.com"
- "getmythic.app"
- "github.com/Stallion77RepoOfficial/MetalGoose"
- "www.reddit.com/r/macgaming"
- "cemu.emiyl.com"

After creating each engine, copy its Search engine ID ("cx") into the matching section of "config.json".

Google's free search service may display ads and Google branding.

Deploy with Cloudflare Pages

1. Open the "Cloudflare Dashboard" (https://dash.cloudflare.com/).
2. Go to Workers & Pages.
3. Select Create and then Pages.
4. Choose Connect to Git.
5. Select the MacIndex GitHub repository.
6. Set the Framework preset to "None".
7. Leave the build command empty.
8. Set the build output directory to "/".
9. Deploy.

Once connected, Cloudflare automatically deploys new changes whenever you push updates to the GitHub repository.

Keyboard shortcuts

Shortcut| Action
"/"| Focus the search box
"⌘K" / "Ctrl K"| Focus the search box
"Esc"| Clear the search box or remove focus
"Tab" (in search box)| Switch between Software and Games
"Alt+1"| Switch to Software
"Alt+2"| Switch to Games

Source Manager

The Source Manager lets you edit the search sources and Google search settings without manually editing the configuration file.

Type these commands into the search box and press Enter:

Command| Action
"/admin"| Open the Source Manager
"/add <software|games> <url> [Name] [--login]"| Add a Direct Search source
"/remove <name>"| Remove a source by name
"/export"| Download the current configuration
"/reset"| Clear local changes and reload the original configuration

Adding a source

You can paste a search URL containing "TEST" or a search parameter such as "?q=" or "?s=".

For example:

/add software https://example.com/search?q=TEST Example
/add games https://example.com/find/TEST Example Games

MacIndex converts the search term into "{query}" automatically. If no search term can be detected, it creates a Google "site:" search for that domain.

Saving changes

Changes made through the Source Manager are saved in your browser's local storage. They do not automatically update the live website.

To publish your changes:

1. Open the Source Manager and make your edits.
2. Select Export or use "/export".
3. Replace the repository's "config.json" with the downloaded file.
4. Commit and push the changes to GitHub.

Use "/reset" to discard local edits and return to the committed configuration.

About editing access

The Source Manager is a local editing tool, not a password-protected admin panel. Changes made by visitors only affect their own browser. Updating the live version requires access to the GitHub repository.

Customisation

- Search sources, filters and suggestions: Edit "config.json".
- Colours and appearance: Edit "styles.css".
- Google results: Edit "gsc-override.css".
- Search functionality: Edit "app.js".

Troubleshooting

Google results aren't showing

Check that the correct Search engine ID is in "config.json". Browser extensions or network settings may also block Google's search script.

Direct Search isn't working

Check that the source URL contains "{query}" and that the website still uses the same search URL.

MacIndex can't load "config.json"

Make sure you're running the project through a local web server instead of opening "index.html" directly.

Changes aren't appearing on the live website

Make sure you've replaced "config.json" in GitHub, committed the changes and waited for Cloudflare Pages to finish deploying.

Notes

MacIndex is a search interface. It does not host software or games. Search results and external links are provided by the websites listed in its configuration.

MacIndex is not affiliated with Apple Inc. or the websites it links to.

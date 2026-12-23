<p align="center"><img src="docs/logo.png" width="180" alt="Linksweep logo"></p>

# Linksweep

[![test](https://github.com/multipilled/linksweep/actions/workflows/test.yml/badge.svg)](https://github.com/multipilled/linksweep/actions/workflows/test.yml)

A browser extension for Brave, Chrome, Edge and Opera. One click lists every address on a page, sorted by type. Pick what you want, then save it as **TXT** or **CSV**, or send it to **JDownloader 2**.

![A page's links in Linksweep, grouped by type](docs/screenshot.png)

## What it does

**Finds:** links, pictures (every size, backgrounds and covers included), videos, audio, stream playlists, subtitles, documents, archives, programs, embedded players (also ones that load only when clicked), feeds, email addresses, magnets, addresses written as plain text, media addresses inside the page's own code, and files the page has already loaded. It looks inside frames and web components too.

**Picking:** click a row, Shift+click to pick everything in between, or drag across rows. The arrow keys, Space, Ctrl+A and Ctrl+C work too. Clicking an address opens it.

**Auto-select:** add your own sites under Options (several at once is fine), or click the star beside a site in the site menu. From then on their links are picked for you on every sweep. `example.com` includes its subdomains; `example.*` takes any ending. Links you already sent or saved are left unpicked.

**Filters:** choose as many types, file types and sites as you like. Shift+click a type or file type to show only that one. Search with words, `-without` or `/regex/`.

**Sorting:** click a column heading (page order, name, address, file type, size, where it was found) and click again to reverse. Address sorts by site first, then folder. Group by type, site or file type.

**Tidy lists:** repeats are merged, tracking is removed from addresses, and pictures are listed in full size, not as thumbnails. All three can be switched off under Options.

**Instagram accounts:** open an account's page while signed in, click Linksweep, choose posts, reels, stories and highlights, and press **Download everything**. The files land in full size in `Downloads/Linksweep/<account>`, in folders for posts, reels, stories and each highlight, named by date. Next time it fetches only what is new. **Just list it** shows them without saving. It sees only what your own account can see, asks for one page at a time with pauses, and stops when Instagram asks it to slow down. Automated collecting is against Instagram's terms, so very large runs can get an account limited: start small. The file addresses stop working after a while, so don't keep a list for later.

**Download files:** saves the picked files into `Downloads/Linksweep/<account or page>`. Your browser asks once for permission.

**Several tabs:** right-click the toolbar button to sweep every tab in the window, or only the highlighted ones.

## Install

1. Download `linksweep-<version>.zip` from the [latest release](https://github.com/multipilled/linksweep/releases/latest) and unpack it to a folder you will keep.
2. Open `brave://extensions` (or `chrome://extensions`, `edge://extensions`, `opera://extensions`) and turn on **Developer mode**.
3. Click **Load unpacked** and choose the unpacked folder.
4. Pin Linksweep, open a page, and click its button or press Alt+Shift+L.

To update, replace the files in that folder and click the reload arrow on Linksweep's card.

## Privacy

No tracking, no accounts, no servers. Nothing leaves your computer unless you send it to JDownloader or open a link. Picture previews are loaded from the sites that host them; you can switch them off under Options.

Lists are kept in memory until the browser closes. When memory runs out, the oldest list goes first. Links you saved or sent are marked "Sent" using short fingerprints kept on your computer, and Options can forget them.

| Permission | Why |
|---|---|
| Read the current tab when you click | To list its links |
| Scripting | To run the reader in that tab |
| Storage | To keep the list, your settings and the "Sent" marks |
| Context menus | For the right-click entries |
| `127.0.0.1:9666` | To hand links to JDownloader on your own computer |
| Downloads (optional) | Asked for only when you press Download files |
| All websites (optional) | Asked for only when you sweep several tabs or read frames from other sites |

## JDownloader 2

JDownloader must be running. The first time you send links from a website, JDownloader asks whether to accept them.

## Limits

Some sites build their video from pieces inside the page. Those show up as "In page" and can't be saved by address; look for an `.m3u8` or `.mpd` entry instead. Browsers don't let extensions read their own pages or the extension store.

Please respect copyright and the rules of the sites you use it on.

## Test

`npm ci`, then `npm test`. It uses Brave if installed, or the browser named in `BROWSER`, or the one from `npx playwright-core install chromium`. It runs hidden and never sends anything to your real JDownloader.

## Licence

The code is under the [MIT licence](LICENSE), written from scratch with no code from any other extension. The fonts are WDXL Lubrifont and LINE Seed JP, under the SIL Open Font License (texts in `extension/art`). The character art and the logo belong to their owner and are **not** covered by the MIT licence: use your own pictures if you publish a changed version.

Not affiliated with JDownloader or any site it can read.

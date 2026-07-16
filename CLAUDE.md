# CLAUDE.md

Guidance for Claude Code (and future agents) working in this repository. Read this first; it is the source of truth for how the project is structured and how it runs.

## What this is

**Fuzzy Search** is a **Zoho CRM widget** — a client-side extension that embeds inside the Zoho CRM UI. It gives users a search box that performs *fuzzy / typo-tolerant* matching across CRM records (Contacts, Accounts, Leads, Deals) and lets them click a result to open that record in CRM.

It is built with the **ZET (Zoho Extension Toolkit)** model: a static front-end packaged as a widget plus a local HTTPS dev server for testing. The CRM service target is declared in `plugin-manifest.json` (`{ "service": "CRM" }`).

There is **no build step and no framework** — plain HTML/CSS/vanilla JS loaded directly in the browser.

## Architecture / data flow

```
User types in widget  →  app/main.js debounces (250ms)
        │
        ▼
ZOHO.CRM.FUNCTIONS.execute("fuzzy_search_all_modules", { search_term })
        │  (server-side Deluge custom function, NOT in this repo)
        ▼
Returns records: [{ id, name, module }, ...]
        │
        ▼
app/main.js scores & ranks them locally (combinedScore)
        │
        ▼
Renders result cards; click → ZOHO.CRM.UI.Record.open({ Entity, RecordID })
```

Key point: **the actual record fetching happens in a Zoho Deluge custom function named `fuzzy_search_all_modules`**, which lives in the Zoho CRM org — *not* in this repository. The widget only calls it and ranks the results client-side. If search returns nothing or errors, the cause is often that function, not this code.

## Files that matter

| Path | Purpose |
|------|---------|
| `app/widget.html` | Widget entry point. Loads the Zoho Embedded App SDK (`ZohoEmbededAppSDK.min.js`) then `main.js`. |
| `app/main.js` | All the logic: fuzzy scoring algorithms, calling the CRM function, rendering results, opening records. |
| `app/style.css` | Widget styling (Zoho-orange `#e05c1a` accents). |
| `app/translations/en.json` | i18n strings (currently empty `{}`). |
| `server/index.js` | Local HTTPS dev server (Express) — serves `app/` over `https://127.0.0.1:5000`. Dev only. |
| `plugin-manifest.json` | Declares the widget targets the CRM service. |
| `cert.pem` / `key.pem` | Self-signed cert for the local HTTPS server. Dev only — do not treat as secrets to ship. |
| `dist/Fuzzy.zip` | Packaged widget artifact for upload to Zoho. |

## Running locally

```bash
npm install       # first time
npm start         # → node server/index.js, serves https://127.0.0.1:5000
```

Because the cert is self-signed, you must open `https://127.0.0.1:5000` in a browser tab and accept it (**Advanced → Proceed to 127.0.0.1 (unsafe)**) before the widget can load its assets inside CRM. The server redirects `/` → `/app` and serves the `app/` directory statically. Port is hard-coded to `5000`.

The widget itself only works fully when embedded in Zoho CRM, because `ZOHO.embeddedApp`, `ZOHO.CRM.FUNCTIONS`, and `ZOHO.CRM.UI` are provided by the host SDK.

## The fuzzy-matching logic (`app/main.js`)

Ranking is done by `combinedScore(searchTerm, recordName)`, which blends several signals (all operate on `normalize`d strings — lowercased, alphanumerics only):

- **`fuzzyScore`** — Dice coefficient on character **bigrams** (the core similarity, 0–100).
- **Prefix boost** (+30) when the record name starts with the term.
- **Word-start boost** (+15) when any word in the name starts with the term.
- **Soundex / phonetic boost** (+30) — `phoneticNormalize` + `soundex` to catch sound-alikes (e.g. iqbal/ikbal, ph→f, z→s).
- **Edit-distance boost** (+25) when **Levenshtein** distance ≤ 2 (typo tolerance).

Score is capped at 100. `applyDiceScores` maps, sorts descending, and slices to a `limit`. Exact match short-circuits to 100.

If you change ranking behavior, this function is the single place to do it.

## Conventions & gotchas

- **Vanilla JS, no transpile.** Keep code ES5/ES6 browser-compatible; there's no bundler or polyfill step.
- **Module color map** (`MODULE_COLORS`) drives result-card badges; add new CRM modules there when extending coverage.
- The console log `SCRIPT VERSION: DICE-DEBUG-2` and the various `console.log`/debug lines are leftover debugging aids. There's also an empty `ZET-debug.log` at the repo root.
- **Known bug:** `searchBtn.addEventListener("click", runSearch(20))` *invokes* `runSearch` immediately and binds its return value (undefined) as the handler, so the button click does not actually trigger a search. The Enter key and the debounced `input` listener do work. Fix by passing a function: `() => runSearch(20)`.
- After editing `app/`, re-zip into `dist/Fuzzy.zip` (matching the `app/...` paths shown in the archive) to repackage for upload to Zoho.
- Don't commit real secrets; the included `.pem` files are throwaway localhost dev certs.

## What is NOT in this repo

- The `fuzzy_search_all_modules` Deluge function (lives in the Zoho CRM org).
- Any test suite, linter, or CI config.
- Production hosting config — Zoho serves the packaged widget once uploaded.

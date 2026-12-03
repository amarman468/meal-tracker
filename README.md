# Meal Tracker

A Progressive Web App (PWA) dashboard for tracking monthly shared meals, bazar expenses, member balances, and house rent dues in real time from Google Sheets.

## Features

- **Live Google Sheets Sync**: Fetches meal and expense data via Google Sheets CSV export (`/gviz/tq?tqx=out:csv&sheet=...`) and auto-refreshes every 30 seconds while the tab is visible.
- **Month Switcher**: Browse monthly tabs (`July` through `December 26`), automatically selecting the current month on load.
- **Summary Stats**: Displays total members, total meals, total bazar cost, and calculated meal rate (`Total Bazar / Total Meals`).
- **Member Dashboards**: Per-member cards showing Total Meal, Meal Cost, Maid Bill, Extra Expenses, Total Cost, Deposit, Due, House Rent Due (from the next month's rent sheet), and Total Due.
- **Member Sign-In**: Simple member selection on [signup.html](signup.html) stored in `localStorage`. Non-admin members see their own card; the admin member sees all member cards.
- **Searchable Details Table**: Sticky header/first-column table with live search filtering that persists across auto-refreshes.
- **PWA Support**: Installable web app with [manifest.json](manifest.json), app icons in `icons/`, and offline static asset caching via [sw.js](sw.js).

## Project Structure

- `index.html` — Main dashboard page
- `signup.html` — Member sign-in page
- `shared.js` — Shared `CONFIG`, `MEMBER_GRADIENTS`, CSV parser, URL builder, and service worker registration
- `app.js` — Dashboard state, Google Sheets fetching, stats, member cards, and table rendering
- `styles.css` — Glassmorphism dark theme and responsive styles
- `sw.js` — Service worker (network-first with static asset cache fallback)
- `manifest.json` — PWA manifest
- `render.json` — Static hosting rewrite rules
- `icons/` — PWA app icons (`72x72` to `512x512`)

## Configuration

All spreadsheet IDs, sheet tabs, and member row mappings live in `CONFIG` inside `shared.js`:

- `mealSpreadsheetId`: Google Sheet ID for monthly meal and bazar records.
- `sheets`: List of monthly sheet tab names (e.g., `May 26`, `Jun 26`, `December 26`).
- `rentSpreadsheetId`: Google Sheet ID for monthly house rent dues (reads the next month's tab relative to the selected meal sheet).
- `memberSecondaryRows`: Maps each member index (`0`–`5`) to its row in the rent spreadsheet.
- `adminMemberIndex`: Member index with access to all member cards.
- `refreshInterval`: Auto-refresh interval in milliseconds (default `30000`).

## Running Locally

Serve the project directory with any static HTTP server, for example:

```bash
python -m http.server 5500 --bind 127.0.0.1
```

Then open `http://127.0.0.1:5500/index.html` in your browser.

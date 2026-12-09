# PeeKO

[简体中文](README.md) · [繁體中文](README.zh-Hant.md) · English

PeeKO is a macOS app for tracking film and TV releases shared on Weibo. Browse recent updates, save titles and follow new releases for them, and see links posted by different sources in one place.

## Installation

Download the Apple Silicon DMG from [GitHub Releases](https://github.com/charonzen/PeeKO/releases), open it, and drag **PeeKO** into **Applications**. Downloads require access to the private GitHub repository.

The configured minimum system version is macOS 12. The current installer is ad hoc signed and has not been notarized by Apple.

## Getting started

1. Open PeeKO and sign in to Weibo from **Discover**. PeeKO verifies the connection when you return.
2. Choose **Import example subscriptions** or add the Weibo accounts you want to follow. Importing the examples starts a sync automatically, and posters appear when it finishes.
3. Once the first titles appear, you can enable system notifications or skip this step. Under **Settings → Content Updates**, you can adjust which updates trigger notifications, how far back PeeKO looks, and how often it checks for updates.

## Features

- **Discover and favorites.** Browse recent updates in a poster grid and filter by account or unread status. New updates for saved titles appear under those titles in Favorites.
- **Title details.** Posts about the same title can be grouped together. The detail view lists sources, episode information, and resource links in a timeline, with links to the original Weibo posts. It also displays ratings, regions, formats, and genres when a match is found.
- **Subscriptions.** Add accounts by Weibo profile URL or UID, import the example subscriptions, or import and export your own list as JSON.
- **Background checks and notifications.** Refresh manually or on a schedule. Closing the main window hides the Dock icon while PeeKO keeps checking for updates. The menu bar icon shows the unread count and reopens the window when clicked. Choose notifications for all titles, favorites only, or neither.
- **Search and AI.** Search by title or connect a DeepSeek API key to search collected titles with queries like “Korean mystery series.” When you open a title, PeeKO can look up its Douban rating and prepare a synopsis. The detail view can also match IMDb ratings. Subscriptions and regular search work without DeepSeek.
- **Appearance.** Choose Simplified Chinese, Traditional Chinese, English, or the system language. Use a light or dark theme, or follow the system setting. Discover and Favorites share the same card size and tag visibility settings.

## Local development

PeeKO uses Tauri 2, Rust, and Vite. You need Node.js 22 or later, stable Rust, and Xcode Command Line Tools.

```bash
npm ci
npm run desktop:dev
```

| Command | Purpose |
| --- | --- |
| `npm test` | Run frontend tests |
| `cargo test --manifest-path src-tauri/Cargo.toml` | Run Rust tests |
| `npm run perf` | Check rendering performance |
| `npm run desktop:build -- --bundles app` | Build the macOS app bundle |
| `npm run desktop:build -- --bundles dmg` | Build the drag-and-drop DMG installer |

Build output is written to `src-tauri/target/release/bundle/`. See the [frontend architecture notes](docs/frontend-structure.md) for more about the code layout.

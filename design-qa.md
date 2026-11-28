# ChecKO desktop design QA

Final result: passed

## Evidence

- Source reference: `https://www.xiaohongshu.com/explore?channel_id=homefeed_recommend`
- Source capture: `output/playwright/xhs-feed.png`
- Desktop implementation capture: `output/playwright/checko-1320.png` at 1320 x 880
- Compact implementation capture: `output/playwright/checko-settings-compact.png` at 760 x 760
- Runtime: Vite browser preview and Tauri 2 development build

## Comparison ledger

1. Structure: fixed left navigation, centered top search, horizontal filters, and a scrollable visual feed are retained.
2. Branding: Xiaohongshu branding and social actions are intentionally replaced with ChecKO navigation and download-source filters.
3. Grid: the source masonry feed is intentionally replaced with a stable portrait-poster grid; the 1320 px viewport renders five columns.
4. Responsive behavior: grid reduces to four, three, and two columns without text overflow; the sidebar collapses to icon navigation.
5. Card anatomy: every item has a poster, source tag, title, author, timestamp, and original-post action.
6. Interaction: source filtering, title/account search, refresh feedback, and navigation between feed, subscriptions, and settings were exercised.
7. Typography and spacing: controls and card text use explicit sizes, weights, line heights, and stable dimensions.
8. Console: the only preview error was a missing favicon; `public/favicon.svg` was added and the production build completed.

## Intentional deviations

- ChecKO uses a regular grid instead of masonry because poster comparison and scanning benefit from aligned rows.
- Social engagement counts, publishing, live video, and messaging are not part of ChecKO and are omitted.
- Demo content is used only when the SQLite database is empty; production data migration from the extension remains a separate backend task.

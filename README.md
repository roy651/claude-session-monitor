# Claude Session Monitor - Chrome Extension

Monitor your Claude AI session usage limits directly from the browser toolbar.

## Features

- **Badge Display**: Shows session (5-hour) usage percentage
  - Color-coded based on highest usage (session or weekly):
    - Green: < 50%
    - Yellow: 50-70%
    - Orange: 70-90%
    - Red: > 90%
  - Hover for tooltip with both session and weekly percentages

- **Popup Panel**: Click the icon to see:
  - Session (5-hour) usage with reset time
  - Weekly (7-day) usage with reset time
  - Opus-only usage limits
  - Progress bars with color coding
  - Settings panel for organization override

- **Auto-refresh**: Updates every 5 minutes
- **Auto-detect**: Automatically finds your organization ID
- **Multi-org support**: Override org ID if you have multiple organizations

## Installation

1. Open Chrome and go to `chrome://extensions/`
2. Enable "Developer mode" (toggle in top right)
3. Click "Load unpacked"
4. Select this folder (`claude-session-monitor`)
5. The extension icon should appear in your toolbar

## Usage

1. Make sure you're logged into [claude.ai](https://claude.ai)
2. The extension will automatically fetch your usage data
3. Click the icon to see detailed usage information
4. The badge shows your session (5h) usage percentage
5. Hover over the icon to see both session and weekly percentages in a tooltip

### Multiple Organizations

If you have multiple Claude organizations and need to switch between them:

1. Click the extension icon to open the popup
2. Click "Settings" at the bottom
3. Enter your organization ID (UUID format)
4. Click "Save"

To find your org ID: Open DevTools (F12) → Network tab → visit claude.ai/settings/usage → look for API requests to `/api/organizations/{ORG_ID}/usage`

## Requirements

- Chrome browser (or Chromium-based browser)
- Active Claude Pro/Team subscription
- Must be logged into claude.ai

## How It Works

The extension runs in the same browser context as your Claude session, so it can make authenticated API requests without any manual cookie management. It fetches data from `https://claude.ai/api/organizations/{orgId}/usage`.

## Files

- `manifest.json` - Extension configuration (Manifest V3)
- `background.js` - Service worker for fetching data and updating badge
- `popup.html` / `popup.js` - Popup UI
- `icons/` - Extension icons

## Development

To regenerate icons:
```bash
npm install
npm run generate-icons
```

## Troubleshooting

- **Badge shows "?"**: Organization ID not detected. Make sure you're logged into claude.ai
- **Badge shows "!"**: Authentication failed. Re-login to claude.ai
- **Badge shows "E"**: Network or API error
- **Badge not updating**: Check that you're logged in. If using multiple orgs, verify the org ID in settings
- **Wrong org data**: Use the Settings panel to manually set your org ID

## Privacy

This extension only communicates with claude.ai to fetch your usage data. No data is sent to any third-party servers.

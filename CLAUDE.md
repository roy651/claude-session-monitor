# Claude Session Monitor - Development Context

## Project Overview
Chrome extension (Manifest V3) that monitors Claude AI session usage limits via toolbar icon with dynamic bars.

## Key Architecture
- `background.js` - Service worker: fetches usage data, updates icon, manages alarms
- `popup.html/js` - Popup UI with detailed usage info and settings
- `manifest.json` - Extension config (V3)

## Core Logic
- **Dynamic Icon**: Two vertical bars (session 5h, weekly 7d) drawn on OffscreenCanvas
- **Smart Coloring**: Based on over-consumption vs expected (green ≤10%, orange 10-30%, red >30%)
- **Expected Usage**: Linear calculation from period start to reset time
- **Auto-detect Org**: Fetches from `/api/organizations` endpoint

## API
```
GET https://claude.ai/api/organizations/{orgId}/usage
Returns: { five_hour, seven_day, seven_day_opus } with utilization % and resets_at
```

## Important Notes
- Uses `credentials: 'include'` for browser cookie auth (no manual cookie management)
- Refreshes every 5 minutes via chrome.alarms
- Org ID stored in chrome.storage.local
- Icon size: 48x48 for better visibility

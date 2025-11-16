# Contributing to Claude Session Monitor

## Setup
1. Clone the repo
2. Run `npm install` (only needed for icon generation)
3. Load as unpacked extension in Chrome (`chrome://extensions/`)

## Development
- Edit files directly - no build step required
- Reload extension after changes to `background.js` or `manifest.json`
- Popup changes take effect on next open

## Testing
1. Must be logged into claude.ai
2. Check console in extension's service worker for errors
3. Verify API responses in Network tab

## Code Style
- Plain JavaScript (no framework)
- Keep dependencies minimal
- Comment complex logic (especially consumption calculations)

## Pull Requests
- Describe the change and why
- Test with actual Claude account
- Keep commits focused and atomic

## Regenerating Icons
```bash
npm run generate-icons
```
Requires `canvas` package.

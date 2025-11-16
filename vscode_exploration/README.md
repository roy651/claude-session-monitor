# Claude Usage Monitor

A VSCode extension that displays your Claude AI usage statistics in the status bar.

## Features

- **Status Bar Display**: Shows session (5-hour) and weekly usage percentages
- **Rich Tooltip**: Hover to see:
  - Reset timelines for each limit
  - Opus-only usage limits
  - Color-coded warnings when approaching limits
- **Auto-refresh**: Updates every 60 seconds (configurable)
- **Manual Refresh**: Click the status bar item to refresh immediately

## Installation

1. Clone this repository
2. Run `npm install`
3. Run `npm run compile`
4. Press F5 to launch Extension Development Host

Or package for distribution:
```bash
npm install -g @vscode/vsce
vsce package
```

## Configuration

You need to configure two settings:

### 1. Organization ID

Found in the API URL when viewing your usage page. Go to https://claude.ai/settings/usage and check the network tab for requests to `/api/organizations/{ORG_ID}/usage`.

### 2. Session Cookie

Your authentication cookie from claude.ai:

1. Open https://claude.ai in your browser
2. Open Developer Tools (F12) → Application tab → Cookies
3. Copy the full cookie string (or at minimum the session-related cookies)

**Important**: The session cookie expires periodically. You'll need to update it when authentication fails.

## Settings

- `claudeUsageMonitor.organizationId`: Your Claude organization ID
- `claudeUsageMonitor.sessionCookie`: Your Claude session cookie
- `claudeUsageMonitor.refreshIntervalSeconds`: Refresh interval (default: 60)

## Usage

Once configured, the extension shows:

```
CC: 46% | 62%
      ^     ^
      |     +-- Weekly (7-day) usage
      +-------- Session (5-hour) usage
```

**Icons indicate status:**
- `$(pulse)` - Normal usage
- `$(warning)` - Usage above 70%
- `$(flame)` - Usage above 90%

Hover over the status bar item for detailed information including reset times.

## Security Note

Your session cookie is stored in VSCode settings. Consider using the `--user-data-dir` flag for isolated environments or implementing a more secure storage mechanism for production use.

## Development

```bash
# Install dependencies
npm install

# Compile TypeScript
npm run compile

# Watch for changes
npm run watch

# Run linting
npm run lint
```

## License

MIT

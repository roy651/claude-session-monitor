import * as vscode from 'vscode';
import * as https from 'https';

interface UsageData {
    five_hour: {
        utilization: number;
        resets_at: string;
    };
    seven_day: {
        utilization: number;
        resets_at: string;
    };
    seven_day_oauth_apps: null | {
        utilization: number;
        resets_at: string | null;
    };
    seven_day_opus: {
        utilization: number;
        resets_at: string | null;
    };
    iguana_necktie: {
        utilization: number;
        resets_at: string | null;
    };
}

let statusBarItem: vscode.StatusBarItem;
let refreshInterval: NodeJS.Timeout | undefined;
let lastUsageData: UsageData | null = null;
let currentPanel: vscode.WebviewPanel | undefined;
let extensionContext: vscode.ExtensionContext;

export function activate(context: vscode.ExtensionContext) {
    extensionContext = context;

    // Create status bar item
    statusBarItem = vscode.window.createStatusBarItem(
        vscode.StatusBarAlignment.Right,
        100
    );
    statusBarItem.command = 'claudeUsageMonitor.refresh';
    statusBarItem.show();
    context.subscriptions.push(statusBarItem);

    // Register commands
    const refreshCommand = vscode.commands.registerCommand(
        'claudeUsageMonitor.refresh',
        () => refreshUsageData()
    );
    context.subscriptions.push(refreshCommand);

    const showPanelCommand = vscode.commands.registerCommand(
        'claudeUsageMonitor.showPanel',
        () => showUsagePanel()
    );
    context.subscriptions.push(showPanelCommand);

    const configureCommand = vscode.commands.registerCommand(
        'claudeUsageMonitor.configure',
        () => vscode.commands.executeCommand('workbench.action.openSettings', 'claudeUsageMonitor')
    );
    context.subscriptions.push(configureCommand);

    // Listen for configuration changes
    context.subscriptions.push(
        vscode.workspace.onDidChangeConfiguration((e) => {
            if (e.affectsConfiguration('claudeUsageMonitor')) {
                setupRefreshInterval();
                refreshUsageData();
            }
        })
    );

    // Initial setup
    setupRefreshInterval();
    refreshUsageData();
}

function setupRefreshInterval() {
    if (refreshInterval) {
        clearInterval(refreshInterval);
    }

    const config = vscode.workspace.getConfiguration('claudeUsageMonitor');
    const intervalSeconds = config.get<number>('refreshIntervalSeconds', 60);

    refreshInterval = setInterval(() => {
        refreshUsageData();
    }, intervalSeconds * 1000);
}

async function refreshUsageData() {
    const config = vscode.workspace.getConfiguration('claudeUsageMonitor');
    const orgId = config.get<string>('organizationId', '');
    const sessionCookie = config.get<string>('sessionCookie', '');

    if (!orgId || !sessionCookie) {
        statusBarItem.text = '$(warning) Claude: Not configured';
        statusBarItem.tooltip = 'Click to configure Claude Usage Monitor settings.\n\nRequired:\n- Organization ID\n- Session Cookie';
        statusBarItem.command = 'claudeUsageMonitor.configure';
        return;
    }

    statusBarItem.text = '$(sync~spin) Claude: Loading...';

    try {
        const data = await fetchUsageData(orgId, sessionCookie);
        lastUsageData = data;
        updateStatusBar(data);
        // Update panel if open
        if (currentPanel) {
            updatePanelContent(orgId, sessionCookie);
        }
    } catch (error) {
        const errorMessage = error instanceof Error ? error.message : 'Unknown error';
        statusBarItem.text = '$(error) Claude: Error';
        statusBarItem.tooltip = `Failed to fetch usage data: ${errorMessage}\n\nClick to retry.`;
        statusBarItem.command = 'claudeUsageMonitor.refresh';
        // Update panel if open to show error state
        if (currentPanel) {
            updatePanelContent(orgId, sessionCookie);
        }
    }
}

function fetchUsageData(orgId: string, sessionCookie: string): Promise<UsageData> {
    return new Promise((resolve, reject) => {
        // Extract anthropic-device-id and anthropic-anonymous-id from cookies
        const deviceIdMatch = sessionCookie.match(/anthropic-device-id=([^;]+)/);
        const anonIdMatch = sessionCookie.match(/ajs_anonymous_id=([^;]+)/);

        const deviceId = deviceIdMatch ? deviceIdMatch[1] : '';
        const anonId = anonIdMatch ? anonIdMatch[1] : '';

        const options = {
            hostname: 'claude.ai',
            path: `/api/organizations/${orgId}/usage`,
            method: 'GET',
            headers: {
                'Cookie': sessionCookie,
                'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36',
                'Accept': '*/*',
                'Accept-Language': 'en-US,en;q=0.9',
                'Content-Type': 'application/json',
                'Referer': 'https://claude.ai/settings/usage',
                'Sec-Fetch-Dest': 'empty',
                'Sec-Fetch-Mode': 'cors',
                'Sec-Fetch-Site': 'same-origin',
                'anthropic-client-platform': 'web_claude_ai',
                'anthropic-client-version': '1.0.0',
                'anthropic-device-id': deviceId,
                'anthropic-anonymous-id': anonId,
            },
        };

        const req = https.request(options, (res) => {
            let data = '';

            res.on('data', (chunk) => {
                data += chunk;
            });

            res.on('end', () => {
                if (res.statusCode === 200) {
                    try {
                        const parsed = JSON.parse(data) as UsageData;
                        resolve(parsed);
                    } catch {
                        reject(new Error('Failed to parse response JSON'));
                    }
                } else if (res.statusCode === 401 || res.statusCode === 403) {
                    console.error(`Auth failed. Status: ${res.statusCode}, Body: ${data}`);
                    reject(new Error(`Authentication failed (${res.statusCode}) - check your session cookie`));
                } else {
                    console.error(`Request failed. Status: ${res.statusCode}, Body: ${data}`);
                    reject(new Error(`HTTP ${res.statusCode}: ${res.statusMessage}`));
                }
            });
        });

        req.on('error', (error) => {
            reject(error);
        });

        req.setTimeout(10000, () => {
            req.destroy();
            reject(new Error('Request timeout'));
        });

        req.end();
    });
}

function updateStatusBar(data: UsageData) {
    const sessionPercent = Math.round(data.five_hour.utilization);
    const weeklyPercent = Math.round(data.seven_day.utilization);

    // Color coding based on usage
    let icon = '$(pulse)';
    if (weeklyPercent >= 90 || sessionPercent >= 90) {
        icon = '$(flame)';
    } else if (weeklyPercent >= 70 || sessionPercent >= 70) {
        icon = '$(warning)';
    }

    statusBarItem.text = `${icon} CC: ${sessionPercent}% | ${weeklyPercent}%`;
    statusBarItem.tooltip = buildTooltip(data);
    statusBarItem.command = 'claudeUsageMonitor.refresh';
}

function buildTooltip(data: UsageData): vscode.MarkdownString {
    const tooltip = new vscode.MarkdownString();
    tooltip.isTrusted = true;
    tooltip.supportThemeIcons = true;

    tooltip.appendMarkdown('### Claude Usage\n\n');

    // Helper to create a text-based progress bar
    const createBar = (percent: number): string => {
        const filled = Math.round(percent / 5); // 20 chars total
        const empty = 20 - filled;
        const bar = '█'.repeat(filled) + '░'.repeat(empty);
        return bar;
    };

    // Session (5-hour) usage
    const sessionResetTime = formatResetTime(data.five_hour.resets_at);
    tooltip.appendMarkdown(`**Session (5h)**\n`);
    tooltip.appendMarkdown(`\`${createBar(data.five_hour.utilization)}\` ${data.five_hour.utilization.toFixed(0)}%\n`);
    tooltip.appendMarkdown(`Resets: ${sessionResetTime}\n\n`);

    // Weekly (7-day) usage - All Models
    const weeklyResetTime = formatResetTime(data.seven_day.resets_at);
    tooltip.appendMarkdown(`**Weekly (All)**\n`);
    tooltip.appendMarkdown(`\`${createBar(data.seven_day.utilization)}\` ${data.seven_day.utilization.toFixed(0)}%\n`);
    tooltip.appendMarkdown(`Resets: ${weeklyResetTime}\n\n`);

    // Opus-only limits
    const opusResetTime = data.seven_day_opus.resets_at ? formatResetTime(data.seven_day_opus.resets_at) : 'N/A';
    tooltip.appendMarkdown(`**Opus Only**\n`);
    tooltip.appendMarkdown(`\`${createBar(data.seven_day_opus.utilization)}\` ${data.seven_day_opus.utilization.toFixed(0)}%\n`);
    tooltip.appendMarkdown(`Resets: ${opusResetTime}\n\n`);

    tooltip.appendMarkdown('---\n');
    tooltip.appendMarkdown('$(sync) Click to refresh | $(gear) [Configure](command:claudeUsageMonitor.showPanel)');

    return tooltip;
}

function formatResetTime(isoString: string): string {
    const resetDate = new Date(isoString);
    const now = new Date();
    const diffMs = resetDate.getTime() - now.getTime();

    if (diffMs <= 0) {
        return 'Now';
    }

    const diffMinutes = Math.floor(diffMs / (1000 * 60));
    const diffHours = Math.floor(diffMinutes / 60);
    const remainingMinutes = diffMinutes % 60;

    if (diffHours > 24) {
        const diffDays = Math.floor(diffHours / 24);
        const remainingHours = diffHours % 24;
        return `${diffDays}d ${remainingHours}h`;
    } else if (diffHours > 0) {
        return `${diffHours}h ${remainingMinutes}m`;
    } else {
        return `${diffMinutes}m`;
    }
}

function showUsagePanel() {
    const config = vscode.workspace.getConfiguration('claudeUsageMonitor');
    const orgId = config.get<string>('organizationId', '');
    const sessionCookie = config.get<string>('sessionCookie', '');

    if (currentPanel) {
        currentPanel.reveal(vscode.ViewColumn.Two);
        updatePanelContent(orgId, sessionCookie);
        return;
    }

    currentPanel = vscode.window.createWebviewPanel(
        'claudeUsageMonitor',
        'Claude Usage',
        vscode.ViewColumn.Two,
        {
            enableScripts: true,
            retainContextWhenHidden: true,
        }
    );

    currentPanel.onDidDispose(() => {
        currentPanel = undefined;
    }, null, extensionContext.subscriptions);

    currentPanel.webview.onDidReceiveMessage(
        async (message) => {
            switch (message.command) {
                case 'saveConfig':
                    await config.update('organizationId', message.orgId, vscode.ConfigurationTarget.Global);
                    await config.update('sessionCookie', message.sessionCookie, vscode.ConfigurationTarget.Global);
                    vscode.window.showInformationMessage('Configuration saved!');
                    refreshUsageData();
                    break;
                case 'openUsagePage':
                    vscode.env.openExternal(vscode.Uri.parse('https://claude.ai/settings/usage'));
                    break;
                case 'refresh':
                    refreshUsageData();
                    break;
                case 'pasteClipboard':
                    const clipboardText = await vscode.env.clipboard.readText();
                    currentPanel?.webview.postMessage({ command: 'setClipboard', text: clipboardText });
                    break;
            }
        },
        undefined,
        extensionContext.subscriptions
    );

    updatePanelContent(orgId, sessionCookie);
}

function updatePanelContent(orgId: string, sessionCookie: string) {
    if (!currentPanel) {
        return;
    }

    currentPanel.webview.html = getWebviewContent(orgId, sessionCookie, lastUsageData);
}

function getWebviewContent(orgId: string, sessionCookie: string, data: UsageData | null): string {
    const sessionPercent = data ? data.five_hour.utilization : 0;
    const weeklyPercent = data ? data.seven_day.utilization : 0;
    const opusPercent = data ? data.seven_day_opus.utilization : 0;

    const sessionReset = data ? formatResetTime(data.five_hour.resets_at) : 'N/A';
    const weeklyReset = data ? formatResetTime(data.seven_day.resets_at) : 'N/A';
    const opusReset = data?.seven_day_opus.resets_at ? formatResetTime(data.seven_day_opus.resets_at) : 'N/A';

    const getBarColor = (percent: number) => {
        if (percent >= 90) return '#f14c4c';
        if (percent >= 70) return '#cca700';
        return '#89d185';
    };

    return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Claude Usage Monitor</title>
    <style>
        body {
            font-family: var(--vscode-font-family);
            color: var(--vscode-foreground);
            background-color: var(--vscode-editor-background);
            padding: 20px;
            margin: 0;
        }

        .header {
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin-bottom: 24px;
        }

        h1 {
            margin: 0;
            font-size: 20px;
            font-weight: 600;
        }

        .actions {
            display: flex;
            gap: 8px;
        }

        button {
            background-color: var(--vscode-button-background);
            color: var(--vscode-button-foreground);
            border: none;
            padding: 6px 12px;
            border-radius: 2px;
            cursor: pointer;
            font-size: 13px;
        }

        button:hover {
            background-color: var(--vscode-button-hoverBackground);
        }

        .link-button {
            background-color: transparent;
            color: var(--vscode-textLink-foreground);
            text-decoration: underline;
            padding: 6px 0;
        }

        .link-button:hover {
            color: var(--vscode-textLink-activeForeground);
            background-color: transparent;
        }

        .usage-section {
            margin-bottom: 24px;
        }

        .usage-item {
            margin-bottom: 16px;
        }

        .usage-label {
            display: flex;
            justify-content: space-between;
            margin-bottom: 6px;
            font-size: 13px;
        }

        .usage-title {
            font-weight: 600;
        }

        .usage-reset {
            color: var(--vscode-descriptionForeground);
        }

        .progress-bar {
            height: 8px;
            background-color: var(--vscode-progressBar-background);
            border-radius: 4px;
            overflow: hidden;
            position: relative;
        }

        .progress-fill {
            height: 100%;
            border-radius: 4px;
            transition: width 0.3s ease;
        }

        .progress-text {
            position: absolute;
            right: 8px;
            top: 50%;
            transform: translateY(-50%);
            font-size: 10px;
            font-weight: 600;
            color: var(--vscode-editor-background);
        }

        .config-section {
            background-color: var(--vscode-input-background);
            border: 1px solid var(--vscode-input-border);
            border-radius: 4px;
            padding: 16px;
            margin-top: 24px;
        }

        .config-title {
            font-weight: 600;
            margin-bottom: 12px;
            font-size: 14px;
        }

        .form-group {
            margin-bottom: 12px;
        }

        label {
            display: block;
            margin-bottom: 4px;
            font-size: 12px;
            color: var(--vscode-descriptionForeground);
        }

        input, textarea {
            width: 100%;
            padding: 6px 8px;
            background-color: var(--vscode-input-background);
            color: var(--vscode-input-foreground);
            border: 1px solid var(--vscode-input-border);
            border-radius: 2px;
            font-family: var(--vscode-font-family);
            font-size: 13px;
            box-sizing: border-box;
        }

        textarea {
            resize: vertical;
            min-height: 60px;
        }

        input:focus, textarea:focus {
            outline: none;
            border-color: var(--vscode-focusBorder);
        }

        .help-text {
            font-size: 11px;
            color: var(--vscode-descriptionForeground);
            margin-top: 4px;
            line-height: 1.4;
        }

        .help-text code {
            background-color: var(--vscode-textCodeBlock-background);
            padding: 1px 4px;
            border-radius: 2px;
            font-family: var(--vscode-editor-font-family);
        }

        .divider {
            height: 1px;
            background-color: var(--vscode-panel-border);
            margin: 24px 0;
        }

        .status-message {
            padding: 12px;
            background-color: var(--vscode-inputValidation-infoBackground);
            border: 1px solid var(--vscode-inputValidation-infoBorder);
            border-radius: 4px;
            margin-bottom: 16px;
            font-size: 13px;
        }

        .error-message {
            background-color: var(--vscode-inputValidation-errorBackground);
            border-color: var(--vscode-inputValidation-errorBorder);
        }
    </style>
</head>
<body>
    <div class="header">
        <h1>Claude Usage Monitor</h1>
        <div class="actions">
            <button onclick="refresh()">Refresh</button>
            <button class="link-button" onclick="openUsagePage()">Open Usage Page</button>
        </div>
    </div>

    ${!data ? `
    <div class="status-message ${!orgId || !sessionCookie ? 'error-message' : ''}">
        ${!orgId || !sessionCookie
            ? 'Please configure your Organization ID and Session Cookie below to view usage data.'
            : 'Loading usage data...'}
    </div>
    ` : ''}

    <div class="usage-section">
        <div class="usage-item">
            <div class="usage-label">
                <span class="usage-title">Session (5-hour window)</span>
                <span class="usage-reset">Resets in: ${sessionReset}</span>
            </div>
            <div class="progress-bar">
                <div class="progress-fill" style="width: ${sessionPercent}%; background-color: ${getBarColor(sessionPercent)};">
                </div>
            </div>
            <div style="text-align: right; font-size: 12px; margin-top: 4px; font-weight: 600;">
                ${sessionPercent.toFixed(1)}%
            </div>
        </div>

        <div class="usage-item">
            <div class="usage-label">
                <span class="usage-title">Weekly (All Models)</span>
                <span class="usage-reset">Resets in: ${weeklyReset}</span>
            </div>
            <div class="progress-bar">
                <div class="progress-fill" style="width: ${weeklyPercent}%; background-color: ${getBarColor(weeklyPercent)};">
                </div>
            </div>
            <div style="text-align: right; font-size: 12px; margin-top: 4px; font-weight: 600;">
                ${weeklyPercent.toFixed(1)}%
            </div>
        </div>

        <div class="usage-item">
            <div class="usage-label">
                <span class="usage-title">Opus-Only Limits</span>
                <span class="usage-reset">Resets in: ${opusReset}</span>
            </div>
            <div class="progress-bar">
                <div class="progress-fill" style="width: ${opusPercent}%; background-color: ${getBarColor(opusPercent)};">
                </div>
            </div>
            <div style="text-align: right; font-size: 12px; margin-top: 4px; font-weight: 600;">
                ${opusPercent.toFixed(1)}%
            </div>
        </div>
    </div>

    <div class="divider"></div>

    <div class="config-section">
        <div class="config-title">Configuration</div>

        <div class="form-group">
            <label for="orgId">Organization ID</label>
            <input type="text" id="orgId" value="${orgId}" placeholder="b3a72909-8236-42bb-b325-e06bdc0ee3e6" />
            <div class="help-text">
                Found in the URL when viewing usage: <code>claude.ai/api/organizations/{ORG_ID}/usage</code><br>
                Open DevTools → Network tab → look for the usage API request.
            </div>
        </div>

        <div class="form-group">
            <label for="sessionCookie">Session Cookie</label>
            <textarea id="sessionCookie" placeholder="sessionKey=sk-ant-...; other cookies...">${sessionCookie}</textarea>
            <div style="margin-top: 8px;">
                <button onclick="pasteFromClipboard()" style="background-color: var(--vscode-button-secondaryBackground); color: var(--vscode-button-secondaryForeground);">
                    Paste from Clipboard
                </button>
            </div>
            <div class="help-text">
                <strong>How to get:</strong><br>
                1. Open DevTools (F12) → Network tab<br>
                2. Go to <code>claude.ai/settings/usage</code><br>
                3. Find any request → Headers → Request Headers → Cookie<br>
                4. Copy the entire cookie string (includes HttpOnly cookies like <code>sessionKey</code>)<br>
                <strong>Note:</strong> Cookies expire frequently due to Cloudflare protection. You may need to refresh them every few hours.
            </div>
        </div>

        <button onclick="saveConfig()">Save Configuration</button>
    </div>

    <script>
        const vscode = acquireVsCodeApi();

        function saveConfig() {
            const orgId = document.getElementById('orgId').value;
            const sessionCookie = document.getElementById('sessionCookie').value;
            vscode.postMessage({
                command: 'saveConfig',
                orgId: orgId,
                sessionCookie: sessionCookie
            });
        }

        function openUsagePage() {
            vscode.postMessage({ command: 'openUsagePage' });
        }

        function refresh() {
            vscode.postMessage({ command: 'refresh' });
        }

        async function pasteFromClipboard() {
            try {
                const text = await navigator.clipboard.readText();
                document.getElementById('sessionCookie').value = text;
            } catch (err) {
                // Fallback: ask VSCode to read clipboard
                vscode.postMessage({ command: 'pasteClipboard' });
            }
        }

        // Listen for messages from extension
        window.addEventListener('message', event => {
            const message = event.data;
            if (message.command === 'setClipboard') {
                document.getElementById('sessionCookie').value = message.text;
            }
        });
    </script>
</body>
</html>`;
}

export function deactivate() {
    if (refreshInterval) {
        clearInterval(refreshInterval);
    }
    if (currentPanel) {
        currentPanel.dispose();
    }
}

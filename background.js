// Background service worker for Claude Usage Monitor
// Fetches usage data and updates badge

const REFRESH_INTERVAL_MINUTES = 5;
const USAGE_API_BASE = 'https://claude.ai/api/organizations';

let cachedUsageData = null;
let lastFetchTime = null;

// Initialize on install/startup
chrome.runtime.onInstalled.addListener(() => {
  console.log('Claude Usage Monitor installed');
  setupAlarms();
  fetchAndUpdateUsage();
});

chrome.runtime.onStartup.addListener(() => {
  console.log('Claude Usage Monitor started');
  setupAlarms();
  fetchAndUpdateUsage();
});

// Set up periodic refresh
function setupAlarms() {
  chrome.alarms.create('refreshUsage', {
    periodInMinutes: REFRESH_INTERVAL_MINUTES
  });
}

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === 'refreshUsage') {
    fetchAndUpdateUsage();
  }
});

// Message handler for popup requests
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'getUsageData') {
    sendResponse({ data: cachedUsageData, lastFetch: lastFetchTime });
  } else if (request.action === 'refreshNow') {
    fetchAndUpdateUsage().then(() => {
      sendResponse({ data: cachedUsageData, lastFetch: lastFetchTime });
    });
    return true; // Keep channel open for async response
  } else if (request.action === 'setOrgId') {
    chrome.storage.local.set({ organizationId: request.orgId }, () => {
      fetchAndUpdateUsage().then(() => {
        sendResponse({ success: true });
      });
    });
    return true;
  }
});

async function fetchAndUpdateUsage() {
  try {
    // Get org ID from storage or auto-detect
    const { organizationId } = await chrome.storage.local.get('organizationId');

    let orgId = organizationId;
    if (!orgId) {
      orgId = await autoDetectOrgId();
      if (orgId) {
        await chrome.storage.local.set({ organizationId: orgId });
      }
    }

    if (!orgId) {
      setBadgeError('?');
      cachedUsageData = null;
      return;
    }

    const response = await fetch(`${USAGE_API_BASE}/${orgId}/usage`, {
      credentials: 'include',
      headers: {
        'Accept': 'application/json'
      }
    });

    if (!response.ok) {
      if (response.status === 401 || response.status === 403) {
        setBadgeError('!');
        cachedUsageData = { error: 'Not authenticated. Please log into claude.ai' };
      } else {
        setBadgeError('E');
        cachedUsageData = { error: `HTTP ${response.status}` };
      }
      return;
    }

    const data = await response.json();
    cachedUsageData = data;
    lastFetchTime = Date.now();

    updateBadge(data);

    // Store for popup
    await chrome.storage.local.set({
      usageData: data,
      lastFetchTime: lastFetchTime
    });

  } catch (error) {
    console.error('Failed to fetch usage:', error);
    setBadgeError('E');
    cachedUsageData = { error: error.message };
  }
}

async function autoDetectOrgId() {
  // Try to get org ID from Claude's settings page
  try {
    const response = await fetch('https://claude.ai/api/organizations', {
      credentials: 'include'
    });

    if (response.ok) {
      const orgs = await response.json();
      if (orgs && orgs.length > 0) {
        return orgs[0].uuid;
      }
    }
  } catch (error) {
    console.error('Auto-detect org ID failed:', error);
  }
  return null;
}

function updateBadge(data) {
  const sessionPercent = Math.round(data.five_hour.utilization);
  const weeklyPercent = Math.round(data.seven_day.utilization);

  // Clear badge text - we'll show bars in the icon instead
  chrome.action.setBadgeText({ text: '' });

  // Generate dynamic icon with two vertical bars
  updateIconWithBars(data);

  // Calculate expected vs actual for tooltip
  const sessionExpected = Math.round(calculateExpectedUsage(data.five_hour.resets_at));
  const weeklyExpected = Math.round(calculateExpectedUsage(data.seven_day.resets_at));

  // Set title for hover tooltip
  chrome.action.setTitle({
    title: `Claude Usage\nSession (5h): ${sessionPercent}% (expected: ${sessionExpected}%)\nWeekly (7d): ${weeklyPercent}% (expected: ${weeklyExpected}%)\n\nAuto-refreshes every ${REFRESH_INTERVAL_MINUTES} min`
  });
}

function getBarColor(percent, resetsAt) {
  // Calculate expected usage based on time elapsed in the period
  const expectedPercent = calculateExpectedUsage(resetsAt);
  const overConsumption = percent - expectedPercent;

  // Green: on track or up to 10% over expected
  // Orange: 10-30% over expected
  // Red: more than 30% over expected
  if (overConsumption <= 10) {
    return '#16A34A'; // Green - on track
  } else if (overConsumption <= 30) {
    return '#D97706'; // Orange - warning
  } else {
    return '#DC2626'; // Red - over-consuming
  }
}

function calculateExpectedUsage(resetsAt) {
  if (!resetsAt) return 0;

  const resetTime = new Date(resetsAt).getTime();
  const now = Date.now();
  const timeUntilReset = resetTime - now;

  // Determine period length based on reset time
  // 5-hour window = 5 * 60 * 60 * 1000 = 18,000,000 ms
  // 7-day window = 7 * 24 * 60 * 60 * 1000 = 604,800,000 ms
  let periodLength;
  if (timeUntilReset < 6 * 60 * 60 * 1000) {
    // Less than 6 hours until reset = 5-hour window
    periodLength = 5 * 60 * 60 * 1000;
  } else {
    // More than 6 hours = 7-day window
    periodLength = 7 * 24 * 60 * 60 * 1000;
  }

  // Time elapsed = period length - time until reset
  const timeElapsed = periodLength - timeUntilReset;

  // Expected usage is proportional to time elapsed
  // If we're 80% through the period, we should have used ~80%
  const expectedPercent = (timeElapsed / periodLength) * 100;

  return Math.max(0, Math.min(100, expectedPercent));
}

function updateIconWithBars(data) {
  const sessionPercent = data.five_hour.utilization;
  const weeklyPercent = data.seven_day.utilization;

  const size = 48; // Larger icon size for better visibility
  const canvas = new OffscreenCanvas(size, size);
  const ctx = canvas.getContext('2d');

  // Clear/transparent background
  ctx.clearRect(0, 0, size, size);

  // Bar dimensions - taller bars, more spacing
  const padding = 2;
  const barSpacing = 8;
  const barWidth = (size - (padding * 2) - barSpacing) / 2; // ~19px each
  const maxHeight = size - (padding * 2); // 44px tall

  // Left bar (Session - 5h)
  const sessionHeight = (sessionPercent / 100) * maxHeight;
  const sessionX = padding;
  const sessionY = padding + (maxHeight - sessionHeight);

  // Bar background (empty part) - dark gray
  ctx.fillStyle = '#333333';
  ctx.fillRect(sessionX, padding, barWidth, maxHeight);

  // Filled part - color based on consumption rate
  ctx.fillStyle = getBarColor(sessionPercent, data.five_hour.resets_at);
  ctx.fillRect(sessionX, sessionY, barWidth, sessionHeight);

  // Right bar (Weekly - 7d)
  const weeklyHeight = (weeklyPercent / 100) * maxHeight;
  const weeklyX = sessionX + barWidth + barSpacing;
  const weeklyY = padding + (maxHeight - weeklyHeight);

  // Bar background
  ctx.fillStyle = '#333333';
  ctx.fillRect(weeklyX, padding, barWidth, maxHeight);

  // Filled part - color based on consumption rate
  ctx.fillStyle = getBarColor(weeklyPercent, data.seven_day.resets_at);
  ctx.fillRect(weeklyX, weeklyY, barWidth, weeklyHeight);

  // Convert to ImageData and set icon
  const imageData = ctx.getImageData(0, 0, size, size);
  chrome.action.setIcon({ imageData: { '48': imageData } });
}

function setBadgeError(text) {
  chrome.action.setBadgeText({ text });
  chrome.action.setBadgeBackgroundColor({ color: '#6B7280' }); // Gray
  chrome.action.setTitle({ title: 'Claude Usage Monitor - Error' });
}

// Initial fetch
fetchAndUpdateUsage();

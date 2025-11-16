// Popup script for Claude Usage Monitor

document.addEventListener('DOMContentLoaded', () => {
  loadUsageData();
  loadOrgId();

  document.getElementById('refreshBtn').addEventListener('click', () => {
    const btn = document.getElementById('refreshBtn');
    btn.textContent = '...';
    btn.disabled = true;

    chrome.runtime.sendMessage({ action: 'refreshNow' }, (response) => {
      btn.textContent = 'Refresh';
      btn.disabled = false;

      if (response && response.data) {
        updateUI(response.data, response.lastFetch);
      }
    });
  });

  document.getElementById('configToggle').addEventListener('click', () => {
    const panel = document.getElementById('configPanel');
    panel.classList.toggle('show');
  });

  document.getElementById('saveOrgBtn').addEventListener('click', () => {
    const orgId = document.getElementById('orgIdInput').value.trim();
    chrome.runtime.sendMessage({ action: 'setOrgId', orgId: orgId }, (response) => {
      if (response && response.success) {
        document.getElementById('configPanel').classList.remove('show');
      }
    });
  });
});

function loadOrgId() {
  chrome.storage.local.get('organizationId', (result) => {
    if (result.organizationId) {
      document.getElementById('orgIdInput').value = result.organizationId;
    }
  });
}

function loadUsageData() {
  // Immediately trigger a refresh when popup opens
  chrome.runtime.sendMessage({ action: 'refreshNow' }, (response) => {
    if (response && response.data) {
      updateUI(response.data, response.lastFetch);
    }
  });
}

function updateUI(data, lastFetchTime) {
  if (data.error) {
    document.getElementById('content').style.display = 'none';
    document.getElementById('errorContainer').style.display = 'block';
    document.getElementById('errorMessage').textContent = data.error;
    return;
  }

  document.getElementById('content').style.display = 'block';
  document.getElementById('errorContainer').style.display = 'none';

  // Session usage
  const sessionPercent = data.five_hour.utilization;
  const sessionExpected = calculateExpectedUsage(data.five_hour.resets_at);
  document.getElementById('sessionPercent').textContent = `${sessionPercent.toFixed(1)}%`;
  document.getElementById('sessionBar').style.width = `${sessionPercent}%`;
  document.getElementById('sessionBar').style.backgroundColor = getBarColor(sessionPercent, sessionExpected);
  document.getElementById('sessionReset').textContent = `Resets in: ${formatResetTime(data.five_hour.resets_at)} (expected: ${Math.round(sessionExpected)}%)`;

  // Weekly usage
  const weeklyPercent = data.seven_day.utilization;
  const weeklyExpected = calculateExpectedUsage(data.seven_day.resets_at);
  document.getElementById('weeklyPercent').textContent = `${weeklyPercent.toFixed(1)}%`;
  document.getElementById('weeklyBar').style.width = `${weeklyPercent}%`;
  document.getElementById('weeklyBar').style.backgroundColor = getBarColor(weeklyPercent, weeklyExpected);
  document.getElementById('weeklyReset').textContent = `Resets in: ${formatResetTime(data.seven_day.resets_at)} (expected: ${Math.round(weeklyExpected)}%)`;

  // Opus usage
  const opusPercent = data.seven_day_opus.utilization;
  const opusExpected = data.seven_day_opus.resets_at ? calculateExpectedUsage(data.seven_day_opus.resets_at) : 0;
  document.getElementById('opusPercent').textContent = `${opusPercent.toFixed(1)}%`;
  document.getElementById('opusBar').style.width = `${opusPercent}%`;
  document.getElementById('opusBar').style.backgroundColor = getBarColor(opusPercent, opusExpected);
  document.getElementById('opusReset').textContent = data.seven_day_opus.resets_at
    ? `Resets in: ${formatResetTime(data.seven_day_opus.resets_at)} (expected: ${Math.round(opusExpected)}%)`
    : 'Resets in: N/A';

  // Last update time
  if (lastFetchTime) {
    const ago = formatTimeAgo(lastFetchTime);
    document.getElementById('lastUpdate').textContent = `Last updated: ${ago}`;
  }
}

function getBarColor(percent, expectedPercent) {
  const overConsumption = percent - expectedPercent;

  // Green: on track or up to 10% over expected
  // Orange: 10-30% over expected
  // Red: more than 30% over expected
  if (overConsumption <= 10) {
    return '#16A34A'; // Green
  } else if (overConsumption <= 30) {
    return '#D97706'; // Orange
  } else {
    return '#DC2626'; // Red
  }
}

function calculateExpectedUsage(resetsAt) {
  if (!resetsAt) return 0;

  const resetTime = new Date(resetsAt).getTime();
  const now = Date.now();
  const timeUntilReset = resetTime - now;

  // Determine period length based on reset time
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
  const expectedPercent = (timeElapsed / periodLength) * 100;

  return Math.max(0, Math.min(100, expectedPercent));
}

function formatResetTime(isoString) {
  if (!isoString) return 'N/A';

  const resetDate = new Date(isoString);
  const now = new Date();
  const diffMs = resetDate.getTime() - now.getTime();

  if (diffMs <= 0) return 'Now';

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

function formatTimeAgo(timestamp) {
  const now = Date.now();
  const diffMs = now - timestamp;
  const diffSeconds = Math.floor(diffMs / 1000);
  const diffMinutes = Math.floor(diffSeconds / 60);

  if (diffMinutes < 1) {
    return 'just now';
  } else if (diffMinutes === 1) {
    return '1 minute ago';
  } else if (diffMinutes < 60) {
    return `${diffMinutes} minutes ago`;
  } else {
    const hours = Math.floor(diffMinutes / 60);
    return `${hours} hour${hours > 1 ? 's' : ''} ago`;
  }
}

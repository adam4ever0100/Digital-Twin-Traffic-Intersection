/* ============================================================
   dashboard.js — Dashboard UI Controller
   Manages real-time metrics, charts, log entries
   ============================================================ */

export class Dashboard {
  constructor() {
    // Cache DOM elements
    this.elements = {};
    this.logEntries = [];
    this.maxLogEntries = 80;
    this.animationFrameId = null;

    // Initialize after DOM is ready
    this.cacheElements();
  }

  cacheElements() {
    // Metrics
    this.elements.totalMessages = document.getElementById('metric-total-messages');
    this.elements.messagesPerSec = document.getElementById('metric-mps');
    this.elements.activeThreats = document.getElementById('metric-threats');
    this.elements.vehicleCount = document.getElementById('metric-vehicles');

    // Accuracy ring
    this.elements.accuracyValue = document.getElementById('accuracy-value');
    this.elements.accuracyRing = document.getElementById('accuracy-ring-fill');
    this.elements.tpValue = document.getElementById('stat-tp');
    this.elements.fpValue = document.getElementById('stat-fp');
    this.elements.fnValue = document.getElementById('stat-fn');

    // Attack bars
    this.elements.replayBar = document.getElementById('bar-replay');
    this.elements.spoofingBar = document.getElementById('bar-spoofing');
    this.elements.dosBar = document.getElementById('bar-dos');
    this.elements.tamperBar = document.getElementById('bar-tamper');
    this.elements.replayCount = document.getElementById('count-replay');
    this.elements.spoofingCount = document.getElementById('count-spoofing');
    this.elements.dosCount = document.getElementById('count-dos');
    this.elements.tamperCount = document.getElementById('count-tamper');

    // Log
    this.elements.logList = document.getElementById('log-list');

    // Status
    this.elements.statusDot = document.getElementById('status-dot');
    this.elements.statusText = document.getElementById('status-text');

    // Simulation info
    this.elements.simSpeed = document.getElementById('sim-speed-value');
    this.elements.sensitivity = document.getElementById('sensitivity-value');
  }

  update(v2xStats, detectorStats, attackStats, vehicleCount, simSpeed) {
    this.updateMetrics(v2xStats, detectorStats, attackStats, vehicleCount);
    this.updateAccuracy(detectorStats);
    this.updateAttackBars(attackStats);
    this.updateStatus(attackStats);
  }

  updateMetrics(v2xStats, detectorStats, attackStats, vehicleCount) {
    if (this.elements.totalMessages) {
      this.elements.totalMessages.textContent = this.formatNumber(v2xStats.totalMessages);
    }
    if (this.elements.messagesPerSec) {
      this.elements.messagesPerSec.textContent = v2xStats.messagesPerSecond;
    }
    if (this.elements.activeThreats) {
      const threats = attackStats.activeAttacks.length;
      this.elements.activeThreats.textContent = threats;
      this.elements.activeThreats.className = threats > 0 ? 'metric-value danger' : 'metric-value accent';
    }
    if (this.elements.vehicleCount) {
      this.elements.vehicleCount.textContent = vehicleCount;
    }
  }

  updateAccuracy(detectorStats) {
    const accuracy = detectorStats.accuracy;

    if (this.elements.accuracyValue) {
      this.elements.accuracyValue.textContent = accuracy.toFixed(1) + '%';
    }

    if (this.elements.accuracyRing) {
      // SVG circle circumference = 2 * π * r; r=38, C≈238.76
      const circumference = 2 * Math.PI * 38;
      const offset = circumference - (accuracy / 100) * circumference;
      this.elements.accuracyRing.style.strokeDasharray = circumference;
      this.elements.accuracyRing.style.strokeDashoffset = offset;
    }

    if (this.elements.tpValue) this.elements.tpValue.textContent = detectorStats.truePositives;
    if (this.elements.fpValue) this.elements.fpValue.textContent = detectorStats.falsePositives;
    if (this.elements.fnValue) this.elements.fnValue.textContent = detectorStats.falseNegatives;
  }

  updateAttackBars(attackStats) {
    const maxCount = Math.max(1, attackStats.replay, attackStats.spoofing, attackStats.dos, attackStats.tamper);

    const updateBar = (barEl, countEl, count) => {
      if (barEl) barEl.style.width = `${(count / maxCount) * 100}%`;
      if (countEl) countEl.textContent = count;
    };

    updateBar(this.elements.replayBar, this.elements.replayCount, attackStats.replay);
    updateBar(this.elements.spoofingBar, this.elements.spoofingCount, attackStats.spoofing);
    updateBar(this.elements.dosBar, this.elements.dosCount, attackStats.dos);
    updateBar(this.elements.tamperBar, this.elements.tamperCount, attackStats.tamper);
  }

  updateStatus(attackStats) {
    const isUnderAttack = attackStats.activeAttacks.length > 0;
    if (this.elements.statusDot) {
      this.elements.statusDot.className = isUnderAttack ? 'status-dot danger' : 'status-dot';
    }
    if (this.elements.statusText) {
      this.elements.statusText.textContent = isUnderAttack
        ? `THREAT DETECTED (${attackStats.activeAttacks.length})`
        : 'SECURE — MONITORING';
    }
  }

  addLogEntry(verdict) {
    if (!verdict.isAnomaly) return;
    if (!this.elements.logList) return;

    const entry = document.createElement('div');
    const severity = verdict.confidence > 80 ? 'attack' : verdict.confidence > 50 ? 'suspicious' : 'normal';
    const confClass = verdict.confidence > 80 ? 'high' : verdict.confidence > 50 ? 'medium' : 'low';

    entry.className = `log-entry ${severity}`;

    const time = new Date().toLocaleTimeString('en-US', { hour12: false });

    const attackLabels = {
      replay: '🔁 REPLAY',
      spoofing: '👻 SPOOF',
      dos: '💥 DoS',
      tamper: '✏️ TAMPER'
    };

    entry.innerHTML = `
      <span class="log-time">${time}</span>
      <span class="log-message">${attackLabels[verdict.type] || '⚠️ ANOMALY'} — ${verdict.vehicleId}</span>
      <span class="log-confidence ${confClass}">${verdict.confidence}%</span>
    `;

    // Prepend (newest on top)
    this.elements.logList.prepend(entry);

    // Trim log
    this.logEntries.push(entry);
    if (this.logEntries.length > this.maxLogEntries) {
      const old = this.logEntries.shift();
      old.remove();
    }
  }

  updateSimSpeed(value) {
    if (this.elements.simSpeed) {
      this.elements.simSpeed.textContent = value.toFixed(1) + 'x';
    }
  }

  updateSensitivity(value) {
    if (this.elements.sensitivity) {
      this.elements.sensitivity.textContent = Math.round(value * 100) + '%';
    }
  }

  formatNumber(num) {
    if (num >= 1000000) return (num / 1000000).toFixed(1) + 'M';
    if (num >= 1000) return (num / 1000).toFixed(1) + 'K';
    return num.toString();
  }

  clearLog() {
    if (this.elements.logList) {
      this.elements.logList.innerHTML = '';
    }
    this.logEntries = [];
  }
}

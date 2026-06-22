/* ============================================================
   detector.js — Multi-Source Anomaly Detection Engine
   4 detection methods: timestamp, physics, rate, consistency
   ============================================================ */

export class AnomalyDetector {
  constructor() {
    // Detection thresholds
    this.config = {
      // Timestamp Analysis
      maxMessageAge: 5000,          // ms - messages older than this are stale (replay)
      
      // Physics Plausibility
      maxSpeed: 180,                // km/h - above this is impossible
      maxAcceleration: 10,          // m/s² - above this is impossible for cars
      maxPositionJump: 0.001,       // degrees lat/lon per message cycle
      
      // Rate Anomaly
      maxMessagesPerSource: 20,     // per second window
      rateSampleWindow: 3000,       // ms
      rateZScoreThreshold: 2.5,     // z-score above this = anomaly
      
      // Consistency
      maxHeadingDelta: 90,          // degrees per message cycle
      
      // Sensitivity (user-adjustable 0-1)
      sensitivity: 0.7
    };

    // Tracking state
    this.vehicleHistory = new Map();  // vehicleId -> [recent messages]
    this.sourceRates = new Map();     // vehicleId -> [timestamps]
    this.knownVehicles = new Set();

    // Detection results
    this.results = {
      truePositives: 0,
      falsePositives: 0,
      falseNegatives: 0,
      trueNegatives: 0,
      totalProcessed: 0,
      detections: []  // recent detections for the log
    };

    // Rate tracking for global DoS detection
    this.globalMessageTimestamps = [];
    this.globalRateHistory = [];
    this.globalMean = 0;
    this.globalStdDev = 1;
  }

  setSensitivity(value) {
    this.config.sensitivity = value;
    // Adjust thresholds based on sensitivity
    const s = value;
    this.config.maxMessageAge = 5000 * (1.5 - s);
    this.config.maxSpeed = 180 * (1.5 - s);
    this.config.rateZScoreThreshold = 3 - s * 1.5;
  }

  analyze(message) {
    this.results.totalProcessed++;

    if (message.type !== 'BSM') {
      // Only analyze BSMs for now
      return { isAnomaly: false, type: null, confidence: 0, checks: [] };
    }

    const checks = [];
    let maxConfidence = 0;
    let detectedType = null;

    // --- Check 1: Timestamp Analysis (catches Replay) ---
    const timestampResult = this.checkTimestamp(message);
    checks.push(timestampResult);
    if (timestampResult.isAnomaly && timestampResult.confidence > maxConfidence) {
      maxConfidence = timestampResult.confidence;
      detectedType = 'replay';
    }

    // --- Check 2: Physics Plausibility (catches Spoofing) ---
    const physicsResult = this.checkPhysics(message);
    checks.push(physicsResult);
    if (physicsResult.isAnomaly && physicsResult.confidence > maxConfidence) {
      maxConfidence = physicsResult.confidence;
      detectedType = 'spoofing';
    }

    // --- Check 3: Rate Anomaly (catches DoS) ---
    const rateResult = this.checkRate(message);
    checks.push(rateResult);
    if (rateResult.isAnomaly && rateResult.confidence > maxConfidence) {
      maxConfidence = rateResult.confidence;
      detectedType = 'dos';
    }

    // --- Check 4: Consistency Cross-Check (catches Tampering) ---
    const consistencyResult = this.checkConsistency(message);
    checks.push(consistencyResult);
    if (consistencyResult.isAnomaly && consistencyResult.confidence > maxConfidence) {
      maxConfidence = consistencyResult.confidence;
      detectedType = 'tamper';
    }

    // Store vehicle history
    this.updateHistory(message);

    // Determine verdict
    const isAnomaly = maxConfidence > (40 + (1 - this.config.sensitivity) * 30);
    const verdict = {
      isAnomaly,
      type: isAnomaly ? detectedType : null,
      confidence: Math.round(maxConfidence),
      checks,
      messageId: message.msgId,
      vehicleId: message.vehicleId,
      timestamp: Date.now()
    };

    // Score against ground truth
    this.scoreVerdict(verdict, message);

    // Store detection
    if (isAnomaly) {
      this.results.detections.push(verdict);
      if (this.results.detections.length > 100) {
        this.results.detections = this.results.detections.slice(-80);
      }
    }

    return verdict;
  }

  // --- Timestamp Check ---
  checkTimestamp(message) {
    const now = Date.now();
    const age = now - message.timestamp;
    const threshold = this.config.maxMessageAge;

    if (age > threshold) {
      const confidence = Math.min(98, 60 + (age / threshold) * 30);
      return {
        method: 'timestamp',
        isAnomaly: true,
        confidence,
        detail: `Message age: ${age}ms (threshold: ${threshold}ms)`
      };
    }

    return {
      method: 'timestamp',
      isAnomaly: false,
      confidence: 0,
      detail: `Message age: ${age}ms — OK`
    };
  }

  // --- Physics Plausibility Check ---
  checkPhysics(message) {
    let maxConf = 0;
    let detail = '';

    // Speed check
    if (Math.abs(message.speed) > this.config.maxSpeed) {
      const conf = Math.min(97, 70 + (Math.abs(message.speed) / this.config.maxSpeed - 1) * 20);
      if (conf > maxConf) {
        maxConf = conf;
        detail = `Speed ${message.speed} km/h exceeds ${this.config.maxSpeed} km/h limit`;
      }
    }

    // Negative speed
    if (message.speed < 0) {
      maxConf = Math.max(maxConf, 92);
      detail = `Negative speed: ${message.speed} km/h`;
    }

    // Acceleration check
    if (Math.abs(message.acceleration) > this.config.maxAcceleration) {
      const conf = Math.min(95, 65 + (Math.abs(message.acceleration) / this.config.maxAcceleration - 1) * 25);
      if (conf > maxConf) {
        maxConf = conf;
        detail = `Acceleration ${message.acceleration} exceeds physical limit`;
      }
    }

    // Position jump check (if we have history)
    const history = this.vehicleHistory.get(message.vehicleId);
    if (history && history.length > 0) {
      const last = history[history.length - 1];
      const latDiff = Math.abs(message.position.lat - last.position.lat);
      const lonDiff = Math.abs(message.position.lon - last.position.lon);
      const posDiff = Math.sqrt(latDiff * latDiff + lonDiff * lonDiff);

      if (posDiff > this.config.maxPositionJump) {
        const conf = Math.min(96, 75 + (posDiff / this.config.maxPositionJump - 1) * 15);
        if (conf > maxConf) {
          maxConf = conf;
          detail = `Position jump: ${posDiff.toFixed(6)}° (limit: ${this.config.maxPositionJump}°)`;
        }
      }
    }

    return {
      method: 'physics',
      isAnomaly: maxConf > 0,
      confidence: maxConf,
      detail: detail || 'Physics plausibility — OK'
    };
  }

  // --- Rate Anomaly Check ---
  checkRate(message) {
    const now = Date.now();

    // Track global rate
    this.globalMessageTimestamps.push(now);
    this.globalMessageTimestamps = this.globalMessageTimestamps.filter(
      t => now - t < this.config.rateSampleWindow
    );

    // Update global stats periodically
    if (this.results.totalProcessed % 30 === 0) {
      const currentRate = this.globalMessageTimestamps.length;
      this.globalRateHistory.push(currentRate);
      if (this.globalRateHistory.length > 20) {
        this.globalRateHistory = this.globalRateHistory.slice(-15);
      }
      // Calculate mean and stddev
      if (this.globalRateHistory.length >= 3) {
        this.globalMean = this.globalRateHistory.reduce((a, b) => a + b, 0) / this.globalRateHistory.length;
        const variance = this.globalRateHistory.reduce((sum, val) => sum + Math.pow(val - this.globalMean, 2), 0) / this.globalRateHistory.length;
        this.globalStdDev = Math.max(1, Math.sqrt(variance));
      }
    }

    // Per-source rate tracking
    if (!this.sourceRates.has(message.vehicleId)) {
      this.sourceRates.set(message.vehicleId, []);
    }
    const sourceTimestamps = this.sourceRates.get(message.vehicleId);
    sourceTimestamps.push(now);

    // Clean old timestamps
    const filtered = sourceTimestamps.filter(t => now - t < this.config.rateSampleWindow);
    this.sourceRates.set(message.vehicleId, filtered);

    // Check if source rate is anomalous
    if (filtered.length > this.config.maxMessagesPerSource) {
      const zScore = (filtered.length - this.config.maxMessagesPerSource) / Math.max(1, this.config.maxMessagesPerSource * 0.3);
      if (zScore > this.config.rateZScoreThreshold) {
        const confidence = Math.min(94, 60 + zScore * 10);
        return {
          method: 'rate',
          isAnomaly: true,
          confidence,
          detail: `Source ${message.vehicleId}: ${filtered.length} msgs in ${this.config.rateSampleWindow}ms (z=${zScore.toFixed(1)})`
        };
      }
    }

    // Check global rate spike
    const currentGlobalRate = this.globalMessageTimestamps.length;
    if (this.globalMean > 0 && this.globalStdDev > 0) {
      const globalZ = (currentGlobalRate - this.globalMean) / this.globalStdDev;
      if (globalZ > this.config.rateZScoreThreshold * 1.5) {
        const confidence = Math.min(90, 55 + globalZ * 8);
        return {
          method: 'rate',
          isAnomaly: true,
          confidence,
          detail: `Global rate spike: ${currentGlobalRate} msgs (z=${globalZ.toFixed(1)})`
        };
      }
    }

    return {
      method: 'rate',
      isAnomaly: false,
      confidence: 0,
      detail: `Rate normal: ${filtered.length} msgs from ${message.vehicleId}`
    };
  }

  // --- Consistency Cross-Check ---
  checkConsistency(message) {
    const history = this.vehicleHistory.get(message.vehicleId);
    if (!history || history.length < 2) {
      return {
        method: 'consistency',
        isAnomaly: false,
        confidence: 0,
        detail: 'Insufficient history for consistency check'
      };
    }

    const prev = history[history.length - 1];
    let maxConf = 0;
    let detail = '';

    // Heading consistency: sudden 180° flip is suspicious
    const headingDelta = Math.abs(message.heading - prev.heading);
    const normalizedDelta = Math.min(headingDelta, 360 - headingDelta);
    if (normalizedDelta > this.config.maxHeadingDelta) {
      const conf = Math.min(93, 60 + (normalizedDelta / 180) * 30);
      if (conf > maxConf) {
        maxConf = conf;
        detail = `Heading change: ${normalizedDelta.toFixed(0)}° (max: ${this.config.maxHeadingDelta}°)`;
      }
    }

    // Speed-brake consistency: high speed + braking with high acceleration is contradictory
    if (message.brakeStatus && message.acceleration > 2) {
      const conf = 75;
      if (conf > maxConf) {
        maxConf = conf;
        detail = `Contradictory: braking=true but accel=${message.acceleration}`;
      }
    }

    // Speed direction consistency: speed should roughly match heading-derived movement
    if (message.speed > 50 && prev.speed < 5 && (Date.now() - prev.timestamp) < 500) {
      const conf = 85;
      if (conf > maxConf) {
        maxConf = conf;
        detail = `Instant speed jump: ${prev.speed} → ${message.speed} km/h`;
      }
    }

    return {
      method: 'consistency',
      isAnomaly: maxConf > 0,
      confidence: maxConf,
      detail: detail || 'Consistency check — OK'
    };
  }

  // --- Update History ---
  updateHistory(message) {
    if (!this.vehicleHistory.has(message.vehicleId)) {
      this.vehicleHistory.set(message.vehicleId, []);
    }
    const history = this.vehicleHistory.get(message.vehicleId);
    history.push({
      position: { ...message.position },
      speed: message.speed,
      heading: message.heading,
      acceleration: message.acceleration,
      brakeStatus: message.brakeStatus,
      timestamp: message.timestamp
    });
    // Keep last 10 messages per vehicle
    if (history.length > 10) {
      history.shift();
    }
    this.knownVehicles.add(message.vehicleId);
  }

  // --- Score against ground truth ---
  scoreVerdict(verdict, message) {
    const isActualAttack = message.isAttack === true;

    if (verdict.isAnomaly && isActualAttack) {
      this.results.truePositives++;
    } else if (verdict.isAnomaly && !isActualAttack) {
      this.results.falsePositives++;
    } else if (!verdict.isAnomaly && isActualAttack) {
      this.results.falseNegatives++;
    } else {
      this.results.trueNegatives++;
    }
  }

  getAccuracy() {
    const { truePositives, falsePositives, falseNegatives, trueNegatives } = this.results;
    const total = truePositives + falsePositives + falseNegatives + trueNegatives;
    if (total === 0) return 0;

    return ((truePositives + trueNegatives) / total) * 100;
  }

  getPrecision() {
    const { truePositives, falsePositives } = this.results;
    if (truePositives + falsePositives === 0) return 0;
    return (truePositives / (truePositives + falsePositives)) * 100;
  }

  getRecall() {
    const { truePositives, falseNegatives } = this.results;
    if (truePositives + falseNegatives === 0) return 0;
    return (truePositives / (truePositives + falseNegatives)) * 100;
  }

  getStats() {
    return {
      accuracy: this.getAccuracy(),
      precision: this.getPrecision(),
      recall: this.getRecall(),
      truePositives: this.results.truePositives,
      falsePositives: this.results.falsePositives,
      falseNegatives: this.results.falseNegatives,
      trueNegatives: this.results.trueNegatives,
      totalProcessed: this.results.totalProcessed,
      recentDetections: this.results.detections.slice(-30)
    };
  }

  reset() {
    this.vehicleHistory.clear();
    this.sourceRates.clear();
    this.knownVehicles.clear();
    this.globalMessageTimestamps = [];
    this.globalRateHistory = [];
    this.globalMean = 0;
    this.globalStdDev = 1;
    this.results = {
      truePositives: 0,
      falsePositives: 0,
      falseNegatives: 0,
      trueNegatives: 0,
      totalProcessed: 0,
      detections: []
    };
  }
}

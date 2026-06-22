/* ============================================================
   main.js — Application Bootstrap & Animation Loop
   Wires up all systems: intersection, vehicles, V2X, attacks, detector, dashboard
   ============================================================ */

import { IntersectionRenderer } from './intersection.js';
import { VehicleManager } from './vehicle.js';
import { V2XMessageBus } from './v2x.js';
import { AttackEngine } from './attacks.js';
import { AnomalyDetector } from './detector.js';
import { Dashboard } from './dashboard.js';

class DigitalTwinApp {
  constructor() {
    this.canvas = document.getElementById('intersection-canvas');
    this.isRunning = true;
    this.simSpeed = 1.0;
    this.frameCount = 0;

    // Initialize systems
    this.intersection = new IntersectionRenderer(this.canvas);
    this.vehicleManager = new VehicleManager();
    this.v2x = new V2XMessageBus();
    this.detector = new AnomalyDetector();
    this.attackEngine = new AttackEngine(this.v2x, this.vehicleManager);
    this.dashboard = new Dashboard();

    // Wire up V2X → Detector
    this.v2x.subscribe(msg => {
      if (msg.type === 'BSM') {
        const verdict = this.detector.analyze(msg);
        if (verdict.isAnomaly) {
          this.dashboard.addLogEntry(verdict);
        }
      }
    });

    // Wire up V2X → Visual pulses
    this.v2x.subscribe(msg => {
      if (msg.type === 'BSM' && msg._sourceVehicle) {
        const rsu = this.intersection.getRSUPosition();
        this.intersection.addV2XPulse(
          msg._sourceVehicle.x,
          msg._sourceVehicle.y,
          rsu.x,
          rsu.y,
          msg.isAttack
        );
      }
    });

    // Event listeners
    this.bindControls();
    this.handleResize();

    // Start
    this.lastTime = performance.now();
    this.animate();

    console.log('%c🚦 Digital Twin Traffic Intersection — Initialized', 'color: #2dd4bf; font-weight: bold; font-size: 14px;');
    console.log('%c   Block Brain Cyber-Detection Engine v1.0', 'color: #6b7280; font-size: 11px;');
  }

  bindControls() {
    // Play/Pause
    const btnPlay = document.getElementById('btn-play');
    const btnPause = document.getElementById('btn-pause');
    const btnReset = document.getElementById('btn-reset');

    if (btnPlay) btnPlay.addEventListener('click', () => this.play());
    if (btnPause) btnPause.addEventListener('click', () => this.pause());
    if (btnReset) btnReset.addEventListener('click', () => this.reset());

    // Speed slider
    const speedSlider = document.getElementById('sim-speed');
    if (speedSlider) {
      speedSlider.addEventListener('input', (e) => {
        this.simSpeed = parseFloat(e.target.value);
        this.dashboard.updateSimSpeed(this.simSpeed);
      });
    }

    // Sensitivity slider
    const sensitivitySlider = document.getElementById('sensitivity');
    if (sensitivitySlider) {
      sensitivitySlider.addEventListener('input', (e) => {
        const val = parseFloat(e.target.value);
        this.detector.setSensitivity(val);
        this.dashboard.updateSensitivity(val);
      });
    }

    // Attack toggles
    ['replay', 'spoofing', 'dos', 'tamper'].forEach(type => {
      const btn = document.getElementById(`btn-${type}`);
      if (btn) {
        btn.addEventListener('click', () => {
          this.attackEngine.toggle(type);
          btn.classList.toggle('active');
        });
      }
    });

    // Window resize
    window.addEventListener('resize', () => this.handleResize());
  }

  handleResize() {
    this.intersection.resize();
  }

  play() {
    this.isRunning = true;
    document.getElementById('btn-play')?.classList.add('active');
    document.getElementById('btn-pause')?.classList.remove('active');
  }

  pause() {
    this.isRunning = false;
    document.getElementById('btn-play')?.classList.remove('active');
    document.getElementById('btn-pause')?.classList.add('active');
  }

  reset() {
    this.vehicleManager = new VehicleManager();
    this.v2x = new V2XMessageBus();
    this.detector = new AnomalyDetector();

    // Re-create attack engine with new v2x bus
    const activeAttacks = this.attackEngine.getActiveAttacks();
    this.attackEngine = new AttackEngine(this.v2x, this.vehicleManager);

    // Re-wire V2X subscriptions
    this.v2x.subscribe(msg => {
      if (msg.type === 'BSM') {
        const verdict = this.detector.analyze(msg);
        if (verdict.isAnomaly) {
          this.dashboard.addLogEntry(verdict);
        }
      }
    });

    this.v2x.subscribe(msg => {
      if (msg.type === 'BSM' && msg._sourceVehicle) {
        const rsu = this.intersection.getRSUPosition();
        this.intersection.addV2XPulse(
          msg._sourceVehicle.x,
          msg._sourceVehicle.y,
          rsu.x,
          rsu.y,
          msg.isAttack
        );
      }
    });

    // Clear attack buttons
    ['replay', 'spoofing', 'dos', 'tamper'].forEach(type => {
      document.getElementById(`btn-${type}`)?.classList.remove('active');
    });

    this.dashboard.clearLog();
    this.dashboard.cacheElements();
    this.frameCount = 0;
    this.play();
  }

  animate() {
    requestAnimationFrame(() => this.animate());

    if (!this.isRunning) return;

    const now = performance.now();
    const rawDt = (now - this.lastTime) / 16.67; // Normalize to ~60fps
    this.lastTime = now;

    const dt = rawDt * this.simSpeed;
    this.frameCount++;

    // Update signal state
    const signalState = this.intersection.getSignalState();

    // Update vehicles
    this.vehicleManager.update(signalState, this.intersection);

    // Generate & broadcast V2X messages
    const vehicles = this.vehicleManager.getVehicles();
    this.v2x.processVehicleBSMs(vehicles, signalState);
    this.v2x.updateMPS(dt);

    // Run attacks
    this.attackEngine.update();

    // Render
    this.intersection.render(vehicles, dt);

    // Update dashboard (every 5 frames for performance)
    if (this.frameCount % 5 === 0) {
      this.dashboard.update(
        this.v2x.getStats(),
        this.detector.getStats(),
        this.attackEngine.getStats(),
        vehicles.length,
        this.simSpeed
      );
    }
  }
}

// Boot
document.addEventListener('DOMContentLoaded', () => {
  window.app = new DigitalTwinApp();
});

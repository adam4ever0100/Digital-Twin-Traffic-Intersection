/* ============================================================
   v2x.js — V2X Communication System
   Generates BSM, SPaT, MAP messages per SAE J2735
   ============================================================ */

export class V2XMessageBus {
  constructor() {
    this.listeners = [];
    this.messageLog = [];
    this.messageCount = 0;
    this.messagesPerSecond = 0;
    this.frameMessageCount = 0;
    this.fpsCounter = 0;

    // Intersection config
    this.intersectionId = 'INT-001';
    this.baseLat = 40.7128;
    this.baseLon = -74.0060;

    // MAP is static, generated once
    this.mapMessage = this.generateMAP();
  }

  subscribe(listener) {
    this.listeners.push(listener);
  }

  broadcast(message) {
    this.messageCount++;
    this.frameMessageCount++;
    this.messageLog.push(message);

    // Keep log manageable
    if (this.messageLog.length > 500) {
      this.messageLog = this.messageLog.slice(-300);
    }

    // Notify all listeners
    this.listeners.forEach(listener => {
      try {
        listener(message);
      } catch (e) {
        // Listener error, ignore
      }
    });
  }

  updateMPS(dt) {
    this.fpsCounter += dt;
    if (this.fpsCounter >= 60) { // roughly 1 second at 60fps
      this.messagesPerSecond = this.frameMessageCount;
      this.frameMessageCount = 0;
      this.fpsCounter = 0;
    }
  }

  generateBSM(vehicle) {
    const pos = vehicle.getPosition();
    return {
      type: 'BSM',
      msgId: `BSM-${this.messageCount}`,
      vehicleId: vehicle.id,
      timestamp: Date.now(),
      position: {
        lat: pos.lat,
        lon: pos.lon
      },
      speed: parseFloat((vehicle.speed * 3.6).toFixed(1)), // Convert to km/h
      heading: vehicle.heading,
      acceleration: parseFloat(vehicle.acceleration.toFixed(2)),
      brakeStatus: vehicle.brakeStatus,
      size: {
        width: vehicle.size.width,
        length: vehicle.size.length
      },
      isAttack: false,
      attackType: null,
      _sourceVehicle: vehicle // internal reference, not part of "real" BSM
    };
  }

  generateSPaT(signalState) {
    return {
      type: 'SPaT',
      msgId: `SPaT-${this.messageCount}`,
      intersectionId: this.intersectionId,
      timestamp: Date.now(),
      phases: [
        {
          direction: 'N-S',
          state: signalState.ns,
          timeRemaining: signalState.timeRemaining
        },
        {
          direction: 'E-W',
          state: signalState.ew,
          timeRemaining: signalState.timeRemaining
        }
      ],
      isAttack: false,
      attackType: null
    };
  }

  generateMAP() {
    return {
      type: 'MAP',
      msgId: 'MAP-001',
      intersectionId: this.intersectionId,
      timestamp: Date.now(),
      geometry: {
        center: {
          lat: this.baseLat,
          lon: this.baseLon
        },
        approaches: 4,
        lanesPerApproach: 2,
        speedLimit: 50, // km/h
        roadWidth: 12   // meters
      },
      isAttack: false,
      attackType: null
    };
  }

  processVehicleBSMs(vehicles, signalState) {
    vehicles.forEach(vehicle => {
      if (vehicle.shouldGenerateBSM()) {
        const bsm = this.generateBSM(vehicle);
        this.broadcast(bsm);
        vehicle.resetBSMTimer();
      }
    });

    // SPaT broadcasts at ~1Hz (every 60 frames)
    if (this.messageCount % 60 === 0) {
      const spat = this.generateSPaT(signalState);
      this.broadcast(spat);
    }
  }

  getRecentMessages(count = 20) {
    return this.messageLog.slice(-count);
  }

  getStats() {
    return {
      totalMessages: this.messageCount,
      messagesPerSecond: this.messagesPerSecond,
      logSize: this.messageLog.length
    };
  }
}

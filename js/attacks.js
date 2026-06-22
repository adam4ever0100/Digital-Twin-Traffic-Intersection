/* ============================================================
   attacks.js — Attack Injection Engine
   Simulates replay, spoofing, DoS, and message tampering attacks
   ============================================================ */

export class AttackEngine {
  constructor(v2xBus, vehicleManager) {
    this.v2x = v2xBus;
    this.vehicleManager = vehicleManager;

    // Attack states
    this.attacks = {
      replay: { active: false, intensity: 0.5, label: 'Replay', icon: '🔁' },
      spoofing: { active: false, intensity: 0.5, label: 'Spoofing', icon: '👻' },
      dos: { active: false, intensity: 0.5, label: 'DoS', icon: '💥' },
      tamper: { active: false, intensity: 0.5, label: 'Tamper', icon: '✏️' }
    };

    // Captured messages for replay
    this.capturedMessages = [];
    this.attackTimer = 0;
    this.attacksInjected = {
      replay: 0,
      spoofing: 0,
      dos: 0,
      tamper: 0
    };
    this.totalAttacksInjected = 0;

    // Fake vehicle IDs for spoofing
    this.fakeVehicleCounter = 900;

    // Capture messages for replay
    this.v2x.subscribe(msg => {
      if (!msg.isAttack && msg.type === 'BSM') {
        this.capturedMessages.push(JSON.parse(JSON.stringify(msg)));
        if (this.capturedMessages.length > 50) {
          this.capturedMessages.shift();
        }
      }
    });
  }

  toggle(attackType) {
    if (this.attacks[attackType]) {
      this.attacks[attackType].active = !this.attacks[attackType].active;
    }
  }

  setIntensity(attackType, value) {
    if (this.attacks[attackType]) {
      this.attacks[attackType].intensity = value;
    }
  }

  isAnyActive() {
    return Object.values(this.attacks).some(a => a.active);
  }

  getActiveAttacks() {
    return Object.entries(this.attacks)
      .filter(([, a]) => a.active)
      .map(([key]) => key);
  }

  update() {
    this.attackTimer++;

    if (this.attacks.replay.active) this.injectReplay();
    if (this.attacks.spoofing.active) this.injectSpoofing();
    if (this.attacks.dos.active) this.injectDoS();
    if (this.attacks.tamper.active) this.injectTamper();
  }

  // --- Replay Attack ---
  // Re-transmit captured legitimate messages with stale timestamps
  injectReplay() {
    const intensity = this.attacks.replay.intensity;
    const rate = Math.ceil(intensity * 5); // 1-5 replays per cycle

    if (this.attackTimer % Math.max(1, Math.floor(20 / rate)) !== 0) return;
    if (this.capturedMessages.length < 3) return;

    // Pick a random old message
    const idx = Math.floor(Math.random() * this.capturedMessages.length);
    const original = this.capturedMessages[idx];
    const replayed = JSON.parse(JSON.stringify(original));

    // Keep the OLD timestamp (this is the hallmark of replay)
    replayed.isAttack = true;
    replayed.attackType = 'replay';
    replayed.msgId = `ATK-RPL-${this.totalAttacksInjected}`;
    // Timestamp stays old — detector should catch staleness

    this.v2x.broadcast(replayed);
    this.attacksInjected.replay++;
    this.totalAttacksInjected++;
  }

  // --- Spoofing Attack ---
  // Inject BSMs with fake positions / impossible speeds
  injectSpoofing() {
    const intensity = this.attacks.spoofing.intensity;
    const rate = Math.ceil(intensity * 3);

    if (this.attackTimer % Math.max(1, Math.floor(30 / rate)) !== 0) return;

    this.fakeVehicleCounter++;
    const fakeId = `V-${this.fakeVehicleCounter}`;

    // Mark a random real vehicle as compromised for visual effect
    const vehicles = this.vehicleManager.getVehicles();
    if (vehicles.length > 0) {
      const target = vehicles[Math.floor(Math.random() * vehicles.length)];
      target.isCompromised = true;
      setTimeout(() => { target.isCompromised = false; }, 3000);
    }

    const spoofedBSM = {
      type: 'BSM',
      msgId: `ATK-SPF-${this.totalAttacksInjected}`,
      vehicleId: fakeId,
      timestamp: Date.now(),
      position: {
        // Impossible position jump (teleportation)
        lat: 40.7128 + (Math.random() - 0.5) * 0.01,
        lon: -74.0060 + (Math.random() - 0.5) * 0.01
      },
      speed: 200 + Math.random() * 300, // Impossibly high speed (200-500 km/h)
      heading: Math.random() * 360,
      acceleration: 15 + Math.random() * 20, // Impossible acceleration
      brakeStatus: false,
      size: { width: 1.8, length: 4.5 },
      isAttack: true,
      attackType: 'spoofing'
    };

    this.v2x.broadcast(spoofedBSM);
    this.attacksInjected.spoofing++;
    this.totalAttacksInjected++;
  }

  // --- DoS Flood ---
  // Overwhelm the bus with many junk messages
  injectDoS() {
    const intensity = this.attacks.dos.intensity;
    const burstSize = Math.ceil(intensity * 15); // 1-15 messages per frame

    if (this.attackTimer % 3 !== 0) return;

    for (let i = 0; i < burstSize; i++) {
      const junkMsg = {
        type: 'BSM',
        msgId: `ATK-DOS-${this.totalAttacksInjected}`,
        vehicleId: `JUNK-${Math.floor(Math.random() * 9999)}`,
        timestamp: Date.now(),
        position: {
          lat: 40.7128 + (Math.random() - 0.5) * 0.001,
          lon: -74.0060 + (Math.random() - 0.5) * 0.001
        },
        speed: Math.random() * 100,
        heading: Math.random() * 360,
        acceleration: Math.random() * 5,
        brakeStatus: Math.random() > 0.5,
        size: { width: 1.8, length: 4.5 },
        isAttack: true,
        attackType: 'dos'
      };

      this.v2x.broadcast(junkMsg);
      this.attacksInjected.dos++;
      this.totalAttacksInjected++;
    }
  }

  // --- Message Tampering ---
  // Intercept and modify legitimate messages
  injectTamper() {
    const intensity = this.attacks.tamper.intensity;
    const rate = Math.ceil(intensity * 3);

    if (this.attackTimer % Math.max(1, Math.floor(25 / rate)) !== 0) return;
    if (this.capturedMessages.length < 2) return;

    const idx = Math.floor(Math.random() * this.capturedMessages.length);
    const original = this.capturedMessages[idx];
    const tampered = JSON.parse(JSON.stringify(original));

    // Tamper: reverse heading, negate speed, flip brake
    tampered.timestamp = Date.now(); // Fresh timestamp (unlike replay)
    tampered.speed = original.speed > 0 ? -original.speed : 999; // Negative or absurd
    tampered.heading = (original.heading + 180) % 360; // Opposite direction
    tampered.brakeStatus = !original.brakeStatus;
    tampered.acceleration = -original.acceleration * 5; // Exaggerated
    tampered.isAttack = true;
    tampered.attackType = 'tamper';
    tampered.msgId = `ATK-TMP-${this.totalAttacksInjected}`;

    this.v2x.broadcast(tampered);
    this.attacksInjected.tamper++;
    this.totalAttacksInjected++;
  }

  getStats() {
    return {
      ...this.attacksInjected,
      total: this.totalAttacksInjected,
      activeAttacks: this.getActiveAttacks()
    };
  }

  reset() {
    this.attacksInjected = { replay: 0, spoofing: 0, dos: 0, tamper: 0 };
    this.totalAttacksInjected = 0;
    this.capturedMessages = [];
    Object.values(this.attacks).forEach(a => a.active = false);
  }
}

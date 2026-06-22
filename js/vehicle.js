/* ============================================================
   vehicle.js — Vehicle Simulation
   Vehicles that spawn, move through the intersection, obey signals
   ============================================================ */

const VEHICLE_COLORS = [
  'hsl(200, 60%, 50%)',   // Blue
  'hsl(160, 55%, 45%)',   // Teal
  'hsl(270, 50%, 55%)',   // Purple
  'hsl(30, 65%, 55%)',    // Orange
  'hsl(340, 55%, 50%)',   // Rose
  'hsl(180, 50%, 45%)',   // Cyan
  'hsl(220, 55%, 55%)',   // Slate blue
  'hsl(45, 60%, 50%)',    // Gold
];

let vehicleCounter = 0;

export class Vehicle {
  constructor(x, y, heading, lane, direction) {
    vehicleCounter++;
    this.id = `V-${String(vehicleCounter).padStart(3, '0')}`;
    this.x = x;
    this.y = y;
    this.heading = heading;       // degrees: 0=up, 90=right, 180=down, 270=left
    this.lane = lane;             // 'left' or 'right' (relative to direction)
    this.direction = direction;   // 'north', 'south', 'east', 'west' (approach direction)
    this.speed = 1.5 + Math.random() * 1.0; // pixels per frame
    this.maxSpeed = this.speed;
    this.acceleration = 0;
    this.brakeStatus = false;
    this.size = {
      width: 1.6 + Math.random() * 0.4,
      length: 3.5 + Math.random() * 1.5
    };
    this.color = VEHICLE_COLORS[Math.floor(Math.random() * VEHICLE_COLORS.length)];
    this.isCompromised = false;
    this.turnIntent = this.decideTurn(); // 'straight', 'left', 'right'
    this.hasCrossedIntersection = false;
    this.bsmTimer = 0;
    this.bsmInterval = 6; // Generate BSM every 6 frames (~10Hz at 60fps)
    this.alive = true;
    this.stoppedFrames = 0;

    // Simulated lat/lon (centered around a fake intersection)
    this.baseLat = 40.7128;
    this.baseLon = -74.0060;
  }

  decideTurn() {
    const r = Math.random();
    if (r < 0.6) return 'straight';
    if (r < 0.85) return 'right';
    return 'left';
  }

  update(signalState, intersectionCenter, roadWidth, canvasWidth, canvasHeight) {
    const hw = roadWidth / 2;
    const cx = intersectionCenter.x;
    const cy = intersectionCenter.y;

    // Determine if we need to stop for a red signal
    const shouldStop = this.shouldStopForSignal(signalState, cx, cy, hw);

    if (shouldStop) {
      this.speed = Math.max(0, this.speed - 0.08);
      this.brakeStatus = true;
      this.acceleration = -0.08;
      if (this.speed < 0.1) {
        this.speed = 0;
        this.stoppedFrames++;
      }
    } else {
      this.brakeStatus = false;
      if (this.speed < this.maxSpeed) {
        this.speed = Math.min(this.maxSpeed, this.speed + 0.04);
        this.acceleration = 0.04;
      } else {
        this.acceleration = 0;
      }
    }

    // Move vehicle
    const rad = this.heading * Math.PI / 180;
    this.x += Math.sin(rad) * this.speed;
    this.y -= Math.cos(rad) * this.speed;

    // Handle turns in the intersection
    this.handleTurn(cx, cy, hw);

    // BSM timer
    this.bsmTimer++;

    // Check if vehicle has left the canvas
    const margin = 80;
    if (this.x < -margin || this.x > canvasWidth + margin ||
        this.y < -margin || this.y > canvasHeight + margin) {
      this.alive = false;
    }
  }

  shouldStopForSignal(signalState, cx, cy, hw) {
    const stopLineOffset = hw + 25;
    const approachDist = 100;

    if (this.hasCrossedIntersection) return false;

    switch (this.direction) {
      case 'south': // Moving down (heading 180), check N-S signal
        if (signalState.ns === 'red' || signalState.ns === 'yellow') {
          const stopY = cy - stopLineOffset;
          if (this.y < stopY && this.y > stopY - approachDist) return true;
        }
        break;
      case 'north': // Moving up (heading 0), check N-S signal
        if (signalState.ns === 'red' || signalState.ns === 'yellow') {
          const stopY = cy + stopLineOffset;
          if (this.y > stopY && this.y < stopY + approachDist) return true;
        }
        break;
      case 'east': // Moving right (heading 90), check E-W signal
        if (signalState.ew === 'red' || signalState.ew === 'yellow') {
          const stopX = cx - stopLineOffset;
          if (this.x < stopX && this.x > stopX - approachDist) return true;
        }
        break;
      case 'west': // Moving left (heading 270), check E-W signal
        if (signalState.ew === 'red' || signalState.ew === 'yellow') {
          const stopX = cx + stopLineOffset;
          if (this.x > stopX && this.x < stopX + approachDist) return true;
        }
        break;
    }
    return false;
  }

  handleTurn(cx, cy, hw) {
    const inIntersection = Math.abs(this.x - cx) < hw && Math.abs(this.y - cy) < hw;

    if (inIntersection && !this.hasCrossedIntersection) {
      this.hasCrossedIntersection = true;

      if (this.turnIntent === 'right') {
        this.heading = (this.heading + 90) % 360;
      } else if (this.turnIntent === 'left') {
        this.heading = (this.heading + 270) % 360;
      }
    }
  }

  shouldGenerateBSM() {
    return this.bsmTimer >= this.bsmInterval;
  }

  resetBSMTimer() {
    this.bsmTimer = 0;
  }

  getPosition() {
    return {
      lat: this.baseLat + (this.y - 300) * 0.00001,
      lon: this.baseLon + (this.x - 400) * 0.00001
    };
  }

  getState() {
    return {
      id: this.id,
      x: this.x,
      y: this.y,
      heading: this.heading,
      speed: this.speed,
      acceleration: this.acceleration,
      brakeStatus: this.brakeStatus,
      size: { ...this.size },
      position: this.getPosition(),
      isCompromised: this.isCompromised
    };
  }
}

export class VehicleManager {
  constructor() {
    this.vehicles = [];
    this.spawnTimer = 0;
    this.spawnInterval = 80;  // frames between spawns
    this.maxVehicles = 14;
  }

  update(signalState, intersection) {
    const center = intersection.getIntersectionCenter();
    const rw = intersection.getRoadWidth();

    // Spawn new vehicles
    this.spawnTimer++;
    if (this.spawnTimer >= this.spawnInterval && this.vehicles.length < this.maxVehicles) {
      this.spawnTimer = 0;
      this.spawnVehicle(center, rw, intersection.width, intersection.height);
    }

    // Update all vehicles
    this.vehicles.forEach(v => {
      v.update(signalState, center, rw, intersection.width, intersection.height);
    });

    // Remove dead vehicles
    this.vehicles = this.vehicles.filter(v => v.alive);
  }

  spawnVehicle(center, rw, canvasWidth, canvasHeight) {
    const hw = rw / 2;
    const laneOffset = hw / 2;
    const edge = Math.floor(Math.random() * 4);
    let x, y, heading, direction, lane;

    switch (edge) {
      case 0: // From North, going South
        x = center.x + laneOffset;
        y = -30;
        heading = 180;
        direction = 'south';
        lane = 'right';
        break;
      case 1: // From South, going North
        x = center.x - laneOffset;
        y = canvasHeight + 30;
        heading = 0;
        direction = 'north';
        lane = 'right';
        break;
      case 2: // From West, going East
        x = -30;
        y = center.y + laneOffset;
        heading = 90;
        direction = 'east';
        lane = 'right';
        break;
      case 3: // From East, going West
        x = canvasWidth + 30;
        y = center.y - laneOffset;
        heading = 270;
        direction = 'west';
        lane = 'right';
        break;
    }

    this.vehicles.push(new Vehicle(x, y, heading, lane, direction));
  }

  getVehicles() {
    return this.vehicles;
  }

  getVehicleById(id) {
    return this.vehicles.find(v => v.id === id);
  }

  setCompromised(vehicleId, status) {
    const v = this.getVehicleById(vehicleId);
    if (v) v.isCompromised = status;
  }
}

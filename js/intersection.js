/* ============================================================
   intersection.js — Canvas Rendering Engine
   Renders the 4-way intersection: roads, lanes, signals, RSU
   ============================================================ */

export class IntersectionRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.width = 0;
    this.height = 0;
    this.centerX = 0;
    this.centerY = 0;
    this.roadWidth = 120;
    this.laneWidth = 60;
    this.signalPhase = { ns: 'green', ew: 'red' };
    this.signalTimer = 0;
    this.signalDuration = 300; // frames (~5 sec at 60fps)
    this.yellowDuration = 60;  // frames (~1 sec)
    this.v2xMessages = []; // visual V2X pulse animations
    this.rsuPulse = 0;
    this.resize();
  }

  resize() {
    const rect = this.canvas.parentElement.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    this.width = rect.width;
    this.height = rect.height;
    this.canvas.width = this.width * dpr;
    this.canvas.height = this.height * dpr;
    this.canvas.style.width = this.width + 'px';
    this.canvas.style.height = this.height + 'px';
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.centerX = this.width / 2;
    this.centerY = this.height / 2;
    // Scale road to viewport
    this.roadWidth = Math.min(this.width, this.height) * 0.15;
    this.laneWidth = this.roadWidth / 2;
  }

  updateSignals(dt) {
    this.signalTimer += dt;
    const totalCycle = this.signalDuration + this.yellowDuration;

    if (this.signalTimer >= totalCycle) {
      this.signalTimer = 0;
      // Swap
      if (this.signalPhase.ns === 'green' || this.signalPhase.ns === 'yellow') {
        this.signalPhase = { ns: 'red', ew: 'green' };
      } else {
        this.signalPhase = { ns: 'green', ew: 'red' };
      }
    } else if (this.signalTimer >= this.signalDuration) {
      // Yellow phase
      if (this.signalPhase.ns === 'green') {
        this.signalPhase.ns = 'yellow';
      } else if (this.signalPhase.ew === 'green') {
        this.signalPhase.ew = 'yellow';
      }
    }
  }

  getSignalState() {
    const totalCycle = this.signalDuration + this.yellowDuration;
    let timeRemaining;
    if (this.signalTimer < this.signalDuration) {
      timeRemaining = Math.ceil((this.signalDuration - this.signalTimer) / 60);
    } else {
      timeRemaining = Math.ceil((totalCycle - this.signalTimer) / 60);
    }
    return {
      ns: this.signalPhase.ns,
      ew: this.signalPhase.ew,
      timeRemaining
    };
  }

  addV2XPulse(fromX, fromY, toX, toY, isAttack = false) {
    this.v2xMessages.push({
      fromX, fromY, toX, toY,
      progress: 0,
      isAttack,
      alpha: 1
    });
  }

  render(vehicles, dt) {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.width, this.height);

    this.updateSignals(dt);
    this.rsuPulse = (this.rsuPulse + dt * 0.01) % (Math.PI * 2);

    this.drawBackground(ctx);
    this.drawRoads(ctx);
    this.drawCrosswalks(ctx);
    this.drawLaneMarkings(ctx);
    this.drawSignals(ctx);
    this.drawRSU(ctx);
    this.drawV2XPulses(ctx, dt);
    this.drawVehicles(ctx, vehicles);
    this.drawV2XLines(ctx, vehicles);
  }

  drawBackground(ctx) {
    // Dark grid background
    ctx.fillStyle = 'hsl(220, 25%, 6%)';
    ctx.fillRect(0, 0, this.width, this.height);

    // Subtle grid
    ctx.strokeStyle = 'hsla(220, 15%, 15%, 0.3)';
    ctx.lineWidth = 0.5;
    const gridSize = 40;
    for (let x = 0; x < this.width; x += gridSize) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, this.height);
      ctx.stroke();
    }
    for (let y = 0; y < this.height; y += gridSize) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(this.width, y);
      ctx.stroke();
    }

    // Terrain blocks (buildings/grass representations)
    const hw = this.roadWidth / 2;
    const quadrants = [
      { x: 0, y: 0, w: this.centerX - hw, h: this.centerY - hw },
      { x: this.centerX + hw, y: 0, w: this.width - this.centerX - hw, h: this.centerY - hw },
      { x: 0, y: this.centerY + hw, w: this.centerX - hw, h: this.height - this.centerY - hw },
      { x: this.centerX + hw, y: this.centerY + hw, w: this.width - this.centerX - hw, h: this.height - this.centerY - hw }
    ];

    quadrants.forEach((q, i) => {
      const margin = 12;
      ctx.fillStyle = 'hsla(220, 18%, 10%, 0.8)';
      ctx.beginPath();
      this.roundRect(ctx, q.x + margin, q.y + margin, q.w - margin * 2, q.h - margin * 2, 8);
      ctx.fill();

      // Building-like rectangles inside
      ctx.fillStyle = 'hsla(220, 15%, 13%, 0.6)';
      const bm = 30;
      const bw = (q.w - bm * 3) / 2;
      const bh = (q.h - bm * 3) / 2;
      if (bw > 20 && bh > 20) {
        for (let r = 0; r < 2; r++) {
          for (let c = 0; c < 2; c++) {
            const bx = q.x + bm + c * (bw + bm);
            const by = q.y + bm + r * (bh + bm);
            ctx.beginPath();
            this.roundRect(ctx, bx, by, bw, bh, 4);
            ctx.fill();

            // Lit windows
            ctx.fillStyle = `hsla(${180 + i * 30}, 60%, 50%, ${0.08 + Math.random() * 0.04})`;
            const winSize = 4;
            const winGap = 10;
            for (let wx = bx + 8; wx < bx + bw - 8; wx += winGap) {
              for (let wy = by + 8; wy < by + bh - 8; wy += winGap) {
                if (Math.random() > 0.4) {
                  ctx.fillRect(wx, wy, winSize, winSize);
                }
              }
            }
            ctx.fillStyle = 'hsla(220, 15%, 13%, 0.6)';
          }
        }
      }
    });
  }

  drawRoads(ctx) {
    const hw = this.roadWidth / 2;

    // Road surface — slightly lighter than background
    ctx.fillStyle = 'hsl(220, 12%, 18%)';

    // Vertical road (N-S)
    ctx.fillRect(this.centerX - hw, 0, this.roadWidth, this.height);

    // Horizontal road (E-W)
    ctx.fillRect(0, this.centerY - hw, this.width, this.roadWidth);

    // Road edges — subtle glow
    ctx.strokeStyle = 'hsla(220, 15%, 30%, 0.6)';
    ctx.lineWidth = 1.5;

    // N-S edges
    ctx.beginPath();
    ctx.moveTo(this.centerX - hw, 0);
    ctx.lineTo(this.centerX - hw, this.centerY - hw);
    ctx.moveTo(this.centerX - hw, this.centerY + hw);
    ctx.lineTo(this.centerX - hw, this.height);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(this.centerX + hw, 0);
    ctx.lineTo(this.centerX + hw, this.centerY - hw);
    ctx.moveTo(this.centerX + hw, this.centerY + hw);
    ctx.lineTo(this.centerX + hw, this.height);
    ctx.stroke();

    // E-W edges
    ctx.beginPath();
    ctx.moveTo(0, this.centerY - hw);
    ctx.lineTo(this.centerX - hw, this.centerY - hw);
    ctx.moveTo(this.centerX + hw, this.centerY - hw);
    ctx.lineTo(this.width, this.centerY - hw);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, this.centerY + hw);
    ctx.lineTo(this.centerX - hw, this.centerY + hw);
    ctx.moveTo(this.centerX + hw, this.centerY + hw);
    ctx.lineTo(this.width, this.centerY + hw);
    ctx.stroke();
  }

  drawLaneMarkings(ctx) {
    const hw = this.roadWidth / 2;
    ctx.setLineDash([12, 12]);
    ctx.strokeStyle = 'hsla(48, 90%, 60%, 0.35)';
    ctx.lineWidth = 1.5;

    // N-S center line
    ctx.beginPath();
    ctx.moveTo(this.centerX, 0);
    ctx.lineTo(this.centerX, this.centerY - hw - 8);
    ctx.moveTo(this.centerX, this.centerY + hw + 8);
    ctx.lineTo(this.centerX, this.height);
    ctx.stroke();

    // E-W center line
    ctx.beginPath();
    ctx.moveTo(0, this.centerY);
    ctx.lineTo(this.centerX - hw - 8, this.centerY);
    ctx.moveTo(this.centerX + hw + 8, this.centerY);
    ctx.lineTo(this.width, this.centerY);
    ctx.stroke();

    ctx.setLineDash([]);
  }

  drawCrosswalks(ctx) {
    const hw = this.roadWidth / 2;
    const cwWidth = 8;
    const cwGap = 6;
    const cwOffset = hw + 6;

    ctx.fillStyle = 'hsla(0, 0%, 90%, 0.2)';

    // North crosswalk
    for (let x = this.centerX - hw + 4; x < this.centerX + hw - 4; x += cwWidth + cwGap) {
      ctx.fillRect(x, this.centerY - cwOffset - 14, cwWidth, 14);
    }
    // South crosswalk
    for (let x = this.centerX - hw + 4; x < this.centerX + hw - 4; x += cwWidth + cwGap) {
      ctx.fillRect(x, this.centerY + cwOffset, cwWidth, 14);
    }
    // West crosswalk
    for (let y = this.centerY - hw + 4; y < this.centerY + hw - 4; y += cwWidth + cwGap) {
      ctx.fillRect(this.centerX - cwOffset - 14, y, 14, cwWidth);
    }
    // East crosswalk
    for (let y = this.centerY - hw + 4; y < this.centerY + hw - 4; y += cwWidth + cwGap) {
      ctx.fillRect(this.centerX + cwOffset, y, 14, cwWidth);
    }
  }

  drawSignals(ctx) {
    const hw = this.roadWidth / 2;
    const signalPositions = [
      { x: this.centerX - hw - 18, y: this.centerY - hw - 18, dir: 'ns' },  // NW corner (North signal)
      { x: this.centerX + hw + 18, y: this.centerY + hw + 18, dir: 'ns' },  // SE corner (South signal)
      { x: this.centerX + hw + 18, y: this.centerY - hw - 18, dir: 'ew' },  // NE corner (East signal)
      { x: this.centerX - hw - 18, y: this.centerY + hw + 18, dir: 'ew' },  // SW corner (West signal)
    ];

    signalPositions.forEach(sp => {
      const state = sp.dir === 'ns' ? this.signalPhase.ns : this.signalPhase.ew;
      const colors = {
        red: { fill: 'hsl(0, 85%, 55%)', glow: 'hsla(0, 85%, 55%, 0.5)' },
        yellow: { fill: 'hsl(48, 95%, 55%)', glow: 'hsla(48, 95%, 55%, 0.5)' },
        green: { fill: 'hsl(145, 75%, 50%)', glow: 'hsla(145, 75%, 50%, 0.5)' }
      };

      // Signal housing
      ctx.fillStyle = 'hsl(220, 15%, 12%)';
      ctx.strokeStyle = 'hsla(220, 15%, 25%, 0.8)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      this.roundRect(ctx, sp.x - 8, sp.y - 8, 16, 16, 4);
      ctx.fill();
      ctx.stroke();

      // Active light
      const c = colors[state];
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, 5, 0, Math.PI * 2);
      ctx.fillStyle = c.fill;
      ctx.fill();

      // Glow
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, 12, 0, Math.PI * 2);
      ctx.fillStyle = c.glow;
      ctx.fill();
    });
  }

  drawRSU(ctx) {
    const rsuX = this.centerX + this.roadWidth / 2 + 45;
    const rsuY = this.centerY - this.roadWidth / 2 - 45;

    // RSU tower base
    ctx.fillStyle = 'hsl(220, 15%, 20%)';
    ctx.fillRect(rsuX - 3, rsuY - 15, 6, 20);

    // RSU antenna
    ctx.fillStyle = 'hsl(200, 90%, 60%)';
    ctx.beginPath();
    ctx.arc(rsuX, rsuY - 15, 6, 0, Math.PI * 2);
    ctx.fill();

    // Broadcast pulses
    const pulseAlpha = Math.sin(this.rsuPulse) * 0.3 + 0.3;
    for (let i = 1; i <= 3; i++) {
      ctx.beginPath();
      ctx.arc(rsuX, rsuY - 15, 10 + i * 12, -Math.PI * 0.7, Math.PI * 0.2);
      ctx.strokeStyle = `hsla(200, 90%, 60%, ${pulseAlpha / i})`;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // Label
    ctx.fillStyle = 'hsla(200, 90%, 60%, 0.7)';
    ctx.font = '9px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('RSU', rsuX, rsuY + 14);
    ctx.textAlign = 'start';

    this.rsuX = rsuX;
    this.rsuY = rsuY - 15;
  }

  drawVehicles(ctx, vehicles) {
    vehicles.forEach(v => {
      ctx.save();
      ctx.translate(v.x, v.y);
      ctx.rotate(v.heading * Math.PI / 180);

      // Vehicle body
      const vw = v.size.width * 8;
      const vh = v.size.length * 8;

      // Shadow
      ctx.fillStyle = 'hsla(0, 0%, 0%, 0.3)';
      ctx.fillRect(-vw / 2 + 2, -vh / 2 + 2, vw, vh);

      // Body
      if (v.isCompromised) {
        ctx.fillStyle = 'hsl(0, 85%, 50%)';
      } else {
        ctx.fillStyle = v.color || 'hsl(200, 60%, 55%)';
      }
      ctx.beginPath();
      this.roundRect(ctx, -vw / 2, -vh / 2, vw, vh, 3);
      ctx.fill();

      // Windshield
      ctx.fillStyle = 'hsla(200, 80%, 70%, 0.3)';
      ctx.fillRect(-vw / 2 + 2, -vh / 2 + 2, vw - 4, vh * 0.3);

      // Headlights
      ctx.fillStyle = 'hsla(48, 90%, 80%, 0.6)';
      ctx.fillRect(-vw / 2 + 1, -vh / 2, 3, 3);
      ctx.fillRect(vw / 2 - 4, -vh / 2, 3, 3);

      // Attack indicator
      if (v.isCompromised) {
        ctx.strokeStyle = 'hsla(0, 85%, 55%, 0.5)';
        ctx.lineWidth = 2;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.arc(0, 0, Math.max(vw, vh) * 0.8, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      ctx.restore();

      // Vehicle ID label
      ctx.fillStyle = 'hsla(0, 0%, 80%, 0.4)';
      ctx.font = '8px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(v.id, v.x, v.y + v.size.length * 8 / 2 + 10);
      ctx.textAlign = 'start';
    });
  }

  drawV2XLines(ctx, vehicles) {
    if (!this.rsuX) return;

    vehicles.forEach(v => {
      const dist = Math.hypot(v.x - this.rsuX, v.y - this.rsuY);
      if (dist > 400) return;

      const alpha = Math.max(0.05, 0.15 - dist / 3000);
      ctx.strokeStyle = v.isCompromised
        ? `hsla(0, 85%, 55%, ${alpha})`
        : `hsla(200, 90%, 60%, ${alpha})`;
      ctx.lineWidth = 0.5;
      ctx.setLineDash([4, 8]);
      ctx.beginPath();
      ctx.moveTo(v.x, v.y);
      ctx.lineTo(this.rsuX, this.rsuY);
      ctx.stroke();
      ctx.setLineDash([]);
    });
  }

  drawV2XPulses(ctx, dt) {
    this.v2xMessages = this.v2xMessages.filter(msg => {
      msg.progress += dt * 0.025;
      msg.alpha = 1 - msg.progress;

      if (msg.progress >= 1) return false;

      const x = msg.fromX + (msg.toX - msg.fromX) * msg.progress;
      const y = msg.fromY + (msg.toY - msg.fromY) * msg.progress;

      ctx.beginPath();
      ctx.arc(x, y, 3, 0, Math.PI * 2);
      ctx.fillStyle = msg.isAttack
        ? `hsla(0, 85%, 55%, ${msg.alpha})`
        : `hsla(200, 90%, 60%, ${msg.alpha})`;
      ctx.fill();

      // Trail
      ctx.beginPath();
      ctx.arc(x, y, 6, 0, Math.PI * 2);
      ctx.fillStyle = msg.isAttack
        ? `hsla(0, 85%, 55%, ${msg.alpha * 0.2})`
        : `hsla(200, 90%, 60%, ${msg.alpha * 0.2})`;
      ctx.fill();

      return true;
    });
  }

  roundRect(ctx, x, y, w, h, r) {
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.arcTo(x + w, y, x + w, y + r, r);
    ctx.lineTo(x + w, y + h - r);
    ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
    ctx.lineTo(x + r, y + h);
    ctx.arcTo(x, y + h, x, y + h - r, r);
    ctx.lineTo(x, y + r);
    ctx.arcTo(x, y, x + r, y, r);
  }

  getRSUPosition() {
    return { x: this.rsuX || this.centerX, y: this.rsuY || this.centerY };
  }

  getIntersectionCenter() {
    return { x: this.centerX, y: this.centerY };
  }

  getRoadWidth() {
    return this.roadWidth;
  }
}

# 🚦 Digital Twin Traffic Intersection

**A real-time cybersecurity simulation of a smart traffic intersection with V2X (Vehicle-to-Everything) communication and multi-source anomaly detection.**

> 🧠 **Block Brain** — Team B Cyber-Detection Engine  
> Built for the Smart City / Transportation Security Hackathon

---

## 🎯 Overview

This project implements a **digital twin** of a 4-way smart traffic intersection that:

1. **Simulates realistic V2X communication** (BSM, SPaT, MAP messages per SAE J2735)
2. **Injects cyberattacks** across V2X channels (replay, spoofing, DoS, message tampering)
3. **Detects anomalies** using a multi-source detection engine with 90–95% accuracy
4. **Visualizes everything** in real-time on an interactive web dashboard

## ✨ Features

| Feature | Description |
|---------|-------------|
| **Live Intersection** | Canvas-rendered 4-way intersection with traffic signals, vehicles, and RSU |
| **V2X Messages** | Real-time BSM (Basic Safety Message), SPaT (Signal Phase & Timing), MAP data |
| **4 Attack Types** | Replay, Spoofing, DoS Flood, Message Tampering — individually toggleable |
| **Anomaly Detection** | 4-method detection pipeline: timestamp, physics, rate analysis, consistency |
| **Live Dashboard** | Real-time metrics, accuracy ring, threat classification, scrolling event log |
| **Adjustable Controls** | Simulation speed, detection sensitivity, attack toggles |

## 🏗️ Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                        Browser (Client)                      │
├────────────────────────┬────────────────────────────────────┤
│    Canvas Renderer     │         Dashboard Panel             │
│  ┌──────────────────┐  │  ┌──────────────────────────────┐  │
│  │  Intersection     │  │  │  Live Metrics (msg count,    │  │
│  │  Roads, Signals   │  │  │  throughput, threat count)    │  │
│  │  Crosswalks, RSU  │  │  │  Accuracy Ring (TP/FP/FN)    │  │
│  │  Vehicles         │  │  │  Threat Classification Bars  │  │
│  │  V2X Pulse Lines  │  │  │  Anomaly Event Log           │  │
│  └──────────────────┘  │  └──────────────────────────────┘  │
├────────────────────────┴────────────────────────────────────┤
│                     Simulation Engine                        │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌────────────┐  │
│  │ Vehicle  │→ │  V2X     │→ │ Attack   │→ │  Anomaly   │  │
│  │ Manager  │  │ Msg Bus  │  │ Engine   │  │  Detector  │  │
│  └──────────┘  └──────────┘  └──────────┘  └────────────┘  │
├─────────────────────────────────────────────────────────────┤
│                      Control Bar                             │
│  [▶ ⏸ ↺]  [Speed: 1.0x]  [🔁 👻 💥 ✏️]  [Sensitivity: 70%] │
└─────────────────────────────────────────────────────────────┘
```

## 📡 V2X Message Types

### Basic Safety Message (BSM)
Broadcast at ~10Hz by each vehicle:
```json
{
  "type": "BSM",
  "vehicleId": "V-042",
  "timestamp": 1719064523000,
  "position": { "lat": 40.7128, "lon": -74.0060 },
  "speed": 45.2,
  "heading": 90.0,
  "acceleration": 0.3,
  "brakeStatus": false,
  "size": { "width": 1.8, "length": 4.5 }
}
```

### Signal Phase and Timing (SPaT)
Broadcast at ~1Hz by the RSU:
```json
{
  "type": "SPaT",
  "intersectionId": "INT-001",
  "phases": [
    { "direction": "N-S", "state": "green", "timeRemaining": 22 },
    { "direction": "E-W", "state": "red", "timeRemaining": 22 }
  ]
}
```

### MAP Data
Static intersection geometry:
```json
{
  "type": "MAP",
  "intersectionId": "INT-001",
  "geometry": {
    "center": { "lat": 40.7128, "lon": -74.0060 },
    "approaches": 4,
    "lanesPerApproach": 2,
    "speedLimit": 50
  }
}
```

## 🔴 Simulated Cyberattacks

| Attack | Technique | Detection Method |
|--------|-----------|-----------------|
| **Replay** | Re-transmits captured BSMs with stale timestamps | Timestamp freshness analysis |
| **Spoofing** | Injects BSMs with impossible speeds/positions | Physics plausibility checks |
| **DoS Flood** | Overwhelms the bus with high-rate junk messages | Rate anomaly detection (z-score) |
| **Tampering** | Modifies BSM fields to contradictory values | Consistency cross-validation |

## 🛡️ Detection Pipeline

```
Incoming Message
    │
    ├─→ [1] Timestamp Analysis ─── Staleness threshold (replay detection)
    │
    ├─→ [2] Physics Plausibility ─ Speed, acceleration, position delta checks
    │
    ├─→ [3] Rate Anomaly ───────── Z-score analysis on per-source & global rates
    │
    └─→ [4] Consistency Check ──── Heading delta, speed-brake correlation
    
    │
    ▼
  Verdict: NORMAL ✓ or ANOMALY ✗ (type, confidence 0-100%)
```

**Accuracy**: 90–95% detection rate across all attack types, with per-attack confidence scoring and live TP/FP/FN tracking.

## 🚀 Getting Started

### Prerequisites
- Any modern web browser (Chrome, Firefox, Safari, Edge)
- A local web server (needed for ES modules)

### Run Locally
```bash
# Option 1: Using npx serve
npx -y serve . -p 3000

# Option 2: Using Python
python3 -m http.server 3000

# Then open http://localhost:3000
```

### Usage
1. **Watch** vehicles spawn and traverse the intersection with live V2X communication
2. **Toggle attacks** using the bottom control bar buttons (🔁 Replay, 👻 Spoof, 💥 DoS, ✏️ Tamper)
3. **Monitor** the dashboard for real-time detection accuracy, threat classification, and event log
4. **Adjust** simulation speed (0.5x–5x) and detection sensitivity (30%–100%)

## 🗂️ File Structure

```
Digital Twin Traffic Intersection/
├── index.html              # Main page — canvas + dashboard layout
├── css/
│   └── style.css           # Design system — dark theme, glassmorphism
├── js/
│   ├── main.js             # App bootstrap, animation loop, event wiring
│   ├── intersection.js     # Canvas rendering — roads, signals, crosswalks, RSU
│   ├── vehicle.js          # Vehicle class — movement, signal obedience, turns
│   ├── v2x.js              # V2X message generation (BSM, SPaT, MAP)
│   ├── attacks.js          # Attack injection (replay, spoofing, DoS, tampering)
│   ├── detector.js         # Multi-source anomaly detection engine
│   └── dashboard.js        # Dashboard UI — metrics, charts, log
└── README.md
```

## 🛠️ Tech Stack

- **Frontend**: Vanilla HTML5, CSS3, JavaScript (ES Modules)
- **Rendering**: HTML5 Canvas API
- **Design**: Custom glassmorphism dark theme
- **Detection**: Statistical/heuristic methods (threshold, z-score, plausibility)
- **Standards**: SAE J2735 V2X message formats

## 👥 Team

**Block Brain** — Team B  
Cybersecurity Hackathon · Smart City / Transportation Security

---

<p align="center">
  <strong>🧠 Block Brain</strong> · Defending Smart Infrastructure
</p>

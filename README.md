# NetMind: Real-Time Network Behavioral Intelligence

NetMind is an end-to-end, real-time network anomaly detection and behavioral profiling system. It monitors raw network packets from a local interface, computes continuous statistical features (such as Shannon entropy, burst frequency, and silence gaps), and visualizes the network topology and insights through a high-performance Next.js and D3.js dashboard.

The goal of this project is to model network personalities using zero-assumption online learning, without relying on fixed threshold signatures.

## Architecture

*   **Backend (Python/FastAPI):**
    *   `scapy` for asynchronous raw packet sniffing.
    *   `numpy` and `scipy` for mathematical feature extraction (sliding windows).
    *   In-memory data store for stateful exponential moving average baselines.
    *   WebSocket engine for broadcasting live snapshots to the frontend.
*   **Frontend (Next.js 15 App Router):**
    *   TypeScript, custom Liquid Glass / Neomorphic UI (no Tailwind, purely CSS variables).
    *   `d3` for canvas-based force-directed topology graphs.
    *   `recharts` for time-series visualization.
    *   `framer-motion` for fluid interface transitions.

## Research Features Extracted

NetMind extracts **18 behavioral features** per device to build a fingerprint profile, including:
1.  **Packet/Byte Rates**: Foundational traffic volume metrics.
2.  **Destination Entropy**: Shannon entropy applied to destination IP diversity to detect scanning or broad communication patterns.
3.  **Burst Detection**: Measures high-frequency packet clustering to detect automated tasks or attacks.
4.  **Silence Gaps**: Identifies periods of inactivity, useful for beaconing detection.
5.  **TCP Flag Anomalies**: Normalizes rare or suspicious flag combinations.
6.  **DNS Query Rate**: Tracks domain lookups to surface potential DNS tunneling.

## Getting Started

### Prerequisites
*   Python 3.10+
*   Node.js 18+
*   **Windows Users**: [Npcap](https://npcap.com/) must be installed in WinPcap API-compatible mode to allow Scapy to capture raw packets.

### Running the Backend
Packet capture requires administrator/root privileges.

```bash
cd backend
pip install -r requirements.txt

# Windows (Run as Administrator)
python main.py

# Linux / macOS
sudo python main.py
```

The backend runs on `http://localhost:8000` and streams WebSocket data at `ws://localhost:8000/ws`.

### Running the Frontend

```bash
cd frontend
npm install
npm run dev
```

Navigate to `http://localhost:3000` to view the live Liquid Glass dashboard.

## Research Context

This repository serves as the practical implementation codebase for research into autonomous network profiling and zero-trust verification models. The dynamic "AI Thought Stream" generates textual insights based strictly on mathematical deviations from device-specific exponential moving average baselines.

---
*Created as part of Project Sovereign & NetMind initiatives.*

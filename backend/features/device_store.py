"""
NetMind — In-memory per-device state store.
Manages packet buffers, feature computation, event generation, and network topology.
Thread-safe with proper locking for concurrent access from capture and API threads.
"""

from __future__ import annotations

import logging
import threading
import time
from collections import deque
from typing import Optional

from features.extractor import extract_features
from features.explainer import compute_contributions, generate_explanation
from features.models import (
    CaptureStats,
    DeviceEvent,
    DeviceFeatures,
    DeviceProfile,
    DeviceStatus,
    NetworkEdge,
    NetworkSnapshot,
    ParsedPacket,
)

logger = logging.getLogger("netmind.store")

# Maximum packets to keep in memory per device (circular buffer)
MAX_PACKETS_PER_DEVICE = 10000
# Feature computation window in seconds
FEATURE_WINDOW = 60.0
# Maximum feature history snapshots to keep (for sparklines)
MAX_FEATURE_HISTORY = 60
# Maximum events to keep in memory
MAX_EVENTS = 200
# Anomaly thresholds (these adapt over time, but start with sensible defaults)
INITIAL_THRESHOLDS = {
    "destination_entropy": 3.5,
    "burst_intensity": 50,
    "unique_destinations": 30,
    "flag_anomaly_score": 0.15,
    "dns_query_rate": 120.0,
}


try:
    from river import anomaly
    from river import preprocessing
except ImportError:  # Phase 1 must still boot without Phase 2 dependencies.
    anomaly = None
    preprocessing = None

class DeviceState:
    """Internal state tracking for a single device."""

    def __init__(self, ip: str):
        self.ip = ip
        self.packets: deque[ParsedPacket] = deque(maxlen=MAX_PACKETS_PER_DEVICE)
        self.first_seen: float = time.time()
        self.last_seen: float = time.time()
        self.total_packets: int = 0
        self.total_bytes: int = 0
        self.hostname: Optional[str] = None
        self.mac: Optional[str] = None

        # Running feature baselines (exponential moving averages)
        self._baseline: dict[str, float] = {}
        self._baseline_count: int = 0
        self._last_feature_total_packets: int = 0
        self._features_updated: bool = False
        self._learning_event_emitted: bool = False

        # Online Machine Learning Model (Phase 2)
        self.ml_enabled = anomaly is not None and preprocessing is not None
        self.scaler = (
            preprocessing.StandardScaler()
            if self.ml_enabled
            else None
        )
        self.anomaly_detector = (
            anomaly.HalfSpaceTrees(
                n_trees=25,
                height=15,
                window_size=250,
                seed=42,
            )
            if self.ml_enabled
            else None
        )
        self.anomaly_score: float = 0.0

        # Feature history for sparklines
        self.feature_history: list[dict] = []

        # Current computed features
        self.current_features: DeviceFeatures = DeviceFeatures()
        self.status: DeviceStatus = DeviceStatus.NORMAL
        self.confidence: float = 0.0

    def add_packet(self, packet: ParsedPacket) -> None:
        """Add a packet to this device's buffer."""
        self.packets.append(packet)
        self.last_seen = packet.timestamp
        self.total_packets += 1
        self.total_bytes += packet.size

        # Try to extract hostname from DNS queries
        if packet.dns_query and not self.hostname:
            pass

    def compute_features(self) -> bool:
        """Compute features from the current packet window when new traffic arrives."""
        now = time.time()
        self._features_updated = False

        if self.total_packets == self._last_feature_total_packets:
            return False

        window_packets = [
            p for p in self.packets
            if now - p.timestamp <= FEATURE_WINDOW
        ]

        if not window_packets:
            return False

        self.current_features = extract_features(
            device_ip=self.ip,
            packets=window_packets,
            window_seconds=FEATURE_WINDOW,
            first_seen=self.first_seen,
            analysis_timestamp=now,
        )

        # Update baseline and ML model
        self._update_baseline(self.current_features)

        # Confidence maps to the number of samples the ML model has processed (maxes out around 250)
        self.confidence = min(100.0, (self._baseline_count / 250.0) * 100.0)

        # Store feature snapshot for history
        snapshot = {
            "t": round(now, 1),
            "packet_rate": self.current_features.packet_rate,
            "byte_rate": self.current_features.byte_rate,
            "destination_entropy": self.current_features.destination_entropy,
            "unique_destinations": self.current_features.unique_destinations,
            "burst_frequency": self.current_features.burst_frequency,
            "avg_packet_size": self.current_features.avg_packet_size,
        }
        self.feature_history.append(snapshot)
        if len(self.feature_history) > MAX_FEATURE_HISTORY:
            self.feature_history = self.feature_history[-MAX_FEATURE_HISTORY:]

        self._last_feature_total_packets = self.total_packets
        self._features_updated = True
        return True

    def _update_baseline(self, features: DeviceFeatures) -> None:
        """Update the running baseline (EMA) and train the online ML model."""
        alpha = 0.1  # Smoothing factor
        self._baseline_count += 1

        feature_dict = features.model_dump()
        
        # 1. Update EMA
        for key, value in feature_dict.items():
            if isinstance(value, (int, float)):
                if key not in self._baseline:
                    self._baseline[key] = float(value)
                else:
                    self._baseline[key] = (
                        alpha * float(value) + (1 - alpha) * self._baseline[key]
                    )

        # 2. Online Machine Learning (River)
        x = {
            k: float(v) 
            for k, v in feature_dict.items() 
            if isinstance(v, (int, float))
        }
        
        if self.ml_enabled and x and self.scaler is not None and self.anomaly_detector is not None:
            try:
                # Scale features
                x_scaled = self.scaler.learn_one(x).transform_one(x)
                
                # Train model
                self.anomaly_detector.learn_one(x_scaled)
                
                # Score current vector
                self.anomaly_score = self.anomaly_detector.score_one(x_scaled)
            except Exception as e:
                logger.error(f"ML update failed for {self.ip}: {e}")

    def check_anomalies(self) -> list[DeviceEvent]:
        """
        Check current features using the River Machine Learning model.
        Generates DeviceEvent objects with human-language explanations (Phase 3).
        """
        events = []
        features = self.current_features
        now = time.time()

        if not self._features_updated:
            return events

        if not self.ml_enabled:
            return events

        # Wait for model to mature (at least 15 feature windows)
        if self._baseline_count < 15:
            return events

        # If the ML model flags an anomaly
        if self.anomaly_score > 0.70:
            severity = "critical" if self.anomaly_score > 0.85 else "warning"

            # Phase 3: Compute feature contributions and generate explanation
            contributions = compute_contributions(features, self._baseline)
            explanation = generate_explanation(
                contributions=contributions,
                device_ip=self.ip,
                anomaly_score=self.anomaly_score,
                baseline_count=self._baseline_count,
            )

            # Determine primary deviating feature for legacy fields
            primary_feature = contributions[0].feature if contributions else "unknown"
            primary_value = contributions[0].current if contributions else 0.0
            primary_baseline = contributions[0].baseline if contributions else 0.0

            events.append(DeviceEvent(
                timestamp=now,
                device_ip=self.ip,
                event_type="anomaly",
                severity=severity,
                title=f"ML Anomaly on .{self.ip.split('.')[-1]} — Score {self.anomaly_score:.2f}",
                description=explanation,
                explanation=explanation,
                feature_contributions=contributions[:5],  # Top 5
                feature_name=primary_feature,
                feature_value=primary_value,
                baseline_value=primary_baseline,
            ))
            self.status = DeviceStatus.ANOMALY

        # If no anomalies, set status back to normal (with hysteresis)
        if not events and self._baseline_count > 25:
            self.status = DeviceStatus.NORMAL

        return events

    def to_profile(self) -> DeviceProfile:
        """Convert internal state to a DeviceProfile for API output."""
        return DeviceProfile(
            ip=self.ip,
            mac=self.mac,
            hostname=self.hostname,
            first_seen=self.first_seen,
            last_seen=self.last_seen,
            total_packets=self.total_packets,
            total_bytes=self.total_bytes,
            features=self.current_features,
            status=self.status,
            confidence=round(self.confidence, 1),
            anomaly_score=round(self.anomaly_score, 3),
            feature_history=self.feature_history[-30:],  # Last 30 snapshots
        )


class DeviceStore:
    """
    Thread-safe in-memory store for all network device state.
    Manages the complete pipeline from packet ingestion to feature computation.
    """

    def __init__(self):
        self._devices: dict[str, DeviceState] = {}
        self._edges: dict[str, NetworkEdge] = {}
        self._events: deque[DeviceEvent] = deque(maxlen=MAX_EVENTS)
        self._lock = threading.Lock()
        self._local_ip: Optional[str] = None
        self._capture_is_running = False
        self._capture_interface = ""

        # Global stats
        self._total_packets = 0
        self._total_bytes = 0
        self._start_time = time.time()

    def set_local_ip(self, ip: str) -> None:
        """Set the local machine's IP for outbound ratio calculations."""
        self._local_ip = ip

    def set_capture_status(self, is_running: bool, interface: Optional[str] = None) -> None:
        """Expose real capture engine state in API snapshots."""
        self._capture_is_running = is_running
        self._capture_interface = interface or ""

    def ingest_packet(self, packet: ParsedPacket) -> None:
        """
        Ingest a parsed packet into the store.
        Updates device state and network edges.
        """
        with self._lock:
            self._total_packets += 1
            self._total_bytes += packet.size

            # Update source device
            src_state = self._get_or_create_device(packet.src_ip)
            src_state.add_packet(packet)

            # Update destination device
            dst_state = self._get_or_create_device(packet.dst_ip)
            dst_state.add_packet(packet)

            # Update network edge
            edge_key = self._edge_key(packet.src_ip, packet.dst_ip)
            if edge_key not in self._edges:
                self._edges[edge_key] = NetworkEdge(
                    source=packet.src_ip,
                    target=packet.dst_ip,
                )
            edge = self._edges[edge_key]
            edge.packet_count += 1
            edge.byte_count += packet.size
            edge.last_seen = packet.timestamp

    def compute_all_features(self) -> list[DeviceEvent]:
        """
        Compute features for all devices and check for anomalies.
        Returns a list of new events.
        """
        new_events = []
        with self._lock:
            for device in self._devices.values():
                # Only compute if device has recent packets
                if time.time() - device.last_seen > FEATURE_WINDOW * 2:
                    continue

                updated = device.compute_features()
                if not updated:
                    continue

                events = device.check_anomalies()
                for event in events:
                    self._events.append(event)
                    new_events.append(event)
                    logger.info(f"Event: [{event.severity}] {event.title}")

            # Generate learning events for new devices
            for device in self._devices.values():
                if device._baseline_count >= 5 and not device._learning_event_emitted:
                    event = DeviceEvent(
                        timestamp=time.time(),
                        device_ip=device.ip,
                        event_type="learning",
                        severity="info",
                        title=f"Baseline established for .{device.ip.split('.')[-1]}",
                        description=(
                            f"Initial behavioral profile created after observing "
                            f"{device.total_packets} packets. "
                            f"Confidence: {device.confidence:.0f}%."
                        ),
                    )
                    device._learning_event_emitted = True
                    self._events.append(event)
                    new_events.append(event)

        return new_events

    def get_snapshot(self) -> NetworkSnapshot:
        """Get the complete network state for WebSocket broadcast."""
        with self._lock:
            now = time.time()

            # Only include devices seen in the last 5 minutes
            active_devices = [
                d.to_profile()
                for d in self._devices.values()
                if now - d.last_seen < 300
            ]

            # Only include edges seen in the last 2 minutes
            active_edges = [
                edge for edge in self._edges.values()
                if now - edge.last_seen < 120
            ]

            # Recent events
            recent_events = list(self._events)[-20:]

            # Capture stats
            uptime = now - self._start_time
            anomaly_count = sum(
                1 for d in active_devices if d.status == DeviceStatus.ANOMALY
            )

            stats = CaptureStats(
                is_running=self._capture_is_running,
                interface=self._capture_interface,
                uptime_seconds=round(uptime, 1),
                total_packets_captured=self._total_packets,
                total_bytes_captured=self._total_bytes,
                packets_per_second=round(
                    self._total_packets / uptime if uptime > 0 else 0, 1
                ),
                active_devices=len(active_devices),
                anomaly_count=anomaly_count,
            )

            return NetworkSnapshot(
                timestamp=now,
                devices=active_devices,
                edges=active_edges,
                events=recent_events,
                capture_stats=stats,
            )

    def get_device(self, ip: str) -> Optional[DeviceProfile]:
        """Get a single device's profile."""
        with self._lock:
            device = self._devices.get(ip)
            if device:
                return device.to_profile()
        return None

    def get_device_timeline(self, ip: str, limit: int = 500) -> list[dict]:
        """Get packet timeline for a device (for charts)."""
        with self._lock:
            device = self._devices.get(ip)
            if not device:
                return []

            packets = list(device.packets)[-limit:]
            timeline = []
            for p in packets:
                is_outbound = p.src_ip == ip
                timeline.append(
                    {
                        "t": p.timestamp,
                        "size": p.size,
                        "dst": p.dst_ip,
                        "peer": p.dst_ip if is_outbound else p.src_ip,
                        "direction": "outbound" if is_outbound else "inbound",
                        "proto": p.protocol.value,
                        "port": p.dst_port if is_outbound else p.src_port,
                    }
                )
            return timeline

    def get_events(self, limit: int = 50) -> list[DeviceEvent]:
        """Get recent events."""
        with self._lock:
            return list(self._events)[-limit:]

    def _get_or_create_device(self, ip: str) -> DeviceState:
        """Get or create a device state entry."""
        if ip not in self._devices:
            self._devices[ip] = DeviceState(ip)
            logger.info(f"New device discovered: {ip}")
        return self._devices[ip]

    @staticmethod
    def _edge_key(src: str, dst: str) -> str:
        """Create a consistent edge key regardless of direction."""
        return f"{min(src, dst)}->{max(src, dst)}"

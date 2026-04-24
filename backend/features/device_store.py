"""
NetMind — In-memory per-device state store.
Manages packet buffers, feature computation, event generation, and network topology.
Thread-safe with proper locking for concurrent access from capture and API threads.
"""

from __future__ import annotations

import logging
import threading
import time
from collections import defaultdict, deque
from typing import Optional

from features.extractor import extract_features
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
            # First DNS query gives us a hint about the device
            pass

    def compute_features(self) -> DeviceFeatures:
        """Compute features from the current packet window."""
        now = time.time()
        # Get packets within the feature window
        window_packets = [
            p for p in self.packets
            if now - p.timestamp <= FEATURE_WINDOW
        ]

        self.current_features = extract_features(
            device_ip=self.ip,
            packets=window_packets,
            window_seconds=FEATURE_WINDOW,
            first_seen=self.first_seen,
        )

        # Update baseline with exponential moving average
        self._update_baseline(self.current_features)

        # Update confidence (grows with more data, max 100)
        data_duration = now - self.first_seen
        # Confidence ramps up over 10 minutes of observation
        self.confidence = min(100.0, (data_duration / 600.0) * 100.0)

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

        return self.current_features

    def _update_baseline(self, features: DeviceFeatures) -> None:
        """Update the running baseline using exponential moving average."""
        alpha = 0.1  # Smoothing factor
        self._baseline_count += 1

        feature_dict = features.model_dump()
        for key, value in feature_dict.items():
            if isinstance(value, (int, float)):
                if key not in self._baseline:
                    self._baseline[key] = float(value)
                else:
                    self._baseline[key] = (
                        alpha * float(value) + (1 - alpha) * self._baseline[key]
                    )

    def check_anomalies(self) -> list[DeviceEvent]:
        """
        Check current features against baselines and thresholds.
        Generates real DeviceEvent objects when anomalies are detected.
        """
        events = []
        features = self.current_features
        now = time.time()

        # Only check after we have some baseline data
        if self._baseline_count < 5:
            return events

        # Check destination entropy
        baseline_entropy = self._baseline.get("destination_entropy", 0)
        if (
            features.destination_entropy > INITIAL_THRESHOLDS["destination_entropy"]
            and baseline_entropy > 0
            and features.destination_entropy > baseline_entropy * 2.5
        ):
            events.append(DeviceEvent(
                timestamp=now,
                device_ip=self.ip,
                event_type="anomaly",
                severity="critical",
                title=f"Unusual destination diversity on .{self.ip.split('.')[-1]}",
                description=(
                    f"Device contacted {features.unique_destinations} unique destinations "
                    f"(baseline: {int(self._baseline.get('unique_destinations', 0))}). "
                    f"Entropy: {features.destination_entropy:.2f} "
                    f"(baseline: {baseline_entropy:.2f})."
                ),
                feature_name="destination_entropy",
                feature_value=features.destination_entropy,
                baseline_value=baseline_entropy,
            ))
            self.status = DeviceStatus.ANOMALY

        # Check burst intensity
        baseline_burst = self._baseline.get("burst_intensity", 0)
        if (
            features.burst_intensity > INITIAL_THRESHOLDS["burst_intensity"]
            and features.burst_intensity > max(baseline_burst * 3, 20)
        ):
            events.append(DeviceEvent(
                timestamp=now,
                device_ip=self.ip,
                event_type="anomaly",
                severity="warning",
                title=f"Burst pattern detected on .{self.ip.split('.')[-1]}",
                description=(
                    f"Detected {features.burst_frequency} bursts with max intensity "
                    f"of {features.burst_intensity} packets in rapid succession "
                    f"(baseline max: {int(baseline_burst)})."
                ),
                feature_name="burst_intensity",
                feature_value=float(features.burst_intensity),
                baseline_value=baseline_burst,
            ))
            if self.status != DeviceStatus.ANOMALY:
                self.status = DeviceStatus.WARNING

        # Check DNS query rate
        baseline_dns = self._baseline.get("dns_query_rate", 0)
        if (
            features.dns_query_rate > INITIAL_THRESHOLDS["dns_query_rate"]
            and features.dns_query_rate > max(baseline_dns * 3, 30)
        ):
            events.append(DeviceEvent(
                timestamp=now,
                device_ip=self.ip,
                event_type="anomaly",
                severity="warning",
                title=f"High DNS activity from .{self.ip.split('.')[-1]}",
                description=(
                    f"DNS query rate: {features.dns_query_rate:.0f}/min "
                    f"(baseline: {baseline_dns:.0f}/min). "
                    f"This may indicate DNS tunneling or rapid domain lookups."
                ),
                feature_name="dns_query_rate",
                feature_value=features.dns_query_rate,
                baseline_value=baseline_dns,
            ))

        # Check TCP flag anomaly
        if features.flag_anomaly_score > INITIAL_THRESHOLDS["flag_anomaly_score"]:
            events.append(DeviceEvent(
                timestamp=now,
                device_ip=self.ip,
                event_type="anomaly",
                severity="warning",
                title=f"Unusual TCP flags from .{self.ip.split('.')[-1]}",
                description=(
                    f"Rare TCP flag combinations detected in "
                    f"{features.flag_anomaly_score * 100:.0f}% of TCP packets. "
                    f"This may indicate port scanning or protocol manipulation."
                ),
                feature_name="flag_anomaly_score",
                feature_value=features.flag_anomaly_score,
                baseline_value=0.0,
            ))

        # If no anomalies, set status back to normal (with hysteresis)
        if not events and self._baseline_count > 10:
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

        # Global stats
        self._total_packets = 0
        self._total_bytes = 0
        self._start_time = time.time()

    def set_local_ip(self, ip: str) -> None:
        """Set the local machine's IP for outbound ratio calculations."""
        self._local_ip = ip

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
            # We add a "received" reference but don't duplicate the packet
            dst_state.last_seen = max(dst_state.last_seen, packet.timestamp)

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

                device.compute_features()
                events = device.check_anomalies()
                for event in events:
                    self._events.append(event)
                    new_events.append(event)
                    logger.info(f"Event: [{event.severity}] {event.title}")

            # Generate learning events for new devices
            for device in self._devices.values():
                if device._baseline_count == 5:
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
                is_running=True,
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
            return [
                {
                    "t": p.timestamp,
                    "size": p.size,
                    "dst": p.dst_ip,
                    "proto": p.protocol.value,
                    "port": p.dst_port,
                }
                for p in packets
            ]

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

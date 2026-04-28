"""
NetMind — Pydantic data models for the entire pipeline.
All data flowing through the system is typed and validated.
"""

from __future__ import annotations

import time
import uuid
from enum import Enum
from typing import Optional

from pydantic import BaseModel, Field


class Protocol(str, Enum):
    TCP = "TCP"
    UDP = "UDP"
    ICMP = "ICMP"
    DNS = "DNS"
    OTHER = "OTHER"


class ParsedPacket(BaseModel):
    """A single parsed network packet."""
    timestamp: float = Field(description="Unix timestamp of capture")
    src_ip: str = Field(description="Source IP address")
    dst_ip: str = Field(description="Destination IP address")
    src_port: Optional[int] = Field(default=None, description="Source port")
    dst_port: Optional[int] = Field(default=None, description="Destination port")
    protocol: Protocol = Field(description="Transport protocol")
    size: int = Field(description="Packet size in bytes")
    flags: Optional[str] = Field(default=None, description="TCP flags if applicable")
    dns_query: Optional[str] = Field(default=None, description="DNS query domain if DNS packet")


class DeviceFeatures(BaseModel):
    """18 behavioral features computed for a single device."""
    packet_rate: float = 0.0
    byte_rate: float = 0.0
    avg_packet_size: float = 0.0
    packet_size_std: float = 0.0
    destination_entropy: float = 0.0
    port_diversity: int = 0
    protocol_distribution: dict[str, float] = Field(default_factory=dict)
    burst_frequency: int = 0
    burst_intensity: int = 0
    avg_inter_arrival: float = 0.0
    inter_arrival_std: float = 0.0
    silence_gap_count: int = 0
    max_silence_duration: float = 0.0
    unique_destinations: int = 0
    dns_query_rate: float = 0.0
    connection_duration: float = 0.0
    outbound_ratio: float = 0.0
    flag_anomaly_score: float = 0.0


class DeviceStatus(str, Enum):
    NORMAL = "normal"
    WARNING = "warning"
    ANOMALY = "anomaly"


class DeviceProfile(BaseModel):
    """Complete profile for a single network device."""
    ip: str
    mac: Optional[str] = None
    hostname: Optional[str] = None
    first_seen: float = Field(default_factory=time.time)
    last_seen: float = Field(default_factory=time.time)
    total_packets: int = 0
    total_bytes: int = 0
    features: DeviceFeatures = Field(default_factory=DeviceFeatures)
    status: DeviceStatus = DeviceStatus.NORMAL
    confidence: float = 0.0  # How confident the model is in this device's baseline (0-100)
    anomaly_score: float = 0.0  # Current ML anomaly score (0-1)
    feature_history: list[dict] = Field(default_factory=list, description="Recent feature snapshots for sparklines")


class FeatureContribution(BaseModel):
    """A single feature's contribution to an anomaly detection."""
    feature: str
    label: str  # Human-readable name
    current: float
    baseline: float
    deviation_pct: float  # How much it deviated from baseline (%)
    unit: str = ""


class DeviceEvent(BaseModel):
    """An insight or anomaly event for the thought stream."""
    id: str = Field(default_factory=lambda: str(uuid.uuid4())[:12])
    timestamp: float = Field(default_factory=time.time)
    device_ip: str
    event_type: str  # "anomaly", "learning", "status", "info"
    severity: str = "info"  # "info", "warning", "critical"
    title: str
    description: str
    explanation: Optional[str] = None  # Phase 3: Human-language explanation
    feature_contributions: list[FeatureContribution] = Field(default_factory=list)
    feature_name: Optional[str] = None
    feature_value: Optional[float] = None
    baseline_value: Optional[float] = None


class NetworkEdge(BaseModel):
    """A connection between two devices."""
    source: str  # IP
    target: str  # IP
    packet_count: int = 0
    byte_count: int = 0
    last_seen: float = Field(default_factory=time.time)


class NetworkSnapshot(BaseModel):
    """Complete network state broadcast via WebSocket."""
    timestamp: float = Field(default_factory=time.time)
    devices: list[DeviceProfile] = Field(default_factory=list)
    edges: list[NetworkEdge] = Field(default_factory=list)
    events: list[DeviceEvent] = Field(default_factory=list)
    capture_stats: CaptureStats = Field(default_factory=lambda: CaptureStats())


class CaptureStats(BaseModel):
    """Overall capture statistics."""
    is_running: bool = False
    interface: str = ""
    uptime_seconds: float = 0.0
    total_packets_captured: int = 0
    total_bytes_captured: int = 0
    packets_per_second: float = 0.0
    active_devices: int = 0
    anomaly_count: int = 0

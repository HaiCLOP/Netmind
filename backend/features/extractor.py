"""
NetMind — Real behavioral feature extractor.
Computes 18 features per device using numpy/scipy on real packet data.
All features are computed from actual captured traffic — no simulation.
"""

from __future__ import annotations
from collections import Counter
from typing import Optional

import numpy as np
from scipy.stats import entropy as scipy_entropy

from features.models import DeviceFeatures, ParsedPacket, Protocol


def shannon_entropy(values: list) -> float:
    """
    Compute Shannon entropy of a discrete distribution.
    Higher entropy = more diverse/unpredictable behavior.
    """
    if not values:
        return 0.0
    counts = Counter(values)
    total = sum(counts.values())
    if total <= 1:
        return 0.0
    probs = np.array([c / total for c in counts.values()])
    return float(scipy_entropy(probs, base=2))


def detect_bursts(
    timestamps: list[float],
    threshold_ms: float = 10.0,
    min_burst_size: int = 3,
) -> tuple[int, int]:
    """
    Detect rapid-fire packet bursts.
    A burst is defined as a sequence of packets with inter-arrival time < threshold_ms.

    Returns:
        (burst_count, max_burst_size)
    """
    if len(timestamps) < min_burst_size:
        return 0, 0

    sorted_ts = sorted(timestamps)
    diffs = np.diff(sorted_ts) * 1000  # Convert to milliseconds

    burst_count = 0
    max_burst_size = 0
    current_burst_size = 1

    for diff in diffs:
        if diff < threshold_ms:
            current_burst_size += 1
        else:
            if current_burst_size >= min_burst_size:
                burst_count += 1
                max_burst_size = max(max_burst_size, current_burst_size)
            current_burst_size = 1

    # Check the last burst
    if current_burst_size >= min_burst_size:
        burst_count += 1
        max_burst_size = max(max_burst_size, current_burst_size)

    return burst_count, max_burst_size


def detect_silence_gaps(
    timestamps: list[float],
    threshold_seconds: float = 5.0,
) -> tuple[int, float]:
    """
    Detect periods of inactivity.

    Returns:
        (gap_count, max_gap_duration_seconds)
    """
    if len(timestamps) < 2:
        return 0, 0.0

    sorted_ts = sorted(timestamps)
    diffs = np.diff(sorted_ts)

    gaps = diffs[diffs > threshold_seconds]
    gap_count = len(gaps)
    max_gap = float(np.max(gaps)) if gap_count > 0 else 0.0

    return gap_count, max_gap


def count_rare_tcp_flags(packets: list[ParsedPacket]) -> float:
    """
    Score the presence of unusual TCP flag combinations.
    Returns a normalized score (0.0 - 1.0).
    """
    RARE_FLAGS = {"RST", "URG", "ECE", "CWR", "0x00", "FIN-PSH-ACK", "SYN-ECE-CWR"}

    tcp_packets = [p for p in packets if p.protocol == Protocol.TCP and p.flags]
    if not tcp_packets:
        return 0.0

    rare_count = sum(
        1 for p in tcp_packets
        if any(rare in p.flags for rare in RARE_FLAGS)
    )

    return rare_count / len(tcp_packets)


def extract_features(
    device_ip: str,
    packets: list[ParsedPacket],
    window_seconds: float = 60.0,
    first_seen: Optional[float] = None,
    analysis_timestamp: Optional[float] = None,
) -> DeviceFeatures:
    """
    Compute all 18 behavioral features for a single device.

    Args:
        device_ip: The IP address of the device being profiled
        packets: List of ParsedPacket objects within the analysis window
        window_seconds: Duration of the analysis window in seconds
        first_seen: Timestamp when the device was first observed

    Returns:
        DeviceFeatures with all 18 features computed from real data
    """
    if not packets:
        return DeviceFeatures()

    # ── Basic packet statistics ─────────────────────────────────
    sizes = np.array([p.size for p in packets])
    timestamps = [p.timestamp for p in packets]
    now = analysis_timestamp if analysis_timestamp is not None else max(timestamps)
    observed_window = max(1.0, min(window_seconds, now - min(timestamps)))

    outbound_packets = [p for p in packets if p.src_ip == device_ip]
    inbound_packets = [p for p in packets if p.dst_ip == device_ip]
    remote_ips = [p.dst_ip for p in outbound_packets] + [p.src_ip for p in inbound_packets]
    remote_ports = [
        p.dst_port for p in outbound_packets if p.dst_port is not None
    ] + [
        p.src_port for p in inbound_packets if p.src_port is not None
    ]

    # 1. Packet rate (packets per second)
    packet_rate = len(packets) / observed_window if observed_window > 0 else 0.0

    # 2. Byte rate (bytes per second)
    total_bytes = int(np.sum(sizes))
    byte_rate = total_bytes / observed_window if observed_window > 0 else 0.0

    # 3. Average packet size
    avg_packet_size = float(np.mean(sizes))

    # 4. Packet size standard deviation
    packet_size_std = float(np.std(sizes)) if len(sizes) > 1 else 0.0

    # ── Destination analysis ────────────────────────────────────
    # 5. Destination entropy (Shannon entropy of destination IPs)
    destination_entropy = shannon_entropy(remote_ips)

    # 6. Port diversity (unique destination ports)
    port_diversity = len(set(remote_ports))

    # ── Protocol distribution ───────────────────────────────────
    # 7. Protocol distribution (ratio per protocol)
    proto_counts = Counter(p.protocol.value for p in packets)
    total_packets = len(packets)
    protocol_distribution = {
        proto: count / total_packets
        for proto, count in proto_counts.items()
    }

    # ── Timing analysis ─────────────────────────────────────────
    sorted_ts = sorted(timestamps)

    # 8 & 9. Burst detection
    burst_frequency, burst_intensity = detect_bursts(sorted_ts)

    # 10. Average inter-arrival time
    if len(sorted_ts) > 1:
        inter_arrivals = np.diff(sorted_ts)
        avg_inter_arrival = float(np.mean(inter_arrivals))
        # 11. Inter-arrival time standard deviation
        inter_arrival_std = float(np.std(inter_arrivals))
    else:
        avg_inter_arrival = 0.0
        inter_arrival_std = 0.0

    # 12 & 13. Silence gap detection
    silence_gap_count, max_silence_duration = detect_silence_gaps(sorted_ts)

    # ── Destination & DNS analysis ──────────────────────────────
    # 14. Unique destinations
    unique_destinations = len(set(remote_ips))

    # 15. DNS query rate (DNS packets per minute)
    dns_packets = [
        p for p in outbound_packets
        if p.protocol == Protocol.DNS and p.dns_query
    ]
    dns_query_rate = (len(dns_packets) / observed_window) * 60 if observed_window > 0 else 0.0

    # ── Connection metadata ─────────────────────────────────────
    # 16. Connection duration (time since first seen)
    if first_seen and now > 0:
        connection_duration = max(0.0, now - first_seen)
    else:
        connection_duration = (max(timestamps) - min(timestamps)) if len(timestamps) > 1 else 0.0

    # 17. Outbound ratio (packets sent vs total)
    outbound_ratio = len(outbound_packets) / total_packets if total_packets > 0 else 0.0

    # 18. TCP flag anomaly score
    flag_anomaly_score = count_rare_tcp_flags(packets)

    return DeviceFeatures(
        packet_rate=round(packet_rate, 2),
        byte_rate=round(byte_rate, 2),
        avg_packet_size=round(avg_packet_size, 1),
        packet_size_std=round(packet_size_std, 1),
        destination_entropy=round(destination_entropy, 3),
        port_diversity=port_diversity,
        protocol_distribution={k: round(v, 3) for k, v in protocol_distribution.items()},
        burst_frequency=burst_frequency,
        burst_intensity=burst_intensity,
        avg_inter_arrival=round(avg_inter_arrival, 4),
        inter_arrival_std=round(inter_arrival_std, 4),
        silence_gap_count=silence_gap_count,
        max_silence_duration=round(max_silence_duration, 2),
        unique_destinations=unique_destinations,
        dns_query_rate=round(dns_query_rate, 2),
        connection_duration=round(connection_duration, 1),
        outbound_ratio=round(outbound_ratio, 3),
        flag_anomaly_score=round(flag_anomaly_score, 3),
    )

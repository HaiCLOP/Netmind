"""
NetMind — Phase 3: Human-Language Anomaly Explainer.

Converts raw ML anomaly detections into plain English explanations.
No jargon, no scores — just facts a non-expert can understand.

Architecture:
  1. Compute per-feature z-scores against running EMA baseline
  2. Rank features by deviation magnitude
  3. Map top deviating features through a natural language template engine
  4. Classify the anomaly type based on feature combination patterns
"""

from __future__ import annotations

import logging
from typing import Optional

from features.models import DeviceFeatures, FeatureContribution

logger = logging.getLogger("netmind.explainer")

# ── Feature metadata for human-readable output ─────────────────────

FEATURE_META: dict[str, dict] = {
    "packet_rate": {
        "label": "Packet Rate",
        "unit": "packets/sec",
        "noun": "packet transmission rate",
        "template": "sending {current:.0f} packets/sec (normally {baseline:.0f})",
    },
    "byte_rate": {
        "label": "Byte Rate",
        "unit": "bytes/sec",
        "noun": "data throughput",
        "template": "transmitting {current_hr} of data per second (normally {baseline_hr})",
    },
    "avg_packet_size": {
        "label": "Average Packet Size",
        "unit": "bytes",
        "noun": "packet size",
        "template": "sending packets averaging {current:.0f} bytes (normally {baseline:.0f} bytes)",
    },
    "destination_entropy": {
        "label": "Destination Entropy",
        "unit": "bits",
        "noun": "destination diversity",
        "template": "contacting an unusually diverse set of destinations (entropy: {current:.2f} vs normal {baseline:.2f})",
    },
    "unique_destinations": {
        "label": "Unique Destinations",
        "unit": "IPs",
        "noun": "unique destination count",
        "template": "contacting {current:.0f} unique destinations (normally {baseline:.0f})",
    },
    "burst_frequency": {
        "label": "Burst Frequency",
        "unit": "bursts",
        "noun": "burst activity",
        "template": "producing {current:.0f} traffic bursts (normally {baseline:.0f})",
    },
    "burst_intensity": {
        "label": "Burst Intensity",
        "unit": "packets",
        "noun": "burst size",
        "template": "firing {current:.0f} packets in rapid bursts (normally {baseline:.0f})",
    },
    "dns_query_rate": {
        "label": "DNS Query Rate",
        "unit": "queries/min",
        "noun": "DNS lookup rate",
        "template": "making {current:.0f} DNS queries per minute (normally {baseline:.0f})",
    },
    "flag_anomaly_score": {
        "label": "TCP Flag Anomaly",
        "unit": "score",
        "noun": "unusual TCP flag combinations",
        "template": "using rare TCP flag combinations in {current_pct:.0f}% of packets",
    },
    "port_diversity": {
        "label": "Port Diversity",
        "unit": "ports",
        "noun": "port usage breadth",
        "template": "using {current:.0f} different ports (normally {baseline:.0f})",
    },
    "avg_inter_arrival": {
        "label": "Inter-Arrival Time",
        "unit": "seconds",
        "noun": "packet timing",
        "template": "sending packets every {current_ms:.1f}ms (normally every {baseline_ms:.1f}ms)",
    },
    "silence_gap_count": {
        "label": "Silence Gaps",
        "unit": "gaps",
        "noun": "communication pauses",
        "template": "showing {current:.0f} silence gaps (normally {baseline:.0f})",
    },
    "outbound_ratio": {
        "label": "Outbound Ratio",
        "unit": "%",
        "noun": "outbound traffic proportion",
        "template": "sending {current_pct:.0f}% outbound traffic (normally {baseline_pct:.0f}%)",
    },
}

# ── Threat pattern classification ──────────────────────────────────

THREAT_PATTERNS: list[dict] = [
    {
        "name": "Network Reconnaissance",
        "indicators": ["unique_destinations", "destination_entropy", "port_diversity"],
        "min_match": 2,
        "description": "This pattern resembles network scanning or reconnaissance activity.",
    },
    {
        "name": "Data Exfiltration",
        "indicators": ["byte_rate", "outbound_ratio", "avg_packet_size"],
        "min_match": 2,
        "description": "This pattern is consistent with bulk data transfer or exfiltration.",
    },
    {
        "name": "C2 Beacon",
        "indicators": ["burst_frequency", "avg_inter_arrival", "silence_gap_count"],
        "min_match": 2,
        "description": "The periodic burst-silence pattern is characteristic of command-and-control beaconing.",
    },
    {
        "name": "DNS Tunneling",
        "indicators": ["dns_query_rate", "unique_destinations"],
        "min_match": 2,
        "description": "Elevated DNS activity may indicate DNS tunneling or domain generation algorithms.",
    },
    {
        "name": "Port Scan",
        "indicators": ["port_diversity", "flag_anomaly_score", "packet_rate"],
        "min_match": 2,
        "description": "High port diversity with unusual TCP flags suggests systematic port scanning.",
    },
    {
        "name": "Traffic Flood",
        "indicators": ["packet_rate", "burst_intensity", "byte_rate"],
        "min_match": 2,
        "description": "The sustained high-volume traffic may indicate a denial-of-service condition.",
    },
]


def _format_bytes(b: float) -> str:
    """Convert bytes to human-readable string."""
    if b < 1024:
        return f"{b:.0f} B"
    elif b < 1024 * 1024:
        return f"{b / 1024:.1f} KB"
    elif b < 1024 * 1024 * 1024:
        return f"{b / (1024 * 1024):.1f} MB"
    return f"{b / (1024 * 1024 * 1024):.1f} GB"


def compute_contributions(
    features: DeviceFeatures,
    baseline: dict[str, float],
    baseline_std: dict[str, float] | None = None,
) -> list[FeatureContribution]:
    """
    Compute per-feature deviation from EMA baseline.
    Returns a ranked list of FeatureContribution objects (highest deviation first).
    """
    contributions: list[FeatureContribution] = []
    feature_dict = features.model_dump()

    for key, current_val in feature_dict.items():
        if not isinstance(current_val, (int, float)):
            continue
        if key not in baseline:
            continue

        baseline_val = baseline[key]
        meta = FEATURE_META.get(key)
        if not meta:
            continue

        # Compute percentage deviation
        if baseline_val > 0.01:
            deviation_pct = ((current_val - baseline_val) / baseline_val) * 100
        elif current_val > 0.01:
            deviation_pct = 100.0  # Went from ~0 to something
        else:
            deviation_pct = 0.0

        # Only include features with meaningful deviation (> 30%)
        if abs(deviation_pct) < 30:
            continue

        contributions.append(FeatureContribution(
            feature=key,
            label=meta["label"],
            current=float(current_val),
            baseline=float(baseline_val),
            deviation_pct=round(deviation_pct, 1),
            unit=meta.get("unit", ""),
        ))

    # Sort by absolute deviation (largest first)
    contributions.sort(key=lambda c: abs(c.deviation_pct), reverse=True)
    return contributions


def _classify_threat(top_features: list[str]) -> Optional[dict]:
    """Classify the anomaly into a threat pattern based on which features deviated."""
    best_match = None
    best_score = 0

    for pattern in THREAT_PATTERNS:
        matches = sum(1 for ind in pattern["indicators"] if ind in top_features)
        if matches >= pattern["min_match"] and matches > best_score:
            best_match = pattern
            best_score = matches

    return best_match


def generate_explanation(
    contributions: list[FeatureContribution],
    device_ip: str,
    anomaly_score: float,
    baseline_count: int,
) -> str:
    """
    Generate a human-language explanation for an anomaly detection.
    
    Output example:
      "Device .104 normally contacts 3 unique destinations. In the last 
       60 seconds it reached 47 — a 1,467% spike. This pattern resembles 
       network reconnaissance."
    """
    if not contributions:
        return f"Device .{device_ip.split('.')[-1]} triggered an anomaly alert (ML score: {anomaly_score:.2f})."

    short_ip = f".{device_ip.split('.')[-1]}"
    parts: list[str] = []

    # Lead with the top contributing feature in natural language
    top = contributions[0]
    meta = FEATURE_META.get(top.feature, {})
    template = meta.get("template", "")

    if template:
        # Build template context
        ctx = {
            "current": top.current,
            "baseline": top.baseline,
            "current_hr": _format_bytes(top.current),
            "baseline_hr": _format_bytes(top.baseline),
            "current_pct": top.current * 100 if top.current <= 1 else top.current,
            "baseline_pct": top.baseline * 100 if top.baseline <= 1 else top.baseline,
            "current_ms": top.current * 1000,
            "baseline_ms": top.baseline * 1000,
        }
        try:
            feature_desc = template.format(**ctx)
        except (KeyError, ValueError):
            feature_desc = f"{top.label} deviated by {abs(top.deviation_pct):.0f}%"

        direction = "spike" if top.deviation_pct > 0 else "drop"
        parts.append(
            f"Device {short_ip} is {feature_desc} — "
            f"a {abs(top.deviation_pct):.0f}% {direction}."
        )
    else:
        parts.append(
            f"Device {short_ip}: {top.label} deviated by {abs(top.deviation_pct):.0f}% from baseline."
        )

    # Add secondary contributor if significant
    if len(contributions) > 1:
        second = contributions[1]
        direction2 = "up" if second.deviation_pct > 0 else "down"
        parts.append(
            f"{second.label} is also {direction2} {abs(second.deviation_pct):.0f}%."
        )

    # Classify the threat pattern
    top_features = [c.feature for c in contributions[:5]]
    threat = _classify_threat(top_features)
    if threat:
        parts.append(threat["description"])

    # Add model maturity context if still young
    if baseline_count < 50:
        parts.append(
            f"Note: behavioral model is still young ({baseline_count} observations). "
            f"Confidence will improve with more traffic."
        )

    return " ".join(parts)

"""
NetMind — Raw packet parser.
Converts Scapy packet objects OR raw bytes into structured ParsedPacket models.
Handles TCP, UDP, ICMP, DNS layers. Ignores non-IP traffic.

Supports two input modes:
  1. Scapy Packet objects (when using AsyncSniffer with Npcap)
  2. Raw bytes (when using native Windows raw socket fallback)
"""

from __future__ import annotations

import struct
import time
from typing import Optional

from features.models import ParsedPacket, Protocol

# Lazy-load Scapy layers (may not be fully available without Npcap)
try:
    from scapy.layers.dns import DNS, DNSQR
    from scapy.layers.inet import IP, TCP, UDP, ICMP
    from scapy.packet import Packet
    _HAS_SCAPY_LAYERS = True
except ImportError:
    _HAS_SCAPY_LAYERS = False
    Packet = object  # type: ignore


# Common TCP flag combinations and their names
TCP_FLAGS_MAP = {
    0x02: "SYN",
    0x12: "SYN-ACK",
    0x10: "ACK",
    0x11: "FIN-ACK",
    0x04: "RST",
    0x14: "RST-ACK",
    0x18: "PSH-ACK",
    0x19: "FIN-PSH-ACK",
    0xC2: "SYN-ECE-CWR",
}

# Rare / suspicious TCP flag combinations
RARE_FLAGS = {0x29, 0xCB, 0x03, 0xC0, 0x40, 0x00}


def parse_tcp_flags(flags_int: int) -> str:
    """Convert TCP flags integer to human-readable string."""
    if flags_int in TCP_FLAGS_MAP:
        return TCP_FLAGS_MAP[flags_int]
    flag_chars = []
    if flags_int & 0x01:
        flag_chars.append("FIN")
    if flags_int & 0x02:
        flag_chars.append("SYN")
    if flags_int & 0x04:
        flag_chars.append("RST")
    if flags_int & 0x08:
        flag_chars.append("PSH")
    if flags_int & 0x10:
        flag_chars.append("ACK")
    if flags_int & 0x20:
        flag_chars.append("URG")
    if flags_int & 0x40:
        flag_chars.append("ECE")
    if flags_int & 0x80:
        flag_chars.append("CWR")
    return "-".join(flag_chars) if flag_chars else f"0x{flags_int:02x}"


def is_rare_flag_combo(flags_int: int) -> bool:
    """Check if TCP flags are a rare/suspicious combination."""
    return flags_int in RARE_FLAGS


def _parse_raw_bytes(data: bytes) -> Optional[ParsedPacket]:
    """
    Parse raw IP packet bytes (no Ethernet header).
    Used when capturing via native Windows raw sockets.
    """
    if len(data) < 20:
        return None

    # IP Header
    version_ihl = data[0]
    version = (version_ihl >> 4) & 0xF
    if version != 4:
        return None  # Only IPv4

    ihl = (version_ihl & 0xF) * 4  # Header length in bytes
    total_length = struct.unpack("!H", data[2:4])[0]
    ip_protocol = data[9]
    src_ip = socket.inet_ntoa(data[12:16])
    dst_ip = socket.inet_ntoa(data[16:20])
    size = min(len(data), total_length)

    src_port: Optional[int] = None
    dst_port: Optional[int] = None
    protocol = Protocol.OTHER
    flags: Optional[str] = None
    dns_query: Optional[str] = None

    transport_data = data[ihl:]

    if ip_protocol == 6 and len(transport_data) >= 14:  # TCP
        src_port = struct.unpack("!H", transport_data[0:2])[0]
        dst_port = struct.unpack("!H", transport_data[2:4])[0]
        flags_int = transport_data[13] & 0xFF
        protocol = Protocol.TCP
        flags = parse_tcp_flags(flags_int)

    elif ip_protocol == 17 and len(transport_data) >= 8:  # UDP
        src_port = struct.unpack("!H", transport_data[0:2])[0]
        dst_port = struct.unpack("!H", transport_data[2:4])[0]
        protocol = Protocol.UDP

        # Check for DNS (port 53)
        if src_port == 53 or dst_port == 53:
            protocol = Protocol.DNS
            dns_data = transport_data[8:]
            if len(dns_data) > 12:
                dns_query = _extract_dns_query(dns_data)

    elif ip_protocol == 1:  # ICMP
        protocol = Protocol.ICMP

    return ParsedPacket(
        timestamp=time.time(),
        src_ip=src_ip,
        dst_ip=dst_ip,
        src_port=src_port,
        dst_port=dst_port,
        protocol=protocol,
        size=size,
        flags=flags,
        dns_query=dns_query,
    )


def _extract_dns_query(dns_data: bytes) -> Optional[str]:
    """Extract domain name from raw DNS query bytes."""
    try:
        # Skip DNS header (12 bytes)
        offset = 12
        labels = []
        while offset < len(dns_data):
            length = dns_data[offset]
            if length == 0:
                break
            offset += 1
            if offset + length > len(dns_data):
                break
            labels.append(dns_data[offset:offset + length].decode("utf-8", errors="ignore"))
            offset += length
        return ".".join(labels) if labels else None
    except Exception:
        return None


import socket


def _parse_scapy_packet(raw_packet) -> Optional[ParsedPacket]:
    """
    Parse a Scapy Packet object into a structured ParsedPacket.
    Used when Npcap is available and AsyncSniffer is the backend.
    """
    if not _HAS_SCAPY_LAYERS:
        return None

    if not raw_packet.haslayer(IP):
        return None

    ip_layer = raw_packet[IP]
    ts = float(raw_packet.time) if hasattr(raw_packet, "time") else time.time()

    src_ip = ip_layer.src
    dst_ip = ip_layer.dst
    size = len(raw_packet)

    src_port: Optional[int] = None
    dst_port: Optional[int] = None
    protocol = Protocol.OTHER
    flags: Optional[str] = None
    dns_query: Optional[str] = None

    if raw_packet.haslayer(TCP):
        tcp = raw_packet[TCP]
        src_port = tcp.sport
        dst_port = tcp.dport
        protocol = Protocol.TCP
        flags_int = int(tcp.flags)
        flags = parse_tcp_flags(flags_int)

    elif raw_packet.haslayer(UDP):
        udp = raw_packet[UDP]
        src_port = udp.sport
        dst_port = udp.dport
        protocol = Protocol.UDP

        if raw_packet.haslayer(DNS):
            protocol = Protocol.DNS
            dns_layer = raw_packet[DNS]
            if dns_layer.haslayer(DNSQR):
                qname = dns_layer[DNSQR].qname
                if isinstance(qname, bytes):
                    qname = qname.decode("utf-8", errors="ignore")
                dns_query = qname.rstrip(".")

    elif raw_packet.haslayer(ICMP):
        protocol = Protocol.ICMP

    return ParsedPacket(
        timestamp=ts,
        src_ip=src_ip,
        dst_ip=dst_ip,
        src_port=src_port,
        dst_port=dst_port,
        protocol=protocol,
        size=size,
        flags=flags,
        dns_query=dns_query,
    )


def parse_packet(raw_packet) -> Optional[ParsedPacket]:
    """
    Universal packet parser.
    Accepts either a Scapy Packet object or raw bytes.
    """
    if isinstance(raw_packet, bytes):
        return _parse_raw_bytes(raw_packet)
    else:
        return _parse_scapy_packet(raw_packet)

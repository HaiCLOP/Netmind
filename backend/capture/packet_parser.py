"""
NetMind — Raw packet parser.
Converts Scapy packet objects into structured ParsedPacket models.
Handles TCP, UDP, ICMP, DNS layers. Ignores non-IP traffic.
"""

from __future__ import annotations

import time
from typing import Optional

from scapy.layers.dns import DNS, DNSQR
from scapy.layers.inet import IP, TCP, UDP, ICMP
from scapy.packet import Packet

from features.models import ParsedPacket, Protocol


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


def parse_packet(raw_packet: Packet) -> Optional[ParsedPacket]:
    """
    Parse a raw Scapy packet into a structured ParsedPacket.
    Returns None for non-IP packets (ARP, etc.).
    """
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

        # Check for DNS inside UDP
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

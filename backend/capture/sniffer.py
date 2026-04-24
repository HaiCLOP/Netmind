"""
NetMind — Scapy AsyncSniffer wrapper.
Captures live packets from the network interface using Scapy's AsyncSniffer.
Auto-detects the active interface. Runs in a background thread.
"""

from __future__ import annotations

import logging
import socket
import time
from typing import Callable, Optional

import psutil
from scapy.all import AsyncSniffer, conf, get_if_list
from scapy.packet import Packet

logger = logging.getLogger("netmind.sniffer")


def get_local_ip() -> str:
    """Get the local machine's primary IP address."""
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:
        return "127.0.0.1"


def detect_active_interface() -> Optional[str]:
    """
    Auto-detect the most appropriate network interface for capture.
    Picks the interface that has the most traffic / is actively connected.
    """
    try:
        # Get network interfaces with addresses
        net_if = psutil.net_if_addrs()
        net_stats = psutil.net_if_stats()
        net_io = psutil.net_io_counters(pernic=True)

        best_iface = None
        best_score = -1

        for iface_name, addrs in net_if.items():
            # Skip loopback
            if "loopback" in iface_name.lower() or "lo" == iface_name.lower():
                continue

            # Check if interface is up
            stats = net_stats.get(iface_name)
            if not stats or not stats.isup:
                continue

            # Check if it has an IPv4 address
            has_ipv4 = any(
                addr.family == socket.AF_INET and addr.address != "127.0.0.1"
                for addr in addrs
            )
            if not has_ipv4:
                continue

            # Score by traffic volume (prefer the busiest interface)
            io = net_io.get(iface_name)
            score = 0
            if io:
                score = io.bytes_sent + io.bytes_recv

            if score > best_score:
                best_score = score
                best_iface = iface_name

        if best_iface:
            logger.info(f"Auto-detected interface: {best_iface}")
            return best_iface

        # Fallback: use Scapy's default
        scapy_ifaces = get_if_list()
        for iface in scapy_ifaces:
            if "loopback" not in iface.lower() and "lo" != iface.lower():
                return iface

    except Exception as e:
        logger.warning(f"Interface detection failed: {e}")

    return None


class PacketSniffer:
    """
    Real-time packet capture engine using Scapy's AsyncSniffer.
    Captures live traffic from the network and dispatches packets
    to a callback function for processing.
    """

    def __init__(
        self,
        callback: Callable[[Packet], None],
        interface: Optional[str] = None,
        bpf_filter: str = "ip",
        store: bool = False,
    ):
        """
        Args:
            callback: Function called for each captured packet
            interface: Network interface name (auto-detected if None)
            bpf_filter: BPF filter string (default: "ip" captures all IP traffic)
            store: Whether to store packets in memory (False for streaming)
        """
        self.callback = callback
        self.interface = interface or detect_active_interface()
        self.bpf_filter = bpf_filter
        self.store = store
        self.local_ip = get_local_ip()

        self._sniffer: Optional[AsyncSniffer] = None
        self._running = False
        self._start_time: Optional[float] = None
        self._packet_count = 0
        self._byte_count = 0

    @property
    def is_running(self) -> bool:
        return self._running

    @property
    def uptime(self) -> float:
        if self._start_time is None:
            return 0.0
        return time.time() - self._start_time

    @property
    def packet_count(self) -> int:
        return self._packet_count

    @property
    def byte_count(self) -> int:
        return self._byte_count

    def _packet_handler(self, packet: Packet) -> None:
        """Internal handler that wraps the user callback with stats tracking."""
        self._packet_count += 1
        self._byte_count += len(packet)
        try:
            self.callback(packet)
        except Exception as e:
            logger.error(f"Packet handler error: {e}")

    def start(self) -> None:
        """Start capturing packets in a background thread."""
        if self._running:
            logger.warning("Sniffer is already running")
            return

        if not self.interface:
            raise RuntimeError(
                "No network interface detected. "
                "Please specify one manually or check your network connection."
            )

        logger.info(
            f"Starting capture on interface '{self.interface}' "
            f"with filter '{self.bpf_filter}'"
        )
        logger.info(f"Local IP: {self.local_ip}")

        self._sniffer = AsyncSniffer(
            iface=self.interface,
            prn=self._packet_handler,
            filter=self.bpf_filter,
            store=self.store,
        )

        self._start_time = time.time()
        self._packet_count = 0
        self._byte_count = 0
        self._running = True

        try:
            self._sniffer.start()
            logger.info("Packet capture started successfully")
        except Exception as e:
            self._running = False
            self._start_time = None
            logger.error(f"Failed to start capture: {e}")
            raise

    def stop(self) -> None:
        """Stop capturing packets."""
        if not self._running or not self._sniffer:
            return

        logger.info("Stopping packet capture...")
        try:
            self._sniffer.stop()
        except Exception as e:
            logger.warning(f"Error stopping sniffer: {e}")

        self._running = False
        logger.info(
            f"Capture stopped. Total packets: {self._packet_count}, "
            f"Total bytes: {self._byte_count}, "
            f"Uptime: {self.uptime:.1f}s"
        )

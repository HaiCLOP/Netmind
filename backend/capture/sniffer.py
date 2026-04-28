"""
NetMind — Packet capture engine.
Captures live packets from the network interface.
Auto-detects the active interface. Runs in a background thread.

Supports two capture backends:
  1. Scapy AsyncSniffer (when Npcap/libpcap is available)
  2. Native Windows raw sockets (fallback — requires Administrator)
"""

from __future__ import annotations

import logging
import socket
import struct
import threading
import time
from typing import Callable, Optional

import psutil
from scapy.packet import Packet

logger = logging.getLogger("netmind.sniffer")

# Check if Npcap/libpcap is available
_HAS_PCAP = False
try:
    from scapy.all import AsyncSniffer, conf, get_if_list
    if "Not" not in str(conf.L2socket):
        _HAS_PCAP = True
        logger.info("Npcap/libpcap detected — using Scapy AsyncSniffer")
    else:
        logger.warning("No Npcap/libpcap — will use native Windows raw socket fallback")
except Exception:
    logger.warning("Scapy pcap layer unavailable — using raw socket fallback")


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
        net_if = psutil.net_if_addrs()
        net_stats = psutil.net_if_stats()
        net_io = psutil.net_io_counters(pernic=True)

        best_iface = None
        best_score = -1

        for iface_name, addrs in net_if.items():
            if "loopback" in iface_name.lower() or "lo" == iface_name.lower():
                continue

            stats = net_stats.get(iface_name)
            if not stats or not stats.isup:
                continue

            has_ipv4 = any(
                addr.family == socket.AF_INET and addr.address != "127.0.0.1"
                for addr in addrs
            )
            if not has_ipv4:
                continue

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

        # Fallback: use Scapy's default if available
        if _HAS_PCAP:
            scapy_ifaces = get_if_list()
            for iface in scapy_ifaces:
                if "loopback" not in iface.lower() and "lo" != iface.lower():
                    return iface

    except Exception as e:
        logger.warning(f"Interface detection failed: {e}")

    return None


class _RawSocketSniffer:
    """
    Fallback packet sniffer using native Windows raw sockets.
    Works without Npcap but requires Administrator privileges.
    Only captures IP-level (Layer 3) traffic.
    """

    def __init__(self, local_ip: str, callback: Callable):
        self.local_ip = local_ip
        self.callback = callback
        self._running = False
        self._thread: Optional[threading.Thread] = None
        self._sock: Optional[socket.socket] = None

    def start(self) -> None:
        """Bind a promiscuous raw socket and start sniffing in a thread."""
        try:
            self._sock = socket.socket(socket.AF_INET, socket.SOCK_RAW, socket.IPPROTO_IP)
            self._sock.bind((self.local_ip, 0))
            # Include IP headers
            self._sock.setsockopt(socket.IPPROTO_IP, socket.IP_HDRINCL, 1)
            # Enable promiscuous mode (receive ALL packets)
            self._sock.ioctl(socket.SIO_RCVALL, socket.RCVALL_ON)
        except OSError as e:
            raise PermissionError(
                f"Raw socket requires Administrator: {e}\n"
                "Please run 'python main.py' as Administrator, "
                "or install Npcap from https://npcap.com/#download"
            ) from e

        self._running = True
        self._thread = threading.Thread(target=self._recv_loop, daemon=True, name="raw-sniffer")
        self._thread.start()
        logger.info("Native raw socket capture started (Administrator mode)")

    def _recv_loop(self) -> None:
        """Receive packets in a loop."""
        while self._running and self._sock:
            try:
                data = self._sock.recv(65535)
                if data:
                    self.callback(data)
            except OSError:
                if self._running:
                    logger.warning("Raw socket recv error")
                break
            except Exception as e:
                if self._running:
                    logger.error(f"Raw socket error: {e}")

    def stop(self) -> None:
        """Stop the raw socket sniffer."""
        self._running = False
        if self._sock:
            try:
                self._sock.ioctl(socket.SIO_RCVALL, socket.RCVALL_OFF)
                self._sock.close()
            except Exception:
                pass
        self._sock = None


class PacketSniffer:
    """
    Real-time packet capture engine.
    Automatically selects the best backend:
      - Scapy AsyncSniffer (when Npcap is available)
      - Native Windows raw sockets (fallback, needs Admin)
    """

    def __init__(
        self,
        callback: Callable[[Packet], None],
        interface: Optional[str] = None,
        bpf_filter: str = "ip",
        store: bool = False,
    ):
        self.callback = callback
        self.interface = interface or detect_active_interface()
        self.bpf_filter = bpf_filter
        self.store = store
        self.local_ip = get_local_ip()
        self._use_raw = not _HAS_PCAP

        self._sniffer = None
        self._raw_sniffer: Optional[_RawSocketSniffer] = None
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

    def _packet_handler(self, packet) -> None:
        """Internal handler that wraps the user callback with stats tracking."""
        self._packet_count += 1
        if isinstance(packet, bytes):
            self._byte_count += len(packet)
        else:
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

        if not self.interface and not self._use_raw:
            raise RuntimeError(
                "No network interface detected. "
                "Please specify one manually or check your network connection."
            )

        logger.info(f"Local IP: {self.local_ip}")

        self._start_time = time.time()
        self._packet_count = 0
        self._byte_count = 0

        if self._use_raw:
            # Fallback: native raw socket
            logger.info("Using native Windows raw socket capture (no Npcap)")
            self._raw_sniffer = _RawSocketSniffer(
                local_ip=self.local_ip,
                callback=self._packet_handler,
            )
            self._raw_sniffer.start()
            self._running = True
        else:
            # Primary: Scapy AsyncSniffer
            logger.info(
                f"Starting Scapy capture on interface '{self.interface}' "
                f"with filter '{self.bpf_filter}'"
            )
            self._sniffer = AsyncSniffer(
                iface=self.interface,
                prn=self._packet_handler,
                filter=self.bpf_filter,
                store=self.store,
            )
            try:
                self._sniffer.start()
                self._running = True
                logger.info("Scapy packet capture started successfully")
            except Exception as e:
                self._start_time = None
                logger.error(f"Failed to start Scapy capture: {e}")
                raise

    def stop(self) -> None:
        """Stop capturing packets."""
        if not self._running:
            return

        logger.info("Stopping packet capture...")

        if self._raw_sniffer:
            self._raw_sniffer.stop()
            self._raw_sniffer = None
        elif self._sniffer:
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

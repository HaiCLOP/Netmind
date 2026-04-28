"""
NetMind — FastAPI application entry point.
Connects the packet capture engine to the feature pipeline and API layer.
Everything is real — no simulation, no placeholders.
"""

from __future__ import annotations

import asyncio
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, WebSocket
from fastapi.middleware.cors import CORSMiddleware

from api.routes import create_routes
from api.websocket import websocket_endpoint
from capture.packet_parser import parse_packet
from capture.sniffer import PacketSniffer, get_local_ip
from features.device_store import DeviceStore

# ── Logging ─────────────────────────────────────────────────────
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s │ %(name)-20s │ %(levelname)-7s │ %(message)s",
    datefmt="%H:%M:%S",
)
logger = logging.getLogger("netmind")

# ── Global state ────────────────────────────────────────────────
store = DeviceStore()
sniffer: PacketSniffer | None = None


def on_packet(raw_packet) -> None:
    """Callback invoked for each captured packet. Parses and ingests."""
    parsed = parse_packet(raw_packet)
    if parsed:
        store.ingest_packet(parsed)


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Manage application lifecycle — start capture on boot, stop on shutdown."""
    global sniffer

    local_ip = get_local_ip()
    store.set_local_ip(local_ip)
    store.set_capture_status(False)
    logger.info(f"Local IP detected: {local_ip}")

    # Start packet capture
    sniffer = PacketSniffer(
        callback=on_packet,
        bpf_filter="ip",  # Capture all IP traffic
    )

    try:
        sniffer.start()
        store.set_capture_status(True, sniffer.interface)
        logger.info("=" * 60)
        logger.info("  NetMind — Live Network Intelligence")
        logger.info(f"  Capturing on: {sniffer.interface}")
        logger.info(f"  API: http://localhost:8000")
        logger.info(f"  WebSocket: ws://localhost:8000/ws")
        logger.info("=" * 60)
    except PermissionError:
        store.set_capture_status(False)
        logger.error(
            "Permission denied! Packet capture requires admin privileges.\n"
            "Run with: python -m uvicorn main:app --host 0.0.0.0 --port 8000\n"
            "as Administrator (Windows) or with sudo (Linux/Mac)"
        )
        logger.info("Starting in API-only mode (capture unavailable without admin privileges)")
    except Exception as e:
        store.set_capture_status(False)
        logger.error(f"Failed to start capture: {e}")
        logger.info("Starting in API-only mode (no live capture)")

    # Background task: compute features periodically
    async def feature_loop():
        while True:
            try:
                store.compute_all_features()
            except Exception as e:
                logger.error(f"Feature computation error: {e}")
            await asyncio.sleep(3)

    task = asyncio.create_task(feature_loop())

    yield

    # Shutdown
    task.cancel()
    if sniffer and sniffer.is_running:
        sniffer.stop()
    store.set_capture_status(False)
    logger.info("NetMind shutdown complete")


# ── FastAPI app ─────────────────────────────────────────────────
app = FastAPI(
    title="NetMind",
    description="Real-time network behavioral intelligence",
    version="0.1.0",
    lifespan=lifespan,
)

# CORS for Next.js dev server
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://127.0.0.1:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Mount REST routes
routes = create_routes(store)
app.include_router(routes)


# WebSocket endpoint
@app.websocket("/ws")
async def ws_endpoint(websocket: WebSocket):
    await websocket_endpoint(websocket, store)


@app.get("/")
async def root():
    return {
        "name": "NetMind",
        "version": "0.1.0",
        "status": "running" if (sniffer and sniffer.is_running) else "idle",
        "docs": "/docs",
    }


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(
        "main:app",
        host="0.0.0.0",
        port=8000,
        reload=False,
        log_level="info",
    )

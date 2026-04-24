"""
NetMind — WebSocket endpoint for live streaming.
Broadcasts NetworkSnapshot to all connected clients every 2 seconds.
"""

from __future__ import annotations

import asyncio
import json
import logging
from typing import Optional

from fastapi import WebSocket, WebSocketDisconnect

from features.device_store import DeviceStore

logger = logging.getLogger("netmind.ws")


class ConnectionManager:
    """Manages WebSocket connections and broadcasts."""

    def __init__(self):
        self.active_connections: list[WebSocket] = []

    async def connect(self, websocket: WebSocket) -> None:
        await websocket.accept()
        self.active_connections.append(websocket)
        logger.info(
            f"WebSocket client connected. "
            f"Total clients: {len(self.active_connections)}"
        )

    def disconnect(self, websocket: WebSocket) -> None:
        if websocket in self.active_connections:
            self.active_connections.remove(websocket)
        logger.info(
            f"WebSocket client disconnected. "
            f"Total clients: {len(self.active_connections)}"
        )

    async def broadcast(self, data: str) -> None:
        """Send data to all connected clients."""
        disconnected = []
        for connection in self.active_connections:
            try:
                await connection.send_text(data)
            except Exception:
                disconnected.append(connection)

        for conn in disconnected:
            self.disconnect(conn)


manager = ConnectionManager()


async def websocket_endpoint(websocket: WebSocket, store: DeviceStore) -> None:
    """
    WebSocket endpoint that streams live network data.
    Sends a NetworkSnapshot every 2 seconds.
    """
    await manager.connect(websocket)

    try:
        while True:
            # Compute features for all devices
            store.compute_all_features()

            # Get the current network snapshot
            snapshot = store.get_snapshot()

            # Serialize and broadcast
            data = snapshot.model_dump_json()
            await websocket.send_text(data)

            # Wait before next update
            await asyncio.sleep(2)

    except WebSocketDisconnect:
        manager.disconnect(websocket)
    except Exception as e:
        logger.error(f"WebSocket error: {e}")
        manager.disconnect(websocket)

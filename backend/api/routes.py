"""
NetMind — REST API routes.
Provides endpoints for device listing, detail, timeline, and events.
"""

from __future__ import annotations

from fastapi import APIRouter, HTTPException

from features.device_store import DeviceStore

router = APIRouter(prefix="/api")


def create_routes(store: DeviceStore) -> APIRouter:
    """Create API routes with the shared device store."""

    @router.get("/devices")
    async def list_devices():
        """List all discovered devices with latest features."""
        snapshot = store.get_snapshot()
        return {
            "devices": [d.model_dump() for d in snapshot.devices],
            "total": len(snapshot.devices),
        }

    @router.get("/devices/{ip}")
    async def get_device(ip: str):
        """Get a single device's full profile."""
        profile = store.get_device(ip)
        if not profile:
            raise HTTPException(status_code=404, detail=f"Device {ip} not found")
        return profile.model_dump()

    @router.get("/devices/{ip}/timeline")
    async def get_device_timeline(ip: str, limit: int = 500):
        """Get packet timeline for a device (for charts)."""
        timeline = store.get_device_timeline(ip, limit=limit)
        if not timeline:
            raise HTTPException(status_code=404, detail=f"No data for device {ip}")
        return {"ip": ip, "packets": timeline, "count": len(timeline)}

    @router.get("/events")
    async def list_events(limit: int = 50):
        """Get recent events/insights."""
        events = store.get_events(limit=limit)
        return {
            "events": [e.model_dump() for e in events],
            "total": len(events),
        }

    @router.get("/status")
    async def get_status():
        """Get capture status and stats."""
        snapshot = store.get_snapshot()
        return snapshot.capture_stats.model_dump()

    return router

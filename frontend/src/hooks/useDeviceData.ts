"use client";

import { useCallback, useState } from "react";
import type {
  DeviceProfile,
  DeviceListResponse,
  DeviceTimelineResponse,
  EventListResponse,
} from "@/lib/types";
import { apiFetch } from "@/lib/utils";

/**
 * Hook for AJAX-based device data fetching with loading/error states.
 * Used on the device detail page and for initial data loads.
 */
export function useDeviceData() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchDevices = useCallback(async (): Promise<DeviceProfile[]> => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<DeviceListResponse>("/api/devices");
      return res.devices;
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Failed to fetch devices";
      setError(msg);
      return [];
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchDevice = useCallback(async (ip: string): Promise<DeviceProfile | null> => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<DeviceProfile>(`/api/devices/${ip}`);
      return res;
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Failed to fetch device";
      setError(msg);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchTimeline = useCallback(
    async (ip: string, limit = 500): Promise<DeviceTimelineResponse | null> => {
      setLoading(true);
      setError(null);
      try {
        const res = await apiFetch<DeviceTimelineResponse>(
          `/api/devices/${ip}/timeline?limit=${limit}`
        );
        return res;
      } catch (e) {
        const msg = e instanceof Error ? e.message : "Failed to fetch timeline";
        setError(msg);
        return null;
      } finally {
        setLoading(false);
      }
    },
    []
  );

  const fetchEvents = useCallback(async (limit = 50): Promise<EventListResponse | null> => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<EventListResponse>(`/api/events?limit=${limit}`);
      return res;
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Failed to fetch events";
      setError(msg);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  return {
    loading,
    error,
    fetchDevices,
    fetchDevice,
    fetchTimeline,
    fetchEvents,
  };
}

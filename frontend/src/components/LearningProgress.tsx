"use client";

import type { DeviceProfile } from "@/lib/types";
import { Skeleton } from "./GlassCard";

interface LearningProgressProps {
  devices: DeviceProfile[];
  loading?: boolean;
}

export default function LearningProgress({
  devices,
  loading = false,
}: LearningProgressProps) {
  if (loading) {
    return (
      <div style={styles.container}>
        <div style={styles.header}>
          <h3 className="title">Learning Progress</h3>
        </div>
        <div style={styles.list}>
          {[...Array(4)].map((_, i) => (
            <div key={i} style={styles.row}>
              <Skeleton width="90px" height="13px" borderRadius="3px" />
              <div style={{ flex: 1 }}>
                <Skeleton width="100%" height="6px" borderRadius="3px" />
              </div>
              <Skeleton width="35px" height="13px" borderRadius="3px" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  // Show top devices sorted by most packets
  const topDevices = [...devices]
    .sort((a, b) => b.total_packets - a.total_packets)
    .slice(0, 6);

  return (
    <div style={styles.container}>
      <div style={styles.header}>
        <h3 className="title">Learning Progress</h3>
        <span className="caption">{devices.length} devices</span>
      </div>

      <div style={styles.list}>
        {topDevices.map((device) => {
          const confidence = device.confidence;
          const barColor =
            device.status === "anomaly"
              ? "var(--coral)"
              : device.status === "warning"
              ? "var(--amber)"
              : "var(--cyan)";

          return (
            <div key={device.ip} style={styles.row}>
              <span className="mono" style={styles.ip}>
                .{device.ip.split(".").pop()}
              </span>

              <div style={styles.barContainer}>
                <div style={styles.barBg}>
                  <div
                    style={{
                      ...styles.barFill,
                      width: `${Math.min(confidence, 100)}%`,
                      background: `linear-gradient(90deg, transparent 0%, ${barColor} 100%)`,
                    }}
                  />
                </div>
              </div>

              <span
                className="mono-sm"
                style={{ color: "var(--text-tertiary)", width: "40px", textAlign: "right" }}
              >
                {confidence.toFixed(0)}%
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  container: {},
  header: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: "16px",
  },
  list: {
    display: "flex",
    flexDirection: "column",
    gap: "10px",
  },
  row: {
    display: "flex",
    alignItems: "center",
    gap: "12px",
  },
  ip: {
    width: "36px",
    flexShrink: 0,
    color: "var(--text-secondary)",
    fontSize: "12px",
  },
  barContainer: {
    flex: 1,
  },
  barBg: {
    height: "4px",
    borderRadius: "2px",
    background: "rgba(255, 255, 255, 0.04)",
    overflow: "hidden",
  },
  barFill: {
    height: "100%",
    borderRadius: "2px",
    transition: "width 0.6s cubic-bezier(0.4, 0, 0.2, 1)",
  },
};

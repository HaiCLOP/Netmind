"use client";

import { motion } from "framer-motion";
import type { DeviceProfile } from "@/lib/types";

interface LearningProgressProps {
  devices: DeviceProfile[];
  loading?: boolean;
}

export default function LearningProgress({ devices, loading }: LearningProgressProps) {
  if (loading) {
    return (
      <div style={styles.grid}>
        {[...Array(3)].map((_, i) => (
          <div key={i} style={styles.card}>
            <div style={{ width: "60%", height: "16px", background: "#333", marginBottom: "8px", borderRadius: "2px" }} />
            <div style={{ width: "40%", height: "12px", background: "#333", marginBottom: "12px", borderRadius: "2px" }} />
            <div style={{ width: "100%", height: "4px", background: "#333", borderRadius: "2px" }} />
          </div>
        ))}
      </div>
    );
  }

  // Sort by lowest confidence first to show learning devices
  const sorted = [...devices].sort((a, b) => a.confidence - b.confidence).slice(0, 4);

  return (
    <div style={styles.grid}>
      {sorted.map((device) => {
        const conf = Math.floor(device.confidence);
        const isAnomaly = device.status === "anomaly";
        const color = isAnomaly ? "var(--coral)" : "var(--cyan)";
        const mlScore = device.anomaly_score ?? 0;

        const statusLabel = isAnomaly
          ? "Analyzing Threat"
          : conf < 30
          ? "Bootstrapping"
          : conf < 80
          ? "Learning"
          : "Operational";

        return (
          <div key={device.ip} style={{
            ...styles.card,
            borderColor: isAnomaly ? "rgba(248,113,113,0.3)" : "#2A2A2A",
          }}>
            <div style={styles.header}>
              <span style={styles.deviceName}>{device.ip}</span>
              <span style={{ fontSize: "10px", color, fontWeight: 600 }}>{conf}%</span>
            </div>

            <div style={styles.statusRow}>
              <span style={styles.statusText}>{statusLabel}</span>
              {mlScore > 0.01 && (
                <span style={{
                  ...styles.mlBadge,
                  background: mlScore > 0.7 ? "rgba(248,113,113,0.15)" : "rgba(0,229,255,0.1)",
                  color: mlScore > 0.7 ? "#F87171" : "#00E5FF",
                }}>
                  ML: {(mlScore * 100).toFixed(0)}%
                </span>
              )}
            </div>

            <div style={styles.barBg}>
              <motion.div
                initial={{ width: 0 }}
                animate={{ width: `${conf}%` }}
                transition={{ duration: 1, ease: "easeOut" }}
                style={{ ...styles.barFill, background: color }}
              />
            </div>
          </div>
        );
      })}

      {devices.length === 0 && (
        <p style={{ fontSize: "12px", color: "#555" }}>No active intelligence streams.</p>
      )}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  grid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
    gap: "12px",
    width: "100%",
  },
  card: {
    background: "#1A1A1A",
    borderRadius: "8px",
    padding: "14px 16px",
    border: "1px solid #2A2A2A",
    display: "flex",
    flexDirection: "column",
    transition: "border-color 0.3s ease",
  },
  header: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: "4px",
  },
  deviceName: {
    fontSize: "12px",
    fontWeight: 600,
    color: "#D4D4D4",
    fontFamily: "var(--font-mono)",
  },
  statusRow: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: "10px",
  },
  statusText: {
    fontSize: "10px",
    color: "#666",
    textTransform: "uppercase" as const,
    letterSpacing: "0.04em",
  },
  mlBadge: {
    fontSize: "9px",
    fontFamily: "var(--font-mono)",
    fontWeight: 600,
    padding: "2px 6px",
    borderRadius: "3px",
  },
  barBg: {
    width: "100%",
    height: "3px",
    background: "#2A2A2A",
    borderRadius: "2px",
    overflow: "hidden",
  },
  barFill: {
    height: "100%",
    borderRadius: "2px",
  },
};

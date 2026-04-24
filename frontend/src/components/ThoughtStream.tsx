"use client";

import { motion, AnimatePresence } from "framer-motion";
import type { DeviceEvent } from "@/lib/types";
import { formatTimestamp, severityToColor, colorToCSSVar } from "@/lib/utils";
import { ThoughtStreamSkeleton } from "./GlassCard";

interface ThoughtStreamProps {
  events: DeviceEvent[];
  loading?: boolean;
}

export default function ThoughtStream({ events, loading = false }: ThoughtStreamProps) {
  if (loading) {
    return (
      <div style={styles.container}>
        <div style={styles.header}>
          <h3 className="title">AI Insights</h3>
          <div className="status-dot" style={{ background: "var(--text-ghost)" }} />
        </div>
        <ThoughtStreamSkeleton />
      </div>
    );
  }

  const sortedEvents = [...events].sort((a, b) => b.timestamp - a.timestamp);

  return (
    <div style={styles.container}>
      {/* Header */}
      <div style={styles.header}>
        <h3 className="title">AI Insights</h3>
        <div style={styles.liveIndicator}>
          <div
            className="status-dot"
            style={{
              background: "var(--cyan)",
              animation: "pulse-cyan 2s ease-in-out infinite",
            }}
          />
          <span className="mono-sm">LIVE</span>
        </div>
      </div>

      {/* Timeline */}
      <div style={styles.timeline}>
        {/* Vertical line */}
        <div style={styles.timelineLine} />

        <AnimatePresence mode="popLayout">
          {sortedEvents.length === 0 ? (
            <div style={styles.emptyState}>
              <span className="body-sm" style={{ color: "var(--text-ghost)" }}>
                Observing network patterns...
              </span>
            </div>
          ) : (
            sortedEvents.map((event, i) => {
              const color = severityToColor(event.severity);
              return (
                <motion.div
                  key={`${event.timestamp}-${event.device_ip}-${i}`}
                  initial={{ opacity: 0, y: -8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.3, delay: i * 0.05 }}
                  style={styles.eventRow}
                >
                  {/* Dot */}
                  <div style={{ paddingTop: "4px", flexShrink: 0 }}>
                    <div
                      style={{
                        width: 8,
                        height: 8,
                        borderRadius: "50%",
                        background: colorToCSSVar(color),
                        boxShadow: event.severity !== "info"
                          ? `0 0 8px ${colorToCSSVar(color)}`
                          : "none",
                      }}
                    />
                  </div>

                  {/* Content */}
                  <div style={styles.eventContent}>
                    {/* Left accent bar for anomalies */}
                    {event.severity !== "info" && (
                      <div
                        style={{
                          position: "absolute",
                          left: 0,
                          top: 0,
                          bottom: 0,
                          width: "2px",
                          borderRadius: "1px",
                          background: colorToCSSVar(color),
                          opacity: 0.4,
                        }}
                      />
                    )}

                    <span className="mono-sm" style={{ color: "var(--text-ghost)" }}>
                      {formatTimestamp(event.timestamp)}
                      {" // "}
                      {event.event_type.toUpperCase()}
                    </span>

                    <p
                      className="body-sm"
                      style={{
                        marginTop: "4px",
                        color: event.severity === "critical"
                          ? "var(--text-primary)"
                          : "var(--text-secondary)",
                      }}
                    >
                      {event.description}
                    </p>
                  </div>
                </motion.div>
              );
            })
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    height: "100%",
    display: "flex",
    flexDirection: "column",
    overflow: "hidden",
  },
  header: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: "20px",
    flexShrink: 0,
  },
  liveIndicator: {
    display: "flex",
    alignItems: "center",
    gap: "6px",
  },
  timeline: {
    position: "relative",
    flex: 1,
    overflowY: "auto",
    paddingRight: "4px",
  },
  timelineLine: {
    position: "absolute",
    left: "3.5px",
    top: 0,
    bottom: 0,
    width: "1px",
    background: "rgba(255, 255, 255, 0.06)",
  },
  eventRow: {
    display: "flex",
    gap: "12px",
    marginBottom: "16px",
    position: "relative",
  },
  eventContent: {
    position: "relative",
    paddingLeft: "8px",
    flex: 1,
  },
  emptyState: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    padding: "40px 0",
  },
};

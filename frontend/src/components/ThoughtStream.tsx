"use client";

import { motion, AnimatePresence } from "framer-motion";
import type { DeviceEvent } from "@/lib/types";

interface ThoughtStreamProps {
  events: DeviceEvent[];
  loading?: boolean;
}

const SEVERITY_ICONS: Record<string, string> = {
  critical: "🔴",
  warning: "🟡",
  info: "🟢",
};

const SEVERITY_LABELS: Record<string, string> = {
  critical: "THREAT_ENGINE",
  warning: "SECURITY_OPS",
  info: "NEURAL_NET",
};

export default function ThoughtStream({ events, loading }: ThoughtStreamProps) {
  if (loading) {
    return (
      <div style={styles.container}>
        {[...Array(4)].map((_, i) => (
          <div key={i} style={{ ...styles.eventCard, opacity: 0.5 }}>
            <div style={{ width: "16px", height: "16px", background: "#333", borderRadius: "50%" }} />
            <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: "8px" }}>
              <div style={{ width: "100%", height: "14px", background: "#333", borderRadius: "4px" }} />
              <div style={{ width: "60%", height: "14px", background: "#333", borderRadius: "4px" }} />
            </div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div style={styles.container}>
      <AnimatePresence>
        {events.map((event) => (
          <motion.div
            key={event.id}
            initial={{ opacity: 0, x: 20, scale: 0.95 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, scale: 0.9 }}
            transition={{ type: "spring", stiffness: 400, damping: 30 }}
            style={{
              ...styles.eventCard,
              borderLeft: event.severity === "critical"
                ? "3px solid var(--coral)"
                : event.severity === "warning"
                ? "3px solid #FBBF24"
                : "3px solid var(--mint)",
            }}
          >
            <div style={styles.iconWrapper}>
              <span style={{ fontSize: "12px" }}>{SEVERITY_ICONS[event.severity] ?? "🟢"}</span>
            </div>

            <div style={styles.content}>
              {/* Human-language explanation (Phase 3) — primary display */}
              <p style={styles.explanation}>
                {event.explanation || event.description}
              </p>

              {/* Feature contribution chips */}
              {event.feature_contributions && event.feature_contributions.length > 0 && (
                <div style={styles.chipRow}>
                  {event.feature_contributions.slice(0, 3).map((c) => (
                    <span
                      key={c.feature}
                      style={{
                        ...styles.chip,
                        background: c.deviation_pct > 0
                          ? "rgba(248,113,113,0.12)"
                          : "rgba(52,211,153,0.12)",
                        color: c.deviation_pct > 0 ? "#F87171" : "#34D399",
                      }}
                    >
                      {c.label} {c.deviation_pct > 0 ? "↑" : "↓"}{Math.abs(c.deviation_pct).toFixed(0)}%
                    </span>
                  ))}
                </div>
              )}

              {/* Timestamp + source label */}
              <div style={styles.metaRow}>
                <span className="mono-sm" style={{ color: "#555" }}>
                  {new Date(event.timestamp * 1000).toLocaleTimeString([], {
                    hour12: false,
                    hour: "2-digit",
                    minute: "2-digit",
                    second: "2-digit",
                  })}
                </span>
                <span style={{ color: "#333" }}>//</span>
                <span className="mono-sm" style={{ color: "#555", textTransform: "uppercase" }}>
                  {SEVERITY_LABELS[event.severity] ?? "NEURAL_NET"}
                </span>
              </div>
            </div>
          </motion.div>
        ))}
      </AnimatePresence>

      {events.length === 0 && (
        <div style={{ padding: "32px", textAlign: "center" }}>
          <p style={{ fontSize: "12px", color: "#555" }}>Awaiting neural patterns...</p>
          <div style={styles.pulseRing} />
        </div>
      )}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    display: "flex",
    flexDirection: "column",
    gap: "10px",
  },
  eventCard: {
    background: "#1E1E1E",
    borderRadius: "8px",
    padding: "14px 16px",
    display: "flex",
    alignItems: "flex-start",
    gap: "12px",
    transition: "background 0.2s ease",
  },
  iconWrapper: {
    marginTop: "2px",
    flexShrink: 0,
  },
  content: {
    flex: 1,
    minWidth: 0,
  },
  explanation: {
    fontSize: "12.5px",
    color: "#D4D4D4",
    lineHeight: 1.6,
    marginBottom: "8px",
    letterSpacing: "0.01em",
  },
  chipRow: {
    display: "flex",
    gap: "6px",
    flexWrap: "wrap" as const,
    marginBottom: "8px",
  },
  chip: {
    fontSize: "10px",
    fontFamily: "var(--font-mono)",
    fontWeight: 500,
    padding: "2px 8px",
    borderRadius: "4px",
    whiteSpace: "nowrap" as const,
  },
  metaRow: {
    display: "flex",
    gap: "6px",
    alignItems: "center",
  },
  pulseRing: {
    width: "8px",
    height: "8px",
    borderRadius: "50%",
    background: "var(--cyan)",
    margin: "16px auto 0",
    animation: "pulse-glow 2s ease-in-out infinite",
  },
};

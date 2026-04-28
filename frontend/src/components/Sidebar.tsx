"use client";

import type { CaptureStats } from "@/lib/types";

const SIDEBAR_ITEMS = [
  { icon: "⊞", label: "Overview", id: "overview" },
  { icon: "✇", label: "Threat Map", id: "threats" },
  { icon: "✉", label: "Neural Logs", id: "logs" },
  { icon: "⚙", label: "Device Hub", id: "devices" },
  { icon: "⍟", label: "AI Config", id: "config" },
];

interface SidebarProps {
  activeItem?: string;
  onItemClick?: (id: string) => void;
  captureStats?: CaptureStats | null;
}

function formatUptime(seconds: number): string {
  if (seconds < 60) return `${Math.round(seconds)}s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`;
  return `${Math.floor(seconds / 3600)}h ${Math.floor((seconds % 3600) / 60)}m`;
}

function formatPps(pps: number): string {
  if (pps >= 1000) return `${(pps / 1000).toFixed(1)}K/s`;
  return `${pps.toFixed(1)}/s`;
}

export default function Sidebar({ activeItem = "overview", onItemClick, captureStats }: SidebarProps) {
  // Calculate real system load from capture stats
  const isRunning = captureStats?.is_running ?? false;
  const pps = captureStats?.packets_per_second ?? 0;
  const totalPackets = captureStats?.total_packets_captured ?? 0;
  const activeDevices = captureStats?.active_devices ?? 0;
  const uptime = captureStats?.uptime_seconds ?? 0;

  // Derive "load" from packets per second (relative to a ~1000 pps capacity)
  const loadPercent = Math.min(100, Math.round((pps / 1000) * 100));

  return (
    <nav style={styles.sidebar}>
      <div style={styles.logoArea} />

      {/* Nav items */}
      <div style={styles.navList}>
        {SIDEBAR_ITEMS.map((item) => {
          const isActive = activeItem === item.id;
          return (
            <button
              key={item.id}
              onClick={() => onItemClick?.(item.id)}
              style={{
                ...styles.navItem,
                background: isActive ? "#2A2A2A" : "transparent",
                color: isActive ? "var(--cyan)" : "var(--text-muted)",
                borderLeft: isActive ? "3px solid var(--cyan)" : "3px solid transparent",
              }}
            >
              <span style={{ fontSize: "16px", width: "24px", display: "inline-block", textAlign: "center" }}>
                {item.icon}
              </span>
              <span style={{ fontSize: "14px", fontWeight: isActive ? 600 : 400 }}>
                {item.label}
              </span>
            </button>
          );
        })}
      </div>

      {/* Bottom - Live Stats */}
      <div style={styles.bottomSection}>
        {/* Capture Status */}
        <div style={styles.statusIndicator}>
          <div style={{
            ...styles.statusDot,
            background: isRunning ? "var(--mint)" : "#555",
            boxShadow: isRunning ? "0 0 8px var(--mint)" : "none",
          }} />
          <span style={{ fontSize: "10px", color: isRunning ? "var(--mint)" : "#555", fontWeight: 600 }}>
            {isRunning ? "CAPTURING" : "OFFLINE"}
          </span>
        </div>

        {/* Mini stats */}
        {isRunning && (
          <div style={styles.miniStats}>
            <div style={styles.miniStat}>
              <span style={styles.miniLabel}>UPTIME</span>
              <span style={styles.miniValue}>{formatUptime(uptime)}</span>
            </div>
            <div style={styles.miniStat}>
              <span style={styles.miniLabel}>RATE</span>
              <span style={styles.miniValue}>{formatPps(pps)}</span>
            </div>
            <div style={styles.miniStat}>
              <span style={styles.miniLabel}>NODES</span>
              <span style={styles.miniValue}>{activeDevices}</span>
            </div>
          </div>
        )}

        {/* System Load */}
        <div style={styles.systemLoadCard}>
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "6px" }}>
            <span style={{ fontSize: "9px", color: "#888", fontWeight: 600, letterSpacing: "0.05em" }}>SYSTEM LOAD</span>
            <span style={{ fontSize: "9px", color: loadPercent > 80 ? "var(--coral)" : "var(--text-ghost)", fontFamily: "var(--font-mono)" }}>
              {loadPercent}%
            </span>
          </div>
          <div style={styles.loadBarBg}>
            <div style={{
              ...styles.loadBarFill,
              width: `${loadPercent}%`,
              background: loadPercent > 80 ? "var(--coral)" : loadPercent > 50 ? "#FBBF24" : "var(--mint)",
              transition: "width 1s ease, background 0.5s ease",
            }} />
          </div>
        </div>
      </div>
    </nav>
  );
}

const styles: Record<string, React.CSSProperties> = {
  sidebar: {
    width: "240px",
    height: "100vh",
    position: "sticky",
    top: 0,
    display: "flex",
    flexDirection: "column",
    background: "var(--bg-panel)",
    borderRight: "1px solid var(--border-dim)",
    zIndex: 50,
  },
  logoArea: {
    height: "64px",
    display: "flex",
    alignItems: "center",
    padding: "0 24px",
  },
  navList: {
    display: "flex",
    flexDirection: "column",
    padding: "24px 0",
    gap: "8px",
    flex: 1,
  },
  navItem: {
    width: "100%",
    padding: "12px 24px",
    border: "none",
    borderLeft: "3px solid transparent",
    cursor: "pointer",
    display: "flex",
    alignItems: "center",
    gap: "12px",
    transition: "all 0.2s ease",
    fontFamily: "var(--font-sans)",
    textAlign: "left" as const,
  },
  bottomSection: {
    padding: "16px 20px 24px",
    display: "flex",
    flexDirection: "column",
    gap: "12px",
  },
  statusIndicator: {
    display: "flex",
    alignItems: "center",
    gap: "8px",
  },
  statusDot: {
    width: "6px",
    height: "6px",
    borderRadius: "50%",
    flexShrink: 0,
  },
  miniStats: {
    display: "grid",
    gridTemplateColumns: "1fr 1fr 1fr",
    gap: "4px",
  },
  miniStat: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: "2px",
  },
  miniLabel: {
    fontSize: "8px",
    color: "#555",
    fontWeight: 600,
    letterSpacing: "0.05em",
  },
  miniValue: {
    fontSize: "11px",
    color: "#CCC",
    fontFamily: "var(--font-mono)",
    fontWeight: 500,
  },
  systemLoadCard: {
    background: "#161616",
    borderRadius: "6px",
    padding: "12px",
    border: "1px solid #222",
  },
  loadBarBg: {
    width: "100%",
    height: "3px",
    background: "#2A2A2A",
    borderRadius: "2px",
    overflow: "hidden",
  },
  loadBarFill: {
    height: "100%",
    borderRadius: "2px",
  },
};

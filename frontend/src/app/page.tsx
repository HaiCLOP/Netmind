"use client";

import { useRouter } from "next/navigation";
import { useWebSocket } from "@/hooks/useWebSocket";
import Sidebar from "@/components/Sidebar";
import MetricTile from "@/components/MetricTile";
import NetworkGraph from "@/components/NetworkGraph";
import ThoughtStream from "@/components/ThoughtStream";
import LearningProgress from "@/components/LearningProgress";
import GlassCard, { MetricTileSkeleton } from "@/components/GlassCard";
import {
  formatNumber,
  formatDuration,
  formatBytes,
  estimateLatency,
} from "@/lib/utils";

export default function DashboardPage() {
  const { data, status } = useWebSocket();
  const router = useRouter();

  const isLoading = !data;
  const devices = data?.devices ?? [];
  const edges = data?.edges ?? [];
  const events = data?.events ?? [];
  const stats = data?.capture_stats;

  const totalDevices = devices.length;
  const anomalyCount = devices.filter((d) => d.status === "anomaly").length;

  // Average confidence across all devices
  const avgConfidence =
    devices.length > 0
      ? devices.reduce((sum, d) => sum + d.confidence, 0) / devices.length
      : 0;

  // Average inter-arrival across active devices for "latency" display
  const avgInterArrival =
    devices.length > 0
      ? devices.reduce((sum, d) => sum + d.features.avg_inter_arrival, 0) /
        devices.length
      : 0;

  const handleDeviceClick = (ip: string) => {
    router.push(`/device/${encodeURIComponent(ip)}`);
  };

  return (
    <div className="dashboard-layout">
      {/* ── Sidebar ─────────────────────────────────────────── */}
      <Sidebar />

      {/* ── Main Content ────────────────────────────────────── */}
      <main style={styles.main}>
        {/* Header */}
        <header style={styles.header}>
          <div>
            <h1 className="headline" style={{ letterSpacing: "-0.02em" }}>
              NetMind
            </h1>
            <p className="body-sm" style={{ marginTop: "2px" }}>
              {status === "connected" ? (
                <>
                  Live capture active
                  {stats && (
                    <span style={{ color: "var(--text-ghost)", marginLeft: "8px" }}>
                      {formatNumber(stats.total_packets_captured)} packets ·{" "}
                      {formatDuration(stats.uptime_seconds)}
                    </span>
                  )}
                </>
              ) : status === "connecting" ? (
                "Connecting to backend..."
              ) : (
                "Disconnected — retrying..."
              )}
            </p>
          </div>

          {/* Connection status pill */}
          <div style={styles.statusPill}>
            <div
              className={`status-dot ${status === "connected" ? "normal" : ""}`}
              style={{
                background:
                  status === "connected"
                    ? "var(--mint)"
                    : status === "connecting"
                    ? "var(--amber)"
                    : "var(--coral)",
                width: 6,
                height: 6,
              }}
            />
            <span className="mono-sm">
              {status === "connected"
                ? "LIVE"
                : status === "connecting"
                ? "SYNC"
                : "OFFLINE"}
            </span>
          </div>
        </header>

        {/* ── Metric Tiles ──────────────────────────────────── */}
        <section style={styles.metricsGrid}>
          {isLoading ? (
            <>
              <MetricTileSkeleton />
              <MetricTileSkeleton />
              <MetricTileSkeleton />
              <MetricTileSkeleton />
            </>
          ) : (
            <>
              <MetricTile
                value={totalDevices}
                label="Devices"
                color="mint"
              />
              <MetricTile
                value={anomalyCount}
                label="Anomalies"
                color={anomalyCount > 0 ? "coral" : "mint"}
              />
              <MetricTile
                value={parseFloat(avgConfidence.toFixed(1))}
                label="Confidence %"
                color="cyan"
              />
              <MetricTile
                value={estimateLatency(avgInterArrival)}
                label="Avg Latency"
                color="violet"
              />
            </>
          )}
        </section>

        {/* ── Network Graph ─────────────────────────────────── */}
        <section style={styles.graphSection}>
          <NetworkGraph
            devices={devices}
            edges={edges}
            loading={isLoading}
            onDeviceClick={handleDeviceClick}
          />
        </section>

        {/* ── Learning Progress ─────────────────────────────── */}
        <section style={styles.learningSection}>
          <GlassCard padding="lg">
            <LearningProgress devices={devices} loading={isLoading} />
          </GlassCard>
        </section>

        {/* ── Bottom Stats ──────────────────────────────────── */}
        {stats && (
          <footer style={styles.footer}>
            <span className="mono-sm">
              {formatNumber(stats.packets_per_second)} pkt/s
            </span>
            <span className="mono-sm">
              {formatBytes(stats.total_bytes_captured)} captured
            </span>
            <span className="mono-sm">
              {stats.active_devices} active
            </span>
          </footer>
        )}
      </main>

      {/* ── Right Panel — AI Thought Stream ─────────────────── */}
      <aside style={styles.rightPanel}>
        <GlassCard
          padding="lg"
          className=""
          variant="primary"
        >
          <ThoughtStream events={events} loading={isLoading} />
        </GlassCard>
      </aside>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  main: {
    padding: "28px 32px",
    display: "flex",
    flexDirection: "column",
    gap: "24px",
    overflow: "auto",
    position: "relative",
    zIndex: 1,
  },
  header: {
    display: "flex",
    alignItems: "flex-start",
    justifyContent: "space-between",
  },
  statusPill: {
    display: "flex",
    alignItems: "center",
    gap: "6px",
    padding: "6px 12px",
    borderRadius: "9999px",
    background: "var(--surface-2)",
    border: "1px solid var(--border-glass)",
  },
  metricsGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(4, 1fr)",
    gap: "16px",
  },
  graphSection: {
    height: "420px",
  },
  learningSection: {},
  footer: {
    display: "flex",
    gap: "24px",
    paddingTop: "8px",
  },
  rightPanel: {
    padding: "28px 16px 28px 0",
    position: "sticky",
    top: 0,
    height: "100vh",
    display: "flex",
    flexDirection: "column",
    zIndex: 1,
  },
};

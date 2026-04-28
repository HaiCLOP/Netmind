"use client";

import { useRouter } from "next/navigation";
import { useWebSocket } from "@/hooks/useWebSocket";
import Sidebar from "@/components/Sidebar";
import NetworkGraph from "@/components/NetworkGraph";
import ThoughtStream from "@/components/ThoughtStream";
import LearningProgress from "@/components/LearningProgress";

export default function DashboardPage() {
  const { data, status, error, reconnect } = useWebSocket();
  const router = useRouter();

  const isLoading = !data;
  const devices = data?.devices ?? [];
  const edges = data?.edges ?? [];
  const events = data?.events ?? [];
  const captureStats = data?.capture_stats ?? null;

  const totalDevices = devices.length;
  const anomalyCount = devices.filter((d) => d.status === "anomaly").length;
  const showConnectionError = !data && (status === "error" || status === "disconnected");
  const showCaptureOffline = !!data && !captureStats?.is_running;
  const showAwaitingTraffic = !!data && !!captureStats?.is_running && devices.length === 0;

  const handleDeviceClick = (ip: string) => {
    router.push(`/device/${encodeURIComponent(ip)}`);
  };

  return (
    <div style={styles.appContainer}>
      {/* ── Top Navigation Bar ────────────────────────────── */}
      <header style={styles.topNav}>
        <div style={styles.navLeft}>
          <div style={styles.logo}>
            <span style={{ color: "var(--cyan)", fontWeight: 700 }}>Net</span>
            <span style={{ color: "#FFF", fontWeight: 700 }}>Mind</span>
          </div>
          <div style={styles.navLinks}>
            <span style={{ ...styles.navLink, color: "var(--cyan)" }}>Overview</span>
            <span style={styles.navLink}>Network Map</span>
            <span style={styles.navLink}>Threat Intelligence</span>
          </div>
        </div>
        <div style={styles.navRight}>
          <div style={styles.searchBar}>
            <span style={{ color: "var(--text-ghost)", marginRight: "8px" }}>⌕</span>
            <input type="text" placeholder="Scan nodes..." style={styles.searchInput} />
          </div>
          <div style={styles.iconBtn}>🔔</div>
          <div style={styles.iconBtn}>⚙</div>
          <div style={styles.userAvatar}>👤</div>
        </div>
      </header>

      <div style={styles.mainLayout}>
        {/* ── Left Sidebar ──────────────────────────────────── */}
        <Sidebar captureStats={data?.capture_stats ?? null} />

        {/* ── Center Content ────────────────────────────────── */}
        <main style={styles.centerContent}>
          {/* Global Mesh View (Graph) */}
          <section style={styles.graphSection} className="bg-grid">
            <div style={styles.graphHeader}>
              <h1 style={{ fontSize: "28px", fontWeight: 600, color: "#AAAAAA", letterSpacing: "1px" }}>
                GLOBAL_MESH_VIEW
              </h1>
              <div style={styles.graphStats}>
                <div style={styles.statPill}>
                  <div className="status-dot bg-mint" />
                  <span className="caption" style={{ color: "#AAAAAA" }}>{totalDevices} ACTIVE NODES</span>
                </div>
                <div style={styles.statPill}>
                  <div className="status-dot bg-coral" />
                  <span className="caption" style={{ color: "#AAAAAA" }}>{anomalyCount} ANOMALIES DETECTED</span>
                </div>
              </div>
            </div>
            
            <div style={{ flex: 1, position: "relative" }}>
              {showConnectionError ? (
                <div style={styles.emptyState}>
                  <h3 style={styles.emptyTitle}>Backend Unreachable</h3>
                  <p style={styles.emptyBody}>
                    The dashboard cannot reach the NetMind WebSocket server on port `8000`.
                  </p>
                  <p style={styles.emptyHint}>
                    {error ?? "Start the FastAPI backend, then reconnect."}
                  </p>
                  <button onClick={reconnect} style={styles.retryButton}>
                    Retry Connection
                  </button>
                </div>
              ) : showCaptureOffline ? (
                <div style={styles.emptyState}>
                  <h3 style={styles.emptyTitle}>Capture Offline</h3>
                  <p style={styles.emptyBody}>
                    The backend is running, but live packet capture is not active.
                  </p>
                  <p style={styles.emptyHint}>
                    Run the backend as Administrator on Windows so Scapy/Npcap can read traffic.
                  </p>
                </div>
              ) : showAwaitingTraffic ? (
                <div style={styles.emptyState}>
                  <h3 style={styles.emptyTitle}>Waiting For Traffic</h3>
                  <p style={styles.emptyBody}>
                    Packet capture is active on {captureStats?.interface || "the selected interface"}, but no devices have produced traffic yet.
                  </p>
                  <p style={styles.emptyHint}>
                    Generate some network activity on this machine or another device on the same network.
                  </p>
                </div>
              ) : (
                <NetworkGraph
                  devices={devices}
                  edges={edges}
                  loading={isLoading}
                  onDeviceClick={handleDeviceClick}
                />
              )}
            </div>
          </section>

          {/* Active Intelligence Feed (Bottom) */}
          <section style={styles.bottomSection}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
              <h3 style={{ fontSize: "14px", fontWeight: 600 }}>Active Intelligence Feed</h3>
              <span style={{ fontSize: "12px", color: "var(--cyan)", cursor: "pointer" }}>View Detailed Metrics →</span>
            </div>
            <LearningProgress devices={devices} loading={isLoading} />
          </section>
        </main>

        {/* ── Right Panel (Thought Stream) ──────────────────── */}
        <aside style={styles.rightPanel}>
          <div style={{ padding: "24px 20px 16px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
              <div>
                <h2 style={{ fontSize: "16px", fontWeight: 600 }}>AI Thought Stream</h2>
                <div className="caption" style={{ marginTop: "4px" }}>LIVE INFERENCE FEED</div>
              </div>
              <div className="status-dot bg-mint" style={{ width: 10, height: 10, boxShadow: "0 0 8px var(--mint)" }} />
            </div>
          </div>
          <div style={{ flex: 1, overflowY: "auto", padding: "0 20px 24px" }}>
            <ThoughtStream events={events} loading={isLoading} />
          </div>
        </aside>
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  appContainer: {
    display: "flex",
    flexDirection: "column",
    height: "100vh",
    width: "100vw",
  },
  topNav: {
    height: "64px",
    background: "#161616",
    borderBottom: "1px solid var(--border-dim)",
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    padding: "0 24px",
    zIndex: 100,
  },
  navLeft: {
    display: "flex",
    alignItems: "center",
    gap: "48px",
  },
  logo: {
    fontSize: "20px",
    letterSpacing: "-0.5px",
  },
  navLinks: {
    display: "flex",
    gap: "32px",
  },
  navLink: {
    fontSize: "13px",
    fontWeight: 500,
    color: "#AAAAAA",
    cursor: "pointer",
  },
  navRight: {
    display: "flex",
    alignItems: "center",
    gap: "20px",
  },
  searchBar: {
    background: "var(--bg-input)",
    borderRadius: "4px",
    padding: "6px 12px",
    display: "flex",
    alignItems: "center",
    width: "240px",
  },
  searchInput: {
    background: "transparent",
    border: "none",
    color: "#FFF",
    outline: "none",
    fontSize: "12px",
    width: "100%",
  },
  iconBtn: {
    color: "#AAAAAA",
    cursor: "pointer",
    fontSize: "16px",
  },
  userAvatar: {
    width: "28px",
    height: "28px",
    borderRadius: "50%",
    background: "#2A2A2A",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: "14px",
    color: "var(--cyan)",
  },
  mainLayout: {
    display: "flex",
    flex: 1,
    overflow: "hidden",
  },
  centerContent: {
    flex: 1,
    display: "flex",
    flexDirection: "column",
    overflow: "hidden",
  },
  graphSection: {
    flex: 1,
    display: "flex",
    flexDirection: "column",
    position: "relative",
  },
  graphHeader: {
    padding: "32px 40px",
    position: "absolute",
    top: 0,
    left: 0,
    zIndex: 10,
    pointerEvents: "none", /* let clicks pass through to canvas */
  },
  graphStats: {
    display: "flex",
    gap: "24px",
    marginTop: "16px",
  },
  statPill: {
    display: "flex",
    alignItems: "center",
    gap: "8px",
  },
  bottomSection: {
    height: "160px",
    background: "var(--bg-panel)",
    borderTop: "1px solid var(--border-dim)",
    padding: "24px 40px",
    display: "flex",
    flexDirection: "column",
  },
  rightPanel: {
    width: "320px",
    background: "var(--bg-card)",
    borderLeft: "1px solid var(--border-dim)",
    display: "flex",
    flexDirection: "column",
  },
  emptyState: {
    position: "absolute",
    inset: 0,
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    textAlign: "center",
    padding: "32px",
    gap: "12px",
    background: "linear-gradient(180deg, rgba(18,18,18,0.82), rgba(18,18,18,0.92))",
  },
  emptyTitle: {
    fontSize: "22px",
    fontWeight: 600,
    color: "#F5F5F5",
  },
  emptyBody: {
    maxWidth: "520px",
    fontSize: "14px",
    color: "#B8B8B8",
    lineHeight: 1.6,
  },
  emptyHint: {
    maxWidth: "560px",
    fontSize: "12px",
    color: "#7A7A7A",
    lineHeight: 1.6,
    fontFamily: "var(--font-mono)",
  },
  retryButton: {
    marginTop: "8px",
    background: "var(--surface-2)",
    color: "#FFF",
    border: "1px solid var(--border-glass)",
    borderRadius: "9999px",
    padding: "10px 16px",
    fontSize: "12px",
    cursor: "pointer",
  },
};

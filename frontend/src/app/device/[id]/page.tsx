"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { motion } from "framer-motion";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  ResponsiveContainer,
  Tooltip,
  LineChart,
  Line,
} from "recharts";
import { useDeviceData } from "@/hooks/useDeviceData";
import GlassCard, {
  Skeleton,
  GlassCardSkeleton,
} from "@/components/GlassCard";
import type { DeviceProfile, DeviceTimelineResponse } from "@/lib/types";
import {
  formatBytes,
  formatDuration,
  formatNumber,
  formatTimestamp,
  FEATURE_LABELS,
} from "@/lib/utils";

/* ── Feature tile keys to display ───────────────────────────── */
const DISPLAY_FEATURES = [
  "destination_entropy",
  "burst_frequency",
  "avg_packet_size",
  "port_diversity",
  "unique_destinations",
  "outbound_ratio",
] as const;

export default function DeviceDetailPage() {
  const params = useParams();
  const router = useRouter();
  const ip = decodeURIComponent(params.id as string);

  const { loading, error, fetchDevice, fetchTimeline } = useDeviceData();
  const [device, setDevice] = useState<DeviceProfile | null>(null);
  const [timeline, setTimeline] = useState<DeviceTimelineResponse | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  // Initial AJAX fetch
  useEffect(() => {
    loadData();
    // Refresh every 5 seconds
    const interval = setInterval(() => refreshData(), 5000);
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ip]);

  const loadData = async () => {
    const [dev, tl] = await Promise.all([
      fetchDevice(ip),
      fetchTimeline(ip, 300),
    ]);
    if (dev) setDevice(dev);
    if (tl) setTimeline(tl);
  };

  const refreshData = async () => {
    setRefreshing(true);
    const [dev, tl] = await Promise.all([
      fetchDevice(ip),
      fetchTimeline(ip, 300),
    ]);
    if (dev) setDevice(dev);
    if (tl) setTimeline(tl);
    setRefreshing(false);
  };

  const isLoading = loading && !device;

  /* ── Timeline chart data ──────────────────────────────────── */
  const chartData = timeline?.packets
    ? (() => {
        // Bucket packets into 30-second intervals
        const buckets = new Map<number, { count: number; bytes: number }>();
        for (const pkt of timeline.packets) {
          const bucket = Math.floor(pkt.t / 30) * 30;
          const existing = buckets.get(bucket) || { count: 0, bytes: 0 };
          existing.count += 1;
          existing.bytes += pkt.size;
          buckets.set(bucket, existing);
        }
        return Array.from(buckets.entries())
          .sort(([a], [b]) => a - b)
          .map(([t, data]) => ({
            time: formatTimestamp(t),
            packets: data.count,
            bytes: data.bytes,
          }));
      })()
    : [];

  /* ── Confidence history chart ─────────────────────────────── */
  const confidenceData = device?.feature_history?.map((snap, i) => ({
    index: i,
    confidence: Math.min(
      100,
      ((snap.t - (device?.first_seen ?? snap.t)) / 600) * 100
    ),
    packet_rate: snap.packet_rate,
  })) ?? [];

  return (
    <div style={styles.page}>
      {/* ── Back nav ────────────────────────────────────────── */}
      <nav style={styles.nav}>
        <button
          onClick={() => router.push("/")}
          style={styles.backButton}
        >
          ← Back
        </button>

        {device && (
          <div style={styles.statusBadge}>
            <div
              className={`status-dot ${device.status}`}
              style={{ width: 6, height: 6 }}
            />
            <span className="mono-sm">
              {device.status === "anomaly"
                ? "ANOMALY DETECTED"
                : device.status === "warning"
                ? "WARNING"
                : "NORMAL"}
            </span>
          </div>
        )}

        {refreshing && (
          <span className="mono-sm" style={{ color: "var(--text-ghost)" }}>
            refreshing...
          </span>
        )}
      </nav>

      {/* ── Hero IP ─────────────────────────────────────────── */}
      <header style={styles.heroSection}>
        {isLoading ? (
          <>
            <Skeleton width="300px" height="48px" borderRadius="8px" />
            <div style={{ display: "flex", gap: "12px", marginTop: "12px" }}>
              <Skeleton width="100px" height="18px" borderRadius="9999px" />
              <Skeleton width="120px" height="18px" borderRadius="9999px" />
            </div>
          </>
        ) : device ? (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4 }}
          >
            <h1 className="display-sm" style={{ fontFamily: "var(--font-mono)" }}>
              {device.ip}
            </h1>
            <div style={styles.tagRow}>
              <span style={styles.tag}>
                {formatNumber(device.total_packets)} packets
              </span>
              <span style={styles.tag}>
                {formatBytes(device.total_bytes)}
              </span>
              <span style={styles.tag}>
                Connected {formatDuration(device.features.connection_duration)}
              </span>
              <span style={styles.tag}>
                Confidence {device.confidence.toFixed(0)}%
              </span>
            </div>
          </motion.div>
        ) : (
          <div>
            <h1 className="display-sm" style={{ color: "var(--coral)" }}>
              Device not found
            </h1>
            <p className="body-sm" style={{ marginTop: "8px" }}>
              {error || `No data available for ${ip}`}
            </p>
          </div>
        )}
      </header>

      {/* ── Content Grid ────────────────────────────────────── */}
      <div style={styles.contentGrid}>
        {/* ── Left Column ─────────────────────────────────── */}
        <div style={styles.leftCol}>
          {/* Behavioral Timeline */}
          {isLoading ? (
            <GlassCardSkeleton height="280px" />
          ) : (
            <GlassCard padding="lg">
              <h3 className="title" style={{ marginBottom: "20px" }}>
                Behavioral Timeline
              </h3>
              <div style={{ width: "100%", height: 200 }}>
                <ResponsiveContainer>
                  <AreaChart data={chartData}>
                    <defs>
                      <linearGradient id="areaGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#00E5FF" stopOpacity={0.3} />
                        <stop offset="100%" stopColor="#00E5FF" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <XAxis
                      dataKey="time"
                      tick={{ fill: "rgba(255,255,255,0.24)", fontSize: 10, fontFamily: "JetBrains Mono" }}
                      axisLine={false}
                      tickLine={false}
                      interval="preserveStartEnd"
                    />
                    <YAxis
                      tick={{ fill: "rgba(255,255,255,0.24)", fontSize: 10, fontFamily: "JetBrains Mono" }}
                      axisLine={false}
                      tickLine={false}
                      width={40}
                    />
                    <Tooltip
                      contentStyle={{
                        background: "rgba(10,10,15,0.9)",
                        border: "1px solid rgba(255,255,255,0.06)",
                        borderRadius: "12px",
                        backdropFilter: "blur(20px)",
                        color: "rgba(255,255,255,0.87)",
                        fontSize: "12px",
                        fontFamily: "JetBrains Mono",
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="packets"
                      stroke="#00E5FF"
                      strokeWidth={1.5}
                      fill="url(#areaGrad)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </GlassCard>
          )}

          {/* Feature Breakdown */}
          <div style={styles.featureGrid}>
            {isLoading
              ? [...Array(6)].map((_, i) => (
                  <GlassCardSkeleton key={i} height="100px" />
                ))
              : device &&
                DISPLAY_FEATURES.map((key) => {
                  const feat = device.features;
                  const val = feat[key as keyof typeof feat];
                  const meta = FEATURE_LABELS[key] || { label: key, unit: "" };

                  return (
                    <GlassCard key={key} padding="md" variant="secondary">
                      <span className="caption">{meta.label}</span>
                      <div className="metric-number-sm" style={{ marginTop: "8px" }}>
                        {typeof val === "number" ? formatNumber(val) : String(val)}
                      </div>
                      <span
                        className="mono-sm"
                        style={{ marginTop: "4px", display: "block" }}
                      >
                        {meta.unit}
                      </span>
                    </GlassCard>
                  );
                })}
          </div>
        </div>

        {/* ── Right Column ────────────────────────────────── */}
        <div style={styles.rightCol}>
          {/* AI Explanation */}
          {isLoading ? (
            <GlassCardSkeleton height="200px" />
          ) : device?.status !== "normal" ? (
            <GlassCard padding="lg">
              <h3 className="title" style={{ marginBottom: "12px" }}>
                AI Explanation
              </h3>
              <p className="body" style={{ lineHeight: 1.7 }}>
                {generateExplanation(device)}
              </p>
            </GlassCard>
          ) : (
            <GlassCard padding="lg">
              <h3 className="title" style={{ marginBottom: "12px" }}>
                Device Status
              </h3>
              <p className="body" style={{ color: "var(--mint)" }}>
                All behavioral patterns within expected baseline parameters.
                Model confidence: {device?.confidence.toFixed(0)}%.
              </p>
            </GlassCard>
          )}

          {/* Confidence Over Time */}
          {isLoading ? (
            <GlassCardSkeleton height="200px" />
          ) : (
            <GlassCard padding="lg">
              <h3 className="title" style={{ marginBottom: "20px" }}>
                Confidence Over Time
              </h3>
              <div style={{ width: "100%", height: 150 }}>
                <ResponsiveContainer>
                  <LineChart data={confidenceData}>
                    <defs>
                      <linearGradient id="confGrad" x1="0" y1="0" x2="1" y2="0">
                        <stop offset="0%" stopColor="#7B61FF" stopOpacity={0.3} />
                        <stop offset="100%" stopColor="#00E5FF" stopOpacity={0.8} />
                      </linearGradient>
                    </defs>
                    <YAxis
                      domain={[0, 100]}
                      tick={{ fill: "rgba(255,255,255,0.24)", fontSize: 10 }}
                      axisLine={false}
                      tickLine={false}
                      width={30}
                    />
                    <Tooltip
                      contentStyle={{
                        background: "rgba(10,10,15,0.9)",
                        border: "1px solid rgba(255,255,255,0.06)",
                        borderRadius: "12px",
                        color: "rgba(255,255,255,0.87)",
                        fontSize: "12px",
                        fontFamily: "JetBrains Mono",
                      }}
                    />
                    <Line
                      type="monotone"
                      dataKey="confidence"
                      stroke="url(#confGrad)"
                      strokeWidth={2}
                      dot={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </GlassCard>
          )}

          {/* Protocol Distribution */}
          {device && (
            <GlassCard padding="lg">
              <h3 className="title" style={{ marginBottom: "16px" }}>
                Protocol Distribution
              </h3>
              <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                {Object.entries(device.features.protocol_distribution).map(
                  ([proto, ratio]) => (
                    <div key={proto} style={styles.protoRow}>
                      <span className="mono" style={{ width: "50px" }}>
                        {proto}
                      </span>
                      <div style={styles.protoBarBg}>
                        <div
                          style={{
                            ...styles.protoBarFill,
                            width: `${(ratio as number) * 100}%`,
                          }}
                        />
                      </div>
                      <span className="mono-sm" style={{ width: "40px", textAlign: "right" }}>
                        {((ratio as number) * 100).toFixed(0)}%
                      </span>
                    </div>
                  )
                )}
              </div>
            </GlassCard>
          )}
        </div>
      </div>
    </div>
  );
}

/* ── Generate real AI explanation from features ─────────────── */
function generateExplanation(device: DeviceProfile | null): string {
  if (!device) return "";
  const f = device.features;
  const parts: string[] = [];

  if (f.unique_destinations > 20) {
    parts.push(
      `This device contacted ${f.unique_destinations} unique destinations ` +
      `with a destination entropy of ${f.destination_entropy.toFixed(2)} bits, ` +
      `indicating highly diverse communication patterns.`
    );
  }

  if (f.burst_intensity > 30) {
    parts.push(
      `Detected ${f.burst_frequency} burst events with a maximum intensity ` +
      `of ${f.burst_intensity} packets in rapid succession.`
    );
  }

  if (f.flag_anomaly_score > 0.1) {
    parts.push(
      `${(f.flag_anomaly_score * 100).toFixed(0)}% of TCP packets contained ` +
      `unusual flag combinations, which may indicate port scanning or protocol manipulation.`
    );
  }

  if (f.dns_query_rate > 60) {
    parts.push(
      `DNS query rate is elevated at ${f.dns_query_rate.toFixed(0)} queries/min, ` +
      `suggesting aggressive domain resolution or potential DNS tunneling.`
    );
  }

  if (parts.length === 0) {
    parts.push(
      `Packet rate: ${f.packet_rate.toFixed(1)}/s. ` +
      `Average packet size: ${f.avg_packet_size.toFixed(0)} bytes. ` +
      `Outbound ratio: ${(f.outbound_ratio * 100).toFixed(0)}%.`
    );
  }

  return parts.join(" ");
}

const styles: Record<string, React.CSSProperties> = {
  page: {
    height: "100vh",
    overflowY: "auto",
    padding: "32px 48px",
    position: "relative",
    zIndex: 1,
    maxWidth: "1400px",
    margin: "0 auto",
  },
  nav: {
    display: "flex",
    alignItems: "center",
    gap: "16px",
    marginBottom: "32px",
  },
  backButton: {
    background: "var(--surface-2)",
    border: "1px solid var(--border-glass)",
    borderRadius: "9999px",
    color: "var(--text-secondary)",
    padding: "8px 16px",
    cursor: "pointer",
    fontFamily: "var(--font-sans)",
    fontSize: "13px",
    transition: "all 0.2s ease",
  },
  statusBadge: {
    display: "flex",
    alignItems: "center",
    gap: "6px",
    padding: "6px 12px",
    borderRadius: "9999px",
    background: "var(--surface-2)",
    border: "1px solid var(--border-glass)",
  },
  heroSection: {
    marginBottom: "40px",
  },
  tagRow: {
    display: "flex",
    gap: "8px",
    marginTop: "12px",
    flexWrap: "wrap" as const,
  },
  tag: {
    padding: "4px 12px",
    borderRadius: "9999px",
    background: "var(--surface-2)",
    border: "1px solid var(--border-glass)",
    fontSize: "12px",
    fontFamily: "var(--font-mono)",
    color: "var(--text-secondary)",
  },
  contentGrid: {
    display: "grid",
    gridTemplateColumns: "1.4fr 1fr",
    gap: "24px",
  },
  leftCol: {
    display: "flex",
    flexDirection: "column" as const,
    gap: "24px",
  },
  rightCol: {
    display: "flex",
    flexDirection: "column" as const,
    gap: "24px",
  },
  featureGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(3, 1fr)",
    gap: "12px",
  },
  protoRow: {
    display: "flex",
    alignItems: "center",
    gap: "12px",
  },
  protoBarBg: {
    flex: 1,
    height: "4px",
    borderRadius: "2px",
    background: "rgba(255,255,255,0.04)",
    overflow: "hidden",
  },
  protoBarFill: {
    height: "100%",
    borderRadius: "2px",
    background: "linear-gradient(90deg, transparent, var(--cyan))",
    transition: "width 0.6s ease",
  },
};

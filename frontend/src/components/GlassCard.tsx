"use client";

import { ReactNode } from "react";

interface GlassCardProps {
  children: ReactNode;
  className?: string;
  padding?: "sm" | "md" | "lg" | "xl";
  variant?: "primary" | "secondary";
  onClick?: () => void;
}

const paddingMap = {
  sm: "12px",
  md: "20px",
  lg: "24px",
  xl: "32px",
};

export default function GlassCard({
  children,
  className = "",
  padding = "lg",
  variant = "primary",
  onClick,
}: GlassCardProps) {
  const isSecondary = variant === "secondary";

  return (
    <div
      className={`${isSecondary ? "glass-sm" : "glass"} ${className}`}
      onClick={onClick}
      style={{
        padding: paddingMap[padding],
        cursor: onClick ? "pointer" : "default",
      }}
    >
      {children}
    </div>
  );
}

/* ── Skeleton Loader ────────────────────────────────────────── */

interface SkeletonProps {
  width?: string;
  height?: string;
  borderRadius?: string;
  className?: string;
}

export function Skeleton({
  width = "100%",
  height = "20px",
  borderRadius = "8px",
  className = "",
}: SkeletonProps) {
  return (
    <div
      className={className}
      style={{
        width,
        height,
        borderRadius,
        background: "linear-gradient(90deg, rgba(255,255,255,0.03) 25%, rgba(255,255,255,0.06) 50%, rgba(255,255,255,0.03) 75%)",
        backgroundSize: "200% 100%",
        animation: "skeleton-shimmer 1.5s ease-in-out infinite",
      }}
    />
  );
}

/* ── Glass Card Skeleton ────────────────────────────────────── */

export function GlassCardSkeleton({
  height = "200px",
  className = "",
}: {
  height?: string;
  className?: string;
}) {
  return (
    <div
      className={`glass ${className}`}
      style={{ padding: "24px", height }}
    >
      <Skeleton width="40%" height="12px" borderRadius="4px" />
      <div style={{ marginTop: "16px" }}>
        <Skeleton width="60%" height="40px" borderRadius="8px" />
      </div>
      <div style={{ marginTop: "12px" }}>
        <Skeleton width="80%" height="14px" borderRadius="4px" />
      </div>
    </div>
  );
}

/* ── Metric Tile Skeleton ───────────────────────────────────── */

export function MetricTileSkeleton() {
  return (
    <div
      className="glass neo-raised"
      style={{
        padding: "24px",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: "12px",
      }}
    >
      <Skeleton width="100px" height="48px" borderRadius="8px" />
      <Skeleton width="60px" height="11px" borderRadius="4px" />
    </div>
  );
}

/* ── Thought Stream Skeleton ────────────────────────────────── */

export function ThoughtStreamSkeleton() {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
      {[...Array(5)].map((_, i) => (
        <div
          key={i}
          style={{
            display: "flex",
            gap: "12px",
            opacity: 1 - i * 0.15,
          }}
        >
          <Skeleton width="8px" height="8px" borderRadius="50%" />
          <div style={{ flex: 1 }}>
            <Skeleton width="70px" height="11px" borderRadius="3px" />
            <div style={{ marginTop: "8px" }}>
              <Skeleton width="100%" height="14px" borderRadius="4px" />
            </div>
            <div style={{ marginTop: "4px" }}>
              <Skeleton width="70%" height="14px" borderRadius="4px" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

/* ── Graph Skeleton ─────────────────────────────────────────── */

export function GraphSkeleton() {
  return (
    <div
      className="glass"
      style={{
        padding: "32px",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        minHeight: "400px",
        position: "relative",
        overflow: "hidden",
      }}
    >
      {/* Fake nodes */}
      {[
        { x: "30%", y: "35%", size: 24 },
        { x: "55%", y: "25%", size: 18 },
        { x: "70%", y: "55%", size: 20 },
        { x: "40%", y: "65%", size: 16 },
        { x: "20%", y: "55%", size: 14 },
      ].map((node, i) => (
        <div
          key={i}
          style={{
            position: "absolute",
            left: node.x,
            top: node.y,
            width: node.size,
            height: node.size,
            borderRadius: "50%",
            background: "rgba(255,255,255,0.04)",
            animation: `skeleton-shimmer 1.5s ease-in-out infinite ${i * 0.2}s`,
          }}
        />
      ))}
      <span className="caption" style={{ color: "var(--text-ghost)" }}>
        Waiting for network data...
      </span>
    </div>
  );
}

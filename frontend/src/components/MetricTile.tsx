"use client";

import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import type { StatusColor } from "@/lib/utils";
import { colorToCSSVar, colorToDimCSSVar } from "@/lib/utils";

interface MetricTileProps {
  value: string | number;
  label: string;
  color?: StatusColor;
  loading?: boolean;
}

export default function MetricTile({
  value,
  label,
  color = "cyan",
  loading = false,
}: MetricTileProps) {
  const [displayValue, setDisplayValue] = useState(value);
  const prevValueRef = useRef(value);

  // Animate number changes
  useEffect(() => {
    if (typeof value === "number" && typeof prevValueRef.current === "number") {
      const start = prevValueRef.current as number;
      const end = value;
      const duration = 600;
      const startTime = performance.now();

      const animate = (now: number) => {
        const elapsed = now - startTime;
        const progress = Math.min(elapsed / duration, 1);
        // Ease out cubic
        const eased = 1 - Math.pow(1 - progress, 3);
        const current = start + (end - start) * eased;

        if (Number.isInteger(end)) {
          setDisplayValue(Math.round(current));
        } else {
          setDisplayValue(parseFloat(current.toFixed(1)));
        }

        if (progress < 1) {
          requestAnimationFrame(animate);
        }
      };

      requestAnimationFrame(animate);
    } else {
      setDisplayValue(value);
    }

    prevValueRef.current = value;
  }, [value]);

  if (loading) {
    return (
      <div className="glass neo-raised" style={styles.container}>
        <div style={{
          ...styles.skeleton,
          width: "80px",
          height: "48px",
        }} />
        <div style={{
          ...styles.skeleton,
          width: "60px",
          height: "11px",
          marginTop: "12px",
        }} />
      </div>
    );
  }

  return (
    <motion.div
      className="glass neo-raised"
      style={styles.container}
      whileHover={{ scale: 1.02 }}
      transition={{ duration: 0.2 }}
    >
      {/* Glow background */}
      <div
        style={{
          position: "absolute",
          top: "50%",
          left: "50%",
          transform: "translate(-50%, -60%)",
          width: "80px",
          height: "80px",
          borderRadius: "50%",
          background: `radial-gradient(circle, ${colorToDimCSSVar(color)} 0%, transparent 70%)`,
          pointerEvents: "none",
          animation: "glow-breathe 3s ease-in-out infinite",
        }}
      />

      {/* Number */}
      <span
        className="metric-number"
        style={{ position: "relative", color: colorToCSSVar(color) }}
      >
        {displayValue}
      </span>

      {/* Label */}
      <span className="caption" style={{ position: "relative", marginTop: "12px" }}>
        {label}
      </span>
    </motion.div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    padding: "28px 20px",
    position: "relative",
    overflow: "hidden",
    minHeight: "120px",
  },
  skeleton: {
    borderRadius: "8px",
    background:
      "linear-gradient(90deg, rgba(255,255,255,0.03) 25%, rgba(255,255,255,0.06) 50%, rgba(255,255,255,0.03) 75%)",
    backgroundSize: "200% 100%",
    animation: "skeleton-shimmer 1.5s ease-in-out infinite",
  },
};

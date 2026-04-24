"use client";

import { useEffect, useRef, useCallback } from "react";
import * as d3 from "d3";
import type { DeviceProfile, NetworkEdge } from "@/lib/types";
import { GraphSkeleton } from "./GlassCard";

interface NetworkGraphProps {
  devices: DeviceProfile[];
  edges: NetworkEdge[];
  loading?: boolean;
  onDeviceClick?: (ip: string) => void;
}

interface Node extends d3.SimulationNodeDatum {
  id: string;
  status: string;
  packetRate: number;
  confidence: number;
  totalPackets: number;
}

interface Link extends d3.SimulationLinkDatum<Node> {
  packetCount: number;
}

const STATUS_COLORS: Record<string, string> = {
  normal: "#34D399",
  warning: "#FBBF24",
  anomaly: "#F87171",
};

export default function NetworkGraph({
  devices,
  edges,
  loading = false,
  onDeviceClick,
}: NetworkGraphProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const simulationRef = useRef<d3.Simulation<Node, Link> | null>(null);
  const nodesRef = useRef<Node[]>([]);
  const linksRef = useRef<Link[]>([]);
  const hoveredRef = useRef<string | null>(null);
  const animFrameRef = useRef<number>(0);

  // Resize canvas to container
  const resizeCanvas = useCallback(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const rect = container.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    canvas.width = rect.width * dpr;
    canvas.height = rect.height * dpr;
    canvas.style.width = `${rect.width}px`;
    canvas.style.height = `${rect.height}px`;

    const ctx = canvas.getContext("2d");
    if (ctx) ctx.scale(dpr, dpr);
  }, []);

  // Update simulation data
  useEffect(() => {
    if (loading || devices.length === 0) return;

    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    resizeCanvas();

    const rect = container.getBoundingClientRect();
    const width = rect.width;
    const height = rect.height;

    // Build nodes — preserve positions from previous tick
    const existingPositions = new Map(
      nodesRef.current.map((n) => [n.id, { x: n.x, y: n.y }])
    );

    const nodes: Node[] = devices.map((d) => {
      const existing = existingPositions.get(d.ip);
      return {
        id: d.ip,
        status: d.status,
        packetRate: d.features.packet_rate,
        confidence: d.confidence,
        totalPackets: d.total_packets,
        x: existing?.x ?? width / 2 + (Math.random() - 0.5) * 200,
        y: existing?.y ?? height / 2 + (Math.random() - 0.5) * 200,
      };
    });

    const nodeIds = new Set(nodes.map((n) => n.id));

    const links: Link[] = edges
      .filter((e) => nodeIds.has(e.source) && nodeIds.has(e.target))
      .map((e) => ({
        source: e.source,
        target: e.target,
        packetCount: e.packet_count,
      }));

    nodesRef.current = nodes;
    linksRef.current = links;

    // Create or update simulation
    if (simulationRef.current) {
      simulationRef.current.stop();
    }

    const sim = d3
      .forceSimulation<Node>(nodes)
      .force(
        "link",
        d3.forceLink<Node, Link>(links).id((d) => d.id).distance(120).strength(0.3)
      )
      .force("charge", d3.forceManyBody().strength(-250))
      .force("center", d3.forceCenter(width / 2, height / 2))
      .force("collision", d3.forceCollide().radius(30))
      .alphaDecay(0.02)
      .velocityDecay(0.4);

    simulationRef.current = sim;

    // Render loop
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const render = () => {
      ctx.clearRect(0, 0, width, height);

      // Background radial gradient
      const bgGrad = ctx.createRadialGradient(
        width / 2, height * 0.4, 0,
        width / 2, height * 0.4, width * 0.5
      );
      bgGrad.addColorStop(0, "rgba(0, 30, 60, 0.15)");
      bgGrad.addColorStop(1, "transparent");
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, width, height);

      // Draw edges
      for (const link of linksRef.current) {
        const source = link.source as Node;
        const target = link.target as Node;
        if (!source.x || !source.y || !target.x || !target.y) continue;

        ctx.beginPath();
        ctx.moveTo(source.x, source.y);
        ctx.lineTo(target.x, target.y);
        ctx.strokeStyle = "rgba(255, 255, 255, 0.06)";
        ctx.lineWidth = Math.min(1 + Math.log2(link.packetCount + 1) * 0.3, 3);
        ctx.stroke();
      }

      // Draw nodes
      for (const node of nodesRef.current) {
        if (!node.x || !node.y) continue;

        const isHovered = hoveredRef.current === node.id;
        const color = STATUS_COLORS[node.status] || STATUS_COLORS.normal;
        const baseRadius = Math.max(6, Math.min(16, 6 + Math.log2(node.totalPackets + 1)));
        const radius = isHovered ? baseRadius + 3 : baseRadius;

        // Glow
        const glowRadius = radius * 3;
        const glow = ctx.createRadialGradient(
          node.x, node.y, 0,
          node.x, node.y, glowRadius
        );
        const glowAlpha = node.status === "anomaly" ? 0.2 : 0.08;
        glow.addColorStop(0, color.replace(")", `, ${glowAlpha})`).replace("rgb", "rgba"));
        glow.addColorStop(1, "transparent");
        ctx.fillStyle = glow;
        ctx.fillRect(node.x - glowRadius, node.y - glowRadius, glowRadius * 2, glowRadius * 2);

        // Node circle
        ctx.beginPath();
        ctx.arc(node.x, node.y, radius, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.globalAlpha = isHovered ? 1 : 0.85;
        ctx.fill();
        ctx.globalAlpha = 1;

        // Node border
        ctx.beginPath();
        ctx.arc(node.x, node.y, radius + 1, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(255, 255, 255, ${isHovered ? 0.2 : 0.06})`;
        ctx.lineWidth = 1;
        ctx.stroke();

        // Label on hover
        if (isHovered) {
          ctx.font = "500 11px 'JetBrains Mono', monospace";
          ctx.fillStyle = "rgba(255, 255, 255, 0.87)";
          ctx.textAlign = "center";
          ctx.fillText(node.id, node.x, node.y - radius - 10);
        }
      }

      animFrameRef.current = requestAnimationFrame(render);
    };

    sim.on("tick", () => {});
    animFrameRef.current = requestAnimationFrame(render);

    // Continuously render for smooth animation
    const interval = setInterval(() => {
      sim.alpha(0.1).restart();
    }, 5000);

    return () => {
      cancelAnimationFrame(animFrameRef.current);
      clearInterval(interval);
      sim.stop();
    };
  }, [devices, edges, loading, resizeCanvas]);

  // Mouse interactions
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const getNodeAtPoint = (mx: number, my: number): Node | null => {
      const rect = canvas.getBoundingClientRect();
      const x = mx - rect.left;
      const y = my - rect.top;

      for (const node of nodesRef.current) {
        if (!node.x || !node.y) continue;
        const dx = node.x - x;
        const dy = node.y - y;
        const r = Math.max(6, Math.min(16, 6 + Math.log2(node.totalPackets + 1)));
        if (dx * dx + dy * dy < (r + 5) * (r + 5)) {
          return node;
        }
      }
      return null;
    };

    const handleMouseMove = (e: MouseEvent) => {
      const node = getNodeAtPoint(e.clientX, e.clientY);
      hoveredRef.current = node?.id ?? null;
      canvas.style.cursor = node ? "pointer" : "default";
    };

    const handleClick = (e: MouseEvent) => {
      const node = getNodeAtPoint(e.clientX, e.clientY);
      if (node && onDeviceClick) {
        onDeviceClick(node.id);
      }
    };

    canvas.addEventListener("mousemove", handleMouseMove);
    canvas.addEventListener("click", handleClick);

    const resizeObserver = new ResizeObserver(() => resizeCanvas());
    resizeObserver.observe(container);

    return () => {
      canvas.removeEventListener("mousemove", handleMouseMove);
      canvas.removeEventListener("click", handleClick);
      resizeObserver.disconnect();
    };
  }, [onDeviceClick, resizeCanvas]);

  if (loading || devices.length === 0) {
    return <GraphSkeleton />;
  }

  return (
    <div ref={containerRef} style={styles.container}>
      <canvas ref={canvasRef} style={styles.canvas} />

      {/* Overlay info */}
      <div style={styles.overlay}>
        <span className="caption">
          <span style={{ color: "var(--mint)" }}>●</span>{" "}
          {devices.filter((d) => d.status === "normal").length} ACTIVE
        </span>
        <span className="caption" style={{ marginLeft: "16px" }}>
          <span style={{ color: "var(--coral)" }}>●</span>{" "}
          {devices.filter((d) => d.status === "anomaly").length} ANOMALIES
        </span>
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    position: "relative",
    width: "100%",
    height: "100%",
    minHeight: "400px",
    borderRadius: "20px",
    overflow: "hidden",
    background: "var(--surface-1)",
    border: "1px solid var(--border-glass)",
  },
  canvas: {
    display: "block",
    width: "100%",
    height: "100%",
  },
  overlay: {
    position: "absolute",
    top: "16px",
    left: "20px",
    display: "flex",
    alignItems: "center",
  },
};

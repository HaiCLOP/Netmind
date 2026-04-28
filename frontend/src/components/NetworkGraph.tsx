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
  anomalyScore: number;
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
  const timeRef = useRef<number>(0);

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
    const PADDING = 40; // Keep nodes this far from edges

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
        anomalyScore: d.anomaly_score ?? 0,
        x: existing?.x ?? width / 2 + (Math.random() - 0.5) * Math.min(200, width * 0.4),
        y: existing?.y ?? height / 2 + (Math.random() - 0.5) * Math.min(200, height * 0.4),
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

    // Scale forces based on node count — less repulsion for dense graphs
    const nodeCount = nodes.length;
    const chargeStrength = Math.max(-150, -300 + nodeCount * 3);
    const linkDistance = Math.max(60, 120 - nodeCount * 1.5);

    const sim = d3
      .forceSimulation<Node>(nodes)
      .force(
        "link",
        d3.forceLink<Node, Link>(links).id((d) => d.id).distance(linkDistance).strength(0.4)
      )
      .force("charge", d3.forceManyBody().strength(chargeStrength))
      .force("center", d3.forceCenter(width / 2, height / 2).strength(0.1))
      .force("collision", d3.forceCollide().radius(25))
      // Soft boundary forces to keep nodes inside the canvas
      .force("boundX", d3.forceX(width / 2).strength(0.05))
      .force("boundY", d3.forceY(height / 2).strength(0.05))
      .alphaDecay(0.03)
      .velocityDecay(0.5);

    // Clamp positions on every tick so nothing escapes
    sim.on("tick", () => {
      for (const node of nodes) {
        if (node.x !== undefined) node.x = Math.max(PADDING, Math.min(width - PADDING, node.x));
        if (node.y !== undefined) node.y = Math.max(PADDING, Math.min(height - PADDING, node.y));
      }
    });

    simulationRef.current = sim;

    // Render loop with animation time
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const render = () => {
      timeRef.current += 0.016; // ~60fps
      const t = timeRef.current;

      ctx.clearRect(0, 0, width, height);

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
        const isAnomaly = node.status === "anomaly";
        const color = STATUS_COLORS[node.status] || STATUS_COLORS.normal;
        const baseRadius = Math.max(6, Math.min(16, 6 + Math.log2(node.totalPackets + 1)));
        const radius = isHovered ? baseRadius + 3 : baseRadius;

        // Pulsing glow for anomaly nodes
        if (isAnomaly) {
          const pulsePhase = Math.sin(t * 3) * 0.5 + 0.5; // 0-1 oscillation
          const pulseRadius = radius * (3 + pulsePhase * 2);
          const glow = ctx.createRadialGradient(
            node.x, node.y, 0,
            node.x, node.y, pulseRadius
          );
          glow.addColorStop(0, `rgba(248, 113, 113, ${0.15 + pulsePhase * 0.1})`);
          glow.addColorStop(0.5, `rgba(248, 113, 113, ${0.05 + pulsePhase * 0.05})`);
          glow.addColorStop(1, "transparent");
          ctx.fillStyle = glow;
          ctx.fillRect(
            node.x - pulseRadius, node.y - pulseRadius,
            pulseRadius * 2, pulseRadius * 2
          );

          // Outer pulse ring
          const ringRadius = radius + 4 + pulsePhase * 8;
          ctx.beginPath();
          ctx.arc(node.x, node.y, ringRadius, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(248, 113, 113, ${0.3 * (1 - pulsePhase)})`;
          ctx.lineWidth = 1;
          ctx.stroke();
        } else {
          // Normal glow
          const glowRadius = radius * 3;
          const glow = ctx.createRadialGradient(
            node.x, node.y, 0,
            node.x, node.y, glowRadius
          );
          glow.addColorStop(0, `${color}15`);
          glow.addColorStop(1, "transparent");
          ctx.fillStyle = glow;
          ctx.fillRect(
            node.x - glowRadius, node.y - glowRadius,
            glowRadius * 2, glowRadius * 2
          );
        }

        // Node circle
        ctx.beginPath();
        ctx.arc(node.x, node.y, radius, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.globalAlpha = isHovered ? 1 : isAnomaly ? 0.9 : 0.85;
        ctx.fill();
        ctx.globalAlpha = 1;

        // Node border
        ctx.beginPath();
        ctx.arc(node.x, node.y, radius + 1, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(255, 255, 255, ${isHovered ? 0.3 : 0.06})`;
        ctx.lineWidth = 1;
        ctx.stroke();

        // Label on hover — now includes anomaly score
        if (isHovered) {
          ctx.font = "500 11px 'JetBrains Mono', monospace";
          ctx.fillStyle = "rgba(255, 255, 255, 0.9)";
          ctx.textAlign = "center";
          ctx.fillText(node.id, node.x, node.y - radius - 16);

          // Show ML score and confidence
          ctx.font = "400 9px 'JetBrains Mono', monospace";
          ctx.fillStyle = isAnomaly ? "#F87171" : "#888";
          const scoreText = `ML: ${(node.anomalyScore * 100).toFixed(0)}% | Conf: ${node.confidence.toFixed(0)}%`;
          ctx.fillText(scoreText, node.x, node.y - radius - 6);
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
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    position: "relative",
    width: "100%",
    height: "100%",
    minHeight: "400px",
    overflow: "hidden",
    background: "transparent",
  },
  canvas: {
    display: "block",
    width: "100%",
    height: "100%",
  },
};

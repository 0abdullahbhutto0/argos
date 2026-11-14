"use client";

import {
  useState,
  useRef,
  useCallback,
  useMemo,
  useEffect,
  useId,
} from "react";
import {
  Maximize2,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Network,
  GripHorizontal,
  Search,
  X,
  ArrowUpRight,
  ArrowDownLeft,
  ChevronRight,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { DependencyNode, DependencyEdge } from "@/lib/types";
import { DependencyGraphProps } from "./types";
import { useTheme } from "next-themes";

interface PositionedNode extends DependencyNode {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

interface CanvasState {
  panX: number;
  panY: number;
  zoom: number;
}

interface GroupStyle {
  bg: string;
  border: string;
  textDark: string;
  textLight: string;
}

const GROUP_STYLES: Record<string, GroupStyle> = {
  page: {
    bg: "#8b5cf61f",
    border: "#8b5cf6",
    textDark: "#a78bfa",
    textLight: "#6d28d9",
  },
  component: {
    bg: "#3b82f61f",
    border: "#3b82f6",
    textDark: "#60a5fa",
    textLight: "#1d4ed8",
  },
  api: {
    bg: "#10b9811f",
    border: "#10b981",
    textDark: "#34d399",
    textLight: "#047857",
  },
  middleware: {
    bg: "#a855f71f",
    border: "#a855f7",
    textDark: "#c084fc",
    textLight: "#7e22ce",
  },
  hook: {
    bg: "#f59e0b1f",
    border: "#f59e0b",
    textDark: "#fbbf24",
    textLight: "#b45309",
  },
  context: {
    bg: "#14b8a61f",
    border: "#14b8a6",
    textDark: "#2dd4bf",
    textLight: "#0f766e",
  },
  store: {
    bg: "#f973161f",
    border: "#f97316",
    textDark: "#fb923c",
    textLight: "#c2410c",
  },
  service: {
    bg: "#6366f11f",
    border: "#6366f1",
    textDark: "#818cf8",
    textLight: "#4338ca",
  },
  lib: {
    bg: "#ec48991f",
    border: "#ec4899",
    textDark: "#f472b6",
    textLight: "#be185d",
  },
  model: {
    bg: "#84cc161f",
    border: "#84cc16",
    textDark: "#a3e635",
    textLight: "#4d7c0f",
  },
  util: {
    bg: "#06b6d41f",
    border: "#06b6d4",
    textDark: "#22d3ee",
    textLight: "#0e7490",
  },
  utils: {
    bg: "#06b6d41f",
    border: "#06b6d4",
    textDark: "#22d3ee",
    textLight: "#0e7490",
  },
  config: {
    bg: "#64748b1f",
    border: "#64748b",
    textDark: "#94a3b8",
    textLight: "#475569",
  },
  test: {
    bg: "#f43f5e1f",
    border: "#f43f5e",
    textDark: "#fb7185",
    textLight: "#be123c",
  },
  default: {
    bg: "#71717a1f",
    border: "#71717a",
    textDark: "#a1a1aa",
    textLight: "#52525b",
  },
};

const SEMANTIC_COLORS = {
  outbound: "#3b82f6",
  outboundLight: "#60a5fa",
  outboundTextLight: "#2563eb",
  inbound: "#10b981",
  inboundLight: "#34d399",
  inboundTextLight: "#059669",
  mutual: "#8b5cf6",
  mutualLight: "#a78bfa",
  mutualTextLight: "#6d28d9",
};

function getGroupStyle(group: string): GroupStyle {
  return GROUP_STYLES[group.toLowerCase()] || GROUP_STYLES.default;
}

const NODE_WIDTH = 168;
const NODE_HEIGHT = 46;
const NODE_GAP = 28;

function forceDirectedLayout(
  nodes: DependencyNode[],
  edges: DependencyEdge[],
  width: number,
  height: number,
): { nodes: PositionedNode[]; width: number; height: number; initialZoom: number } {
  if (nodes.length === 0) {
    return { nodes: [], width, height, initialZoom: 1 };
  }

  const inDeg = new Map<string, number>();
  const outDeg = new Map<string, number>();
  for (const node of nodes) {
    inDeg.set(node.id, 0);
    outDeg.set(node.id, 0);
  }
  for (const edge of edges) {
    if (edge.from === edge.to) continue;
    outDeg.set(edge.from, (outDeg.get(edge.from) || 0) + 1);
    inDeg.set(edge.to, (inDeg.get(edge.to) || 0) + 1);
  }

  // Initialize positions in a 2D golden-angle spiral so nodes fill both axes evenly
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  const spread = Math.min(width, height) * 0.12;

  const positioned: PositionedNode[] = nodes.map((node, i) => {
    const r = spread * Math.sqrt(i + 1);
    const theta = i * goldenAngle;
    return {
      ...node,
      x: width / 2 + r * Math.cos(theta) * 1.3,
      y: height / 2 + r * Math.sin(theta) * 0.85,
      vx: 0,
      vy: 0,
    };
  });

  const nodeMap = new Map(positioned.map((n) => [n.id, n]));
  const iterations = 300;
  const idealEdgeLength = NODE_WIDTH + 56;

  for (let iter = 0; iter < iterations; iter++) {
    const temp = 1 - iter / iterations;

    // Pairwise repulsion
    for (let i = 0; i < positioned.length; i++) {
      for (let j = i + 1; j < positioned.length; j++) {
        const a = positioned[i];
        const b = positioned[j];
        const dx = a.x - b.x;
        const dy = a.y - b.y;
        const dist = Math.max(Math.hypot(dx, dy), 24);
        const force = (9000 * temp) / (dist * dist);
        a.vx += (dx / dist) * force;
        a.vy += (dy / dist) * force;
        b.vx -= (dx / dist) * force;
        b.vy -= (dy / dist) * force;
      }
    }

    // Spring attraction along edges
    for (const edge of edges) {
      const source = nodeMap.get(edge.from);
      const target = nodeMap.get(edge.to);
      if (!source || !target || source.id === target.id) continue;
      const dx = target.x - source.x;
      const dy = target.y - source.y;
      const dist = Math.max(Math.hypot(dx, dy), 1);
      const force = (dist - idealEdgeLength) * 0.0032 * temp;
      source.vx += (dx / dist) * force;
      source.vy += (dy / dist) * force;
      target.vx -= (dx / dist) * force;
      target.vy -= (dy / dist) * force;
    }

    // Balanced 2D center gravity with gentle topological depth bias
    for (const node of positioned) {
      const inCount = inDeg.get(node.id) || 0;
      const outCount = outDeg.get(node.id) || 0;
      let targetY = height * 0.5;
      if (outCount > 0 && inCount === 0) targetY = height * 0.36;
      else if (inCount > 0 && outCount === 0) targetY = height * 0.64;

      node.vx = (node.vx + (width / 2 - node.x) * 0.012 * temp) * 0.75;
      node.vy = (node.vy + (targetY - node.y) * 0.012 * temp) * 0.75;
      node.x += node.vx;
      node.y += node.vy;
    }

    // Rectangular card collision resolution
    for (let i = 0; i < positioned.length; i++) {
      for (let j = i + 1; j < positioned.length; j++) {
        const a = positioned[i];
        const b = positioned[j];
        const dx = a.x - b.x;
        const dy = a.y - b.y;
        const overlapX = NODE_WIDTH + NODE_GAP - Math.abs(dx);
        const overlapY = NODE_HEIGHT + NODE_GAP - Math.abs(dy);
        if (overlapX <= 0 || overlapY <= 0) continue;

        if (overlapX / (NODE_WIDTH + NODE_GAP) < overlapY / (NODE_HEIGHT + NODE_GAP)) {
          const shift = ((overlapX + 0.5) / 2) * (dx >= 0 ? 1 : -1);
          a.x += shift;
          b.x -= shift;
        } else {
          const shift = ((overlapY + 0.5) / 2) * (dy >= 0 ? 1 : -1);
          a.y += shift;
          b.y -= shift;
        }
      }
    }
  }

  // Center node bounding box around (width / 2, height / 2)
  const minX = Math.min(...positioned.map((n) => n.x));
  const maxX = Math.max(...positioned.map((n) => n.x));
  const minY = Math.min(...positioned.map((n) => n.y));
  const maxY = Math.max(...positioned.map((n) => n.y));
  const offsetX = width / 2 - (minX + maxX) / 2;
  const offsetY = height / 2 - (minY + maxY) / 2;

  for (const node of positioned) {
    node.x += offsetX;
    node.y += offsetY;
  }

  const spanX = maxX - minX + NODE_WIDTH + 120;
  const spanY = maxY - minY + NODE_HEIGHT + 130;
  const initialZoom = Math.min(1, Math.max(0.6, Math.min(width / spanX, height / spanY)));

  return { nodes: positioned, width, height, initialZoom };
}

interface EdgeGeometry {
  path: string;
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  labelX: number;
  labelY: number;
}

function getEdgeGeometry(
  source: PositionedNode,
  target: PositionedNode,
  allEdges: DependencyEdge[],
  currentIdx: number,
): EdgeGeometry {
  if (source.id === target.id) {
    const x = source.x + NODE_WIDTH / 2;
    const y = source.y;
    const startX = x;
    const startY = y - 10;
    const endX = x + 3;
    const endY = y + 10;
    const path = `M ${startX} ${startY} C ${x + 54} ${y - 54}, ${x + 54} ${y + 54}, ${endX} ${endY}`;
    return {
      path,
      startX,
      startY,
      endX,
      endY,
      labelX: x + 40,
      labelY: y,
    };
  }

  const dx = target.x - source.x;
  const dy = target.y - source.y;
  const dist = Math.max(Math.hypot(dx, dy), 1);

  const halfWStart = NODE_WIDTH / 2;
  const halfHStart = NODE_HEIGHT / 2;
  const tStart = Math.min(
    Math.abs(dx) > 0.001 ? halfWStart / Math.abs(dx) : Infinity,
    Math.abs(dy) > 0.001 ? halfHStart / Math.abs(dy) : Infinity,
    0.45,
  );

  const halfWEnd = NODE_WIDTH / 2 + 4;
  const halfHEnd = NODE_HEIGHT / 2 + 4;
  const tEnd = Math.min(
    Math.abs(dx) > 0.001 ? halfWEnd / Math.abs(dx) : Infinity,
    Math.abs(dy) > 0.001 ? halfHEnd / Math.abs(dy) : Infinity,
    0.45,
  );

  const startX = source.x + dx * tStart;
  const startY = source.y + dy * tStart;
  const endX = target.x - dx * tEnd;
  const endY = target.y - dy * tEnd;

  const hasReverse = allEdges.some(
    (e, i) => i !== currentIdx && e.from === target.id && e.to === source.id,
  );

  let sameDirRank = 0;
  for (let i = 0; i < currentIdx; i++) {
    if (allEdges[i].from === source.id && allEdges[i].to === target.id) {
      sameDirRank += 1;
    }
  }

  const ux = -dy / dist;
  const uy = dx / dist;

  let curveOffset: number;
  if (hasReverse) {
    curveOffset = 32 + sameDirRank * 16;
  } else {
    const baseArc = Math.min(24, Math.max(10, dist * 0.07));
    const sign = dx + dy * 0.5 >= 0 ? 1 : -1;
    curveOffset = sign * baseArc + sameDirRank * 16 * sign;
  }

  const midX = (startX + endX) / 2;
  const midY = (startY + endY) / 2;
  const cx = midX + ux * curveOffset;
  const cy = midY + uy * curveOffset;

  const labelX = 0.25 * startX + 0.5 * cx + 0.25 * endX;
  const labelY = 0.25 * startY + 0.5 * cy + 0.25 * endY;

  return {
    path: `M ${startX} ${startY} Q ${cx} ${cy} ${endX} ${endY}`,
    startX,
    startY,
    endX,
    endY,
    labelX,
    labelY,
  };
}

export function Graph2DCanvas({
  nodes,
  edges,
  width = 900,
  height = 500,
  className,
  selectedId: externalSelectedId,
  onSelectNode: externalOnSelectNode,
}: {
  nodes: DependencyNode[];
  edges: DependencyEdge[];
  width?: number;
  height?: number;
  className?: string;
  selectedId?: string | null;
  onSelectNode?: (id: string | null) => void;
}) {
  const rawUid = useId();
  const uid = rawUid.replace(/:/g, "");

  const svgRef = useRef<SVGSVGElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const layout = useMemo(
    () => forceDirectedLayout(nodes, edges, width, height),
    [nodes, edges, width, height],
  );
  const positioned = layout.nodes;

  const getFittedCanvas = useCallback(
    (zoomValue: number): CanvasState => ({
      zoom: zoomValue,
      panX: (width * (1 - zoomValue)) / 2,
      panY: (height * (1 - zoomValue)) / 2,
    }),
    [width, height],
  );

  const [canvas, setCanvas] = useState<CanvasState>(() =>
    getFittedCanvas(layout.initialZoom),
  );
  const [dragging, setDragging] = useState<string | null>(null);
  const [panning, setPanning] = useState(false);
  const [panStart, setPanStart] = useState({ x: 0, y: 0 });
  const [internalSelected, setInternalSelected] = useState<string | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [activeGroupFilter, setActiveGroupFilter] = useState<string | null>(null);

  const nodeDragMetaRef = useRef<{
    id: string;
    startClientX: number;
    startClientY: number;
    moved: boolean;
  } | null>(null);
  const canvasPanMetaRef = useRef<{
    startClientX: number;
    startClientY: number;
    moved: boolean;
  } | null>(null);

  const selected = externalSelectedId !== undefined ? externalSelectedId : internalSelected;
  const setSelected = useCallback(
    (valOrFn: React.SetStateAction<string | null>) => {
      const nextVal = typeof valOrFn === "function" ? valOrFn(selected) : valOrFn;
      if (externalOnSelectNode) externalOnSelectNode(nextVal);
      setInternalSelected(nextVal);
    },
    [selected, externalOnSelectNode],
  );

  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === "dark";

  const initialPositions = useMemo(
    () => new Map(positioned.map((n) => [n.id, { x: n.x, y: n.y }])),
    [positioned],
  );

  const [dragOverrides, setDragOverrides] = useState<Map<string, { x: number; y: number }>>(
    new Map(),
  );

  const nodeMap = useMemo(
    () => new Map(positioned.map((n) => [n.id, n])),
    [positioned],
  );

  const getPos = useCallback(
    (id: string) => dragOverrides.get(id) || initialPositions.get(id) || { x: 0, y: 0 },
    [dragOverrides, initialPositions],
  );

  // Precompute inbound/outbound degree counts for every node
  const nodeDegrees = useMemo(() => {
    const map = new Map<string, { inbound: number; outbound: number }>();
    for (const n of nodes) {
      map.set(n.id, { inbound: 0, outbound: 0 });
    }
    for (const e of edges) {
      const src = map.get(e.from);
      if (src) src.outbound += 1;
      const dst = map.get(e.to);
      if (dst) dst.inbound += 1;
    }
    return map;
  }, [nodes, edges]);

  // Focus & neighbor sets
  const focusId = hovered || selected;

  const { outboundNeighbors, inboundNeighbors, connectedToFocus, activeEdgeCount } = useMemo(() => {
    const outbound = new Set<string>();
    const inbound = new Set<string>();
    const all = new Set<string>();
    let count = 0;

    if (focusId) {
      for (const e of edges) {
        if (e.from === focusId) {
          outbound.add(e.to);
          all.add(e.to);
          count += 1;
        }
        if (e.to === focusId) {
          inbound.add(e.from);
          all.add(e.from);
          count += 1;
        }
      }
    }

    return {
      outboundNeighbors: outbound,
      inboundNeighbors: inbound,
      connectedToFocus: all,
      activeEdgeCount: count,
    };
  }, [focusId, edges]);

  // Search & group filtering
  const normalizedQuery = searchQuery.trim().toLowerCase();
  const hasFilter = Boolean(activeGroupFilter || normalizedQuery);

  const matchingNodeIds = useMemo(() => {
    const matched = new Set<string>();
    for (const n of positioned) {
      const groupMatch =
        !activeGroupFilter || n.group.toLowerCase() === activeGroupFilter.toLowerCase();
      const queryMatch =
        !normalizedQuery ||
        n.label.toLowerCase().includes(normalizedQuery) ||
        n.group.toLowerCase().includes(normalizedQuery) ||
        (n.description?.toLowerCase().includes(normalizedQuery) ?? false);
      if (groupMatch && queryMatch) {
        matched.add(n.id);
      }
    }
    return matched;
  }, [positioned, activeGroupFilter, normalizedQuery]);

  const searchMatches = useMemo(() => {
    if (!normalizedQuery) return [];
    return positioned.filter((n) => matchingNodeIds.has(n.id));
  }, [positioned, normalizedQuery, matchingNodeIds]);

  const getCanvasPoint = useCallback((clientX: number, clientY: number) => {
    const svg = svgRef.current!;
    const point = svg.createSVGPoint();
    point.x = clientX;
    point.y = clientY;
    const ctm = svg.getScreenCTM();
    if (!ctm) return { x: clientX, y: clientY };
    return point.matrixTransform(ctm.inverse());
  }, []);

  const panToNode = useCallback(
    (nodeId: string) => {
      const pos = getPos(nodeId);
      setCanvas((prev) => {
        const nextZoom = prev.zoom < 0.85 ? 1 : prev.zoom;
        const targetCenterX = width * 0.40;
        const targetCenterY = height * 0.50;
        return {
          zoom: nextZoom,
          panX: targetCenterX - pos.x * nextZoom,
          panY: targetCenterY - pos.y * nextZoom,
        };
      });
    },
    [getPos, width, height],
  );

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (document.activeElement === searchInputRef.current && searchQuery) {
          setSearchQuery("");
        } else {
          setSelected(null);
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [searchQuery, setSelected]);

  const handleMouseDown = useCallback(
    (e: React.MouseEvent) => {
      if ((e.target as HTMLElement).closest("[data-node-id]")) return;
      const point = getCanvasPoint(e.clientX, e.clientY);
      setPanning(true);
      setPanStart({ x: point.x - canvas.panX, y: point.y - canvas.panY });
      canvasPanMetaRef.current = {
        startClientX: e.clientX,
        startClientY: e.clientY,
        moved: false,
      };
    },
    [canvas.panX, canvas.panY, getCanvasPoint],
  );

  const handleMouseMove = useCallback(
    (e: React.MouseEvent) => {
      if (!panning && !dragging) return;
      const point = getCanvasPoint(e.clientX, e.clientY);
      if (panning) {
        if (
          canvasPanMetaRef.current &&
          Math.hypot(
            e.clientX - canvasPanMetaRef.current.startClientX,
            e.clientY - canvasPanMetaRef.current.startClientY,
          ) > 4
        ) {
          canvasPanMetaRef.current.moved = true;
        }
        setCanvas((prev) => ({
          ...prev,
          panX: point.x - panStart.x,
          panY: point.y - panStart.y,
        }));
      }
      if (dragging) {
        if (
          nodeDragMetaRef.current &&
          nodeDragMetaRef.current.id === dragging &&
          Math.hypot(
            e.clientX - nodeDragMetaRef.current.startClientX,
            e.clientY - nodeDragMetaRef.current.startClientY,
          ) > 4
        ) {
          nodeDragMetaRef.current.moved = true;
        }
        const x = (point.x - canvas.panX) / canvas.zoom;
        const y = (point.y - canvas.panY) / canvas.zoom;
        setDragOverrides((prev) => {
          const next = new Map(prev);
          next.set(dragging, { x, y });
          return next;
        });
      }
    },
    [panning, panStart, dragging, canvas.panX, canvas.panY, canvas.zoom, getCanvasPoint],
  );

  const cancelInteraction = useCallback(() => {
    setPanning(false);
    setDragging(null);
    canvasPanMetaRef.current = null;
  }, []);

  const handleMouseUp = useCallback(() => {
    if (panning && canvasPanMetaRef.current && !canvasPanMetaRef.current.moved) {
      setSelected(null);
    }
    cancelInteraction();
  }, [panning, setSelected, cancelInteraction]);

  const zoomAt = useCallback((factor: number, x: number, y: number) => {
    setCanvas((prev) => {
      const zoom = Math.max(0.2, Math.min(3, prev.zoom * factor));
      const ratio = zoom / prev.zoom;
      return {
        zoom,
        panX: x - (x - prev.panX) * ratio,
        panY: y - (y - prev.panY) * ratio,
      };
    });
  }, []);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      const point = getCanvasPoint(e.clientX, e.clientY);
      zoomAt(e.deltaY > 0 ? 0.9 : 1.1, point.x, point.y);
    };
    svg.addEventListener("wheel", handleWheel, { passive: false });
    return () => svg.removeEventListener("wheel", handleWheel);
  }, [getCanvasPoint, zoomAt]);

  const resetView = useCallback(() => {
    setCanvas(getFittedCanvas(layout.initialZoom));
    setDragOverrides(new Map());
    setSelected(null);
    setActiveGroupFilter(null);
    setSearchQuery("");
  }, [getFittedCanvas, layout.initialZoom, setSelected]);

  const zoomIn = useCallback(() => {
    zoomAt(1.25, width / 2, height / 2);
  }, [zoomAt, width, height]);

  const zoomOut = useCallback(() => {
    zoomAt(0.8, width / 2, height / 2);
  }, [zoomAt, width, height]);

  const nodeW = NODE_WIDTH;
  const nodeH = NODE_HEIGHT;
  const nodeR = 8;

  const activeGroups = useMemo(() => {
    return Array.from(new Set(nodes.map((n) => n.group))).sort((a, b) =>
      a.localeCompare(b),
    );
  }, [nodes]);

  const orderedEdges = useMemo(() => {
    const prepared = edges
      .map((edge, idx) => ({ edge, idx }))
      .filter(({ edge }) => nodeMap.has(edge.from) && nodeMap.has(edge.to));

    if (!focusId) return prepared;

    return prepared.sort((a, b) => {
      const aActive = focusId === a.edge.from || focusId === a.edge.to ? 1 : 0;
      const bActive = focusId === b.edge.from || focusId === b.edge.to ? 1 : 0;
      return aActive - bActive;
    });
  }, [edges, nodeMap, focusId]);

  const handleSelectInspectorNode = useCallback(
    (targetId: string) => {
      setSelected(targetId);
      panToNode(targetId);
    },
    [setSelected, panToNode],
  );

  const gridSize = Math.max(12, Math.round(22 * canvas.zoom));

  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-lg bg-card/30 border border-border/50",
        className,
      )}
    >
      {/* Full-Bleed CSS Dot-Matrix Canvas */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          backgroundImage: `radial-gradient(${
            isDark ? "rgba(255, 255, 255, 0.12)" : "rgba(15, 23, 42, 0.12)"
          } 1px, transparent 1px)`,
          backgroundSize: `${gridSize}px ${gridSize}px`,
          backgroundPosition: `${canvas.panX}px ${canvas.panY}px`,
        }}
      />

      {/* Top-Left HUD: Search + Interaction Hint */}
      <div className="absolute top-3 left-3 z-10 flex flex-col gap-1.5 max-w-[230px] sm:max-w-[260px]">
        <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-card/85 backdrop-blur-md border border-border/60 shadow-sm focus-within:border-primary/60 transition-colors">
          <Search className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
          <input
            ref={searchInputRef}
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && searchMatches.length > 0) {
                e.preventDefault();
                handleSelectInspectorNode(searchMatches[0].id);
              }
            }}
            placeholder="Search modules..."
            aria-label="Search modules"
            className="w-full bg-transparent text-xs text-foreground placeholder:text-muted-foreground/60 outline-none min-w-0"
          />
          {normalizedQuery && (
            <>
              <span className="text-[10px] font-mono tabular-nums text-muted-foreground shrink-0">
                {searchMatches.length}
              </span>
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Clear search"
                className="text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </>
          )}
        </div>
        <div className="hidden sm:flex items-center gap-1.5 px-1 text-[10px] text-muted-foreground/60 pointer-events-none select-none">
          <GripHorizontal className="w-3 h-3 shrink-0" />
          <span>Drag canvas · Scroll to zoom · Drag nodes</span>
        </div>
      </div>

      {/* Top-Right HUD: Zoom Controls */}
      <div className="absolute top-3 right-3 z-10 flex items-center gap-0.5 bg-card/85 backdrop-blur-md rounded-lg border border-border/60 p-1 shadow-sm">
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7 cursor-pointer"
          onClick={zoomOut}
          disabled={canvas.zoom <= 0.2}
          title="Zoom out"
          aria-label="Zoom out"
        >
          <ZoomOut className="w-3.5 h-3.5" />
        </Button>
        <span className="text-[11px] font-mono tabular-nums text-muted-foreground min-w-[40px] text-center select-none">
          {Math.round(canvas.zoom * 100)}%
        </span>
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7 cursor-pointer"
          onClick={zoomIn}
          disabled={canvas.zoom >= 3}
          title="Zoom in"
          aria-label="Zoom in"
        >
          <ZoomIn className="w-3.5 h-3.5" />
        </Button>
        <div className="w-px h-4 bg-border/60 mx-0.5" />
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7 cursor-pointer"
          onClick={resetView}
          title="Reset & fit view"
          aria-label="Reset and fit view"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </Button>
      </div>

      {/* Bottom-Left HUD: Single Unified Segmented Bar */}
      <div className="absolute bottom-3 left-3 z-10 max-w-[calc(100%-1.5rem)]">
        <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-card/85 backdrop-blur-md border border-border/60 shadow-sm">
          {activeGroups.map((group) => {
            const style = getGroupStyle(group);
            const isActiveGroup = activeGroupFilter?.toLowerCase() === group.toLowerCase();
            return (
              <button
                key={group}
                type="button"
                onClick={() =>
                  setActiveGroupFilter((prev) =>
                    prev?.toLowerCase() === group.toLowerCase() ? null : group,
                  )
                }
                aria-pressed={isActiveGroup}
                className={cn(
                  "inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[10px] font-mono transition-colors cursor-pointer",
                  isActiveGroup
                    ? "bg-foreground/10 text-foreground font-medium"
                    : activeGroupFilter
                      ? "text-muted-foreground/50 hover:text-foreground"
                      : "text-muted-foreground hover:text-foreground hover:bg-muted/50",
                )}
              >
                <span
                  className="w-1.5 h-1.5 rounded-full shrink-0"
                  style={{ backgroundColor: style.border }}
                />
                {group}
              </button>
            );
          })}

          <div className="w-px h-3.5 bg-border/60 mx-1 shrink-0" />

          <div className="inline-flex items-center gap-2.5 px-1.5 text-[10px] text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-[#3b82f6] shrink-0" />
              <span>↗ Depends on</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-[#10b981] shrink-0" />
              <span>↙ Used by</span>
            </span>
          </div>
        </div>
      </div>

      {/* SVG Canvas */}
      <svg
        ref={svgRef}
        width="100%"
        height="100%"
        viewBox={`0 0 ${width} ${height}`}
        className="relative w-full h-full cursor-grab active:cursor-grabbing select-none block"
        style={{ minHeight: height }}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={cancelInteraction}
      >
        <defs>
          <marker
            id={`${uid}-arrowhead-idle`}
            markerWidth="8"
            markerHeight="6"
            refX="6.5"
            refY="3"
            orient="auto"
          >
            <polygon
              points="0 0.5, 7 3, 0 5.5"
              fill={isDark ? "#52525b" : "#94a3b8"}
            />
          </marker>
          <marker
            id={`${uid}-arrowhead-outbound`}
            markerWidth="8"
            markerHeight="6"
            refX="6.5"
            refY="3"
            orient="auto"
          >
            <polygon points="0 0.5, 7 3, 0 5.5" fill={SEMANTIC_COLORS.outbound} />
          </marker>
          <marker
            id={`${uid}-arrowhead-inbound`}
            markerWidth="8"
            markerHeight="6"
            refX="6.5"
            refY="3"
            orient="auto"
          >
            <polygon points="0 0.5, 7 3, 0 5.5" fill={SEMANTIC_COLORS.inbound} />
          </marker>
        </defs>

        <g transform={`translate(${canvas.panX}, ${canvas.panY}) scale(${canvas.zoom})`}>
          {/* Edges */}
          {orderedEdges.map(({ edge, idx }) => {
            const sourcePos = getPos(edge.from);
            const targetPos = getPos(edge.to);
            const source = nodeMap.get(edge.from);
            const target = nodeMap.get(edge.to);
            if (!source || !target) return null;

            const sourceNode = { ...source, ...sourcePos };
            const targetNode = { ...target, ...targetPos };

            const isOutbound = focusId === edge.from;
            const isInbound = focusId === edge.to;
            const isActive = isOutbound || isInbound;

            const filterMatch =
              !hasFilter ||
              matchingNodeIds.has(edge.from) ||
              matchingNodeIds.has(edge.to);

            let edgeOpacity: number;
            if (focusId) {
              edgeOpacity = isActive ? 0.95 : 0.08;
            } else if (hasFilter) {
              edgeOpacity = filterMatch ? 0.65 : 0.07;
            } else {
              edgeOpacity = 0.36;
            }

            const strokeColor = isOutbound
              ? SEMANTIC_COLORS.outbound
              : isInbound
                ? SEMANTIC_COLORS.inbound
                : isDark
                  ? "#52525b"
                  : "#94a3b8";

            const flowColor = isOutbound
              ? SEMANTIC_COLORS.outboundLight
              : SEMANTIC_COLORS.inboundLight;

            const markerEnd = isOutbound
              ? `url(#${uid}-arrowhead-outbound)`
              : isInbound
                ? `url(#${uid}-arrowhead-inbound)`
                : `url(#${uid}-arrowhead-idle)`;

            const { path, startX, startY, labelX, labelY } = getEdgeGeometry(
              sourceNode,
              targetNode,
              edges,
              idx,
            );

            const showPill = Boolean(isActive && edge.label && activeEdgeCount <= 10);
            const pillLabel = edge.label ? truncateLabel(edge.label, 14) : "";
            const pillWidth = Math.max(42, pillLabel.length * 6.2 + 16);

            return (
              <g key={`edge-${idx}`}>
                <path
                  d={path}
                  fill="none"
                  stroke={strokeColor}
                  strokeWidth={isActive ? 2 : 1.25}
                  strokeDasharray={edge.type === "indirect" ? "4 4" : undefined}
                  markerEnd={markerEnd}
                  opacity={edgeOpacity}
                  vectorEffect="non-scaling-stroke"
                  className="transition-opacity duration-200"
                >
                  <title>{`${source.label} -> ${target.label}${edge.label ? `: ${edge.label}` : ""}`}</title>
                </path>

                {/* Animated directional dash overlay on active edges */}
                {isActive && (
                  <>
                    <path
                      d={path}
                      fill="none"
                      stroke={flowColor}
                      strokeWidth={1.75}
                      strokeDasharray="4 8"
                      strokeLinecap="round"
                      vectorEffect="non-scaling-stroke"
                      className="animate-dep-flow pointer-events-none"
                      opacity={0.95}
                    />
                    <circle
                      cx={startX}
                      cy={startY}
                      r={2.5}
                      fill={strokeColor}
                      className="pointer-events-none"
                    />
                  </>
                )}

                {/* Edge relationship pill */}
                {showPill && (
                  <g
                    transform={`translate(${labelX}, ${labelY})`}
                    className="pointer-events-none select-none"
                  >
                    <rect
                      x={-pillWidth / 2}
                      y={-9.5}
                      width={pillWidth}
                      height={19}
                      rx={9.5}
                      fill={isDark ? "#111215" : "#ffffff"}
                      stroke={strokeColor}
                      strokeWidth={1}
                      opacity={0.96}
                    />
                    <text
                      x={0}
                      y={3.5}
                      textAnchor="middle"
                      fontSize="9"
                      fontWeight="500"
                      fontFamily="var(--font-mono), monospace"
                      fill={
                        isOutbound
                          ? isDark
                            ? SEMANTIC_COLORS.outboundLight
                            : SEMANTIC_COLORS.outboundTextLight
                          : isDark
                            ? SEMANTIC_COLORS.inboundLight
                            : SEMANTIC_COLORS.inboundTextLight
                      }
                    >
                      {pillLabel}
                    </text>
                  </g>
                )}
              </g>
            );
          })}

          {/* Nodes */}
          {positioned.map((node) => {
            const pos = getPos(node.id);
            const style = getGroupStyle(node.group);
            const isSelected = selected === node.id;
            const isHovered = hovered === node.id;
            const isOutNeighbor = outboundNeighbors.has(node.id);
            const isInNeighbor = inboundNeighbors.has(node.id);
            const isMutual = isOutNeighbor && isInNeighbor;
            const isConnected = connectedToFocus.has(node.id);
            const isFilterMatched = matchingNodeIds.has(node.id);

            let nodeOpacity = 1;
            if (focusId) {
              if (focusId === node.id || isConnected) {
                nodeOpacity = 1;
              } else {
                nodeOpacity = hasFilter && isFilterMatched ? 0.3 : 0.14;
              }
            } else if (hasFilter && !isFilterMatched) {
              nodeOpacity = 0.18;
            }

            let cardStroke = isDark ? "#27282d" : "#e4e4e7";
            if (isSelected || isHovered) {
              cardStroke = isDark ? "#e4e4e7" : "#18181b";
            } else if (focusId) {
              if (isMutual) cardStroke = SEMANTIC_COLORS.mutual;
              else if (isOutNeighbor) cardStroke = SEMANTIC_COLORS.outbound;
              else if (isInNeighbor) cardStroke = SEMANTIC_COLORS.inbound;
            } else if (hasFilter && isFilterMatched) {
              cardStroke = style.border;
            }

            const deg = nodeDegrees.get(node.id) || { inbound: 0, outbound: 0 };
            const totalDeg = deg.inbound + deg.outbound;

            let inlineRole: { text: string; fill: string } | null = null;
            if (focusId && focusId !== node.id) {
              if (isMutual) {
                inlineRole = {
                  text: "⇄ both",
                  fill: isDark ? SEMANTIC_COLORS.mutualLight : SEMANTIC_COLORS.mutualTextLight,
                };
              } else if (isOutNeighbor) {
                inlineRole = {
                  text: "→ dep",
                  fill: isDark ? SEMANTIC_COLORS.outboundLight : SEMANTIC_COLORS.outboundTextLight,
                };
              } else if (isInNeighbor) {
                inlineRole = {
                  text: "← user",
                  fill: isDark ? SEMANTIC_COLORS.inboundLight : SEMANTIC_COLORS.inboundTextLight,
                };
              }
            }

            return (
              <g
                key={node.id}
                data-node-id={node.id}
                transform={`translate(${pos.x - nodeW / 2}, ${pos.y - nodeH / 2})`}
                className="cursor-pointer"
                style={{ opacity: nodeOpacity, transition: "opacity 200ms" }}
                role="button"
                tabIndex={0}
                aria-label={`${node.label} (${node.group})`}
                aria-pressed={isSelected}
                onFocus={() => setHovered(node.id)}
                onBlur={() => setHovered(null)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setSelected((prev) => (prev === node.id ? null : node.id));
                  }
                }}
                onMouseDown={(e) => {
                  e.stopPropagation();
                  nodeDragMetaRef.current = {
                    id: node.id,
                    startClientX: e.clientX,
                    startClientY: e.clientY,
                    moved: false,
                  };
                  setDragging(node.id);
                }}
                onMouseEnter={() => setHovered(node.id)}
                onMouseLeave={() => setHovered(null)}
                onClick={(e) => {
                  e.stopPropagation();
                  if (nodeDragMetaRef.current?.moved) return;
                  setSelected((prev) => (prev === node.id ? null : node.id));
                }}
              >
                <title>{`${node.label} (${node.group}) · ↓${deg.inbound} inbound · ↑${deg.outbound} outbound${node.description ? `\n${node.description}` : ""}`}</title>

                {/* Crisp outer ring for selected state */}
                {isSelected && (
                  <rect
                    x={-3}
                    y={-3}
                    width={nodeW + 6}
                    height={nodeH + 6}
                    rx={nodeR + 2}
                    fill="none"
                    stroke={isDark ? "#e4e4e7" : "#18181b"}
                    strokeWidth={1}
                    opacity={0.22}
                  />
                )}

                {/* Sleek Card Surface */}
                <rect
                  width={nodeW}
                  height={nodeH}
                  rx={nodeR}
                  fill={isDark ? "#111215" : "#ffffff"}
                  stroke={cardStroke}
                  strokeWidth={isSelected || isHovered || isConnected ? 1.5 : 1}
                  className="transition-colors duration-150"
                />

                {/* Top inner specular highlight */}
                <line
                  x1={8}
                  y1={1}
                  x2={nodeW - 8}
                  y2={1}
                  stroke={isDark ? "rgba(255,255,255,0.07)" : "rgba(0,0,0,0.03)"}
                  strokeWidth={1}
                />

                {/* Minimalist 5px group micro-dot */}
                <circle
                  cx={14}
                  cy={15.5}
                  r={2.5}
                  fill={style.border}
                  className="pointer-events-none"
                />

                {/* Primary Module Label */}
                <text
                  x={24}
                  y={19}
                  fontSize="11.5"
                  fontWeight="500"
                  fill="var(--foreground)"
                  fontFamily="var(--font-sans), sans-serif"
                  className="pointer-events-none"
                >
                  {truncateLabel(node.label, 19)}
                </text>

                {/* Secondary Row: Lowercase Monospace Group */}
                <text
                  x={24}
                  y={34}
                  fontSize="9.5"
                  fill="var(--muted-foreground)"
                  fontFamily="var(--font-mono), monospace"
                  opacity={0.75}
                  className="pointer-events-none"
                >
                  {node.group.toLowerCase()}
                </text>

                {/* Secondary Row Right: Inline Role or Subtle Degree Count */}
                {inlineRole ? (
                  <text
                    x={nodeW - 12}
                    y={34}
                    textAnchor="end"
                    fontSize="9.5"
                    fontWeight="600"
                    fill={inlineRole.fill}
                    fontFamily="var(--font-mono), monospace"
                    className="pointer-events-none"
                  >
                    {inlineRole.text}
                  </text>
                ) : (
                  totalDeg > 0 && (
                    <text
                      x={nodeW - 12}
                      y={34}
                      textAnchor="end"
                      fontSize="9.5"
                      fill="var(--muted-foreground)"
                      fontFamily="var(--font-mono), monospace"
                      opacity={0.65}
                      className="pointer-events-none"
                    >
                      {totalDeg}
                    </text>
                  )
                )}
              </g>
            );
          })}
        </g>
      </svg>

      {/* Right-Side Traversable Node Inspector Panel */}
      {selected &&
        (() => {
          const node = nodeMap.get(selected);
          if (!node) return null;

          const outbound = edges.filter((e) => e.from === selected && nodeMap.has(e.to));
          const inbound = edges.filter((e) => e.to === selected && nodeMap.has(e.from));
          const style = getGroupStyle(node.group);

          return (
            <div className="absolute top-14 right-3 bottom-3 z-20 w-72 sm:w-80 pointer-events-none flex flex-col justify-end sm:justify-start">
              <div className="pointer-events-auto max-h-full flex flex-col bg-card/95 backdrop-blur-md rounded-xl border border-border/70 shadow-xl overflow-hidden">
                <div className="p-3.5 border-b border-border/60 shrink-0">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: style.border }}
                      />
                      <span className="text-sm font-semibold text-foreground truncate">
                        {node.label}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelected(null)}
                      aria-label="Close inspector"
                      className="p-1 -m-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors cursor-pointer shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="mt-1.5 flex items-center gap-2">
                    <span
                      className="inline-flex items-center text-[10px] font-mono font-medium px-1.5 py-0.5 rounded border"
                      style={{
                        backgroundColor: style.bg,
                        borderColor: style.border,
                        color: isDark ? style.textDark : style.textLight,
                      }}
                    >
                      {node.group}
                    </span>
                    <span className="text-[11px] font-mono text-muted-foreground tabular-nums">
                      {outbound.length} outbound · {inbound.length} inbound
                    </span>
                  </div>
                  {node.description && (
                    <p className="mt-2 text-xs text-muted-foreground leading-relaxed">
                      {node.description}
                    </p>
                  )}
                </div>

                <div className="overflow-y-auto p-3 space-y-3.5">
                  <InspectorEdgeList
                    title={`Depends On (${outbound.length})`}
                    subtitle="Imports / uses"
                    accentColor={SEMANTIC_COLORS.outbound}
                    direction="outbound"
                    items={outbound.map((edge) => ({
                      edge,
                      peer: nodeMap.get(edge.to)!,
                    }))}
                    onSelect={handleSelectInspectorNode}
                  />
                  <InspectorEdgeList
                    title={`Used By (${inbound.length})`}
                    subtitle="Imported by"
                    accentColor={SEMANTIC_COLORS.inbound}
                    direction="inbound"
                    items={inbound.map((edge) => ({
                      edge,
                      peer: nodeMap.get(edge.from)!,
                    }))}
                    onSelect={handleSelectInspectorNode}
                  />
                </div>
              </div>
            </div>
          );
        })()}
    </div>
  );
}

function InspectorEdgeList({
  title,
  subtitle,
  accentColor,
  direction,
  items,
  onSelect,
}: {
  title: string;
  subtitle: string;
  accentColor: string;
  direction: "outbound" | "inbound";
  items: { edge: DependencyEdge; peer: PositionedNode }[];
  onSelect: (id: string) => void;
}) {
  const Icon = direction === "outbound" ? ArrowUpRight : ArrowDownLeft;

  return (
    <div>
      <div className="flex items-center justify-between mb-1.5">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-foreground">
          <span
            className="w-1.5 h-1.5 rounded-full"
            style={{ backgroundColor: accentColor }}
          />
          <Icon className="w-3 h-3" style={{ color: accentColor }} />
          {title}
        </span>
        <span className="text-[10px] text-muted-foreground/75">{subtitle}</span>
      </div>
      {items.length === 0 ? (
        <p className="text-[11px] text-muted-foreground/60 px-2 py-1">None</p>
      ) : (
        <div className="space-y-1">
          {items.map(({ edge, peer }, idx) => {
            const peerStyle = getGroupStyle(peer.group);
            return (
              <button
                key={`${direction}-${peer.id}-${idx}`}
                type="button"
                onClick={() => onSelect(peer.id)}
                className={cn(
                  "w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg bg-muted/40 hover:bg-muted/80 border border-border/40 text-left transition-colors group cursor-pointer",
                  direction === "outbound"
                    ? "hover:border-[#3b82f6]/50"
                    : "hover:border-[#10b981]/50",
                )}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-1.5 h-1.5 rounded-full shrink-0"
                    style={{ backgroundColor: peerStyle.border }}
                  />
                  <span className="text-xs font-medium text-foreground truncate">
                    {peer.label}
                  </span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {edge.label && (
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-background/80 border border-border/50 text-muted-foreground">
                      {edge.label}
                    </span>
                  )}
                  {edge.type === "indirect" && (
                    <span className="text-[9px] font-mono px-1 py-0.5 rounded bg-background/60 border border-dashed border-border/60 text-muted-foreground">
                      indirect
                    </span>
                  )}
                  <ChevronRight className="w-3 h-3 text-muted-foreground group-hover:text-foreground transition-colors" />
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function truncateLabel(label: string, max: number): string {
  if (label.length <= max) return label;
  const name = label.split("/").pop() || label;
  if (name.length <= max) return name;
  return name.slice(0, max - 1) + "…";
}

// --- Main Export ---------------------------------------------------------

export function DependencyGraph({ nodes, edges }: DependencyGraphProps) {
  const [fullscreen, setFullscreen] = useState(false);

  const canvasKey = useMemo(
    () => `${nodes.length}:${edges.length}:${nodes[0]?.id ?? ""}:${nodes[nodes.length - 1]?.id ?? ""}`,
    [nodes, edges],
  );

  if (nodes.length === 0) {
    return (
      <Card className="border-border/60">
        <CardContent className="py-16">
          <div className="flex flex-col items-center justify-center text-center">
            <div className="w-12 h-12 rounded-xl bg-muted/50 flex items-center justify-center mb-4">
              <Network className="w-6 h-6 text-muted-foreground/40" />
            </div>
            <p className="text-sm text-muted-foreground">
              No dependency graph data available
            </p>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <>
      <Card className="border-border/60 bg-background overflow-hidden">
        <CardHeader className="p-4 border-b border-border/50">
          <div className="flex items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2 text-sm font-medium text-foreground">
              <Network className="w-4 h-4 text-primary" />
              Dependency Graph
            </CardTitle>
            <div className="flex items-center gap-2.5">
              <span className="text-xs text-muted-foreground tabular-nums">
                {nodes.length} modules · {edges.length} dependencies
              </span>
              <Button
                variant="outline"
                size="sm"
                className="h-7 px-2 gap-1.5 text-xs border-border/60 cursor-pointer"
                onClick={() => setFullscreen(true)}
                title="Expand to fullscreen"
              >
                <Maximize2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Expand</span>
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <Graph2DCanvas
            key={`inline-${canvasKey}`}
            nodes={nodes}
            edges={edges}
            width={900}
            height={520}
            className="rounded-none border-0"
          />
        </CardContent>
      </Card>

      {/* Fullscreen dialog */}
      <Dialog open={fullscreen} onOpenChange={setFullscreen}>
        <DialogContent className="max-w-[95vw] sm:max-w-[95vw] w-[95vw] h-[90vh] flex flex-col p-0 gap-0 overflow-hidden">
          <DialogHeader className="px-4 py-3 border-b border-border/50 shrink-0">
            <div className="flex items-center justify-between pr-8">
              <DialogTitle className="flex items-center gap-2 text-sm font-medium">
                <Network className="w-4 h-4 text-primary" />
                Dependency Graph
                <span className="text-xs text-muted-foreground font-normal tabular-nums ml-2">
                  {nodes.length} modules · {edges.length} dependencies
                </span>
              </DialogTitle>
            </div>
          </DialogHeader>
          <div className="flex-1 min-h-0">
            <Graph2DCanvas
              key={`fullscreen-${canvasKey}`}
              nodes={nodes}
              edges={edges}
              width={1400}
              height={800}
              className="h-full rounded-none border-0"
            />
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

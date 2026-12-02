import React, { useEffect, useMemo, useState } from 'react';
import ReactFlow, {
  Background,
  Controls,
  MarkerType,
  Position,
  type Edge,
  type Node,
} from 'reactflow';
import dagre from 'dagre';
import 'reactflow/dist/style.css';
import type {
  BacktrackStep,
  DfaTraceResult,
  GraphEdge,
  GraphNode,
  ProductGraphEdge,
  ProductGraphNode,
} from '../types/analyzer';



function exportAutomatonSvg(filename: string, nodes: Node[], edges: Edge[], isDark: boolean) {
  if (nodes.length === 0) return;
  const xs = nodes.map((n) => n.position.x);
  const ys = nodes.map((n) => n.position.y);
  const minX = Math.min(...xs) - 60;
  const minY = Math.min(...ys) - 60;
  const maxX = Math.max(...xs) + 120;
  const maxY = Math.max(...ys) + 120;
  const width = Math.max(400, maxX - minX);
  const height = Math.max(240, maxY - minY);

  const bg = isDark ? '#111113' : '#FFFFFF';
  const stroke = isDark ? '#E4E4E7' : '#111111';
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));

  const svgLines = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${minX} ${minY} ${width} ${height}" width="${width}" height="${height}">`,
    `  <defs><marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 1 L 10 5 L 0 9 z" fill="${stroke}"/></marker></defs>`,
    `  <rect x="${minX}" y="${minY}" width="${width}" height="${height}" fill="${bg}"/>`,
  ];

  edges.forEach((e) => {
    const s = nodeMap.get(e.source);
    const t = nodeMap.get(e.target);
    if (!s || !t) return;
    const x1 = s.position.x + 26;
    const y1 = s.position.y + 26;
    const x2 = t.position.x + 26;
    const y2 = t.position.y + 26;
    const lbl = String(e.label ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    if (s.id === t.id) {
      svgLines.push(`  <path d="M ${x1 - 10} ${y1 - 22} C ${x1 - 30} ${y1 - 65}, ${x1 + 30} ${y1 - 65}, ${x1 + 10} ${y1 - 22}" fill="none" stroke="${stroke}" stroke-width="1.5" marker-end="url(#arrow)"/>`);
      svgLines.push(`  <text x="${x1}" y="${y1 - 56}" fill="${stroke}" font-family="monospace" font-size="11" text-anchor="middle">${lbl}</text>`);
    } else {
      const mx = (x1 + x2) / 2;
      const my = (y1 + y2) / 2 - 8;
      svgLines.push(`  <line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${stroke}" stroke-width="1.5" marker-end="url(#arrow)"/>`);
      svgLines.push(`  <text x="${mx}" y="${my}" fill="${stroke}" font-family="monospace" font-size="11" text-anchor="middle">${lbl}</text>`);
    }
  });

  nodes.forEach((n) => {
    const cx = n.position.x + 26;
    const cy = n.position.y + 26;
    svgLines.push(`  <circle cx="${cx}" cy="${cy}" r="24" fill="${bg}" stroke="${stroke}" stroke-width="2"/>`);
    svgLines.push(`  <text x="${cx}" y="${cy + 4}" fill="${stroke}" font-family="monospace" font-size="12" font-weight="bold" text-anchor="middle">${n.id}</text>`);
  });

  svgLines.push('</svg>');
  const blob = new Blob([svgLines.join('\n')], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function downloadGraphText(filename: string, content: string) {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

interface AutomataGraphProps {
  nfaNodes: GraphNode[];
  nfaEdges: GraphEdge[];
  dfaNodes: GraphNode[];
  dfaEdges: GraphEdge[];
  productNodes: ProductGraphNode[];
  productEdges: ProductGraphEdge[];
  theme: 'light' | 'dark';
  dfaTrace?: DfaTraceResult | null;
  traceEnabled?: boolean;
  activeBacktrackStep?: BacktrackStep | null;
}

interface UnifiedNode {
  id: number;
  label: string;
  is_start: boolean;
  is_accept: boolean;
  is_vulnerable: boolean;
  is_diagonal?: boolean;
}

interface UnifiedEdge {
  from: number;
  to: number;
  label: string;
  is_vulnerable_loop: boolean;
}

function layoutWithDagre(
  rawNodes: UnifiedNode[],
  rawEdges: UnifiedEdge[],
  isDark: boolean,
  isProduct: boolean,
  trace?: DfaTraceResult | null,
  activeBacktrackStep?: BacktrackStep | null
): { nodes: Node[]; edges: Edge[] } {
  const g = new dagre.graphlib.Graph();
  g.setDefaultEdgeLabel(() => ({}));
  const nodeSize = isProduct ? 60 : 52;
  g.setGraph({ rankdir: 'LR', nodesep: 50, ranksep: 85 });

  rawNodes.forEach((n) => {
    g.setNode(String(n.id), { width: nodeSize, height: nodeSize });
  });

  rawEdges.forEach((e) => {
    g.setEdge(String(e.from), String(e.to));
  });

  dagre.layout(g);

  const defaultStroke = isDark ? '#E4E4E7' : '#111111';
  const defaultBg = isDark ? '#18181B' : '#FFFFFF';
  const startBg = isDark ? '#27272A' : '#F4F4F5';
  const vulnStroke = isDark ? '#F87171' : '#DC2626';
  const vulnBg = isDark ? '#450A0A' : '#FEF2F2';
  const vulnText = isDark ? '#FCA5A5' : '#991B1B';

  const traceStroke = isDark ? '#34D399' : '#059669';
  const traceBg = isDark ? '#064E3B' : '#ECFDF5';
  const traceText = isDark ? '#6EE7B7' : '#065F46';

  const stepStroke = isDark ? '#FBBF24' : '#D97706';
  const stepBg = isDark ? '#78350F' : '#FFFBEB';
  const stepText = isDark ? '#FDE68A' : '#92400E';

  const visitedSet = new Set<number>(trace?.visited_states ?? []);
  const traversedEdgeSet = new Set<string>(
    (trace?.traversed_edges ?? []).map((te) => `${te.from}->${te.to}`)
  );

  const nodes: Node[] = rawNodes.map((n) => {
    const pos = g.node(String(n.id)) || { x: 0, y: 0 };

    let borderStyle = `1.5px solid ${defaultStroke}`;
    let bgColor = defaultBg;
    let textColor = defaultStroke;

    const isBacktrackCursor = activeBacktrackStep && activeBacktrackStep.state_id === n.id;
    const isFinalTraceState = trace && trace.final_state === n.id;
    const isVisitedTraceState = trace && visitedSet.has(n.id);

    if (isBacktrackCursor) {
      const isBacktrackAction = activeBacktrackStep.action === 'BACKTRACK';
      borderStyle = `3px solid ${isBacktrackAction ? vulnStroke : stepStroke}`;
      bgColor = isBacktrackAction ? vulnBg : stepBg;
      textColor = isBacktrackAction ? vulnText : stepText;
    } else if (isFinalTraceState) {
      borderStyle = `3px solid ${trace.matched ? traceStroke : vulnStroke}`;
      bgColor = trace.matched ? traceBg : vulnBg;
      textColor = trace.matched ? traceText : vulnText;
    } else if (isVisitedTraceState) {
      borderStyle = `2px solid ${traceStroke}`;
      bgColor = traceBg;
      textColor = traceText;
    } else if (n.is_vulnerable) {
      borderStyle = `2px solid ${vulnStroke}`;
      bgColor = vulnBg;
      textColor = vulnText;
    } else if (n.is_start) {
      bgColor = startBg;
    }

    if (isProduct && n.is_diagonal && !n.is_vulnerable) {
      borderStyle = `2px dashed ${defaultStroke}`;
    }

    return {
      id: String(n.id),
      position: { x: pos.x - nodeSize / 2, y: pos.y - nodeSize / 2 },
      sourcePosition: Position.Right,
      targetPosition: Position.Left,
      data: {
        label: (
          <div className="flex flex-col items-center justify-center leading-none">
            <span className={`font-mono font-bold ${isProduct ? 'text-[10px]' : 'text-xs'}`}>
              {isProduct ? `(${n.label})` : n.label}
            </span>
            {n.is_start && (
              <span
                className="text-[8px] font-mono uppercase tracking-tighter mt-0.5"
                style={{ color: isDark ? '#A1A1AA' : '#52525B' }}
              >
                init
              </span>
            )}
          </div>
        ),
      },
      style: {
        width: nodeSize,
        height: nodeSize,
        borderRadius: '9999px',
        border: borderStyle,
        outline: n.is_accept
          ? `3px double ${
              isBacktrackCursor
                ? stepStroke
                : isFinalTraceState || isVisitedTraceState
                ? traceStroke
                : n.is_vulnerable
                ? vulnStroke
                : defaultStroke
            }`
          : undefined,
        outlineOffset: n.is_accept ? '2px' : undefined,
        backgroundColor: bgColor,
        color: textColor,
        boxShadow: 'none',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      },
    };
  });

  const edges: Edge[] = rawEdges.map((e, idx) => {
    const isTraversed = Boolean(trace && traversedEdgeSet.has(`${e.from}->${e.to}`));
    const strokeColor = isTraversed
      ? traceStroke
      : e.is_vulnerable_loop
      ? vulnStroke
      : defaultStroke;
    const labelColor = isTraversed
      ? traceText
      : e.is_vulnerable_loop
      ? vulnText
      : defaultStroke;

    return {
      id: `e-${e.from}-${e.to}-${idx}`,
      source: String(e.from),
      target: String(e.to),
      label: e.label,
      animated: isTraversed,
      style: {
        stroke: strokeColor,
        strokeWidth: isTraversed ? 2.5 : e.is_vulnerable_loop ? 2 : 1.25,
        strokeDasharray: e.is_vulnerable_loop && !isTraversed ? '5,3' : undefined,
      },
      labelStyle: {
        fill: labelColor,
        fontFamily: 'IBM Plex Mono, monospace',
        fontSize: 11,
        fontWeight: 600,
      },
      labelBgStyle: {
        fill: isDark ? '#111113' : '#FFFFFF',
        fillOpacity: 0.95,
      },
      labelBgPadding: [4, 2],
      markerEnd: {
        type: MarkerType.ArrowClosed,
        color: strokeColor,
      },
    };
  });

  return { nodes, edges };
}

export const AutomataGraph: React.FC<AutomataGraphProps> = ({
  nfaNodes,
  nfaEdges,
  dfaNodes,
  dfaEdges,
  productNodes,
  productEdges,
  theme,
  dfaTrace,
  traceEnabled,
  activeBacktrackStep,
}) => {
  const [activeTab, setActiveTab] = useState<'nfa' | 'product' | 'dfa'>('nfa');
  const isDark = theme === 'dark';

  useEffect(() => {
    if (traceEnabled) {
      setActiveTab('dfa');
    }
  }, [traceEnabled]);

  useEffect(() => {
    if (activeBacktrackStep) {
      setActiveTab('nfa');
    }
  }, [activeBacktrackStep]);

  const productTooLarge = activeTab === 'product' && productNodes.length > 180;

  const { nodes, edges } = useMemo(() => {
    if (productTooLarge) {
      return { nodes: [], edges: [] };
    }
    if (activeTab === 'nfa') {
      return layoutWithDagre(nfaNodes, nfaEdges, isDark, false, null, activeBacktrackStep);
    }
    if (activeTab === 'product') {
      const mapped: UnifiedNode[] = productNodes.map((p) => ({
        id: p.id,
        label: p.label,
        is_start: p.is_start,
        is_accept: false,
        is_vulnerable: p.is_vulnerable,
        is_diagonal: p.is_diagonal,
      }));
      return layoutWithDagre(mapped, productEdges, isDark, true, null, null);
    }
    return layoutWithDagre(dfaNodes, dfaEdges, isDark, false, traceEnabled ? dfaTrace : null, null);
  }, [
    activeTab,
    nfaNodes,
    nfaEdges,
    dfaNodes,
    dfaEdges,
    productNodes,
    productEdges,
    isDark,
    productTooLarge,
    traceEnabled,
    dfaTrace,
    activeBacktrackStep,
  ]);

  return (
    <section className="bg-[var(--bg-surface)] border border-[var(--border-strong)] flex flex-col h-[720px]">
      <div className="border-b border-[var(--border-strong)] px-4 py-2 bg-[var(--bg-subtle)] flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] font-mono font-semibold uppercase tracking-wider text-[var(--text-primary)]">
          FIG. 01 —{' '}
          {activeTab === 'nfa' ? (
            'ε-FREE NFA TRANSITION DIAGRAM'
          ) : activeTab === 'product' ? (
            <>
              PRODUCT AUTOMATON M<sup>2</sup> = M × M
            </>
          ) : (
            'MINIMIZED DFA TRANSITION DIAGRAM'
          )}
        </span>

        <div className="flex border border-[var(--border-strong)] bg-[var(--bg-surface)]">
          <button
            onClick={() => setActiveTab('nfa')}
            className={`px-3 py-1 text-xs font-mono transition-colors cursor-pointer ${
              activeTab === 'nfa'
                ? 'bg-[var(--accent-inv-bg)] text-[var(--accent-inv-fg)] font-semibold'
                : 'text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
            }`}
          >
            NFA (|Q|={nfaNodes.length})
          </button>
          <button
            onClick={() => setActiveTab('product')}
            className={`px-3 py-1 text-xs font-mono border-l border-[var(--border-strong)] transition-colors cursor-pointer ${
              activeTab === 'product'
                ? 'bg-[var(--accent-inv-bg)] text-[var(--accent-inv-fg)] font-semibold'
                : 'text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
            }`}
          >
            M<sup>2</sup> (|Q|={productNodes.length})
          </button>
          <button
            onClick={() => setActiveTab('dfa')}
            className={`px-3 py-1 text-xs font-mono border-l border-[var(--border-strong)] transition-colors cursor-pointer ${
              activeTab === 'dfa'
                ? 'bg-[var(--accent-inv-bg)] text-[var(--accent-inv-fg)] font-semibold'
                : 'text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
            }`}
          >
            DFA (|Q|={dfaNodes.length})
          </button>
        </div>
      </div>

      <div className="border-b border-[var(--border-muted)] px-4 py-1.5 bg-[var(--bg-inset)] flex flex-wrap items-center gap-5 text-[11px] font-mono text-[var(--text-muted)]">
        <span className="flex items-center gap-1.5">
          <span className="inline-block w-3 h-3 rounded-full border border-[var(--text-primary)] bg-[var(--bg-subtle)]" />
          Initial State (q<sub>0</sub>)
        </span>
        {activeTab === 'product' ? (
          <span className="flex items-center gap-1.5">
            <span className="inline-block w-3 h-3 rounded-full border-2 border-dashed border-[var(--text-primary)]" />
            Diagonal State (q, q)
          </span>
        ) : (
          <span className="flex items-center gap-1.5">
            <span className="inline-block w-3 h-3 rounded-full border border-[var(--text-primary)] outline-2 outline-double outline-[var(--text-primary)]" />
            Accepting State (F)
          </span>
        )}
        {activeTab === 'dfa' && traceEnabled ? (
          <span className="flex items-center gap-1.5 text-[#065F46] dark:text-[#6EE7B7]">
            <span className="inline-block w-3 h-3 rounded-full border-2 border-[#059669] bg-[#ECFDF5] dark:bg-[#064E3B]" />
            Traversed DFA Path
          </span>
        ) : activeTab === 'nfa' && activeBacktrackStep ? (
          <span className="flex items-center gap-1.5 text-[#92400E] dark:text-[#FCD34D]">
            <span className="inline-block w-3 h-3 rounded-full border-2 border-[#D97706] bg-[#FFFBEB] dark:bg-[#78350F]" />
            VM Step Cursor (q{activeBacktrackStep.state_id})
          </span>
        ) : (
          <span className="flex items-center gap-1.5 text-[#991B1B] dark:text-[#FCA5A5]">
            <span className="inline-block w-3 h-3 rounded-full border-2 border-[#DC2626] dark:border-[#F87171] bg-[#FEF2F2] dark:bg-[#450A0A]" />
            Ambiguous SCC Cycle
          </span>
        )}

        <div className="ml-auto flex items-center gap-1.5">
          <button
            onClick={() => exportAutomatonSvg(`redos-shield-${activeTab}.svg`, nodes, edges, isDark)}
            className="px-2 py-0.5 text-[10px] border border-[var(--border-strong)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] cursor-pointer"
          >
            EXPORT SVG
          </button>
          <button
            onClick={() => {
              const lines = ['stateDiagram-v2', '  direction LR'];
              nodes.forEach((n) => {
                lines.push(`  state "${n.id}" as s${n.id}`);
              });
              edges.forEach((e) => {
                const lbl = String(e.label ?? '').replace(/"/g, "'");
                lines.push(`  s${e.source} --> s${e.target}: ${lbl}`);
              });
              downloadGraphText(`redos-shield-${activeTab}.mmd`, lines.join('\n'));
            }}
            className="px-2 py-0.5 text-[10px] border border-[var(--border-strong)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] cursor-pointer"
          >
            EXPORT MERMAID
          </button>
          <button
            onClick={() => {
              const lines = ['digraph Automaton {', '  rankdir=LR;', '  node [shape=circle fontname="monospace"];'];
              edges.forEach((e) => {
                const lbl = String(e.label ?? '').replace(/"/g, '\"');
                lines.push(`  "${e.source}" -> "${e.target}" [label="${lbl}"];`);
              });
              lines.push('}');
              downloadGraphText(`redos-shield-${activeTab}.dot`, lines.join('\n'));
            }}
            className="px-2 py-0.5 text-[10px] border border-[var(--border-strong)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] cursor-pointer"
          >
            EXPORT DOT
          </button>
        </div>
      </div>

      <div className="flex-1 bg-[var(--bg-surface)] flex items-center justify-center">
        {productTooLarge ? (
          <div className="p-6 text-center font-mono text-xs text-[var(--text-secondary)] max-w-md border border-[var(--border-strong)] bg-[var(--bg-inset)]">
            <div className="font-bold text-[var(--text-primary)] mb-1">
              GRAPH RENDER GUARD ({productNodes.length} STATES)
            </div>
            <p>
              Product automaton M<sup>2</sup> exceeds 180 states. Tarjan SCC analysis completed in Rust, but interactive SVG layout is suppressed to preserve UI responsiveness.
            </p>
          </div>
        ) : (
          <ReactFlow
            key={`${activeTab}-${traceEnabled ? dfaTrace?.final_state ?? 'none' : 'off'}-${activeBacktrackStep?.step_index ?? 'none'}`}
            nodes={nodes}
            edges={edges}
            fitView
            attributionPosition="bottom-right"
          >
            <Background color={isDark ? '#27272A' : '#E4E4E7'} gap={20} size={1} />
            <Controls />
          </ReactFlow>
        )}
      </div>
    </section>
  );
};

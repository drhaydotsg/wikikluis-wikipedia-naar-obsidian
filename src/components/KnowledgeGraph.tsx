import React, {useMemo, useState} from 'react';
import {Maximize2, Search, X, ZoomIn, ZoomOut} from 'lucide-react';
import type {VaultFileKind, VaultResult} from '../types/vault';

interface KnowledgeGraphProps {
  vaults: VaultResult[];
  activeVaultIdx: number;
  selectedFilePath: string | null;
  onSelectFile: (vaultIdx: number, path: string) => void;
}

interface GraphNode {
  id: string;
  title: string;
  kind: VaultFileKind;
  vaultIdx: number;
  path: string;
  x: number;
  y: number;
  radius: number;
}

interface GraphEdge {
  from: string;
  to: string;
  isCrossLink: boolean;
}

export const KnowledgeGraph: React.FC<KnowledgeGraphProps> = ({
  vaults,
  activeVaultIdx,
  selectedFilePath,
  onSelectFile,
}) => {
  const [scope, setScope] = useState<'active' | 'bundle'>('active');
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [nodeQuery, setNodeQuery] = useState('');
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({x: 0, y: 0});
  const [dragStart, setDragStart] = useState<{x: number; y: number} | null>(
    null,
  );

  const {nodes, edges} = useMemo(() => {
    const targetVaultIndices =
      scope === 'bundle' && vaults.length > 1
        ? vaults.map((_, i) => i)
        : [activeVaultIdx];

    const builtNodes: GraphNode[] = [];
    const builtEdges: GraphEdge[] = [];
    const titleToNodeId = new Map<string, string>();
    const edgeSet = new Set<string>();

    const cx = 480;
    const cy = 300;
    const vaultCount = targetVaultIndices.length;

    targetVaultIndices.forEach((vIdx, orderIdx) => {
      const vault = vaults[vIdx];
      if (!vault) return;

      const vaultAngle =
        vaultCount === 1
          ? 0
          : (orderIdx / vaultCount) * Math.PI * 2 - Math.PI / 2;
      const vCenterX =
        vaultCount === 1 ? cx : cx + Math.cos(vaultAngle) * 175;
      const vCenterY =
        vaultCount === 1 ? cy : cy + Math.sin(vaultAngle) * 130;

      const moc = vault.files.find((f) => f.kind === 'moc');
      const cats = vault.files.filter((f) => f.kind === 'category-index');
      const subs = vault.files.filter((f) => f.kind === 'subcategory-index');
      const arts = vault.files.filter((f) => f.kind === 'article');

      if (moc) {
        const id = `${vIdx}::${moc.path}`;
        builtNodes.push({
          id,
          title: vaultCount > 1 ? vault.topic : 'Hoofdoverzicht',
          kind: 'moc',
          vaultIdx: vIdx,
          path: moc.path,
          x: vCenterX,
          y: vCenterY,
          radius: 10,
        });
        titleToNodeId.set(moc.title.toLowerCase(), id);
      }

      const catSpread = vaultCount === 1 ? 155 : 95;
      cats.forEach((cat, cIdx) => {
        const angle =
          (cIdx / Math.max(cats.length, 1)) * Math.PI * 2 - Math.PI / 2;
        const x = vCenterX + Math.cos(angle) * catSpread;
        const y = vCenterY + Math.sin(angle) * (catSpread * 0.85);
        const id = `${vIdx}::${cat.path}`;
        builtNodes.push({
          id,
          title: cat.category || cat.title.replace('_Overzicht - ', ''),
          kind: 'category-index',
          vaultIdx: vIdx,
          path: cat.path,
          x,
          y,
          radius: 7,
        });
        titleToNodeId.set(cat.title.toLowerCase(), id);

        if (moc) {
          const eKey = `${vIdx}::${moc.path}->${id}`;
          if (!edgeSet.has(eKey)) {
            edgeSet.add(eKey);
            builtEdges.push({
              from: `${vIdx}::${moc.path}`,
              to: id,
              isCrossLink: false,
            });
          }
        }

        // Subcategories around each category
        const catSubs = subs.filter((s) => s.category === cat.category);
        catSubs.forEach((sub, sIdx) => {
          const subAngleOffset =
            ((sIdx - (catSubs.length - 1) / 2) * Math.PI) /
            Math.max(catSubs.length + 1, 3);
          const sAngle = angle + subAngleOffset;
          const subDist = catSpread + (vaultCount === 1 ? 75 : 55);
          const sx = vCenterX + Math.cos(sAngle) * subDist;
          const sy = vCenterY + Math.sin(sAngle) * (subDist * 0.85);
          const sId = `${vIdx}::${sub.path}`;
          builtNodes.push({
            id: sId,
            title: sub.subcategory || sub.title.replace('_Overzicht - ', ''),
            kind: 'subcategory-index',
            vaultIdx: vIdx,
            path: sub.path,
            x: sx,
            y: sy,
            radius: 5.5,
          });
          titleToNodeId.set(sub.title.toLowerCase(), sId);

          const eKey = `${id}->${sId}`;
          if (!edgeSet.has(eKey)) {
            edgeSet.add(eKey);
            builtEdges.push({from: id, to: sId, isCrossLink: false});
          }

          // Articles around each subcategory
          const subArts = arts.filter(
            (a) => a.category === cat.category && a.subcategory === sub.subcategory,
          );
          subArts.forEach((art, aIdx) => {
            const artAngle =
              sAngle +
              ((aIdx - (subArts.length - 1) / 2) * 0.42);
            const artDist = subDist + (vaultCount === 1 ? 65 : 46);
            const ax = vCenterX + Math.cos(artAngle) * artDist;
            const ay = vCenterY + Math.sin(artAngle) * (artDist * 0.85);
            const aId = `${vIdx}::${art.path}`;
            builtNodes.push({
              id: aId,
              title: art.title,
              kind: 'article',
              vaultIdx: vIdx,
              path: art.path,
              x: ax,
              y: ay,
              radius: 4.5,
            });
            titleToNodeId.set(art.title.toLowerCase(), aId);

            const aeKey = `${sId}->${aId}`;
            if (!edgeSet.has(aeKey)) {
              edgeSet.add(aeKey);
              builtEdges.push({from: sId, to: aId, isCrossLink: false});
            }
          });
        });
      });
    });

    // Add [[wikilink]] cross-links between articles
    targetVaultIndices.forEach((vIdx) => {
      const vault = vaults[vIdx];
      if (!vault) return;
      for (const file of vault.files) {
        if (file.kind !== 'article') continue;
        const fromId = `${vIdx}::${file.path}`;
        for (const linkedTitle of file.links) {
          const toId = titleToNodeId.get(linkedTitle.toLowerCase());
          if (!toId || toId === fromId) continue;
          const key = [fromId, toId].sort().join('<->');
          if (!edgeSet.has(key)) {
            edgeSet.add(key);
            builtEdges.push({from: fromId, to: toId, isCrossLink: true});
          }
        }
      }
    });

    return {nodes: builtNodes, edges: builtEdges};
  }, [vaults, activeVaultIdx, scope]);

  const nodeMap = useMemo(() => {
    const m = new Map<string, GraphNode>();
    for (const n of nodes) m.set(n.id, n);
    return m;
  }, [nodes]);

  const connectedToHovered = useMemo(() => {
    const set = new Set<string>();
    if (!hoveredId) return set;
    set.add(hoveredId);
    for (const e of edges) {
      if (e.from === hoveredId) set.add(e.to);
      if (e.to === hoveredId) set.add(e.from);
    }
    return set;
  }, [hoveredId, edges]);

  const activeNodeId = selectedFilePath
    ? `${activeVaultIdx}::${selectedFilePath}`
    : null;

  const matchingNodeIds = useMemo(() => {
    const q = nodeQuery.trim().toLowerCase();
    if (!q) return null;
    const set = new Set<string>();
    for (const n of nodes) {
      if (n.title.toLowerCase().includes(q)) {
        set.add(n.id);
      }
    }
    return set;
  }, [nodes, nodeQuery]);

  return (
    <div className="flex flex-col h-[580px] bg-slate-50 dark:bg-[#13161d] animate-wk-fade-up">
      <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181b23] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 text-xs text-slate-600 dark:text-slate-400">
          <span className="font-mono tabular-nums">
            {nodes.length} knooppunten · {edges.length} verbindingen
          </span>
          {hoveredId && nodeMap.get(hoveredId) && (
            <span className="font-medium text-indigo-700 dark:text-indigo-400 truncate max-w-[240px]">
              {nodeMap.get(hoveredId)!.title}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3 h-3 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={nodeQuery}
              onChange={(e) => setNodeQuery(e.target.value)}
              placeholder="Zoek knooppunt..."
              aria-label="Zoek knooppunt in kennisgraaf"
              className="h-7 w-40 pl-7 pr-6 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-indigo-600"
            />
            {nodeQuery && (
              <button
                type="button"
                onClick={() => setNodeQuery('')}
                aria-label="Wis graafzoekopdracht"
                className="absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          {vaults.length > 1 && (
            <div className="inline-flex items-center p-0.5 bg-slate-100 dark:bg-slate-800/80 rounded-lg border border-slate-200 dark:border-slate-700">
              <button
                type="button"
                onClick={() => setScope('active')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  scope === 'active'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Huidig onderwerp
              </button>
              <button
                type="button"
                onClick={() => setScope('bundle')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  scope === 'bundle'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Hele bundel ({vaults.length})
              </button>
            </div>
          )}

          <div className="inline-flex items-center border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900">
            <button
              type="button"
              aria-label="Zoom uit"
              onClick={() => setZoom((z) => Math.max(0.55, +(z - 0.15).toFixed(2)))}
              className="p-1.5 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              aria-label="Reset weergave"
              onClick={() => {
                setZoom(1);
                setPan({x: 0, y: 0});
              }}
              className="px-2 py-1 text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300 border-x border-slate-200 dark:border-slate-700 cursor-pointer"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              aria-label="Zoom in"
              onClick={() => setZoom((z) => Math.min(2.2, +(z + 0.15).toFixed(2)))}
              className="p-1.5 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              aria-label="Centreer graaf"
              onClick={() => {
                setZoom(1);
                setPan({x: 0, y: 0});
              }}
              className="p-1.5 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white border-l border-slate-200 dark:border-slate-700 cursor-pointer"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      <div
        className="flex-1 relative overflow-hidden cursor-grab active:cursor-grabbing select-none"
        onWheel={(e) => {
          e.preventDefault();
          const delta = e.deltaY < 0 ? 0.12 : -0.12;
          setZoom((z) => Math.min(2.2, Math.max(0.55, +(z + delta).toFixed(2))));
        }}
        onMouseDown={(e) => {
          if ((e.target as HTMLElement).closest('g[data-node]')) return;
          setDragStart({x: e.clientX - pan.x, y: e.clientY - pan.y});
        }}
        onMouseMove={(e) => {
          if (!dragStart) return;
          setPan({x: e.clientX - dragStart.x, y: e.clientY - dragStart.y});
        }}
        onMouseUp={() => setDragStart(null)}
        onMouseLeave={() => setDragStart(null)}
      >
        <svg viewBox="0 0 960 600" className="w-full h-full">
          <g
            transform={`translate(${480 + pan.x}, ${300 + pan.y}) scale(${zoom}) translate(-480, -300)`}
            className={dragStart ? '' : 'transition-transform duration-150 ease-out'}
          >
            {/* Edges */}
            {edges.map((edge, idx) => {
              const a = nodeMap.get(edge.from);
              const b = nodeMap.get(edge.to);
              if (!a || !b) return null;

              const isHighlighted =
                hoveredId !== null &&
                (edge.from === hoveredId || edge.to === hoveredId);
              const isQueryDimmed =
                matchingNodeIds !== null &&
                !matchingNodeIds.has(edge.from) &&
                !matchingNodeIds.has(edge.to);
              const isDimmed =
                (hoveredId !== null && !isHighlighted) || isQueryDimmed;

              return (
                <line
                  key={idx}
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  className={`transition-opacity duration-150 ${
                    isHighlighted ? 'animate-wk-dash-flow' : ''
                  }`}
                  stroke={
                    isHighlighted
                      ? '#6366f1'
                      : edge.isCrossLink
                        ? '#818cf8'
                        : '#94a3b8'
                  }
                  strokeOpacity={
                    isDimmed
                      ? 0.08
                      : isHighlighted
                        ? 0.92
                        : edge.isCrossLink
                          ? 0.35
                          : 0.28
                  }
                  strokeWidth={isHighlighted ? 1.8 : edge.isCrossLink ? 1.1 : 0.9}
                  strokeDasharray={
                    isHighlighted
                      ? '5 3'
                      : edge.isCrossLink
                        ? '3 3'
                        : undefined
                  }
                />
              );
            })}

            {/* Nodes */}
            {nodes.map((node) => {
              const isHovered = hoveredId === node.id;
              const isNeighbor = connectedToHovered.has(node.id);
              const isQueryMatch =
                matchingNodeIds !== null && matchingNodeIds.has(node.id);
              const isDimmed =
                (hoveredId !== null && !isNeighbor) ||
                (matchingNodeIds !== null && !isQueryMatch);
              const isSelected = activeNodeId === node.id;

              const fill =
                node.kind === 'moc'
                  ? '#4338ca'
                  : node.kind === 'category-index'
                    ? '#0f766e'
                    : node.kind === 'subcategory-index'
                      ? '#64748b'
                      : '#6366f1';

              const showLabel =
                zoom >= 1.15 ||
                node.kind === 'moc' ||
                node.kind === 'category-index' ||
                isHovered ||
                isNeighbor ||
                isSelected ||
                isQueryMatch;

              return (
                <g
                  key={node.id}
                  data-node="true"
                  className="cursor-pointer transition-opacity duration-150"
                  opacity={isDimmed ? 0.16 : 1}
                  onMouseEnter={() => setHoveredId(node.id)}
                  onMouseLeave={() => setHoveredId(null)}
                  onClick={() => onSelectFile(node.vaultIdx, node.path)}
                >
                  {(isSelected || isQueryMatch) && (
                    <circle
                      cx={node.x}
                      cy={node.y}
                      r={node.radius + 6}
                      fill="none"
                      stroke={isSelected ? '#f59e0b' : '#6366f1'}
                      strokeWidth={1.5}
                      className="animate-wk-halo pointer-events-none"
                    />
                  )}
                  <circle
                    cx={node.x}
                    cy={node.y}
                    r={isHovered || isSelected ? node.radius + 2.5 : node.radius}
                    fill={fill}
                    stroke={isSelected ? '#f59e0b' : '#ffffff'}
                    strokeWidth={isSelected ? 2 : 1.2}
                    className="transition-all duration-150"
                  />
                  {showLabel && (
                    <text
                      x={node.x}
                      y={node.y + node.radius + 11}
                      textAnchor="middle"
                      className="fill-slate-700 dark:fill-slate-300 text-[9.5px] font-medium pointer-events-none"
                    >
                      {node.title.length > 26
                        ? `${node.title.slice(0, 24)}…`
                        : node.title}
                    </text>
                  )}
                </g>
              );
            })}
          </g>
        </svg>

        <div className="absolute bottom-3 left-4 flex flex-wrap items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400 bg-white/85 dark:bg-slate-900/85 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800">
          <span>Hoofdoverzicht</span>
          <span aria-hidden="true">·</span>
          <span>Categorieën</span>
          <span aria-hidden="true">·</span>
          <span>Scroll om te zoomen · sleep om te verplaatsen · klik om te openen</span>
        </div>
      </div>
    </div>
  );
};

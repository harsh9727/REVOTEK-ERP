import * as React from 'react';
import type { GuidanceModuleItem, GuidanceModuleRelationshipItem } from '@revotek/shared';
import { ArrowDownLeft, ArrowRight, ArrowUpRight, ExternalLink } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { GuidanceVerificationBadge } from './GuidanceVerificationBadge';

interface NodeCoord {
  x: number;
  y: number;
}

export function GuidanceModuleGraph({
  nodes,
  edges,
  selectedSlug,
  onSelectSlug,
}: {
  nodes: GuidanceModuleItem[];
  edges: GuidanceModuleRelationshipItem[];
  selectedSlug: string;
  onSelectSlug: (slug: string) => void;
}) {
  const navigate = useNavigate();

  // Compute deterministic circular/layered coordinates so no external graph library is required
  const nodePositions = React.useMemo(() => {
    const map = new Map<string, NodeCoord>();
    const total = Math.max(nodes.length, 1);
    const cx = 420;
    const cy = 270;
    const rx = 340;
    const ry = 215;

    nodes.forEach((node, idx) => {
      const angle = (idx / total) * Math.PI * 2 - Math.PI / 2;
      map.set(node.slug, {
        x: Math.round(cx + rx * Math.cos(angle)),
        y: Math.round(cy + ry * Math.sin(angle)),
      });
    });
    return map;
  }, [nodes]);

  const selectedNode = nodes.find((n) => n.slug === selectedSlug) ?? nodes[0];
  const incomingEdges = edges.filter((e) => e.targetModuleSlug === selectedSlug);
  const outgoingEdges = edges.filter((e) => e.sourceModuleSlug === selectedSlug);

  return (
    <div className="grid gap-6 xl:grid-cols-12">
      <Card className="xl:col-span-7">
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Interactive ERP Module Dependency Map</CardTitle>
          <CardDescription>
            Click any module node to inspect incoming data dependencies (emerald) and outgoing
            downstream effects (blue).
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto rounded-xl border bg-slate-950/[0.02] p-2 dark:bg-slate-950/40">
            <svg viewBox="0 0 840 540" className="h-[460px] w-full min-w-[660px] select-none">
              <defs>
                <marker
                  id="arrow-out"
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#2563eb" />
                </marker>
                <marker
                  id="arrow-in"
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#059669" />
                </marker>
                <marker
                  id="arrow-dim"
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="5"
                  markerHeight="5"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#94a3b8" fillOpacity="0.45" />
                </marker>
              </defs>

              {/* Directed Edges */}
              {edges.map((edge) => {
                const p1 = nodePositions.get(edge.sourceModuleSlug);
                const p2 = nodePositions.get(edge.targetModuleSlug);
                if (!p1 || !p2) return null;

                const isOutgoing = edge.sourceModuleSlug === selectedSlug;
                const isIncoming = edge.targetModuleSlug === selectedSlug;
                const isActive = isOutgoing || isIncoming;

                const mx = (p1.x + p2.x) / 2 + (p1.y - p2.y) * 0.12;
                const my = (p1.y + p2.y) / 2 + (p2.x - p1.x) * 0.12;

                const stroke = isOutgoing
                  ? '#2563eb'
                  : isIncoming
                    ? '#059669'
                    : '#94a3b8';

                return (
                  <path
                    key={edge.id}
                    d={`M ${p1.x} ${p1.y} Q ${mx} ${my} ${p2.x} ${p2.y}`}
                    fill="none"
                    stroke={stroke}
                    strokeWidth={isActive ? 2.4 : 1.1}
                    strokeOpacity={isActive ? 0.92 : 0.28}
                    markerEnd={
                      isOutgoing
                        ? 'url(#arrow-out)'
                        : isIncoming
                          ? 'url(#arrow-in)'
                          : 'url(#arrow-dim)'
                    }
                  />
                );
              })}

              {/* Module Nodes */}
              {nodes.map((node) => {
                const pos = nodePositions.get(node.slug);
                if (!pos) return null;

                const isSelected = node.slug === selectedSlug;
                const isConnected =
                  isSelected ||
                  edges.some(
                    (e) =>
                      (e.sourceModuleSlug === selectedSlug && e.targetModuleSlug === node.slug) ||
                      (e.targetModuleSlug === selectedSlug && e.sourceModuleSlug === node.slug),
                  );

                return (
                  <g
                    key={node.id}
                    transform={`translate(${pos.x}, ${pos.y})`}
                    className="cursor-pointer"
                    onClick={() => onSelectSlug(node.slug)}
                  >
                    <rect
                      x={-62}
                      y={-18}
                      width={124}
                      height={36}
                      rx={10}
                      className={
                        isSelected
                          ? 'fill-primary stroke-primary'
                          : isConnected
                            ? 'fill-card stroke-primary/60'
                            : 'fill-card/90 stroke-border'
                      }
                      strokeWidth={isSelected ? 2.5 : 1.3}
                      opacity={isConnected ? 1 : 0.72}
                    />
                    <text
                      textAnchor="middle"
                      dominantBaseline="middle"
                      className={`text-[10.5px] font-semibold ${
                        isSelected ? 'fill-primary-foreground' : 'fill-foreground'
                      }`}
                    >
                      {node.name.split(' ')[0]}
                      {node.slug === 'sites-elevators'
                        ? ' / Elev.'
                        : node.slug === 'complaint-service'
                          ? ' / Svc'
                          : ''}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" /> Incoming Data / Prerequisites
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-blue-600" /> Outgoing Effects / Consumers
            </span>
          </div>
        </CardContent>
      </Card>

      {/* Right Detail Inspector */}
      <div className="space-y-4 xl:col-span-5">
        {selectedNode && (
          <Card>
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle className="text-base">{selectedNode.name}</CardTitle>
                <GuidanceVerificationBadge status={selectedNode.implementationStatus} />
              </div>
              <CardDescription>{selectedNode.summary}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 pt-0">
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => navigate(`/guidance/guides/guide-${selectedNode.slug}`)}
                >
                  Open Module Guide <ExternalLink className="ml-1.5 h-3.5 w-3.5" />
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => navigate(`/guidance/impact?moduleSlug=${selectedNode.slug}`)}
                >
                  Impact Analysis <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm text-emerald-700 dark:text-emerald-400">
              <ArrowDownLeft className="h-4 w-4" /> Depends On / Incoming ({incomingEdges.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {incomingEdges.length === 0 ? (
              <p className="text-xs text-muted-foreground">No upstream dependencies documented.</p>
            ) : (
              incomingEdges.map((edge) => (
                <div key={edge.id} className="rounded-lg border p-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onSelectSlug(edge.sourceModuleSlug)}
                      className="font-semibold text-primary hover:underline"
                    >
                      {edge.sourceModuleName}
                    </button>
                    {edge.isMandatory && <Badge variant="secondary">Mandatory</Badge>}
                  </div>
                  <p className="mt-1 font-medium text-foreground">{edge.relationshipLabel}</p>
                  <p className="mt-0.5 text-muted-foreground">{edge.dataTransferred}</p>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm text-blue-700 dark:text-blue-400">
              <ArrowUpRight className="h-4 w-4" /> Feeds Into / Outgoing ({outgoingEdges.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {outgoingEdges.length === 0 ? (
              <p className="text-xs text-muted-foreground">No downstream target modules documented.</p>
            ) : (
              outgoingEdges.map((edge) => (
                <div key={edge.id} className="rounded-lg border p-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onSelectSlug(edge.targetModuleSlug)}
                      className="font-semibold text-primary hover:underline"
                    >
                      {edge.targetModuleName}
                    </button>
                    {edge.triggerAction && <Badge variant="outline">{edge.triggerAction}</Badge>}
                  </div>
                  <p className="mt-1 font-medium text-foreground">{edge.relationshipLabel}</p>
                  <p className="mt-0.5 text-muted-foreground">{edge.dataTransferred}</p>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

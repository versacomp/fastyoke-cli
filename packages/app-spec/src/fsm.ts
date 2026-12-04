import type { FyEntity } from './schema.js';

export interface FsmNode { id: string; initial: boolean; terminal: boolean; }
export interface FsmEdge { from: string; to: string; event: string; hasGuard: boolean; }
export interface FsmGraph { entity: string; nodes: FsmNode[]; edges: FsmEdge[]; }

export function parseFsm(entity: FyEntity): FsmGraph {
  const fsm = entity.fsm;
  const outbound = new Set(fsm.transitions.map(t => t.from));
  const nodes: FsmNode[] = fsm.states.map(id => ({
    id, initial: id === fsm.initial_state, terminal: !outbound.has(id),
  }));
  const edges: FsmEdge[] = fsm.transitions.map(t => ({
    from: t.from, to: t.to, event: t.event, hasGuard: t.guard != null,
  }));
  return { entity: entity.name, nodes, edges };
}

const NODE_W = 140, NODE_H = 40, GAP_Y = 60, PAD = 24;

export interface LaidNode { id: string; x: number; y: number; w: number; h: number; rank: number; initial: boolean; terminal: boolean; }
export interface LaidEdge { from: string; to: string; label: string; }
export interface FsmLayout { width: number; height: number; nodes: LaidNode[]; edges: LaidEdge[] }

/** Simple vertical layered layout: rank = BFS distance from the initial state. */
export function layoutFsm(graph: FsmGraph): FsmLayout {
  const adj = new Map<string, string[]>();
  for (const n of graph.nodes) adj.set(n.id, []);
  for (const e of graph.edges) adj.get(e.from)?.push(e.to);

  const initial = graph.nodes.find(n => n.initial)?.id ?? graph.nodes[0]?.id;
  const rank = new Map<string, number>();
  if (initial) {
    const q: [string, number][] = [[initial, 0]];
    rank.set(initial, 0);
    while (q.length) {
      const [id, r] = q.shift()!;
      for (const to of adj.get(id) ?? [])
        if (!rank.has(to)) { rank.set(to, r + 1); q.push([to, r + 1]); }
    }
  }
  let maxRank = rank.size ? Math.max(...rank.values()) : 0;
  for (const n of graph.nodes) if (!rank.has(n.id)) rank.set(n.id, ++maxRank);

  const byRank = new Map<number, string[]>();
  for (const n of graph.nodes) {
    const r = rank.get(n.id)!;
    (byRank.get(r) ?? byRank.set(r, []).get(r)!).push(n.id);
  }

  const nodes: LaidNode[] = [];
  let width = 0;
  for (const [r, ids] of [...byRank.entries()].sort((a, b) => a[0] - b[0])) {
    ids.forEach((id, i) => {
      const src = graph.nodes.find(n => n.id === id)!;
      const x = PAD + i * (NODE_W + PAD);
      const y = PAD + r * (NODE_H + GAP_Y);
      width = Math.max(width, x + NODE_W + PAD);
      nodes.push({ id, x, y, w: NODE_W, h: NODE_H, rank: r, initial: src.initial, terminal: src.terminal });
    });
  }
  const height = PAD + (maxRank + 1) * (NODE_H + GAP_Y);
  const edges: LaidEdge[] = graph.edges.map(e => ({ from: e.from, to: e.to, label: e.event + (e.hasGuard ? ' •' : '') }));
  return { width, height, nodes, edges };
}

/**
 * Analyzes document text for reference structure (e.g. "Section X.", "See Section Y"),
 * builds a directed graph, and runs an influence computation.
 */
export interface AnalyticsResult {
  nodes: string[];
  edges: { from: string; to: string }[];
  influence: Record<string, number>;
}

/**
 * Single-pass parse: section declarations ("Section X.") set current section;
 * "See Section Y" adds an edge from current section to Y. Only "Section X." with
 * a period counts as a declaration (avoids "section with" → WITH). Edges are
 * attributed to the most recently declared section.
 */
function parseRefs(text: string): { nodes: Set<string>; edges: { from: string; to: string }[] } {
  const nodes = new Set<string>();
  const edges: { from: string; to: string }[] = [];
  let currentSection: string | null = null;
  const re = /\bSection\s+([A-Za-z0-9]+)\s*\.|\bSee\s+Section\s+([A-Za-z0-9]+)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    if (m[1] !== undefined) {
      const x = m[1].toUpperCase();
      nodes.add(x);
      currentSection = x;
    } else if (m[2] !== undefined) {
      const y = m[2].toUpperCase();
      nodes.add(y);
      if (currentSection != null && currentSection !== y) {
        edges.push({ from: currentSection, to: y });
      }
    }
  }
  const dedupEdges = new Map<string, { from: string; to: string }>();
  for (const e of edges) {
    dedupEdges.set(`${e.from}\t${e.to}`, e);
  }
  return { nodes, edges: Array.from(dedupEdges.values()) };
}

function buildAdjacency(nodes: string[], edges: { from: string; to: string }[]): Map<string, string[]> {
  const adj = new Map<string, string[]>();
  for (const n of nodes) {
    adj.set(n, []);
  }
  for (const { from, to } of edges) {
    if (adj.has(from)) {
      adj.get(from)!.push(to);
    }
  }
  return adj;
}

/**
 * Runs influence computation: each node's influence = 1 + sum of influences of nodes it references.
 * Iterates until fixed point.
 */
function computeInfluence(adj: Map<string, string[]>, nodeList: string[]): Record<string, number> {
  const influence: Record<string, bigint> = {};
  for (const n of nodeList) {
    influence[n] = 1n;
  }
  let changed = true;
  let iterations = 0;
  const maxIterations = nodeList.length;
  while (changed && iterations < maxIterations) {
    iterations++;
    changed = false;
    for (const n of nodeList) {
      const refs = adj.get(n) ?? [];
      const sum = refs.reduce((acc, r) => acc + (influence[r] ?? 1n), 0n);
      const newVal = 1n + sum;
      if (newVal !== influence[n]) {
        influence[n] = newVal;
        changed = true;
      }
    }
  }
  const out: Record<string, number> = {};
  for (const n of nodeList) {
    const v = influence[n];
    out[n] = Number(v <= Number.MAX_SAFE_INTEGER ? v : 0);
  }
  return out;
}

export function analyzeDocumentReferences(text: string): AnalyticsResult {
  const { nodes, edges } = parseRefs(text);
  const nodeList = Array.from(nodes);
  const adj = buildAdjacency(nodeList, edges);
  const influence = computeInfluence(adj, nodeList);
  return {
    nodes: nodeList,
    edges,
    influence,
  };
}

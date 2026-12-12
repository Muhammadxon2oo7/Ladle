/**
 * Gradient-boosted regression trees for quantiles (pinball loss), with no dependencies.
 *
 * An average is the wrong target for a kitchen: it would leave half of them short. A
 * quantile answers the real question, "how many meals are enough 8 times out of 10?".
 * Features are binned once, then each tree grows best-leaf-first on gradient histograms.
 */
import { quantile, upperBound } from "./stats";

export interface GbdtOptions {
  /** Which quantile to learn, between 0 and 1. */
  level: number;
  trees: number;
  learningRate: number;
  maxLeaves: number;
  minLeaf: number;
}

interface Node {
  feature: number;
  /** Go left when value <= threshold. Missing values always go left. */
  threshold: number;
  left: number;
  right: number;
  value: number;
}

export interface GbdtModel {
  base: number;
  trees: Node[][];
}

const MAX_BINS = 48;
const STRIDE = MAX_BINS + 1;

export interface Binned {
  /** Bin 0 is reserved for missing values. */
  bins: Uint8Array;
  edges: number[];
}

/** Bins can be shared between models trained on the same rows. */
export function binColumns(columns: Float64Array[]): Binned[] {
  return columns.map((column) => {
    const present = column.filter((value) => !Number.isNaN(value));
    const sample = evenSample(present).sort();
    const edges: number[] = [];
    for (let i = 1; i < MAX_BINS && sample.length; i++) {
      const edge = sample[Math.floor(((sample.length - 1) * i) / MAX_BINS)];
      if (edges.length === 0 || edge > edges[edges.length - 1]) edges.push(edge);
    }
    const bins = new Uint8Array(column.length);
    for (let i = 0; i < column.length; i++) {
      const value = column[i];
      if (Number.isNaN(value)) continue;
      const above = upperBound(edges, value);
      bins[i] = 1 + (above > 0 && edges[above - 1] === value ? above - 1 : above);
    }
    return { bins, edges };
  });
}

/** Plenty for bin edges, and keeps large fits quick. */
function evenSample(values: Float64Array, limit = 4000): Float64Array {
  if (values.length <= limit) return values.slice();
  const step = values.length / limit;
  return Float64Array.from({ length: limit }, (_, i) => values[Math.floor(i * step)]);
}

interface Leaf {
  node: number;
  start: number;
  end: number;
  sums: Float64Array;
  counts: Float64Array;
  gain: number;
  feature: number;
  bin: number;
}

export function fitGbdt(binned: Binned[], target: Float64Array, options: GbdtOptions): GbdtModel {
  const { level, trees: rounds, learningRate, maxLeaves, minLeaf } = options;
  const rows = target.length;
  const base = quantile(target, level);
  const prediction = new Float64Array(rows).fill(base);
  const gradient = new Float64Array(rows);
  const order = new Int32Array(rows);
  const scratch = new Int32Array(rows);
  const size = binned.length * STRIDE;
  const trees: Node[][] = [];

  const histogram = (leaf: Leaf) => {
    for (let f = 0; f < binned.length; f++) {
      const { bins } = binned[f];
      const offset = f * STRIDE;
      for (let i = leaf.start; i < leaf.end; i++) {
        const row = order[i];
        const slot = offset + bins[row];
        leaf.sums[slot] += gradient[row];
        leaf.counts[slot]++;
      }
    }
  };

  const findSplit = (leaf: Leaf) => {
    const members = leaf.end - leaf.start;
    leaf.gain = 0;
    if (members < minLeaf * 2) return;
    let total = 0;
    for (let bin = 0; bin < STRIDE; bin++) total += leaf.sums[bin];
    const parent = (total * total) / members;
    for (let f = 0; f < binned.length; f++) {
      const offset = f * STRIDE;
      const last = binned[f].edges.length;
      let leftSum = leaf.sums[offset];
      let leftCount = leaf.counts[offset];
      for (let bin = 1; bin <= last; bin++) {
        leftSum += leaf.sums[offset + bin];
        leftCount += leaf.counts[offset + bin];
        if (leftCount < minLeaf) continue;
        const rightCount = members - leftCount;
        if (rightCount < minLeaf) break;
        const rightSum = total - leftSum;
        const gain = (leftSum * leftSum) / leftCount + (rightSum * rightSum) / rightCount - parent;
        if (gain > leaf.gain + 1e-9) {
          leaf.gain = gain;
          leaf.feature = f;
          leaf.bin = bin;
        }
      }
    }
  };

  const newLeaf = (node: number, start: number, end: number): Leaf => ({
    node, start, end, gain: 0, feature: -1, bin: 0,
    sums: new Float64Array(size), counts: new Float64Array(size),
  });

  for (let round = 0; round < rounds; round++) {
    for (let i = 0; i < rows; i++) {
      gradient[i] = target[i] > prediction[i] ? level : level - 1;
      order[i] = i;
    }
    const nodes: Node[] = [emptyNode()];
    const root = newLeaf(0, 0, rows);
    histogram(root);
    findSplit(root);
    const leaves = [root];

    while (leaves.length < maxLeaves) {
      let pick = 0;
      for (let i = 1; i < leaves.length; i++) if (leaves[i].gain > leaves[pick].gain) pick = i;
      const parent = leaves[pick];
      if (parent.gain <= 0) break;
      const { bins, edges } = binned[parent.feature];

      let write = parent.start;
      let spare = 0;
      for (let i = parent.start; i < parent.end; i++) {
        const row = order[i];
        if (bins[row] <= parent.bin) order[write++] = row;
        else scratch[spare++] = row;
      }
      order.set(scratch.subarray(0, spare), write);

      const left = newLeaf(nodes.length, parent.start, write);
      const right = newLeaf(nodes.length + 1, write, parent.end);
      nodes[parent.node] = {
        feature: parent.feature, threshold: edges[parent.bin - 1],
        left: left.node, right: right.node, value: 0,
      };
      nodes.push(emptyNode(), emptyNode());

      // Count the smaller side; the other is the parent minus it.
      const [small, large] = write - parent.start <= parent.end - write ? [left, right] : [right, left];
      histogram(small);
      for (let i = 0; i < size; i++) {
        large.sums[i] = parent.sums[i] - small.sums[i];
        large.counts[i] = parent.counts[i] - small.counts[i];
      }
      findSplit(left);
      findSplit(right);
      leaves[pick] = left;
      leaves.push(right);
    }

    for (const { node, start, end } of leaves) {
      const residuals = new Float64Array(end - start);
      for (let i = start; i < end; i++) residuals[i - start] = target[order[i]] - prediction[order[i]];
      const value = quantile(residuals, level) * learningRate;
      nodes[node].value = value;
      for (let i = start; i < end; i++) prediction[order[i]] += value;
    }
    trees.push(nodes);
  }
  return { base, trees };
}

const emptyNode = (): Node => ({ feature: -1, threshold: 0, left: -1, right: -1, value: 0 });

export function predictGbdt(model: GbdtModel, columns: Float64Array[], row: number): number {
  let result = model.base;
  for (const nodes of model.trees) {
    let node = nodes[0];
    while (node.feature >= 0) {
      // A missing value fails the comparison and goes left, as it did in training.
      node = nodes[columns[node.feature][row] > node.threshold ? node.right : node.left];
    }
    result += node.value;
  }
  return result;
}

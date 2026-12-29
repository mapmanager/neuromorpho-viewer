/**
 * How directly branches run outward from the soma.
 *
 * The root angle at a point is the angle between the branch and the straight line from
 * the soma through that point: 0 runs straight out, π straight back. Every angle is
 * weighted by cable length, so results do not depend on how closely points are spaced.
 */

import type { RadialSegment } from "./geometry.ts";

/** Bins of the root angle histogram from 0 to π. The TREES Toolbox uses 24, and the fitted bias depends on it. */
const BINS = 24;
/** Centripetal bias is searched between minus and plus this value. The bins cannot resolve a larger one. */
const MAX_BIAS = 500;

/** Mean root angle and centripetal bias of one tracing, or of one compartment. */
export interface RootAngles {
  /** Mean over all cable, in radians. */
  readonly meanRad: number;
  /** Concentration κ of the root angles around 0. Larger means branches run more directly outward. */
  readonly centripetalBias: number;
}

/**
 * Integral of the root angle along a straight segment, up to a position `s` measured
 * from the point nearest the soma. There the angle is atan2(offset, s).
 */
function angleIntegral(offset: number, s: number): number {
  const angle = s * Math.atan2(offset, s);
  return offset === 0 ? angle : angle + offset * Math.log(Math.hypot(s, offset));
}

/** Cable length in each root angle bin. Exact, because the angle only falls along a straight segment. */
function lengthByAngle(segments: readonly RadialSegment[]): number[] {
  const lengths = new Array<number>(BINS).fill(0);
  for (const { along, length, offset } of segments) {
    // Walk from the far end, where the angle is smallest, back to the start.
    let from = along + length;
    for (let bin = 0; bin < BINS; bin++) {
      const edge = bin === BINS - 1 ? along : offset / Math.tan((bin + 1) * Math.PI / BINS);
      const to = Math.min(from, Math.max(along, edge));
      lengths[bin] += from - to;
      from = to;
    }
  }
  return lengths;
}

/** Density of the root angle for a given bias: κ sin(x) exp(κ cos x) / (2 sinh κ), written to avoid overflow. */
function density(angle: number, bias: number): number {
  const size = Math.abs(bias);
  if (size < 1e-9) return Math.sin(angle) / 2;
  return size * Math.sin(angle) * Math.exp(bias * Math.cos(angle) - size) / -Math.expm1(-2 * size);
}

/** Least-squares fit of the density to the histogram, normalized as in the TREES Toolbox (`vonMises_tree`). */
function fitBias(lengths: readonly number[]): number {
  const width = Math.PI / BINS;
  // Area under straight lines joining the bin centers, which leaves out the outer half of the end bins.
  const area = width * (lengths.reduce((sum, length) => sum + length, 0) - (lengths[0] + lengths[BINS - 1]) / 2);
  const error = (bias: number) => lengths.reduce(
    (sum, length, bin) => sum + (length / area - density((bin + 0.5) * width, bias)) ** 2, 0);

  // Find the best of many starting values, evenly spaced in asinh so that small ones are close together.
  const steps = 200;
  const limit = Math.asinh(MAX_BIAS);
  const at = (step: number) => Math.sinh(limit * (2 * step / steps - 1));
  let best = 0;
  for (let step = 1; step <= steps; step++) if (error(at(step)) < error(at(best))) best = step;

  // Then narrow the interval around it by golden-section search.
  const ratio = (Math.sqrt(5) - 1) / 2;
  let low = at(Math.max(0, best - 1));
  let high = at(Math.min(steps, best + 1));
  while (high - low > 1e-7 * Math.max(1, Math.abs(low))) {
    const left = high - ratio * (high - low);
    const right = low + ratio * (high - low);
    if (error(left) < error(right)) high = right;
    else low = left;
  }
  return (low + high) / 2;
}

/**
 * Measure root angles over segments given relative to the soma's center.
 * The bias is that of Bird and Cuntz (2019), Cell Reports 27, 3081-3096. It could be found
 * without a histogram, from the mean cosine of the root angle. The fit is kept because that
 * gives different values, which could not be compared with published ones.
 * Both results assume that X, Y and Z share one unit. That unit does not matter.
 * @returns Null without any cable.
 */
export function rootAngles(segments: readonly RadialSegment[]): RootAngles | null {
  const total = segments.reduce((sum, { length }) => sum + length, 0);
  if (total === 0) return null;
  const integral = segments.reduce((sum, { along, length, offset }) =>
    sum + angleIntegral(offset, along + length) - angleIntegral(offset, along), 0);
  return { meanRad: integral / total, centripetalBias: fitBias(lengthByAngle(segments)) };
}

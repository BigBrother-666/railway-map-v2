import type { ExpressionSpecification } from 'maplibre-gl';
import type { ResolvedTheme } from '../theme';
import type { FeatureCollection, Heatmap, LineStringProps } from '../types';
import { CONTACT_SYSTEM_ID } from '../config';
import { computeVisibleContactEdges } from './visibility';

// Nearest-rank percentiles over physical segments, not over rendered features.
const anchors = [
  { rank: 0, light: '#fee5d9', dark: '#ffe1d4', width: 1 },
  { rank: 0.5, light: '#fca592', dark: '#ffb5a4', width: 1.1 },
  { rank: 0.75, light: '#fb6a4a', dark: '#ff8772', width: 1.25 },
  { rank: 0.9, light: '#de2d26', dark: '#ff594e', width: 1.5 },
  { rank: 0.95, light: '#b11218', dark: '#e54043', width: 1.75 },
  { rank: 1, light: '#67000d', dark: '#be3540', width: 2 },
] as const;

export type HeatStop = { count: number; light: string; dark: string; width: number };
export type ScaledHeatmap = Heatmap & { stops: HeatStop[]; visibleFeatures: number[] };

/** Resolve the same visible representative for both the map filter and the scale.
 * The response segments are sorted once on receipt; filtering preserves their count order. */
export function visibleHeatmap(heat: Heatmap, geo: FeatureCollection, hidden: Set<string>): ScaledHeatmap {
  const contacts = computeVisibleContactEdges(geo, heat.world, hidden);
  const counts: number[] = [];
  const visibleFeatures: number[] = [];
  for (const segment of heat.segments) {
    for (const index of segment.features) {
      const feature = geo.features[index];
      if (feature?.geometry?.type !== 'LineString') continue;
      const p = feature.properties as LineStringProps;
      if (p.world !== heat.world || (p.lineId === CONTACT_SYSTEM_ID ? !contacts.has(p.id) : hidden.has(p.lineId))) continue;
      visibleFeatures.push(index);
      counts.push(segment.count);
      break;
    }
  }
  return { ...heat, visibleFeatures, stops: heatStops(counts) };
}

/** Positive visible counts, in ascending order. */
export function heatStops(counts: readonly number[]): HeatStop[] {
  if (!counts.length) return [];
  const maximum = counts[counts.length - 1];
  // Uniform data has no relative hot spot; show one middle red at base width.
  if (counts[0] === maximum) return [{ ...anchors[2], count: maximum, width: 1 }];
  // Below 20 observations P95 is not distinct from the maximum by rank.
  const levels = counts.length < 20 ? [anchors[0], { ...anchors[2], rank: 0.5 }, anchors[5]] : anchors;
  const stops: HeatStop[] = [];
  for (const anchor of levels) {
    const count = counts[Math.max(0, Math.ceil(counts.length * anchor.rank) - 1)];
    // Keep the minimum pale and reserve the darkest red for the true maximum.
    if (count === maximum && anchor.rank !== 1) continue;
    if (stops.length && stops[stops.length - 1].count === count) continue;
    stops.push({ ...anchor, count });
  }
  return stops;
}

export function heatPaint(stops: HeatStop[], theme: ResolvedTheme, baseWidth: number) {
  const first = stops[0];
  if (stops.length < 2) {
    return { color: first?.[theme] ?? '#818288', width: baseWidth * (first?.width ?? 1) };
  }
  const color: ExpressionSpecification = ['interpolate', ['linear'], ['get', 'count']];
  const width: ExpressionSpecification = ['interpolate', ['linear'], ['get', 'count']];
  for (const stop of stops) {
    color.push(stop.count, stop[theme]);
    width.push(stop.count, baseWidth * stop.width);
  }
  return { color, width };
}

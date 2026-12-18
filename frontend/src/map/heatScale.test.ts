import { describe, expect, it } from 'vitest';
import { heatPaint, heatStops, visibleHeatmap } from './heatScale';
import type { FeatureCollection, Heatmap } from '../types';

const sortedCounts = (counts: number[]) => counts.filter(n => n > 0).sort((a,b) => a-b);

describe('physical segment heat scale', () => {
  it('uses nearest-rank anchors and keeps rare peaks distinct', () => {
    const counts = Array.from({ length: 100 }, (_, i) => i + 1).reverse();
    const stops = heatStops(sortedCounts(counts));
    expect(stops.map(s => s.count)).toEqual([1, 50, 75, 90, 95, 100]);
    const paint = heatPaint(stops, 'light', 3);
    expect(paint.width).toEqual(['interpolate', ['linear'], ['get', 'count'], 1, 3, 50, 3 * 1.1, 75, 3.75, 90, 4.5, 95, 5.25, 100, 6]);
    expect(heatPaint(stops, 'dark', 3).color).not.toEqual(paint.color);
  });

  it('uses three anchors for small worlds and ignores zero counts', () => {
    expect(heatStops([7, 7, 10, 16, 20, 23, 24, 25, 30, 33]).map(s => s.count)).toEqual([7, 20, 33]);
  });

  it('merges ties without losing the endpoints', () => {
    const stops = heatStops([...Array(16).fill(1), ...Array(4).fill(9)]);
    expect(stops.map(s => [s.count, s.width])).toEqual([[1, 1], [9, 2]]);
  });

  it('does not show a fictitious gradient for empty or uniform data', () => {
    expect(heatStops([])).toEqual([]);
    const stops = heatStops([4, 4, 4]);
    expect(stops.map(s => s.count)).toEqual([4]);
    expect(heatPaint(stops, 'light', 3)).toEqual({ color: stops[0].light, width: 3 });
  });

  it('rescales from visible physical segments, not every shared-track feature', () => {
    const geo = { type: 'FeatureCollection', features: ['B', 'A', 'B', 'A'].map((lineId, i) => ({
      type: 'Feature', geometry: { type: 'LineString', coordinates: [[0, 0], [1, 1]] },
      properties: { world: 'w', lineId, id: String(i), from: 'a', to: 'b', color: '#fff', length: 2 },
    })) } as FeatureCollection;
    const heat: Heatmap = { world: 'w', geoVersion: 'v', days: 0, start: 0, end: 1, rides: 100, max: 100,
      segments: [{ count: 1, features: [0] }, { count: 4, features: [1, 2] }, { count: 100, features: [3] }] };
    const visible = visibleHeatmap(heat, geo, new Set(['A']));
    expect(visible.visibleFeatures).toEqual([0, 2]);
    expect(visible.stops.map(s => s.count)).toEqual([1, 4]);
    expect(visibleHeatmap(heat, geo, new Set()).visibleFeatures).toEqual([0, 1, 3]);
    expect(visibleHeatmap(heat, geo, new Set(['A', 'B'])).stops).toEqual([]);
  });
});

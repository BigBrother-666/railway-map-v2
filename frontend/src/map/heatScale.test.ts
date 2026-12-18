import { describe, expect, it } from 'vitest';
import { heatPaint, heatStops } from './heatScale';

const segments = (counts: number[]) => counts.map(count => ({ count, features: [0, 1] }));

describe('physical segment heat scale', () => {
  it('uses nearest-rank anchors and keeps rare peaks distinct', () => {
    const counts = Array.from({ length: 100 }, (_, i) => i + 1).reverse();
    const stops = heatStops(segments(counts));
    expect(stops.map(s => s.count)).toEqual([1, 50, 75, 90, 95, 100]);
    const paint = heatPaint(stops, 'light', 3);
    expect(paint.width).toEqual(['interpolate', ['linear'], ['get', 'count'], 1, 3, 50, 3 * 1.1, 75, 3.75, 90, 4.5, 95, 5.25, 100, 6]);
    expect(heatPaint(stops, 'dark', 3).color).not.toEqual(paint.color);
  });

  it('uses three anchors for small worlds and ignores zero counts', () => {
    expect(heatStops(segments([0, 7, 7, 10, 16, 20, 23, 24, 25, 30, 33])).map(s => s.count)).toEqual([7, 20, 33]);
  });

  it('merges ties without losing the endpoints', () => {
    const stops = heatStops(segments([...Array(16).fill(1), ...Array(4).fill(9)]));
    expect(stops.map(s => [s.count, s.width])).toEqual([[1, 1], [9, 2]]);
  });

  it('does not show a fictitious gradient for empty or uniform data', () => {
    expect(heatStops([])).toEqual([]);
    const stops = heatStops(segments([4, 4, 4]));
    expect(stops.map(s => s.count)).toEqual([4]);
    expect(heatPaint(stops, 'light', 3)).toEqual({ color: stops[0].light, width: 3 });
  });
});

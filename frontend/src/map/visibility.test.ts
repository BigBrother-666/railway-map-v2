import { expect, it } from 'vitest';
import type { FeatureCollection } from '../types';
import { computeVisibleContactEdges, computeVisibleStationIds } from './visibility';

it('联络线经过中转道岔时，任一端线路隐藏则整组及孤立站隐藏', () => {
  const world = 'w';
  const features = ['A', 'X', 'B'].map((id) => ({
    type: 'Feature',
    geometry: { type: 'Point', coordinates: [0, 0] },
    properties: { id, world, type: id === 'X' ? 'switch' : 'station', lineIds: id === 'X' ? [] : [id] },
  }));
  const edges = [
    ['A', 'X'],
    ['X', 'B'],
  ].map(([from, to]) => ({
    type: 'Feature',
    geometry: {
      type: 'LineString',
      coordinates: [
        [0, 0],
        [1, 1],
      ],
    },
    properties: { id: from + to, lineId: 'contact', world, from, to },
  }));
  const fc = { type: 'FeatureCollection', features: [...features, ...edges] } as FeatureCollection;
  expect(computeVisibleContactEdges(fc, world, new Set())).toEqual(new Set(['AX', 'XB']));
  expect(computeVisibleStationIds(fc, world, new Set())).toEqual(new Set(['A', 'B']));
  expect(computeVisibleStationIds(fc, world, new Set(['B']))).toEqual(new Set());
  expect(computeVisibleContactEdges(fc, 'other', new Set())).toEqual(new Set());
});

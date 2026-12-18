import type { FeatureCollection, Line, LineStringProps, Train } from '../../types';
import type { RouteGraph } from '../../routing/graph';

export type Point2 = { x: number; z: number };
export interface AxisSegment {
  from: string;
  to: string;
  start: number;
  length: number;
  coords: Point2[];
}

interface StationMark {
  name: string;
  distance: number;
  progress: number;
}

export interface LineAxis {
  world: string;
  total: number;
  ring: boolean;
  intervalCount: number;
  segments: AxisSegment[];
  segmentByEdge: Map<string, AxisSegment>;
  stations: StationMark[];
}

export interface TrainMarker {
  train: Train;
  progress: number;
  distance: number;
  lane: number;
}

export function buildLineAxis(line: Line, fc: FeatureCollection, graph: RouteGraph): LineAxis | null {
  const featureIndex = buildFeatureIndex(line.id, fc, graph);
  if (featureIndex.features.length === 0) return null;

  const world = featureIndex.features[0].props.world;
  const rawStations = normalizeStationSequence(line);
  if (rawStations.length >= 2) {
    const ordered = buildStationOrderedAxis(line, graph, featureIndex, rawStations, world);
    if (ordered) return ordered;
  }

  return buildFeatureFallbackAxis(line, featureIndex, world);
}

function buildFeatureIndex(lineId: string, fc: FeatureCollection, graph: RouteGraph) {
  const byEdge = new Map<string, { props: LineStringProps; coords: Point2[] }>();
  const features: { props: LineStringProps; coords: Point2[] }[] = [];

  for (const feature of fc.features) {
    if (feature.geometry?.type !== 'LineString') continue;
    const props = feature.properties as LineStringProps;
    if (props.lineId !== lineId) continue;
    if (graph.isMainlineBypassSegment(props.from, props.to, props.lineId)) continue;
    const coords = ((feature.geometry as GeoJSON.LineString).coordinates as number[][])
      .map((coord) => ({ x: coord[0], z: coord[1] }))
      .filter((coord) => Number.isFinite(coord.x) && Number.isFinite(coord.z));
    if (coords.length < 2) continue;
    const item = { props, coords };
    features.push(item);
    byEdge.set(edgeKey(props.from, props.to), item);
  }

  return { byEdge, features };
}

function buildStationOrderedAxis(
  line: Line,
  graph: RouteGraph,
  featureIndex: ReturnType<typeof buildFeatureIndex>,
  stationNames: string[],
  world: string,
): LineAxis | null {
  const segments: AxisSegment[] = [];
  const segmentByEdge = new Map<string, AxisSegment>();
  const stationDistances: { name: string; distance: number }[] = [{ name: stationNames[0], distance: 0 }];
  let total = 0;

  for (let i = 0; i < stationNames.length - 1; i++) {
    const path = findLinePathBetweenStations(graph, line.id, stationNames[i], stationNames[i + 1]);
    if (!path || path.length < 2) return null;

    for (let j = 0; j < path.length - 1; j++) {
      const segment = buildAxisSegment(path[j], path[j + 1], total, graph, featureIndex);
      if (!segment) return null;
      segments.push(segment);
      segmentByEdge.set(edgeKey(segment.from, segment.to), segment);
      segmentByEdge.set(edgeKey(segment.to, segment.from), segment);
      total += segment.length;
    }
    stationDistances.push({ name: stationNames[i + 1], distance: total });
  }

  if (total <= 0 || segments.length === 0) return null;
  const visibleStations = stationDistances.filter(
    (station, index) =>
      !(line.ring && index === stationDistances.length - 1 && station.name === stationDistances[0].name),
  );
  const intervalCount = Math.max(1, line.ring ? visibleStations.length : visibleStations.length - 1);
  const stations = visibleStations.map((station, index) => ({
    name: station.name,
    distance: station.distance,
    progress: index / intervalCount,
  }));

  return { world, total, ring: line.ring, intervalCount, segments, segmentByEdge, stations };
}

function buildFeatureFallbackAxis(
  line: Line,
  featureIndex: ReturnType<typeof buildFeatureIndex>,
  world: string,
): LineAxis | null {
  const segments: AxisSegment[] = [];
  const segmentByEdge = new Map<string, AxisSegment>();
  let total = 0;

  for (const feature of featureIndex.features) {
    const length = feature.props.length > 0 ? feature.props.length : polylineLength(feature.coords);
    const segment: AxisSegment = {
      from: feature.props.from,
      to: feature.props.to,
      start: total,
      length,
      coords: feature.coords,
    };
    segments.push(segment);
    segmentByEdge.set(edgeKey(segment.from, segment.to), segment);
    segmentByEdge.set(edgeKey(segment.to, segment.from), segment);
    total += length;
  }

  if (total <= 0 || segments.length === 0) return null;
  const stationNames = normalizeStationSequence(line).filter(
    (name, index, arr) => !(line.ring && index === arr.length - 1 && name === arr[0]),
  );
  const intervalCount = Math.max(1, line.ring ? stationNames.length : stationNames.length - 1);
  const stations = stationNames.map((name, index) => ({
    name,
    distance: (index / intervalCount) * total,
    progress: index / intervalCount,
  }));

  return { world, total, ring: line.ring, intervalCount, segments, segmentByEdge, stations };
}

function buildAxisSegment(
  from: string,
  to: string,
  start: number,
  graph: RouteGraph,
  featureIndex: ReturnType<typeof buildFeatureIndex>,
): AxisSegment | null {
  const direct = featureIndex.byEdge.get(edgeKey(from, to));
  const reverse = featureIndex.byEdge.get(edgeKey(to, from));
  const feature = direct ?? reverse;

  if (feature) {
    const coords = direct ? feature.coords : [...feature.coords].reverse();
    return {
      from,
      to,
      start,
      length: feature.props.length > 0 ? feature.props.length : polylineLength(coords),
      coords,
    };
  }

  const fromNode = graph.nodes.get(from);
  const toNode = graph.nodes.get(to);
  if (!fromNode || !toNode) return null;
  const coords = [
    { x: fromNode.x, z: fromNode.z },
    { x: toNode.x, z: toNode.z },
  ];
  const link = graph.links(from).find((candidate) => candidate.to === to);
  return {
    from,
    to,
    start,
    length: link?.distance ?? polylineLength(coords),
    coords,
  };
}

function findLinePathBetweenStations(
  graph: RouteGraph,
  lineId: string,
  startName: string,
  endName: string,
): string[] | null {
  const starts = graph.stationNodes(startName).filter((id) => graph.nodes.get(id)?.lineIds.has(lineId));
  const targets = new Set(graph.stationNodes(endName).filter((id) => graph.nodes.get(id)?.lineIds.has(lineId)));
  if (starts.length === 0 || targets.size === 0) return null;

  const dist = new Map<string, number>();
  const prev = new Map<string, string | null>();
  const queue: { id: string; distance: number }[] = [];

  for (const start of starts) {
    dist.set(start, 0);
    prev.set(start, null);
    queue.push({ id: start, distance: 0 });
  }

  while (queue.length > 0) {
    let best = 0;
    for (let i = 1; i < queue.length; i++) if (queue[i].distance < queue[best].distance) best = i;
    const current = queue.splice(best, 1)[0];
    if (current.distance > (dist.get(current.id) ?? Infinity)) continue;
    if (targets.has(current.id)) return reconstructPath(current.id, prev);

    for (const link of graph.links(current.id)) {
      if (link.lineId !== lineId) continue;
      if (graph.isMainlineBypassSegment(link.from, link.to, link.lineId)) continue;
      const nextDistance = current.distance + link.distance;
      if (nextDistance < (dist.get(link.to) ?? Infinity)) {
        dist.set(link.to, nextDistance);
        prev.set(link.to, current.id);
        queue.push({ id: link.to, distance: nextDistance });
      }
    }
  }

  return null;
}

function reconstructPath(end: string, prev: Map<string, string | null>): string[] {
  const path: string[] = [];
  let current: string | null | undefined = end;
  while (current) {
    path.push(current);
    current = prev.get(current);
  }
  return path.reverse();
}

export function locateTrainOnAxis(train: Train, lineId: string, axis: LineAxis, threshold: number): TrainMarker | null {
  if (train.world !== axis.world || !train.head) return null;

  const routeSegments = segmentsFromRoute(train.routeNodeIds, axis);
  const hasRouteMatch = routeSegments.length > 0;
  const hasLineMatch = train.lineId === lineId;
  if (!hasRouteMatch && !hasLineMatch) return null;

  const point = { x: train.head.x, z: train.head.z };
  const candidates = hasRouteMatch ? routeSegments : axis.segments;
  const projection = bestProjection(point, candidates);
  if (!projection || projection.distance > threshold) return null;

  return {
    train,
    progress: distanceToStationProgress(axis, projection.segment.start + projection.along),
    distance: projection.distance,
    lane: 0,
  };
}

function distanceToStationProgress(axis: LineAxis, distance: number): number {
  const stations = axis.stations;
  if (stations.length < 2 || axis.total <= 0) return clamp(distance / Math.max(1, axis.total), 0, 1);

  const d = clamp(distance, 0, axis.total);
  if (!axis.ring && d <= stations[0].distance) return 0;

  for (let i = 0; i < stations.length - 1; i++) {
    const a = stations[i].distance;
    const b = stations[i + 1].distance;
    if (d >= a && d <= b) {
      const local = b > a ? (d - a) / (b - a) : 0;
      return clamp((i + local) / axis.intervalCount, 0, 1);
    }
  }

  if (axis.ring) {
    const last = stations[stations.length - 1];
    if (d >= last.distance) {
      const local = axis.total > last.distance ? (d - last.distance) / (axis.total - last.distance) : 0;
      return clamp((stations.length - 1 + local) / axis.intervalCount, 0, 1);
    }
  }

  return 1;
}

function segmentsFromRoute(routeNodeIds: string[] | undefined, axis: LineAxis): AxisSegment[] {
  if (!routeNodeIds || routeNodeIds.length < 2) return [];
  const segments: AxisSegment[] = [];
  const seen = new Set<AxisSegment>();
  for (let i = 0; i < routeNodeIds.length - 1; i++) {
    const segment = axis.segmentByEdge.get(edgeKey(routeNodeIds[i], routeNodeIds[i + 1]));
    if (segment && !seen.has(segment)) {
      seen.add(segment);
      segments.push(segment);
    }
  }
  return segments;
}

function bestProjection(point: Point2, segments: AxisSegment[]) {
  let best: { segment: AxisSegment; along: number; distance: number } | null = null;
  for (const segment of segments) {
    const projection = projectPointToAxisSegment(point, segment);
    if (!best || projection.distance < best.distance) best = { segment, ...projection };
  }
  return best;
}

export function projectPointToAxisSegment(point: Point2, segment: AxisSegment) {
  const geomLength = polylineLength(segment.coords);
  let best = { along: 0, distance: Infinity };
  let walked = 0;

  for (let i = 0; i < segment.coords.length - 1; i++) {
    const a = segment.coords[i];
    const b = segment.coords[i + 1];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const partLengthSq = dx * dx + dz * dz;
    if (partLengthSq <= 0) continue;
    const t = clamp(((point.x - a.x) * dx + (point.z - a.z) * dz) / partLengthSq, 0, 1);
    const px = a.x + dx * t;
    const pz = a.z + dz * t;
    const distance = Math.hypot(point.x - px, point.z - pz);
    const partLength = Math.sqrt(partLengthSq);
    const alongGeom = walked + partLength * t;
    const along = geomLength > 0 ? (alongGeom / geomLength) * segment.length : 0;
    if (distance < best.distance) best = { along, distance };
    walked += partLength;
  }

  return best;
}

export function assignTrainLanes(markers: TrainMarker[], clusterProgress: number): TrainMarker[] {
  const sorted = [...markers].sort((a, b) => a.progress - b.progress);
  const result: TrainMarker[] = [];
  let cluster: TrainMarker[] = [];
  const threshold = Math.max(0.005, clusterProgress);
  const flush = () => {
    const lanes = [0, -1, 1, -2, 2];
    cluster.forEach((marker, index) => result.push({ ...marker, lane: lanes[index % lanes.length] }));
    cluster = [];
  };

  for (const marker of sorted) {
    if (cluster.length === 0 || Math.abs(marker.progress - cluster[cluster.length - 1].progress) <= threshold) {
      cluster.push(marker);
    } else {
      flush();
      cluster.push(marker);
    }
  }
  flush();
  return result;
}

function normalizeStationSequence(line: Line): string[] {
  const stations = line.stations.filter(Boolean);
  if (line.ring && stations.length > 1 && stations[0] !== stations[stations.length - 1]) {
    return [...stations, stations[0]];
  }
  return stations;
}

export function polylineLength(coords: Point2[]): number {
  let total = 0;
  for (let i = 0; i < coords.length - 1; i++) {
    total += Math.hypot(coords[i + 1].x - coords[i].x, coords[i + 1].z - coords[i].z);
  }
  return total;
}

export function edgeKey(from: string, to: string): string {
  return `${from}__${to}`;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

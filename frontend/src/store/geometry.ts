import type { FeatureCollection, Line, LineStringProps, PointProps, RideHistoryItem, RouteGeometry } from '../types';
/** 按站名给 geojson 中每个车站 Point 要素写入别名属性 nameEn（原地修改；无对应别名则不写）。 */
export function attachStationNameEn(fc: FeatureCollection, aliases: Record<string, string>): void {
  for (const f of fc.features) {
    if (f.geometry?.type !== 'Point') continue;
    const p = f.properties as PointProps | null;
    if (!p || p.type !== 'station' || !p.name) continue;
    const en = aliases[p.name];
    if (en) p.nameEn = en;
  }
}

/** 线路配置中找不到线路时的兜底颜色（与插件 LineConfig.getColor 一致）。 */
const DEFAULT_LINE_COLOR = '#a9a9a9';

/**
 * 用线路配置颜色覆盖 geojson 轨道段的 color（原地修改）。
 * 线路颜色只以线路配置为准，修改颜色后插件无需重新遍历线路。
 */
export function attachLineColors(fc: FeatureCollection, lines: Line[]): void {
  const colors = new Map(lines.map((l) => [l.id, l.color]));
  for (const f of fc.features) {
    if (f.geometry?.type !== 'LineString') continue;
    const p = f.properties as LineStringProps | null;
    if (p) p.color = colors.get(p.lineId) || DEFAULT_LINE_COLOR;
  }
}

/** 乘车历史坐标快照按当前线路配置着色；线路已删除时保留快照中结算时的颜色。 */
export function withLineColors(geom: RouteGeometry, lines: Line[]): RouteGeometry {
  const colors = new Map(lines.map((l) => [l.id, l.color]));
  return { ...geom, segments: geom.segments.map((s) => ({ ...s, color: colors.get(s.lineId) || s.color })) };
}

/** 乘车历史所属世界：优先取坐标快照记录的世界，旧记录无快照时按节点在当前 geojson 中的世界反查。 */
export function historyWorld(item: RideHistoryItem, fc: FeatureCollection | null): string | undefined {
  if (item.geometry?.world) return item.geometry.world;
  if (!fc) return undefined;
  const ids = new Set(item.nodeIds);
  for (const f of fc.features) {
    if (f.geometry?.type !== 'Point') continue;
    const p = f.properties as PointProps | null;
    if (p?.id && p.world && ids.has(p.id)) return p.world;
  }
  return undefined;
}

/** 从 geojson 提取所有出现过的世界名（按首次出现顺序，首个即默认世界兜底）。 */
export function extractWorlds(fc: FeatureCollection): string[] {
  const set = new Set<string>();
  for (const f of fc.features) {
    const w = (f.properties as PointProps)?.world;
    if (w) set.add(w);
  }
  return [...set];
}

/** 从 geojson LineString 反推 lineId → 所属世界，用于按世界过滤线路列表。 */
export function extractLineWorlds(fc: FeatureCollection): Map<string, string> {
  const map = new Map<string, string>();
  for (const f of fc.features) {
    if (f.geometry?.type !== 'LineString') continue;
    const p = f.properties as LineStringProps;
    if (p?.lineId && p.world && !map.has(p.lineId)) map.set(p.lineId, p.world);
  }
  return map;
}

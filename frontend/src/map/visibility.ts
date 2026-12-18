import type { FeatureCollection, LineStringProps, PointProps } from '../types';
import { CONTACT_SYSTEM_ID } from '../config';
/**
 * 计算当前世界下应显示的联络线段 edge id 集合。
 *
 * 联络线两端节点通常是道岔：有的道岔本身挂在普通线路上（PointProps.lineIds，排除 contact 自身），
 * 有的则是「纯中转道岔」——不属于任何普通线路，只作为两条联络线之间的连接点（联络线链式相连）。
 *
 * 规则：把「经纯中转道岔互连」的联络线段并为一组，组的边界是挂有普通线路的<b>终端节点</b>；
 * 当且仅当该组所有终端节点都仍有可见普通线路时，整组联络线显示——任一终端的普通线路全被隐藏，则整组隐藏。
 * 这样链中间的纯中转道岔（无普通线路）不会被误判为「不可见」而拖垮整条链。
 */
export function computeVisibleContactEdges(
  fc: FeatureCollection | null,
  world: string,
  hidden: Set<string>,
): Set<string> {
  const result = new Set<string>();
  if (!fc) return result;

  // 节点 id → 关联的非联络线 lineId 列表（当前世界）
  const nodeNormalLines = new Map<string, string[]>();
  for (const f of fc.features) {
    if (f.geometry?.type !== 'Point') continue;
    const p = f.properties as PointProps;
    if (p.world !== world || !p.id) continue;
    nodeNormalLines.set(
      p.id,
      (p.lineIds ?? []).filter((id) => id !== CONTACT_SYSTEM_ID),
    );
  }
  const hasNormalLine = (id: string) => (nodeNormalLines.get(id)?.length ?? 0) > 0;
  // 终端节点可见：至少一条普通线路未被隐藏（与车站显隐口径一致）。
  const terminalVisible = (id: string) => (nodeNormalLines.get(id) ?? []).some((lineId) => !hidden.has(lineId));

  // 收集当前世界所有联络线段，并建立「节点 → 关联联络线段索引」邻接。
  const contactEdges: { id: string; from: string; to: string }[] = [];
  const nodeContactEdges = new Map<string, number[]>();
  for (const f of fc.features) {
    if (f.geometry?.type !== 'LineString') continue;
    const l = f.properties as LineStringProps;
    if (l.lineId !== CONTACT_SYSTEM_ID || l.world !== world || !l.id) continue;
    const idx = contactEdges.length;
    contactEdges.push({ id: l.id, from: l.from, to: l.to });
    for (const n of [l.from, l.to]) {
      const arr = nodeContactEdges.get(n) ?? [];
      arr.push(idx);
      nodeContactEdges.set(n, arr);
    }
  }

  // 逐组 BFS：只经纯中转道岔（无普通线路）跨到相邻联络线段，终端节点作为边界不跨越。
  const visited = new Array(contactEdges.length).fill(false);
  for (let start = 0; start < contactEdges.length; start++) {
    if (visited[start]) continue;
    const group: number[] = [];
    const terminals = new Set<string>();
    const stack = [start];
    visited[start] = true;
    while (stack.length) {
      const ei = stack.pop() as number;
      group.push(ei);
      const e = contactEdges[ei];
      for (const n of [e.from, e.to]) {
        if (hasNormalLine(n)) {
          terminals.add(n); // 终端：不再向外扩散
          continue;
        }
        for (const adj of nodeContactEdges.get(n) ?? []) {
          if (!visited[adj]) {
            visited[adj] = true;
            stack.push(adj);
          }
        }
      }
    }
    // 组可见：存在终端且所有终端仍有可见普通线路。
    const groupVisible = terminals.size > 0 && [...terminals].every((n) => terminalVisible(n));
    if (groupVisible) for (const ei of group) result.add(contactEdges[ei].id);
  }
  return result;
}

/** 当前世界下，仍有至少一条可见线路连接的车站节点 id。 */
export function computeVisibleStationIds(
  fc: FeatureCollection | null,
  world: string,
  hidden: Set<string>,
): Set<string> {
  const result = new Set<string>();
  if (!fc) return result;
  // 该世界所有车站节点 id
  const stationIds = new Set<string>();
  for (const f of fc.features) {
    if (f.geometry?.type !== 'Point') continue;
    const p = f.properties as PointProps;
    if (p.type === 'station' && p.world === world && p.id) stationIds.add(p.id);
  }
  // 联络线段不受 hiddenLines 直接控制，其可见性由 computeVisibleContactEdges 单独判定；
  // 若沿用 hidden.has(contact)（恒 false）会把联络线当作永远可见的边，导致普通线路全隐藏后
  // 仅靠联络线相连的孤立车站不消失（问题 3）。故用可见联络线集合判断这类边。
  const visibleContact = computeVisibleContactEdges(fc, world, hidden);
  // 遍历可见边，把端点是车站的标记为可见
  for (const f of fc.features) {
    if (f.geometry?.type !== 'LineString') continue;
    const l = f.properties as LineStringProps;
    if (l.world !== world) continue;
    const visible = l.lineId === CONTACT_SYSTEM_ID ? visibleContact.has(l.id) : !hidden.has(l.lineId);
    if (!visible) continue;
    if (stationIds.has(l.from)) result.add(l.from);
    if (stationIds.has(l.to)) result.add(l.to);
  }
  return result;
}

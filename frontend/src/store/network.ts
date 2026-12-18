import { api } from '../api/client';
import { RouteGraph } from '../routing/graph';
import { getConfig, setRuntimeConfig } from '../config';
import type { Slice } from './state';
import { attachStationNameEn, attachLineColors, extractWorlds, extractLineWorlds } from './geometry';

export const createNetworkSlice: Slice<
  | 'meta'
  | 'geojson'
  | 'graph'
  | 'lines'
  | 'systems'
  | 'systemMap'
  | 'reverseSet'
  | 'stationAliases'
  | 'stationGroups'
  | 'loading'
  | 'loadError'
  | 'worlds'
  | 'currentWorld'
  | 'lineWorlds'
  | 'hiddenLines'
  | 'init'
  | 'setWorld'
  | 'toggleLine'
  | 'setSystemVisible'
> = (set, get) => ({
  meta: null,
  geojson: null,
  graph: null,
  lines: [],
  systems: [],
  systemMap: new Map(),
  reverseSet: new Set(),
  stationAliases: {},
  stationGroups: {},
  loading: false,
  loadError: null,

  worlds: [],
  currentWorld: getConfig().defaultWorld,
  lineWorlds: new Map(),

  hiddenLines: new Set(),

  async init() {
    set({ loading: true, loadError: null });
    try {
      const frontendConfig = await api.config();
      setRuntimeConfig(frontendConfig);
      const [meta, geojson, lines, systems, stations] = await Promise.all([
        api.meta(),
        api.geojson(),
        api.lines(),
        api.systems(),
        // 别名 / 站组非必需：拉取失败时按无数据处理，不影响地图加载
        api.stations().catch(() => ({ aliases: {}, groups: {} })),
      ]);
      const stationAliases = stations.aliases ?? {};
      const stationGroups = stations.groups ?? {};
      attachStationNameEn(geojson, stationAliases);
      attachLineColors(geojson, lines);
      const graph = RouteGraph.fromFeatureCollection(geojson);
      const systemMap = new Map(systems.map((s) => [s.id, s]));
      const reverseSet = new Set<string>();
      for (const line of lines) {
        for (const st of line.reverseStations ?? []) {
          reverseSet.add(`${line.id}|${st}`);
        }
      }
      const worlds = extractWorlds(geojson);
      const lineWorlds = extractLineWorlds(geojson);
      set({
        meta,
        geojson,
        graph,
        lines,
        systems,
        systemMap,
        reverseSet,
        stationAliases,
        stationGroups,
        worlds,
        lineWorlds,
        currentWorld: worlds.includes(get().currentWorld)
          ? get().currentWorld
          : (worlds[0] ?? getConfig().defaultWorld),
        loading: false,
      });
    } catch (e) {
      set({ loading: false, loadError: e instanceof Error ? e.message : String(e) });
    }
    // 登录态（失败忽略，按未登录处理）
    get().refreshPlayer();
  },

  setWorld(world) {
    // 切换世界：只要侧栏处于打开状态（任意内容），一律关闭并清理其选择 / 高亮 / 查询，
    // 避免残留内容或折叠按钮（如列车详情切世界后面板内容消失、折叠按钮却仍在）。
    if (get().sidebar !== 'idle') {
      get().closeSidebar();
    }
    set({ currentWorld: world, selectedTrainId: null });
  },

  toggleLine(lineId) {
    const hidden = new Set(get().hiddenLines);
    if (hidden.has(lineId)) hidden.delete(lineId);
    else hidden.add(lineId);
    set({ hiddenLines: hidden });
  },

  setSystemVisible(systemId, visible) {
    const hidden = new Set(get().hiddenLines);
    for (const line of get().lines) {
      if (line.systemId === systemId) {
        if (visible) hidden.delete(line.id);
        else hidden.add(line.id);
      }
    }
    set({ hiddenLines: hidden });
  },
});

import { api, ApiError } from '../api/client';
import { getConfig } from '../config';
import type { Slice } from './state';
// 路线查询请求的 AbortController：新查询发起前先中止上一个，配合后端「取消同玩家旧查询」双重保证只应用最新结果。
let routeQueryAbort: AbortController | null = null;

export const createSelectionSlice: Slice<
  | 'sidebar'
  | 'sidebarCollapsed'
  | 'selectedStation'
  | 'selectedLineId'
  | 'highlightLineId'
  | 'startStation'
  | 'endStation'
  | 'nextPick'
  | 'candidates'
  | 'selectedRouteIndex'
  | 'searching'
  | 'searchError'
  | 'lineFocusSeq'
  | 'stationFocus'
  | 'clickStation'
  | 'clickLine'
  | 'highlightLine'
  | 'selectSearchLine'
  | 'focusStation'
  | 'openRoutePanel'
  | 'setEndpoint'
  | 'swapEndpoints'
  | 'computeRoutes'
  | 'selectRoute'
  | 'closeSidebar'
  | 'setSidebarCollapsed'
> = (set, get) => ({
  sidebar: 'idle',
  sidebarCollapsed: false,
  selectedStation: null,
  selectedLineId: null,
  highlightLineId: null,
  startStation: null,
  endStation: null,
  nextPick: 'start',
  candidates: [],
  selectedRouteIndex: null,
  searching: false,
  searchError: null,

  lineFocusSeq: 0,
  stationFocus: null,

  clickStation(name) {
    const state = get();
    if (state.sidebar === 'route') {
      // 路线查询中：点击车站设为「下一个待填」端点
      set({ sidebarCollapsed: false });
      state.setEndpoint(state.nextPick, name);
      return;
    }
    set({
      sidebar: 'station',
      sidebarCollapsed: false,
      selectedStation: name,
      selectedLineId: null,
      highlightLineId: null,
      selectedTrainId: null,
      trackingTrainId: null,
    });
  },

  clickLine(lineId) {
    // 路线查询打开时禁用线路点击，避免用户选点时误点到线路。
    if (get().sidebar === 'route') return;
    // 点击地图线路：打开线路详情并高亮该线路（任务 1）。
    set({
      sidebar: 'line',
      sidebarCollapsed: false,
      selectedLineId: lineId,
      highlightLineId: lineId,
      selectedStation: null,
      selectedTrainId: null,
      trackingTrainId: null,
    });
  },

  highlightLine(lineId) {
    set({ highlightLineId: lineId });
  },

  selectSearchLine(lineId) {
    // 搜索选中线路：效果同点击地图线路；与 clickLine 不同的是路线查询中也生效（先关闭查询面板），
    // 线路不在当前世界时先切到所属世界。
    const world = get().lineWorlds.get(lineId) ?? get().currentWorld;
    if (get().sidebar !== 'idle') get().closeSidebar();
    set({
      currentWorld: world,
      sidebar: 'line',
      sidebarCollapsed: false,
      selectedLineId: lineId,
      highlightLineId: lineId,
      lineFocusSeq: get().lineFocusSeq + 1,
    });
  },

  focusStation(world, name) {
    // 搜索选中车站：打开车站面板（同点击地图车站），并框选该世界内全部同名站台（自动确定缩放）；跨世界时先切世界。
    // 与 selectSearchLine 一致：路线查询中也生效（先关闭查询面板），而不是把车站填为起终点。
    if (world !== get().currentWorld) get().setWorld(world);
    if (get().sidebar === 'route') get().closeSidebar();
    get().clickStation(name);
    set({ stationFocus: { name, seq: (get().stationFocus?.seq ?? 0) + 1 } });
  },

  openRoutePanel(presetEnd) {
    set({
      sidebar: 'route',
      sidebarCollapsed: false,
      endStation: presetEnd ?? get().endStation,
      nextPick: 'start',
      candidates: [],
      selectedRouteIndex: null,
      searching: false,
      searchError: null,
      selectedLineId: null,
      highlightLineId: null,
      trackingTrainId: null,
    });
  },

  setEndpoint(role, name) {
    if (role === 'start') {
      set({ startStation: name, nextPick: 'end' });
    } else {
      set({ endStation: name, nextPick: 'start' });
    }
    const { startStation, endStation } = get();
    if (startStation && endStation) {
      get().computeRoutes();
    }
  },

  swapEndpoints() {
    const { startStation, endStation } = get();
    set({ startStation: endStation, endStation: startStation });
    if (endStation && startStation) {
      get().computeRoutes();
    }
  },

  async computeRoutes() {
    const { startStation, endStation, player } = get();
    if (!startStation || !endStation) {
      set({ candidates: [], selectedRouteIndex: null, searching: false, searchError: null });
      return;
    }
    if (!player) {
      set({ candidates: [], selectedRouteIndex: null, searching: false, searchError: '请先登录后查询路线' });
      return;
    }
    const cfg = getConfig();
    // 中止上一次尚未完成的查询（配合后端「取消同玩家旧查询」双重保证只应用最新结果）。
    routeQueryAbort?.abort();
    const controller = new AbortController();
    routeQueryAbort = controller;
    // 区分「被下一次查询取代」（该静默）与「自己超时」（该提示，否则界面查询中动画会卡死不消失）：
    // 前者的判据是 routeQueryAbort 已指向别的 controller；后者用独立标记记录。
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, cfg.routeSearchTimeoutMs);
    set({ searching: true, searchError: null, candidates: [], selectedRouteIndex: null });
    try {
      const candidates = await api.routeQuery(startStation, endStation, controller.signal);
      if (routeQueryAbort !== controller) return; // 已被更新的查询取代，丢弃本次结果
      set({ candidates, selectedRouteIndex: candidates.length > 0 ? 0 : null, searching: false, searchError: null });
    } catch (e) {
      if (routeQueryAbort !== controller) return; // 已被更新的查询取代，静默忽略
      let searchError = '路线查询失败，请重试';
      if (timedOut) {
        searchError = `路线查询超时（超过 ${(cfg.routeSearchTimeoutMs / 1000).toFixed(0)} 秒），请稍后重试或更换起终点`;
      } else if (e instanceof ApiError) {
        if (e.status === 401) searchError = '请重新登录后查询路线';
        else if (e.status === 429) searchError = '查询过于频繁，请稍后重试';
        else if (e.status === 504) searchError = '路线计算超时，请稍后重试或更换起终点';
      }
      set({ candidates: [], selectedRouteIndex: null, searching: false, searchError });
    } finally {
      clearTimeout(timer);
      if (routeQueryAbort === controller) routeQueryAbort = null;
    }
  },

  selectRoute(index) {
    set({ selectedRouteIndex: index });
  },

  closeSidebar() {
    set({
      sidebar: 'idle',
      sidebarCollapsed: false,
      selectedStation: null,
      selectedLineId: null,
      highlightLineId: null,
      selectedTrainId: null,
      trackingTrainId: null,
      // 关闭面板时清空查询与高亮，地图恢复正常（问题 1）
      startStation: null,
      endStation: null,
      candidates: [],
      selectedRouteIndex: null,
      nextPick: 'start',
      selectedHistoryId: null,
    });
  },

  setSidebarCollapsed(collapsed) {
    set({ sidebarCollapsed: collapsed });
  },
});

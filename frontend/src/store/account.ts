import { api, ApiError } from '../api/client';
import type { Slice } from './state';
import { withLineColors, historyWorld } from './geometry';
// Toast 自增 id：即使连续弹出相同内容，id 变化也能让提示组件重新计时。
let toastSeq = 0;

export const createAccountSlice: Slice<
  | 'player'
  | 'rideHistory'
  | 'historyLoading'
  | 'selectedHistoryId'
  | 'toast'
  | 'refreshPlayer'
  | 'logout'
  | 'loadRideHistory'
  | 'openRideHistory'
  | 'selectHistory'
  | 'showToast'
  | 'dismissToast'
> = (set, get) => ({
  player: null,
  rideHistory: null,
  historyLoading: false,
  selectedHistoryId: null,

  toast: null,

  async refreshPlayer() {
    try {
      const player = await api.me();
      set({ player });
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        set({ player: null });
      }
    }
  },

  async logout() {
    await api.logout();
    set({ player: null, rideHistory: null, selectedHistoryId: null });
  },

  async loadRideHistory(page = 1) {
    set({ historyLoading: true });
    try {
      const rideHistory = await api.rideHistory(page, 10);
      set({ rideHistory, historyLoading: false });
    } catch {
      set({ historyLoading: false });
    }
  },

  async openRideHistory() {
    set({
      sidebar: 'history',
      sidebarCollapsed: false,
      selectedTrainId: null,
      trackingTrainId: null,
      candidates: [],
      selectedRouteIndex: null,
      selectedHistoryId: null,
      searching: false,
      searchError: null,
      selectedLineId: null,
      highlightLineId: null,
    });
    await get().loadRideHistory(1);
  },

  selectHistory(item) {
    // geojson 更新后历史节点序列可能对不上当前图（中间增删节点 / 线路被删）：
    // 有坐标快照则改用快照渲染；旧记录无快照时用当前图最短路修补节点序列兜底。
    const graph = get().graph;
    const intact = !graph || graph.hasAllEdges(item.nodeIds);
    const historyGeometry = !intact && item.geometry ? withLineColors(item.geometry, get().lines) : undefined;
    const nodeIds = intact || historyGeometry ? item.nodeIds : graph.repairPath(item.nodeIds);
    // 历史不在当前世界时切到其所属世界（直接改 currentWorld，不走 setWorld，避免关闭历史面板）。
    const world = historyWorld(item, get().geojson) ?? get().currentWorld;
    set({
      currentWorld: world,
      selectedHistoryId: item.id,
      trackingTrainId: null,
      candidates: [
        {
          stations: [item.startStation, item.endStation],
          stationSteps: [{ stationName: item.startStation }, { stationName: item.endStation }],
          nodeIds,
          historyGeometry,
          // 逐段 lineId 只对原始节点序列有效；修补过的序列改用经过线路约束推断
          lineIdSequence: nodeIds === item.nodeIds ? (item.segmentLineIds ?? []) : [],
          allowedLineIds: item.lineIds,
          distance: item.distance,
          segments: [],
          estimatedFare: item.paidFare ?? 0,
          // 快速车历史：路线中途站淡化，仅起终点不透明。
          expressRoute: item.express,
        },
      ],
      selectedRouteIndex: 0,
    });
  },

  showToast(kind, message) {
    set({ toast: { id: ++toastSeq, kind, message } });
  },

  dismissToast() {
    set({ toast: null });
  },
});

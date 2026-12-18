import type { Slice } from './state';

export const createTrainsSlice: Slice<
  | 'trains'
  | 'selectedTrainId'
  | 'trainFocusMode'
  | 'trainFocusSeq'
  | 'trackingTrainId'
  | 'upsertTrains'
  | 'removeTrains'
  | 'selectTrain'
  | 'openTrainList'
  | 'focusTrain'
  | 'toggleTrainTracking'
> = (set, get) => ({
  trains: new Map(),
  selectedTrainId: null,
  trainFocusMode: 'route',
  trainFocusSeq: 0,
  trackingTrainId: null,

  upsertTrains(list) {
    const trains = new Map(get().trains);
    for (const t of list) {
      if (t.trainId) trains.set(t.trainId, t);
    }
    set({ trains });
  },

  removeTrains(ids) {
    const trains = new Map(get().trains);
    for (const id of ids) trains.delete(id);
    const removedSelected = ids.includes(get().selectedTrainId ?? '');
    const removedTracking = ids.includes(get().trackingTrainId ?? '');
    if (removedSelected && get().sidebar === 'train') {
      // 正在跟踪的列车被销毁：整体关闭列车信息面板（含折叠按钮），而非留下空面板。
      get().closeSidebar();
      set({ trains });
    } else {
      set({
        trains,
        selectedTrainId: removedSelected ? null : get().selectedTrainId,
        trackingTrainId: removedTracking ? null : get().trackingTrainId,
      });
    }
  },

  selectTrain(id) {
    // 地图上点击列车：框选整条路线（沿用既有镜头行为）。清除线路高亮，避免与列车路线高亮叠加。
    set({
      selectedTrainId: id,
      trainFocusMode: 'route',
      sidebar: id ? 'train' : get().sidebar,
      sidebarCollapsed: id ? false : get().sidebarCollapsed,
      selectedLineId: null,
      highlightLineId: null,
      trackingTrainId: null,
    });
  },

  openTrainList() {
    set({
      sidebar: 'trains',
      sidebarCollapsed: false,
      selectedTrainId: null,
      trackingTrainId: null,
      candidates: [],
      selectedRouteIndex: null,
      searching: false,
      searchError: null,
      selectedLineId: null,
      highlightLineId: null,
    });
  },

  focusTrain(id) {
    const train = get().trains.get(id);
    if (!train) return;
    // 列车列表点击：若不在当前世界则切到对应世界，并要求地图居中到列车位置。
    set({
      currentWorld: train.world,
      selectedTrainId: id,
      trainFocusMode: 'center',
      trainFocusSeq: get().trainFocusSeq + 1,
      trackingTrainId: null,
      sidebar: 'train',
      sidebarCollapsed: false,
      selectedLineId: null,
      highlightLineId: null,
    });
  },

  toggleTrainTracking(id) {
    const train = get().trains.get(id);
    if (!train) return;
    const enabled = get().trackingTrainId !== id;
    set({
      currentWorld: train.world,
      selectedTrainId: id,
      trainFocusMode: 'center',
      trainFocusSeq: enabled ? get().trainFocusSeq + 1 : get().trainFocusSeq,
      trackingTrainId: enabled ? id : null,
      sidebar: 'train',
      sidebarCollapsed: false,
      selectedLineId: null,
      highlightLineId: null,
    });
  },
});

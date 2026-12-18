import type { StateCreator } from 'zustand';
import { RouteGraph } from '../routing/graph';
import type {
  FeatureCollection,
  Line,
  Meta,
  Player,
  RailwaySystem,
  RideHistoryItem,
  RideHistoryResponse,
  RoutePath,
  Train,
} from '../types';
/** 侧栏模式：车站信息 / 路线查询 / 列车信息 / 实时列车列表 / 乘车历史 / 空。 */
export type SidebarMode = 'idle' | 'station' | 'line' | 'route' | 'train' | 'trains' | 'history';

/** 列车高亮后的镜头意图：center=居中到列车位置（列表点击）；route=框选整条路线（地图点击）。 */
export type TrainFocusMode = 'center' | 'route';

/** 顶部临时提示（如登录成功 / 失败）。id 用于触发重复提示的重新计时。 */
export interface Toast {
  id: number;
  kind: 'success' | 'error';
  message: string;
}

/** 选点角色。 */
type Endpoint = 'start' | 'end';

export interface AppState {
  // --- 数据 ---
  meta: Meta | null;
  geojson: FeatureCollection | null;
  graph: RouteGraph | null;
  lines: Line[];
  systems: RailwaySystem[];
  systemMap: Map<string, RailwaySystem>;
  /** 折返站集合，key = `${lineId}|${stationName}`，寻路时跳过。 */
  reverseSet: Set<string>;
  /** 中文站名 → 英文站名（来自 /stations，页面加载时取一次）。 */
  stationAliases: Record<string, string>;
  /** 组名 → 组内站名列表（来自 /stations）。 */
  stationGroups: Record<string, string[]>;
  loading: boolean;
  loadError: string | null;

  // --- 世界 ---
  worlds: string[];
  currentWorld: string;
  /** lineId → 所属世界（由 geojson LineString 反推），用于按世界过滤线路列表。 */
  lineWorlds: Map<string, string>;

  // --- 图层可见性（lineId → 是否显示） ---
  hiddenLines: Set<string>;

  // --- 侧栏 / 选择 ---
  sidebar: SidebarMode;
  /** 左侧栏是否折叠（打开面板 / 点击地图要素时自动展开）。 */
  sidebarCollapsed: boolean;
  selectedStation: string | null; // 点击车站面板显示的站名
  selectedLineId: string | null; // 点击线路面板显示的线路 id
  /** 需要高亮的线路 id（点击地图线路 / 线路面板 / 车站面板线路名时设置）。 */
  highlightLineId: string | null;
  startStation: string | null;
  endStation: string | null;
  nextPick: Endpoint; // 下次点击地图车站设为起点还是终点
  candidates: RoutePath[];
  selectedRouteIndex: number | null;
  searching: boolean; // 路线查询进行中（显示查询中动画）
  searchError: string | null; // 查询失败/超时提示（null 表示无错误）

  // --- 列车 ---
  trains: Map<string, Train>;
  selectedTrainId: string | null;
  /** 选中列车后的镜头意图，供地图决定居中还是框选路线。 */
  trainFocusMode: TrainFocusMode;
  /** 列车聚焦序号：即使重复点击同一列车，也能触发地图再次居中。 */
  trainFocusSeq: number;
  /** 持续跟踪中的列车 id。 */
  trackingTrainId: string | null;

  // --- 地图搜索 ---
  /** 线路聚焦序号：搜索重复选中同一线路时也能让地图再次框选。 */
  lineFocusSeq: number;
  /** 搜索选中车站后的镜头目标（站名，当前世界内框选全部同名站台）；seq 变化触发地图移动。 */
  stationFocus: { name: string; seq: number } | null;

  // --- 登录 ---
  player: Player | null;
  rideHistory: RideHistoryResponse | null;
  historyLoading: boolean;
  selectedHistoryId: number | null;

  // --- 顶部提示 ---
  toast: Toast | null;

  // --- actions ---
  init: () => Promise<void>;
  setWorld: (world: string) => void;
  toggleLine: (lineId: string) => void;
  setSystemVisible: (systemId: string, visible: boolean) => void;

  clickStation: (name: string) => void;
  clickLine: (lineId: string) => void;
  highlightLine: (lineId: string | null) => void;
  selectSearchLine: (lineId: string) => void;
  focusStation: (world: string, name: string) => void;
  openRoutePanel: (presetEnd?: string) => void;
  setEndpoint: (role: Endpoint, name: string | null) => void;
  swapEndpoints: () => void;
  computeRoutes: () => Promise<void>;
  selectRoute: (index: number | null) => void;
  closeSidebar: () => void;
  setSidebarCollapsed: (collapsed: boolean) => void;

  upsertTrains: (trains: Train[]) => void;
  removeTrains: (ids: string[]) => void;
  selectTrain: (id: string | null) => void;
  openTrainList: () => void;
  focusTrain: (id: string) => void;
  toggleTrainTracking: (id: string) => void;

  refreshPlayer: () => Promise<void>;
  logout: () => Promise<void>;
  loadRideHistory: (page?: number) => Promise<void>;
  openRideHistory: () => Promise<void>;
  selectHistory: (item: RideHistoryItem) => void;

  showToast: (kind: Toast['kind'], message: string) => void;
  dismissToast: () => void;
}

export type Slice<K extends keyof AppState> = StateCreator<AppState, [], [], Pick<AppState, K>>;

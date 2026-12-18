/**
 * 与后端契约一一对应的共享类型（见 FRONTEND_PROMPT.md §四）。
 */

/** 点（车站 / 道岔）节点属性。 */
export interface PointProps {
  id: string;
  type: 'station' | 'switch';
  world: string;
  name?: string;
  /** 车站别名（前端按 /stations 的 aliases 以 name 匹配写入，非 geojson 原生字段）。 */
  nameEn?: string;
  lineIds?: string[];
  railwaySystemIds?: string[];
  prev?: string[];
  next?: string[];
  stationIds?: string[];
  mergedCount?: number;
  /** 渲染态：高亮线路时非高亮车站淡化（由 MapController 写入，非后端字段）。 */
  dim?: boolean;
}

/** 线（轨道段）属性。 */
export interface LineStringProps {
  id: string;
  from: string;
  to: string;
  lineId: string;
  world: string;
  railwaySystemId?: string;
  color: string;
  length: number;
  layer?: number;
  /** 正线 / 停靠线标记：main 正线（跨站直通）、siding 停靠线（进站道岔到第一个 platform），普通段缺省。 */
  track?: 'main' | 'siding';
}

export type Feature = GeoJSON.Feature<GeoJSON.Geometry, PointProps | LineStringProps>;
export type FeatureCollection = GeoJSON.FeatureCollection<GeoJSON.Geometry, PointProps | LineStringProps> & {
  geoVersion?: string;
};

export interface Heatmap {
  world: string;
  geoVersion: string;
  days: number;
  start: number;
  end: number;
  rides: number;
  max: number;
  segments: { features: number[]; count: number }[];
}

/** 线路（GET /api/v1/lines）。 */
export interface Line {
  id: string;
  name: string;
  color: string;
  systemId: string;
  stations: string[];
  ring: boolean;
  /** 折返站（:RV）干净站名，寻路时跳过（与插件同步）。 */
  reverseStations?: string[];
  /** 仅展示线路：只在地图上展示，寻路 / 购票不经过该线路。 */
  displayOnly?: boolean;
}

/** 铁路系统（GET /api/v1/systems）。 */
/** 车站别名映射与站组（GET /stations）。 */
export interface StationsInfo {
  /** 中文站名 → 英文站名。 */
  aliases: Record<string, string>;
  /** 组名 → 组内站名列表（站组内可换乘）。 */
  groups: Record<string, string[]>;
}

export interface RailwaySystem {
  id: string;
  name: string;
  pricePerKm: number | null;
  logoUrl: string | null;
}

/** 元信息（GET /api/v1/meta）。 */
export interface Meta {
  geoVersion: string;
  online: boolean;
  serverTime: number;
}

/** 路径查询结果（本地寻路与 /route/query 统一结构，见 §4.6）。 */
export interface RouteSegment {
  lineId: string;
  distance: number;
  systemId: string;
}

export interface StationStep {
  stationName: string;
  departLineId?: string;
}

export interface FareDetail {
  systemId: string;
  systemName: string;
  distance: number;
  price: number;
  rate: number;
}

export interface RoutePath {
  stations: string[];
  stationSteps?: StationStep[];
  nodeIds: string[];
  lineIdSequence: string[];
  distance: number;
  segments: RouteSegment[];
  fareDetails?: FareDetail[];
  estimatedFare: number;
  /** 候选类型：直达（默认）或联程票。联程票时 journey 字段携带各段与换乘站。 */
  kind?: 'direct' | 'through';
  /** kind==='through' 时的联程票方案（两段直达 + 换乘站）。 */
  journey?: JourneyPlan;
  /**
   * 是否为快速车路线（点击快速车 / 快速车历史 / 车票查询结果）。高亮时仅起点、终点、
   * 联程票换乘站保持不透明，中途车站淡化（任务：快速车路线中途站透明）。
   */
  expressRoute?: boolean;
  /**
   * 乘车历史坐标快照：当前 geojson 已无法还原该路线（节点 / 线路被删或改动）时由 selectHistory 写入，
   * 地图改用快照折线高亮。
   */
  historyGeometry?: RouteGeometry;
  /**
   * 路线可能经过的线路（乘车历史结算时记录）：无逐段 lineIdSequence 时，共线段只在这些线路里选边。
   */
  allowedLineIds?: string[];
}

/**
 * 联程票（一次换乘 / 两段直达）方案，复刻插件 JourneyPlan + ThroughTicket 的展示语义：
 * 各段是独立直达路径（到换乘站下车、换乘、再上车），一次购买下发多张实体票。
 */
export interface JourneyPlan {
  /** 各段直达路径，按乘车顺序排列（首段起点=行程起点，末段终点=行程终点）。 */
  legs: RoutePath[];
  /** 各换乘站名（size = legs.length-1）。第 i 个 == legs[i] 终点 == legs[i+1] 起点。 */
  transferStations: string[];
  /** 全程总距离（各段之和，km）。 */
  totalDistance: number;
  /** 全程估算总价（各段之和）。 */
  totalFare: number;
  /** 合并各段各系统的收费详情（用于底部票价明细展示）。 */
  fareDetails?: FareDetail[];
}

/** 在线购票（§4.7）。 */
export interface PurchaseRequest {
  nodeIds: string[];
  lineIdSequence: string[];
  speedKph?: number;
  maxUses?: number;
  /** 联程票首段之后的续段：属于同一次购票动作，后端购票频率限制跳过间隔检查。 */
  throughContinuation?: boolean;
}

export type PurchaseReason =
  | 'player-offline'
  | 'invalid-route'
  | 'insufficient-funds'
  | 'traversal-running'
  | 'purchase-disabled'
  | 'rate-limited'
  | 'internal-error';

export interface PurchaseResult {
  success: boolean;
  reason?: PurchaseReason;
  ticketName?: string;
  price?: number;
  balanceAfter?: number;
}

/** 登录玩家（GET /api/v1/auth/me）。 */
export interface Player {
  uuid: string;
  name: string;
}

export interface WorldTileConfig {
  tileUrl?: string;
  zoom?: number;
  tileSize?: number;
  opacity?: number;
  minNativeZoom?: number;
  maxNativeZoom?: number;
  minZoom?: number;
  maxZoom?: number;
  scheme?: 'xyz' | 'tms';
  /** 1 个游戏方块对应多少「原生瓦片像素」，整体缩放，默认 1。 */
  mapScale?: number;
  /** [x, z] 游戏坐标整体平移（游戏单位），用于对准瓦片，默认 [0, 0]。 */
  mapOffset?: [number, number];
  /** 进入页面时的初始镜头中心（游戏坐标 [x, z]）。未配置则回退到数据范围中心。 */
  center?: [number, number];
}

export interface FrontendConfig {
  realtimeWsPath: string;
  defaultWorld: string;
  heatmapDays: number;
  currencyName: string;
  /** 主题色（强调色），16 进制 #RRGGBB。 */
  themeColor: string;
  worldTiles: Record<string, WorldTileConfig>;
  mapStyle: {
    lineWidth: number;
    highlightWidth: number;
    dimOpacity: number;
    lineOpacity: number;
    stationRadius: number;
    stationStrokeWidth: number;
    stationTextSize: number;
    /** 车站别名字号（显示在中文站名下方）。 */
    stationEnTextSize: number;
    stationMergePixelDistance: number;
    trainIconSize: number;
  };
  routeDiagram: {
    /** 列车坐标投影到线路的最大允许距离（游戏方块）。 */
    projectionThresholdBlocks: number;
    /** 路线图相邻车站的最小间距（px）；非环线以该间距直线展示仍超出可视高度时折叠为 n 形。 */
    minStationGapPx: number;
    /** 路线图相邻车站的最大间距（px）；按可视高度自适应的间距不超过该值。 */
    maxStationGapPx: number;
    /** 线路路线图内列车图标缩放倍率。 */
    trainIconScale: number;
    /** 路线图线路线条粗细（px），普通车线路图与快速车路线竖线共用。 */
    trackWidthPx: number;
    /** 快速车路线竖线最小高度（px）；竖线占满侧栏剩余高度，不足时取该值。 */
    expressMinHeightPx: number;
    /** 快速车路线相邻颜色渐变过渡长度占竖线总长的比例（不超过相邻两色各自长度的一半）。 */
    expressGradientBlendRatio: number;
  };
  trainIcons: {
    express: string;
    normal: string;
  };
  defaultSystemLogo: string;
  avatarUrlTemplate: string;
  defaultPricePerKm: number;
  testAuthEnabled: boolean;
  testAuthUUIDs?: string[];

  /** 路线查询请求（POST /api/v1/route/query）超时毫秒数；超时中止请求并提示失败。 */
  routeSearchTimeoutMs: number;
}

export interface RideHistoryItem {
  id: number;
  trainId: string;
  trainType: string;
  express: boolean;
  startedAt: number;
  endedAt: number;
  distance: number;
  startStation: string;
  endStation: string;
  paidFare?: number;
  nodeIds: string[];
  /** 本次乘车经过的线路（去重，按首次经过顺序）；旧记录可能为空。 */
  lineIds?: string[];
  /** 逐段 lineId（与 nodeIds 相邻对一一对应，快速车由购票路线给出）；旧记录 / 普通车无此字段。 */
  segmentLineIds?: string[];
  /** 结算时截取的线路坐标快照；旧记录无此字段。geojson 更新后节点对不上时用它渲染。 */
  geometry?: RouteGeometry;
}

/** 乘车历史线路坐标快照（游戏坐标），不随之后的 geojson 更新 / 线路删除而变化。 */
export interface RouteGeometry {
  world: string;
  segments: RouteGeometrySegment[];
  /** 起终点坐标 [x, z]（可能缺失）。 */
  start?: number[];
  end?: number[];
}

/** 快照中同一线路、同一颜色的连续折线。 */
export interface RouteGeometrySegment {
  lineId: string;
  color: string;
  coords: number[][];
}

export interface RideHistoryResponse {
  items: RideHistoryItem[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

/** 列车实时遥测（§4.8）。 */
export interface Train {
  trainId: string;
  world: string;
  head: { x: number; y: number; z: number; yaw: number };
  speedKph: number;
  cartCount: number;
  passengers: string[];
  express: boolean;
  lineId?: string;
  lineName?: string;
  trainName?: string;
  /** 列车运行时长（秒）；插件未就绪时为 -1。 */
  secondsLived?: number;
  destination?: string;
  routeNodeIds?: string[];
  /** 快速车逐段 lineId（与 routeNodeIds 相邻对一一对应）；旧版插件不下发。 */
  routeLineIds?: string[];
  [key: string]: unknown; // 可扩展字段
}

/** 实时 WS 消息信封。 */
export interface WsEnvelope<T = unknown> {
  type: string;
  id?: string;
  ts: number;
  data: T;
}

/**
 * 后端 REST 客户端（见 FRONTEND_PROMPT.md §4.1）。
 */
import { API_BASE } from '../config';
import type {
  FeatureCollection,
  FrontendConfig,
  Heatmap,
  Line,
  Meta,
  Player,
  PurchaseRequest,
  PurchaseResult,
  RailwaySystem,
  RideHistoryResponse,
  RoutePath,
  StationsInfo,
  Train,
} from '../types';

async function getJSON<T>(path: string, signal?: AbortSignal): Promise<T> {
  const resp = await fetch(`${API_BASE}${path}`, { credentials: 'include', signal });
  if (!resp.ok) {
    throw new ApiError(resp.status, await safeText(resp));
  }
  return resp.json() as Promise<T>;
}

async function postJSON<T>(path: string, body: unknown, signal?: AbortSignal): Promise<T> {
  const resp = await fetch(`${API_BASE}${path}`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });
  if (!resp.ok) {
    throw new ApiError(resp.status, await safeText(resp));
  }
  return resp.json() as Promise<T>;
}

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function safeText(resp: Response): Promise<string> {
  try {
    return await resp.text();
  } catch {
    return resp.statusText;
  }
}

export const api = {
  config: () => getJSON<FrontendConfig>('/config'),
  meta: () => getJSON<Meta>('/meta'),
  async geojson(): Promise<FeatureCollection> {
    const resp = await fetch(`${API_BASE}/geojson`, { credentials: 'include' });
    if (!resp.ok) throw new ApiError(resp.status, await safeText(resp));
    const fc: FeatureCollection = await resp.json();
    fc.geoVersion = resp.headers.get('X-Geo-Version') ?? undefined;
    return fc;
  },
  heatmap: (world: string, signal: AbortSignal) =>
    getJSON<Heatmap>(`/heatmap?world=${encodeURIComponent(world)}`, signal),
  lines: () => getJSON<Line[]>('/lines'),
  systems: () => getJSON<RailwaySystem[]>('/systems'),
  /** 车站别名映射与站组。 */
  stations: () => getJSON<StationsInfo>('/stations'),
  trains: () => getJSON<Train[]>('/trains'),

  /** 当前登录玩家；未登录抛 ApiError(401)。 */
  me: () => getJSON<Player>('/auth/me'),

  /** 启动微软登录（整页跳转）。 */
  loginUrl: () => `${API_BASE}/auth/login`,

  async testLogin(uuid: string): Promise<Player> {
    const resp = await fetch(`${API_BASE}/auth/test-login`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ uuid }),
    });
    if (!resp.ok) {
      throw new ApiError(resp.status, await safeText(resp));
    }
    return resp.json() as Promise<Player>;
  },

  async logout(): Promise<void> {
    await fetch(`${API_BASE}/auth/logout`, { method: 'POST', credentials: 'include' });
  },

  rideHistory: (page = 1, pageSize = 10) => getJSON<RideHistoryResponse>(`/me/history?page=${page}&pageSize=${pageSize}`),

  /** 路线/车票查询（需登录）。后端计算直达 + 联程票候选，已含票价明细。 */
  routeQuery: (startStation: string, endStation: string, signal?: AbortSignal) =>
    postJSON<RoutePath[]>('/route/query', { startStation, endStation }, signal),

  async purchase(req: PurchaseRequest): Promise<PurchaseResult> {
    const resp = await fetch(`${API_BASE}/purchase`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(req),
    });
    if (!resp.ok) {
      throw new ApiError(resp.status, await safeText(resp));
    }
    return resp.json() as Promise<PurchaseResult>;
  },
};

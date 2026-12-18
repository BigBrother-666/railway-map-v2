/**
 * 全局状态（Zustand）。集中管理：数据加载、世界切换、选点与候选路线、列车、登录、图层可见性。
 */
import { create } from 'zustand';
import type { AppState } from './state';
import { createNetworkSlice } from './network';
import { createSelectionSlice } from './selection';
import { createTrainsSlice } from './trains';
import { createAccountSlice } from './account';
export type { SidebarMode, TrainFocusMode, Toast } from './state';

export const useStore = create<AppState>((...args) => ({
  ...createNetworkSlice(...args),
  ...createSelectionSlice(...args),
  ...createTrainsSlice(...args),
  ...createAccountSlice(...args),
}));

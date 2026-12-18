import { afterEach, expect, it, vi } from 'vitest';
import { api } from '../api/client';
import type { RoutePath, Train } from '../types';
import { useStore } from './useStore';

afterEach(() => {
  vi.restoreAllMocks();
  useStore.setState(useStore.getInitialState(), true);
});

it('连续查询中止前一次，迟到的空结果不覆盖新路线', async () => {
  useStore.setState({ player: { uuid: '1', name: '玩家' }, startStation: 'A', endStation: 'B' });
  let finish!: (v: RoutePath[]) => void;
  const query = vi
    .spyOn(api, 'routeQuery')
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    )
    .mockResolvedValueOnce([{ nodeIds: ['A', 'C'] } as RoutePath]);
  const first = useStore.getState().computeRoutes();
  useStore.setState({ endStation: 'C' });
  await useStore.getState().computeRoutes();
  expect(query.mock.calls[0][2]?.aborted).toBe(true);
  finish([]);
  await first;
  expect(useStore.getState()).toMatchObject({
    selectedRouteIndex: 0,
    searching: false,
    candidates: [{ nodeIds: ['A', 'C'] }],
  });
});

it('地图与列表聚焦方式不同，重复聚焦和列车移除同步跟踪状态', () => {
  const actions = useStore.getState();
  actions.upsertTrains([{ trainId: 'T', world: 'w' } as Train]);
  actions.selectTrain('T');
  expect(useStore.getState().trainFocusMode).toBe('route');
  actions.focusTrain('T');
  actions.focusTrain('T');
  expect(useStore.getState()).toMatchObject({ currentWorld: 'w', trainFocusMode: 'center', trainFocusSeq: 2 });
  actions.toggleTrainTracking('T');
  expect(useStore.getState().trackingTrainId).toBe('T');
  actions.removeTrains(['T']);
  expect(useStore.getState()).toMatchObject({ sidebar: 'idle', selectedTrainId: null, trackingTrainId: null });
});

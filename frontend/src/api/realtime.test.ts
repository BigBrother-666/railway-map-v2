import { expect, it, vi } from 'vitest';
import { handleTrainMessage } from './realtime';

it('快照和增量沿用合并语义，兼容字符串和对象移除消息', () => {
  const upsert = vi.fn();
  const remove = vi.fn();
  for (const type of ['snapshot', 'update', 'remove', 'ping']) {
    handleTrainMessage(
      JSON.stringify({ type, data: type === 'remove' ? ['A', { trainId: 'B' }] : [{ trainId: 'A' }] }),
      upsert,
      remove,
    );
  }
  handleTrainMessage('invalid', upsert, remove);
  expect(upsert.mock.calls).toEqual([[[{ trainId: 'A' }]], [[{ trainId: 'A' }]]]);
  expect(remove.mock.calls).toEqual([[['A', 'B']]]);
});

import { useCallback, useEffect, useRef, useState } from 'react';
import { CenterError } from './api';

/** 异步数据加载：返回 data / error / loading 与 reload。 */
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | undefined>(undefined);
  const [error, setError] = useState<CenterError | undefined>(undefined);
  const [loading, setLoading] = useState(true);
  const seq = useRef(0);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(fn, deps);
  const reload = useCallback(async () => {
    const my = ++seq.current;
    setLoading(true);
    setError(undefined);
    try {
      const v = await run();
      if (my === seq.current) setData(v);
    } catch (e) {
      if (my === seq.current) setError(toCenterError(e));
    } finally {
      if (my === seq.current) setLoading(false);
    }
  }, [run]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { data, error, loading, reload, setData };
}

export function toCenterError(e: unknown): CenterError {
  if (e instanceof CenterError) return e;
  return new CenterError(0, 'unknown', e instanceof Error ? e.message : String(e));
}

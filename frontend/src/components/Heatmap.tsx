import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api/client';
import { useStore } from '../store/useStore';
import { visibleHeatmap } from '../map/heatScale';
import type { Heatmap } from '../types';
import type { ResolvedTheme } from '../theme';

export function useHeatmap(enabled: boolean) {
  const world = useStore(s => s.currentWorld);
  const geo = useStore(s => s.geojson);
  const hidden = useStore(s => s.hiddenLines);
  const init = useStore(s => s.init);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<Heatmap | null>(null);
  const [error, setError] = useState('');
  const syncedVersion = useRef<string | null>(null);
  useEffect(() => {
    setResult(null);
    setError('');
    if (!enabled || !geo) return;
    const controller = new AbortController();
    let timer: number;
    async function load() {
      try {
        const response = await api.heatmap(world, controller.signal);
        if (controller.signal.aborted) return;
        if (response.world !== world) throw new Error('世界数据不一致');
        if (response.geoVersion !== geo?.geoVersion) {
          if (syncedVersion.current !== response.geoVersion) {
            syncedVersion.current = response.geoVersion;
            await init();
          }
          throw new Error('路网版本已变化，请重试');
        }
        syncedVersion.current = null;
        response.segments.sort((a, b) => a.count - b.count);
        setResult(response);
        setError('');
        timer = window.setTimeout(load, 300000);
      } catch (e) {
        if (!controller.signal.aborted) {
          setResult(null);
          setError(e instanceof Error && e.message.startsWith('路网') ? e.message : '热力图加载失败');
        }
      }
    }
    void load();
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [enabled, world, geo, init, attempt]);
  const data = useMemo(() => {
    if (!enabled || !geo || result?.world !== world || result.geoVersion !== geo.geoVersion) return null;
    return visibleHeatmap(result, geo, hidden);
  }, [enabled, geo, result, world, hidden]);
  return {data, error, retry: () => { syncedVersion.current = null; setAttempt(n => n+1); }};
}

export function HeatLegend({data,error,retry,theme}: ReturnType<typeof useHeatmap> & { theme: ResolvedTheme }) {
  return <aside className="heat-legend" aria-label="客流热力图例" aria-live="polite">
    {error ? <>{error} <button onClick={retry}>重试</button></> : !data ? '正在加载客流…' :
      <>
        {data.stops.length > 0 ? <>
        
          <div className="heat-scale">
            {data.stops.map((stop, i) => {
              const next = data.stops[i + 1];
              const background = next ? `linear-gradient(to right, ${stop[theme]}, ${next[theme]})` : stop[theme];
              return <div key={stop.count} className="heat-tick">
                <div className="heat-ramp" style={{ background }} />
                <span>{stop.count}{!next && ' 人次'}</span>
              </div>;
            })}
          </div>
        </> : <div>{data.max > 0 ? '当前显示的线路无客流记录' :
          data.rides ? '当前世界无可映射区段' : '此时段暂无已结算乘车记录'}</div>}
        <small>截至 {new Date(data.end).toLocaleString()}</small>
      </>}
  </aside>;
}

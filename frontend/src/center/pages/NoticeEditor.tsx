import { Action, Tool } from '../../components/ui/Controls';
import { X } from 'lucide-react';
/** 线路编辑弹窗：结构化编辑车站列表（折返 / 转线）与进出站提示，保存后由插件校验并重载线路配置。 */
import { type NoticeRow } from '../lineFormat';

export function NoticeEditor({
  title,
  rows,
  onChange,
  invalid,
}: {
  title: string;
  rows: NoticeRow[];
  onChange: (r: NoticeRow[]) => void;
  invalid: boolean;
}) {
  const set = (i: number, r: NoticeRow) => onChange(rows.map((x, k) => (k === i ? r : x)));
  return (
    <fieldset className={`c-fieldset ${invalid ? 'invalid' : ''}`}>
      <legend>{title}（可选）</legend>
      {rows.length === 0 && <div className="c-muted">无</div>}
      {rows.map((r, i) => (
        <div key={i} className="c-notice-row">
          <select
            className="c-input c-notice-kind"
            value={r.kind}
            aria-label="提示类型"
            onChange={(e) =>
              set(
                i,
                e.target.value === 'sound'
                  ? { kind: 'sound', name: '', pitch: '1', volume: '1' }
                  : { kind: 'announce', text: '' },
              )
            }
          >
            <option value="announce">文字</option>
            <option value="sound">声音</option>
          </select>
          {r.kind === 'announce' ? (
            <input
              className="c-input"
              value={r.text}
              placeholder="列车即将到达 {line_color}{curr_station}站"
              onChange={(e) => set(i, { ...r, text: e.target.value })}
              aria-label="文字"
            />
          ) : (
            <>
              <input
                className="c-input"
                value={r.name}
                placeholder="block.note_block.bell"
                onChange={(e) => set(i, { ...r, name: e.target.value })}
                aria-label="声音名称"
              />
              <input
                className="c-input c-num"
                value={r.pitch}
                inputMode="decimal"
                onChange={(e) => set(i, { ...r, pitch: e.target.value })}
                aria-label="音调"
                title="音调"
              />
              <input
                className="c-input c-num"
                value={r.volume}
                inputMode="decimal"
                onChange={(e) => set(i, { ...r, volume: e.target.value })}
                aria-label="音量"
                title="音量"
              />
            </>
          )}
          <Tool
            type="button"
            className="c-icon-btn"
            onClick={() => onChange(rows.filter((_, k) => k !== i))}
            aria-label="删除该条提示"
          >
            <X size={18} aria-hidden />
          </Tool>
        </div>
      ))}
      <Action type="button" className="c-btn small" onClick={() => onChange([...rows, { kind: 'announce', text: '' }])}>
        + 添加提示
      </Action>
      <span className="c-help">
        文字可用占位符：{'{curr_station} {next_station} {line_name} {railway_system} {line_color}'}
      </span>
      <span className="c-help">声音后的两个数字分别是 音调(0.5-2) 和 音量(0-1)</span>
    </fieldset>
  );
}

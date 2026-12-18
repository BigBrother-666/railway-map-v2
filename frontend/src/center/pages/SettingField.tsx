import { same, type FieldDef } from './settingsSchema';
export function SettingField({
  def,
  value,
  defaultValue,
  changed,
  error,
  onChange,
}: {
  def: FieldDef;
  value: unknown;
  defaultValue: unknown;
  changed: boolean;
  error?: string;
  onChange: (v: unknown) => void;
}) {
  const id = `set-${def.path}`;
  const isDefault = same(value, defaultValue);
  const str = value == null ? '' : String(value);
  let input: React.ReactNode;
  switch (def.type) {
    case 'number':
      input = (
        <input
          id={id}
          className="c-input"
          type="number"
          step={def.step}
          min={def.min}
          max={def.max}
          value={str}
          onChange={(e) => onChange(e.target.value === '' ? (def.optional ? '' : 0) : Number(e.target.value))}
        />
      );
      break;
    case 'color':
      input = (
        <div className="c-inline">
          <input
            type="color"
            className="c-color"
            value={/^#[0-9a-fA-F]{6}$/.test(str) ? str : '#ffd400'}
            onChange={(e) => onChange(e.target.value)}
            aria-label={def.label}
          />
          <input id={id} className="c-input c-mono" value={str} onChange={(e) => onChange(e.target.value)} />
        </div>
      );
      break;
    case 'image':
      input = (
        <div className="c-image-field">
          <img src={str} alt="" className="c-image-preview" />
          <textarea
            id={id}
            className="c-input c-mono"
            rows={2}
            value={str}
            onChange={(e) => onChange(e.target.value)}
          />
          <label className="c-btn small">
            上传 SVG / PNG
            <input
              type="file"
              accept="image/svg+xml,image/png"
              hidden
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                if (file.size > 512 * 1024) {
                  alert('图标不能超过 512KB');
                  return;
                }
                const reader = new FileReader();
                reader.onload = () => onChange(String(reader.result));
                reader.readAsDataURL(file);
                e.target.value = '';
              }}
            />
          </label>
        </div>
      );
      break;
    default:
      input = <input id={id} className="c-input" value={str} onChange={(e) => onChange(e.target.value)} />;
  }
  return (
    <div className={`c-setting ${changed ? 'changed' : ''} ${error ? 'invalid' : ''}`}>
      <label className="c-label" htmlFor={id}>
        {def.label}
        {changed && <span className="c-dot" title="已修改" />}
      </label>
      {input}
      <div className="c-setting-foot">
        <span className="c-help">
          {error ? <span className="c-error-text">{error}</span> : def.help}
          {!error && def.type !== 'image' && <span className="c-muted"> 默认：{String(defaultValue ?? '空')}</span>}
        </span>
        {!isDefault && (
          <button type="button" className="c-link" onClick={() => onChange(structuredClone(defaultValue))}>
            恢复默认
          </button>
        )}
      </div>
    </div>
  );
}

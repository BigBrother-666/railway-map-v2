import { Action } from '../components/ui/Controls';
import { Modal } from './ui';
import type { CenterError } from './api';
/** 编辑弹窗外框（复用 Modal 的样式，带保存 / 取消与错误提示）。 */
export function EditModalFrame({
  title,
  onClose,
  onSubmit,
  busy,
  error,
  children,
  size = 'compact',
}: {
  title: string;
  onClose: () => void;
  onSubmit: () => void;
  busy: boolean;
  error: CenterError | null;
  children: React.ReactNode;
  size?: React.ComponentProps<typeof Modal>['editSize'];
}) {
  return (
    <Modal
      title={title}
      editSize={size}
      busy={busy}
      onClose={onClose}
      onSubmit={onSubmit}
      footer={
        <>
          {error && (
            <div className="c-form-error" role="alert">
              {error.message}
              {error.conflicts &&
                Object.keys(error.conflicts).length > 0 &&
                `：${Object.entries(error.conflicts)
                  .map(([s, g]) => `${s}（已在组 ${g}）`)
                  .join('、')}`}
            </div>
          )}
          <Action type="button" className="c-btn" onClick={onClose} disabled={busy}>
            取消
          </Action>
          <Action type="submit" className="c-btn primary" disabled={busy}>
            {busy ? '保存中…' : '保存'}
          </Action>
        </>
      }
    >
      {children}
    </Modal>
  );
}

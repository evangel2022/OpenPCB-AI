// SPDX-License-Identifier: Apache-2.0
import { useStore } from '../core/state/store';
import { useT } from './i18n';
import { Icon } from './icons';

const TONE_ICON: Record<string, string> = { info: 'Info', success: 'Check', warning: 'AlertTriangle', error: 'X' };

export function Toasts() {
  const { t } = useT();
  const toasts = useStore((s) => s.ui.toasts);
  const dismiss = useStore((s) => s.dismissToast);
  if (!toasts.length) return null;
  return (
    <div className="toast-host" role="status" aria-live="polite" data-testid="toast-host">
      {toasts.map((toast) => {
        const text = toast.text ?? (toast.textKey ? t(toast.textKey, toast.params) : '');
        return (
          <div key={toast.id} className={`toast ${toast.tone}`} data-testid="toast">
            <span className="ico">
              <Icon name={TONE_ICON[toast.tone] ?? 'Info'} size={14} />
            </span>
            <span className="msg">{text}</span>
            <button className="close" onClick={() => dismiss(toast.id)} aria-label={t('common.close')}>
              <Icon name="X" size={12} />
            </button>
          </div>
        );
      })}
    </div>
  );
}

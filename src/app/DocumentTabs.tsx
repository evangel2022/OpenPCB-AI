// SPDX-License-Identifier: Apache-2.0
import { useStore } from '../core/state/store';
import { translate } from '../core/i18n/i18n';
import { useT } from './i18n';
import { Icon } from './icons';

export function docTitle(t: (k: string, p?: Record<string, string | number>) => string, titleKey: string): string {
  if (titleKey.startsWith('doc.sheet|')) {
    return t('doc.sheet', { name: titleKey.slice('doc.sheet|'.length) });
  }
  return t(titleKey);
}

export function DocumentTabs() {
  const { t } = useT();
  const tabs = useStore((s) => s.ui.tabs);
  const activeTabId = useStore((s) => s.ui.activeTabId);
  const setActiveTab = useStore((s) => s.setActiveTab);
  const closeDocument = useStore((s) => s.closeDocument);
  const locale = useStore((s) => s.ui.locale);

  const title = (k: string) => translate(locale, k);
  void title;

  return (
    <div className="doc-tabs" role="tablist" data-testid="doc-tabs">
      <div className="doc-tabs-scroll">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            role="tab"
            aria-selected={tab.id === activeTabId}
            className={`doc-tab ${tab.id === activeTabId ? 'active' : ''}`}
            data-testid={`doc-tab-${tab.id}`}
            title={docTitle(t, tab.titleKey)}
            onClick={() => setActiveTab(tab.id)}
            onMouseDown={(e) => {
              if (e.button === 1 && tab.closable) {
                e.preventDefault();
                closeDocument(tab.id);
              }
            }}
          >
            <span className="tab-icon">
              <Icon name={tab.icon} size={13} />
            </span>
            <span className="tab-title">{docTitle(t, tab.titleKey)}</span>
            {tab.closable && (
              <span
                className="tab-close"
                role="button"
                aria-label={`${t('doc.close')} ${docTitle(t, tab.titleKey)}`}
                data-testid={`doc-close-${tab.id}`}
                onClick={(e) => {
                  e.stopPropagation();
                  closeDocument(tab.id);
                }}
              >
                <Icon name="X" size={11} />
              </span>
            )}
          </button>
        ))}
      </div>
    </div>
  );
}

// SPDX-License-Identifier: Apache-2.0
import { useCallback } from 'react';
import { translate, type TranslationKey } from '../core/i18n/i18n';
import { useStore } from '../core/state/store';
import type { Locale } from '../core/model/entities';

export interface TFunction {
  (key: TranslationKey | string, params?: Record<string, string | number>): string;
}

/** Returns a translation function bound to the current locale + the locale itself. */
export function useT(): { t: TFunction; locale: Locale } {
  const locale = useStore((s) => s.ui.locale);
  const t = useCallback<TFunction>((key, params) => translate(locale, key, params), [locale]);
  return { t, locale };
}

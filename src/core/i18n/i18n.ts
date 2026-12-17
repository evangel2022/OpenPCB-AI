// SPDX-License-Identifier: Apache-2.0
import { translations, type TranslationKey } from './translations';
import type { Locale } from '../model/entities';

export function translate(
  locale: Locale,
  key: TranslationKey | string,
  params?: Record<string, string | number>,
): string {
  const dict = translations[locale] as Record<string, string>;
  let text = dict[key] ?? (translations['zh-CN'] as Record<string, string>)[key] ?? key;
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      text = text.replaceAll(`{${k}}`, String(v));
    }
  }
  return text;
}

export type { TranslationKey };
export { translations };

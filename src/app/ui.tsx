// SPDX-License-Identifier: Apache-2.0
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon } from './icons';

export function DemoBanner({ text, tone = 'warning', icon = 'AlertTriangle', testId }: { text: string; tone?: 'warning' | 'info'; icon?: string; testId?: string }) {
  return (
    <div className={`demo-banner ${tone === 'info' ? 'info' : ''}`} data-testid={testId ?? 'demo-banner'}>
      <Icon name={icon} size={12} />
      <span className="nowrap" title={text}>
        {text}
      </span>
    </div>
  );
}

export function SectionCard({ title, icon, actions, children, flush, testId }: { title?: string; icon?: string; actions?: ReactNode; children: ReactNode; flush?: boolean; testId?: string }) {
  return (
    <div className="panel" data-testid={testId}>
      {title && (
        <div className="panel-head">
          {icon && (
            <span style={{ display: 'inline-flex', color: 'var(--accent)' }}>
              <Icon name={icon} size={12} />
            </span>
          )}
          <span className="title">{title}</span>
          {actions}
        </div>
      )}
      <div className={`panel-body ${flush ? 'flush' : ''}`}>{children}</div>
    </div>
  );
}

export function PropRow({ k, children, mono }: { k: string; children: ReactNode; mono?: boolean }) {
  return (
    <div className="prop-row">
      <span className="k" title={k}>
        {k}
      </span>
      <span className={`v ${mono ? 'mono' : ''}`}>{children}</span>
    </div>
  );
}

export function EmptyState({ icon = 'Inbox', text, hint}: { icon?: string; text: string; hint?: string }) {
  return (
    <div className="empty-state">
      <span className="ico">
        <Icon name={icon} size={24} />
      </span>
      <div>{text}</div>
      {hint && <div className="hint">{hint}</div>}
    </div>
  );
}

/** Inline editable number field that commits on blur or Enter. */
export function NumberField({
  value,
  onCommit,
  min,
  max,
  step = 0.01,
  suffix,
  testId,
  disabled,
}: {
  value: number;
  onCommit: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
  suffix?: string;
  testId?: string;
  disabled?: boolean;
}) {
  const [text, setText] = useState(String(value));
  const [lastValue, setLastValue] = useState(value);
  // Sync the drafted text when the external value changes while the field is not focused.
  // (Adjusting state during render is React's recommended pattern here.)
  if (value !== lastValue) {
    setLastValue(value);
    setText(String(value));
  }
  const commit = () => {
    const n = Number(text);
    if (Number.isFinite(n)) {
      let v = n;
      if (min !== undefined) v = Math.max(min, v);
      if (max !== undefined) v = Math.min(max, v);
      onCommit(v);
      setText(String(v));
    } else {
      setText(String(value));
    }
  };
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, width: '100%' }}>
      <input
        type="number"
        step={step}
        value={text}
        disabled={disabled}
        data-testid={testId}
        onFocus={() => setText(String(value))}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
          if (e.key === 'Escape') {
            setText(String(value));
            (e.target as HTMLInputElement).blur();
          }
        }}
      />
      {suffix && <span className="dim" style={{ fontSize: 'var(--fs-xs)' }}>{suffix}</span>}
    </span>
  );
}

/** Inline editable text field that commits on blur/Enter. */
export function TextField({ value, onCommit, testId, disabled, placeholder }: { value: string; onCommit: (v: string) => void; testId?: string; disabled?: boolean; placeholder?: string }) {
  const [text, setText] = useState(value);
  const [lastValue, setLastValue] = useState(value);
  if (value !== lastValue) {
    setLastValue(value);
    setText(value);
  }
  const commit = () => {
    const v = text.trim();
    if (v && v !== value) onCommit(v);
    else setText(value);
  };
  return (
    <input
      value={text}
      disabled={disabled}
      placeholder={placeholder}
      data-testid={testId}
      onFocus={() => setText(value)}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        if (e.key === 'Escape') {
          setText(value);
          (e.target as HTMLInputElement).blur();
        }
      }}
    />
  );
}

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: Array<{ value: T; label: string; icon?: string }>; onChange: (v: T) => void }) {
  return (
    <div className="segmented" role="tablist">
      {options.map((o) => (
        <button key={o.value} role="tab" aria-selected={o.value === value} className={o.value === value ? 'active' : ''} onClick={() => onChange(o.value)}>
          {o.icon && <Icon name={o.icon} size={12} />}
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function SeverityBadge({ severity }: { severity: 'error' | 'warning' | 'info' }) {
  return <span className={`badge ${severity}`}>{severity}</span>;
}

export function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setV(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return v;
}

/** Click-outside helper for context menus. */
export function useClickOutside<T extends HTMLElement>(onOutside: () => void) {
  const ref = useRef<T | null>(null);
  useEffect(() => {
    const h = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onOutside();
    };
    window.addEventListener('mousedown', h);
    return () => window.removeEventListener('mousedown', h);
  }, [onOutside]);
  return ref;
}

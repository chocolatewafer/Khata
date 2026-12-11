import { useId, useState, type ReactNode } from 'react';
import { todayISO } from '../lib/format';
import { haptic } from '../lib/haptics';
import { PALETTE_COLORS } from '../lib/icons';
import { Sheet } from './Sheet';

/** The app mark: a K drawn as an open ledger, its pages lifting off the spine. Same shapes as scripts/icons.mjs. */
export function Logo({ still }: { still?: boolean }) {
  // gradient ids must be unique: a copy inside a hidden sidebar would otherwise blank out the visible one
  const id = `logo-${useId().replace(/:/g, '')}`;
  return (
    <svg viewBox="0 0 512 512" aria-hidden="true" className={still ? undefined : 'logo-mark'}>
      <defs>
        <linearGradient id={`${id}g`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#5a2f1f" /><stop offset="1" stopColor="#24120b" /></linearGradient>
        <linearGradient id={`${id}c`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#ffc2a3" /><stop offset="1" stopColor="#e07f56" /></linearGradient>
        <linearGradient id={`${id}w`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff8f1" /><stop offset="1" stopColor="#f3dfcd" /></linearGradient>
      </defs>
      <rect width="512" height="512" fill={`url(#${id}g)`} />
      <g transform="translate(-2 0)">
        <rect x="122" y="104" width="62" height="304" rx="31" fill={`url(#${id}w)`} />
        <path className="logo-page up" d="M208 236V226C208 158 262 104 330 104h48a16 16 0 0 1 16 16v2c0 72-58 130-130 130h-40a16 16 0 0 1-16-16z" fill={`url(#${id}c)`} />
        <path className="logo-page down" d="M208 276v10c0 68 54 122 122 122h48a16 16 0 0 0 16-16v-2c0-72-58-130-130-130h-40a16 16 0 0 0-16 16z" fill={`url(#${id}w)`} />
      </g>
    </svg>
  );
}

/** Stable palette colour for things without a colour of their own (goals, assets, bills). */
export const tintFor = (id: number) => PALETTE_COLORS[(id * 5) % PALETTE_COLORS.length];

/** iOS switch. */
export function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} className={`switch ${on ? 'on' : ''}`}
      onClick={() => (haptic(), onChange(!on))} />
  );
}

/** Rounded progress bar. `warn` turns it amber from 80 %; over the max it turns red. Colour comes from `color` or --c. */
export function Progress({ value, max, warn, color }: { value: number; max: number; warn?: boolean; color?: string }) {
  const pct = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : value > 0 ? 100 : 0;
  const state = value > max && max > 0 ? 'over' : warn && pct >= 80 ? 'warn' : '';
  return (
    <div className={`bar ${state}`} role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}
      style={color ? ({ ['--c' as string]: color }) : undefined}>
      <i style={{ width: `${pct}%` }} />
    </div>
  );
}

/** Label above a control. */
export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}

/** Row of identity-palette colour chips. A value outside the palette shows as an extra selected chip. */
export function SwatchPicker({ value, onChange, label = 'Colour' }: { value?: string; onChange: (c: string) => void; label?: string }) {
  const custom = value && !PALETTE_COLORS.includes(value.toLowerCase()) ? value : null;
  return (
    <div className="swatches" role="radiogroup" aria-label={label}>
      {[...PALETTE_COLORS, ...(custom ? [custom] : [])].map((c) => (
        <button type="button" key={c} role="radio" aria-checked={value?.toLowerCase() === c.toLowerCase()} aria-label={c}
          className="swatch" style={{ ['--sw' as string]: c }} onClick={() => onChange(c)} />
      ))}
    </div>
  );
}

/** Small sheet asking for an amount and date; used for goal contributions and loan payments. */
export function AmountPrompt({ title, onSave, onClose }: { title: string; onSave: (amount: number, date: string) => void; onClose: () => void }) {
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(todayISO());
  return (
    <Sheet title={title} onClose={onClose} dirty={!!amount} size="sm">
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          if (+amount > 0) (onSave(+amount, date), haptic('success'), onClose());
        }}
      >
        <input className="amount-input" type="number" step="any" min="0" inputMode="decimal" aria-label="Amount" placeholder="0" autoFocus required value={amount} onChange={(e) => setAmount(e.target.value)} />
        <Field label="Date">
          <input type="date" required value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <button className="btn filled lg block">Save</button>
      </form>
    </Sheet>
  );
}

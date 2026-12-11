import { useRef, useState } from 'react';
import { Calendar, ChevronDown, Plus } from 'lucide-react';
import { db, type Tx } from '../db';
import { getSettings, money, prettyDate, setSettings, todayISO, useSettings } from '../lib/format';
import { ACCOUNT_ICONS, PALETTE_COLORS } from '../lib/icons';
import { useRows, useTable } from '../lib/live';
import { monogram } from '../lib/providers';
import { evalPartial, Keypad, useKeyEntry } from './Keypad';
import { AmountDisplay, inTopLayer } from './TxForm';
import { actionSheet, haptic, Icon, IconTile, Segmented, Sheet, useApp, useMediaQuery } from './ui';
import '../styles/quickadd.css';

/**
 * Investor money: who, how much, done. The first time there is nobody to pick, so it asks for a name
 * right here and creates the investor along with the entry.
 */
export function InvestForm({ initial, onClose }: { initial: Partial<Tx>; onClose: () => void }) {
  const { toast } = useApp();
  const { company } = useSettings();
  const coarse = useMediaQuery('(pointer: coarse)');
  const accounts = useRows('accounts');
  const loaded = useTable('investors');
  const investors = loaded ?? [];
  const editing = initial.id != null;
  const [type, setType] = useState<'invest' | 'payout'>(initial.type === 'payout' ? 'payout' : 'invest');
  const [amount, setAmount] = useState(initial.amount ? String(initial.amount) : '');
  const [who, setWho] = useState<number | 'new' | undefined>(initial.investorId);
  const [name, setName] = useState('');
  const [accountId, setAccountId] = useState(initial.accountId);
  const [date, setDate] = useState(initial.date ?? todayISO());
  const [typing, setTyping] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const saving = useRef(false);

  const picked = who === 'new' || (loaded && !investors.length) ? 'new' : investors.some((i) => i.id === who) ? who : investors[0]?.id;
  const account = accounts.find((a) => a.id === accountId) ?? accounts.find((a) => a.id === getSettings().lastAccountId) ?? accounts[0];
  const total = evalPartial(amount);
  const ready = total > 0 && !!account && (picked === 'new' ? !!name.trim() : picked != null);
  const dirty = editing
    ? total !== initial.amount || type !== initial.type || picked !== initial.investorId || account?.id !== initial.accountId || date !== initial.date
    : !!amount || !!name.trim();

  useKeyEntry({ active: () => inTopLayer(root.current), value: amount, onChange: setAmount, onEnter: () => void save() });

  async function save() {
    if (saving.current) return;
    if (!(total > 0)) return toast('Enter an amount');
    if (!account) return toast('Add an account first');
    if (!ready) return toast('Add the investor’s name');
    saving.current = true;
    const label = picked === 'new' ? name.trim() : investors.find((i) => i.id === picked)!.name;
    let created: number | undefined;
    try {
      const old = editing ? await db.txs.get(initial.id!) : undefined;
      const id = await db.transaction('rw', db.investors, db.txs, async () => {
        if (picked === 'new') created = await db.investors.add({ name: label, shares: 0, color: PALETTE_COLORS[(investors.length * 5) % PALETTE_COLORS.length] });
        const tx: Omit<Tx, 'id'> = {
          ...(old ?? { tagIds: [], source: 'manual' as const }),
          type, amount: total, name: label, date, accountId: account.id, investorId: created ?? (picked as number),
        };
        return old ? db.txs.put({ ...tx, id: old.id }) : db.txs.add(tx);
      });
      setSettings({ lastAccountId: account.id });
      haptic('success');
      onClose();
      toast(`${money(total, { force: true })} · ${label}`, {
        label: 'Undo',
        run: () => void db.transaction('rw', db.investors, db.txs, async () => {
          if (old) await db.txs.put(old);
          else await db.txs.delete(id);
          if (created != null) await db.investors.delete(created);
        }),
      });
    } catch {
      saving.current = false;
      toast('Couldn’t save. Try again.');
    }
  }

  async function remove() {
    if (!(await actionSheet({ title: 'Delete this entry?', actions: [{ label: 'Delete entry', value: true, destructive: true }] }))) return;
    const old = await db.txs.get(initial.id!);
    await db.txs.delete(initial.id!);
    haptic('warning');
    onClose();
    if (old) toast('Entry deleted', { label: 'Undo', run: () => void db.txs.add(old) });
  }

  async function chooseAccount() {
    const v = await actionSheet({ title: type === 'invest' ? 'Received in' : 'Paid from', actions: accounts.map((a) => ({ label: a.name, value: a.id, disabled: a.id === account?.id })) });
    if (v != null) setAccountId(v);
  }
  const submit = `${editing ? 'Save' : type === 'invest' ? 'Add' : 'Pay'}${total > 0 ? ` ${money(total, { force: true })}` : ''}`;

  return (
    <Sheet title={editing ? 'Edit investor entry' : 'Investor money'} onClose={onClose} dirty={dirty} dirtyTitle="Discard this entry?" cancelLabel="Cancel"
      className={`txf ${editing ? 'editing' : ''} ${coarse && typing ? 'typing' : ''}`} action={editing ? { label: 'Delete', onClick: remove } : undefined}
      footer={coarse && typing ? (
        <button type="button" className="btn filled lg block" disabled={!ready} onPointerDown={(e) => e.preventDefault()} onClick={() => void save()}>{submit}</button>
      ) : (
        <Keypad value={amount} onChange={setAmount} onSubmit={() => void save()} submitLabel={submit} submitDisabled={!ready} />
      )}>
      <div ref={root} className="txf-body">
        <Segmented value={type} options={[['invest', 'Invested'], ['payout', 'Paid back']] as const} onChange={setType} aria-label="Direction" />
        <AmountDisplay value={amount} type={type === 'invest' ? 'income' : 'expense'} hint={type === 'invest' ? 'Money coming in from an investor' : 'Returned capital, dividend or profit share'} />
        {investors.length > 0 && (
          <div className="txf-cats scroll-x" role="radiogroup" aria-label={`Investor in ${company?.name ?? 'the company'}`}>
            {investors.map((i) => (
              <button type="button" role="radio" key={i.id} aria-checked={picked === i.id} className="txf-cat" onClick={() => (haptic('light'), setWho(i.id))}>
                <IconTile text={monogram(i.name)} color={i.color} />
                <span className="ellipsis">{i.name}</span>
              </button>
            ))}
            <button type="button" role="radio" aria-checked={picked === 'new'} className="txf-cat" onClick={() => (haptic('light'), setWho('new'))}>
              <IconTile><Plus size={20} strokeWidth={2.4} /></IconTile>
              <span>New</span>
            </button>
          </div>
        )}
        {picked === 'new' && (
          <input aria-label="Investor name" placeholder="Investor name" value={name} enterKeyHint="done" autoComplete="off" autoCapitalize="words"
            onChange={(e) => setName(e.target.value)} onFocus={() => setTyping(true)} onBlur={() => window.setTimeout(() => setTyping(false), 160)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return;
              e.preventDefault();
              if (ready) void save();
              else e.currentTarget.blur();
            }} />
        )}
        <div className="txf-metas">
          <button type="button" className="txf-meta" onClick={() => void chooseAccount()} aria-label={`Account: ${account?.name ?? 'none'}. Change`}>
            {account && <span className="txf-dot" style={{ background: account.color }}><Icon name={ACCOUNT_ICONS[account.kind]} size={12} strokeWidth={2.6} /></span>}
            <span className="ellipsis">{account?.name ?? 'Account'}</span>
            <ChevronDown size={14} strokeWidth={2.6} className="txf-chev" aria-hidden="true" />
          </button>
          <label className="txf-meta txf-date">
            <Calendar size={15} strokeWidth={2.4} aria-hidden="true" />
            <span>{prettyDate(date)}</span>
            <ChevronDown size={14} strokeWidth={2.6} className="txf-chev" aria-hidden="true" />
            <input type="date" aria-label="Date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)}
              onClick={(e) => {
                try {
                  e.currentTarget.showPicker();
                } catch {
                  // the field opens its own picker
                }
              }} />
          </label>
        </div>
      </div>
    </Sheet>
  );
}

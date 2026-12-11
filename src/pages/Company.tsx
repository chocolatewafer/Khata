import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, ChevronRight, Download, Eye, EyeOff, Settings, UserPlus } from 'lucide-react';
import { db, dbFor, type Investor, type Tx } from '../db';
import { balances, totals } from '../lib/automation';
import { switchBook } from '../lib/book';
import { investorMoney, ownership, profit, statement } from '../lib/company';
import { saveFile } from '../lib/files';
import { figure, fromISO, longDate, money, moneyShort, periodRange, setSettings, todayISO, toISO, useSettings } from '../lib/format';
import { ACCOUNT_ICONS, PALETTE, PALETTE_COLORS } from '../lib/icons';
import { useRows } from '../lib/live';
import { toCsv } from '../lib/parse';
import { monogram } from '../lib/providers';
import { BookSwitch } from '../components/BookSwitch';
import { Launch } from '../components/Launch';
import { byNewest, TxList } from '../components/TxList';
import { confirm, Empty, EntityManager, Field, haptic, IconTile, List, Money, Row, Screen, Sheet, useApp, useCountUp } from '../components/ui';
import '../styles/screens-a.css';
import '../styles/screens-b.css';
import '../styles/company.css';

const pctText = (n: number) => `${Math.round(n * 10) / 10}%`;

/* ---------------------------------------------------------------- first run */

export function CompanySetup() {
  const [name, setName] = useState('');
  const [opening, setOpening] = useState('');
  const { toast } = useApp();
  async function start(e: React.FormEvent) {
    e.preventDefault();
    const amount = Number(opening.replace(/,/g, ''));
    if (!name.trim()) return toast('Add the company name');
    if (!Number.isFinite(amount)) return toast('Check the bank balance');
    const bank = await db.accounts.orderBy('id').first();
    if (bank && amount) await db.accounts.update(bank.id, { opening: amount });
    haptic('success');
    setSettings({ company: { name: name.trim(), totalShares: 100 } });
  }
  return (
    <div className="co-setup">
      <BookSwitch />
      <IconTile name="building" size="xl" />
      <h1 className="t-title1">Track your company</h1>
      <p className="t-subhead secondary">Its own accounts, debits, credits and investors, kept apart from your personal money.</p>
      <form className="form" onSubmit={start}>
        <Field label="Company name"><input value={name} onChange={(e) => setName(e.target.value)} autoComplete="organization" placeholder="e.g. Himal Foods" /></Field>
        <Field label="Bank balance today (optional)"><input inputMode="decimal" value={opening} onChange={(e) => setOpening(e.target.value)} placeholder="0" /></Field>
        <button className="btn filled lg block">Start</button>
      </form>
      <button type="button" className="btn plain" onClick={() => switchBook('personal')}>Not now</button>
    </div>
  );
}

/* ---------------------------------------------------------------- ownership bar */

function Ownership({ investors, total }: { investors: Investor[]; total: number }) {
  const o = ownership(investors, total);
  const list = investors.filter((i) => i.shares > 0).sort((a, b) => b.shares - a.shares);
  return (
    <div className="co-own">
      <div className="co-bar" role="img" aria-label={list.map((i) => `${i.name} ${pctText(o.pct.get(i.id) ?? 0)}`).join(', ') || 'No shares given out yet'}>
        {list.map((i) => <i key={i.id} style={{ width: `${o.pct.get(i.id)}%`, background: i.color }} />)}
      </div>
      <div className="co-legend">
        {list.slice(0, 5).map((i) => <span key={i.id}><i style={{ background: i.color }} />{i.name} <b className="num">{pctText(o.pct.get(i.id) ?? 0)}</b></span>)}
        {o.free > 0 && <span><i className="free" />Not given out <b className="num">{pctText((o.free / o.total) * 100)}</b></span>}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- Home */

export function CompanyHome() {
  const s = useSettings();
  const { editTx } = useApp();
  const accounts = useRows('accounts');
  const categories = useRows('categories');
  const txs = useRows('txs');
  const investors = useRows('investors');
  const recurring = useRows('recurring').filter((r) => r.active).length;
  const budgets = useRows('budgets').length;
  const bal = useMemo(() => balances(accounts, txs), [accounts, txs]);
  const total = useCountUp([...bal.values()].reduce((t, v) => t + v, 0));
  const month = periodRange('monthly');
  const m = useMemo(() => totals(txs, month.start, month.end), [txs, month.start, month.end]);
  const invested = useMemo(() => txs.reduce((t, x) => (x.type === 'invest' ? t + x.amount : t), 0), [txs]);
  const recent = useMemo(() => [...txs].sort(byNewest).slice(0, 6), [txs]);
  const net = m.income - m.expense;

  const actions = [
    { name: 'Debit', hint: 'money out', icon: <ArrowUpRight size={22} />, type: 'expense' },
    { name: 'Credit', hint: 'money in', icon: <ArrowDownLeft size={22} />, type: 'income' },
    { name: 'Transfer', hint: 'between accounts', icon: <ArrowLeftRight size={21} />, type: 'transfer' },
    { name: 'Investor', hint: 'investment or payout', icon: <UserPlus size={21} />, type: 'invest' },
  ] as const;

  return (
    <div className="stack sa-home">
      <Screen title={s.company!.name} subtitle={longDate()} lead={<span className="hide-desktop"><BookSwitch /></span>}
        actions={<Link to="/settings" className="nav-btn hide-desktop" aria-label="Preferences"><Settings size={22} /></Link>} />

      <div className="co-grid">
        <div className="sa-col">
          <section className="hero sa-hero" aria-label="Company balance">
            <div className="sa-hero-top">
              <span className="label">Company balance</span>
              <button className="icon-btn" aria-label={s.hide ? 'Show amounts' : 'Hide amounts'} onClick={() => setSettings({ hide: !s.hide })}>{s.hide ? <Eye size={20} /> : <EyeOff size={20} />}</button>
            </div>
            <div className="sa-hero-big">{money(total)}</div>
            <div className="co-hero-month"><div className="sa-hero-label">This month</div><div className="co-hero-cols">
              <div><small>Credit</small><span className="sa-hero-v">{money(m.income)}</span></div>
              <div><small>Debit</small><span className="sa-hero-v">{money(m.expense)}</span></div>
              <div><small>{net < 0 ? 'Loss' : 'Profit'}</small><span className="sa-hero-v">{money(Math.abs(net))}</span></div>
            </div></div>
          </section>

          <div className="co-actions" role="group" aria-label="Record">
            {actions.map((a) => (
              <button type="button" key={a.name} onClick={() => (haptic(), editTx({ type: a.type }))} aria-label={`${a.name}, ${a.hint}`}>
                <span className="co-action-ic">{a.icon}</span>
                <span>{a.name}</span>
              </button>
            ))}
          </div>

          <List header="Accounts" action={<Link to="/accounts">Edit</Link>}>
            {accounts.map((a) => {
              const b = bal.get(a.id) ?? 0;
              return (
                <Row key={a.id} icon={ACCOUNT_ICONS[a.kind]} color={a.color} iconSize="md" title={a.name} to={`/ledger?account=${a.id}`}
                  value={<Money value={b} size="md" className={b < 0 ? 'neg' : 'co-bal'} />} />
              );
            })}
            {!accounts.length && <Row title="Add an account" to="/accounts" />}
          </List>

          <Link to="/investors" className="card co-own-card">
            <span className="co-own-top">
              <span>
                <span className="t-headline">Investors</span>
                <span className="t-footnote secondary">{invested ? `${moneyShort(invested)} invested` : 'Who owns what, and what they put in'}</span>
              </span>
              <ChevronRight size={18} className="row-chev" aria-hidden="true" />
            </span>
            {investors.some((i) => i.shares > 0) && <Ownership investors={investors} total={s.company!.totalShares} />}
          </Link>
        </div>

        <div className="sa-col">
          <Launch label="More" items={[
            { to: '/ledger', icon: 'file-text', color: PALETTE.brown, name: 'Statement' },
            { to: '/reports', icon: 'chart', color: PALETTE.teal, name: 'Reports' },
            { to: '/recurring', icon: 'repeat', color: PALETTE.indigo, name: 'Recurring', note: recurring > 0 && `${recurring} active` },
            { to: '/budgets', icon: 'piggy-bank', color: PALETTE.orange, name: 'Budgets', note: budgets > 0 && `${budgets} set` },
            { to: '/loans', icon: 'hand-coins', color: PALETTE.pink, name: 'Dues' },
            { to: '/assets', icon: 'landmark', color: PALETTE.blue, name: 'Assets' },
            { to: '/connect', icon: 'zap', color: PALETTE.yellow, name: 'Banks' },
            { to: '/categories', icon: 'tag', color: PALETTE.purple, name: 'Categories' },
          ]} />
          <section className="sa-section">
            <div className="list-header"><span>Recent</span>{txs.length > 0 && <Link to="/search">See all</Link>}</div>
            <TxList partial txs={recent} accounts={accounts} categories={categories} empty="Nothing recorded yet" />
          </section>
        </div>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- Investors */

function SharesSheet({ onClose }: { onClose: () => void }) {
  const { company } = useSettings();
  const was = String(company!.totalShares);
  const [v, setV] = useState(was);
  const save = () => {
    const n = Number(v.replace(/,/g, ''));
    if (!(n > 0)) return;
    setSettings({ company: { ...company!, totalShares: n } });
    haptic('success');
    onClose();
  };
  return (
    <Sheet title="Total shares" onClose={onClose} size="sm" dirty={v !== was} action={{ label: 'Save', onClick: save }}>
      <form className="form" onSubmit={(e) => (e.preventDefault(), save())}>
        <Field label="Shares in the company" hint="Leave it at 100 to write shares as percentages.">
          <input inputMode="decimal" autoFocus value={v} onChange={(e) => setV(e.target.value)} />
        </Field>
      </form>
    </Sheet>
  );
}

export function Investors() {
  const { editTx, toast } = useApp();
  const { company } = useSettings();
  const investors = useRows('investors');
  const txs = useRows('txs');
  const [sharing, setSharing] = useState(false);
  const total = company!.totalShares;
  const o = ownership(investors, total);
  const made = useMemo(() => profit(txs), [txs]);
  const all = useMemo(() => {
    const sum = { put: 0, paid: 0 };
    for (const t of txs) if (t.type === 'invest') sum.put += t.amount;
    else if (t.type === 'payout') sum.paid += t.amount;
    return sum;
  }, [txs]);

  async function remove(i: Investor) {
    const ids = await dbFor('company').txs.filter((t) => t.investorId === i.id).primaryKeys();
    const ok = await confirm({
      title: `Delete “${i.name}”?`,
      message: ids.length ? `Their ${ids.length} investment and payout ${ids.length === 1 ? 'entry is' : 'entries are'} deleted too, which changes your account balances. This can’t be undone.` : 'This can’t be undone.',
      confirmLabel: 'Delete',
      destructive: true,
    });
    if (!ok) return false;
    await dbFor('company').txs.bulkDelete(ids);
    toast(`Deleted “${i.name}”`);
    return true;
  }

  return (
    <Screen title="Investors" className="sb">
      {investors.length > 0 && (
        <section className="card co-own-card" aria-label="Ownership">
          <div className="co-own-top">
            <span><span className="t-footnote secondary">Invested so far</span><Money value={all.put} size="xl" /></span>
            {all.paid > 0 && <span className="co-right"><span className="t-footnote secondary">Paid back</span><Money value={all.paid} size="lg" /></span>}
          </div>
          <Ownership investors={investors} total={total} />
          {o.over && <p className="sb-warn-line">{o.held.toLocaleString()} shares are given out, but the company has {total.toLocaleString()}.</p>}
        </section>
      )}
      <EntityManager<Investor>
        noun="investor"
        table={db.investors}
        empty="No investors yet"
        blank={{ name: '', shares: 0, color: PALETTE_COLORS[(investors.length * 5) % PALETTE_COLORS.length] }}
        fields={[
          { key: 'name', label: 'Name', type: 'text', placeholder: 'Person or fund' },
          { key: 'shares', label: total === 100 ? 'Share (%)' : `Shares, out of ${total.toLocaleString()}`, type: 'number', optional: true },
          { key: 'note', label: 'Note', type: 'text', optional: true, placeholder: 'Round, date, agreement…' },
          { key: 'color', label: 'Colour', type: 'swatch' },
        ]}
        prepare={(i) => ({ ...i, shares: Math.max(0, i.shares) })}
        onDelete={remove}
        row={(i) => {
          const m = investorMoney(i.id, txs);
          const pct = o.pct.get(i.id) ?? 0;
          return {
            monogram: monogram(i.name),
            color: i.color,
            title: i.name,
            sub: i.note ?? (i.shares ? undefined : 'Tap to set their share'),
            badge: pctText(pct),
            cols: [['Invested', money(m.invested)], ['Paid back', money(m.paid)]],
            foot: pct > 0 && made > 0 ? <>Share of profit so far <b className="num">{money(Math.round((made * pct) / 100))}</b></> : undefined,
          };
        }}
        actions={(i) => <button type="button" className="btn tinted sm" onClick={() => editTx({ type: 'invest', investorId: i.id })}>Add money</button>}
      />
      <List footer={total === 100 ? 'With 100 shares, a share is simply a percentage.' : undefined}>
        <Row icon="percent" color={PALETTE.brown} title="Total shares" value={total.toLocaleString()} onClick={() => setSharing(true)} />
      </List>
      {sharing && <SharesSheet onClose={() => setSharing(false)} />}
    </Screen>
  );
}

/* ---------------------------------------------------------------- Statement: debit, credit, balance */

const shiftMonth = (ym: string, n: number) => toISO(new Date(+ym.slice(0, 4), +ym.slice(5, 7) - 1 + n, 1)).slice(0, 7);

export function Ledger() {
  const { editTx, toast } = useApp();
  useSettings(); // figures follow "hide amounts"
  const accounts = useRows('accounts');
  const categories = useRows('categories');
  const txs = useRows('txs');
  const [params, setParams] = useSearchParams();
  const wanted = Number(params.get('account'));
  const accountId = accounts.some((a) => a.id === wanted) ? wanted : undefined;
  const now = todayISO().slice(0, 7);
  const ym = /^\d{4}-\d{2}$/.test(params.get('month') ?? '') ? params.get('month')! : now;
  const set = (patch: { account?: string; month?: string }) => {
    const next = { account: params.get('account') ?? '', month: params.get('month') ?? '', ...patch };
    setParams(Object.fromEntries(Object.entries(next).filter(([, v]) => v)), { replace: true });
  };
  const range = periodRange('monthly', fromISO(`${ym}-01`));
  const st = useMemo(() => statement(txs, accounts, { accountId, start: range.start, end: range.end }), [txs, accounts, accountId, range.start, range.end]);
  const cat = new Map(categories.map((c) => [c.id, c.name]));
  const kind = (t: Tx) =>
    t.type === 'invest' ? 'Investment' : t.type === 'payout' ? 'Investor payout' : t.type === 'transfer' ? 'Transfer' : (cat.get(t.categoryId ?? -1) ?? '');
  const cell = (n: number) => (n ? figure(n) : '');

  async function share() {
    const name = accounts.find((a) => a.id === accountId)?.name ?? 'All accounts';
    const csv = toCsv([
      ['date', 'particulars', 'category', 'debit', 'credit', 'balance'],
      [range.start, 'Opening balance', '', '', '', st.opening],
      ...st.rows.map((r) => [r.t.date, r.t.name, kind(r.t), r.debit || '', r.credit || '', r.balance]),
      [range.end, 'Closing balance', '', st.debit, st.credit, st.closing],
    ]);
    const { message } = await saveFile(`statement-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${ym}.csv`, csv);
    if (message) toast(message);
  }

  return (
    <Screen title="Statement" back className="sb"
      actions={<button type="button" className="nav-btn" aria-label="Export this statement" disabled={!st.rows.length} onClick={() => void share()}><Download size={22} /></button>}>
      <div className="sa-fchips" role="group" aria-label="Account">
        <button type="button" className="chip" aria-pressed={accountId == null} onClick={() => set({ account: '' })}>All accounts</button>
        {accounts.map((a) => <button type="button" key={a.id} className="chip" aria-pressed={accountId === a.id} onClick={() => set({ account: String(a.id) })}>{a.name}</button>)}
      </div>
      <section className="card co-ledger">
        <div className="co-month">
          <button type="button" className="icon-btn" aria-label="Previous month" onClick={() => set({ month: shiftMonth(ym, -1) })}><ChevronRight className="flip" size={22} /></button>
          <span className="t-headline" aria-live="polite">{fromISO(`${ym}-01`).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</span>
          <button type="button" className="icon-btn" aria-label="Next month" disabled={ym >= now} onClick={() => set({ month: shiftMonth(ym, 1) })}><ChevronRight size={22} /></button>
        </div>
        <table className="num">
          <thead><tr><th>Particulars</th><th className="r">Debit</th><th className="r">Credit</th><th className="r">Balance</th></tr></thead>
          <tbody>
            <tr className="co-sum"><td>Opening</td><td /><td /><td className="r">{figure(st.opening)}</td></tr>
            {st.rows.map((r) => (
              <tr key={r.t.id} tabIndex={0} onClick={() => editTx(r.t)} onKeyDown={(e) => e.key === 'Enter' && editTx(r.t)}>
                <td>
                  <span className="co-name">{r.t.name}</span>
                  <span className="co-sub">{[fromISO(r.t.date).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }), kind(r.t) !== r.t.name && kind(r.t)].filter(Boolean).join(' · ')}</span>
                </td>
                <td className="r">{cell(r.debit)}</td>
                <td className="r pos">{cell(r.credit)}</td>
                <td className="r">{figure(r.balance)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot><tr className="co-sum"><td>Closing</td><td className="r">{cell(st.debit)}</td><td className="r pos">{cell(st.credit)}</td><td className="r">{figure(st.closing)}</td></tr></tfoot>
        </table>
        {!st.rows.length && <Empty compact icon="file-text" title="No entries this month" />}
      </section>
      {accountId == null && accounts.length > 1 && <p className="t-footnote secondary sb-note">Transfers between your own accounts are left out here. Pick one account to see them.</p>}
    </Screen>
  );
}

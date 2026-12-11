import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ClipboardPaste, Copy, Download, TriangleAlert, Upload } from 'lucide-react';
import { aiPrompt, applyImport, previewImport, readTemplate, templateCsv, type ImportPlan, type ImportRow } from '../lib/importer';
import { saveFile } from '../lib/files';
import { currencySymbol, money, prettyDate, useSettings } from '../lib/format';
import { ACCOUNT_ICONS, PALETTE } from '../lib/icons';
import { useRows } from '../lib/live';
import { confirm, haptic, List, Row, Screen, showToast, useApp } from '../components/ui';
import '../styles/screens-b.css';

const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;
const CURRENCY: Record<string, string> = { IN: 'Indian rupees (INR)', NP: 'Nepali rupees (NPR)' };
const ENTRIES_SHOWN = 100;

function Review({ plan, rows, onDone }: { plan: ImportPlan; rows: ImportRow[]; onDone: () => void }) {
  const { toast } = useApp();
  const navigate = useNavigate();
  const s = useSettings();
  const [busy, setBusy] = useState(false);
  const { accounts, txs, problems, investors } = plan;
  const ledger = s.book === 'company' ? s.company?.name || 'Company' : 'Personal';
  const dates = txs.map((t) => t.date).sort();
  const nothing = !txs.length && accounts.every((a) => a.id != null && a.before === a.after) && investors.every((i) => i.id != null && i.shares == null);
  const names = new Map(accounts.map((a) => [a.key, a.name]));
  const newCats = new Map(plan.categories.map((c) => [c.key, c.name]));
  const categories = new Map(useRows('categories').map((c) => [c.id, c.name]));
  const notes = [
    plan.duplicates > 0 && `${count(plan.duplicates, 'entry is', 'entries are')} already in Khata and will be skipped.`,
    plan.examples > 0 && `${count(plan.examples, 'example row')} left out.`,
    plan.categories.length > 0 && `New ${plan.categories.length === 1 ? 'category' : 'categories'}: ${plan.categories.map((c) => c.name).join(', ')}.`,
  ].filter(Boolean);

  async function add() {
    if (busy) return;
    setBusy(true);
    try {
      const { added, undo } = await applyImport(rows, s.book);
      haptic('success');
      navigate('/', { replace: true });
      showToast(added ? `Added ${count(added, 'entry', 'entries')}` : 'Accounts updated', { label: 'Undo', run: () => void undo().then(() => showToast('Import undone')) });
    } catch {
      setBusy(false);
      toast('Couldn’t import. Nothing was added.');
    }
  }
  async function discard() {
    if (await confirm({ title: 'Discard this file?', message: 'Nothing will be added.', confirmLabel: 'Discard', destructive: true })) onDone();
  }
  const copyProblems = () => {
    const text = `These rows in the Khata CSV have problems. Fix them and send me the whole file again, with the same header:\n${problems.map((p) => `- Row ${p.row} (${p.label}): ${p.reason}`).join('\n')}`;
    navigator.clipboard.writeText(text).then(() => toast('Copied. Paste it to the AI.'), () => toast('Couldn’t copy'));
  };

  return (
    <div className="stack">
      <section className="card sb-prev-head">
        <h2 className="t-title3">{nothing ? 'Nothing to add' : txs.length ? `${count(txs.length, 'entry', 'entries')} to add` : 'No new entries'}</h2>
        <p className="t-subhead secondary">
          Into <b>{ledger}</b>{dates.length > 0 && `, ${prettyDate(dates[0])} to ${prettyDate(dates[dates.length - 1])}`}. {notes.join(' ')}
        </p>
      </section>

      {problems.length > 0 && (
        <section className="card sb-prev-head">
          <p className="sb-warn-line"><TriangleAlert size={16} aria-hidden="true" /> {count(problems.length, 'row has a problem', 'rows have a problem')} and will be left out. It’s best to fix them first, or the balances may be off.</p>
          <ul className="im-problems">
            {problems.slice(0, 20).map((p, i) => <li key={i}><b>Row {p.row}</b> {p.label}<span>{p.reason}</span></li>)}
          </ul>
          {problems.length > 20 && <p className="t-footnote secondary">and {problems.length - 20} more</p>}
          <button type="button" className="btn gray" onClick={copyProblems}><Copy size={16} aria-hidden="true" /> Copy problems for the AI</button>
        </section>
      )}

      {accounts.length > 0 && (
        <List header="Balances after import" footer="Compare these with your bank app before you add them.">
          {accounts.map((a) => (
            <Row key={a.key} icon={ACCOUNT_ICONS[a.kind]} color={PALETTE.blue} title={a.name} value={money(a.after, { force: true })}
              subtitle={[a.id == null ? 'New account' : `Now ${money(a.before, { force: true })}`, a.entries > 0 && count(a.entries, 'entry', 'entries')].filter(Boolean).join(' · ')}>
              {a.kept && <span className="row-sub im-warn">Already has entries, so the balance in the file isn’t used</span>}
            </Row>
          ))}
        </List>
      )}

      {investors.length > 0 && (
        <List header="Investors">
          {investors.map((i) => <Row key={i.key} icon="users" color={PALETTE.orange} title={i.name} subtitle={i.id == null ? 'New investor' : undefined} value={i.shares != null ? count(i.shares, 'share') : undefined} />)}
        </List>
      )}

      {txs.length > 0 && (
        <details className="card im-entries">
          <summary>See the entries</summary>
          <ul>
            {txs.slice(0, ENTRIES_SHOWN).map((t) => (
              <li key={t.hash}>
                <span>
                  <span className="ellipsis">{t.name}</span>
                  <span className="t-footnote secondary ellipsis">
                    {[prettyDate(t.date), t.to ? `${names.get(t.account)} to ${names.get(t.to)}` : names.get(t.account), t.category ? newCats.get(t.category) : t.categoryId ? categories.get(t.categoryId) : undefined].filter(Boolean).join(' · ')}
                  </span>
                </span>
                <b>{t.type === 'income' || t.type === 'invest' ? '+' : t.type === 'transfer' ? '' : '−'}{money(t.amount, { force: true })}</b>
              </li>
            ))}
          </ul>
          {txs.length > ENTRIES_SHOWN && <p className="t-footnote secondary">and {(txs.length - ENTRIES_SHOWN).toLocaleString()} more</p>}
        </details>
      )}

      <div className="sb-prev-bar">
        <p className="t-footnote secondary" role="status">{nothing ? 'Everything here is already in Khata, or was left out.' : 'Nothing is saved until you tap Add.'}</p>
        <div className="row">
          <button type="button" className="btn gray" onClick={nothing ? onDone : discard}>{nothing ? 'Back' : 'Discard'}</button>
          {!nothing && <button type="button" className="btn filled" disabled={busy} onClick={() => void add()}>{busy ? 'Adding…' : 'Add all'}</button>}
        </div>
      </div>
    </div>
  );
}

export function Import() {
  const { toast } = useApp();
  const s = useSettings();
  const accounts = useRows('accounts');
  const categories = useRows('categories');
  const [text, setText] = useState('');
  const [found, setFound] = useState<{ plan: ImportPlan; rows: ImportRow[] } | null>(null);
  const company = s.book === 'company';

  async function read(t: string) {
    if (t.startsWith('PK')) return toast('That’s an Excel file. Ask the AI for CSV, or save it as CSV.');
    const rows = readTemplate(t);
    if (!rows) return toast('This isn’t the Khata template. For a bank’s own file, use Statement in Banks & SMS.');
    if (!rows.length) return toast('The file has no rows under its header');
    try {
      setFound({ rows, plan: await previewImport(rows, s.book) });
      window.scrollTo(0, 0);
    } catch {
      toast('Couldn’t read the file');
    }
  }
  async function download() {
    const { message } = await saveFile(`khata-template-${s.book}.csv`, templateCsv(s.book));
    if (message) toast(message);
  }
  const copy = () => {
    const prompt = aiPrompt({ book: s.book, currency: CURRENCY[s.country] ?? currencySymbol(), accounts: accounts.map((a) => a.name), categories });
    navigator.clipboard.writeText(prompt).then(() => toast('Copied. Paste it to the AI with the template.'), () => toast('Couldn’t copy'));
  };

  if (found) return <Screen title="Check the import" back className="sb"><Review {...found} onDone={() => setFound(null)} /></Screen>;
  return (
    <Screen title="Import" back className="sb">
      <div className="stack">
        <p className="t-subhead secondary sb-note">
          Bring in every account, balance and entry with one file that an AI fills in for you. It goes into your <b>{company ? s.company?.name || 'Company' : 'Personal'}</b> ledger.
          {s.company && ` For the other one, switch to ${company ? 'Personal' : 'Company'} first.`}
        </p>
        <section className="card form">
          <ol className="steps im-steps">
            <li><div><b>Download the template</b><span>It has example rows for {company ? 'accounts, debits, credits, transfers and investors' : 'accounts, spending, income and transfers'}.</span>
              <button type="button" className="btn gray" onClick={() => void download()}><Download size={16} aria-hidden="true" /> Download template</button></div></li>
            <li><div><b>Ask an AI to fill it</b><span>Give it the template, these instructions and your statements. The instructions include your account and category names, but no amounts.</span>
              <button type="button" className="btn gray" onClick={copy}><Copy size={16} aria-hidden="true" /> Copy instructions</button></div></li>
            <li><div><b>Upload the filled file</b><span>You’ll see every balance before anything is saved.</span>
              <label className="btn filled"><Upload size={16} aria-hidden="true" /> Upload file
                <input type="file" accept=".csv,text/csv,text/plain,text/comma-separated-values" className="sr"
                  onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) await read(await f.text()); }} />
              </label></div></li>
          </ol>
        </section>
        <details className="card im-entries">
          <summary>The AI gave me text, not a file</summary>
          <div className="form">
            <textarea rows={6} value={text} onChange={(e) => setText(e.target.value)} aria-label="Filled template as text" placeholder="Paste its whole answer here" spellCheck={false} />
            <button type="button" className="btn gray" disabled={!text.trim()} onClick={() => void read(text)}><ClipboardPaste size={16} aria-hidden="true" /> Read it</button>
          </div>
        </details>
        <p className="t-footnote secondary sb-note">
          The AI you choose will see whatever you give it. Remove full account numbers and addresses from statements first.
          Have a CSV straight from your bank? <Link to="/connect" state={{ tab: 'csv' }}>Import a statement</Link> instead.
        </p>
      </div>
    </Screen>
  );
}

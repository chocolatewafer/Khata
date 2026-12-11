import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ComponentType } from 'react';
import { Link, Navigate, NavLink, Route, Routes, useLocation, useNavigate, useNavigationType, useSearchParams } from 'react-router-dom';
import {
  ChartPie, Funnel, HandCoins, House, Info, Landmark, ListOrdered, PiggyBank, Plus, Repeat, Search, Settings, Split, Tags, Target,
  FileText, Users, Wallet, Zap, type LucideIcon,
} from 'lucide-react';
import { dbFor, type Tx } from './db';
import { processRecurring } from './lib/automation';
import { getSettings, money, setSettings, useSettings } from './lib/format';
import { checkAlerts, initNotifications } from './lib/notify';
import { drainCaptures } from './lib/captureRun';
import { SystemBars, SystemBarsStyle } from '@capacitor/core';
import { Capture, isNative } from './lib/native';
import { AppCtx, DialogHost, Logo, showToast, ToastHost, type Fab } from './components/ui';
import { TxForm } from './components/TxForm';
import { CalcPill } from './components/CalcPill';
import { Home } from './pages/Home';
import { Transactions } from './pages/Transactions';
import { BookSwitch } from './components/BookSwitch';
import { InvestForm } from './components/InvestForm';

// Home and Activity open with the app; everything else arrives in the background right after, so the
// first screen isn't held up and later ones are already there when tapped.
const loaders = {
  company: () => import('./pages/Company'),
  more: () => import('./pages/More'),
  reports: () => import('./pages/Reports'),
  budgets: () => import('./pages/Budgets'),
  connect: () => import('./pages/Automation'),
  import: () => import('./pages/Import'),
  silent: () => import('./pages/SilentAdd'),
  welcome: () => import('./pages/Welcome'),
  about: () => import('./pages/About'),
};
const ready: (() => Promise<unknown>)[] = [];
function page<M, K extends keyof M>(load: () => Promise<M>, name: K): ComponentType {
  let here: ComponentType | undefined;
  const get = () => load().then((m) => (here = m[name] as ComponentType));
  ready.push(get);
  const Later = lazy(() => get().then((c) => ({ default: c })));
  // React holds back a lazy page for about 0.3s even when its code is already here, so use it directly then.
  // Decided once per visit: swapping later would reset the page.
  return function Page() {
    const [Now] = useState<ComponentType>(() => here ?? Later);
    return <Now />;
  };
}
const Company = { Home: page(loaders.company, 'CompanyHome'), Setup: page(loaders.company, 'CompanySetup'), Investors: page(loaders.company, 'Investors'), Ledger: page(loaders.company, 'Ledger') };
const Accounts = page(loaders.more, 'Accounts');
const Assets = page(loaders.more, 'Assets');
const Categories = page(loaders.more, 'Categories');
const Goals = page(loaders.more, 'Goals');
const Loans = page(loaders.more, 'Loans');
const RecurringPage = page(loaders.more, 'RecurringPage');
const SettingsPage = page(loaders.more, 'SettingsPage');
const Splits = page(loaders.more, 'Splits');
const TagsPage = page(loaders.more, 'Tags');
const Reports = page(loaders.reports, 'Reports');
const Budgets = page(loaders.budgets, 'Budgets');
const Connect = page(loaders.connect, 'Connect');
const ImportPage = page(loaders.import, 'Import');
const SilentAdd = page(loaders.silent, 'SilentAdd');
const Welcome = page(loaders.welcome, 'Welcome');
const About = page(loaders.about, 'About');

/** Has the first screen's code in hand before anything is drawn, when that screen isn't one that ships with the app. */
export async function firstPage() {
  const path = location.pathname.slice(import.meta.env.BASE_URL.length - 1);
  const s = getSettings();
  if (s.onboarded && (path === '/search' || (path === '/' && s.book === 'personal'))) return;
  const all = Promise.all(ready.map((load) => load())).catch(() => undefined);
  await Promise.race([all, new Promise((r) => setTimeout(r, 1500))]);
}

type NavItem = readonly [to: string, label: string, icon: LucideIcon];

const TABS: readonly NavItem[] = [
  ['/', 'Home', House],
  ['/search', 'Activity', ListOrdered],
  ['/reports', 'Reports', ChartPie],
  ['/accounts', 'Accounts', Wallet],
];

const COMPANY_TABS: readonly NavItem[] = [
  ['/', 'Home', House],
  ['/search', 'Activity', ListOrdered],
  ['/investors', 'Investors', Users],
  ['/accounts', 'Accounts', Wallet],
];

const COMPANY_SIDE: readonly (readonly [string, readonly NavItem[]])[] = [
  ['Company', COMPANY_TABS],
  ['Books', [['/ledger', 'Statement', FileText], ['/reports', 'Reports', ChartPie]]],
  ['Plan', [['/budgets', 'Budgets', PiggyBank], ['/recurring', 'Recurring', Repeat], ['/loans', 'Dues', HandCoins], ['/assets', 'Assets', Landmark]]],
  ['Automate', [['/connect', 'Banks & SMS', Zap]]],
];

const SIDE: readonly (readonly [string, readonly NavItem[]])[] = [
  ['Library', TABS],
  ['Plan', [['/budgets', 'Budgets', PiggyBank], ['/goals', 'Goals', Target], ['/recurring', 'Recurring', Repeat]]],
  ['Money', [['/loans', 'Loans', HandCoins], ['/split', 'Bill Splitter', Split], ['/assets', 'Assets', Landmark], ['/tags', 'Labels', Tags]]],
  ['Automate', [['/connect', 'Banks & SMS', Zap]]],
];

const THEME_BG = { light: '#f6f1ed', dark: '#130d0b' } as const;

function Sidebar({ groups }: { groups: typeof SIDE }) {
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  return (
    <aside className="side" aria-label="Main">
      <Link to="/" className="brand"><span className="logo"><Logo /></span><span>Khata</span></Link>
      <BookSwitch block />
      <form className="side-search" role="search" onSubmit={(e) => (e.preventDefault(), navigate(`/search${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ''}`))}>
        <Search size={16} aria-hidden="true" />
        <input type="search" placeholder="Search" aria-label="Search transactions" value={q} onChange={(e) => setQ(e.target.value)} />
      </form>
      <nav className="side-nav">
        {groups.map(([group, links]) => (
          <div key={group} className="side-group">
            <div className="side-label">{group}</div>
            {links.map(([to, label, Icon]) => (
              <NavLink key={to} to={to} end={to === '/'}><Icon size={20} aria-hidden="true" /><span>{label}</span></NavLink>
            ))}
          </div>
        ))}
      </nav>
      <div className="side-group side-bottom">
        <NavLink to="/settings"><Settings size={20} aria-hidden="true" /><span>Preferences</span></NavLink>
        <NavLink to="/about"><Info size={20} aria-hidden="true" /><span>About</span></NavLink>
      </div>
    </aside>
  );
}

export function App() {
  const s = useSettings();
  const [tx, setTx] = useState<Partial<Tx> | null>(null);
  const [fab, setFab] = useState<Fab>(null);
  const [dock, setDock] = useState<HTMLElement | null>(null);
  const { pathname } = useLocation();
  const how = useNavigationType();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const company = s.book === 'company';
  const tabs = company ? COMPANY_TABS : TABS;
  const fresh = company && !s.company && pathname !== '/settings'; // the company book hasn't been started
  const isTab = tabs.some(([to]) => to === pathname);
  const bare = pathname === '/welcome' || pathname === '/silent_add' || fresh;
  const showFab = pathname !== '/settings' && pathname !== '/about';

  const toast = useCallback(showToast, []);
  const ctx = useMemo(() => ({ editTx: (t: Partial<Tx> = {}) => setTx(t), toast, setFab, dock }), [toast, dock]);

  useEffect(() => {
    const root = document.documentElement;
    if (s.theme === 'system') root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', s.theme);
    document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((m) => {
      const own = m.media.includes('dark') ? THEME_BG.dark : THEME_BG.light;
      m.content = s.theme === 'system' ? own : THEME_BG[s.theme];
    });
  }, [s.theme]);

  // first run: people who already have data skip the welcome flow
  useEffect(() => {
    if (getSettings().onboarded || pathname === '/silent_add') return;
    dbFor('personal').txs.count().then((n) => (n ? setSettings({ onboarded: true }) : navigate('/welcome', { replace: true })));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // fetch the other screens once the first one is up
  useEffect(() => {
    const id = window.setTimeout(() => ready.forEach((load) => void load().catch(() => undefined)), 600);
    return () => window.clearTimeout(id);
  }, []);

  // phone apps: match the status bar to the theme, and open what a tapped reminder is about
  useEffect(() => {
    if (!isNative()) return;
    const dark = matchMedia('(prefers-color-scheme: dark)');
    const paint = () => void SystemBars.setStyle({ style: (s.theme === 'system' ? dark.matches : s.theme === 'dark') ? SystemBarsStyle.Dark : SystemBarsStyle.Light }).catch(() => undefined);
    paint();
    dark.addEventListener('change', paint);
    return () => dark.removeEventListener('change', paint);
  }, [s.theme]);
  useEffect(() => {
    if (!isNative()) return;
    const sub = import('./lib/notifyNative').then((n) => n.onNativeTap((url) => navigate(url)));
    return () => void sub.then((h) => h.remove());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ask the browser not to clear the ledger when the device runs low on space
  useEffect(() => {
    if (s.onboarded && !isNative()) void navigator.storage?.persist?.().catch(() => undefined);
  }, [s.onboarded]);

  // post due recurring items on launch and whenever the app comes back to the foreground
  const running = useRef(false);
  useEffect(() => {
    const run = async () => {
      if (running.current) return;
      running.current = true;
      try {
        const n = await processRecurring();
        if (n) toast(`Posted ${n} recurring transaction${n > 1 ? 's' : ''}`);
      } finally {
        running.current = false;
      }
      checkAlerts();
    };
    void initNotifications().catch(() => undefined).then(run);
    const id = setInterval(checkAlerts, 10 * 60e3);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void run();
      // the phone holds tonight's nudge; drop it if something was logged just now
      else if (isNative()) void checkAlerts();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => (clearInterval(id), document.removeEventListener('visibilitychange', onVisible));
  }, [toast]);

  // Android app: file bank alerts captured while Khata was closed, and new ones as they arrive
  useEffect(() => {
    if (!isNative()) return;
    let stop = false;
    const run = async () => {
      try {
        const { added, review } = await drainCaptures();
        if (stop) return;
        if (added.length === 1) toast(`Added ${money(added[0].amount)} · ${added[0].name}`);
        else if (added.length > 1) toast(`Added ${added.length} transactions from bank alerts`);
        if (review) toast(`${review} alert${review > 1 ? 's' : ''} need${review > 1 ? '' : 's'} an amount`, { label: 'Review', run: () => navigate('/connect') });
        if (added.length) checkAlerts();
      } catch {
        // the native side is unavailable (e.g. an old build); nothing to file
      }
    };
    void run();
    const sub = Capture.addListener('pending', () => void run());
    return () => {
      stop = true;
      void sub.then((h) => h.remove());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [toast]);

  // the app shortcut, home-screen links and the daily reminder open /?add=1
  useEffect(() => {
    if (params.get('add')) {
      setTx({});
      setParams({}, { replace: true });
    }
  }, [params, setParams]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  return (
    <AppCtx.Provider value={ctx}>
      <div className={`app ${bare ? 'bare' : ''}`}>
        {!bare && <Sidebar groups={company ? COMPANY_SIDE : SIDE} />}
        <main className="main">
          <div className={`page ${how === 'POP' ? 'back' : ''}`} key={`${s.book}${pathname}`}>
            <Suspense fallback={null}>
            {fresh && !(pathname === '/welcome' || pathname === '/silent_add') ? <Company.Setup /> : <Routes>
              <Route path="/" element={company ? <Company.Home /> : <Home />} />
              {company && <Route path="/investors" element={<Company.Investors />} />}
              {company && <Route path="/ledger" element={<Company.Ledger />} />}
              <Route path="/accounts" element={<Accounts />} />
              <Route path="/reports" element={<Reports />} />
              <Route path="/search" element={<Transactions />} />
              <Route path="/budgets" element={<Budgets />} />
              <Route path="/recurring" element={<RecurringPage />} />
              <Route path="/connect" element={<Connect />} />
              <Route path="/import" element={<ImportPage />} />
              <Route path="/automation" element={<Navigate to="/connect" replace />} />
              <Route path="/silent_add" element={<SilentAdd />} />
              <Route path="/welcome" element={<Welcome />} />
              <Route path="/about" element={<About />} />
              <Route path="/categories" element={<Categories />} />
              <Route path="/goals" element={<Goals />} />
              <Route path="/loans" element={<Loans />} />
              <Route path="/assets" element={<Assets />} />
              <Route path="/tags" element={<TagsPage />} />
              <Route path="/split" element={<Splits />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>}
            </Suspense>
          </div>
        </main>
      </div>
      {!bare && (
        <div className="dock">
          <div className="dock-in">
            <div className="dock-slot" ref={setDock}>
              {isTab && (
                <nav className="tabbar" aria-label="Tabs">
                  {tabs.map(([to, label, Icon]) => (
                    <NavLink key={to} to={to} end>
                      <Icon size={22} aria-hidden="true" />
                      <span>{label}</span>
                    </NavLink>
                  ))}
                </nav>
              )}
            </div>
            {showFab && (
              <button className="fab" key={fab?.icon ?? 'tx'} aria-label={fab?.icon === 'filter' ? 'Filter' : fab ? 'Add' : 'Add transaction'} onClick={fab?.run ?? (() => setTx({}))}>
                {fab?.icon === 'filter' ? <Funnel size={22} aria-hidden="true" /> : <Plus size={28} strokeWidth={2.4} aria-hidden="true" />}
              </button>
            )}
          </div>
        </div>
      )}
      <CalcPill />
      {tx && (tx.type === 'invest' || tx.type === 'payout'
        ? <InvestForm key={tx.id ?? 'new'} initial={tx} onClose={() => setTx(null)} />
        : <TxForm key={tx.id ?? 'new'} initial={tx} onClose={() => setTx(null)} />)}
      <ToastHost />
      <DialogHost />
    </AppCtx.Provider>
  );
}

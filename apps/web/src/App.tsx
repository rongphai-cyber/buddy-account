import { ConflictHost, confirmLeave, UnsavedHost } from './unsaved';
import { FaRegisterHost } from './components/FaRegister';
import { useEffect, useMemo, useRef, useState } from 'react';
import { PrintPage } from './components/DocPrint';
import { NavLink, Navigate, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom';
import { adminOnlyMenu, MENU, flattenMenu, fiscalYearLabel, formatDate, menuForPath, providerOnly, staleOpenYears, todayIso, workDateForYear, type MenuItem } from '@buddy/core';
import { OpenYearsWarning } from './components/OpenYearsWarning';
import { WorkYearScope } from './components/PeriodPicker';
import { useWorkYear } from './workRange';
import { menuState, ReadOnlyGuard } from './readonly';
import { useSession } from './session';
import type { Me } from './api';
import { cx, DateInput, focusStart, Modal, toast, Toasts, toastError, useHotkeys } from './ui';
import { MenuSearch } from './components/MenuSearch';
import { LoginPage, SetupPage } from './pages/Login';
import { SignupPage } from './pages/Signup';
import { LangSwitch } from './components/LangSwitch';
import { StyleButton } from './components/StylePicker';
import { HelpButton, HelpPanel, useHelpOpen, useHelpWide } from './help';
import { HomePage } from './pages/Home';
import { ProviderCustomerPage, ProviderCustomersPage } from './pages/provider/ProviderConsole';
import { MyProviderActionsPage, ProviderActionsPage } from './pages/provider/ProviderActions';
import { AccountsPage } from './pages/gl/Accounts';
import { JournalsPage } from './pages/gl/Journals';
import { JournalImportPage } from './pages/gl/JournalImport';
import { JournalAiReadPage } from './pages/gl/JournalAiRead';
import { AiDeskPage } from './pages/ai/AiDesk';
import { ConnectAiPage, McpConnectorPage } from './pages/ai/McpConnector';
import { BillSnapPage } from './pages/gl/BillSnap';
import { BillInboxPage } from './pages/gl/BillInbox';
import { JournalFormRoute } from './pages/gl/JournalForm';
import { BooksPage } from './pages/gl/Books';
import { TemplatesPage } from './pages/gl/Templates';
import { PermissionsPage } from './pages/settings/Permissions';
import { DefaultsPage } from './pages/settings/Defaults';
import { PriorYearPage } from './pages/gl/PriorYear';
import { BudgetPage } from './pages/gl/Budget';
import { JobsPage } from './pages/gl/Jobs';
import { JobCostPage } from './pages/reports/JobCost';
import { AccountDetailPage } from './pages/reports/AccountDetail';
import { OpeningPage } from './pages/gl/Opening';
import { CompanyPage } from './pages/settings/Company';
import { CompaniesPage } from './pages/settings/CompaniesAdmin';
import { PeriodsPage } from './pages/settings/Periods';
import { DepartmentsPage } from './pages/settings/Departments';
import { BranchesPage } from './pages/settings/Branches';
import { ProviderStaffPage, UsersPage } from './pages/settings/Users';
import { NewCompanyPage } from './pages/settings/NewCompany';
import { PasswordPage } from './pages/settings/Password';
import { MfaRequiredPage } from './pages/settings/TwoFactor';
import { InvitePage } from './pages/Invite';
import { UsageAlert, UsagePage } from './pages/settings/Usage';
import { PackagesPage } from './pages/settings/Packages';
import { ImportPage } from './pages/settings/Import';
import { TenantsPage } from './pages/settings/Tenants';
import { TrialBalancePage } from './pages/reports/TrialBalance';
import { LedgerPage } from './pages/reports/Ledger';
import { JournalBookPage } from './pages/reports/JournalBook';
import { StatementsPage } from './pages/reports/Statements';
import { FsLayoutsPage } from './pages/reports/FsLayouts';
import { CustomersPage, SalespersonsPage, SuppliersPage } from './pages/parties/Parties';
import { Wht50Page } from './pages/tax/Wht50';
import { KitsPage, OtherExpensesPage, OtherIncomesPage, ServicesPage, StockItemsPage } from './pages/items/Items';
import { ItemAccountGroupsPage, PricesPage, ReorderPage } from './pages/items/ItemTables';
import { BankAccountsPage, PaymentMethodsPage } from './pages/finance/Banking';
import { DocTypesPage, GlLinkPage } from './pages/settings/DocTypes';
import { PrintFormsPage } from './pages/settings/PrintForms';
import { AssetAccountGroupsPage, AssetFormPage, AssetsPage, DepreciationPage } from './pages/fa/Assets';
import { EmployeeFormPage, EmployeesPage } from './pages/payroll/Employees';
import { RunPage, RunsPage } from './pages/payroll/Runs';
import { CommissionNewPage, CommissionRunPage, CommissionSchemesPage, CommissionsPage } from './pages/docs/Commissions';
import { PayItemsPage, PayLawPage, TaxCalculatorPage } from './pages/payroll/PaySetup';
import { PayReportsPage, PayTaxPage } from './pages/payroll/Forms';
import { YearEndPage } from './pages/gl/YearEnd';
import { BackupPage } from './pages/settings/Backup';
import { ApiKeysPage } from './pages/settings/ApiKeys';
import { PdpaPage } from './pages/settings/Pdpa';
import { DevicesPage, SyncPage, SyncBadge } from './pages/settings/Sync';
import { HubPage, enteredBuddy, markEntered } from './pages/Hub';
import { recordTrail } from './navTrail';
import { EtaxPage } from './pages/tax/Etax';
import { AiSettingsPage } from './pages/settings/AiSettings';
import { ActivityLogPage } from './pages/settings/ActivityLog';
import { TradeImportPage } from './pages/tools/TradeImport';
import { AuxTools } from './components/AuxTools';
import { DataTablesPage } from './pages/settings/DataTables';
import { YearFixPage } from './pages/settings/YearFix';
import { TradeFormPage, TradeListPage } from './pages/docs/TradeDocs';
import { SettleFormPage, SettleListPage } from './pages/docs/SettleDocs';
import { CashFormPage, CashListPage } from './pages/docs/CashDocs';
import { DepositRefundFormPage, DepositRefundListPage } from './pages/docs/DepositRefunds';
import { BillFormPage, BillListPage } from './pages/docs/BillDocs';
import { PettyFormPage, PettyListPage } from './pages/docs/PettyCash';
import { OpeningFormPage, OpeningListPage } from './pages/docs/OpeningDocs';
import { DepositOpeningFormPage, DepositOpeningListPage } from './pages/docs/DepositOpening';
import { WhtRegisterPage } from './pages/tax/WhtRegister';
import { VatRegisterPage } from './pages/tax/VatRegister';
import { TaxFilingsPage } from './pages/tax/TaxFilings';
import { TaxReconcilePage } from './pages/tax/TaxReconcile';
import { StockPage } from './pages/inventory/Stock';
import { CountsPage } from './pages/inventory/Counts';
import { StockOpeningFormPage, StockOpeningListPage } from './pages/inventory/StockOpening';
import { SerialsPage } from './pages/inventory/Serials';
import { BankBookPage, BankDocFormPage, BankDocListPage } from './pages/docs/BankDocs';
import { ChequeActionPage, ChequeRegisterPage, ChequeSlipFormPage, ChequeSlipListPage } from './pages/docs/Cheques';
import { BankReconPage } from './pages/docs/BankRecon';
import { ReportCenterPage } from './pages/reports/ReportCenter';
import { DashboardPage } from './pages/reports/Dashboard';
import { DocLocatePage } from './components/DocLink';
import { InventoryAccountPage } from './pages/gl/InventoryAccount';
import { StockDocFormPage, StockDocListPage } from './pages/docs/StockDocs';
import { BANK_KINDS, BILL_KINDS, CASH_KINDS, DEPOSIT_REFUND, SETTLE_KINDS, STOCK_KINDS, TRADE_KINDS } from '@buddy/core';
import { APP_VERSION } from './version';
import { Presence } from './presence';
import { ProviderOnlinePage } from './pages/provider/OnlineUsers';

/** หน้าในศูนย์ผู้ให้บริการที่มีเมนูของตัวเอง — ลิงก์ "ลูกค้าทั้งหมด" (/provider) ไม่ติดสถานะเลือก */
const ownProviderPage = (p: string) => p.startsWith('/provider/actions') || p.startsWith('/provider/staff') || p.startsWith('/provider/online');

export const TONE: Record<string, string> = { PU: 'purchase', SA: 'sales', FI: 'finance', 'FI.BK': 'bank', TX: 'tax', IC: 'inventory', GL: 'gl', PAY: 'payroll', RP: 'reports', SET: 'setup', AI: 'ai', OT: 'home', ADM: 'admin' };
/**
 * ไอคอนเมนูหลัก — ชุดไอคอน WTS ของเจ้าของ (15/12/2569 · apps/web/public/icons/menu/*.webp 128px โปร่งใส)
 * ความหมายเดียวกันใช้ไอคอนเดียวกันทุกโปรแกรม WTS (docs/18) · เมนูที่ยังไม่มีไอคอนในชุด (ศูนย์ผู้ให้บริการ) ใช้สัญลักษณ์แทนจนกว่าเจ้าของส่งไอคอนมา
 */
const ICON: Record<string, string> = { PU: 'purchases', SA: 'sales', FI: 'finance', 'FI.BK': 'bank', TX: 'tax', IC: 'inventory', GL: 'accounting', PAY: 'payroll', RP: 'reports', SET: 'system-setup', OT: 'others' };
const ICON_FALLBACK: Record<string, string> = { PV: '🛎️', AI: '✨', ADM: '🎛️' };
/** ไอคอนในกล่องสีพาสเทลของเมนู · alt ว่าง (ชื่อเมนูอยู่ที่ aria-label ของปุ่ม) */
function MenuIcon({ name, fallback = '•' }: { name?: string; fallback?: string }) {
  if (!name) return <span className="hot" aria-hidden="true">{fallback}</span>;
  return <span className="hot ico" aria-hidden="true"><img src={`/icons/menu/${name}.webp`} alt="" width={128} height={128} decoding="async" draggable={false} /></span>;
}
const PHASE_TH: Record<string, string> = { P0: 'ฐานระบบ', P1: 'บัญชีแยกประเภท', P2: 'แฟ้มหลัก', P3: 'ซื้อ ขาย ภาษี', P4: 'ธนาคาร สินค้า', P5: 'รายงาน', P6: 'ผู้ดูแลระบบ', P7: 'ต่อยอด' };

export function App() {
  const { me, loading, needsSetup } = useSession();
  const loc = useLocation();
  const nav = useNavigate();
  if (loading) return <div className="boot">กำลังเปิด Buddy Account…</div>;
  // HANDOFF 184 invite link: opens without signing in (also from a browser signed in as someone else)
  const inv = /^\/invite\/([A-Za-z0-9_-]{20,100})$/.exec(loc.pathname);
  if (inv) return <><InvitePage token={inv[1]!} /><Toasts /></>;
  if (needsSetup) return <><SetupPage /><Toasts /></>;
  // สมัครใช้งานเอง (ข้อกำหนดเจ้าของ): ลิงก์ /signup เปิดได้โดยไม่ต้องเข้าระบบ
  if (!me) return <>{loc.pathname === '/signup' ? <SignupPage onBack={() => nav('/')} /> : <LoginPage />}<Toasts /></>;
  if (me.user.mfa_setup_required) return <><MfaRequiredPage /><Toasts /></>;
  // แอป AI ภายนอกขออนุญาต (HANDOFF 344): หน้าอนุญาตเต็มจอ หลังเข้าระบบ (ยังไม่เข้าระบบ = หน้าเข้าระบบด้านบน ที่อยู่คงเดิม)
  if (loc.pathname === '/connect/ai') return <><ConnectAiPage /><Toasts /></>;
  // ผู้ใช้ที่ผู้ดูแลให้เปิดได้เฉพาะโปรแกรมอื่น (ไม่มีสิทธิ์ Buddy · 09/11/2569): หน้าเปิดโปรแกรมเต็มจอ ไม่มีเมนูบัญชี
  // HANDOFF 214: ทุกหน้าหลังเข้าระบบแจ้งเมนูที่เปิดอยู่ (ศูนย์ผู้ให้บริการ › ผู้ใช้ที่ออนไลน์อยู่) — วางก่อนหน้าจอ ให้แจ้งก่อนหน้านั้นเรียก API
  if (me.user.hub_only) return <><Presence /><HubOnly /><Toasts /></>;
  // หน้าเลือกโปรแกรมเต็มจอ ไม่มีเมนู/แถบบนของ Buddy (เจ้าของ 10/11/2569 — แบบหน้ารวมระบบ WTS-App) · กดการ์ด Buddy Account = เข้าโปรแกรมบัญชี
  // เข้าระบบ/เปิดครั้งแรกของแท็บที่หน้าแรก "/" → หน้าเลือกโปรแกรมก่อนเสมอ (ลิงก์ตรงไปหน้าอื่นของ Buddy เปิดหน้านั้นเลย)
  if (me.company && loc.pathname === '/' && !enteredBuddy()) return <Navigate to="/hub" replace />;
  if (loc.pathname === '/hub' && me.company) return <><Presence /><HubPage /><Toasts /></>;
  // กล่องบิล หน้ามือถือ (เจ้าของ 13/12/2569): เต็มจอ ไม่มีเมนูบัญชี — ทุกคนที่เข้าระบบถ่ายบิลส่งได้
  if (loc.pathname === '/bills' && me.company) return <><Presence /><BillSnapPage /><Toasts /></>;
  // หน้าพิมพ์แยก (เปิดจากปุ่ม "เปิดหน้าพิมพ์ในแท็บใหม่"): เอกสารอย่างเดียว ไม่มีเมนู
  const pm = /^\/print\/(doc|journal)\/([0-9a-f-]{36})$/.exec(loc.pathname);
  if (pm) {
    const sp = new URLSearchParams(loc.search), lg = sp.get('lang');
    return <><Presence /><PrintPage kind={pm[1] as 'doc' | 'journal'} id={pm[2]!} slot={Number(sp.get('slot')) || 1} lang={lg === 'th' || lg === 'en' ? lg : null} /><Toasts /></>;
  }
  return <><Presence /><Shell /><AuxTools /><Toasts /><UnsavedHost /><ConflictHost /><FaRegisterHost /></>;
}

/** ผู้ใช้เฉพาะหน้าเปิดโปรแกรม: การ์ดโปรแกรมที่ได้รับสิทธิ์ + รหัสผ่าน/ยืนยันตัวตน (ที่อยู่อื่นทั้งหมด = หน้าเปิดโปรแกรม) */
function HubOnly() {
  const loc = useLocation();
  const nav = useNavigate();
  if (loc.pathname === '/account/password') return <div className="page narrow"><p><button type="button" onClick={() => nav('/')}>← กลับหน้าเปิดโปรแกรม</button></p><PasswordPage /></div>;
  return <HubPage />;
}

function Shell() {
  const { me, select, logout } = useSession();
  const nav = useNavigate();
  const loc = useLocation();
  // เปิดที่อยู่ตรงของเมนูที่ลูกค้าใช้ไม่ได้: ของผู้ให้บริการ (HANDOFF 199) · ที่ลูกค้ายังไม่ได้เปิด (HANDOFF 200)
  const pathMenu = menuForPath(loc.pathname) ?? '';
  // + เมนูเฉพาะผู้ดูแลระบบที่ซ่อนจากผู้อื่น (HANDOFF 201 บริษัททั้งหมด / ลบบริษัท)
  const gate: 'provider' | 'tenant' | 'admin' | null = !me || me.user.is_platform ? null : providerOnly(pathMenu) ? 'provider' : me.tenant_off?.includes(pathMenu) ? 'tenant' : adminOnlyMenu(pathMenu) === 'hide' && !me.user.is_admin ? 'admin' : null;
  // อยู่ใน Buddy แล้ว (กดการ์ด Buddy หรือเปิดลิงก์หน้าใดของ Buddy) — กลับหน้าแรก "/" ในแท็บนี้ = หน้าแรกของ Buddy ไม่ใช่หน้าเลือกโปรแกรม
  useEffect(() => markEntered(), []);
  // จดที่อยู่ของแต่ละก้าว — ลบเอกสารแล้วกลับหน้าที่เปิดมา (navTrail.ts)
  useEffect(() => recordTrail(loc.pathname + loc.search), [loc.key, loc.pathname, loc.search]);
  const [open, setOpen] = useState<string | null>(() => MENU.find((g) => flattenMenu(g.children).some((i) => i.route && loc.pathname.startsWith(i.route)))?.code ?? 'GL');
  const [mini, setMini] = useState(false);
  // หน้าเอกสาร (ใบใหม่/เปิดใบเดิม) บนจอ notebook/iPad กว้าง 901–1365px: ย่อเมนูข้างให้เอกสารพอดีจอ (เจ้าของ 18/11/2569 รอบ 3)
  // ผู้ใช้กด » ขยายเอง = ไม่ย่อให้อีกจนปิดโปรแกรม · ออกจากหน้าเอกสาร = ขยายคืนถ้าเป็นการย่อให้อัตโนมัติ
  const userWide = useRef(false), autoMini = useRef(false);
  useEffect(() => {
    const doc = /\/(new|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/.test(loc.pathname);
    const w = window.innerWidth;
    if (doc && w > 900 && w < 1366 && !userWide.current) { autoMini.current = true; setMini(true); }
    else if (!doc && autoMini.current) { autoMini.current = false; setMini(false); }
  }, [loc.pathname]);
  const [workDateOpen, setWorkDateOpen] = useState(false);
  const [mobileMenu, setMobileMenu] = useState(false);
  useEffect(() => setMobileMenu(false), [loc.pathname]);
  // เปลี่ยนหน้า (ลิงก์เอกสาร ที่อยู่เดิมที่ย้ายแล้ว) → กางกลุ่มเมนูของหน้านั้น
  useEffect(() => {
    const g = MENU.find((x) => flattenMenu(x.children).some((i) => i.route && loc.pathname.startsWith(i.route)));
    if (g) setOpen(g.code);
  }, [loc.pathname]);
  // เมนูแบบเลื่อนออก (มือถือ/แท็บเล็ต) วางใต้แถบบนพอดี ไม่ว่าแถบบนจะสูงกี่แถว
  useEffect(() => {
    const bar = document.querySelector('.topbar');
    if (!bar) return;
    const set = () => document.documentElement.style.setProperty('--top-h', `${(bar as HTMLElement).offsetHeight}px`);
    set();
    const ro = new ResizeObserver(set); ro.observe(bar);
    return () => ro.disconnect();
  }, [me?.company?.id]);
  // ไม่มีปุ่มลัด Alt+ตัวเลขของเมนูหลักแล้ว (เมนูเพิ่มได้ไม่จำกัด) — ใช้ค้นหาเมนู Ctrl+K แทน
  const [search, setSearch] = useState(false);
  const helpOpen = useHelpOpen();
  const helpWide = useHelpWide();
  // F1 = ผู้ช่วย Buddy (เจ้าของ 15/12/2569) — ตัวฟังปุ่มอยู่ใน help.tsx (ใช้ได้ในหน้าต่างด้วย)
  useHotkeys({ 'Alt+H': () => nav('/'), 'Ctrl+K': () => setSearch(true),
    // Alt+A = เพิ่ม (แบบ Express): กดปุ่ม "+ ใหม่" / "+ เพิ่ม…" ของหน้าจอนั้น (หน้าที่กำหนด Alt+A เองใช้ของหน้านั้น)
    'Alt+A': () => {
      const btns = [...document.querySelectorAll<HTMLButtonElement>('.page button')].filter((x) => !x.disabled && x.offsetParent !== null && (x.textContent ?? '').trim().startsWith('+'));
      (btns.find((x) => /^\+\s*ใหม่/.test((x.textContent ?? '').trim())) ?? btns.find((x) => [...x.querySelectorAll('kbd')].some((k) => /^Ins/.test(k.textContent ?? ''))) ?? btns.find((x) => /^\+\s*เพิ่ม/.test((x.textContent ?? '').trim())))?.click();
    } }, [], { base: true });
  // เปิดเอกสารใหม่ (+ ใหม่ · + เพิ่ม · Insert · บันทึก+ใหม่) → เคอร์เซอร์ช่องแรกของเอกสาร
  useEffect(() => { if (/\/new$/.test(loc.pathname)) focusStart(); }, [loc.key]);
  const ys = me?.company?.year_system ?? 'B';
  // HANDOFF 204: เจ้าหน้าที่ผู้ให้บริการไม่มีบริษัทให้เลือก (เข้าได้เฉพาะลูกค้าข้อมูลตัวอย่าง) = ศูนย์ผู้ให้บริการ
  if (!me?.company && me?.user.is_platform) return <ProviderShell />;
  if (!me?.company) {
    return (
      <div className="page narrow">
        <h1>ยังไม่มีบริษัท</h1>
        <p className="lead">เริ่มจากสร้างบริษัทใหม่ หรือนำข้อมูลจากโปรแกรมบัญชีเดิมเข้ามา</p>
        <div className="actions"><button className="primary" onClick={() => nav('/companies/new')}>กำหนดบริษัทใหม่</button>
          {me?.user.is_platform && <button onClick={() => nav('/admin/tenants')}>ลูกค้าผู้ใช้บริการ / รับลูกค้าที่ย้ายมา</button>}
          <button onClick={() => logout()}>ออกจากระบบ</button></div>
        <Routes><Route path="/companies/new" element={<NewCompanyPage />} />{me?.user.is_platform && <Route path="/admin/tenants" element={<TenantsPage />} />}<Route path="*" element={null} /></Routes>
      </div>
    );
  }
  return (
    <div className={cx('shell', mini && 'mini', mobileMenu && 'menu-open', helpOpen && 'help-open', helpWide && 'help-wide')}>
      <header className="topbar">
        <button className="burger" onClick={() => setMobileMenu((x) => !x)} aria-label="เมนู">☰</button>
        <button className="brand" onClick={() => nav('/')} title="หน้าแรก (Alt+H)" aria-label="Buddy Account — หน้าแรก"><picture><source media="(max-width: 480px)" srcSet="/brand/wts-icon-64.png" /><img src="/brand/buddy-logo-40.png" srcSet="/brand/buddy-logo-80.png 2x, /brand/buddy-logo-160.png 4x" alt="Buddy Account" /></picture></button>
        <select className="company-sel" value={me.company.id} aria-label="บริษัท" onChange={(e) => { const v = e.target.value; void confirmLeave().then((ok) => { if (ok) select({ company_id: v }).then(() => nav('/')).catch(toastError); }); }}>
          {companyOptions(me.companies)}
        </select>
        <div className="scope">
          {me.branches.length > 1 && (
            <select value={me.branch?.id ?? ''} aria-label="สาขา" onChange={(e) => { const v = e.target.value || null; void confirmLeave().then((ok) => { if (ok) select({ branch_id: v }).catch(toastError); }); }}>
              <option value="">ทุกสาขา</option>
              {me.branches.map((b) => <option key={b.id} value={b.id}>{b.code} {b.name}</option>)}
            </select>
          )}
          <SyncBadge />
          <button className="hub-btn" onClick={() => nav('/hub')} title="กลับหน้าเลือกโปรแกรม (WTS Solutions) — เปิดโปรแกรมอื่นด้วยล็อกอินเดียว">▦<span className="lbl"> WTS</span></button>
          <WorkYearChip ys={ys} workDate={me.work_date} onOpen={() => setWorkDateOpen(true)} />
          <button className="user link" title={`${me.user.username} — รหัสผ่านและยืนยันตัวตนสองขั้น`} onClick={() => nav('/account/password')}>{me.user.display_name}</button>
          <HelpButton />
          <StyleButton />
          <LangSwitch />
          <button onClick={() => void confirmLeave().then((ok) => { if (ok) void logout(); })} title="ออกจากระบบ">ออก</button>
        </div>
      </header>
      <nav className="sidebar" aria-label="เมนูหลัก">
        <button className="mini-btn" onClick={() => { if (mini) { userWide.current = true; autoMini.current = false; } setMini((x) => !x); }} title={mini ? 'ขยายเมนู' : 'ย่อเมนู'}>{mini ? '»' : '«'}</button>
        <button className="menu-search-btn" onClick={() => setSearch(true)} title="ค้นหาเมนู (Ctrl+K)" aria-label="ค้นหาเมนู (Ctrl+K)"><MenuIcon name="search" /><span className="lbl">ค้นหาเมนู</span><kbd className="lbl">Ctrl+K</kbd></button>
        <NavLink to="/" end className={({ isActive }) => cx('menu-home', isActive && 'on')} data-tone="home" title="หน้าแรก (Alt+H)" aria-label="หน้าแรก"><MenuIcon name="home" /><span className="lbl">หน้าแรก</span></NavLink>
        {MENU.filter((g) => canSee(g, me)).map((g) => (
          <div key={g.code} id={`menu-${g.code}`} className={cx('menu', open === g.code && 'open')} data-tone={TONE[g.code]}>
            <button className="menu-head" onClick={() => { setOpen(open === g.code ? null : g.code); if (mini) { userWide.current = true; autoMini.current = false; } setMini(false); }} aria-expanded={open === g.code} title={g.label} aria-label={g.label}>
              <MenuIcon name={ICON[g.code]} fallback={ICON_FALLBACK[g.code]} /><span className="lbl">{g.label}</span>
            </button>
            {open === g.code && !mini && <div className="sub">{g.children!.filter((it) => canSee(it, me)).map((it) => <MenuEntry key={it.code} it={it} me={me} />)}</div>}
          </div>
        ))}
        <div className="app-version side-version lbl" title="รุ่นของโปรแกรม — ใช้เทียบว่าเป็นรุ่นล่าสุด">รุ่น <span data-no-i18n>{APP_VERSION}</span></div>
      </nav>
      {search && <MenuSearch me={me} onClose={() => setSearch(false)} />}
      <HelpPanel />
      <main className="main" id="main">
        <ReadOnlyGuard />
        {/* HANDOFF 204 N1: บริษัทของลูกค้าข้อมูลตัวอย่าง — เห็นชัดทุกหน้า ห้ามใส่ข้อมูลจริง */}
        {me.companies.find((c) => c.id === me.company?.id)?.tenant_demo && <div className="demo-banner" role="alert">ข้อมูลตัวอย่าง — เจ้าหน้าที่ผู้ให้บริการเปิดดูและแก้ไขได้ ห้ามใส่ข้อมูลจริง</div>}
        <UsageAlert />
        {gate ? <ProviderOnlyPage kind={gate} /> : <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/gl/accounts" element={<AccountsPage />} />
          <Route path="/gl/journals" element={<JournalsPage />} />
          <Route path="/gl/journals/new" element={<JournalFormRoute />} />
          <Route path="/gl/journals/import" element={<JournalImportPage />} />
          <Route path="/gl/journals/ai-read" element={<JournalAiReadPage />} />
          <Route path="/ai/desk" element={<AiDeskPage />} />
          <Route path="/ai/connector" element={<McpConnectorPage />} />
          <Route path="/gl/journals/bills" element={<BillInboxPage />} />
          <Route path="/gl/journals/:id" element={<JournalFormRoute />} />
          <Route path="/gl/books" element={<BooksPage />} />
          <Route path="/gl/templates" element={<TemplatesPage />} />
          <Route path="/gl/prior-year" element={<PriorYearPage />} />
          <Route path="/gl/budget" element={<BudgetPage />} />
          <Route path="/gl/jobs" element={<JobsPage />} />
          <Route path="/gl/opening" element={<OpeningPage />} />
          <Route path="/settings/company" element={<CompanyPage />} />
          <Route path="/settings/periods" element={<PeriodsPage />} />
          <Route path="/settings/departments" element={<DepartmentsPage />} />
          <Route path="/settings/branches" element={<BranchesPage />} />
          <Route path="/settings/users" element={<UsersPage />} />
          <Route path="/settings/permissions" element={<PermissionsPage />} />
          <Route path="/settings/defaults" element={<DefaultsPage />} />
          <Route path="/ar/customers" element={<CustomersPage />} />
          <Route path="/ap/suppliers" element={<SuppliersPage />} />
          <Route path="/ar/salespersons" element={<SalespersonsPage />} />
          <Route path="/sa/commission-schemes" element={<CommissionSchemesPage />} />
          <Route path="/sa/commissions" element={<CommissionsPage />} />
          <Route path="/sa/commissions/new" element={<CommissionNewPage />} />
          <Route path="/sa/commissions/:id" element={<CommissionRunPage />} />
          <Route path="/tax/wht50" element={<Wht50Page />} />
          <Route path="/tax/wht" element={<WhtRegisterPage />} />
          <Route path="/ic/stock" element={<StockPage />} />
          <Route path="/ic/counts" element={<CountsPage />} />
          <Route path="/ic/opening" element={<StockOpeningListPage />} />
          <Route path="/ic/opening/:id" element={<StockOpeningFormPage />} />
          <Route path="/ic/serials" element={<SerialsPage />} />
          {BANK_KINDS.flatMap((k) => [<Route key={k.cls} path={k.route} element={<BankDocListPage key={k.cls} cls={k.cls} />} />, <Route key={k.cls + '-f'} path={`${k.route}/:id`} element={<BankDocFormPage key={k.cls + '-f'} cls={k.cls} />} />])}
          <Route path="/fi/bank/book" element={<BankBookPage />} />
          <Route path="/fi/bank/reconcile" element={<BankReconPage />} />
          <Route path="/gl/inventory" element={<InventoryAccountPage />} />
          <Route path="/fi/cheques/received" element={<ChequeRegisterPage key="R" direction="R" />} />
          <Route path="/fi/cheques/paid" element={<ChequeRegisterPage key="P" direction="P" />} />
          <Route path="/fi/cheques/deposit" element={<ChequeActionPage key="dep" mode="deposit" />} />
          <Route path="/fi/cheques/pass" element={<ChequeActionPage key="pass" mode="pass" />} />
          <Route path="/fi/cheques/pass-paid" element={<ChequeActionPage key="passp" mode="pass-paid" />} />
          <Route path="/fi/cheques/slips" element={<ChequeSlipListPage />} />
          <Route path="/fi/cheques/slips/:id" element={<ChequeSlipFormPage />} />
          {STOCK_KINDS.flatMap((k) => [<Route key={k.cls} path={k.route} element={<StockDocListPage key={k.cls} cls={k.cls} />} />, <Route key={k.cls + '-f'} path={`${k.route}/:id`} element={<StockDocFormPage key={k.cls + '-f'} cls={k.cls} />} />])}
          <Route path="/tax/vat/P" element={<VatRegisterPage key="P" kind="P" />} />
          <Route path="/tax/vat/S" element={<VatRegisterPage key="S" kind="S" />} />
          <Route path="/tax/filings" element={<TaxFilingsPage />} />
          <Route path="/tax/reconcile" element={<TaxReconcilePage />} />
          <Route path="/tax/etax" element={<EtaxPage />} />
          <Route path="/ic/items" element={<StockItemsPage />} />
          <Route path="/ic/kits" element={<KitsPage />} />
          <Route path="/ic/services" element={<ServicesPage />} />
          <Route path="/ar/other-incomes" element={<OtherIncomesPage />} />
          <Route path="/ap/other-expenses" element={<OtherExpensesPage />} />
          <Route path="/ic/prices" element={<PricesPage />} />
          <Route path="/ic/reorder" element={<ReorderPage />} />
          <Route path="/settings/item-account-groups" element={<ItemAccountGroupsPage />} />
          <Route path="/fi/bank-accounts" element={<BankAccountsPage />} />
          <Route path="/settings/payment-methods" element={<PaymentMethodsPage />} />
          <Route path="/settings/doc-types" element={<DocTypesPage />} />
          <Route path="/settings/print-forms" element={<PrintFormsPage />} />
          <Route path="/settings/asset-account-groups" element={<AssetAccountGroupsPage />} />
          <Route path="/pay/employees" element={<EmployeesPage />} />
          <Route path="/pay/employees/:id" element={<EmployeeFormPage />} />
          <Route path="/pay/runs" element={<RunsPage />} />
          <Route path="/pay/runs/:id" element={<RunPage />} />
          <Route path="/pay/items" element={<PayItemsPage />} />
          <Route path="/pay/tax" element={<PayTaxPage />} />
          <Route path="/pay/reports" element={<PayReportsPage />} />
          <Route path="/pay/law" element={<PayLawPage />} />
          <Route path="/pay/tax-calculator" element={<TaxCalculatorPage />} />
          <Route path="/fa/assets" element={<AssetsPage />} />
          <Route path="/fa/assets/:id" element={<AssetFormPage />} />
          <Route path="/fa/depreciation" element={<DepreciationPage />} />
          <Route path="/gl/year-end" element={<YearEndPage />} />
          <Route path="/tools/backup" element={<BackupPage />} />
          <Route path="/settings/api-keys" element={<ApiKeysPage />} />
          <Route path="/settings/pdpa" element={<PdpaPage />} />
          <Route path="/settings/devices" element={<DevicesPage />} />
          <Route path="/sync" element={<SyncPage />} />
          <Route path="/settings/ai" element={<AiSettingsPage />} />
          <Route path="/tools/activity-log" element={<ActivityLogPage />} />
          <Route path="/tools/trade-import" element={<TradeImportPage />} />
          <Route path="/settings/gl-link" element={<GlLinkPage />} />
          <Route path="/settings/data-tables" element={<DataTablesPage />} />
          <Route path="/settings/year-fix" element={<YearFixPage />} />
          <Route path="/settings/companies" element={<CompaniesPage />} />
          <Route path="/settings/provider-actions" element={<MyProviderActionsPage />} />
          {TRADE_KINDS.map((k) => [<Route key={k.path} path={k.route} element={<TradeListPage key={k.path} path={k.path} />} />, <Route key={k.path + '-f'} path={`${k.route}/:id`} element={<TradeFormPage key={k.path} path={k.path} />} />])}
          {SETTLE_KINDS.map((k) => [<Route key={k.path} path={k.route} element={<SettleListPage key={k.path} path={k.path} />} />, <Route key={k.path + '-f'} path={`${k.route}/:id`} element={<SettleFormPage key={k.path} path={k.path} />} />])}
          {CASH_KINDS.map((k) => [<Route key={k.path} path={k.route} element={<CashListPage key={k.path} path={k.path} />} />, <Route key={k.path + '-f'} path={`${k.route}/:id`} element={<CashFormPage key={k.path} path={k.path} />} />])}
          <Route path={DEPOSIT_REFUND.route} element={<DepositRefundListPage />} /><Route path={`${DEPOSIT_REFUND.route}/:id`} element={<DepositRefundFormPage />} />
          {BILL_KINDS.map((k) => [<Route key={k.path} path={k.route} element={<BillListPage key={k.path} path={k.path} />} />, <Route key={k.path + '-f'} path={`${k.route}/:id`} element={<BillFormPage key={k.path} path={k.path} />} />])}
          <Route path="/fi/ar/opening" element={<OpeningListPage key="ar" kind="ar" />} />
          <Route path="/fi/ar/opening/:id" element={<OpeningFormPage key="ar-f" kind="ar" />} />
          <Route path="/fi/ar/deposit-opening" element={<DepositOpeningListPage />} />
          <Route path="/fi/ar/deposit-opening/:id" element={<DepositOpeningFormPage />} />
          <Route path="/fi/ap/opening" element={<OpeningListPage key="ap" kind="ap" />} />
          <Route path="/fi/ap/opening/:id" element={<OpeningFormPage key="ap-f" kind="ap" />} />
          <Route path="/fi/petty-cash" element={<PettyListPage key="dp" kind="dp" />} />
          <Route path="/fi/petty-cash/vr" element={<PettyListPage key="vr" kind="vr" />} />
          <Route path="/fi/petty-cash/dp/:id" element={<PettyFormPage key="dp-f" kind="dp" />} />
          <Route path="/fi/petty-cash/vr/:id" element={<PettyFormPage key="vr-f" kind="vr" />} />
          {/* ที่อยู่เดิมของเงินสดย่อย (เมนูบัญชี) — ลิงก์/บุ๊กมาร์กเก่ายังเปิดได้ */}
          <Route path="/gl/petty-cash/*" element={<MovedTo from="/gl/petty-cash" to="/fi/petty-cash" />} />
          <Route path="/fi/ar/bill-appointments" element={<BillListPage key="appoint" path="ar-bills" appointments />} />
          <Route path="/fi/ap/bill-appointments" element={<BillListPage key="appoint-ap" path="ap-bills" appointments />} />
          <Route path="/companies/new" element={<NewCompanyPage />} />
          <Route path="/account/password" element={<PasswordPage />} />
          <Route path="/admin/import" element={<ImportPage />} />
          <Route path="/admin/tenants" element={<TenantsPage />} />
          <Route path="/provider" element={<ProviderCustomersPage />} />
          <Route path="/provider/customers/:id" element={<ProviderCustomerPage />} />
          <Route path="/provider/actions" element={<ProviderActionsPage />} />
          <Route path="/provider/staff" element={<ProviderStaffPage />} />
          <Route path="/provider/online" element={<ProviderOnlinePage />} />
          <Route path="/admin/packages" element={<PackagesPage />} />
          <Route path="/settings/usage" element={<UsagePage />} />
          <Route path="/reports/trial-balance" element={<WorkYearScope><TrialBalancePage /></WorkYearScope>} />
          <Route path="/reports/ledger" element={<WorkYearScope><LedgerPage /></WorkYearScope>} />
          <Route path="/reports/jobs" element={<JobCostPage />} />
          <Route path="/reports/account-detail" element={<WorkYearScope><AccountDetailPage /></WorkYearScope>} />
          <Route path="/reports/journal-book" element={<WorkYearScope><JournalBookPage /></WorkYearScope>} />
          <Route path="/reports/center" element={<WorkYearScope><ReportCenterPage /></WorkYearScope>} />
          <Route path="/reports/dashboard" element={<WorkYearScope><DashboardPage /></WorkYearScope>} />
          <Route path="/doc/:id" element={<DocLocatePage />} />
          <Route path="/fs/statements" element={<WorkYearScope><StatementsPage /></WorkYearScope>} />
          <Route path="/fs/layouts" element={<FsLayoutsPage />} />
          <Route path="/planned/:code" element={<PlannedPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>}
      </main>
      {workDateOpen && <WorkDateDialog onClose={() => setWorkDateOpen(false)} />}
    </div>
  );
}

/** เมนูที่เปิดใช้แล้วแสดงเฉพาะที่มีสิทธิ์อ่าน (คู่มือบทที่ 23) · เมนูที่อยู่ในแผนแสดงเสมอ */
/**
 * เปิดที่อยู่ของเมนูผู้ให้บริการตรง ๆ (กุญแจ API · การใช้งานและแพ็กเกจ · ลูกค้าผู้ใช้บริการ · แพ็กเกจ) โดยไม่ใช่เจ้าหน้าที่ผู้ให้บริการ (HANDOFF 199)
 * — ไม่เปิดหน้า ไม่เรียก API · บอกว่าต้องทำอย่างไร
 */
function ProviderOnlyPage({ kind }: { kind: 'provider' | 'tenant' | 'admin' }) {
  return (
    <div className="page" data-tone="setup">
      {kind === 'provider' ? <>
        <h1>เฉพาะเจ้าหน้าที่ผู้ให้บริการ</h1>
        <div className="notebox">หน้านี้เปิดได้เฉพาะเจ้าหน้าที่ผู้ให้บริการโปรแกรม — ต้องการเชื่อมต่อระบบอื่น (กุญแจ API) หรือสอบถามแพ็กเกจและการใช้งาน ติดต่อผู้ให้บริการ</div>
      </> : kind === 'admin' ? <>
        <h1>เฉพาะผู้ดูแลระบบ</h1>
        <div className="notebox">หน้านี้เปิดได้เฉพาะผู้ดูแลระบบของกิจการ (กลุ่ม ADMIN) — ให้สิทธิ์ผู้อื่นไม่ได้ · ติดต่อผู้ดูแลระบบของกิจการ</div>
      </> : <>
        <h1>ยังไม่เปิดให้กิจการของคุณ</h1>
        <div className="notebox">เมนูนี้เปิดให้เฉพาะรายเมื่อต้องการใช้ (นำเข้าจากระบบบัญชีอื่น · เครื่องสาขาออฟไลน์ · กุญแจ API) — ติดต่อผู้ให้บริการเพื่อขอเปิดใช้ หรือให้ผู้ให้บริการทำให้</div>
      </>}
      <p><NavLink to="/">กลับหน้าแรก</NavLink></p>
    </div>
  );
}

/** ย้ายที่อยู่หน้าจอ: ส่งต่อไปที่อยู่ใหม่ (คงส่วนท้ายและ query) */
function MovedTo({ from, to }: { from: string; to: string }) {
  const loc = useLocation();
  return <Navigate to={loc.pathname.replace(from, to) + loc.search} replace />;
}

/** เมนูที่แสดง: เปิดได้ หรือแสดงจาง (ไม่มีสิทธิ์ — ผู้ใช้ที่ไม่ได้ตั้ง "ซ่อนเมนูที่ไม่มีสิทธิ์" · HANDOFF 197) */
function canSee(it: MenuItem, me: Me | null | undefined): boolean {
  if (it.nav === false) return false;
  if (it.children) return it.children.some((c) => canSee(c, me));
  return !it.route || menuState(it.code, me).state !== 'hide';
}

function MenuEntry({ it, me }: { it: MenuItem; me: Me | null | undefined }) {
  if (it.children) return <div className="sub-group"><div className="sub-title">{it.label}</div>{it.children.filter((c) => canSee(c, me)).map((c) => <MenuEntry key={c.code} it={c} me={me} />)}</div>;
  const st = it.route ? menuState(it.code, me) : null;
  // ไม่มีสิทธิ์: แสดงจาง ชี้/กดแล้วบอกเหตุผล (ไม่เปิดหน้า)
  if (st?.state === 'off') {
    const tell = (el: HTMLElement) => toast(`${it.label}: ${st.why} — ขอสิทธิ์จากผู้ดูแลระบบ (แผงควบคุม › ผู้ใช้งานและสิทธิ์)`, 'warn', el);
    return <span className="sub-item no-right" role="link" aria-disabled="true" tabIndex={0} title={st.why} onClick={(e) => tell(e.currentTarget)}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tell(e.currentTarget); } }}>{it.label}<span className="lock" aria-hidden="true">🔒</span></span>;
  }
  // HANDOFF 207/208: /provider ครอบ /provider/customers/… แต่ไม่ครอบ /provider/actions /provider/staff (เมนูของตัวเอง)
  if (it.route) return <NavLink to={it.route} className={({ isActive }) => cx('sub-item', isActive && !(it.route === '/provider' && ownProviderPage(window.location.pathname)) && 'on')}>{it.label}</NavLink>;
  return <NavLink to={`/planned/${it.code}`} className={({ isActive }) => cx('sub-item', 'planned', isActive && 'on')} title={`อยู่ในแผน เฟส ${it.phase}`}>{it.label}<span className="phase">{it.phase}</span></NavLink>;
}

function PlannedPage() {
  const { code } = useParams();
  const it = flattenMenu().find((x) => x.code === code);
  if (!it) return <Navigate to="/" />;
  const group = MENU.find((g) => flattenMenu(g.children).some((x) => x.code === code));
  return (
    <div className="page" data-tone={TONE[group?.code ?? 'OT']}>
      <p className="eyebrow">{group?.label}</p>
      <h1>{it.label}</h1>
      <div className="notebox">เมนูนี้อยู่ในแผนพัฒนา <b>เฟส {it.phase} — {PHASE_TH[it.phase]}</b> ยังไม่เปิดใช้งานในรุ่นนี้</div>
      {it.screens?.length ? <p className="muted">หน้าจอที่เมนูนี้ต้องทำให้ครบ: {it.screens.join(', ')} (ดูรายละเอียดใน docs/04_ความครอบคลุมหน้าจอ.md)</p> : null}
    </div>
  );
}

/** ปุ่มวันทำการบนแถบบน: แสดงปีบัญชีที่ทำงาน (HANDOFF 174 — เจ้าของ 23/11/2569 "คลิกว่าเราทำงานอยุ่กับงวดปีไหน") */
function WorkYearChip({ ys, workDate, onOpen }: { ys: 'B' | 'C'; workDate: string | null; onOpen: () => void }) {
  const w = useWorkYear();
  return (
    <button className="period" onClick={onOpen} title="เปลี่ยนปีบัญชีที่ทำงาน / วันทำการ — หน้ารายการและรายงานเริ่มที่ปีบัญชีนี้">
      {w.label && <b>ทำงานปี {w.label}</b>}{w.label && ' · '}<span className="hide-sm">วันทำการ </span><span className="nw">{formatDate(workDate ?? todayIso(), ys)}</span>
    </button>
  );
}

/**
 * เปลี่ยนปีที่ทำงาน/วันทำการ: เลือกปีบัญชีของบริษัท = วันทำการเป็นวันนี้ (ปีปัจจุบัน) หรือสิ้นปี (ปีที่ผ่านมา/ปิดแล้ว) · หรือป้อนวันที่เอง
 * วันทำการเก็บต่อผู้ใช้/บริษัทเหมือนเดิม · หน้ารายการและรายงานที่มีช่วงวันที่เริ่มที่ต้น–สิ้นปีบัญชีนี้ (docs/18)
 */
function WorkDateDialog({ onClose }: { onClose: () => void }) {
  const { me, select } = useSession();
  const ys = me?.company?.year_system ?? 'B';
  const [v, setV] = useState(me?.work_date ?? todayIso());
  const years = [...(me?.fiscal_years ?? [])].reverse();
  const cur = years.find((y) => y.start_date <= v && y.end_date >= v);
  const stale = staleOpenYears(me?.fiscal_years);
  const save = (d: string) => select({ work_date: d }).then(onClose).catch(toastError);
  return (
    <Modal title="ปีบัญชีที่ทำงาน / วันทำการ" size="confirm" onClose={onClose} footer={<><button onClick={onClose}>ยกเลิก</button><button className="primary" onClick={() => void save(v)}>ตกลง</button></>}>
      {stale.length > 0 && <OpenYearsWarning codes={stale.map((y) => fiscalYearLabel(y, ys))} onGo={onClose} />}
      {years.length > 0 && <>
        <p className="muted">เลือกปีบัญชีที่ทำงาน — หน้ารายการและรายงานจะแสดงช่วงต้นปี–สิ้นปีบัญชีนี้ (แก้ช่วงในแต่ละหน้าได้)</p>
        <div className="seg" role="group" aria-label="ปีบัญชี" style={{ flexWrap: 'wrap', marginBottom: 10 }}>
          {years.map((y) => <button key={y.id} type="button" className={cx(cur?.id === y.id && 'on')} aria-pressed={cur?.id === y.id}
            title={`${formatDate(y.start_date, ys)} – ${formatDate(y.end_date, ys)}${y.status === 'C' ? ' (ปิดปีแล้ว)' : ''}`}
            onClick={() => setV(workDateForYear(y, todayIso()))}>ปีบัญชี {fiscalYearLabel(y, ys)}{y.status === 'C' ? ' 🔒' : ''}</button>)}
        </div>
      </>}
      <p className="muted">วันทำการ (วันที่เริ่มต้นของเอกสารใหม่ — ป้อนตอนเข้าโปรแกรม)</p>
      <DateInput value={v} onChange={setV} autoFocus />
      {cur && <p className="small">ทำงานปี <b>{fiscalYearLabel(cur, ys)}</b> ({formatDate(cur.start_date, ys)} – {formatDate(cur.end_date, ys)})</p>}
    </Modal>
  );
}

/** ตัวเลือกบริษัท: หลายลูกค้า = จัดกลุ่มตามลูกค้า (HANDOFF 204 — เจ้าของ "ควรจัดเป็นหมวดหมู่ตามลูกค้าแต่ละราย") */
function companyOptions(companies: Me['companies']) {
  const tenants = [...new Set(companies.map((c) => c.tenant_code ?? ''))];
  const opt = (c: Me['companies'][number]) => <option key={c.id} value={c.id}>{c.code} · {c.name_th}</option>;
  if (tenants.length <= 1) return companies.map(opt);
  return tenants.map((t) => {
    const cs = companies.filter((c) => (c.tenant_code ?? '') === t);
    return <optgroup key={t || '-'} label={`ลูกค้า ${t || '-'}${cs[0]?.tenant_name ? ` · ${cs[0].tenant_name}` : ''}`}>{cs.map(opt)}</optgroup>;
  });
}

/**
 * ศูนย์ผู้ให้บริการแบบไม่มีบริษัท (HANDOFF 204): เจ้าหน้าที่ผู้ให้บริการเข้าบริษัทของลูกค้าจริงไม่ได้ — ใช้หน้านี้ดูแลลูกค้า
 * บริษัทข้อมูลตัวอย่าง (ถ้ามี) เลือกจากแถบบนได้
 */
function ProviderShell() {
  const { me, logout } = useSession();
  const nav = useNavigate();
  const loc = useLocation();
  const items: Array<[string, string]> = [['/provider', 'ลูกค้าทั้งหมด (ภาพรวม)'], ['/admin/tenants', 'ใบสมัคร / เพิ่ม-แก้ไขลูกค้า'], ['/admin/packages', 'แพ็กเกจและการใช้งานลูกค้า'], ['/provider/actions', 'สิ่งที่เจ้าหน้าที่ทำกับบัญชีลูกค้า'], ['/provider/staff', 'เจ้าหน้าที่ผู้ให้บริการ'], ['/provider/online', 'ผู้ใช้ที่ออนไลน์อยู่']];
  return (
    <div className="provider-shell">
      <header className="topbar provider-top">
        <button className="brand" onClick={() => nav('/provider')} aria-label="ศูนย์ผู้ให้บริการ"><img src="/brand/buddy-logo-40.png" alt="Buddy Account" height={32} /></button>
        <b className="provider-title">ศูนย์ผู้ให้บริการ</b>
        <span className="provider-user small">{me?.user.display_name}</span>
        <LangSwitch />
        <button onClick={() => void logout()}>ออก</button>
      </header>
      <nav className="provider-nav" aria-label="เมนูศูนย์ผู้ให้บริการ">
        {items.map(([to, label]) => <NavLink key={to} to={to} className={({ isActive }) => cx(isActive && !(to === '/provider' && ownProviderPage(loc.pathname)) && 'active')} end={to === '/provider' ? false : undefined}>{label}</NavLink>)}
        <NavLink to="/account/password">รหัสผ่านและยืนยันตัวตน</NavLink>
      </nav>
      <main className="provider-main">
        <Routes>
          <Route path="/provider" element={<ProviderCustomersPage />} />
          <Route path="/provider/customers/:id" element={<ProviderCustomerPage />} />
          <Route path="/provider/actions" element={<ProviderActionsPage />} />
          <Route path="/provider/staff" element={<ProviderStaffPage />} />
          <Route path="/provider/online" element={<ProviderOnlinePage />} />
          <Route path="/admin/tenants" element={<TenantsPage />} />
          <Route path="/admin/packages" element={<PackagesPage />} />
          <Route path="/settings/usage" element={<UsagePage />} />
          <Route path="/account/password" element={<PasswordPage />} />
          <Route path="/companies/new" element={<NewCompanyPage />} />
          <Route path="*" element={<Navigate to="/provider" replace />} />
        </Routes>
      </main>
      <Toasts />
      {loc.pathname === '/' && <Navigate to="/provider" replace />}
    </div>
  );
}

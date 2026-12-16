import { useState } from 'react';
import { useTurnstile } from '../components/Turnstile';
import { api, ApiError } from '../api';
import { useSession } from '../session';
import { PASSWORD_RULE } from '@buddy/core';
import { ErrorBox, Field, navKey, PasswordInput } from '../ui';
import { useNavigate } from 'react-router-dom';
import { useSignupMode } from './Signup';
import { LangSwitch } from '../components/LangSwitch';
import { APP_VERSION } from '../version';
import { markLanding } from './Hub';
import { LOGIN_USER_KEY } from './Invite';
import { idleLength } from '../idle';
import { loginWithPasskey, passkeyOnDevice, passkeySupported } from '../components/Passkey';
import { EmailCodeStep, ForgotPassword } from './LoginEmail';

/** หน้าเข้าระบบบอกเหตุที่ออกจากระบบเอง: จำนวนนาที (หน้าจอออกเอง) หรือ "1" (เซิร์ฟเวอร์ปิด session) */
function idleNote(idle: string) {
  const m = Number(idle);
  if (m > 1) return `ออกจากระบบอัตโนมัติแล้ว เพราะไม่ได้ใช้งานครบ ${idleLength(m)} — เข้าระบบใหม่ได้เลย`;
  return 'ออกจากระบบอัตโนมัติแล้ว เพราะไม่ได้ใช้งานนานเกินเวลาที่ผู้ดูแลระบบของกิจการตั้งไว้ — เข้าระบบใหม่ได้เลย';
}

export function LoginPage() {
  const { refresh } = useSession();
  const signup = useSignupMode();
  const nav = useNavigate();
  const [f, setF] = useState(() => { const u = sessionStorage.getItem(LOGIN_USER_KEY) ?? ''; sessionStorage.removeItem(LOGIN_USER_KEY); return { username: u, password: '' }; });
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [ticket, setTicket] = useState<string | null>(null); // เปิดยืนยันตัวตนสองขั้น → ขั้นที่ 2
  const [code, setCode] = useState('');
  // รหัส 6 หลักทางอีเมล (พนักงานที่ผู้ดูแลตั้งวิธีนี้) · ลืมรหัสผ่าน (16/12/2569)
  const [mailStep, setMailStep] = useState<{ ticket: string; email: string; wait: number } | null>(null);
  const [forgot, setForgot] = useState(false);
  const [lost] = useState(() => { try { const w = sessionStorage.getItem('buddy.lostWork'); sessionStorage.removeItem('buddy.lostWork'); return w; } catch { return null; } });
  // ออกจากระบบอัตโนมัติเมื่อไม่ได้ใช้งาน (16/12/2569): ค่า = จำนวนนาที (หน้าจอออกเอง) หรือ '1' (เซิร์ฟเวอร์ปิด session)
  const [idle] = useState(() => { try { const w = sessionStorage.getItem('buddy.idle'); sessionStorage.removeItem('buddy.idle'); return w; } catch { return null; } });
  const [replaced] = useState(() => { try { const w = sessionStorage.getItem('buddy.replaced'); sessionStorage.removeItem('buddy.replaced'); return !!w; } catch { return false; } });
  const bot = useTurnstile();
  const go = async () => {
    if (bot.required && !bot.token) { setErr(new Error('รอช่องตรวจสอบว่าไม่ใช่บอท (Cloudflare) ขึ้นเครื่องหมายถูกก่อน แล้วกดเข้าสู่ระบบอีกครั้ง')); return; }
    setBusy(true); setErr(null);
    try {
      const r = await api.post<{ need_totp?: boolean; need_email_code?: boolean; ticket?: string; email?: string; resend_after?: number }>('/api/v1/auth/login', { ...f, work_date: new Date().toISOString().slice(0, 10), ...(bot.token ? { turnstile: bot.token } : {}) });
      if (r.need_totp && r.ticket) { setTicket(r.ticket); setCode(''); return; }
      if (r.need_email_code && r.ticket) { setMailStep({ ticket: r.ticket, email: r.email ?? '', wait: r.resend_after ?? 60 }); return; }
      markLanding();
      await refresh();
    }
    catch (e) { setErr(e); bot.reset(); } finally { setBusy(false); }
  };
  // เข้าด้วยสแกนนิ้ว/ใบหน้า (passkey · เจ้าของ 13/12/2569) — ขั้นเดียว ไม่ต้องพิมพ์รหัส
  const pk = passkeySupported();
  const pkFirst = pk && passkeyOnDevice();
  const goPasskey = async () => {
    setBusy(true); setErr(null);
    try { await loginWithPasskey(); markLanding(); await refresh(); }
    catch (e) { setErr(e); } finally { setBusy(false); }
  };
  const pkButton = (main: boolean) => <button type="button" className={main ? 'primary passkey-login main' : 'passkey-login'} disabled={busy} onClick={() => void goPasskey()}>👆 เข้าด้วยสแกนนิ้ว/ใบหน้า</button>;
  const go2 = async () => {
    setBusy(true); setErr(null);
    try { await api.post('/api/v1/auth/login/totp', { ticket, code }); markLanding(); await refresh(); }
    catch (e) { setErr(e); if (e instanceof ApiError && (e.code === 'MFA_EXPIRED' || e.status === 423)) setTicket(null); }
    finally { setBusy(false); }
  };
  if (forgot) return <ForgotPassword username={f.username} onBack={(u) => { setForgot(false); setErr(null); if (u) setF({ username: u, password: '' }); }} />;
  if (mailStep) return <EmailCodeStep ticket={mailStep.ticket} email={mailStep.email} username={f.username} wait={mailStep.wait} onBack={() => setMailStep(null)} onDone={async () => { markLanding(); await refresh(); }} />;
  if (ticket) return (
    <div className="login" data-tone="home">
      <form className="login-card" onSubmit={(e) => { e.preventDefault(); go2(); }}>
        <div className="login-brand"><b>ยืนยันตัวตนขั้นที่ 2</b><span>ป้อนรหัส 6 หลักจากแอปในมือถือ ({f.username})</span></div>
        <ErrorBox error={err} />
        <Field label="รหัสจากแอป หรือรหัสสำรอง" req><input autoFocus inputMode="numeric" autoComplete="one-time-code" maxLength={11} value={code} onChange={(e) => setCode(e.target.value)} /></Field>
        <button className="primary" type="submit" disabled={busy || !code.trim()}>{busy ? 'กำลังตรวจ…' : 'ยืนยัน'}</button>
        <button type="button" className="link" onClick={() => { setTicket(null); setErr(null); }}>กลับไปหน้าเข้าระบบ</button>
        <p className="hint">มือถือหาย: ใช้รหัสสำรองที่เก็บไว้ (เช่น abcde-12345) หรือให้ผู้ดูแลระบบล้างยืนยันตัวตนสองขั้นให้</p>
      </form>
    </div>
  );
  return (
    <div className="login" data-tone="home">
      <form className="login-card" onKeyDown={navKey} onSubmit={(e) => { e.preventDefault(); go(); }}>
        <div className="login-brand"><img className="login-logo" src="/brand/buddy-logo-80.png" srcSet="/brand/buddy-logo-160.png 2x" alt="Buddy Account" width={152} height={80} /><span>โปรแกรมบัญชีสำหรับกิจการไทย</span></div>
        {replaced && <p className="bad" role="alert">รหัสผู้ใช้นี้เข้าระบบจากเครื่องอื่นแล้ว (ตั้งไว้ 1 รหัสเข้าได้ทีละ 1 เครื่อง) — ถ้าเป็นคุณ เข้าระบบใหม่ที่เครื่องนี้ได้ เครื่องอื่นจะออกจากระบบแทน · ถ้าไม่ใช่คุณ เปลี่ยนรหัสผ่านทันที</p>}
        {idle && <p className="bad" role="alert" data-testid="idle-note">{idleNote(idle)}</p>}
        {lost && <p className="bad" role="alert">หมดเวลาเข้าระบบระหว่างคีย์ — {lost} ที่ยังไม่บันทึกไม่ได้เก็บไว้ เข้าระบบแล้วคีย์ใหม่</p>}
        <ErrorBox error={err} />
        {pkFirst && <>{pkButton(true)}<p className="passkey-or"><span>หรือเข้าด้วยรหัสผ่าน</span></p></>}
        <Field label="รหัสผู้ใช้" req><input autoFocus={!pkFirst} autoComplete="username" value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} /></Field>
        <Field label="รหัสผ่าน" req><PasswordInput capsHint autoComplete="current-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} data-noenter onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), go())} /></Field>
        {bot.el}
        <button className={pkFirst ? '' : 'primary'} type="submit" disabled={busy}>{busy ? 'กำลังเข้าระบบ…' : 'เข้าสู่ระบบ'}</button>
        {pk && !pkFirst && pkButton(false)}
        <button type="button" className="link" onClick={() => { setErr(null); setForgot(true); }}>ลืมรหัสผ่าน?</button>
        <p className="hint">Enter ไปช่องถัดไป · ลืมรหัสผ่าน: ตั้งใหม่เองทางอีเมล หรือให้ผู้ดูแลระบบของกิจการตั้งให้</p>
        {signup && signup !== 'off' && <button type="button" className="link" onClick={() => nav('/signup')}>ยังไม่มีบัญชี? สมัครใช้งาน</button>}
        {signup === 'off' && <p className="hint su-closed-note">ขณะนี้ปิดรับสมัครใช้งานใหม่ชั่วคราว — ติดต่อผู้ให้บริการเพื่อเปิดบัญชี</p>}
        <LangSwitch className="login-lang" />
        <p className="app-version">Buddy Account รุ่น <span data-no-i18n>{APP_VERSION}</span></p>
      </form>
    </div>
  );
}

export function SetupPage() {
  const { refresh } = useSession();
  const [f, setF] = useState({ username: 'admin', display_name: '', password: '', confirm: '' });
  const [err, setErr] = useState<unknown>(null);
  const [mode, setMode] = useState<'admin' | 'branch'>('admin');
  const [busy, setBusy] = useState(false);
  const go = async () => {
    if (busy) return;   // กดซ้ำ/Enter ซ้ำระหว่างรอ = ไม่ส่งซ้ำ (เคยสร้างสำเร็จแล้วคำขอที่สองขึ้น "ข้อมูลซ้ำ" ทำให้เข้าใจผิด)
    setErr(null);
    if (f.password !== f.confirm) { setErr(new Error('ยืนยันรหัสผ่านไม่ตรงกัน')); return; }
    setBusy(true);
    try { await api.post('/api/v1/setup', { username: f.username, display_name: f.display_name, password: f.password }); await refresh(); }
    catch (e) {
      // ตั้งค่าไปแล้ว (เช่น เปิดสองแท็บ) → ไปหน้าเข้าระบบ
      if (e instanceof ApiError && e.code === 'ALREADY_SETUP') { await refresh(); return; }
      setErr(e);
    } finally { setBusy(false); }
  };
  if (mode === 'branch') return <BranchSetup onBack={() => setMode('admin')} />;
  return (
    <div className="login" data-tone="home">
      <form className="login-card" onKeyDown={navKey} onSubmit={(e) => { e.preventDefault(); go(); }}>
        <div className="login-brand"><b>ตั้งค่าครั้งแรก</b><span>สร้างผู้ดูแลระบบของ Buddy Account</span></div>
        <ErrorBox error={err} />
        <Field label="รหัสผู้ใช้" req><input autoFocus value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} /></Field>
        <Field label="ชื่อผู้ใช้" req><input value={f.display_name} onChange={(e) => setF({ ...f, display_name: e.target.value })} /></Field>
        <Field label="รหัสผ่าน" hint={PASSWORD_RULE} req><PasswordInput value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></Field>
        <Field label="ยืนยันรหัสผ่าน" req><PasswordInput value={f.confirm} onChange={(e) => setF({ ...f, confirm: e.target.value })} /></Field>
        <button className="primary" type="submit" disabled={busy}>{busy ? 'กำลังสร้าง…' : 'สร้างผู้ดูแลระบบ'}</button>
        <button type="button" className="link" onClick={() => setMode('branch')}>เครื่องนี้เป็นเครื่องสาขา (เชื่อมกับสำนักงานใหญ่) →</button>
      </form>
    </div>
  );
}

/** T7.8 ตั้งเครื่องสาขา: ใส่ที่อยู่สำนักงานใหญ่ + รหัสตั้งเครื่องที่ผู้ดูแลสร้างที่ เริ่มระบบ › เครื่องสาขา (ออฟไลน์) */
function BranchSetup({ onBack }: { onBack: () => void }) {
  const { refresh } = useSession();
  const [f, setF] = useState({ central_url: 'https://', setup_code: '' });
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setErr(null); setBusy(true);
    try { await api.post('/api/v1/sync/setup-branch', f); await refresh(); }
    catch (e) { setErr(e); } finally { setBusy(false); }
  };
  return (
    <div className="login" data-tone="home">
      <form className="login-card" onKeyDown={navKey} onSubmit={(e) => { e.preventDefault(); go(); }}>
        <div className="login-brand"><b>ตั้งเป็นเครื่องสาขา</b><span>ทำงานต่อได้แม้อินเทอร์เน็ตดับ แล้วส่งเอกสารเข้าสำนักงานใหญ่เอง</span></div>
        <ErrorBox error={err} />
        <Field label="ที่อยู่สำนักงานใหญ่" hint="ที่อยู่เว็บที่ใช้เปิด Buddy Account ของสำนักงานใหญ่" req><input autoFocus value={f.central_url} onChange={(e) => setF({ ...f, central_url: e.target.value })} /></Field>
        <Field label="รหัสตั้งเครื่อง" hint="ผู้ดูแลสร้างที่สำนักงานใหญ่: เริ่มระบบ › เครื่องสาขา (ออฟไลน์)" req><input value={f.setup_code} onChange={(e) => setF({ ...f, setup_code: e.target.value.trim() })} /></Field>
        <button className="primary" type="submit" disabled={busy}>{busy ? 'กำลังดึงข้อมูลจากสำนักงานใหญ่…' : 'เชื่อมต่อและดึงข้อมูล'}</button>
        <p className="small muted">หลังตั้งเสร็จ เข้าระบบด้วยรหัสผู้ใช้และรหัสผ่านเดียวกับที่สำนักงานใหญ่</p>
        <button type="button" className="link" onClick={onBack}>← กลับไปตั้งเป็นเครื่องหลัก</button>
      </form>
    </div>
  );
}

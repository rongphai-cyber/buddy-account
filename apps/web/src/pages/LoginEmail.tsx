import { useEffect, useState } from 'react';
import { PASSWORD_RULE } from '@buddy/core';
import { api, ApiError } from '../api';
import { useTurnstile } from '../components/Turnstile';
import { ErrorBox, Field, navKey, PasswordInput } from '../ui';

/**
 * เข้าระบบด้วยรหัส 6 หลักทางอีเมล + ลืมรหัสผ่าน (เจ้าของ 16/12/2569 "ใช้รหัส Password and Send OTP แทน Google, MS Authen")
 * พนักงานที่ผู้ดูแลตั้งวิธี "รหัสทางอีเมล" · ลืมรหัสผ่านทำเองได้ทางอีเมลที่ยืนยันแล้ว (ผู้ดูแลระบบต้องใส่รหัสจาก Authenticator ด้วย)
 */

/** นับถอยหลังก่อนกด "ส่งรหัสใหม่" ได้ */
function useCountdown(start: number) {
  const [left, setLeft] = useState(start);
  useEffect(() => {
    if (left <= 0) return;
    const t = setTimeout(() => setLeft((x) => x - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);
  return [left, setLeft] as const;
}

function resendLabel(left: number) { return left > 0 ? `ส่งรหัสใหม่ได้ในอีก ${left} วินาที` : 'ส่งรหัสใหม่'; }
function sentNote(username: string) { return `ถ้ารหัสผู้ใช้ ${username} มีอีเมลที่ยืนยันแล้ว ระบบส่งรหัส 6 หลักไปแล้ว (ใช้ได้ 10 นาที)`; }

function ResendButton({ ticket, wait, onSent, onError }: { ticket: string; wait: number; onSent: () => void; onError: (e: unknown) => void }) {
  const [left, setLeft] = useCountdown(wait);
  const [busy, setBusy] = useState(false);
  const resend = async () => {
    setBusy(true);
    try { const r = await api.post<{ resend_after: number }>('/api/v1/auth/email-code/resend', { ticket }); setLeft(r.resend_after); onSent(); }
    catch (e) { onError(e); } finally { setBusy(false); }
  };
  return <button type="button" className="link" disabled={busy || left > 0} onClick={() => void resend()}>{resendLabel(left)}</button>;
}

/** ขั้นที่ 2 แบบอีเมล: ใส่รหัส 6 หลักที่ส่งไปอีเมล */
export function EmailCodeStep({ ticket, email, username, wait, onBack, onDone }: { ticket: string; email: string; username: string; wait: number; onBack: () => void; onDone: () => Promise<void> }) {
  const [code, setCode] = useState('');
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const go = async () => {
    setBusy(true); setErr(null);
    try { await api.post('/api/v1/auth/login/email', { ticket, code }); await onDone(); }
    catch (e) { setErr(e); if (e instanceof ApiError && (e.code === 'CODE_EXPIRED' || e.status === 423)) onBack(); }
    finally { setBusy(false); }
  };
  return (
    <div className="login" data-tone="home">
      <form className="login-card" onSubmit={(e) => { e.preventDefault(); void go(); }}>
        <div className="login-brand"><b>ยืนยันตัวตนขั้นที่ 2</b><span>ป้อนรหัส 6 หลักที่ส่งไปอีเมล <span data-no-i18n>{email}</span> ({username})</span></div>
        <ErrorBox error={err} />
        {sent && !err && <p className="good small" role="status">ส่งรหัสใหม่แล้ว — ใช้รหัสในอีเมลฉบับล่าสุด</p>}
        <Field label="รหัสจากอีเมล" req><input autoFocus inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} /></Field>
        <button className="primary" type="submit" disabled={busy || code.length !== 6}>{busy ? 'กำลังตรวจ…' : 'ยืนยัน'}</button>
        <ResendButton ticket={ticket} wait={wait} onSent={() => { setSent(true); setErr(null); setCode(''); }} onError={setErr} />
        <button type="button" className="link" onClick={onBack}>กลับไปหน้าเข้าระบบ</button>
        <p className="hint">รหัสใช้ได้ 10 นาที ครั้งเดียว · ไม่เห็นอีเมล: ดูในกล่องจดหมายขยะ (Spam/Junk) · อีเมลไม่ถูกต้อง ให้ผู้ดูแลระบบแก้ที่ ตั้งค่า › ผู้ใช้งาน</p>
      </form>
    </div>
  );
}

/** ลืมรหัสผ่าน: รหัสผู้ใช้ → รหัสทางอีเมล → ตั้งรหัสผ่านใหม่ */
export function ForgotPassword({ username: start, onBack }: { username: string; onBack: (username?: string) => void }) {
  const [username, setUsername] = useState(start);
  const [ticket, setTicket] = useState<{ id: string; wait: number } | null>(null);
  const [f, setF] = useState({ code: '', password: '', confirm: '', totp: '' });
  const [needTotp, setNeedTotp] = useState(false);
  const [done, setDone] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const bot = useTurnstile();
  const ask = async () => {
    if (bot.required && !bot.token) { setErr(new Error('รอช่องตรวจสอบว่าไม่ใช่บอท (Cloudflare) ขึ้นเครื่องหมายถูกก่อน แล้วกดอีกครั้ง')); return; }
    setBusy(true); setErr(null);
    try { const r = await api.post<{ ticket: string; resend_after: number }>('/api/v1/auth/forgot', { username, ...(bot.token ? { turnstile: bot.token } : {}) }); setTicket({ id: r.ticket, wait: r.resend_after }); }
    catch (e) { setErr(e); bot.reset(); } finally { setBusy(false); }
  };
  const reset = async () => {
    if (f.password !== f.confirm) { setErr(new Error('รหัสผ่านใหม่ทั้ง 2 ช่องไม่ตรงกัน — พิมพ์ให้เหมือนกัน')); return; }
    setBusy(true); setErr(null);
    try { await api.post('/api/v1/auth/forgot/reset', { ticket: ticket!.id, code: f.code, new_password: f.password, totp_code: f.totp || null }); setDone(true); }
    catch (e) {
      if (e instanceof ApiError && e.code === 'NEED_TOTP') { setNeedTotp(true); }
      if (e instanceof ApiError && e.code === 'CODE_EXPIRED') setTicket(null);
      setErr(e);
    } finally { setBusy(false); }
  };
  if (done) return (
    <div className="login" data-tone="home">
      <div className="login-card">
        <div className="login-brand"><b>ตั้งรหัสผ่านใหม่แล้ว</b><span>เครื่องที่เข้าระบบค้างไว้ถูกออกจากระบบทั้งหมด</span></div>
        <p>เข้าสู่ระบบด้วยรหัสผ่านใหม่ได้เลย</p>
        <button className="primary" type="button" autoFocus onClick={() => onBack(username)}>ไปหน้าเข้าระบบ</button>
      </div>
    </div>
  );
  if (!ticket) return (
    <div className="login" data-tone="home">
      <form className="login-card" onKeyDown={navKey} onSubmit={(e) => { e.preventDefault(); void ask(); }}>
        <div className="login-brand"><b>ลืมรหัสผ่าน</b><span>ระบบจะส่งรหัส 6 หลักไปที่อีเมลของคุณ แล้วตั้งรหัสผ่านใหม่ได้เอง</span></div>
        <ErrorBox error={err} />
        <Field label="รหัสผู้ใช้" req><input autoFocus autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} /></Field>
        {bot.el}
        <button className="primary" type="submit" disabled={busy || !username.trim()}>{busy ? 'กำลังส่ง…' : 'ส่งรหัสไปที่อีเมล'}</button>
        <button type="button" className="link" onClick={() => onBack(username)}>กลับไปหน้าเข้าระบบ</button>
        <p className="hint">ใช้ได้เมื่อผู้ดูแลระบบใส่อีเมลให้และคุณเคยยืนยันอีเมลแล้ว — ถ้าไม่มีอีเมล ให้ผู้ดูแลระบบของกิจการกด "ส่งลิงก์ตั้งรหัสผ่าน" ให้ (ส่งทาง LINE ได้)</p>
      </form>
    </div>
  );
  return (
    <div className="login" data-tone="home">
      <form className="login-card" onKeyDown={navKey} onSubmit={(e) => { e.preventDefault(); void reset(); }}>
        <div className="login-brand"><b>ตั้งรหัสผ่านใหม่</b><span>{sentNote(username)}</span></div>
        <ErrorBox error={err} />
        <Field label="รหัสจากอีเมล" req><input autoFocus inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.replace(/\D/g, '') })} /></Field>
        <Field label="รหัสผ่านใหม่" hint={PASSWORD_RULE} req><PasswordInput autoComplete="new-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></Field>
        <Field label="ยืนยันรหัสผ่านใหม่" req><PasswordInput autoComplete="new-password" value={f.confirm} onChange={(e) => setF({ ...f, confirm: e.target.value })} /></Field>
        {needTotp && <Field label="รหัสจากแอป Authenticator (ผู้ดูแลระบบ)" req><input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={f.totp} onChange={(e) => setF({ ...f, totp: e.target.value.replace(/\D/g, '') })} /></Field>}
        <button className="primary" type="submit" disabled={busy || f.code.length !== 6 || !f.password || (needTotp && f.totp.length !== 6)}>{busy ? 'กำลังบันทึก…' : 'ตั้งรหัสผ่านใหม่'}</button>
        <ResendButton ticket={ticket.id} wait={ticket.wait} onSent={() => { setErr(null); setF({ ...f, code: '' }); }} onError={setErr} />
        <button type="button" className="link" onClick={() => onBack(username)}>กลับไปหน้าเข้าระบบ</button>
        <p className="hint">ไม่ได้รับอีเมลภายใน 2–3 นาที: ดูในกล่องจดหมายขยะ (Spam/Junk) · ถ้ายังไม่มี ให้ผู้ดูแลระบบของกิจการกด "ส่งลิงก์ตั้งรหัสผ่าน" ให้</p>
      </form>
    </div>
  );
}

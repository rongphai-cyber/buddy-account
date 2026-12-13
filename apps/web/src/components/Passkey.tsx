import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { b64urlToBytes, bytesToB64url, formatDate } from '@buddy/core';
import { api } from '../api';
import { useSession } from '../session';
import { Confirm, ErrorBox, Field, Modal, PasswordInput, toast, useYearSystem } from '../ui';

/**
 * เข้าระบบด้วยสแกนนิ้ว/ใบหน้าบนมือถือ (passkey · เจ้าของ 13/12/2569 "ทำสแกนนิ้วเลย")
 * - ผูกมือถือ: ยืนยันรหัสผ่าน → มือถือถามนิ้ว/ใบหน้า → เก็บกุญแจ (กุญแจลับอยู่ในมือถือเท่านั้น)
 * - เข้าระบบ: แตะปุ่ม → สแกน → เข้าเลย ไม่ต้องพิมพ์รหัสผ่านหรือรหัส 6 หลัก
 */

/** เครื่องนี้เคยผูกแล้ว (จำไว้เพื่อแสดงปุ่มสแกนนิ้วเป็นปุ่มหลักที่หน้าเข้าระบบ) · ไม่ต้องการ = ไม่ชวนอีก */
const KEY_HAS = 'buddy.passkey.has';
const KEY_SKIP = 'buddy.passkey.skip';
const ls = { get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k: string, v: string | null) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* ไม่มีที่เก็บ */ } } };
export const passkeyOnDevice = () => ls.get(KEY_HAS) === '1';

export const passkeySupported = () => typeof window !== 'undefined' && !!window.PublicKeyCredential && !!navigator.credentials;
/** มีตัวสแกนในเครื่อง (ลายนิ้วมือ/ใบหน้า/PIN ของเครื่อง) */
export function usePlatformPasskey() {
  const [ok, setOk] = useState(false);
  useEffect(() => {
    if (!passkeySupported()) return;
    PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable?.().then(setOk).catch(() => setOk(false));
  }, []);
  return ok;
}

const PK: PublicKeyCredentialType = 'public-key';
const buf = (s: string) => { const b = b64urlToBytes(s); if (!b) throw new Error('ข้อมูลจากเซิร์ฟเวอร์ไม่ถูกต้อง — ลองใหม่อีกครั้ง'); return b as Uint8Array<ArrayBuffer>; };
const b64 = (b: ArrayBuffer) => bytesToB64url(new Uint8Array(b));
/** ข้อผิดพลาดจากมือถือ → ข้อความที่บอกวิธีแก้ */
function phoneError(e: unknown): Error {
  const n = (e as { name?: string })?.name;
  if (n === 'NotAllowedError' || n === 'AbortError') return new Error('ยกเลิกหรือหมดเวลาสแกน — กดใหม่อีกครั้ง');
  if (n === 'InvalidStateError') return new Error('มือถือเครื่องนี้ผูกไว้แล้ว — ใช้ปุ่ม "เข้าด้วยสแกนนิ้ว/ใบหน้า" ที่หน้าเข้าระบบได้เลย');
  if (n === 'NotSupportedError' || n === 'SecurityError') return new Error('เบราว์เซอร์/มือถือนี้ใช้สแกนนิ้วกับโปรแกรมไม่ได้ — อัปเดตเบราว์เซอร์ (Chrome/Safari) และตั้งล็อกหน้าจอด้วยลายนิ้วมือหรือใบหน้าก่อน');
  return e instanceof Error ? e : new Error(String(e));
}

/** ผูกมือถือเครื่องนี้ (ต้องเข้าระบบอยู่) */
export async function registerPasskey(password: string) {
  const o = await api.post<{ challenge: string; rp: { id: string; name: string }; user: { id: string; name: string; displayName: string }; algs: number[]; timeout: number; exclude: string[] }>('/api/v1/auth/passkeys/register/start', { password });
  let cred: PublicKeyCredential | null;
  try {
    cred = (await navigator.credentials.create({ publicKey: {
      challenge: buf(o.challenge), rp: o.rp, user: { id: buf(o.user.id), name: o.user.name, displayName: o.user.displayName },
      pubKeyCredParams: o.algs.map((alg) => ({ type: PK, alg })),
      authenticatorSelection: { residentKey: 'required', requireResidentKey: true, userVerification: 'required' },
      attestation: 'none', timeout: o.timeout, excludeCredentials: o.exclude.map((id) => ({ type: PK, id: buf(id) })),
    } })) as PublicKeyCredential | null;
  } catch (e) { throw phoneError(e); }
  if (!cred) throw new Error('ยกเลิกหรือหมดเวลาสแกน — กดใหม่อีกครั้ง');
  const r = cred.response as AuthenticatorAttestationResponse;
  const pk = r.getPublicKey?.(), ad = r.getAuthenticatorData?.();
  if (!pk || !ad) throw new Error('เบราว์เซอร์นี้เก่าเกินไปสำหรับสแกนนิ้ว — อัปเดต Chrome/Safari แล้วลองใหม่');
  const res: { id: string; name: string } = await api.post('/api/v1/auth/passkeys/register/finish', {
    challenge: o.challenge, id: cred.id, client_data: b64(r.clientDataJSON), authenticator_data: b64(ad), public_key: b64(pk), alg: r.getPublicKeyAlgorithm(),
  });
  ls.set(KEY_HAS, '1'); ls.set(KEY_SKIP, null);
  return res;
}

/** เข้าระบบด้วยสแกนนิ้ว/ใบหน้า (ไม่ต้องพิมพ์รหัสผู้ใช้ — มือถือรู้ว่าเป็นใคร) */
export async function loginWithPasskey() {
  const o = await api.post<{ challenge: string; rp_id: string; timeout: number }>('/api/v1/auth/passkey/login/start', {});
  let cred: PublicKeyCredential | null;
  try {
    cred = (await navigator.credentials.get({ publicKey: { challenge: buf(o.challenge), rpId: o.rp_id, userVerification: 'required', timeout: o.timeout } })) as PublicKeyCredential | null;
  } catch (e) { throw phoneError(e); }
  if (!cred) throw new Error('ยกเลิกหรือหมดเวลาสแกน — กดใหม่อีกครั้ง');
  const r = cred.response as AuthenticatorAssertionResponse;
  await api.post('/api/v1/auth/passkey/login/finish', {
    challenge: o.challenge, id: cred.id, client_data: b64(r.clientDataJSON), authenticator_data: b64(r.authenticatorData), signature: b64(r.signature),
    user_handle: r.userHandle ? b64(r.userHandle) : null, work_date: new Date().toISOString().slice(0, 10),
  });
  ls.set(KEY_HAS, '1');
}

/** ถามรหัสผ่าน → ผูกมือถือ */
export function PasskeyBindDialog({ onClose, onDone }: { onClose: () => void; onDone?: () => void }) {
  const { me } = useSession();
  const user = me?.user.username ?? '';
  const [pw, setPw] = useState('');
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const go = async () => {
    if (!pw) { setErr(new Error('ป้อนรหัสผ่าน Buddy ที่ใช้เข้าโปรแกรม (ไม่ใช่รหัสปลดล็อกมือถือ)')); return; }
    setBusy(true); setErr(null);
    try { const r = await registerPasskey(pw); toast(`ผูก ${r.name} แล้ว — ครั้งหน้ากด "เข้าด้วยสแกนนิ้ว/ใบหน้า" ได้เลย`); onDone?.(); onClose(); }
    catch (e) { setErr(e); } finally { setBusy(false); }
  };
  return (
    <Modal title="👆 ผูกมือถือเครื่องนี้ — เข้าด้วยสแกนนิ้ว/ใบหน้า" onClose={onClose}
      footer={<><button onClick={onClose}>ยกเลิก</button><button className="primary" disabled={busy} onClick={() => void go()}>{busy ? 'รอสแกนที่มือถือ…' : 'ผูกเครื่องนี้'}</button></>}>
      <ErrorBox error={err} />
      <ol className="passkey-howto">
        <li>ป้อน <b>รหัสผ่าน Buddy</b> ของ <b>{user}</b> — รหัสเดียวกับที่พิมพ์ตอนเข้าโปรแกรม (ไม่ใช่รหัสปลดล็อกมือถือ)</li>
        <li>กด <b>ผูกเครื่องนี้</b> แล้วมือถือจะขึ้นหน้าต่างของมือถือเอง — สแกนลายนิ้วมือหรือใบหน้าตรงนั้น</li>
        <li>ครั้งหน้าที่หน้าเข้าระบบ แตะ <b>👆 เข้าด้วยสแกนนิ้ว/ใบหน้า</b> — ไม่ต้องพิมพ์รหัสผ่านหรือรหัส 6 หลัก</li>
      </ol>
      <Field label="รหัสผ่าน Buddy (ที่ใช้เข้าโปรแกรม)" req wide><PasswordInput autoFocus autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} data-noenter onKeyDown={(e) => e.key === 'Enter' && void go()} /></Field>
      <p className="hint">ลายนิ้วมือ/ใบหน้าอยู่ในมือถือเท่านั้น โปรแกรมไม่ได้เก็บ · มือถือหาย: ลบเครื่องที่ "บัญชีของฉัน" หรือให้ผู้ดูแลระบบล้างยืนยันตัวตนสองขั้นให้</p>
    </Modal>
  );
}

/** ชวนผูกมือถือ (หน้าเปิดโปรแกรม/หน้าถ่ายบิล) — แสดงเมื่อเครื่องมีตัวสแกน ยังไม่ได้ผูก และไม่ได้กด "ไม่ต้อง" */
export function PasskeyOffer() {
  const ok = usePlatformPasskey();
  const [hide, setHide] = useState(() => passkeyOnDevice() || ls.get(KEY_SKIP) === '1');
  const [open, setOpen] = useState(false);
  if (!ok || hide) return null;
  return (
    <div className="passkey-offer">
      <span aria-hidden="true">👆</span>
      <span><b>เข้าครั้งหน้าด้วยสแกนนิ้ว/ใบหน้า</b><small>ไม่ต้องพิมพ์รหัสผ่านและรหัส 6 หลักอีก — ผูกมือถือเครื่องนี้ครั้งเดียว</small></span>
      <button className="primary" onClick={() => setOpen(true)}>ผูกเครื่องนี้</button>
      <button className="link" onClick={() => { ls.set(KEY_SKIP, '1'); setHide(true); }}>ไม่ต้อง</button>
      {open && <PasskeyBindDialog onClose={() => setOpen(false)} onDone={() => setHide(true)} />}
    </div>
  );
}

/** การ์ดในหน้า บัญชีของฉัน: มือถือที่ผูกไว้ · ผูกเครื่องนี้ · ลบ */
export function PasskeyCard() {
  const qc = useQueryClient();
  const ok = usePlatformPasskey();
  const q = useQuery({ queryKey: ['auth-passkeys'], queryFn: () => api.get<{ rows: Array<{ id: string; name: string; created_at: string; last_used_at: string | null }> }>('/api/v1/auth/passkeys') });
  const [bind, setBind] = useState(false);
  const [del, setDel] = useState<{ id: string; name: string } | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const reload = () => qc.invalidateQueries({ queryKey: ['auth-passkeys'] });
  const rows = q.data?.rows ?? [];
  const ys = useYearSystem();
  const when = (t: string) => `${formatDate(t.slice(0, 10), ys)} ${new Date(t).toTimeString().slice(0, 5)}`;
  return (
    <div className="card mfa-box passkey-card">
      <h3>👆 เข้าด้วยสแกนนิ้ว/ใบหน้า (มือถือ)</h3>
      <p className="muted">ผูกมือถือแล้ว เข้าระบบด้วยการแตะปุ่มแล้วสแกนนิ้วหรือใบหน้า แทนรหัสผ่าน + รหัส 6 หลัก (ปลอดภัยเท่ากัน: ต้องมีมือถือเครื่องนั้น + นิ้ว/ใบหน้าเจ้าของ)</p>
      <ErrorBox error={q.error ?? err} />
      {rows.length ? (
        <table className="grid passkey-list"><thead><tr><th>เครื่อง</th><th className="made">ผูกเมื่อ</th><th>ใช้ล่าสุด</th><th /></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.id}><td>{r.name}</td><td className="made">{when(r.created_at)}</td><td>{r.last_used_at ? when(r.last_used_at) : '—'}</td>
            <td><button className="danger" title={`ลบ ${r.name} — เครื่องนั้นเข้าด้วยสแกนนิ้วไม่ได้อีก`} onClick={() => setDel(r)}>ลบ</button></td></tr>)}</tbody></table>
      ) : q.data && <p>ยังไม่ได้ผูกมือถือ</p>}
      <div className="actions">
        {passkeySupported() && <button className="primary" onClick={() => setBind(true)}>👆 ผูกเครื่องนี้</button>}
        {!ok && passkeySupported() && <span className="hint">เครื่องนี้ไม่มีตัวสแกนนิ้ว/ใบหน้า — เปิดหน้านี้จากมือถือแล้วกดผูก</span>}
      </div>
      {bind && <PasskeyBindDialog onClose={() => setBind(false)} onDone={reload} />}
      {del && <Confirm title="ลบมือถือที่ผูกไว้?" danger okText="ลบ" text={<>ลบ <b>{del.name}</b> — เครื่องนั้นต้องเข้าด้วยรหัสผ่านตามเดิม (ผูกใหม่ได้ภายหลัง)</>}
        onClose={() => setDel(null)} onOk={() => { const d = del; setDel(null); api.del(`/api/v1/auth/passkeys/${d.id}`).then(() => { toast(`ลบ ${d.name} แล้ว`); reload(); }).catch(setErr); }} />}
    </div>
  );
}

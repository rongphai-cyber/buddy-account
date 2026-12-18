import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { PasskeyOffer } from '../components/Passkey';
import { useNavigate } from 'react-router-dom';
import { fmt } from '@buddy/core';
import { api } from '../api';
import { useSession } from '../session';
import { StyleButton } from '../components/StylePicker';
import { APP_VERSION } from '../version';
import { ErrorBox, toast, toastError, useHotkeys } from '../ui';

/**
 * หน้าเปิดโปรแกรม (Landing Page) ของ WTS Solutions — docs/17 B6.2 · เจ้าของ 09/11/2569 "Landing Page เหมือนโปรแกรมอื่นของเรา"
 * - หน้าตาแบบหน้ารวมระบบของสำนักงานบัญชี WTS (WTS-App): โลโก้ WTS · การ์ดขาว ขอบส้มตอนชี้ · กล่องคำอธิบาย · "เข้าระบบในนาม …"
 * - ล็อกอิน Buddy ครั้งเดียว: กดการ์ด POS/Living → ขอบัตรผ่าน (อายุ 2 นาที ใช้ครั้งเดียว) แล้วเปิดโปรแกรมในแท็บใหม่ไม่ต้องใส่รหัสซ้ำ
 * - การ์ดเฉพาะโปรแกรมที่ผู้ดูแลให้ผู้ใช้คนนี้เปิดได้ (sys_user.app_access — เซิร์ฟเวอร์กรองให้) · ที่ลูกค้ายังไม่เปิดใช้ = ผู้ดูแลเห็นเป็นการ์ดจาง · "เร็ว ๆ นี้" = บรรทัดท้าย
 * - เต็มจอเสมอ ไม่มีเมนู/แถบบนของ Buddy (เจ้าของ 10/11/2569: "ยังไม่ได้เข้าไปใน Buddy Account") — App.tsx แสดงนอก Shell
 *   มีเปลี่ยนบริษัท · รหัสผ่าน · ออกจากระบบ ในหน้านี้เอง · การ์ด Buddy Account = เข้าโปรแกรมบัญชี
 */
type Sync = { state: 'online' | 'syncing' | 'error' | 'offline'; pending: number; failed: number; text: string; reported_at?: string; message?: string | null };
type App = {
  key: string; name: string; description: string; mark: string; tone: string; launch: 'self' | 'sso' | 'link' | 'soon' | 'page';
  status: 'active' | 'locked' | 'soon'; reason: string | null; valid_to: string | null; url: string | null;
  metric: { label: string; value: string; at: string } | null; sync: Sync | null;
};
type Hub = { tenant: { code: string; name: string } | null; company: { id: string; code: string; name_th: string }; user?: { name: string; username: string; restricted: boolean }; apps: App[]; sync: (Sync & { text: string }) | null };

const SYNC_ICON: Record<Sync['state'], string> = { online: '✓', syncing: '⟳', offline: '⚠', error: '✕' };
const ICON: Record<string, string> = { buddy: '📒', pos: '🛒', living: '🏢', hr: '👥', hotel: '🏨', spa: '💆', licenses: '📚' };
// โลโก้ของแต่ละโปรแกรมจาก WTS_Logo_Pack (เจ้าของ 04/12/2569 "ปรับโลโก้แต่ละโปรแกรมตาม WTS_Logo_Pack") — ตัดขอบใส ไฟล์สูง 112px แสดง 50px (คมบนจอความละเอียดสูง) บนแผ่นขาว
// HR ไม่มีใน pack → ทำแบบเดียวกับ POS (ตรา WTS ของ pack + "HR" ส้ม/น้ำเงิน ฟอนต์ Georgia แทน Literata) · เจ้าของวงการ์ด HR 04/12/2569 · Hotel ยังใช้ไอคอนเดิม
const LOGO: Record<string, string> = { buddy: '/brand/app-buddy.png', pos: '/brand/app-pos.png', living: '/brand/app-living.png', spa: '/brand/app-spa.png', hr: '/brand/app-hr.png', licenses: '/brand/app-licenses.png' };
const timeTh = (iso?: string) => (iso ? new Date(iso).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Bangkok' }) : '');
const BAHT = '฿';
const showMetric = (v: string) => (/^-?\d+(\.\d+)?$/.test(v) ? BAHT + fmt(v) : v);

/**
 * เข้าระบบ/เปิดโปรแกรมครั้งแรกของแท็บ → หน้าเลือกโปรแกรมก่อนเสมอ (เจ้าของ 10/11/2569 แบบ wts.worktruesolution.net)
 * "เข้า Buddy แล้ว" = กดการ์ด Buddy Account หรือเปิดหน้าใดของ Buddy โดยตรง (ลิงก์เอกสาร) — จำต่อแท็บ (sessionStorage)
 * ยังไม่เข้า + ที่อยู่ "/" → App.tsx ส่งไป /hub · เข้าระบบใหม่ = ล้างค่า (markLanding)
 */
const ENTERED_KEY = 'buddy.entered';
export function enteredBuddy() { try { return sessionStorage.getItem(ENTERED_KEY) === '1'; } catch { return true; } }
export function markEntered() { try { sessionStorage.setItem(ENTERED_KEY, '1'); } catch { /* หน้าต่างส่วนตัว */ } }
export function markLanding() { try { sessionStorage.removeItem(ENTERED_KEY); } catch { /* หน้าต่างส่วนตัว */ } }

export function SyncPill({ s, title }: { s: Sync; title?: string }) {
  return <span className={`hub-sync hub-sync-${s.state}`} role="status" title={title ?? s.message ?? undefined}><b aria-hidden="true">{SYNC_ICON[s.state]}</b> {s.text}</span>;
}

export function HubPage() {
  const nav = useNavigate();
  const { me, select, logout } = useSession();
  const q = useQuery({ queryKey: ['hub', me?.company?.id], enabled: !!me?.company, queryFn: () => api.get<Hub>('/api/v1/hub'), refetchInterval: 60_000 });
  // ผู้ใช้เฉพาะ Hub ที่ยังไม่ได้เลือกบริษัท: เลือกบริษัทแรกที่เข้าได้ให้
  useEffect(() => { if (me && !me.company && me.companies[0]) void select({ company_id: me.companies[0].id }).catch(toastError); }, [me?.company?.id]);   // eslint-disable-line react-hooks/exhaustive-deps
  const open = async (x: App) => {
    if (x.status !== 'active') { toast(x.reason ?? `เปิด ${x.name} ไม่ได้`, 'warn'); return; }
    if (x.launch === 'self') { markEntered(); nav('/'); return; }
    if (x.reason) { toast(x.reason, 'warn'); return; }
    // page = หน้าสาธารณะในเว็บนี้ (คลังใบอนุญาต) ไม่ต้องเข้าระบบ · link = เว็บของโปรแกรมอื่น เข้าระบบที่นั่น
    if (x.launch === 'link' || x.launch === 'page') { if (x.url) window.open(x.url, '_blank', 'noopener'); return; }
    // เปิดแท็บก่อน (กันเบราว์เซอร์บล็อกหน้าต่างที่เปิดหลังรอคำตอบ) แล้วค่อยใส่ที่อยู่พร้อมบัตรผ่าน
    const w = window.open('', '_blank');
    try {
      const r = await api.post<{ url: string }>('/api/v1/hub/launch', { module: x.key });
      if (w) { w.opener = null; w.location.href = r.url; } else window.location.href = r.url;
    } catch (e) { w?.close(); toastError(e); }
  };
  useHotkeys({ F5: () => { void q.refetch(); } }, []);
  const d = q.data;
  const admin = !!me?.user.is_admin;
  // ที่ลูกค้ายังไม่เปิดใช้ แสดงให้ผู้ดูแลเห็น (รู้ว่ามีโปรแกรมอะไรให้ซื้อเพิ่ม) · ผู้ใช้ทั่วไปเห็นเฉพาะที่ใช้ได้
  const cards = d ? d.apps.filter((x) => x.status !== 'soon' && (x.status === 'active' || admin)) : [];
  const soon = d ? d.apps.filter((x) => x.status === 'soon') : [];
  const company = d ? `${d.company.code} ${d.company.name_th}` : me?.company ? `${me.company.code} ${me.company.name_th}` : '';
  return (
    <div className="landing landing-full">
      <div className="landing-wrap">
        <div className="landing-head">
          <img className="landing-logo" src="/brand/wts-logo-420.png" alt="WTS" width={210} height={70} />
          <h1>WTS Solutions<small>เลือกโปรแกรมที่ต้องการใช้งาน{company && <> — <span data-no-i18n>{company}</span></>}</small></h1>
          <div className="landing-tools">
            {d?.sync && <SyncPill s={d.sync} />}
            <button type="button" onClick={() => void q.refetch()} title="ดึงสถานะใหม่ (F5)">↻ <kbd>F5</kbd></button>
            <StyleButton />
          </div>
        </div>
        {me && me.companies.length > 1 && (
          <label className="landing-co">บริษัท{' '}
            <select value={me.company?.id ?? ''} onChange={(e) => select({ company_id: e.target.value }).catch(toastError)} aria-label="บริษัท">
              {me.companies.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.name_th}</option>)}
            </select>
          </label>
        )}
        <ErrorBox error={q.error} />
        <PasskeyOffer />
        {/* กล่องบิล (เจ้าของ 13/12/2569): ทุกคนที่เข้าบริษัทแล้วถ่ายบิลส่งให้ฝ่ายบัญชีได้ */}
        {me?.company && <button type="button" className="landing-bills" onClick={() => nav('/bills')}>
          <span aria-hidden="true">📷</span><span><b>ถ่ายบิลส่งเข้ากล่องบิล</b><small>ถ่ายใบเสร็จ/บิลด้วยมือถือ เก็บเข้าโฟลเดอร์ตามเดือนและหมวด ให้ฝ่ายบัญชีให้ AI ลงบัญชีต่อ</small></span></button>}
        {!me?.company && !me?.companies.length && <div className="landing-note">ยังไม่ได้รับสิทธิ์เข้าบริษัทใด — ให้ผู้ดูแลระบบกำหนด "บริษัทที่เข้าได้" ที่ แผงควบคุม › ผู้ใช้งานและสิทธิ์</div>}
        {d && <div className="landing-grid">
          {cards.map((x) => {
            const off = x.status !== 'active';
            const badge = off ? (x.reason?.includes('หมดอายุ') ? 'หมดอายุ' : 'ยังไม่เปิดใช้')
              : x.reason ? 'ยังไม่ตั้งที่อยู่' : x.launch === 'link' || x.launch === 'page' ? 'เปิดหน้าเว็บ ↗' : null;   // ใช้ได้ปกติ = ไม่มีป้าย (แบบ WTS-App)
            return (
              <button key={x.key} type="button" className={`landing-card${off ? ' off' : ''}`} aria-disabled={off || undefined}
                data-app={x.key} onClick={() => void open(x)} title={x.reason ?? `เปิด ${x.name}`}>
                <span className="landing-card-top">{LOGO[x.key]
                  ? <span className="app-logo"><img src={LOGO[x.key]} alt="" aria-hidden="true" height={50} /></span>
                  : <span className="ic" aria-hidden="true">{ICON[x.key] ?? '▦'}</span>}{badge && <span className={`pill${!off && !x.reason ? ' st-n' : x.reason && !off ? ' st-d' : ''}`}>{badge}</span>}</span>
                <span className="t">{x.name}</span>
                <span className="d">{x.description}</span>
                {x.reason && <span className="d small">{x.reason}</span>}
                {!off && x.launch === 'link' && !x.reason && <span className="d small">เข้าระบบที่ {x.name} (ยังไม่รับบัตรผ่าน)</span>}
                {!off && x.launch === 'page' && <span className="d small">เปิดได้โดยไม่ต้องเข้าระบบ — ส่งลิงก์ให้ลูกค้าได้</span>}
                {(x.sync || (x.metric && !off)) && <span className="landing-card-foot">
                  {x.sync && <SyncPill s={x.sync} title={[x.sync.message, x.sync.reported_at ? `รายงานล่าสุด ${timeTh(x.sync.reported_at)} น.` : ''].filter(Boolean).join(' · ')} />}
                  {x.metric && !off && <span className="hub-metric"><span>{x.metric.label}</span><b className="num">{showMetric(x.metric.value)}</b></span>}
                </span>}
              </button>
            );
          })}
          {!cards.length && <div className="landing-note" style={{ gridColumn: '1 / -1' }}><b>ยังไม่ได้รับสิทธิ์เปิดโปรแกรมใด</b> — ให้ผู้ดูแลระบบของบริษัทติ๊ก "โปรแกรมที่เปิดได้" ให้คุณที่ แผงควบคุม › ผู้ใช้งานและสิทธิ์</div>}
        </div>}
        <div className="landing-note">
          <b>เข้าระบบครั้งเดียวใช้ได้ทุกโปรแกรม</b> — กดการ์ดแล้วโปรแกรมเปิดในแท็บใหม่ ไม่ต้องใส่รหัสผ่านซ้ำ<br />
          {d?.user?.restricted ? <>โปรแกรมที่เห็นกำหนดโดยผู้ดูแลระบบของบริษัท — ต้องการเพิ่ม ติดต่อผู้ดูแลระบบ</>
            : <>ผู้ดูแลระบบกำหนดว่าแต่ละคนเปิดโปรแกรมไหนได้ที่ <b>แผงควบคุม › ผู้ใช้งานและสิทธิ์ › โปรแกรมที่เปิดได้</b></>}
          {soon.length > 0 && <><br />เร็ว ๆ นี้: {soon.map((x) => x.name).join(' · ')}</>}
        </div>
        <div className="landing-foot">
          {me && <>เข้าระบบในนาม <b data-no-i18n>{me.user.display_name}</b> ({me.user.username})</>}
          {me && <> · <button type="button" className="linklike" onClick={() => nav('/account/password')}>รหัสผ่านและยืนยันตัวตน</button> · <button type="button" className="linklike" onClick={() => void logout()}>ออกจากระบบ</button></>}
          <div className="app-version">Buddy Account รุ่น <span data-no-i18n>{APP_VERSION}</span></div>
        </div>
      </div>
    </div>
  );
}

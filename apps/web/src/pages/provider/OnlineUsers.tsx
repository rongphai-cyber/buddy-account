import { useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { agoText, formatDate, IDLE_MINUTES, ONLINE_MINUTES, presenceMenuInfo } from '@buddy/core';
import { api } from '../../api';
import { useSession } from '../../session';
import { cx, ErrorBox, KeyHints, Modal, PageHead, Pill, useHotkeys, useYearSystem } from '../../ui';

/**
 * ศูนย์ผู้ให้บริการ › ผู้ใช้ที่ออนไลน์อยู่ (HANDOFF 214 · เจ้าของ 30/11/2569
 * "Admin ระบบสามารถเช็คได้หรือไม่ว่าใครออนไลน์อยู่ (ใช้งานอยู่เมนูไหน) ขอทำให้ดูได้ด้วยเพื่อจะได้ช่วยแก้ไขปัญหาหรือเช็คได้")
 * จัดกลุ่มตามลูกค้า (docs/18 ข้อ 7) · เห็นเฉพาะการใช้งาน: ผู้ใช้ บริษัทที่เลือก ชื่อเมนู เวลาเข้าระบบ/ใช้งานล่าสุด อุปกรณ์ — ไม่เห็นข้อมูลบัญชี เลขที่เอกสาร IP
 * รีเฟรชเองทุก 30 วินาที + ปุ่มรีเฟรช (F5) · คลิกแถว = รายละเอียด (อ่านอย่างเดียว) · ไม่มีปุ่มบังคับออกจากระบบ
 */
type Row = { tenant_code: string | null; tenant_name: string | null; tenant_demo: boolean | null; username: string; display_name: string; company_code: string | null; menu_code: string | null;
  login_at: string; last_seen_at: string; device: 'mobile' | 'desktop'; state: 'online' | 'idle' };
type Resp = { rows: Row[]; tenants: Array<{ id: string; code: string; name: string; is_demo: boolean }>; server_now: string; online: number; idle: number };
const REFRESH_MS = 30_000;
const DEVICE: Record<Row['device'], string> = { mobile: '📱 มือถือ', desktop: '💻 คอมพิวเตอร์' };
const STATE: Record<Row['state'], [string, 'm' | 'x']> = { online: ['ออนไลน์', 'm'], idle: ['ไม่ได้ใช้งานสักพัก', 'x'] };
const STAFF = 'เจ้าหน้าที่ผู้ให้บริการ';

function useWhen() {
  const ys = useYearSystem();
  return (iso: string) => { const t = new Date(iso); return `${formatDate(t.toLocaleDateString('sv-SE', { timeZone: 'Asia/Bangkok' }), ys)} ${t.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Bangkok' })}`; };
}
function MenuName({ code }: { code: string | null }) {
  const m = presenceMenuInfo(code);
  if (!m) return <span className="muted">—</span>;
  return <span><span>{m.label}</span>{m.groups.length > 0 && <span className="small muted online-menu-group">{m.groups.map((g, i) => <span key={i}>{i > 0 && ' › '}<span>{g}</span></span>)}</span>}</span>;
}
const keyOf = (r: Row) => `${r.tenant_code ?? ''}|${r.username}|${r.login_at}`;
const searchText = (r: Row) => { const m = presenceMenuInfo(r.menu_code); return `${r.tenant_code ?? STAFF} ${r.tenant_name ?? ''} ${r.username} ${r.display_name} ${r.company_code ?? ''} ${m?.label ?? ''} ${m?.groups.join(' ') ?? ''}`.toLowerCase(); };

export function ProviderOnlinePage() {
  const { me } = useSession();
  const when = useWhen();
  const [tenant, setTenant] = useState('');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const list = useQuery({ enabled: !!me?.user.is_platform, queryKey: ['provider-online', tenant], refetchInterval: REFRESH_MS, refetchIntervalInBackground: false,
    queryFn: () => api.get<Resp>('/api/v1/provider/online', { tenant }) });
  useHotkeys({ F5: () => void list.refetch() });
  // "x นาทีที่แล้ว" นับจากเวลาของเซิร์ฟเวอร์ (เครื่องผู้ดูนาฬิกาคลาดได้) + เวลาที่ผ่านไปตั้งแต่โหลด
  const nowAt = list.data ? Date.parse(list.data.server_now) + (Date.now() - list.dataUpdatedAt) : Date.now();
  const k = q.trim().toLowerCase();
  const rows = useMemo(() => (list.data?.rows ?? []).filter((r) => !k || k.split(/\s+/).every((w) => searchText(r).includes(w))), [list.data, k]);
  const groups = useMemo(() => {
    const m = new Map<string, { code: string | null; name: string | null; demo: boolean; rows: Row[] }>();
    for (const r of rows) {
      const g = m.get(r.tenant_code ?? '') ?? { code: r.tenant_code, name: r.tenant_name, demo: !!r.tenant_demo, rows: [] };
      g.rows.push(r); m.set(r.tenant_code ?? '', g);
    }
    return [...m.values()];
  }, [rows]);
  if (!me?.user.is_platform) return <div className="page"><div className="notebox">เฉพาะเจ้าหน้าที่ผู้ให้บริการโปรแกรม</div></div>;
  const tenants = list.data?.tenants ?? [];
  const sel = open ? (list.data?.rows ?? []).find((r) => keyOf(r) === open) ?? null : null;
  const updated = list.dataUpdatedAt ? new Date(list.dataUpdatedAt).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'Asia/Bangkok' }) : null;
  return (
    <div className="page" data-tone="setup">
      <PageHead eyebrow="ศูนย์ผู้ให้บริการ" title="ผู้ใช้ที่ออนไลน์อยู่"
        lead={`ใครกำลังใช้โปรแกรมอยู่ และเปิดเมนูไหน — ใช้ช่วยแก้ปัญหาให้ลูกค้า · ออนไลน์ = ใช้งานภายใน ${ONLINE_MINUTES} นาที · ${ONLINE_MINUTES}–${IDLE_MINUTES} นาที = ไม่ได้ใช้งานสักพัก (สีเทา) · เห็นเฉพาะชื่อเมนู ไม่เห็นข้อมูลบัญชี เลขที่เอกสาร หรือสิ่งที่ลูกค้าคีย์`}
        actions={<button className="primary" onClick={() => void list.refetch()} disabled={list.isFetching}>{list.isFetching ? 'กำลังโหลด…' : '⟳ รีเฟรช'} <kbd>F5</kbd></button>} />
      <div className="online-count" role="status" aria-live="polite">
        <span><b className="online-num">{list.data?.online ?? '…'}</b> คนออนไลน์</span>
        <span className="muted">ไม่ได้ใช้งานสักพัก <b>{list.data?.idle ?? '…'}</b> คน</span>
        <span className="small muted">{updated ? `อัปเดตล่าสุด ${updated} · รีเฟรชเองทุก 30 วินาที` : 'รีเฟรชเองทุก 30 วินาที'}</span>
      </div>
      <div className="filters no-print">
        <select value={tenant} onChange={(e) => setTenant(e.target.value)} aria-label="ลูกค้า">
          <option value="">ทุกลูกค้า + เจ้าหน้าที่</option><option value="none">{STAFF}</option>
          <optgroup label="ลูกค้า">{tenants.filter((t) => !t.is_demo).map((t) => <option key={t.id} value={t.id}>{t.code} · {t.name}</option>)}</optgroup>
          <optgroup label="ข้อมูลตัวอย่าง">{tenants.filter((t) => t.is_demo).map((t) => <option key={t.id} value={t.id}>{t.code} · {t.name}</option>)}</optgroup>
        </select>
        <span className="online-search">
          <input ref={searchRef} className="search" placeholder="ค้นหารหัส/ชื่อผู้ใช้ ลูกค้า บริษัท หรือเมนู" value={q} onChange={(e) => setQ(e.target.value)} aria-label="ค้นหาผู้ใช้ที่ออนไลน์" />
          <button type="button" className="icon-btn" title="ค้นหา" aria-label="ค้นหา" onClick={() => searchRef.current?.focus()}>🔍</button>
        </span>
        {k && <span className="summary">พบ <b>{rows.length}</b> รายการ</span>}
      </div>
      <ErrorBox error={list.error} />
      <div className="table-wrap tall">
        <table className="grid online-grid">
          <thead><tr><th>ผู้ใช้</th><th>บริษัท</th><th>เมนูที่ใช้อยู่</th><th>เข้าระบบเมื่อ</th><th>ใช้งานล่าสุด</th><th>อุปกรณ์</th><th>สถานะ</th></tr></thead>
          {groups.map((g) => (
            <tbody key={g.code ?? ''}>
              <tr className="online-group"><td colSpan={7}>{g.code ? <><b className="mono">{g.code}</b> {g.name}{g.demo && <> <Pill tone="d">ข้อมูลตัวอย่าง</Pill></>}</> : <b>{STAFF}</b>}
                <span className="small muted"> · {g.rows.length} รายการ</span></td></tr>
              {g.rows.map((r) => { const [label, tone] = STATE[r.state]; return (
                <tr key={keyOf(r)} className={cx('row-open', r.state === 'idle' && 'idle')} tabIndex={0} onClick={() => setOpen(keyOf(r))} title="คลิกเพื่อดูรายละเอียด"
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOpen(keyOf(r)); } }}>
                  <td><b className="mono">{r.username}</b> <span>{r.display_name}</span></td>
                  <td className="mono">{r.company_code ?? <span className="muted">—</span>}</td>
                  <td><MenuName code={r.menu_code} /></td>
                  <td>{when(r.login_at)}</td>
                  <td>{agoText(r.last_seen_at, nowAt)}</td>
                  <td>{DEVICE[r.device]}</td>
                  <td><Pill tone={tone}>{label}</Pill></td>
                </tr>); })}
            </tbody>
          ))}
          {list.data && !rows.length && <tbody><tr><td colSpan={7} className="empty">{k ? 'ไม่พบผู้ใช้ที่ค้นหา' : `ไม่มีผู้ใช้ที่ใช้งานใน ${IDLE_MINUTES} นาทีที่ผ่านมา`}</td></tr></tbody>}
        </table>
      </div>
      <KeyHints keys={[['F5', 'รีเฟรช'], ['Enter', 'เปิดรายละเอียด'], ['Esc', 'ปิดรายละเอียด']]} />
      {sel && <Modal title={`${sel.username} · ${sel.display_name}`} onClose={() => setOpen(null)} footer={<button className="primary" onClick={() => setOpen(null)} autoFocus>ปิด <kbd>Esc</kbd></button>}>
        <dl className="kv">
          <dt>ลูกค้า</dt><dd>{sel.tenant_code ? <>{sel.tenant_code} · {sel.tenant_name}{sel.tenant_demo && <> <Pill tone="d">ข้อมูลตัวอย่าง</Pill></>}</> : STAFF}</dd>
          <dt>ผู้ใช้</dt><dd><span className="mono">{sel.username}</span> · {sel.display_name}</dd>
          <dt>บริษัทที่เลือก</dt><dd className="mono">{sel.company_code ?? '—'}</dd>
          <dt>เมนูที่ใช้อยู่</dt><dd><MenuName code={sel.menu_code} /></dd>
          <dt>เข้าระบบเมื่อ</dt><dd>{when(sel.login_at)}</dd>
          <dt>ใช้งานล่าสุด</dt><dd>{when(sel.last_seen_at)} ({agoText(sel.last_seen_at, nowAt)})</dd>
          <dt>อุปกรณ์</dt><dd>{DEVICE[sel.device]}</dd>
          <dt>สถานะ</dt><dd><Pill tone={STATE[sel.state][1]}>{STATE[sel.state][0]}</Pill></dd>
        </dl>
        <p className="hint">อ่านอย่างเดียว — ศูนย์ผู้ให้บริการไม่เห็นข้อมูลบัญชีหรือสิ่งที่ผู้ใช้คีย์ · ต้องการช่วยแก้ปัญหา ให้ลูกค้าบอกเลขที่เอกสาร/ส่งภาพหน้าจอ</p>
      </Modal>}
    </div>
  );
}

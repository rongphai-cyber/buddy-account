import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../api';
import { useSession } from '../../session';
import { Confirm, cx, DateText, ErrorBox, KeyHints, PageHead, Pill, Tabs, toast, toastError, useHotkeys } from '../../ui';

/**
 * แอป AI ภายนอก (MCP อ่านอย่างเดียว · HANDOFF 344)
 * - หน้าตั้งค่า (AI ช่วยงาน › เชื่อมแอป AI ภายนอก): ที่อยู่สำหรับเชื่อม + วิธีเชื่อม Claude / ChatGPT · ผู้ดูแลเปิด/ปิดและเลือกกลุ่ม · การเชื่อมต่อ + ยกเลิก
 * - หน้าอนุญาต (/connect/ai): แอป AI พาผู้ใช้มาที่นี่หลังเข้าระบบ — ผู้ใช้เห็นว่าแอปไหน บริษัทไหน ทำอะไรได้ แล้วกดอนุญาต/ไม่อนุญาต
 */

type Status = { enabled: boolean; url: string; is_admin: boolean; can_use: boolean; why: string | null;
  groups: Array<{ id: string; code: string; name: string; allowed: boolean; members: number }>; tools: Array<{ name: string; title_th: string }> };
type Conn = { id: string; client_name: string; redirect_host: string; status: string; created_at: string; last_used_at: string | null; last_used_ip: string | null;
  revoked_at: string | null; revoke_reason: string | null; username: string; display_name: string; revoked_by_name: string | null; mine: boolean; calls_30d: number };

export function McpConnectorPage() {
  const { me } = useSession();
  const qc = useQueryClient();
  const st = useQuery({ queryKey: ['mcp-status'], queryFn: () => api.get<Status>('/api/v1/mcp/status') });
  const conns = useQuery({ queryKey: ['mcp-connections'], queryFn: () => api.get<Conn[]>('/api/v1/mcp/connections') });
  const [tab, setTab] = useState('on');
  const [revoke, setRevoke] = useState<Conn | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const active = useMemo(() => (conns.data ?? []).filter((c) => c.status === 'A'), [conns.data]);
  const off = useMemo(() => (conns.data ?? []).filter((c) => c.status !== 'A'), [conns.data]);
  const s = st.data;
  const doRevoke = async () => {
    if (!revoke) return;
    try { await api.post(`/api/v1/mcp/connections/${revoke.id}/revoke`, {}); toast(`ยกเลิกการเชื่อมต่อ ${revoke.client_name} แล้ว — แอปอ่านข้อมูลไม่ได้ทันที`); setRevoke(null); void qc.invalidateQueries({ queryKey: ['mcp-connections'] }); }
    catch (e) { setRevoke(null); setErr(e); }
  };
  return (
    <div className="page" data-tone="settings">
      <PageHead eyebrow="AI ช่วยงาน" title="เชื่อมแอป AI ภายนอก (MCP)"
        lead={<>ให้แอป AI ที่ท่านใช้อยู่ (เช่น Claude หรือ ChatGPT) <b>อ่าน</b>ข้อมูลบัญชีของ <b>{me?.company?.name_th}</b> เพื่อตอบคำถาม — แอปเพิ่ม แก้ไข ยกเลิก หรือลบข้อมูลไม่ได้ และเห็นได้เท่าที่ผู้ใช้คนนั้นเห็นบนหน้าจอ</>} />
      <ErrorBox error={err ?? st.error} />
      {!s ? (st.isLoading ? <p className="muted">กำลังโหลด…</p> : null) : <>
        <div className="notebox" role="status">
          สถานะ: {s.enabled ? <Pill tone="n">เปิดอยู่</Pill> : <Pill tone="x">ปิดอยู่</Pill>}{' '}
          {s.enabled ? (s.can_use ? 'ท่านเชื่อมแอป AI ของท่านได้ตามขั้นตอนด้านล่าง' : `ท่านยังเชื่อมไม่ได้ — ${s.why}`)
            : s.is_admin ? 'ยังไม่มีใครเชื่อมได้ — ติ๊ก "เปิดให้เชื่อมแอป AI ภายนอก" ด้านล่างแล้วกดบันทึก' : 'ผู้ดูแลระบบของบริษัทยังไม่ได้เปิด — ติดต่อผู้ดูแลระบบ'}
        </div>
        {s.is_admin && <AdminSettings s={s} onSaved={() => { void qc.invalidateQueries({ queryKey: ['mcp-status'] }); void qc.invalidateQueries({ queryKey: ['mcp-connections'] }); }} />}
        <section className="card">
          <h2>วิธีเชื่อม</h2>
          <p>ที่อยู่สำหรับเชื่อม (ใช้กับทุกแอป):</p>
          <div className="row">
            <input className="mono" readOnly value={s.url} aria-label="ที่อยู่สำหรับเชื่อมแอป AI" onFocus={(e) => e.target.select()} style={{ flex: 1, minWidth: 0 }} />
            <button type="button" onClick={() => { void navigator.clipboard?.writeText(s.url); toast('คัดลอกที่อยู่แล้ว'); }}>คัดลอก</button>
          </div>
          <ol>
            <li><b>Claude</b> (claude.ai หรือแอป Claude): Settings › Connectors › Add custom connector › ตั้งชื่อ <b>Buddy Account</b> › วางที่อยู่ข้างบน › Add › กด Connect</li>
            <li><b>ChatGPT</b>: Settings › Apps &amp; Connectors › Advanced settings › เปิด Developer mode › Create › วางที่อยู่ข้างบน › Authentication: OAuth › Create</li>
            <li>แอปพามาที่หน้าเข้าระบบของ Buddy — เข้าระบบตามปกติ (รหัสผ่าน + รหัสยืนยันตัวตน) <b>เลือกบริษัท</b>ที่จะให้แอปอ่าน แล้วกด <b>อนุญาต</b></li>
            <li>ถามแอป AI ได้เลย เช่น "ยอดขายเดือนนี้เทียบเดือนก่อน" "ลูกหนี้ค้างเกิน 60 วันมีใครบ้าง" — ค่าใช้ AI อยู่ที่บัญชีแอปของท่านเอง ไม่นับหน่วย AI ของ Buddy</li>
          </ol>
          <p className="hint">ข้อมูลที่แอปอ่านจะถูกส่งไปยังผู้ให้บริการแอป AI นั้นตามเงื่อนไขของแอป · Buddy ไม่เก็บคำถามหรือคำตอบ บันทึกเฉพาะว่าใครเรียกข้อมูลอะไรเมื่อไร (แฟ้มบันทึกเหตุการณ์) · ยกเลิกได้ทุกเมื่อที่ตารางด้านล่าง</p>
          <details><summary>ข้อมูลที่แอป AI อ่านได้ ({s.tools.length} อย่าง · อ่านอย่างเดียว)</summary>
            <ul className="mcp-tools">{s.tools.map((t) => <li key={t.name}>{t.title_th}</li>)}</ul>
            <p className="hint">อ่านได้เท่าที่ผู้ใช้มีสิทธิ์บนหน้าจอ · ไม่รวมเงินเดือน ระบบความปลอดภัย และแฟ้มบันทึกเหตุการณ์ · เลขผู้เสียภาษีและเบอร์โทรของคู่ค้าไม่ส่งให้แอป</p>
          </details>
        </section>
        <h2>การเชื่อมต่อ{s.is_admin ? 'ของทุกคนในบริษัทนี้' : 'ของท่าน'}</h2>
        <Tabs active={tab} onChange={setTab} tabs={[{ key: 'on', label: 'ใช้งานอยู่', badge: active.length || undefined }, { key: 'off', label: 'ยกเลิกแล้ว', badge: off.length || undefined }]} />
        <ErrorBox error={conns.error} />
        <div className="table-wrap">
          <table className="grid">
            <thead><tr><th>ผู้ใช้</th><th>แอป</th><th style={{ width: 120 }}>เชื่อมเมื่อ</th><th style={{ width: 170 }}>ใช้ล่าสุด</th><th style={{ width: 90 }} className="num">เรียก 30 วัน</th><th style={{ width: 150 }}>สถานะ</th><th style={{ width: 90 }} /></tr></thead>
            <tbody>
              {conns.isLoading && <tr><td colSpan={7} className="empty">กำลังโหลด…</td></tr>}
              {(tab === 'on' ? active : off).map((c) => (
                <tr key={c.id} className={cx(c.status !== 'A' && 'cancelled')}>
                  <td>{c.username} <span className="muted">{c.display_name}</span></td>
                  <td>{c.client_name}<div className="muted small" title="เว็บที่รับผลการอนุญาต — บอกว่าเป็นแอปของใครจริง">{c.redirect_host}</div></td>
                  <td><DateText v={c.created_at} /></td>
                  <td>{c.last_used_at ? <><DateText v={c.last_used_at} /> <span className="muted small">{new Date(c.last_used_at).toLocaleTimeString('th-TH')} {c.last_used_ip}</span></> : <span className="muted">ยังไม่เคยใช้</span>}</td>
                  <td className="num">{c.calls_30d.toLocaleString('th-TH')}</td>
                  <td>{c.status === 'A' ? <Pill tone="n">ใช้งาน</Pill> : <><Pill tone="x">ยกเลิก</Pill><div className="muted small">{c.revoke_reason}{c.revoked_by_name ? ` · ${c.revoked_by_name}` : ''}</div></>}</td>
                  <td>{c.status === 'A' && (c.mine || s.is_admin) && <button className="danger" onClick={() => setRevoke(c)}>ยกเลิก</button>}</td>
                </tr>
              ))}
              {conns.data && !(tab === 'on' ? active : off).length && <tr><td colSpan={7} className="empty">{tab === 'on' ? 'ยังไม่มีแอปที่เชื่อมอยู่' : 'ไม่มีการเชื่อมต่อที่ยกเลิก'}</td></tr>}
            </tbody>
          </table>
        </div>
      </>}
      {revoke && <Confirm danger title="ยกเลิกการเชื่อมแอป AI" text={<>ยกเลิกการเชื่อม <b>{revoke.client_name}</b> ({revoke.redirect_host}) ของ {revoke.username}? แอปจะอ่านข้อมูลไม่ได้ทันที (เปลี่ยนสถานะ ไม่ลบ) — ต้องการใช้อีกให้เชื่อมใหม่จากแอป</>}
        okText="ยกเลิกการเชื่อมต่อ" onOk={doRevoke} onClose={() => setRevoke(null)} />}
    </div>
  );
}

function AdminSettings({ s, onSaved }: { s: Status; onSaved: () => void }) {
  const [enabled, setEnabled] = useState(s.enabled);
  const [groups, setGroups] = useState<Set<string>>(() => new Set(s.groups.filter((g) => g.allowed).map((g) => g.id)));
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  useEffect(() => { setEnabled(s.enabled); setGroups(new Set(s.groups.filter((g) => g.allowed).map((g) => g.id))); }, [s]);
  const dirty = enabled !== s.enabled || s.groups.some((g) => g.allowed !== groups.has(g.id));
  const save = async (confirmed = false) => {
    if (!dirty || busy) return;
    if (s.enabled && !enabled && !confirmed) { setAsk(true); return; }
    setBusy(true); setErr(null);
    try {
      const r = await api.put<{ revoked: number }>('/api/v1/mcp/settings', { enabled, group_ids: [...groups] });
      toast(enabled ? 'บันทึกแล้ว' : `ปิดแล้ว${r.revoked ? ` — ยกเลิกการเชื่อมต่อ ${r.revoked} รายการ` : ''}`);
      onSaved();
    } catch (e) { setErr(e); } finally { setBusy(false); }
  };
  useHotkeys({ F9: () => void save(), 'Ctrl+S': () => void save() }, [enabled, groups, s]);
  return (
    <section className="card">
      <h2>ตั้งค่า (เฉพาะผู้ดูแลระบบ)</h2>
      <ErrorBox error={err} />
      <label className="check mcp-enable"><input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} /> <span><b>เปิดให้เชื่อมแอป AI ภายนอก</b> ในบริษัทนี้ (ปิด = ทุกการเชื่อมต่อของบริษัทนี้ถูกยกเลิกทันที)</span></label>
      <p className="hint">ผู้ที่เชื่อมได้: ผู้ดูแลระบบ (กลุ่ม ADMIN) ได้เสมอ · กลุ่มอื่นติ๊กให้ด้านล่าง (หรือให้รายคนที่ แผงควบคุม › ผู้ใช้งานและสิทธิ์ เมนู "เชื่อมแอป AI ภายนอก" ช่องอ่าน) — ติ๊กที่นี่ไม่เปลี่ยนสิทธิ์เมนูอื่นของกลุ่ม</p>
      {s.groups.length ? <div className="mcp-groups">
        {s.groups.map((g) => (
          <label key={g.id} className="check"><input type="checkbox" disabled={!enabled} checked={groups.has(g.id)}
            onChange={(e) => { const n = new Set(groups); if (e.target.checked) n.add(g.id); else n.delete(g.id); setGroups(n); }} /> <span>{g.code} {g.name} <span className="muted small">({g.members} คน)</span></span></label>
        ))}
      </div> : <p className="muted">ยังไม่มีกลุ่มผู้ใช้อื่นนอกจากผู้ดูแลระบบ</p>}
      <div className="actions"><button className="primary" disabled={!dirty || busy} onClick={() => void save()}>{busy ? 'กำลังบันทึก…' : 'บันทึก'} <kbd>F9</kbd></button></div>
      <KeyHints keys={[['F9', 'บันทึก']]} />
      {ask && <Confirm danger title="ปิดการเชื่อมแอป AI ภายนอก" text="ปิดแล้ว ทุกแอป AI ที่เชื่อมกับบริษัทนี้จะอ่านข้อมูลไม่ได้ทันที และต้องเชื่อมใหม่เมื่อเปิดอีกครั้ง — ปิดเลยไหม?"
        okText="ปิดและยกเลิกการเชื่อมต่อทั้งหมด" onOk={() => { setAsk(false); void save(true); }} onClose={() => setAsk(false)} />}
    </section>
  );
}

/* ------------------------------------------------------------------ หน้าอนุญาต */

type Check = { client_name: string; redirect_host: string; company: { id: string; code: string; name_th: string } | null; user: { username: string; display_name: string }; problem: string | null; tools: Array<{ name: string; title_th: string }> };

/** หน้าอนุญาต (แอป AI พามาที่ /connect/ai?client_id=…&redirect_uri=…) — เต็มจอ ไม่มีเมนูบัญชี */
export function ConnectAiPage() {
  const { me, select, logout } = useSession();
  const params = useMemo(() => Object.fromEntries(new URLSearchParams(window.location.search)), []);
  const chk = useQuery({ queryKey: ['mcp-authorize-check', me?.company?.id], queryFn: () => api.get<Check>('/api/v1/mcp/authorize/check', params), retry: false });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const decide = async (decision: 'allow' | 'deny') => {
    setBusy(true); setErr(null);
    try { const r = await api.post<{ redirect: string }>('/api/v1/mcp/authorize', { ...params, decision }); window.location.href = r.redirect; }
    catch (e) { setErr(e); setBusy(false); }
  };
  const c = chk.data;
  return (
    <div className="page narrow connect-ai" data-tone="settings">
      <PageHead eyebrow="Buddy Account" title="อนุญาตให้แอป AI อ่านข้อมูลบัญชี" />
      <ErrorBox error={err ?? chk.error} help={false} />
      {chk.isLoading && <p className="muted">กำลังตรวจคำขอ…</p>}
      {c && <>
        <section className="card">
          <p>แอป <b>{c.client_name}</b> <span className="muted">(ส่งผลกลับที่ <b>{c.redirect_host}</b>)</span> ขออ่านข้อมูลบัญชีในนามของ <b>{c.user.display_name}</b> ({c.user.username})</p>
          <label className="field wide"><span className="lbl">บริษัทที่ให้อ่าน</span>
            <select value={c.company?.id ?? ''} disabled={busy} onChange={(e) => { if (e.target.value) select({ company_id: e.target.value }).catch(toastError); }}>
              {!c.company && <option value="">— เลือกบริษัท —</option>}
              {(me?.companies ?? []).map((x) => <option key={x.id} value={x.id}>{x.code} {x.name_th}</option>)}
            </select>
          </label>
          <ul>
            <li>✓ อ่านรายงาน ผังบัญชี ยอดขาย ยอดซื้อ ลูกหนี้ เจ้าหนี้ สินค้าคงเหลือ และเอกสาร <b>เท่าที่ท่านเห็นบนหน้าจอ</b></li>
            <li>✕ <b>เพิ่ม แก้ไข ยกเลิก หรือลบข้อมูลไม่ได้</b> · อ่านเงินเดือนและระบบความปลอดภัยไม่ได้</li>
            <li>ข้อมูลที่อ่านถูกส่งไปยังผู้ให้บริการแอป AI นั้น · ยกเลิกได้ทุกเมื่อที่ AI ช่วยงาน › เชื่อมแอป AI ภายนอก</li>
          </ul>
          {c.problem && <div className="notebox bad" role="alert">⚠ {c.problem}</div>}
          <div className="actions">
            <button className="primary" disabled={busy || !!c.problem} onClick={() => void decide('allow')} title={c.problem ?? ''}>{busy ? 'กำลังส่งกลับไปที่แอป…' : 'อนุญาต'}</button>
            <button disabled={busy} onClick={() => void decide('deny')}>ไม่อนุญาต</button>
          </div>
        </section>
        <p className="hint">ไม่ใช่ท่าน? <button type="button" className="link" onClick={() => void logout()}>ออกจากระบบ</button> แล้วเข้าระบบด้วยบัญชีของท่าน</p>
      </>}
    </div>
  );
}

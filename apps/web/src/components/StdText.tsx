import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../api';
import { Confirm, Modal, toast, toastError } from '../ui';

/**
 * คำอธิบายมาตรฐานต่อหน้าจอ (เจ้าของ 10/12/2569 "ควรจะมีให้คีย์เป็นข้อความคำอธิบายของแต่ละหน้าจอไว้ เพื่อเรียกใช้ก็พอ
 * ถ้าไม่ได้กำหนดข้อความคำอธิบายไว้ก็ไม่ต้องเก็บข้อมูลไว้") — ระบบไม่เก็บคำที่คีย์เอง มีเฉพาะที่ผู้ใช้กำหนดไว้
 * screen เช่น GL.JNL.01 = สมุดรายวันเล่ม 01
 */
export type StdText = { id: string; text: string };

export function useStdTexts(screen: string | null) {
  return useQuery({ queryKey: ['std-texts', screen], enabled: !!screen, staleTime: 5 * 60_000, queryFn: () => api.get<{ rows: StdText[] }>('/api/v1/std-texts', { screen: screen! }) });
}

/** หน้าต่างค้นหาคำอธิบายมาตรฐาน: คีย์กรอง · ↑↓ เลือก · Enter ใช้ · Insert เพิ่มข้อความที่คีย์เป็นคำมาตรฐาน · 🗑 ลบ */
export function StdTextPicker({ screen, screenName, initial, onPick, onClose }: { screen: string; screenName: string; initial: string; onPick: (text: string) => void; onClose: () => void }) {
  const qc = useQueryClient();
  const list = useStdTexts(screen);
  const [q, setQ] = useState(initial.trim());
  const [at, setAt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [del, setDel] = useState<StdText | null>(null);
  const rows = list.data?.rows ?? [];
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const shown = words.length ? rows.filter((r) => words.every((w) => r.text.toLowerCase().includes(w))) : rows;
  const exact = rows.some((r) => r.text === q.trim());
  const refresh = () => qc.invalidateQueries({ queryKey: ['std-texts', screen] });
  const add = async () => {
    const text = q.trim();
    if (!text) { toast('คีย์ข้อความคำอธิบายในช่องค้นหาก่อน แล้วกด Insert / + เพิ่ม', 'bad'); return; }
    if (exact) { onPick(text); return; }
    setBusy(true);
    try { await api.post('/api/v1/std-texts', { screen, text }); await refresh(); toast(`เพิ่มคำอธิบายมาตรฐาน "${text}" แล้ว`); onPick(text); }
    catch (e) { toastError(e); } finally { setBusy(false); }
  };
  const remove = async (r: StdText) => {
    try { await api.del(`/api/v1/std-texts/${r.id}`); await refresh(); toast(`ลบ "${r.text}" ออกจากคำอธิบายมาตรฐานแล้ว`); }
    catch (e) { toastError(e); } finally { setDel(null); }
  };
  const cur = Math.min(at, Math.max(shown.length - 1, 0));
  return (
    <Modal title={`คำอธิบายมาตรฐาน — ${screenName}`} size="form" onClose={onClose}
      footer={<><button onClick={onClose}>ปิด <kbd>Esc</kbd></button><button className="primary" disabled={busy || !q.trim()} onClick={add}>{exact ? 'ใช้ข้อความนี้' : '+ เพิ่มเป็นคำอธิบายมาตรฐาน'} <kbd>Insert</kbd></button></>}>
      <div className="std-text">
        <input autoFocus value={q} maxLength={200} placeholder="คีย์บางคำเพื่อค้นหา หรือคีย์ข้อความใหม่แล้วกด Insert เพื่อเพิ่ม"
          aria-label="ค้นหาคำอธิบายมาตรฐาน" onChange={(e) => { setQ(e.target.value); setAt(0); }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setAt(Math.min(cur + 1, shown.length - 1)); }
            else if (e.key === 'ArrowUp') { e.preventDefault(); setAt(Math.max(cur - 1, 0)); }
            else if (e.key === 'Insert') { e.preventDefault(); void add(); }
            else if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); if (shown[cur]) onPick(shown[cur]!.text); else void add(); }
          }} />
        {list.isLoading ? <p className="muted">กำลังโหลด…</p>
          : !rows.length ? <p className="muted">ยังไม่ได้กำหนดคำอธิบายมาตรฐานของ{screenName} — คีย์ข้อความในช่องด้านบน แล้วกด Insert เพื่อเพิ่ม</p>
          : !shown.length ? <p className="muted">ไม่พบคำที่ค้นหา — กด Insert เพื่อเพิ่ม "{q.trim()}" เป็นคำอธิบายมาตรฐาน</p>
          : <ul className="std-text-list">{shown.map((r, i) => (
            <li key={r.id} className={i === cur ? 'on' : undefined}>
              <button type="button" className="std-text-use" onClick={() => onPick(r.text)} onMouseEnter={() => setAt(i)}>{r.text}</button>
              <button type="button" className="icon-btn" title="ลบออกจากคำอธิบายมาตรฐาน" aria-label={`ลบ ${r.text}`} onClick={() => setDel(r)}>🗑</button>
            </li>))}</ul>}
        <p className="muted small">↑↓ เลือก · Enter ใช้คำที่เลือก · Insert เพิ่มข้อความที่คีย์ · ระบบไม่เก็บคำที่คีย์เอง มีเฉพาะคำที่กำหนดไว้ที่นี่</p>
      </div>
      {del && <Confirm title="ลบคำอธิบายมาตรฐาน" danger okText="ลบ" text={`ลบ "${del.text}" ออกจากรายการคำอธิบายมาตรฐาน? (ใบสำคัญที่ใช้คำนี้ไปแล้วไม่เปลี่ยน)`} onOk={() => void remove(del)} onClose={() => setDel(null)} />}
    </Modal>
  );
}

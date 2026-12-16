import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { idleState } from '@buddy/core';
import { useSession } from './session';
import { dirtyWords } from './unsaved';
import { Modal } from './ui';

/**
 * ออกจากระบบอัตโนมัติเมื่อไม่ได้ใช้งาน (เจ้าของ 16/12/2569 "พนักงานลืมปิด หรือ logout โปรแกรม ... มีวิธีจัดการอย่างไร" → "ทำต่อเลย")
 * - ใช้งาน = ขยับเมาส์ คลิก กดแป้น แตะจอ เลื่อนหน้า ในแท็บใดแท็บหนึ่งของ Buddy (แท็บอื่นเห็นผ่าน localStorage) — ตัวจับเวลาไม่นับ
 * - เหลือ 60 วินาที = ขึ้นหน้าต่างเตือนพร้อมนับถอยหลัง · ขยับเมาส์/กดปุ่ม "ใช้งานต่อ" = นับใหม่
 * - ครบเวลา = ออกจากระบบ แล้วหน้าเข้าระบบบอกเหตุ (และบอกงานที่ยังไม่บันทึก)
 * - เซิร์ฟเวอร์ตรวจซ้ำ (เครื่องปิดฝา/ปิดเบราว์เซอร์ค้างไว้): ปิด session ที่เกินเวลา + 2 นาที
 * จำนวนนาทีมาจาก /auth/me (ผู้ดูแลระบบของลูกค้าตั้งที่ ตั้งค่า › ผู้ใช้ · 0 = ไม่ออกเอง)
 */
const KEY = 'buddy.lastActive';
export const IDLE_FLAG = 'buddy.idle';
let last = Date.now();
let stored = 0;
let reportedAt = Date.now();

/** จดว่าผู้ใช้ใช้งานอยู่ — แชร์ให้แท็บอื่นไม่บ่อยเกิน 10 วินาที (force = ทันที เช่น กดใช้งานต่อ) */
export function markActive(force = false) {
  const n = Date.now();
  if (!force && n - last < 1000) return;
  last = n;
  if (force || n - stored > 10_000) { stored = n; try { localStorage.setItem(KEY, String(n)); } catch { /* ไม่มีที่เก็บ */ } }
}
/** เวลาใช้งานล่าสุด (แท็บนี้หรือแท็บอื่นของ Buddy ในเบราว์เซอร์เดียวกัน) */
export function lastActive() {
  let v = last;
  try { const s = Number(localStorage.getItem(KEY)); if (s > v && s <= Date.now() + 5_000) v = s; } catch { /* ไม่มีที่เก็บ */ }
  return v;
}
/** มีการใช้งานตั้งแต่แจ้งเซิร์ฟเวอร์ครั้งก่อนหรือไม่ (presence ส่งไปพร้อมรอบแจ้ง) */
export function takeActive() {
  const r = lastActive() > reportedAt;
  reportedAt = Date.now();
  return r;
}

/** "60 นาที" → "1 ชั่วโมง" · "90" → "90 นาที" */
export const idleLength = (m: number) => (m >= 60 && m % 60 === 0 ? `${m / 60} ชั่วโมง` : `${m} นาที`);

const EVENTS =['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'scroll'] as const;

export function IdleGuard({ onContinue }: { onContinue: () => void }) {
  const { me, logout } = useSession();
  const qc = useQueryClient();
  const minutes = me?.user.idle_logout_minutes ?? 0;
  const [left, setLeft] = useState<number | null>(null);
  const out = useRef(false);
  // เพิ่งเข้าระบบ/เปิดหน้า = เริ่มนับใหม่
  useEffect(() => { markActive(true); }, []);
  useEffect(() => {
    const h = () => markActive();
    for (const e of EVENTS) window.addEventListener(e, h, { passive: true, capture: true });
    return () => { for (const e of EVENTS) window.removeEventListener(e, h, { capture: true }); };
  }, []);
  useEffect(() => {
    if (!minutes) { setLeft(null); return; }
    const signOut = async () => {
      if (out.current) return;
      out.current = true;
      try {
        sessionStorage.setItem(IDLE_FLAG, String(minutes));
        const w = dirtyWords(); if (w.length) sessionStorage.setItem('buddy.lostWork', w.join(', '));
      } catch { /* ไม่มีที่เก็บ */ }
      try { await logout(); } catch { qc.setQueryData(['me'], null); }
    };
    const tick = () => {
      const s = idleState(lastActive(), Date.now(), minutes);
      if (s.state === 'out') { void signOut(); return; }
      setLeft(s.state === 'warn' ? s.secondsLeft : null);
    };
    tick();
    const t = window.setInterval(tick, 1000);
    return () => window.clearInterval(t);
  }, [minutes]);   // eslint-disable-line react-hooks/exhaustive-deps
  if (left === null) return null;
  const goOn = () => { markActive(true); setLeft(null); onContinue(); };
  const hrs = idleLength(minutes);
  const words = dirtyWords();
  return (
    <Modal title="ไม่ได้ใช้งานนานแล้ว" size="confirm" onClose={goOn} footer={<button className="primary" onClick={goOn} data-testid="idle-continue">ใช้งานต่อ</button>}>
      <div data-testid="idle-warn">
        <p>ไม่ได้ใช้งานเกือบ {hrs}แล้ว — ระบบจะออกจากระบบเองใน <b data-no-i18n>{left}</b> วินาที เพื่อไม่ให้คนอื่นใช้รหัสของคุณที่เครื่องนี้</p>
        {words.length > 0 && <p className="bad">มี {words.join(', ')} ที่ยังไม่บันทึก — กด "ใช้งานต่อ" แล้วบันทึกก่อน</p>}
        <p className="hint">ขยับเมาส์ กดแป้น หรือกด "ใช้งานต่อ" = ใช้งานต่อ · ผู้ดูแลระบบของกิจการตั้งจำนวนนาทีได้ที่ ตั้งค่า › ผู้ใช้</p>
      </div>
    </Modal>
  );
}

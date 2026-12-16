import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { PRESENCE_HEARTBEAT_SECONDS } from '@buddy/core';
import { api } from './api';
import { IdleGuard, takeActive } from './idle';

/**
 * แจ้งเซิร์ฟเวอร์ว่าใช้งานอยู่ที่หน้าไหน (HANDOFF 214 — ศูนย์ผู้ให้บริการ › ผู้ใช้ที่ออนไลน์อยู่)
 * - เปลี่ยนหน้า = แจ้งทันที · แท็บแสดงอยู่ = แจ้งทุก 60 วินาที · ซ่อนแท็บ/ย่อหน้าต่าง = หยุด · กลับมาแสดง = แจ้งทันทีแล้วนับใหม่
 * - ส่งเฉพาะที่อยู่หน้า (ไม่ส่ง ?query) · เซิร์ฟเวอร์แปลงเป็นรหัสเมนูเอง เก็บเฉพาะรหัส และเขียนเฉพาะ session ของผู้ใช้นี้
 * - ผิดพลาด (เน็ตหลุด) = เงียบ ไม่แจ้งผู้ใช้ · session หมด = ระบบเดิมพาไปหน้าเข้าระบบ (401)
 * - active = มีการใช้งานจริงตั้งแต่แจ้งครั้งก่อน (เซิร์ฟเวอร์ใช้ตัดสินออกจากระบบอัตโนมัติเมื่อไม่ได้ใช้งาน · 16/12/2569)
 */
function report(path: string) {
  void api.post('/api/v1/auth/presence', { path, active: takeActive() }).catch(() => {});
}

export function Presence() {
  const loc = useLocation();
  const path = useRef(loc.pathname);
  path.current = loc.pathname;
  useEffect(() => { if (document.visibilityState === 'visible') report(loc.pathname); }, [loc.pathname]);
  useEffect(() => {
    let timer: number | undefined;
    const stop = () => { if (timer !== undefined) window.clearInterval(timer); timer = undefined; };
    const start = () => { stop(); timer = window.setInterval(() => report(path.current), PRESENCE_HEARTBEAT_SECONDS * 1000); };
    const onVis = () => { if (document.visibilityState === 'visible') { report(path.current); start(); } else stop(); };
    if (document.visibilityState === 'visible') start();
    document.addEventListener('visibilitychange', onVis);
    return () => { stop(); document.removeEventListener('visibilitychange', onVis); };
  }, []);
  // กด "ใช้งานต่อ" ที่หน้าต่างเตือน = แจ้งเซิร์ฟเวอร์ทันที
  return <IdleGuard onContinue={() => report(path.current)} />;
}

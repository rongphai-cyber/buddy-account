/**
 * ที่อยู่ของแต่ละก้าวในประวัติของแท็บนี้ (เจ้าของ 10/12/2569):
 * เปิดเอกสารจากบัญชีแยกประเภท/รายงาน แล้วกดลบ → กลับหน้าที่เปิดมาพร้อมเงื่อนไขเดิม (เช่น ม.ค.–ธ.ค.) ไม่ใช่ไปหน้ารายการ
 * BrowserRouter เก็บลำดับก้าวไว้ใน history.state.idx — จดที่อยู่ของแต่ละก้าวไว้ใน sessionStorage (เฉพาะแท็บนี้)
 */
const KEY = 'buddy.navTrail';

const idxNow = (): number | null => {
  const i = (window.history.state as { idx?: unknown } | null)?.idx;
  return typeof i === 'number' ? i : null;
};
const read = (): string[] => {
  try { const v: unknown = JSON.parse(sessionStorage.getItem(KEY) ?? '[]'); return Array.isArray(v) ? v.map((x) => (typeof x === 'string' ? x : '')) : []; } catch { return []; }
};

/** เรียกทุกครั้งที่เปลี่ยนหน้า (รวมเปลี่ยนเงื่อนไขในที่อยู่แบบ replace) */
export function recordTrail(url: string) {
  const i = idxNow();
  if (i === null) return;
  const t = read().slice(0, i);
  while (t.length < i) t.push('');
  t[i] = url;
  try { sessionStorage.setItem(KEY, JSON.stringify(t)); } catch { /* เต็ม/ปิดไว้ = ใช้แบบเดิม */ }
}

/**
 * จำนวนก้าวย้อนกลับ (ค่าลบ) ไปหน้าที่ใกล้ที่สุดที่ไม่ใช่ `skip` · null = ไม่รู้ว่ามาจากไหน (เปิดตรง/รีเฟรช) ให้ไปหน้ารายการแทน
 */
export function backSteps(skip: (path: string) => boolean): number | null {
  const i = idxNow();
  if (i === null) return null;
  const t = read();
  for (let k = i - 1; k >= 0; k--) {
    const url = t[k];
    if (!url) return null;
    if (skip(url.split('?')[0]!)) continue;
    return k - i;
  }
  return null;
}

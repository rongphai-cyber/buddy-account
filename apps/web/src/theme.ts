import { effectiveUiTheme, themeVars, userStyleVars, type UiTheme, type UserStyle } from '@buddy/core';

/**
 * ใส่ธีมของบริษัทที่ :root (ตัวแปร CSS เดียวกับ style.css) — ไม่มีธีม = ค่าเริ่มต้น ตรงกับ style.css เดิม
 * style = สไตล์ของผู้ใช้คนนี้ (ปุ่ม 🎨 · HANDOFF 248) ทับเฉพาะข้อที่ผู้ใช้เลือก · ไม่ส่ง = ธีมบริษัทล้วน
 */
export function applyTheme(v: UiTheme | null | undefined, style?: Partial<UserStyle> | null) {
  const t = effectiveUiTheme(v, style);
  const root = document.documentElement;
  for (const [k, x] of Object.entries(themeVars(t))) root.style.setProperty(k, x);
  // สไตล์ผู้ใช้: สีตัวหนังสือ สีหัวเรื่อง แถบสี ขนาด (null = เอาออก กลับไปใช้ค่าใน style.css)
  for (const [k, x] of Object.entries(userStyleVars(style))) { if (x === null) root.style.removeProperty(k); else root.style.setProperty(k, x); }
  root.dataset.theme = t.theme;
  // รูปแบบปุ่มและแท็บ (เจ้าของ 03/12/2569) — buddy.css [data-look="raised"] แต่งที่เดียวทุกหน้า
  root.dataset.look = t.look;
}

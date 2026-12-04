/**
 * ขนาดตัวหนังสือของผู้ใช้ (ปุ่ม 🎨 · HANDOFF 248) ขยายทั้งหน้าจอด้วย zoom ที่ <html>
 * getBoundingClientRect / innerWidth / innerHeight เป็นพิกเซลจริงบนจอ แต่ style (top left width) เป็นพิกเซล CSS ที่ถูกขยายอีกที
 * → โค้ดที่วางกล่องลอยตามตำแหน่งบนจอ หาร/คูณด้วย pageZoom() ก่อนใส่ style
 */
export function pageZoom(doc: Document = document): number {
  const z = parseFloat(doc.defaultView?.getComputedStyle(doc.documentElement).zoom ?? '1');
  return Number.isFinite(z) && z > 0 ? z : 1;
}
/** ตำแหน่ง/ขนาดของกล่องเป็นพิกเซล CSS (หักการขยายของหน้าจอแล้ว) */
export function cssRect(el: Element): { left: number; right: number; top: number; bottom: number; width: number; height: number } {
  const r = el.getBoundingClientRect(), z = pageZoom(el.ownerDocument);
  return { left: r.left / z, right: r.right / z, top: r.top / z, bottom: r.bottom / z, width: r.width / z, height: r.height / z };
}
/** ขนาดหน้าต่างเป็นพิกเซล CSS */
export const viewW = () => window.innerWidth / pageZoom();
export const viewH = () => window.innerHeight / pageZoom();

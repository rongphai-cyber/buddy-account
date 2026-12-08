import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { paginateSheets } from './printPages';

/**
 * พิมพ์ในกรอบแยก (iframe) — HANDOFF 151 (เจ้าของ: กดพิมพ์บนคลาวด์ ตัวอย่างก่อนพิมพ์ว่างเปล่า)
 *
 * เดิมแผ่นเอกสารอยู่ในหน้าโปรแกรม (portal ที่ body) แล้วเอาออกเมื่อเบราว์เซอร์แจ้ง afterprint / หลัง window.print() คืนค่า
 * — ถ้าเบราว์เซอร์สร้าง/สร้างตัวอย่างใหม่หลังจากนั้น (window.print ไม่รอหน้าต่างพิมพ์ เปลี่ยนเครื่องพิมพ์/ขนาดกระดาษ) แผ่นเอกสารหายไปแล้ว
 * จึงได้หน้าว่าง (Chrome แสดงตัวเลือก "Layout" และกระดาษ Letter = ไม่มีแผ่นเอกสาร A4 ในหน้าขณะสร้างตัวอย่าง)
 *
 * ตอนนี้ (printHtml): คัดลอกแผ่นที่วาดเสร็จแล้ว (HTML) ไปไว้ในกรอบแยกที่มี CSS ของโปรแกรม (link/style ใน head) และสีธีมบริษัท
 * (style ของ html — theme.ts) · รอ CSS แบบอักษร และรูป (โลโก้/ลายเซ็น) ให้ครบ แล้วสั่งพิมพ์กรอบนั้น
 * กรอบมองไม่เห็นบนจอ (ขนาด 0 — display:none พิมพ์ไม่ได้ในบางเบราว์เซอร์) และอยู่จนกว่าจะพิมพ์ครั้งถัดไป
 * จึงไม่ขึ้นกับสถานะของหน้าจอ (React) และไม่กระทบ Ctrl+P ของหน้าจอ
 *
 * PrintJob = งานพิมพ์หนึ่งครั้ง: วาด children (แผ่นพร้อม class ของชนิดงานพิมพ์ เช่น doc-print / vat-print / pay-print)
 * ในที่ที่ไม่อยู่ในหน้า แล้วส่ง HTML ไป printHtml — onDone เรียกเมื่อสั่งพิมพ์แล้ว (ผู้เรียกเอางานพิมพ์ออกได้ทันที)
 */
let frame: HTMLIFrameElement | null = null;

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
// wait for p or the timeout (an image/font that fails to load must not block printing)
const settle = (p: Promise<unknown>, ms: number) => Promise.race([p.then(() => undefined, () => undefined), wait(ms)]);

/**
 * CSS ของโปรแกรมที่โหลดไว้แล้ว → ใส่เป็นข้อความในกรอบพิมพ์ (ไม่โหลดแฟ้มใหม่) — HANDOFF 216
 * เจ้าของ 30/11/2569: พิมพ์ขายเงินเชื่อออกมาเป็นตัวหนังสือเปล่า ไม่ตรงแบบฟอร์มที่เลือก — แท็บที่เปิดไว้ก่อนขึ้นรุ่นใหม่
 * ยังอ้างแฟ้ม CSS รุ่นเก่า (assets/index-<hash>.css) ซึ่งเซิร์ฟเวอร์ไม่มีแล้ว (ตอบเป็นหน้า HTML) กรอบพิมพ์จึงไม่มี CSS
 * แฟ้มจากที่อื่น (Google Fonts) อ่านกฎไม่ได้ → ใช้ลิงก์เดิม
 */
function sheetHtml(n: Element): string {
  if (n instanceof HTMLLinkElement && n.sheet) {
    let same = false;
    try { same = new URL(n.href, location.href).origin === location.origin; } catch { same = false; }
    if (same) {
      try {
        const css = [...n.sheet.cssRules].map((r) => r.cssText).join('\n');
        return '<style data-href="' + esc(n.href) + '">' + css.replace(/<\/style/gi, '<\\/style') + '</style>';
      } catch { /* อ่านกฎไม่ได้ → ใช้ลิงก์ */ }
    }
  }
  return n.outerHTML;
}

/**
 * ชื่อแฟ้มเมื่อพิมพ์เป็น PDF (เจ้าของ 08/12/2569: ช่องชื่อแฟ้มว่าง) — เบราว์เซอร์ตั้งชื่อตามชื่อหน้า
 * = เลขที่-ชื่อลูกค้า/ผู้จำหน่าย (เช่น IV-202611006-Example Co Ltd) · ตัดอักษรที่ใช้ในชื่อแฟ้มไม่ได้ · ยาวไม่เกิน 80
 */
export function pdfFileName(...parts: Array<string | null | undefined>): string {
  return parts.map((x) => (x ?? '').replace(/[\x5c/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim()).filter(Boolean).join('-').slice(0, 80).replace(/[\s.]+$/, '');   // ท้ายชื่อเป็นจุด (Co.,Ltd.) Chrome เปลี่ยนเป็น _ — ตัดทิ้ง (เจ้าของ 09/12/2569)
}

let restoreTitle: (() => void) | null = null;

export async function printHtml(html: string, title = document.title): Promise<void> {
  frame?.remove();
  const f = document.createElement('iframe');
  f.className = 'print-frame';
  f.setAttribute('aria-hidden', 'true');
  f.tabIndex = -1;
  f.title = title;
  f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;opacity:0;pointer-events:none';
  document.body.appendChild(f);
  frame = f;
  const doc = f.contentDocument!;
  const root = document.documentElement;
  const styles = [...document.querySelectorAll('link[rel="stylesheet"], style')].map(sheetHtml).join('\n');
  const lang = esc(root.lang || 'th'), rootStyle = esc(root.getAttribute('style') ?? ''), theme = esc(root.dataset.theme ?? ''), origin = esc(location.origin), name = esc(title);
  doc.open();
  doc.write('<!doctype html><html lang="' + lang + '" style="' + rootStyle + '" data-theme="' + theme + '"><head><meta charset="utf-8"><base href="' + origin + '/"><title>' + name + '</title>'
    + styles + '</head><body>' + html + '</body></html>');
  doc.close();
  // stylesheets, then fonts, then images
  await Promise.all([...doc.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')].map((l) => (l.sheet ? Promise.resolve() : settle(new Promise((ok) => { l.onload = ok; l.onerror = ok; }), 4000))));
  // the form's chosen font (data-font on the sheet, HANDOFF 152): load regular + bold explicitly, then wait for every pending font
  const fams = [...new Set([...doc.querySelectorAll<HTMLElement>('[data-font]')].map((n) => n.dataset.font ?? '').filter(Boolean))];
  if (doc.fonts) await settle(Promise.all(fams.flatMap((fam) => ['400', '600', '700'].map((w) => doc.fonts.load(w + ' 12pt "' + fam + '"', String.fromCharCode(0x0e01, 0x0e02) + ' ABC 123')))), 6000);
  await settle(doc.fonts?.ready ?? Promise.resolve(), 4000);
  await Promise.all([...doc.images].map((img) => settle(img.decode(), 4000)));
  // long documents → one sheet per paper page with "page n/N" (HANDOFF 153)
  // .doc-print is display:none on screen; the frame is invisible anyway, so lay it out to measure the pages
  const show = doc.createElement('style');
  show.textContent = '.doc-print{display:block!important}';
  doc.head.appendChild(show);
  paginateSheets(doc.body);
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  if (frame !== f) return; // a newer print replaced this frame while waiting
  const w = f.contentWindow!;
  // Chrome ตั้งชื่อแฟ้ม PDF จากชื่อหน้าหลัก (ไม่ใช่กรอบพิมพ์) → เปลี่ยนชื่อหน้าชั่วคราว แล้วคืนหลังปิดหน้าต่างพิมพ์
  restoreTitle?.();
  const fileName = pdfFileName(title);
  if (fileName) {
    const prev = document.title;
    const back = () => { if (restoreTitle === back) restoreTitle = null; if (document.title === fileName) document.title = prev; };
    restoreTitle = back;
    document.title = fileName;
    w.addEventListener('afterprint', () => setTimeout(back, 500), { once: true });
    setTimeout(back, 10 * 60_000);
  }
  w.focus();
  w.print();
}

export function PrintJob({ title, onDone, children }: { title?: string; onDone: () => void; children: ReactNode }) {
  // detached host: only its rendered HTML is read
  const [host] = useState(() => document.createElement('div'));
  const started = useRef(false);
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const html = host.innerHTML;
    void printHtml(html, title).catch(() => undefined).finally(() => done.current());
  }, [host, title]);
  return createPortal(children, host);
}

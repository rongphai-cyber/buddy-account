import { pdfItemsToRows, type PdfTableResult, type PdfTextItem } from '@buddy/core';

/**
 * อ่าน Bank statement แบบ PDF ในเครื่องผู้ใช้ (pdfjs) → ตาราง — ไม่ส่งแฟ้ม PDF ออกจากเครื่อง ไม่ใช้ AI
 * แฟ้มล็อกรหัสผ่าน (ใบแจ้งยอดทางอีเมลมักล็อก) → ผู้ใช้พิมพ์รหัสผ่านในหน้าต่างนำเข้า (ไม่เก็บ ไม่ส่งไป server)
 */
export class PdfPasswordError extends Error {
  constructor(public wrong: boolean) { super(wrong ? 'รหัสผ่าน PDF ไม่ถูกต้อง — พิมพ์ใหม่' : 'แฟ้ม PDF นี้ล็อกรหัสผ่าน — พิมพ์รหัสผ่านของแฟ้ม'); }
}

export async function readStatementPdf(file: File, password?: string): Promise<PdfTableResult & { pages: number }> {
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
  let doc;
  try {
    doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), ...(password ? { password } : {}) }).promise;
  } catch (e) {
    const x = e as { name?: string; code?: number };
    if (x?.name === 'PasswordException') throw new PdfPasswordError(x.code === 2);
    throw new Error('เปิดแฟ้ม PDF ไม่ได้ (แฟ้มเสียหาย หรือไม่ใช่ PDF) — ดาวน์โหลดใบแจ้งยอดจากธนาคารใหม่');
  }
  try {
    const items: PdfTextItem[] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const vp = page.getViewport({ scale: 1 });
      const tc = await page.getTextContent();
      for (const it of tc.items) {
        if (!('str' in it) || !it.str) continue;
        const [, , , d, e, f] = it.transform as number[];
        const h = it.height || Math.abs(d ?? 0) || 8;
        // y ของ pdf นับจากล่าง (เส้นฐานตัวอักษร) → นับจากบนลงล่าง ให้เป็นขอบบนของตัวอักษร
        items.push({ page: n, str: it.str, x: e ?? 0, y: vp.height - (f ?? 0) - h, w: it.width, h });
      }
      page.cleanup();
    }
    return { ...pdfItemsToRows(items), pages: doc.numPages };
  } finally { void doc.destroy(); }
}

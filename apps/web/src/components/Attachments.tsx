import { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { formatDate } from '@buddy/core';
import { api } from '../api';
import { Confirm, toast, toastError, useYearSystem } from '../ui';

/**
 * แท็บ "ไฟล์แนบ" ของทุกหน้าเอกสาร (เจ้าของ 08/12/2569 · HANDOFF 272)
 * แนบได้หลังบันทึกเอกสาร · บันทึกทันที · รูปย่อ/บีบอัดก่อนส่ง (ด้านยาว ≤ 2000 px, JPEG) · PDF Excel Word CSV ส่งตามเดิม (เซิร์ฟเวอร์บีบต่อถ้าได้)
 * ไม่เกิน 10 MB ต่อไฟล์ สูงสุด 10 ไฟล์ · เอกสารที่ยกเลิกแล้ว ดูได้อย่างเดียว
 */
export type AttachKind = 'doc' | 'journal' | 'filing';
type Row = { id: string; line_no: number; name: string; mime: string; original_bytes: number; bytes: number; created_at: string; created_by_name: string | null };
type List = { rows: Row[]; doc_no: string; cancelled: boolean; max_files: number; max_bytes: number };

const EXT_MIME: Record<string, string> = {
  pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', xls: 'application/vnd.ms-excel',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', doc: 'application/msword', csv: 'text/csv',
};
const ACCEPT = Object.keys(EXT_MIME).map((x) => '.' + x).join(',');
const MAX_SIDE = 2000;
const READ_FAIL = 'อ่านไฟล์ไม่ได้ — เลือกไฟล์ใหม่';
const extOf = (name: string) => (/\.([a-z0-9]+)$/i.exec(name)?.[1] ?? '').toLowerCase();
const icon = (mime: string) => (mime === 'application/pdf' ? '📄' : mime.startsWith('image/') ? '🖼️' : mime.includes('sheet') || mime.includes('excel') || mime === 'text/csv' ? '📊' : '📝');
export const sizeText = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1).replace(/\.0$/, "")} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

const keyOf = (kind: AttachKind, id: string) => ['attachments', kind, id];
const urlOf = (kind: AttachKind, id: string) => `/api/v1/attachments/${kind}/${id}`;

/** จำนวนไฟล์แนบ สำหรับตัวเลขบนแท็บ */
export function useAttachTab(kind: AttachKind, id: string | null | undefined) {
  const q = useQuery({ queryKey: keyOf(kind, id ?? ''), queryFn: () => api.get<List>(urlOf(kind, id!)), enabled: !!id });
  return { key: 'files', label: '📎 ไฟล์แนบ', badge: q.data?.rows.length || undefined };
}

/** รูป → ย่อด้านยาวไม่เกิน 2000 px เป็น JPEG (พื้นขาว) · ใช้ไฟล์เดิมถ้าย่อแล้วไม่เล็กลง */
export async function shrinkImage(file: File): Promise<{ blob: Blob; name: string; mime: string }> {
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    const g = c.getContext('2d')!;
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    g.drawImage(bmp, 0, 0, c.width, c.height);
    const out = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/jpeg', 0.82));
    if (out && out.size < file.size) return { blob: out, name: file.name.replace(/\.[a-z0-9]+$/i, '') + '.jpg', mime: 'image/jpeg' };
  } catch { /* อ่านรูปไม่ได้ → ส่งไฟล์เดิม */ }
  return { blob: file, name: file.name, mime: EXT_MIME[extOf(file.name)] ?? file.type };
}

export const base64Of = (b: Blob) => new Promise<string>((ok, bad) => {
  const r = new FileReader();
  r.onload = () => ok(String(r.result).replace(/^data:[^,]*,/, ''));
  r.onerror = () => bad(new Error(READ_FAIL));
  r.readAsDataURL(b);
});

export function AttachmentsTab({ kind, id }: { kind: AttachKind; id: string | null | undefined }) {
  const ys = useYearSystem();
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [drop, setDrop] = useState(false);
  const [del, setDel] = useState<Row | null>(null);
  const q = useQuery({ queryKey: keyOf(kind, id ?? ''), queryFn: () => api.get<List>(urlOf(kind, id!)), enabled: !!id });

  if (!id) return <div className="box muted" data-testid="attach-unsaved">📎 บันทึกเอกสารก่อน (F9) แล้วจึงแนบไฟล์ได้ — ไฟล์แนบบันทึกทันทีที่เลือก ไม่ต้องกดบันทึกซ้ำ</div>;
  const L = q.data;
  const maxBytes = L?.max_bytes ?? 10 * 1024 * 1024, maxFiles = L?.max_files ?? 10;
  const used = L?.rows.length ?? 0;
  const canAdd = !!L && !L.cancelled && used < maxFiles;

  const add = async (files: File[]) => {
    if (!L || !files.length) return;
    let n = used;
    for (const f of files) {
      if (n >= maxFiles) { toast(`แนบได้สูงสุด ${maxFiles} ไฟล์ต่อเอกสาร — ${f.name} ไม่ได้แนบ (รวมหลายหน้าเป็น PDF ไฟล์เดียว หรือลบไฟล์เดิมก่อน)`, 'warn'); break; }
      if (!EXT_MIME[extOf(f.name)]) { toast(`${f.name}: แนบได้เฉพาะ PDF รูป (JPG PNG WEBP) Excel Word หรือ CSV`, 'bad'); continue; }
      setBusy(f.name);
      try {
        const it = EXT_MIME[extOf(f.name)]!.startsWith('image/') ? await shrinkImage(f) : { blob: f as Blob, name: f.name, mime: EXT_MIME[extOf(f.name)]! };
        if (it.blob.size > maxBytes) { toast(`${f.name} ใหญ่ ${sizeText(it.blob.size)} เกิน ${sizeText(maxBytes)} — ย่อหรือแบ่งไฟล์ก่อนแนบ`, 'bad'); continue; }
        await api.post(urlOf(kind, id), { name: it.name, mime: it.mime, data: await base64Of(it.blob), original_bytes: f.size });
        n++;
      } catch (e) { toastError(e); } finally { setBusy(null); }
    }
    await qc.invalidateQueries({ queryKey: keyOf(kind, id) });
  };

  const total = L?.rows.reduce((s, r) => s + r.bytes, 0) ?? 0;
  return (
    <div className="attach" data-testid="attachments">
      {L && !L.cancelled && (
        <div className={'attach-drop' + (drop ? ' on' : '')} data-testid="attach-drop"
          onDragOver={(e) => { e.preventDefault(); setDrop(true); }} onDragLeave={() => setDrop(false)}
          onDrop={(e) => { e.preventDefault(); setDrop(false); if (canAdd) void add([...e.dataTransfer.files]); }}>
          <button type="button" className="primary" disabled={!canAdd || !!busy} onClick={() => input.current?.click()} data-testid="attach-add">＋ เลือกไฟล์แนบ</button>
          <span className="muted"> หรือลากไฟล์มาวางที่นี่</span>
          {busy && <span className="attach-busy"> ⏳ กำลังส่ง {busy} …</span>}
          <input ref={input} type="file" multiple accept={ACCEPT} hidden data-testid="attach-input"
            onChange={(e) => { const fs = [...(e.target.files ?? [])]; e.target.value = ''; void add(fs); }} />
        </div>
      )}
      {L?.cancelled && <p className="muted">เอกสารยกเลิกแล้ว — เปิดดูไฟล์แนบได้ แต่เพิ่ม/ลบไม่ได้</p>}
      {q.isError && <p className="error">{(q.error as Error).message}</p>}
      {L && (L.rows.length ? (
        <div className="table-wrap"><table className="grid">
          <thead><tr><th style={{ width: 36 }}>#</th><th>ชื่อไฟล์</th><th className="r">ขนาดเดิม</th><th className="r">เก็บจริง</th><th>ผู้แนบ</th><th>วันที่</th><th style={{ width: 120 }} /></tr></thead>
          <tbody>{L.rows.map((r, i) => (
            <tr key={r.id} className="row-open" onClick={() => window.open(`${urlOf(kind, id)}/${r.id}`, '_blank', 'noopener')}>
              <td>{i + 1}</td>
              <td><a href={`${urlOf(kind, id)}/${r.id}`} target="_blank" rel="noopener" onClick={(e) => e.stopPropagation()}>{icon(r.mime)} {r.name}</a></td>
              <td className="r">{sizeText(r.original_bytes)}</td>
              <td className="r">{sizeText(r.bytes)}</td>
              <td>{r.created_by_name ?? ''}</td>
              <td>{formatDate(r.created_at.slice(0, 10), ys)}</td>
              <td className="r" onClick={(e) => e.stopPropagation()}>
                <a className="icon-btn" href={`${urlOf(kind, id)}/${r.id}?download=1`} title="ดาวน์โหลด" aria-label={`ดาวน์โหลด ${r.name}`}>⬇</a>
                {!L.cancelled && <button type="button" className="icon-btn" title="ลบไฟล์" aria-label={`ลบ ${r.name}`} onClick={() => setDel(r)}>🗑</button>}
              </td>
            </tr>))}
          </tbody>
        </table></div>
      ) : <p className="muted">ยังไม่มีไฟล์แนบ</p>)}
      <p className="small muted attach-rule">รับไฟล์ PDF รูป (JPG PNG WEBP) Excel Word CSV · ไม่เกิน {sizeText(maxBytes)} ต่อไฟล์ · สูงสุด {maxFiles} ไฟล์ต่อเอกสาร · รูปย่อและบีบอัดให้อัตโนมัติ
        {L ? ` · ใช้แล้ว ${used}/${maxFiles} ไฟล์ รวม ${sizeText(total)}` : ''}</p>
      {del && <Confirm title="ลบไฟล์แนบ" danger okText="ลบไฟล์" text={`ลบ ${del.name} ออกจาก ${L?.doc_no ?? 'เอกสาร'}? ลบแล้วนำกลับไม่ได้`} onClose={() => setDel(null)}
        onOk={async () => { const r = del; setDel(null); try { await api.del(`${urlOf(kind, id)}/${r.id}`); toast(`ลบ ${r.name} แล้ว`); } catch (e) { toastError(e); } await qc.invalidateQueries({ queryKey: keyOf(kind, id) }); }} />}
    </div>
  );
}

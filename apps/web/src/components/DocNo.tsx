import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { checkDocNoFormat, docNoPatternPreview, formatDate, formatDocNo, todayIso } from '@buddy/core';
import { advanceFrom, Field, toast, useYearSystem } from '../ui';
import { api } from '../api';

/**
 * ช่องเลขที่เอกสาร (ข้อกำหนดเจ้าของ 30/10/2569) — ใช้กับทุกหน้าจอเอกสารที่บันทึก
 * เอกสารใหม่: แสดงตัวนำหน้าตามประเภทเอกสารไว้ให้ คีย์เลขต่อเองได้ · ไม่คีย์แล้ว Enter/คลิกผ่าน = ช่องแสดงเลขอัตโนมัติที่จะได้ + กล่องแจ้งติดช่อง
 * value = เลขที่ส่งให้เซิร์ฟเวอร์ (null = ออกเลขอัตโนมัติตอนบันทึก) · เอกสารที่บันทึกแล้วแสดงเลขเดิม แก้ไม่ได้
 */
/** เลขที่ที่คีย์ต้องขึ้นต้นด้วยตัวนำหน้า: ตัดส่วนที่ตรงตัวนำหน้า (แม้พิมพ์ไม่ครบ) แล้วเติมตัวนำหน้าเต็มกลับ */
export function withPrefix(prefix: string, raw: string) {
  const v = raw.replace(/\s/g, '');
  let k = 0;
  while (k < prefix.length && k < v.length && v[k]!.toUpperCase() === prefix[k]!.toUpperCase()) k++;
  return prefix + v.slice(k);
}

export function useDocNo(type: { code: string; next_no?: string | number | null; no_format?: string | null } | undefined, saved: string | null | undefined, opts: { disabled?: boolean; resetKey?: unknown; label?: string; date?: string | null } = {}) {
  const [txt, setTxt] = useState('');
  /** ผ่านช่องไปโดยไม่คีย์ → แสดงเลขอัตโนมัติในช่อง */
  const [shown, setShown] = useState(false);
  /** เลขที่ที่คีย์เองซ้ำกับเอกสารอื่น — แจ้งตอนออกจากช่อง (เจ้าของ 08/12/2569: ไม่ต้องรอกดบันทึก) */
  const [dup, setDup] = useState<string | null>(null);
  /** เลขที่ที่ตรวจแล้วว่าไม่ซ้ำ (Enter ผ่านได้) · เลขที่ในช่องตอนนี้ (ใช้ตอนผลตรวจกลับมา) */
  const okNo = useRef('');
  const cur = useRef('');
  const ys = useYearSystem();
  const prefix = type?.code ?? '';
  useEffect(() => { setTxt(''); setShown(false); setDup(null); }, [prefix, opts.resetKey]);
  const typed = txt.trim();
  cur.current = typed;
  const auto = !typed || typed.toUpperCase() === prefix.toUpperCase();
  // รูปแบบเลขที่ของกิจการ (เจ้าของ 08/12/2569): แสดงเลขตามรูปแบบ ส่วนลำดับเป็น x — ออกเลขจริงตอนบันทึกตามวันที่เอกสาร
  // ตัวอย่างตามวันที่เอกสารที่คีย์ ไม่ใช่วันนี้ (เจ้าของ 08/12/2569 "คีย์ใบรับชำระย้อนหลัง ทำให้ Auto เป็นแค่ของปัจจุบัน")
  /** ตรวจเลขซ้ำ: ซ้ำ = แจ้งติดช่อง + ให้เคอร์เซอร์อยู่ช่องเลขที่จนกว่าจะแก้ (เจ้าของ 08/12/2569: Enter ห้ามผ่านไปช่องอื่น) */
  const check = (el: HTMLInputElement, no: string, onFree?: () => void) => {
    void api.get<{ used: { doc_no: string; doc_date: string } | null }>('/api/v1/doc-no/check', { no }).then((r) => {
      if (cur.current !== no) return;
      if (!r.used) { okNo.current = no; onFree?.(); return; }
      const msg = `เลขที่ ${r.used.doc_no} มีอยู่แล้ว (ลงวันที่ ${formatDate(r.used.doc_date, ys)}) — เปลี่ยนเลขที่ หรือลบให้เหลือ ${prefix} เพื่อใช้เลขอัตโนมัติ`;
      setDup(msg); toast(msg, 'bad', el);
      if (el.isConnected && document.activeElement !== el) el.focus();
    }).catch(() => onFree?.());
  };
  const fmt = type?.no_format?.trim() && !checkDocNoFormat(prefix, type.no_format) ? type.no_format : '';
  // เลขถัดไปจริงจากเซิร์ฟเวอร์ (นับเลขที่คีย์เองด้วย — เจ้าของ 08/12/2569 "คีย์เอง 001 2 3 แล้ว Enter ให้ Auto ต้องได้ 004") · ยังไม่ได้ผล = รูปแบบ xxx
  const onDate = opts.date || todayIso();
  const nx = useQuery({ enabled: !!fmt && !saved && !opts.disabled, queryKey: ['doc-no-next', prefix, onDate, opts.resetKey], staleTime: 0,
    queryFn: () => api.get<{ no: string | null; after: { doc_no: string; doc_date: string; cancelled: boolean } | null }>('/api/v1/doc-no/next', { code: prefix, date: onDate }) });
  /** เลขถัดไปต่อจากใบไหน — ให้เห็นที่มา (เจ้าของ 08/12/2569 เดือน 11 ขึ้น 010) · ยกเลิกแล้วยังกันเลข */
  const after = fmt && nx.data?.after ? ` · ต่อจาก ${nx.data.after.doc_no} (${formatDate(nx.data.after.doc_date, ys)}${nx.data.after.cancelled ? ' · ยกเลิกแล้ว' : ''})` : fmt && nx.data && !nx.data.after ? ' · เลขแรกของรอบนี้' : '';
  const preview = prefix && fmt ? (nx.data?.no ?? docNoPatternPreview(prefix, fmt, onDate)) : prefix && type?.next_no != null ? formatDocNo(prefix, String(type.next_no)) : '';
  const field = (
    <Field label={opts.label ?? 'เลขที่เอกสาร'} error={!saved && !auto ? dup ?? undefined : undefined} hint={saved ? undefined : auto ? `เว้นไว้ = เลขอัตโนมัติ ${preview}${after}`.trim() : `คีย์เลขเอง — ขึ้นต้นด้วย ${prefix} เสมอ ห้ามซ้ำกับเอกสารอื่น`}>
      <input className={'mono' + (shown && auto && !saved ? ' auto-no' : '')} value={saved ?? (shown && auto && preview ? preview : txt || prefix)} disabled={!!saved || opts.disabled} maxLength={30} aria-label={opts.label ?? 'เลขที่เอกสาร'}
        placeholder={preview} onChange={(e) => { setShown(false); setDup(null); setTxt(withPrefix(prefix, e.target.value)); }}
        onKeyDown={(e) => {
          // ลบตัวนำหน้าไม่ได้: Backspace/Delete ที่ตัวนำหน้า = ไม่ทำอะไร
          const el = e.currentTarget, a = el.selectionStart ?? 0, b = el.selectionEnd ?? 0;
          if (prefix && a === b && ((e.key === 'Backspace' && a <= prefix.length) || (e.key === 'Delete' && a < prefix.length))) { e.preventDefault(); toast(`ตัวนำหน้า ${prefix} ลบไม่ได้ — เลขที่เอกสารต้องขึ้นต้นด้วยตัวนำหน้าของประเภทเอกสาร`, 'warn', el); }
          else if (e.key === 'Enter' && !e.ctrlKey && !e.altKey && !e.metaKey && !saved && !opts.disabled && !auto && okNo.current !== typed) {
            // เลขที่คีย์เอง: ตรวจซ้ำก่อนไปช่องถัดไป — ซ้ำ = ค้างที่ช่องนี้
            e.preventDefault();
            if (dup) toast(dup, 'bad', el);
            else check(el, typed, () => advanceFrom(el, 0));
          }
          else if (prefix && (e.key === 'Home' || (e.key === 'ArrowLeft' && a <= prefix.length && a === b))) { e.preventDefault(); el.setSelectionRange(prefix.length, prefix.length); }
        }}
        onFocus={(e) => { setShown(false); const el = e.currentTarget; setTimeout(() => { const n = el.value.length; el.setSelectionRange(n, n); }, 0); }}
        onBlur={(e) => { if (!saved && !opts.disabled && auto) { setShown(true); if (fmt) void nx.refetch(); toast(`ไม่ได้คีย์เลขที่เอง — ใช้เลขที่อัตโนมัติ ${preview}${after} (ออกเลขจริงตอนบันทึก · ต้องการเลขเองให้คลิกช่องแล้วพิมพ์)`, 'warn', e.currentTarget); }
          else if (!saved && !opts.disabled && typed && okNo.current !== typed) {
            // Tab/คลิกช่องอื่น: ตรวจซ้ำ — ซ้ำ = ดึงเคอร์เซอร์กลับมาช่องเลขที่
            const el = e.currentTarget;
            if (dup) { toast(dup, 'bad', el); setTimeout(() => { if (el.isConnected) el.focus(); }, 0); }
            else check(el, typed);
          } }} />
    </Field>
  );
  return { field, value: saved ? null : auto ? null : typed, reset: () => setTxt('') };
}

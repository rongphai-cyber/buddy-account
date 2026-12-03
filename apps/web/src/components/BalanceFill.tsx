import { useRef, type FocusEvent, type KeyboardEvent, type RefObject } from 'react';
import { autoBalanceFor, balancingAmount } from '@buddy/core';
import { toast, useHotkeys } from '../ui';

/**
 * ยอดที่ทำให้ดุล เติมให้เอง / กด F2 — ทุกตารางเดบิต/เครดิต (เจ้าของ 03/12/2569 · docs/18 ข้อ 3)
 * "กรณีคีย์เลขที่ข้อมูล จะใส่จำนวนเงินถ้าต้องการให้แถวนั้นมีแสดงยอดดุล อยู่ฝั่งใดฝั่งหนึ่ง ให้ Auto หรือ กด F2"
 *
 * - เคอร์เซอร์มาถึงช่องเงินของบรรทัดด้วย Enter/Tab (จากบัญชี แผนก คำอธิบาย) · บรรทัดมีบัญชีแต่ยังไม่มียอด · ใบยังไม่ดุล
 *   → ใส่ส่วนต่างที่ฝั่งที่ทำให้ดุล เคอร์เซอร์ไปช่องนั้น เลือกข้อความไว้ (พิมพ์ทับได้ · Enter รับ) · ไม่ทับยอดที่คีย์ไว้
 * - F2 ที่ช่องใดก็ได้ของบรรทัด → ใส่ส่วนต่าง (ไม่นับยอดเดิมของบรรทัดนี้) ฝั่งที่ถูก แทนยอดเดิมของบรรทัด
 * เงินคำนวณด้วย Decimal ใน packages/core (balancingAmount / autoBalanceFor)
 *
 * ตาราง: แถว <tr data-k={key}> · ช่องเงิน data-side="debit" / "credit" (ตารางที่มีช่องเดียว + ฝั่ง: data-side="amount")
 */
export interface BalanceRow {
  key: string | number; account_id: string | null; debit: string; credit: string;
  /** ตารางที่เลือกฝั่ง Dr/Cr เองก่อนช่องเงิน (ต้นแบบวิธีการบันทึก): เติมให้เองเฉพาะเมื่อฝั่งที่ดุลตรงกับที่เลือก — ไม่กลับฝั่งที่ผู้ใช้เลือก (F2 กลับได้) */
  side?: 'debit' | 'credit';
}

export function useBalanceFill(o: { gridRef: RefObject<HTMLElement | null>; rows: BalanceRow[]; enabled: boolean; /** false = F2 only (e.g. opening balances, keyed account by account, out of balance until the last row) */ auto?: boolean; apply: (key: string, side: 'debit' | 'credit', amount: string) => void }) {
  // เคอร์เซอร์มาถึงช่องด้วย Enter/Tab ในจังหวะกดแป้นนั้นเอง (ไม่ใช่คลิกเมาส์ หรือคลิกตามหลังกดแป้น)
  const byKey = useRef(false);
  const rowIndexOf = (el: Element | null) => {
    const tr = el?.closest<HTMLElement>('tr[data-k]');
    if (!tr || !o.gridRef.current?.contains(tr)) return -1;
    return o.rows.findIndex((r) => String(r.key) === tr.dataset.k);
  };
  const fill = (i: number, r: NonNullable<ReturnType<typeof balancingAmount>>) => {
    const key = String(o.rows[i]!.key);
    o.apply(key, r.side, r.amount.toFixed(2));
    // ไปช่องฝั่งที่ใส่ยอด (ช่องเงินเลือกข้อความเอง เมื่อค่าเปลี่ยนขณะอยู่ในช่อง — MoneyInput)
    setTimeout(() => {
      const tr = o.gridRef.current?.querySelector(`tr[data-k="${key}"]`);
      const el = tr?.querySelector<HTMLInputElement>(`[data-side="${r.side}"]`) ?? tr?.querySelector<HTMLInputElement>('[data-side="amount"]');
      if (el && document.activeElement !== el) el.focus();
    }, 0);
  };
  useHotkeys({
    F2: o.enabled ? () => {
      const i = rowIndexOf(document.activeElement);
      if (i < 0) { toast('วางเคอร์เซอร์ที่บรรทัดที่ต้องการก่อน แล้วกด F2 — ระบบใส่ยอดส่วนต่างให้ดุล', 'warn'); return; }
      const r = balancingAmount(o.rows, i);
      if (!r) { toast('บรรทัดอื่นดุลกันแล้ว — ไม่มียอดส่วนต่างให้ใส่', 'warn', document.activeElement); return; }
      fill(i, r);
    } : undefined,
  });
  return {
    /** ใส่ที่กรอบตาราง: จำว่าเคอร์เซอร์มาด้วยแป้นพิมพ์ (Enter/Tab) — คลิกเมาส์ที่ช่องเงินไม่เติมให้ */
    onKeyDownCapture: (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === 'Tab') { byKey.current = true; setTimeout(() => { byKey.current = false; }, 0); } },
    onFocusCapture: (e: FocusEvent) => {
      if (!o.enabled || o.auto === false || !byKey.current) return;
      const t = e.target as HTMLElement;
      if (!t.matches('[data-side]')) return;
      const i = rowIndexOf(t);
      if (i < 0) return;
      const r = autoBalanceFor(o.rows, i);
      if (!r || (o.rows[i]!.side && o.rows[i]!.side !== r.side)) return;
      byKey.current = false;
      fill(i, r);
    },
  };
}

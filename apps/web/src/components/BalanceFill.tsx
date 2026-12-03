import type { RefObject } from 'react';
import { balancingAmount } from '@buddy/core';
import { toast, useHotkeys } from '../ui';

/**
 * ยอดที่ทำให้ดุล กด F2 — ทุกตารางเดบิต/เครดิต (เจ้าของ 03/12/2569 · docs/18 ข้อ 3)
 * ไม่เติมให้เองเมื่อเคอร์เซอร์มาถึงช่องเงิน (เจ้าของ 04/12/2569: "ยังคีย์ไม่หมด จะมีคีย์อีกหลายบรรทัด" — ยกเลิกการเติมอัตโนมัติ)
 * - F2 ที่ช่องใดก็ได้ของบรรทัด → ใส่ส่วนต่าง (ไม่นับยอดเดิมของบรรทัดนี้) ฝั่งที่ทำให้ดุล แทนยอดเดิมของบรรทัด
 * เงินคำนวณด้วย Decimal ใน packages/core (balancingAmount)
 *
 * ตาราง: แถว <tr data-k={key}> · ช่องเงิน data-side="debit" / "credit" (ตารางที่มีช่องเดียว + ฝั่ง: data-side="amount")
 */
export interface BalanceRow {
  key: string | number; account_id: string | null; debit: string; credit: string;
}

export function useBalanceFill(o: { gridRef: RefObject<HTMLElement | null>; rows: BalanceRow[]; enabled: boolean; apply: (key: string, side: 'debit' | 'credit', amount: string) => void }) {
  const rowIndexOf = (el: Element | null) => {
    const tr = el?.closest<HTMLElement>('tr[data-k]');
    if (!tr || !o.gridRef.current?.contains(tr)) return -1;
    return o.rows.findIndex((r) => String(r.key) === tr.dataset.k);
  };
  useHotkeys({
    F2: o.enabled ? () => {
      const i = rowIndexOf(document.activeElement);
      if (i < 0) { toast('วางเคอร์เซอร์ที่บรรทัดที่ต้องการก่อน แล้วกด F2 — ระบบใส่ยอดส่วนต่างให้ดุล', 'warn'); return; }
      const r = balancingAmount(o.rows, i);
      if (!r) { toast('บรรทัดอื่นดุลกันแล้ว — ไม่มียอดส่วนต่างให้ใส่', 'warn', document.activeElement); return; }
      const key = String(o.rows[i]!.key);
      o.apply(key, r.side, r.amount.toFixed(2));
      // ไปช่องฝั่งที่ใส่ยอด (ช่องเงินเลือกข้อความเอง เมื่อค่าเปลี่ยนขณะอยู่ในช่อง — MoneyInput)
      setTimeout(() => {
        const tr = o.gridRef.current?.querySelector(`tr[data-k="${key}"]`);
        const el = tr?.querySelector<HTMLInputElement>(`[data-side="${r.side}"]`) ?? tr?.querySelector<HTMLInputElement>('[data-side="amount"]');
        if (el && document.activeElement !== el) el.focus();
      }, 0);
    } : undefined,
  });
}

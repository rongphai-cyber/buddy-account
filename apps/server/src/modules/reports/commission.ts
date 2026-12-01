import { sql } from 'kysely';
import { d, sum, SALESPERSON_KIND, TRADE_KINDS, type ReportColumn, type ReportRow } from '@buddy/core';
import { defineReport } from './index.js';
import { outstanding } from '../commission.js';

/**
 * รายงานค่าคอมมิชชั่น (HANDOFF 230): 7.7 ตามพนักงานขาย (จากรอบที่บันทึกแล้ว ตามวันที่ตั้งค้างจ่าย) · 7.8 ค้างจ่าย ณ วันที่ (คำนวณสด)
 */
const ROUTE: Record<string, string> = Object.fromEntries(TRADE_KINDS.map((k) => [k.cls, k.route]));
const KIND_TH: Record<string, string> = { I: 'ตามบิล', S: 'รับชำระ', D: 'มัดจำ' };

export function commissionReports() {
  defineReport('7.7', async (db, a, p) => {
    const detail = p.bool('detail');
    const rows = (await sql<{ run_id: string; doc_no: string; accrual_date: string; date_from: string; date_to: string; code: string; name: string; base_total: string; commission: string; carry_in: string; accrued: string; carry_out: string; rp_id: string }>`
      SELECT r.id AS run_id, r.doc_no, r.accrual_date, r.date_from, r.date_to, s.code, s.name, rp.base_total, rp.commission, rp.carry_in, rp.accrued, rp.carry_out, rp.id AS rp_id
        FROM doc_commission_run_person rp JOIN doc_commission_run r ON r.id = rp.run_id JOIN md_salesperson s ON s.id = rp.salesperson_id
       WHERE rp.company_id = ${a.companyId} AND rp.deleted_at IS NULL AND r.deleted_at IS NULL AND r.status = 'N'
         ${p.dateRange('date', sql`r.accrual_date`)} ${p.range('salesperson', sql`s.code`)}
       ORDER BY s.code, r.accrual_date, r.doc_no`.execute(db)).rows;
    const lines = detail && rows.length ? (await sql<{ run_person_id: string; source_kind: string; doc_no: string; doc_class: string; header_id: string; payment_no: string | null; event_date: string; customer_code: string | null; item_code: string | null; sales_amount: string; base_amount: string; rate: string | null; rate_source: string | null; commission: string }>`
      SELECT cl.run_person_id, cl.source_kind, h.doc_no, h.doc_class, cl.header_id, p.doc_no AS payment_no, cl.event_date, c.code AS customer_code, i.code AS item_code, cl.sales_amount, cl.base_amount, cl.rate, cl.rate_source, cl.commission
        FROM doc_commission_line cl JOIN doc_header h ON h.id = cl.header_id LEFT JOIN doc_header p ON p.id = cl.payment_header_id LEFT JOIN md_customer c ON c.id = cl.customer_id LEFT JOIN md_item i ON i.id = cl.item_id
       WHERE cl.company_id = ${a.companyId} AND cl.deleted_at IS NULL AND cl.run_person_id IN (${sql.join(rows.map((r) => r.rp_id))}) ORDER BY cl.event_date, h.doc_no`.execute(db)).rows : [];
    const out: ReportRow[] = [];
    const groups = [...new Set(rows.map((r) => `${r.code}|${r.name}`))];
    for (const g of groups) {
      const mine = rows.filter((r) => `${r.code}|${r.name}` === g);
      const [code, name] = g.split('|');
      out.push({ t: 'group', c: { date: code ?? '', no: name ?? '' } });
      for (const r of mine) {
        out.push({ c: { date: String(r.accrual_date).slice(0, 10), no: r.doc_no, period: `${p.fd(String(r.date_from).slice(0, 10))} – ${p.fd(String(r.date_to).slice(0, 10))}`, base: r.base_total, commission: r.commission, carry_in: r.carry_in, accrued: r.accrued, carry_out: r.carry_out }, link: `/sa/commissions/${r.run_id}` });
        for (const l of lines.filter((x) => x.run_person_id === r.rp_id))
          out.push({ t: 'detail', c: { date: String(l.event_date).slice(0, 10), no: l.payment_no ?? l.doc_no, period: `${KIND_TH[l.source_kind] ?? ''} ${l.doc_no} ${l.customer_code ?? ''} ${l.item_code ?? ''}`.trim(), base: l.base_amount, commission: l.commission, carry_in: l.rate_source ? `${l.rate ?? ''} (${l.rate_source})` : l.rate }, link: ROUTE[l.doc_class] ? `${ROUTE[l.doc_class]}/${l.header_id}` : null });
      }
      out.push({ t: 'sub', c: { period: `รวม ${code}`, commission: sum(mine.map((r) => r.commission)).toFixed(2), accrued: sum(mine.map((r) => r.accrued)).toFixed(2) } });
    }
    out.push({ t: 'total', c: { period: `รวมทั้งสิ้น ${groups.length} คน`, commission: sum(rows.map((r) => r.commission)).toFixed(2), accrued: sum(rows.map((r) => r.accrued)).toFixed(2) } });
    return { subtitle: p.describe({ date: 'วันที่ตั้งค้างจ่าย', salesperson: 'พนักงานขาย' }) || 'ทั้งหมด', rows: out, columns: [
      { key: 'date', label: 'วันที่', kind: 'date', width: 95 }, { key: 'no', label: 'เลขที่', kind: 'mono', width: 120 }, { key: 'period', label: 'งวด / รายการ' },
      { key: 'base', label: 'ฐานที่คิด', kind: 'qty', width: 120 }, { key: 'commission', label: 'ค่าคอมฯ', kind: 'money', width: 110 }, { key: 'carry_in', label: 'ยอดยกมา / อัตรา', width: 130 },
      { key: 'accrued', label: 'ตั้งค้างจ่าย', kind: 'money', width: 110 }, { key: 'carry_out', label: 'ยกไป', kind: 'money', width: 100 },
    ] as ReportColumn[] };
  });

  defineReport('7.8', async (db, a, p) => {
    const asOf = p.asOf();
    const f = p.str('salesperson_from'), t = p.str('salesperson_to');
    const rows = (await outstanding(db, a.companyId, asOf)).filter((r) => (!f || r.code >= f) && (!t || r.code <= t));
    const out: ReportRow[] = rows.map((r) => ({ c: { code: r.code, name: r.name, kind: SALESPERSON_KIND[r.salesperson_kind as 'E'] ?? '', accrued: r.accrued, paid_payroll: r.paid_payroll, paid_voucher: r.paid_voucher, outstanding: r.outstanding }, bad: d(r.outstanding).lt(0) }));
    out.push({ t: 'total', c: { name: `รวม ${rows.length} คน`, accrued: sum(rows.map((r) => r.accrued)).toFixed(2), paid_payroll: sum(rows.map((r) => r.paid_payroll)).toFixed(2), paid_voucher: sum(rows.map((r) => r.paid_voucher)).toFixed(2), outstanding: sum(rows.map((r) => r.outstanding)).toFixed(2) } });
    return { subtitle: `ณ วันที่ ${p.fd(asOf)}`, rows: out, columns: [
      { key: 'code', label: 'รหัส', kind: 'mono', width: 100 }, { key: 'name', label: 'ชื่อพนักงานขาย' }, { key: 'kind', label: 'ประเภท', width: 170 },
      { key: 'accrued', label: 'ตั้งค้างจ่าย', kind: 'money', width: 120 }, { key: 'paid_payroll', label: 'จ่ายผ่านเงินเดือน', kind: 'money', width: 120 },
      { key: 'paid_voucher', label: 'จ่ายด้วยใบสำคัญจ่าย', kind: 'money', width: 130 }, { key: 'outstanding', label: 'ค้างจ่าย', kind: 'money', width: 120 },
    ] as ReportColumn[] };
  });
}

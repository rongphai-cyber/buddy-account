import { sql } from 'kysely';
import { balancesAfter, chargeDeducted, d, paidByLines, summarizePaidBy, type Decimal, type PaidByLine, type ReportColumn, type ReportRow, type ReportSubTable } from '@buddy/core';
import type { Db } from '../../db.js';
import type { Ctx, P } from './index.js';
import { SETTLED_DATE, SETTLED_FROM, SETTLED_KEY, SETTLED_LIVE, settledBefore } from './settled.js';

/**
 * รายละเอียดรายงานรับชำระหนี้ 1.9 / จ่ายชำระหนี้ 2.9 (HANDOFF 217 — เจ้าของ 30/11/2569)
 *  ตัดหนี้: บิลแต่ละใบ ยอดตามใบ ชำระก่อนหน้า (ใบที่ยกเลิกไม่นับ) ตัดชำระครั้งนี้ คงค้างหลังรับ/จ่ายชำระ · หักเงินมัดจำแยกบรรทัด
 *  รับ/จ่ายชำระโดย: เงินสด โอน (บัญชีเงินฝาก) เช็ค (เลขที่ ธนาคาร วันที่) ภาษีหัก ณ ที่จ่าย ส่วนลด รายการที่แพลตฟอร์มหัก ดอกเบี้ย — รวมไม่เท่ายอด = ตัวแดง
 *  คงค้างรวมหลังรับ/จ่ายชำระของคู่ค้า ณ วันที่เอกสาร: กติกาเดียวกับ 1.A/2.A (settled.ts) — วันเดียวกันนับใบที่เลขที่ไม่เกินใบนี้
 */
export interface SettleHead { id: string; party_id: string | null; doc_no: string; doc_date: string; doc_status: string; net_amount: string }
type Side = { ar: boolean; col: ReturnType<typeof sql>; module: string; classes: string[]; minus: string };
const sideOf = (ar: boolean): Side => (ar ? { ar, col: sql`h.customer_id`, module: 'AR', classes: ['IV', 'DR', 'CN'], minus: 'CN' } : { ar, col: sql`h.supplier_id`, module: 'AP', classes: ['RR', 'CP', 'DN'], minus: 'DN' });
const KIND: Record<string, string> = { IV: 'ใบกำกับ', DR: 'ใบเพิ่มหนี้', CN: 'ใบลดหนี้', AI: 'ใบรับมัดจำ', RR: 'ใบรับสินค้า', CP: 'ใบเพิ่มหนี้', DN: 'ใบลดหนี้', AE: 'ใบจ่ายมัดจำ' };
const by = <T extends { header_id: string }>(xs: T[]) => { const m = new Map<string, T[]>(); for (const x of xs) m.set(x.header_id, [...(m.get(x.header_id) ?? []), x]); return m; };
const m2 = (x: Decimal) => x.toFixed(2);

export async function settleDetail(db: Db, a: Ctx, p: P, ar: boolean, heads: SettleHead[], opts: { detail: boolean }) {
  const s = sideOf(ar);
  const ids = heads.map((h) => h.id);
  const live = heads.filter((h) => h.doc_status !== 'C');

  // ---- คงค้างรวมของคู่ค้าหลังแต่ละใบ (ไม่ขึ้นกับ "พิมพ์รายละเอียด")
  const bal = new Map<string, string>();
  const parties = [...new Set(live.map((h) => h.party_id).filter((x): x is string => !!x))];
  if (parties.length) {
    const docs = (await sql<{ party_id: string; doc_date: string; amount: string }>`SELECT ${s.col} AS party_id, h.doc_date, CASE WHEN h.doc_class = ${s.minus} THEN -h.net_amount ELSE h.net_amount END AS amount
        FROM doc_header h WHERE h.company_id = ${a.companyId} AND h.module = ${s.module} AND h.doc_class IN (${sql.join(s.classes)}) AND h.doc_status <> 'C' AND h.deleted_at IS NULL
         AND ${s.col} IN (${sql.join(parties)}) ${p.branch(sql`h.branch_id`)}`.execute(db)).rows;
    const setts = (await sql<{ party_id: string; inv_date: string; amount: string; date: string; key: string }>`SELECT ${s.col} AS party_id, h.doc_date AS inv_date,
          CASE WHEN h.doc_class = ${s.minus} THEN -x.amount ELSE x.amount END AS amount, ${SETTLED_DATE} AS date, ${SETTLED_KEY} AS key
        FROM ${SETTLED_FROM} JOIN doc_header h ON h.id = x.invoice_header_id
       WHERE h.company_id = ${a.companyId} AND h.module = ${s.module} AND h.doc_class IN (${sql.join(s.classes)}) AND h.doc_status <> 'C' AND h.deleted_at IS NULL
         AND ${s.col} IN (${sql.join(parties)}) AND ${SETTLED_LIVE} ${p.branch(sql`h.branch_id`)}`.execute(db)).rows;
    const D = new Map<string, typeof docs>(), S = new Map<string, typeof setts>(), H = new Map<string, SettleHead[]>();
    for (const x of docs) D.set(x.party_id, [...(D.get(x.party_id) ?? []), x]);
    for (const x of setts) S.set(x.party_id, [...(S.get(x.party_id) ?? []), x]);
    for (const h of live) if (h.party_id) H.set(h.party_id, [...(H.get(h.party_id) ?? []), h]);
    for (const [pid, hs] of H) {
      const r = balancesAfter((D.get(pid) ?? []).map((x) => ({ date: String(x.doc_date).slice(0, 10), amount: x.amount })),
        (S.get(pid) ?? []).map((x) => ({ date: String(x.date).slice(0, 10), key: x.key ?? '', invDate: String(x.inv_date).slice(0, 10), amount: x.amount })),
        hs.map((h) => ({ date: String(h.doc_date).slice(0, 10), key: h.doc_no })));
      hs.forEach((h, i) => bal.set(h.id, m2(r[i]!)));
    }
  }

  // ---- วิธีรับ/จ่ายชำระ (ใช้ทั้งรายละเอียดและสรุปท้ายรายงาน)
  const hx = ids.length ? (await sql<{ header_id: string; cash_amount: string; deposit_amount: string; wht_amount: string; wht_cert_no: string | null; cash_discount_amount: string; interest_amount: string; fx_amount: string }>`
      SELECT h.id AS header_id, h.cash_amount, h.deposit_amount, h.wht_amount, h.wht_cert_no, h.cash_discount_amount, h.interest_amount, h.fx_amount FROM doc_header h WHERE h.id IN (${sql.join(ids)}) AND h.company_id = ${a.companyId}`.execute(db)).rows : [];
  const pays = ids.length ? (await sql<{ header_id: string; amount: string; reference_no: string | null; kind: string; method: string; creates_cheque: boolean; ba_code: string | null; ba_name: string | null;
      cheque_no: string | null; cheque_date: string | null; bank_short: string | null; bank_name: string | null; cba_code: string | null; cba_name: string | null }>`
      SELECT p.header_id, p.amount, p.reference_no, m.kind, m.name_th AS method, m.creates_cheque, ba.code AS ba_code, ba.name AS ba_name, c.cheque_no, c.cheque_date, b.short_th AS bank_short, b.name_th AS bank_name,
             cba.code AS cba_code, cba.name AS cba_name
        FROM doc_payment p JOIN md_payment_method m ON m.id = p.payment_method_id LEFT JOIN md_bank_account ba ON ba.id = m.bank_account_id
        LEFT JOIN fin_cheque c ON c.id = p.cheque_id LEFT JOIN md_bank b ON b.id = c.bank_id LEFT JOIN md_bank_account cba ON cba.id = c.bank_account_id
       WHERE p.header_id IN (${sql.join(ids)}) AND p.company_id = ${a.companyId} AND p.deleted_at IS NULL ORDER BY p.header_id, p.line_no`.execute(db)).rows : [];
  const whts = ids.length && !ar ? (await sql<{ header_id: string; certificate_no: string | null }>`SELECT w.header_id, w.certificate_no FROM tax_wht_entry w
       WHERE w.header_id IN (${sql.join(ids)}) AND w.company_id = ${a.companyId} AND w.deleted_at IS NULL ORDER BY w.created_at`.execute(db)).rows : [];
  const charges = ids.length && ar ? (await sql<{ header_id: string; description: string | null; amount: string; vat_type: string; vat_amount: string; sup: string | null }>`
      SELECT g.header_id, g.description, g.amount, g.vat_type, g.vat_amount, coalesce(sp.code || ' ' || sp.name, '') AS sup FROM doc_charge g LEFT JOIN md_supplier sp ON sp.id = g.supplier_id
       WHERE g.header_id IN (${sql.join(ids)}) AND g.company_id = ${a.companyId} AND g.deleted_at IS NULL ORDER BY g.header_id, g.line_no`.execute(db)).rows : [];
  const deps = ids.length ? (await sql<{ header_id: string; doc_no: string; doc_date: string; total: string; amount: string; prior: string }>`
      SELECT k.to_header_id AS header_id, f.doc_no, f.doc_date, f.amount AS total, k.amount,
        coalesce((SELECT sum(l.amount) FROM doc_link l JOIN doc_header t ON t.id = l.to_header_id WHERE l.from_header_id = k.from_header_id AND l.link_type = 'DEPOSIT' AND l.deleted_at IS NULL
          AND t.doc_status <> 'C' AND t.deleted_at IS NULL AND (t.doc_date, (t.doc_no COLLATE "C")) < (rc.doc_date, (rc.doc_no COLLATE "C"))), 0) AS prior
        FROM doc_link k JOIN doc_header f ON f.id = k.from_header_id JOIN doc_header rc ON rc.id = k.to_header_id
       WHERE k.to_header_id IN (${sql.join(ids)}) AND k.company_id = ${a.companyId} AND k.link_type = 'DEPOSIT' AND k.deleted_at IS NULL ORDER BY f.doc_no`.execute(db)).rows : [];
  const Px = by(pays), Wx = by(whts), Cx = by(charges), Dx = by(deps), Hx = new Map(hx.map((x) => [x.header_id, x]));
  const paid = new Map<string, ReturnType<typeof paidByLines>>();
  for (const h of heads) {
    const x = Hx.get(h.id);
    if (!x) continue;
    paid.set(h.id, paidByLines({
      direction: ar ? 'R' : 'P', total: h.net_amount, cash: x.cash_amount, deposit: x.deposit_amount, wht: x.wht_amount, discount: x.cash_discount_amount, interest: x.interest_amount, fx: x.fx_amount,
      payments: (Px.get(h.id) ?? []).map((q) => {
        const ref = q.reference_no ?? '';
        const chq = q.kind === 'CHEQUE' || q.creates_cheque && q.kind !== 'TRANSFER' && q.kind !== 'CARD';
        const acct = q.ba_code ? `${q.ba_code} ${q.ba_name ?? ''}`.trim() : q.cba_code ? `${q.cba_code} ${q.cba_name ?? ''}`.trim() : '';
        const detail = q.kind === 'TRANSFER' ? [acct && `บัญชี ${acct}`, ref && `อ้างอิง ${ref}`].filter(Boolean).join(' · ')
          : chq ? [`เช็คเลขที่ ${q.cheque_no ?? ref}`, q.bank_short ?? q.bank_name ?? '', q.cheque_date ? `ลงวันที่ ${p.fd(String(q.cheque_date).slice(0, 10))}` : '', !ar && acct ? `บัญชี ${acct}` : ''].filter(Boolean).join(' · ')
            : q.kind === 'CARD' ? (ref ? `บัตรเลขท้าย ${ref.replace(/\D/g, '').slice(-4) || ref}` : '') : ref ? `อ้างอิง ${ref}` : '';
        return { kind: q.kind, method: q.method, amount: q.amount, detail, bank: q.kind === 'TRANSFER' ? acct || null : null };
      }),
      charges: (Cx.get(h.id) ?? []).map((c) => ({ label: [c.sup, c.description].filter(Boolean).join(' '), amount: chargeDeducted(c) })),
      depositRef: (Dx.get(h.id) ?? []).map((x) => x.doc_no).join(', ') || null,
      whtRef: ar ? x.wht_cert_no : (Wx.get(h.id) ?? []).map((w) => w.certificate_no).filter(Boolean).join(', ') || null,
    }));
  }

  // ---- ตัดหนี้ (เฉพาะพิมพ์รายละเอียด)
  const cutRows = opts.detail && ids.length ? (await sql<{ header_id: string; doc_no: string; doc_date: string; due_date: string | null; doc_class: string; net_amount: string; amount: string; prior: string }>`
      SELECT s.payment_header_id AS header_id, i.doc_no, i.doc_date, i.due_date, i.doc_class, i.net_amount, s.amount, ${settledBefore(sql`s.invoice_header_id`, sql`rc.doc_date`, sql`rc.doc_no`)} AS prior
        FROM doc_settlement s JOIN doc_header i ON i.id = s.invoice_header_id JOIN doc_header rc ON rc.id = s.payment_header_id
       WHERE s.payment_header_id IN (${sql.join(ids)}) AND s.company_id = ${a.companyId} AND s.deleted_at IS NULL ORDER BY s.payment_header_id, i.doc_date, i.doc_no`.execute(db)).rows : [];
  const Sx = by(cutRows);
  /** ยอดตัดหนี้ของแต่ละใบ: บิล/ใบเพิ่มหนี้ (บวก) · ใบลดหนี้ (ลบ) */
  const cutSum = new Map<string, { plus: Decimal; minus: Decimal }>();
  for (const x of cutRows) {
    const t = cutSum.get(x.header_id) ?? { plus: d(0), minus: d(0) };
    if (x.doc_class === s.minus) t.minus = t.minus.minus(d(x.amount)); else t.plus = t.plus.plus(d(x.amount));
    cutSum.set(x.header_id, t);
  }
  const cutCols: ReportColumn[] = [{ key: 'kind', label: 'ประเภท', width: 90 }, { key: 'no', label: 'เลขที่', kind: 'mono', width: 120 }, { key: 'date', label: 'วันที่', kind: 'date', width: 85 },
    { key: 'due', label: 'ครบกำหนด', kind: 'date', width: 85 }, { key: 'total', label: 'ยอดตามใบ', kind: 'money', width: 110, zero: true }, { key: 'prior', label: 'ชำระก่อนหน้า', kind: 'money', width: 110, zero: true },
    { key: 'this', label: 'ตัดชำระครั้งนี้', kind: 'money', width: 110, zero: true }, { key: 'after', label: ar ? 'คงค้างหลังรับชำระ' : 'คงค้างหลังจ่ายชำระ', kind: 'money', width: 120, zero: true }];
  const cutTable = (h: SettleHead): ReportSubTable | null => {
    const list = Sx.get(h.id) ?? [], dl = Dx.get(h.id) ?? [];
    if (!list.length && !dl.length) return null;
    const cancelled = h.doc_status === 'C';
    const rows: ReportRow[] = [];
    let sum = d(0);
    for (const x of list) {
      const sg = x.doc_class === s.minus ? -1 : 1;
      const total = d(x.net_amount).times(sg), prior = d(x.prior).times(sg), now = d(x.amount).times(sg);
      if (!cancelled) sum = sum.plus(now);
      rows.push({ c: { kind: KIND[x.doc_class] ?? x.doc_class, no: x.doc_no, date: x.doc_date, due: x.due_date, total: m2(total), prior: m2(prior), this: m2(now), after: m2(total.minus(prior).minus(cancelled ? d(0) : now)) } });
    }
    if (list.length) rows.push({ t: 'sub', c: { no: 'รวมตัดหนี้', this: m2(cancelled ? d(0) : sum) } });
    // มัดจำที่ใบนี้นำมาหัก (ยอดตามใบมัดจำ · ใช้ไปก่อนหน้า · หักครั้งนี้ · มัดจำคงเหลือ) — ไม่รวมในยอดตัดหนี้ (เป็นเงินที่ได้รับแล้ว อยู่ในรับชำระโดย)
    for (const x of dl) rows.push({ c: { kind: 'หักเงินมัดจำ', no: x.doc_no, date: x.doc_date, total: x.total, prior: x.prior, this: x.amount, after: m2(d(x.total).minus(d(x.prior)).minus(cancelled ? d(0) : d(x.amount))) } });
    return { title: 'ตัดหนี้', columns: cutCols, rows };
  };
  const payCols: ReportColumn[] = [{ key: 'method', label: 'วิธีชำระ', width: 200 }, { key: 'detail', label: 'รายละเอียด' }, { key: 'amount', label: 'จำนวนเงิน', kind: 'money', width: 120 }];
  const gapNote = (gap: string) => ar ? `ไม่ตรงยอดรับชำระ ผลต่าง ${d(gap).toFixed(2)} — ตรวจวิธีชำระของเอกสารนี้ (เงินสด ชำระโดยอื่น ภาษีหัก ณ ที่จ่าย ส่วนลด)`
    : `ไม่ตรงยอดจ่ายชำระ ผลต่าง ${d(gap).toFixed(2)} — ตรวจวิธีชำระของเอกสารนี้ (เงินสด ชำระโดยอื่น ภาษีหัก ณ ที่จ่าย ส่วนลด)`;
  const paidTable = (h: SettleHead): ReportSubTable | null => {
    const x = paid.get(h.id);
    if (!x) return null;
    const rows: ReportRow[] = x.lines.map((l) => ({ c: { method: l.label, detail: l.detail, amount: l.amount } }));
    rows.push({ t: 'sub', c: { method: 'รวม', amount: x.sum } });
    // ใบยกเลิก: รายการชำระอาจถูกล้างตอนยกเลิก — ไม่เตือนผลต่าง
    if (!x.ok && h.doc_status !== 'C') rows.push({ t: 'note', bad: true, c: { method: 'ผลต่าง', detail: gapNote(x.gap), amount: x.gap } });
    return { title: ar ? 'รับชำระโดย' : 'จ่ายชำระโดย', columns: payCols, rows };
  };
  const sumCols: ReportColumn[] = [{ key: 'method', label: 'รายการ', width: 200 }, { key: 'detail', label: 'รายละเอียด' }, { key: 'n', label: 'จำนวน', kind: 'int', width: 70 }, { key: 'amount', label: 'จำนวนเงิน', kind: 'money', width: 120 }];
  /** สรุปท้ายกลุ่ม/ท้ายรายงาน: ตามวิธีชำระ + ยอดตัดหนี้ (ใบที่ไม่ยกเลิก) */
  const summary = (title: string, hs: SettleHead[]): ReportSubTable => {
    const ok = hs.filter((h) => h.doc_status !== 'C');
    const lines = summarizePaidBy(ok.map((h) => paid.get(h.id)?.lines ?? []));
    const methods = lines.reduce((t, l) => t.plus(d(l.amount)), d(0));
    const total = ok.reduce((t, h) => t.plus(d(h.net_amount)), d(0));
    const rows: ReportRow[] = lines.map((l) => ({ c: { method: l.label, detail: l.detail, n: l.n, amount: l.amount } }));
    rows.push({ t: 'sub', c: { method: 'รวมวิธีชำระ', amount: m2(methods) } });
    if (opts.detail) {
      const plus = ok.reduce((t, h) => t.plus(cutSum.get(h.id)?.plus ?? d(0)), d(0)), minus = ok.reduce((t, h) => t.plus(cutSum.get(h.id)?.minus ?? d(0)), d(0));
      rows.push({ c: { method: ar ? 'ตัดหนี้ใบกำกับ/ใบเพิ่มหนี้' : 'ตัดหนี้ใบรับสินค้า/ใบเพิ่มหนี้', amount: m2(plus) } });
      if (!minus.isZero()) rows.push({ c: { method: 'หักใบลดหนี้', amount: m2(minus) } });
    }
    rows.push({ t: 'sub', c: { method: 'รวมตัดหนี้', n: ok.length, amount: m2(total) } });
    const gap = total.minus(methods);
    if (!gap.abs().lt('0.005')) rows.push({ t: 'note', bad: true, c: { method: 'ผลต่าง', detail: `วิธีชำระรวมไม่เท่ายอดตัดหนี้ ผลต่าง ${m2(gap)} — ดูใบที่มีบรรทัดผลต่างตัวแดง`, amount: m2(gap) } });
    return { title, columns: sumCols, rows };
  };
  return { bal, cutTable, paidTable, summary, paidLines: (id: string): PaidByLine[] => paid.get(id)?.lines ?? [] };
}

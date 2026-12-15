import { sql } from 'kysely';
import { balancesAfter, chargeDeducted, d, paidByBuckets, paidByLines, summarizePaidBy, type Decimal, type PaidByBuckets, type PaidByLine, type ReportColumn, type ReportRow, type ReportSubTable } from '@buddy/core';
import type { Db } from '../../db.js';
import type { Ctx, P } from './index.js';
import { SETTLED_DATE, SETTLED_FROM, SETTLED_KEY, SETTLED_LIVE, settledBefore } from './settled.js';

/**
 * รายงานรับชำระหนี้ 1.9 / จ่ายชำระหนี้ 2.9
 *  HANDOFF 217 (เจ้าของ 30/11/2569): บิลที่ตัด ยอดตามใบ ชำระก่อนหน้า (ใบที่ยกเลิกไม่นับ) ตัดชำระครั้งนี้ คงค้างหลังรับ/จ่ายชำระ · วิธีชำระรวมไม่เท่ายอด = ตัวแดง
 *  HANDOFF 218 (เจ้าของ 30/11/2569 ภาพรายงาน Express "รายงานการรับชำระหนี้ เรียงตามวันที่รับชำระ"): แถวละใบเสร็จ ช่องเงินแยกตามวิธีชำระ
 *   (ตัดมัดจำ ยอดตามใบกำกับ เงินสด เงินโอน/บัตร เช็ค ส่วนลด ภาษีหัก ณ ที่จ่าย อื่นๆ) + รับชำระโดย (เลขที่เช็ค/อ้างอิงการโอน บรรทัดละรายการ) + ลงวันที่
 *   พิมพ์รายละเอียด: ใต้ใบเสร็จบรรทัดละบิล (เลขที่ วันที่ ยอดตัดครั้งนี้อยู่ใต้ยอดตามใบกำกับ + ยอดเต็มของบิล ชำระก่อนหน้า คงค้างหลังรับชำระ) · หักมัดจำแยกบรรทัด
 *  คงค้างรวมหลังรับ/จ่ายชำระของคู่ค้า ณ วันที่เอกสาร: กติกาเดียวกับ 1.A/2.A (settled.ts) — วันเดียวกันนับใบที่เลขที่ไม่เกินใบนี้
 */
export interface SettleHead { id: string; party_id: string | null; doc_no: string; doc_date: string; payment_date?: string | null; doc_status: string; net_amount: string }
type Side = { ar: boolean; col: ReturnType<typeof sql>; module: string; classes: string[]; minus: string };
const sideOf = (ar: boolean): Side => (ar ? { ar, col: sql`h.customer_id`, module: 'AR', classes: ['IV', 'DR', 'CN'], minus: 'CN' } : { ar, col: sql`h.supplier_id`, module: 'AP', classes: ['RR', 'CP', 'DN'], minus: 'DN' });
const KIND: Record<string, string> = { IV: 'ใบกำกับ', DR: 'ใบเพิ่มหนี้', CN: 'ใบลดหนี้', AI: 'ใบรับมัดจำ', RR: 'ใบรับสินค้า', CP: 'ใบเพิ่มหนี้', DN: 'ใบลดหนี้', AE: 'ใบจ่ายมัดจำ' };
const by = <T extends { header_id: string }>(xs: T[]) => { const m = new Map<string, T[]>(); for (const x of xs) m.set(x.header_id, [...(m.get(x.header_id) ?? []), x]); return m; };
const m2 = (x: Decimal) => x.toFixed(2);
const day = (x: unknown) => (x ? String(x).slice(0, 10) : null);

/** ช่องเงินของแถวใบเสร็จ/ใบจ่าย (ลำดับตามภาพ Express) → key ของคอลัมน์รายงาน */
export const SETTLE_MONEY: Array<[keyof PaidByBuckets, string]> = [['deposit', 'dep'], ['cash', 'cash'], ['transfer', 'trf'], ['cheque', 'chq'], ['discount', 'disc'], ['wht', 'wht'], ['other', 'other']];
/** คอลัมน์ที่รวมในยอดกลุ่ม/ยอดรวมทั้งสิ้น */
export const SETTLE_SUM = ['dep', 'inv', 'cash', 'trf', 'chq', 'disc', 'wht', 'other'];

/** คอลัมน์รายงาน 1.9.x / 2.9.x (HANDOFF 218) — detail = ติ๊กพิมพ์รายละเอียด (เพิ่มยอดเต็มของบิล + ชำระก่อนหน้า สำหรับบรรทัดบิล) */
export function settleColumns(ar: boolean, detail: boolean): ReportColumn[] {
  const money = (key: string, label: string, width: number, zero = false): ReportColumn => ({ key, label, kind: 'money', width, ...(zero ? { zero } : {}) });
  return [
    { key: 'no', label: 'เลขที่', kind: 'mono', width: 92 }, { key: 'date', label: 'วันที่', kind: 'date', width: 74 },
    { key: 'pay_date', label: ar ? 'วันที่รับเงิน' : 'วันที่จ่ายเงิน', kind: 'date', width: 74 },
    { key: 'party', label: ar ? 'ลูกค้า' : 'ผู้จำหน่าย' },
    ar ? { key: 'slm', label: 'พนักงานขาย', width: 64 } : { key: 'ref', label: 'เลขที่บิล', kind: 'mono', width: 84 },
    ...(detail ? [money('bill_total', 'ยอดเต็มของบิล', 84), money('bill_prior', 'ชำระก่อนหน้า', 84)] : []),
    money('dep', 'ตัดมัดจำ', 76), money('inv', 'ยอดตามใบกำกับ', 90), money('cash', 'เงินสด', 84), money('trf', 'เงินโอน/บัตร', 84), money('chq', ar ? 'เช็ครับ' : 'เช็คจ่าย', 84),
    money('disc', 'ส่วนลด', 70), money('wht', ar ? 'ภาษีถูกหัก ณ ที่จ่าย' : 'ภาษีหัก ณ ที่จ่าย', 76), money('other', 'อื่นๆ', 70),
    { key: 'by', label: ar ? 'รับชำระโดย' : 'จ่ายชำระโดย', width: 116, nowrap: true }, { key: 'by_date', label: 'ลงวันที่', kind: 'date', width: 74 },
    money('bal', detail ? (ar ? 'คงค้างหลังรับชำระ (ลูกค้า/บิล)' : 'คงค้างหลังจ่ายชำระ (ผู้จำหน่าย/บิล)') : ar ? 'คงค้างรวมหลังรับชำระ' : 'คงค้างรวมหลังจ่ายชำระ', 92, true),
  ];
}

/**
 * opts.balance = false: ไม่คำนวณคงค้างรวมของคู่ค้า (ทะเบียนขาย/ซื้อเงินสด มัดจำ รายได้/ค่าใช้จ่ายอื่น — ใช้เฉพาะช่องเงินตามวิธีชำระ + สรุป)
 * opts.totalLabel: ชื่อบรรทัดยอดเอกสารในสรุป (ค่าเริ่มต้น "รวมตัดหนี้")
 */
export async function settleDetail(db: Db, a: Ctx, p: P, ar: boolean, heads: SettleHead[], opts: { detail: boolean; balance?: boolean; totalLabel?: string }) {
  const s = sideOf(ar);
  const ids = heads.map((h) => h.id);
  const live = heads.filter((h) => h.doc_status !== 'C');

  // ---- คงค้างรวมของคู่ค้าหลังแต่ละใบ (ไม่ขึ้นกับ "พิมพ์รายละเอียด")
  const bal = new Map<string, string>();
  const parties = opts.balance === false ? [] : [...new Set(live.map((h) => h.party_id).filter((x): x is string => !!x))];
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

  // ---- วิธีรับ/จ่ายชำระ (ช่องเงินของแถว · รับชำระโดย · สรุปท้ายรายงาน)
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
  /** รับ/จ่ายชำระโดย: บรรทัดละรายการ (เช็ค = เลขที่ + ธนาคาร ลงวันที่หน้าเช็ค · โอน = บัญชีเงินฝาก + อ้างอิง ลงวันที่รับ/จ่ายเงิน) */
  const refs = new Map<string, Array<{ text: string; date: string | null }>>();
  for (const h of heads) {
    const x = Hx.get(h.id);
    if (!x) continue;
    const payDay = day(h.payment_date) ?? day(h.doc_date);
    const rl: Array<{ text: string; date: string | null }> = [];
    paid.set(h.id, paidByLines({
      direction: ar ? 'R' : 'P', total: h.net_amount, cash: x.cash_amount, deposit: x.deposit_amount, wht: x.wht_amount, discount: x.cash_discount_amount, interest: x.interest_amount, fx: x.fx_amount,
      payments: (Px.get(h.id) ?? []).map((q) => {
        const ref = q.reference_no ?? '';
        const chq = q.kind === 'CHEQUE' || q.creates_cheque && q.kind !== 'TRANSFER' && q.kind !== 'CARD';
        const acctCode = q.ba_code ?? q.cba_code ?? '';
        const acct = q.ba_code ? `${q.ba_code} ${q.ba_name ?? ''}`.trim() : q.cba_code ? `${q.cba_code} ${q.cba_name ?? ''}`.trim() : '';
        const card = ref ? ref.replace(/\D/g, '').slice(-4) || ref : '';
        const detail = q.kind === 'TRANSFER' ? [acct && `บัญชี ${acct}`, ref && `อ้างอิง ${ref}`].filter(Boolean).join(' · ')
          : chq ? [`เช็คเลขที่ ${q.cheque_no ?? ref}`, q.bank_short ?? q.bank_name ?? '', q.cheque_date ? `ลงวันที่ ${p.fd(String(q.cheque_date).slice(0, 10))}` : '', !ar && acct ? `บัญชี ${acct}` : ''].filter(Boolean).join(' · ')
            : q.kind === 'CARD' ? (card ? `บัตรเลขท้าย ${card}` : '') : ref ? `อ้างอิง ${ref}` : '';
        const text = chq ? ['เช็ค', q.cheque_no ?? ref, q.bank_short ?? q.bank_name ?? '', !ar ? acctCode : ''] : q.kind === 'TRANSFER' ? ['โอน', acctCode, ref]
          : q.kind === 'CARD' ? ['บัตร', card] : q.kind === 'CASH' || q.kind === 'WHT' || q.kind === 'DISCOUNT' || q.kind === 'DEPOSIT' || q.kind === 'FX' ? [] : [q.method, ref];
        if (text.length) rl.push({ text: text.filter(Boolean).join(' '), date: chq ? day(q.cheque_date) ?? payDay : payDay });
        return { kind: chq ? 'CHEQUE' : q.kind, method: q.method, amount: q.amount, detail, bank: q.kind === 'TRANSFER' ? acct || null : null };
      }),
      charges: (Cx.get(h.id) ?? []).map((c) => ({ label: [c.sup, c.description].filter(Boolean).join(' '), amount: chargeDeducted(c) })),
      depositRef: (Dx.get(h.id) ?? []).map((x) => x.doc_no).join(', ') || null,
      whtRef: ar ? x.wht_cert_no : (Wx.get(h.id) ?? []).map((w) => w.certificate_no).filter(Boolean).join(', ') || null,
    }));
    refs.set(h.id, rl);
  }

  /** ช่องเงินของแถวใบเสร็จ/ใบจ่าย + รับชำระโดยบรรทัดแรก (บรรทัดถัดไปเป็นแถวต่อ t: 'cont') */
  const rowCells = (h: SettleHead): Record<string, string | null> => {
    const b = paidByBuckets(paid.get(h.id)?.lines ?? []);
    const r = refs.get(h.id) ?? [];
    return { ...Object.fromEntries(SETTLE_MONEY.map(([k, col]) => [col, b[k]])), by: r[0]?.text ?? null, by_date: r[0]?.date ?? null };
  };
  const moreRefs = (h: SettleHead) => (refs.get(h.id) ?? []).slice(1);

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
  const gapNote = (gap: string) => ar ? `ไม่ตรงยอดรับชำระ ผลต่าง ${d(gap).toFixed(2)} — ตรวจวิธีชำระของเอกสารนี้ (เงินสด ชำระโดยอื่น ภาษีหัก ณ ที่จ่าย ส่วนลด)`
    : `ไม่ตรงยอดจ่ายชำระ ผลต่าง ${d(gap).toFixed(2)} — ตรวจวิธีชำระของเอกสารนี้ (เงินสด ชำระโดยอื่น ภาษีหัก ณ ที่จ่าย ส่วนลด)`;
  /**
   * บรรทัดรายละเอียดใต้ใบ (t: 'detail'): บิลละบรรทัด — ยอดตัดครั้งนี้อยู่ใต้ "ยอดตามใบกำกับ" (ใบลดหนี้ติดลบ) · ยอดเต็มของบิล · ชำระก่อนหน้า · คงค้างหลังรับชำระ (ของบิล)
   *  หักเงินมัดจำ: ยอดอยู่ใต้ "ตัดมัดจำ" (ยอดใบมัดจำ ใช้ไปก่อนหน้า มัดจำคงเหลือ) · บรรทัดข้อมูลเพิ่ม (เลขที่หนังสือรับรอง รายการที่แพลตฟอร์มหัก ดอกเบี้ย อัตราแลกเปลี่ยน)
   *  · วิธีชำระรวมไม่เท่ายอด = บรรทัดผลต่างตัวแดง
   */
  const detailRows = (h: SettleHead): ReportRow[] => {
    const cancelled = h.doc_status === 'C';
    const out: ReportRow[] = [];
    for (const x of Sx.get(h.id) ?? []) {
      const sg = x.doc_class === s.minus ? -1 : 1;
      const total = d(x.net_amount).times(sg), prior = d(x.prior).times(sg), now = d(x.amount).times(sg);
      out.push({ t: 'detail', muted: cancelled, c: { no: x.doc_no, date: day(x.doc_date), party: [KIND[x.doc_class] ?? x.doc_class, x.due_date ? `ครบกำหนด ${p.fd(String(x.due_date).slice(0, 10))}` : ''].filter(Boolean).join(' · '),
        bill_total: m2(total), bill_prior: m2(prior), inv: m2(now), bal: m2(total.minus(prior).minus(cancelled ? d(0) : now)) } });
    }
    for (const x of Dx.get(h.id) ?? []) out.push({ t: 'detail', muted: cancelled, c: { no: x.doc_no, date: day(x.doc_date), party: ar ? 'หักเงินมัดจำ (คงค้าง = มัดจำคงเหลือ)' : 'หักเงินมัดจำจ่าย (คงค้าง = มัดจำคงเหลือ)',
      bill_total: x.total, bill_prior: x.prior, dep: x.amount, bal: m2(d(x.total).minus(d(x.prior)).minus(cancelled ? d(0) : d(x.amount))) } });
    const pb = paid.get(h.id);
    if (pb) {
      // ข้อมูลที่ช่องเงินไม่บอก: เลขที่หนังสือรับรอง · รายการที่แพลตฟอร์มหัก · ดอกเบี้ย · อัตราแลกเปลี่ยน (ช่อง "อื่นๆ")
      const extra = pb.lines.filter((l) => (l.key === 'WHT' && l.detail) || l.key === 'CHARGE' || l.key === 'INTEREST' || l.key === 'FX')
        .map((l) => [l.label, l.detail, l.key === 'WHT' ? '' : d(l.amount).toFixed(2)].filter(Boolean).join(' '));
      if (extra.length) out.push({ t: 'detail', muted: cancelled, c: { party: extra.join(' · ') } });
      // ใบยกเลิก: รายการชำระอาจถูกล้างตอนยกเลิก — ไม่เตือนผลต่าง
      if (!pb.ok && !cancelled) out.push({ t: 'detail', bad: true, c: { no: 'ผลต่าง', party: gapNote(pb.gap) } });
    }
    return out;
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
    const totalLabel = opts.totalLabel ?? 'รวมตัดหนี้';
    rows.push({ t: 'sub', c: { method: totalLabel, n: ok.length, amount: m2(total) } });
    const gap = total.minus(methods);
    if (!gap.abs().lt('0.005')) rows.push({ t: 'note', bad: true, c: { method: 'ผลต่าง', detail: opts.totalLabel ? `วิธีชำระรวมไม่เท่ายอดเอกสาร ผลต่าง ${m2(gap)} — ติ๊ก "พิมพ์รายละเอียด" เพื่อดูใบที่มีผลต่าง แล้วแก้วิธีชำระของใบนั้น` : `วิธีชำระรวมไม่เท่ายอดตัดหนี้ ผลต่าง ${m2(gap)} — ดูใบที่มีบรรทัดผลต่างตัวแดง`, amount: m2(gap) } });
    return { title, columns: sumCols, rows };
  };
  return { bal, rowCells, moreRefs, detailRows, summary, paidLines: (id: string): PaidByLine[] => paid.get(id)?.lines ?? [],
    /** ผลต่างระหว่างยอดเอกสารกับวิธีชำระรวม (null = ตรงกัน) */
    gapOf: (id: string): string | null => { const x = paid.get(id); return x && !x.ok ? x.gap : null; }, gapNote };
}

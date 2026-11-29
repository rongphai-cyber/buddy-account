/**
 * ประวัติการจดทะเบียนภาษีมูลค่าเพิ่ม (HANDOFF 209 · เจ้าของ 29/11/2569
 * "การออกใบกำกับภาษีต้องออกวันที่เริ่มจดทะเบียนเท่านั้นก่อนหน้าจะไม่มีแสดง VAT ให้เห็นในหน้าจอเอกสารชื้อ ขาย")
 * สถานะ ณ วันที่ = แถวที่ effective_from มากที่สุดที่ไม่เกินวันนั้น · ก่อนแถวแรก = ไม่จด (ยังไม่ได้จดทะเบียน) · ไม่มีแถวเลย = ตามค่าตั้ง (fallback)
 */
export interface VatRowLike { id?: string; effective_from: string; registered: boolean }
export type VatReason = 'NO_HISTORY' | 'REGISTERED' | 'BEFORE_REGISTRATION' | 'CANCELLED' | 'NOT_REGISTERED';
export interface VatStatus<T extends VatRowLike = VatRowLike> {
  registered: boolean;
  /** NO_HISTORY ไม่มีประวัติ (ตามค่าตั้ง) · REGISTERED จดอยู่ · BEFORE_REGISTRATION ก่อนวันจดทะเบียน · CANCELLED ยกเลิกจดแล้ว · NOT_REGISTERED ไม่จด */
  reason: VatReason;
  /** แถวที่มีผล ณ วันนั้น (ก่อนแถวแรก/ไม่มีประวัติ = null) */
  row: T | null;
  /** มีผลตั้งแต่ (แถวที่ใช้) */
  since: string | null;
  /** ไม่จด ณ วันนั้น: วันที่จดทะเบียนถัดไป (ถ้ามี) */
  next_registered_from: string | null;
}
const iso = (v: string) => String(v).slice(0, 10);
const sorted = <T extends VatRowLike>(rows: readonly T[]) => [...rows].sort((a, b) => iso(a.effective_from).localeCompare(iso(b.effective_from)));

export function vatStatusAt<T extends VatRowLike>(rows: readonly T[], date: string, fallback = true): VatStatus<T> {
  const s = sorted(rows);
  const d = iso(date);
  if (!s.length) return { registered: fallback, reason: 'NO_HISTORY', row: null, since: null, next_registered_from: null };
  let hit: T | null = null;
  for (const r of s) if (iso(r.effective_from) <= d) hit = r;
  const next = s.find((r) => iso(r.effective_from) > d && r.registered);
  const nextFrom = next ? iso(next.effective_from) : null;
  if (!hit) return { registered: false, reason: s[0]!.registered ? 'BEFORE_REGISTRATION' : 'NOT_REGISTERED', row: null, since: null, next_registered_from: nextFrom };
  if (hit.registered) return { registered: true, reason: 'REGISTERED', row: hit, since: iso(hit.effective_from), next_registered_from: null };
  const wasReg = s.some((r) => iso(r.effective_from) < iso(hit!.effective_from) && r.registered);
  return { registered: false, reason: wasReg ? 'CANCELLED' : 'NOT_REGISTERED', row: hit, since: iso(hit.effective_from), next_registered_from: nextFrom };
}

/** วันก่อนหน้า 1 วัน (YYYY-MM-DD) */
const dayBefore = (v: string) => { const t = new Date(`${iso(v)}T00:00:00Z`); t.setUTCDate(t.getUTCDate() - 1); return t.toISOString().slice(0, 10); };

/** ช่วงวันที่ที่ไม่จด VAT (from/to รวมวันนั้น · ว่าง = ไม่มีขอบ) — ใช้หาเอกสารที่มี VAT แต่ลงวันที่ในช่วงไม่จด */
export function vatOffPeriods(rows: readonly VatRowLike[], fallback = true): Array<{ from: string | null; to: string | null }> {
  const s = sorted(rows);
  if (!s.length) return fallback ? [] : [{ from: null, to: null }];
  const out: Array<{ from: string | null; to: string | null }> = [];
  let open: string | null | undefined = null;   // null = เริ่มไม่มีขอบ (ก่อนแถวแรก = ไม่จด) · undefined = กำลังจดอยู่
  for (const r of s) {
    if (r.registered && open !== undefined) { out.push({ from: open, to: dayBefore(r.effective_from) }); open = undefined; }
    else if (!r.registered && open === undefined) open = iso(r.effective_from);
  }
  if (open !== undefined) out.push({ from: open, to: null });
  return out;
}

/** วันที่มีผลซ้ำกับแถวอื่น — ห้ามมีสองแถวที่มีผลวันเดียวกัน */
export function vatDateTaken(rows: readonly VatRowLike[], date: string, exceptId?: string): boolean {
  return rows.some((r) => iso(r.effective_from) === iso(date) && (!exceptId || r.id !== exceptId));
}

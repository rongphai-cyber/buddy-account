/**
 * โปรแกรมบัญชีที่นำข้อมูลเข้ามาได้ (เมนู แผงควบคุม › นำเข้าจากระบบบัญชีอื่น OT.IMPORT · HANDOFF 212 เจ้าของ 29/11/2569)
 * ชื่อเมนูไม่ระบุโปรแกรม — หน้าจอให้เลือก "นำเข้าจากโปรแกรม:" จากรายการนี้ · โปรแกรมใหม่ = เพิ่มหนึ่งรายการ + หน้าจอขั้นตอนของโปรแกรมนั้น
 * ใส่เฉพาะโปรแกรมที่นำเข้าได้จริง (ไม่มีรายการ "เร็ว ๆ นี้")
 */
export type ImportSource = {
  /** รหัสโปรแกรม (ที่อยู่หน้าจอ ?from=… · API /api/v1/<key>-import) */
  key: string;
  /** ชื่อที่ให้เลือก */
  label: string;
  /** แฟ้มที่ต้องเลือก (บอกก่อนเลือก) */
  needs: string;
  /** สิ่งที่ได้หลังนำเข้า */
  result: string;
};
export const IMPORT_SOURCES: readonly ImportSource[] = [
  {
    key: 'express', label: 'Express (เอ็กซ์เพรส)',
    needs: 'โฟลเดอร์ข้อมูลบริษัทของโปรแกรม Express (แฟ้ม .DBF เช่น ISINFO.DBF GLACC.DBF)',
    result: 'สร้างเป็นบริษัทใหม่พร้อมข้อมูลทั้งหมด: ผังบัญชี แฟ้มหลัก เอกสาร ใบสำคัญ เช็ค ภาษี ทรัพย์สิน ยอดยกมา แบบงบการเงิน',
  },
];
export const importSourceOf = (key: string | null | undefined) => IMPORT_SOURCES.find((s) => s.key === key) ?? null;

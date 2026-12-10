import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { focusStart, Modal, toast, useHotkeys } from '../ui';
import { confirmLeave, markClean, useUnsaved } from '../unsaved';

/**
 * โหมดดู/แก้ไขของหน้าเอกสาร (ข้อกำหนดเจ้าของ 30/10/2569)
 * - เอกสารที่บันทึกแล้วเปิดมาแบบดูอย่างเดียว ต้องกด "แก้ไข" (Alt+E) ก่อนจึงแก้ได้ · บันทึกแล้วกลับเป็นดูอย่างเดียว
 * - คีย์ช่องสุดท้ายแล้วกด Enter → ถามบันทึก / บันทึกแล้วเพิ่มใบใหม่ / กลับไปแก้ (ใช้กับ navKey(e, ed.end))
 * - เอกสารในเส้นทางเปลี่ยน (ใบใหม่ → ใบที่เพิ่งบันทึก · ⏮◀▶⏭ · + ใหม่) → reset() ล้างฟอร์มทั้งหมด แล้วหน้าจอโหลดใบนั้นจากเซิร์ฟเวอร์ (HANDOFF 211)
 *   ทำระหว่าง render ตามเลขที่ในเส้นทาง ไม่ขึ้นกับลำดับการล้างฟอร์ม/การเปลี่ยนหน้า — เดิมล้างฟอร์มก่อนเปลี่ยนหน้า ด่านงานค้างเลื่อนการเปลี่ยนหน้าออกไป
 *   ฟอร์มใบใหม่ว่างถูกเติมเข้ามาแทน แล้วใบที่บันทึกไม่ถูกโหลด (ป้าย "ลงบัญชีแล้ว" แต่ไม่มีลูกค้า/รายการ)
 * - back(รายการ) = Esc / ปุ่ม "รายการ": ใบใหม่ที่ยังไม่ได้คีย์อะไร = กลับรายการเลย · คีย์แล้ว = ถามครั้งเดียว "ยกเลิกเอกสารใหม่ที่ยังไม่บันทึก?" ·
 *   ใบที่บันทึกแล้ว = กลับรายการ (กำลังแก้ค้าง = ถามบันทึก/ทิ้ง ตามด่านกลาง)
 */
export function useDocEdit({ id, allowed, dirty, onSave, onDiscard, reset, word = 'เอกสาร', noNew, preferNew }: {
  id: string | undefined; allowed: boolean; dirty: boolean;
  onSave: (andNew?: boolean) => void; onDiscard?: () => void;
  /** ล้างฟอร์มทั้งหมดเมื่อเลขที่เอกสารในเส้นทางเปลี่ยน (หัว รายการ ชำระ ฯลฯ — ไม่ใช่แค่หัว) */
  reset?: () => void;
  word?: string;
  /** หน้าที่ไม่มี "บันทึก+ใหม่" */ noNew?: boolean;
  /** ใบใหม่: ปุ่มเริ่มต้น (Enter) ของหน้าต่าง "คีย์ครบแล้ว" = บันทึก + เพิ่มใบใหม่ (สมุดรายวัน · เจ้าของ 10/12/2569) — ไม่เพิ่มต่อก็ Esc ออกจากใบใหม่ว่างได้ */
  preferNew?: boolean;
}) {
  const nav = useNavigate();
  const [editing, setEditing] = useState(!id);
  const [ask, setAsk] = useState(false);
  /** Esc ที่ใบใหม่ที่คีย์แล้ว: ถามก่อนทิ้ง แล้วไปที่อยู่นี้ */
  const [leaveTo, setLeaveTo] = useState<string | null>(null);
  const stay = useRef<HTMLButtonElement>(null);
  const [seen, setSeen] = useState(id ?? null);
  if (seen !== (id ?? null)) {
    setSeen(id ?? null);
    setEditing(!id); setAsk(false); setLeaveTo(null);
    reset?.();
  }
  const locked = !!id && !editing;
  // ถามก่อนออกจากหน้าเมื่อมีการแก้ไขที่ยังไม่บันทึก (HANDOFF 149) — บันทึก = ปุ่มบันทึกของหน้าจอ · ทิ้ง = ล้างการแก้ไข
  const uid = useUnsaved(dirty && !locked, { word, save: () => onSave(), discard: onDiscard });
  // แก้ไข (Alt+E/ปุ่ม) → เคอร์เซอร์ไปช่องแรกที่แก้ได้ทันที ไม่ค้างที่ปุ่ม (ข้อกำหนดเจ้าของ 01/11/2569 — ใช้คีย์บอร์ดล้วนได้)
  const start = () => { setEditing(true); toast(`แก้ไข${word} — แก้แล้วกด F9 เพื่อบันทึก`); focusStart(); };
  // เลิกแก้ไข: มีการแก้ไขค้าง = หน้าต่างเดียวกับตอนออกจากหน้า (บันทึก / ไม่บันทึก / กลับไปคีย์ต่อ)
  const stop = () => { void confirmLeave().then((ok) => { if (ok) { setEditing(false); onDiscard?.(); } }); };
  useHotkeys({ 'Alt+E': id && allowed ? () => (locked ? start() : stop()) : undefined }, []);
  // ใบใหม่: ปุ่มแก้ไขเป็นสีเทา (ยังไม่มีเอกสารให้แก้ — ข้อกำหนดเจ้าของ 29/11/2569 · HANDOFF 211)
  const editButton = id
    ? <button disabled={!allowed} onClick={() => (locked ? start() : stop())} title={allowed ? (locked ? `เปิดให้แก้ไข${word}นี้` : 'เลิกแก้ไข กลับเป็นดูอย่างเดียว') : `${word}นี้แก้ไขไม่ได้`}>{locked ? 'แก้ไข' : 'เลิกแก้ไข'} <kbd>Alt+E</kbd></button>
    : <button disabled title={`${word}ใหม่ยังไม่ได้บันทึก — แก้ไขได้หลังบันทึก`}>แก้ไข <kbd>Alt+E</kbd></button>;
  const save = (andNew?: boolean) => { setAsk(false); onSave(andNew); };
  const newFirst = !!preferNew && !id && !noNew;
  /** เปลี่ยนหน้าเองหลังบันทึก/ทิ้งงาน — ไม่ให้ด่านงานค้างถามซ้ำหรือเลื่อนการเปลี่ยนหน้า */
  const go = (to: string) => { markClean(uid); nav(to, { replace: true }); };
  const back = (to: string) => {
    if (!id) {
      if (!dirty) { markClean(uid); nav(to); return; }
      setLeaveTo(to);
      return;
    }
    void confirmLeave().then((ok) => { if (ok) nav(to); });
  };
  // ปุ่มเริ่มต้น = กลับไปป้อนต่อ (Enter พลาดไม่ทิ้งงาน)
  useEffect(() => { if (leaveTo) setTimeout(() => stay.current?.focus(), 0); }, [leaveTo]);
  const dialog = <>
    {ask && (
      <Modal title={`คีย์ครบแล้ว — บันทึก${word}?`} size="confirm" onClose={() => setAsk(false)} footer={<>
        <button onClick={() => setAsk(false)}>กลับไปแก้ <kbd>Esc</kbd></button>
        {newFirst ? <>
          <button onClick={() => save()}>บันทึก</button>
          <button className="primary" autoFocus onClick={() => save(true)}>บันทึก + เพิ่มใบใหม่ <kbd>Enter</kbd></button>
        </> : <>
          {!noNew && <button onClick={() => save(true)}>บันทึก + เพิ่มใบใหม่</button>}
          <button className="primary" autoFocus onClick={() => save()}>บันทึก <kbd>Enter</kbd></button>
        </>}
      </>}>
        <p>{id ? `บันทึกการแก้ไข${word}นี้` : `บันทึก${word}ใหม่`}{noNew ? '' : ' หรือบันทึกแล้วเริ่มใบถัดไปทันที'}</p>
        <p className="hint">← → หรือ Tab เลือกปุ่ม · Enter กดปุ่มที่เลือก · Esc กลับไปแก้{newFirst ? ' · ใบใหม่ที่ยังไม่คีย์ กด Esc = ออกไปหน้ารายการ' : ''}</p>
      </Modal>
    )}
    {leaveTo && (
      <Modal title={`ยกเลิก${word}ใหม่ที่ยังไม่บันทึก?`} size="confirm" onClose={() => setLeaveTo(null)} footer={<>
        <button className="danger" onClick={() => { const to = leaveTo; setLeaveTo(null); markClean(uid); nav(to); }}>ยกเลิก{word}นี้</button>
        <button ref={stay} autoFocus onClick={() => setLeaveTo(null)}>กลับไปป้อนต่อ <kbd>Esc</kbd></button>
      </>}>
        <p>ข้อมูลที่ป้อนจะหายไป — {word}นี้ยังไม่ได้บันทึก เลขที่ยังไม่ถูกใช้</p>
        <p className="hint">← → หรือ Tab เลือกปุ่ม · Enter กดปุ่มที่เลือก · Esc กลับไปป้อนต่อ</p>
      </Modal>
    )}
  </>;
  return {
    /** ห้ามแก้ (เอกสารที่บันทึกแล้วยังไม่กดแก้ไข) */
    locked,
    editButton,
    dialog,
    /** Enter ที่ช่องสุดท้ายของหน้า */
    end: () => { if (!locked) setAsk(true); },
    /** หลังบันทึกเอกสารเดิมสำเร็จ — กลับเป็นดูอย่างเดียว */
    lock: () => setEditing(false),
    /** หลังบันทึกใบใหม่: ไปที่ใบที่บันทึก (หรือใบใหม่ถัดไป) — reset() ทำเมื่อเลขที่ในเส้นทางเปลี่ยน */
    go,
    /** Esc / ปุ่ม "รายการ" */
    back,
  };
}

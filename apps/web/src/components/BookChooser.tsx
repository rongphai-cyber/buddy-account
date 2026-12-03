import { useRef, type KeyboardEvent } from 'react';
import { bookStyle } from '../bookColor';
import { Modal } from '../ui';

/**
 * เลือกสมุด/ประเภทเอกสารก่อนคีย์ (เจ้าของ 03/12/2569 · docs/18 ข้อ 3 "ต้องเลือกสมุด/ประเภทเอกสารก่อนคีย์ ไม่ใช่ไปเตือนตอนบันทึก")
 * ใบใหม่ที่ยังไม่รู้สมุด: ขึ้นหน้าต่างนี้ทันที — ปุ่มใหญ่สีประจำสมุด · ลูกศรเลื่อน / พิมพ์ตัวอักษรย่อ (เช่น P V) แล้ว Enter · Esc = กลับรายการ
 * ระหว่างนี้ฟอร์มด้านหลังล็อกทั้งใบ (ช่องหัว รายการ ต้นแบบ F4 บันทึก F9)
 */
export interface ChoiceItem { id: string; code: string; name: string; color?: string }

export function BookChooser({ title, hint, items, onPick, onCancel }: { title: string; hint: string; items: ChoiceItem[]; onPick: (id: string) => void; onCancel: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const typed = useRef({ text: '', at: 0 });
  const btns = () => [...(box.current?.querySelectorAll<HTMLButtonElement>('button.book-pick') ?? [])];
  const onKey = (e: KeyboardEvent) => {
    const all = btns();
    const i = all.indexOf(document.activeElement as HTMLButtonElement);
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) {
      e.preventDefault();
      const n = e.key === 'Home' ? 0 : e.key === 'End' ? all.length - 1 : (Math.max(i, 0) + (e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 1) + all.length) % all.length;
      all[n]?.focus();
      return;
    }
    // ตัวอักษรย่อของสมุด: พิมพ์ต่อกันได้ (P แล้ว V = PV) · หยุดพิมพ์ครู่หนึ่ง = เริ่มคำใหม่
    if (e.key.length === 1 && /[\p{L}\p{N}]/u.test(e.key) && !e.ctrlKey && !e.altKey && !e.metaKey) {
      e.preventDefault();
      const now = Date.now();
      const text = (now - typed.current.at > 900 ? '' : typed.current.text) + e.key.toUpperCase();
      typed.current = { text, at: now };
      const hit = items.findIndex((x) => x.code.toUpperCase().startsWith(text));
      const k = hit >= 0 ? hit : items.findIndex((x) => x.code.toUpperCase().startsWith(e.key.toUpperCase()));
      if (k >= 0) { all[k]?.focus(); if (hit < 0) typed.current = { text: e.key.toUpperCase(), at: now }; }
    }
  };
  return (
    <Modal title={title} onClose={onCancel}>
      <p className="book-chooser-hint">{hint}</p>
      <div className="book-chooser" ref={box} onKeyDown={onKey} role="group" aria-label={title}>
        {items.map((x, n) => (
          <button key={x.id} type="button" className="primary book-btn book-pick" style={bookStyle(x.color)} autoFocus={n === 0} onClick={() => onPick(x.id)} title={`${x.code} ${x.name} — Enter เพื่อเลือก`}>
            <b>{x.code}</b><span>{x.name}</span>
          </button>
        ))}
      </div>
      <p className="hint book-chooser-keys"><kbd>←</kbd><kbd>→</kbd> เลื่อน · พิมพ์ตัวย่อ เช่น <kbd>P</kbd><kbd>V</kbd> · <kbd>Enter</kbd> เลือก · <kbd>Esc</kbd> กลับรายการ</p>
    </Modal>
  );
}

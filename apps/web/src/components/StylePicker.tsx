import { useEffect, useRef, useState, type ReactNode } from 'react';
import { DEFAULT_USER_STYLE, normalizeUiTheme, normalizeUserStyle, THEME_FONTS, THEMES, UI_INKS, UI_LOOKS, UI_SIZES, type UserStyle } from '@buddy/core';
import { api } from '../api';
import { applyTheme } from '../theme';
import { useSession } from '../session';
import { ErrorBox, Modal, toast, useHotkeys } from '../ui';

/**
 * ปุ่ม 🎨 สไตล์ของฉัน (เจ้าของ 04/12/2569 "ทำปุ่ม 🎨 สไตล์ บนแถบบน ให้ผู้ใช้แต่ละคนปรับสีและขนาดตัวหนังสือของตัวเองได้" HANDOFF 248)
 * ผู้ใช้แต่ละคนเลือกเอง: ขนาดตัวหนังสือ สีตัวหนังสือ โทนสี แถบสีด้านบน สีหัวเรื่อง แบบอักษร รูปแบบปุ่ม — จากชุดพาสเทลที่กำหนด (อ่านง่ายทุกคู่สี)
 * เห็นผลทันทีขณะเลือก · บันทึก = เก็บกับรหัสผู้ใช้ (ทุกเครื่อง ทุกบริษัท) · ไม่บันทึก/ปิด = กลับเป็นแบบเดิม · ไม่เปลี่ยนหน้าจอของคนอื่น
 */
export function StyleButton({ className }: { className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={`style-btn ${className ?? ''}`} onClick={() => setOpen(true)} title="สไตล์ของฉัน — สี ขนาดตัวหนังสือ รูปแบบปุ่ม (เฉพาะตัวคุณ)" aria-label="สไตล์ของฉัน">🎨<span className="style-lbl"> สไตล์</span></button>
      {open && <StyleDialog onClose={() => setOpen(false)} />}
    </>
  );
}

function StyleDialog({ onClose }: { onClose: () => void }) {
  const { me, refresh } = useSession();
  const saved = normalizeUserStyle(me?.ui_style);
  const company = normalizeUiTheme(me?.ui_theme);
  const [v, setV] = useState<UserStyle>(saved);
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const done = useRef(false);
  // ดูตัวอย่างทันที · ปิดโดยไม่บันทึก = กลับเป็นสไตล์ที่บันทึกไว้
  useEffect(() => { applyTheme(me?.ui_theme, v); }, [v]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { if (!done.current) applyTheme(me?.ui_theme, me?.ui_style); }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  const set = <K extends keyof UserStyle>(k: K, x: UserStyle[K]) => setV((o) => ({ ...o, [k]: x }));
  const dirty = (Object.keys(v) as (keyof UserStyle)[]).some((k) => v[k] !== saved[k]);
  const save = async () => {
    setErr(null); setBusy(true);
    try {
      await api.put('/api/v1/auth/ui-style', v);
      done.current = true;
      await refresh();
      toast('บันทึกสไตล์ของคุณแล้ว — ใช้กับรหัสผู้ใช้นี้ทุกเครื่อง ทุกบริษัท');
      onClose();
    } catch (e) { setErr(e); } finally { setBusy(false); }
  };
  useHotkeys({ F9: () => { if (dirty) void save(); }, 'Ctrl+S': () => { if (dirty) void save(); } }, [v]);
  const tone = THEMES.find((t) => t.key === (v.tone || company.theme)) ?? THEMES[0]!;
  const footer = <>
    <button type="button" className="primary" disabled={!dirty || busy} onClick={() => void save()}>บันทึก <kbd>F9</kbd></button>
    <button type="button" onClick={onClose}>ยกเลิก</button>
    <button type="button" className="sty-reset" disabled={busy} onClick={() => setV(DEFAULT_USER_STYLE)} title="ทุกข้อกลับเป็นตามธีมของบริษัท">↺ กลับค่าเริ่มต้น (ตามบริษัท)</button>
  </>;
  return (
    <Modal title="🎨 สไตล์ของฉัน" onClose={onClose} footer={footer}>
      <p className="hint">เลือกแล้วเห็นผลทันที · กดบันทึกเพื่อเก็บไว้กับรหัสผู้ใช้ของคุณ (ใช้ได้ทุกเครื่อง ทุกบริษัท) · ไม่เปลี่ยนหน้าจอของคนอื่น · สีทั้งหมดเป็นชุดพาสเทลที่ตรวจแล้วว่าอ่านง่าย</p>
      <ErrorBox error={err} />
      <div className="sty-form">
        <Group label="ขนาดตัวหนังสือ" name="sty-size">
          {UI_SIZES.map((z) => <Opt key={z.key} name="sty-size" on={v.size === z.key} pick={() => set('size', z.key)}>
            <span className="sty-aa" style={{ fontSize: `${Math.round(14.5 * z.zoom)}px` }}>กข Aa</span><span className="sty-name">{z.label}</span></Opt>)}
        </Group>
        <Group label="สีตัวหนังสือ" name="sty-ink">
          {UI_INKS.map((i) => <Opt key={i.key} name="sty-ink" on={v.ink === i.key} pick={() => set('ink', i.key)}>
            <span className="sty-aa" style={{ color: i.ink }}>กข Aa</span><span className="sty-name">{i.label}</span></Opt>)}
        </Group>
        <Group label="โทนสีหลัก (ปุ่มหลัก เมนู พื้นหลัง)" name="sty-tone">
          <Opt name="sty-tone" on={!v.tone} pick={() => set('tone', '')}><span className="sty-bar" style={{ background: barOf(company.theme) }} /><span className="sty-name">ตามบริษัท</span></Opt>
          {THEMES.map((t) => <Opt key={t.key} name="sty-tone" on={v.tone === t.key} pick={() => set('tone', t.key)}>
            <span className="sty-dot" style={{ background: t.accent }} /><span className="sty-name">{t.label}</span></Opt>)}
        </Group>
        <Group label="แถบสีด้านบน" name="sty-bar">
          <Opt name="sty-bar" on={!v.bar} pick={() => set('bar', '')}><span className="sty-bar" style={{ background: barOf(tone.key) }} /><span className="sty-name">ตามโทนสี</span></Opt>
          {THEMES.map((t) => <Opt key={t.key} name="sty-bar" on={v.bar === t.key} pick={() => set('bar', t.key)}>
            <span className="sty-bar" style={{ background: barOf(t.key) }} /><span className="sty-name">{t.label}</span></Opt>)}
        </Group>
        <Group label="สีหัวเรื่อง" name="sty-head">
          <Opt name="sty-head" on={!v.head} pick={() => set('head', '')}><span className="sty-aa sty-head-auto">หัวเรื่อง</span><span className="sty-name">ตามสีระบบงาน (ซื้อ ขาย การเงิน …)</span></Opt>
          {THEMES.map((t) => <Opt key={t.key} name="sty-head" on={v.head === t.key} pick={() => set('head', t.key)}>
            <span className="sty-aa" style={{ color: t.accent, fontWeight: 700 }}>หัวเรื่อง</span><span className="sty-name">{t.label}</span></Opt>)}
        </Group>
        <div className="sty-row">
          <label className="field"><span className="lbl">แบบอักษร</span>
            <select value={v.font} onChange={(e) => set('font', e.target.value)}>
              <option value="">ตามบริษัท ({THEME_FONTS.find((f) => f.key === company.font)?.label})</option>
              {THEME_FONTS.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
            </select></label>
        </div>
        <Group label="รูปแบบปุ่มและแท็บ" name="sty-look">
          <Opt name="sty-look" on={!v.look} pick={() => set('look', '')}><span className="sty-name">ตามบริษัท ({UI_LOOKS.find((l) => l.key === company.look)?.label})</span></Opt>
          {UI_LOOKS.map((l) => <Opt key={l.key} name="sty-look" on={v.look === l.key} pick={() => set('look', l.key)}>
            <span className="sty-name">{l.label} <span className="muted small">({l.hint})</span></span></Opt>)}
        </Group>
        {/* ผู้ช่วย Buddy (เจ้าของ 15/12/2569): คำอธิบายยาวซ่อนหลัง ⓘ — ไม่ต้องการ ⓘ ปิดได้ (เปิด/ปิดที่แผงผู้ช่วย F1 ได้ด้วย) */}
        <Group label="คำแนะนำ ⓘ บนหน้าจอ" name="sty-hints">
          <Opt name="sty-hints" on={v.hints !== 'off'} pick={() => set('hints', 'on')}><span className="sty-name">แสดง ⓘ — ชี้หรือคลิกอ่านคำอธิบาย</span></Opt>
          <Opt name="sty-hints" on={v.hints === 'off'} pick={() => set('hints', 'off')}><span className="sty-name">ซ่อน ⓘ (คำอธิบายสั้นยังแสดง)</span></Opt>
        </Group>
      </div>
      {dirty && <p className="muted small">กำลังแสดงตัวอย่าง — ยังไม่บันทึก</p>}
    </Modal>
  );
}

const barOf = (key: string) => { const t = THEMES.find((x) => x.key === key) ?? THEMES[0]!; return `linear-gradient(90deg, ${t.bar[0]}, ${t.bar[1]}, ${t.bar[2]})`; };

function Group({ label, name, children }: { label: string; name: string; children: ReactNode }) {
  return <fieldset className="sty-group" role="radiogroup" aria-label={label} data-group={name}><legend>{label}</legend><div className="sty-opts">{children}</div></fieldset>;
}

/** ตัวเลือก = radio จริง (ลูกศรเลื่อนในกลุ่มได้ · หน้าต่างรู้ว่ามีการเปลี่ยนแปลง ปิดแล้วถามก่อน) */
function Opt({ name, on, pick, children }: { name: string; on: boolean; pick: () => void; children: ReactNode }) {
  return <label className={`sty-opt${on ? ' on' : ''}`}><input type="radio" className="sty-radio" name={name} checked={on} onChange={pick} />{children}</label>;
}

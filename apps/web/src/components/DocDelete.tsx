import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { sourceSystemLabel } from '@buddy/core';
import { api } from '../api';
import { Confirm, Field, toast, toastError, useHotkeys } from '../ui';
import { ReasonInput } from './ReasonInput';
import { confirmLeave } from '../unsaved';
import { backSteps } from '../navTrail';

/**
 * ป้าย "เอกสารยกเลิก" สีแดงข้างเลขที่ (ข้อกำหนดเจ้าของ 30/10/2569): เอกสารยังแสดงอยู่ แต่ยอดไม่นำไปใช้ที่ใด และไม่ลงบัญชี
 * คู่กับคลาส `doc-cancelled` ที่หน้าจอ — ตัวเลข/รายการขีดฆ่า
 */
export function CancelStamp({ show, reason }: { show: boolean; reason?: string | null }) {
  if (!show) return null;
  return <span className="cancel-stamp" role="status" title={reason ? `เหตุผล: ${reason}` : undefined}><span>เอกสารยกเลิก</span>{reason ? <small>{`— ${reason}`}</small> : null}</span>;
}

/**
 * ป้าย "มาจาก WTS-POS · อ้างอิง …" (docs/17 B0.1): เอกสารที่ระบบอื่นส่งเข้าผ่าน API — แก้/ยกเลิกที่โปรแกรมต้นทาง
 * (ระดับอนุมัติ 9 ยกเลิก/ลบได้พร้อมเหตุผล) · เซิร์ฟเวอร์ปฏิเสธเองถ้ากดแก้
 */
export function SourceStamp({ doc }: { doc?: { source_system?: string | null; source_ref?: string | null; source_version?: number | null } | null }) {
  if (!doc?.source_system) return null;
  const sys = sourceSystemLabel(doc.source_system);
  const ver = (doc.source_version ?? 1) >= 2 ? ` · v${doc.source_version}` : '';
  return <span className="source-stamp" role="note" title={`แก้หรือยกเลิกที่โปรแกรม ${sys} · ผู้ใช้ระดับอนุมัติ 9 ยกเลิกได้โดยระบุเหตุผล`}>
    <span>{`มาจาก ${sys}`}</span><small>{`อ้างอิง ${doc.source_ref ?? ''}${ver}`}</small></span>;
}

/**
 * ปุ่ม "ลบ" (Alt+D): ลบเอกสารออกจากระบบ — ไม่แสดงที่ใดอีก เลขที่ว่างให้ใช้ใหม่ได้ (ประวัติยังอยู่ในบันทึกการทำงาน)
 * เอกสารที่ยังไม่ยกเลิก: ยกเลิกให้ก่อนแล้วลบในขั้นเดียว · cancelUrl = API ยกเลิกของหน้าจอนั้น
 */
const DEL_NOTE = 'เอกสารจะไม่แสดงในรายการ รายงาน และบัญชีแยกประเภทอีก · เลขที่นี้ว่างให้ใช้ใหม่ได้ · ประวัติการลบเก็บไว้ในบันทึกการทำงาน';
const NOT_CANCELLED = 'เอกสารนี้ยังไม่ได้ยกเลิก — ระบบจะยกเลิกให้ก่อน (ยกเลิกใบสำคัญ คืนสต๊อก ฯลฯ) แล้วจึงลบ';
export function DocDelete({ kind, id, docNo, cancelled, cancelUrl, listPath, canDelete, canCancel, deleteWhy }: {
  kind: 'doc' | 'journal'; id: string | null | undefined; docNo?: string | null; cancelled: boolean; cancelUrl: string; listPath: string; canDelete: boolean; canCancel: boolean;
  /** เหตุที่ลบไม่ได้ (ระดับอนุมัติ/กลุ่ม — HANDOFF 198) */ deleteWhy?: string;
}) {
  const nav = useNavigate();
  const qc = useQueryClient();
  const [ask, setAsk] = useState(false);
  const [reason, setReason] = useState('');
  const allowed = !!id && canDelete && (cancelled || canCancel);
  useHotkeys({ 'Alt+D': allowed ? () => setAsk(true) : undefined });
  const run = async () => {
    if (!reason.trim()) return toast('ระบุเหตุผลที่ลบก่อน', 'warn');
    try {
      if (!cancelled) await api.post(cancelUrl, { reason: reason.trim() });
      const r = await api.post<{ doc_no: string }>(`/api/v1/docs/${kind}/${id}/delete`, { reason: reason.trim() });
      setAsk(false);
      toast(`ลบ ${r.doc_no} แล้ว — ไม่แสดงในระบบอีก เลขที่นี้ว่างให้ใช้ใหม่ได้`);
      // ข้อมูลของเอกสารที่ลบแล้ว (หัว ประวัติ ไฟล์แนบ …) ไม่ต้องโหลดซ้ำ — เซิร์ฟเวอร์ตอบ "ไม่พบ" แล้ว
      const gone = (q: { queryKey: readonly unknown[] }) => JSON.stringify(q.queryKey).includes(String(id));
      await qc.cancelQueries({ predicate: gone });
      await qc.invalidateQueries({ predicate: (q) => !gone(q) });
      qc.removeQueries({ type: 'inactive' });   // หน้าที่กลับไป (แยกประเภท/รายงาน) โหลดใหม่ ไม่แสดงเอกสารที่ลบจากข้อมูลเก่าในเครื่องแวบหนึ่ง
      // กลับหน้าที่เปิดเอกสารนี้มา (บัญชีแยกประเภท/รายงาน/รายการ พร้อมเงื่อนไขเดิม) ข้ามเอกสารชนิดเดียวกันที่เลื่อน ◀▶ ผ่านมา
      // ไม่รู้ว่ามาจากไหน (เปิดตรง/รีเฟรช) = ไปหน้ารายการแบบเดิม (เจ้าของ 10/12/2569)
      const back = backSteps((p) => p.startsWith(`${listPath}/`));
      if (back) nav(back); else nav(listPath, { replace: true });
    } catch (e) { setAsk(false); await qc.invalidateQueries(); toastError(e); }
  };
  return <>
    <button className="danger-outline" disabled={!allowed} onClick={() => setAsk(true)}
      title={!id ? 'บันทึกเอกสารก่อน' : !canDelete || (!cancelled && !canCancel) ? deleteWhy ?? 'ไม่มีสิทธิ์ลบ' : 'ลบเอกสารนี้ออกจากระบบ — เลขที่ว่างให้ใช้ใหม่ (Alt+D)'}>🗑 ลบ <kbd>Alt+D</kbd></button>
    {ask && <Confirm danger title="ลบเอกสาร" okText={cancelled ? 'ลบเอกสาร' : 'ยกเลิกและลบเอกสาร'} onClose={() => setAsk(false)} onOk={run}
      text={<><b>{`ลบ ${docNo ?? ''} ออกจากระบบ?`}</b><br /><span>{DEL_NOTE}</span>
        {!cancelled && <><br /><span className="bad">{NOT_CANCELLED}</span></>}</>}>
      <Field label="เหตุผลที่ลบ" req><ReasonInput value={reason} onChange={setReason} onEnter={() => void run()} /></Field>
    </Confirm>}
  </>;
}

/** ปุ่ม "ปิดหน้าจอ" (Alt+X): ปิดเอกสารนี้กลับหน้าแรก — มีงานค้างให้ยืนยันก่อน */
export function CloseScreen({ dirty }: { dirty?: boolean }) {
  const nav = useNavigate();
  const close = () => { void confirmLeave().then((ok) => { if (ok) nav('/'); }); };
  useHotkeys({ 'Alt+X': close });
  return <button onClick={close} title="ปิดหน้าจอนี้ กลับหน้าแรก (Alt+X)" aria-label="ปิดหน้าจอ">✕<span className="tb-txt"> ปิดหน้าจอ</span></button>;
}

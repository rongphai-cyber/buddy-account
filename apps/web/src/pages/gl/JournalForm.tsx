import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { d, departmentForBranch, fillLineDepartments, fmt, journalTotals, normalizeDrCr, todayIso, userPickedDept } from '@buddy/core';
import { api, type Book, type Department, type Template, type TemplateDetail } from '../../api';
import { bookColor, bookStyle } from '../../bookColor';
import { useCan, useSession } from '../../session';
import { DocLink } from '../../components/DocLink';
import { BookChooser } from '../../components/BookChooser';
import { CancelStamp, SourceStamp } from '../../components/DocDelete';
import { withPrefix } from '../../components/DocNo';
import { AccountCell, useAccounts } from '../../components/AccountCell';
import { Confirm, cx, DateInput, focusStart, DateText, ErrorBox, Field, KeyHints, Lookup, Modal, Money, MoneyInput, navKey, Pill, Tabs, toast, toastError, useHotkeys, useYearSystem } from '../../ui';
import { DocBranch, useDocBranch } from '../../components/DocBranch';
import { LineNoteButton, LineNotePreview, useLineNoteHotkey } from '../../components/Notes';
import { useDocEdit } from '../../components/DocEdit';
import { DocActions } from '../../components/DocPrint';
import { DocVatTab, DocWhtList } from '../../components/DocTaxTabs';
import { useVatAt } from '../../components/VatHistory';
import { StdTextPicker, useStdTexts } from '../../components/StdText';
import { JvChequeTab, JvVatTab, vatPayload, WhtTab, whtPayload, type VatDraft, type WhtDraft } from './JvLinks';
import { TemplateForm, templateToLines, useTemplates } from './Templates';
import { JournalPicker } from '../../components/JournalPicker';
import { ReasonInput } from '../../components/ReasonInput';
import { JobSelect, showJob, useJobs } from '../../components/JobSelect';
import { useBalanceFill } from '../../components/BalanceFill';
import { accountNoOf, AiBillButton, type AiBillResult } from '../../components/AiBill';
import { AttachmentsTab, useAttachTab } from '../../components/Attachments';

const FIX_AT_SOURCE = ' — แก้ที่เอกสารต้นทาง';
/** dept_auto: แผนกที่ระบบเติมให้ (true) / ผู้ใช้เลือกเองหรือบันทึกไว้แล้ว (false) / บรรทัดใหม่ยังไม่เติม (ไม่มี) — packages/core line-department.ts */
type AssetAsk = { voucher_no: string; items: Array<{ group: string; group_name: string; account: string; cost: string; name: string; date: string }> };
let pendingAssetAsk: { forId: string; ask: AssetAsk } | null = null;
/** เปิดทะเบียนทรัพย์สินใหม่ เติมจากรายการในใบสำคัญ (เจ้าของ 10/12/2569) */
const assetUrl = (it: { group: string; cost: string; name: string; date: string }, voucherNo: string) =>
  `/fa/assets/new?${new URLSearchParams({ group: it.group, cost: it.cost, date: it.date, name: it.name, from: voucherNo }).toString()}`;

interface Line { key: number; account_id: string | null; department_id: string | null; dept_auto?: boolean; project_id?: string | null; description: string; debit: string; credit: string; line_note?: string; line_note_print?: boolean }
interface JournalDoc {
  id: string; voucher_no: string; voucher_date: string; description: string | null; reference: string | null; journal_book_id: string; doc_status: string; editable: boolean;
  source_module: string | null; source_header_id: string | null; source_doc_no: string | null; source_doc_class: string | null; created_at: string; updated_at: string; created_by_name: string | null;
  source_system?: string | null; source_ref?: string | null; source_version?: number | null;
  lines: Array<{ account_id: string; department_id: string | null; project_id?: string | null; description: string | null; debit: string; credit: string; line_note?: string | null; line_note_print?: boolean; account_no: string; account_name: string; posting_role: string | null; resolved_from: string | null }>;
}
let seq = 0;
const blank = (): Line => ({ key: ++seq, account_id: null, department_id: null, description: '', debit: '', credit: '' });

/** สมุดรายวัน (JV และเล่มอื่น) — คู่มือบทที่ 15 S-GL-02 */
const TAX_TABS = [['vatP', 'ภาษีซื้อ'], ['vatS', 'ภาษีขาย'], ['wht', 'ภาษีหัก ณ ที่จ่าย'], ['chqP', 'เช็คจ่าย'], ['chqR', 'เช็ครับ']] as const;

/**
 * หน้าจอใบสำคัญใหม่/เดิมใช้คอมโพเนนต์เดียวกัน — ผูก key ตามเลขที่ใบ (และ n ของปุ่ม + ใหม่) ให้เริ่มหน้าจอใหม่ทุกครั้ง
 * (ข้อกำหนดเจ้าของ 01/11/2569: กด + ใหม่ จากใบที่ดูอยู่แล้วรายการเดิมค้าง)
 */
export function JournalFormRoute() {
  const { id } = useParams();
  const [sp] = useSearchParams();
  return <JournalFormPage key={id ?? `new-${sp.get('n') ?? ''}`} />;
}
const newUrl = (book: string, extra = '') => `/gl/journals/new?${book ? `book=${book}&` : ''}n=${Date.now()}${extra}`;

export function JournalFormPage() {
  const { id } = useParams();
  const [sp] = useSearchParams();
  const isNew = !id;
  const nav = useNavigate();
  const qc = useQueryClient();
  const { me } = useSession();
  const books = useQuery({ queryKey: ['books'], queryFn: () => api.get<Book[]>('/api/v1/gl/books') });
  const depts = useQuery({ queryKey: ['departments'], queryFn: () => api.get<Department[]>('/api/v1/departments') });
  const accts = useAccounts();
  const doc = useQuery({ enabled: !isNew, queryKey: ['journal', id], queryFn: () => api.get<JournalDoc>(`/api/v1/gl/journals/${id}`) });
  const br = useDocBranch(isNew ? null : id, (doc.data as { branch_id?: string | null } | undefined)?.branch_id);
  const [vatAsk, setVatAsk] = useState(false);
  const [stdPick, setStdPick] = useState(false);
  // ใบสำคัญที่ลงบัญชีทรัพย์สินถาวร (บัญชีทรัพย์สินของกลุ่มบัญชีทรัพย์สิน) → ถามบันทึกทะเบียนทรัพย์สิน (เจ้าของ 10/12/2569)
  const canAsset = useCan('FA.ASSET');
  const assetGroups = useQuery({ queryKey: ['asset-groups'], enabled: canAsset('add'), retry: false, staleTime: 5 * 60_000,
    queryFn: () => api.get<Array<{ id: string; code: string; name_th: string; asset_account_id: string | null }>>('/api/v1/asset-account-groups') });
  // บันทึกใบใหม่แล้วหน้าจอเปลี่ยนไปใบที่บันทึก (โหลดหน้าใหม่) → ส่งคำถามข้ามไปผ่านตัวแปรระดับโมดูล
  const [assetAsk, setAssetAsk] = useState<AssetAsk | null>(() => { const p = pendingAssetAsk; if (!p || p.forId !== id) return null; pendingAssetAsk = null; return p.ask; });
  const ys = useYearSystem();
  /** S-ME-01: เติมรายการปิดภาษีขาย/ภาษีซื้อของเดือน จากยอดคงเหลือในบัญชี ณ สิ้นเดือน */
  const fillVatClosing = async (month: string) => {
    try {
      const r = await api.get<{ date: string; description: string; lines: Array<{ account_id: string | null; description: string; debit: string; credit: string }>; missing: string | null }>('/api/v1/gl/vat-closing', { month });
      if (!r.lines.length) { toast('ไม่มียอดภาษีขาย/ภาษีซื้อคงเหลือ ณ สิ้นเดือนนี้', 'bad'); return; }
      setLines(r.lines.map((l) => ({ key: ++seq, account_id: l.account_id, department_id: null, description: l.description, debit: d(l.debit).isZero() ? '' : l.debit, credit: d(l.credit).isZero() ? '' : l.credit })));
      setH((x) => ({ ...x, voucher_date: r.date, description: `ปรับปรุงภาษีมูลค่าเพิ่มประจำเดือน ${month.slice(5)}/${ys === 'B' ? Number(month.slice(0, 4)) + 543 : month.slice(0, 4)}` }));
      setDirty(true); setVatAsk(false);
      if (r.missing) toast(`ยังไม่ได้กำหนดบัญชี${r.missing === 'VAT_PAYABLE' ? 'เจ้าหนี้' : 'ลูกหนี้'}กรมสรรพากร — เลือกบัญชีในบรรทัดสุดท้าย หรือกำหนดที่การเชื่อมต่อบัญชี`, 'bad');
    } catch (e) { toastError(e); }
  };
  const [h, setH] = useState({ journal_book_id: sp.get('book') ?? '', voucher_date: me?.work_date ?? todayIso(), description: '', reference: '' });
  // ค่าเริ่มต้นระบบบัญชี ข้อ 2: ลำดับเลขที่แบบ 0 = ผู้ใช้ป้อนเลขที่ใบสำคัญเอง
  const settings = useQuery({ queryKey: ['settings'], queryFn: () => api.get<{ values: Record<string, unknown> }>('/api/v1/settings'), staleTime: 60_000 });
  const manualNo = isNew && settings.data?.values['gl.voucher_numbering'] === '0';
  const usesDept = settings.data?.values['gen.use_department'] !== false;   // ค่าเริ่มต้นของบริษัท "ใช้แผนก" (ไม่ตั้ง = ใช้)
  const [typedNo, setTypedNo] = useState('');
  const [noShown, setNoShown] = useState(true);   // ยังไม่แตะช่อง = แสดงเลขอัตโนมัติถัดไป (สีจาง)
  const [lines, setLines] = useState<Line[]>([blank(), blank()]);
  const [err, setErr] = useState<unknown>(null);
  const [tab, setTab] = useState('lines');
  const fileTab = useAttachTab('journal', id);
  useLineNoteHotkey();
  const [cancelAsk, setCancelAsk] = useState(false);
  const [leaveAsk, setLeaveAsk] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  // รายละเอียดภาษีที่ป้อนในแท็บก่อนบันทึกใบสำคัญใหม่ — ส่งไปพร้อมใบสำคัญ (บันทึกในทรานแซกชันเดียวกัน)
  const [drafts, setDrafts] = useState<{ vat: VatDraft[]; wht: WhtDraft[] }>({ vat: [], wht: [] });
  const [taxFlow, setTaxFlow] = useState<{ andNew: boolean } | null>(null);
  const [autoOpen, setAutoOpen] = useState(0);
  const [resume, setResume] = useState<{ andNew: boolean; skip: boolean } | null>(null);
  const [nextNo, setNextNo] = useState('');
  // ช่องเลขที่ (ข้อกำหนดเจ้าของ): แสดงตัวนำหน้าของสมุดไว้ให้ คีย์เลขเองได้ · ไม่คีย์ = เลขอัตโนมัติ (ยกเว้นบริษัทตั้ง "ป้อนเลขเอง")
  const noPrefix = (nextNo.match(/^\D*/)?.[0] ?? '');
  const ownNo = typedNo.trim() && typedNo.trim().toUpperCase() !== noPrefix.toUpperCase() ? typedNo.trim() : '';
  const [saves, setSaves] = useState(0); // นับครั้งที่บันทึก — ให้ดึงเลขที่ถัดไปใหม่หลัง "บันทึก+ใหม่"
  const gridRef = useRef<HTMLDivElement>(null);
  const can = useCan('GL.JNL');
  const editBase = (isNew ? can('add') : can('edit')) && (isNew || !!doc.data?.editable);
  // ใบสำคัญที่บันทึกแล้ว: ดูอย่างเดียวจนกด แก้ไข (Alt+E) · Enter ช่องสุดท้าย = ถามบันทึก (ข้อกำหนดเจ้าของ)
  const ed = useDocEdit({ id, allowed: !isNew && editBase, dirty, word: 'ใบสำคัญ', preferNew: true, onSave: (n) => void save(!!n), onDiscard: () => { void qc.refetchQueries({ queryKey: ['journal', id] }); setDirty(false); } });
  // ใบใหม่ที่ยังไม่รู้สมุด (เปิดจากแถบ "ทุกสมุดรายวัน"): เลือกสมุดก่อน — ฟอร์มล็อกทั้งใบจนกว่าจะเลือก (เจ้าของ 03/12/2569 · docs/18 ข้อ 3)
  const needBook = isNew && !h.journal_book_id && (books.data?.length ?? 0) > 1;
  const editable = editBase && !ed.locked && !needBook;
  // ต้นแบบวิธีการบันทึก (S-GL-05): เลือกจาก 🔍/F4 ที่ช่องเลขที่ใบสำคัญ หรือขึ้นอัตโนมัติตามต้นแบบของสมุด (S-GL-09)
  const templates = useTemplates();
  const [tplPick, setTplPick] = useState<string | null>(null);
  const [tplAdd, setTplAdd] = useState<string | null>(null);
  // ถามก่อนแทนรายการที่ป้อนไว้ (ใช้ร่วมกับต้นแบบและคัดลอกจากใบสำคัญอื่น)
  const [replaceAsk, setReplaceAsk] = useState<{ title: string; okText: string; apply: () => void } | null>(null);
  const [copyPick, setCopyPick] = useState(false);
  const bookTplId = isNew ? books.data?.find((b) => b.id === h.journal_book_id)?.template_id ?? null : null;
  const bookTpl = useQuery({ enabled: !!bookTplId, queryKey: ['template', bookTplId], queryFn: () => api.get<TemplateDetail>(`/api/v1/gl/templates/${bookTplId}`) });
  // คำอธิบายหัวใบสำคัญ = ค่าเริ่มต้นของคำอธิบายทุกบรรทัด (เจ้าของ 17/11/2569 — ไปแสดงในบัญชีแยกประเภท) · บรรทัดที่แก้เองแล้วไม่ทับ
  const headDesc = (ls: Line[], desc = h.description): Line[] => ls.map((l) => (l.description ? l : { ...l, description: desc }));
  const freshLines = (t?: TemplateDetail | null, desc = h.description): Line[] => headDesc(t?.lines.length ? templateToLines(t).map((l) => ({ ...l, key: ++seq })) : [blank(), blank()], desc);
  const setHeadDescription = (v: string) => {
    const prev = h.description;
    setDirty(true); setH((x) => ({ ...x, description: v }));
    // บรรทัดที่ยังว่าง หรือยังเป็นคำอธิบายหัวเดิม ให้ตามคำอธิบายหัวใหม่
    setLines((ls) => ls.map((l) => (!l.description || l.description === prev ? { ...l, description: v } : l)));
  };
  const linesBlank = lines.every((l) => !l.account_id && !l.debit && !l.credit && (!l.description || l.description === h.description));
  const applyTemplate = (t: TemplateDetail) => {
    setLines(freshLines(t)); setDirty(true); setReplaceAsk(null);
    const missing = t.lines.some((l) => !l.amount || d(l.amount).isZero());
    toast(`ใช้ต้นแบบ ${t.code} แล้ว${missing ? ' — ป้อนจำนวนเงินที่ยังว่าง' : ''}`);
    // ไปที่ช่องจำนวนเงินแรกที่ยังว่าง (ไม่มีก็ไปช่องคำอธิบาย)
    setTimeout(() => {
      const g = gridRef.current;
      const firstEmpty = missing ? [...(g?.querySelectorAll<HTMLInputElement>('tbody tr') ?? [])].map((tr) => [...tr.querySelectorAll<HTMLInputElement>('input.num')]).find((xs) => xs.every((x) => !x.value))?.[0] : undefined;
      (firstEmpty ?? document.querySelector<HTMLInputElement>('#jv-desc'))?.focus();
    }, 0);
  };
  const pickTemplate = async (tid: string) => {
    setTplPick(null);
    try {
      const t = await qc.fetchQuery({ queryKey: ['template', tid], queryFn: () => api.get<TemplateDetail>(`/api/v1/gl/templates/${tid}`), staleTime: 0 });
      if (linesBlank) applyTemplate(t); else setReplaceAsk({ title: `ใช้ต้นแบบ ${t.code}`, okText: 'แทนด้วยต้นแบบ', apply: () => applyTemplate(t) });
    } catch (e) { toastError(e); }
  };
  // คัดลอกรายการจากใบสำคัญอื่น (S-GL-06): เอาบรรทัดบัญชีมาทั้งหมด ผู้ใช้ป้อนวันที่ใหม่แล้วบันทึกเป็นใบใหม่
  // ปุ่ม 📋 คัดลอก: ใบใหม่รับรายการ คำอธิบาย อ้างอิง ของใบเดิม (เลขที่ใหม่ วันที่ทำการ ภาษีต้องป้อนใหม่)
  const copyFrom = sp.get('copy');
  useEffect(() => {
    if (!isNew || !copyFrom) return;
    api.get<JournalDoc>(`/api/v1/gl/journals/${copyFrom}`).then((src) => { applyCopy(src); setH((x) => ({ ...x, journal_book_id: src.journal_book_id, description: src.description ?? '', reference: src.reference ?? '' })); toast(`คัดลอกรายการจาก ${src.voucher_no} แล้ว — ตรวจแล้วกด F9 เพื่อบันทึกเป็นใบใหม่`); }).catch(setErr);
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  // เสนอใบสำคัญจากรายการธนาคาร (HANDOFF 229 — ค่าธรรมเนียม ดอกเบี้ย ฯลฯ ที่มีในธนาคารแต่ยังไม่บันทึก): เติมวันที่ คำอธิบาย บรรทัดบัญชี — ผู้ใช้ตรวจแล้วกด F9 เอง (ระบบไม่บันทึกเอง)
  const bankLine = sp.get('bank_line');
  useEffect(() => {
    if (!isNew || !bankLine) return;
    api.get<{ voucher_date: string; description: string; reference: string; lines: Array<{ account_id: string | null; description: string; debit: string; credit: string }>; type_th: string; missing_account: boolean }>(`/api/v1/bank-statements/lines/${bankLine}/suggest`)
      .then((s) => {
        setLines(s.lines.map((l) => ({ key: ++seq, account_id: l.account_id, department_id: null, description: l.description, debit: l.debit, credit: l.credit })));
        setH((x) => ({ ...x, voucher_date: s.voucher_date, description: s.description, reference: s.reference }));
        setDirty(true);
        toast(`เติมรายการ${s.type_th}จากรายการธนาคารแล้ว — ${s.missing_account ? 'เลือกบัญชีในบรรทัดที่ยังว่าง แล้ว' : 'ตรวจบัญชีและจำนวนเงิน แล้ว'}กด F9 เพื่อบันทึก`, s.missing_account ? 'warn' : 'ok');
      }).catch(setErr);
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  const applyCopy = (src: JournalDoc) => {
    setLines(src.lines.map((l) => ({ key: ++seq, account_id: l.account_id, department_id: l.department_id, project_id: l.project_id ?? null, description: l.description || h.description || src.description || '', debit: d(l.debit).isZero() ? '' : d(l.debit).toFixed(2), credit: d(l.credit).isZero() ? '' : d(l.credit).toFixed(2) })));
    if (!h.description && src.description) setH((x) => ({ ...x, description: src.description ?? '' }));
    setDirty(true); setReplaceAsk(null);
    toast(`คัดลอกรายการจาก ${src.voucher_no} แล้ว — ตรวจวันที่และจำนวนเงินก่อนบันทึก`);
    setTimeout(() => document.querySelector<HTMLInputElement>('.head-grid .date-in input')?.focus(), 0);
  };
  const pickCopy = async (jid: string) => {
    setCopyPick(false);
    try {
      const src = await api.get<JournalDoc>(`/api/v1/gl/journals/${jid}`);
      if (!src.lines.length) { toast(`ใบสำคัญ ${src.voucher_no} ไม่มีรายการบัญชีให้คัดลอก`, 'warn'); return; }
      if (linesBlank) applyCopy(src); else setReplaceAsk({ title: `คัดลอกรายการจาก ${src.voucher_no}`, okText: 'แทนด้วยรายการที่คัดลอก', apply: () => applyCopy(src) });
    } catch (e) { toastError(e); }
  };
  useEffect(() => {
    if (isNew && bookTpl.data && linesBlank) setLines(freshLines(bookTpl.data));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isNew, bookTpl.data]);

  // สมุดเดียว: เลือกให้เลย · หลายสมุด: ให้ผู้ใช้เลือกจากแถบก่อน (ไม่ตั้งเป็นสมุดทั่วไปเอง)
  useEffect(() => {
    if (isNew && !h.journal_book_id && books.data?.length === 1) setH((x) => ({ ...x, journal_book_id: books.data![0]!.id }));
  }, [books.data, isNew, h.journal_book_id]);
  useEffect(() => {
    if (!doc.data) return;
    setH({ journal_book_id: doc.data.journal_book_id, voucher_date: doc.data.voucher_date, description: doc.data.description ?? '', reference: doc.data.reference ?? '' });
    setLines(doc.data.lines.map((l) => ({ key: ++seq, account_id: l.account_id, department_id: l.department_id, dept_auto: false, project_id: l.project_id ?? null, description: l.description ?? '', line_note: String(l.line_note ?? ''), line_note_print: !!l.line_note_print, debit: d(l.debit).isZero() ? '' : l.debit, credit: d(l.credit).isZero() ? '' : l.credit })));
    setDirty(false);
  }, [doc.data]);
  useEffect(() => {
    if (!isNew || !h.journal_book_id || !h.voucher_date) return;
    api.get<{ voucher_no: string }>('/api/v1/gl/journals-next-no', { book_id: h.journal_book_id, date: h.voucher_date }).then((r) => setNextNo(r.voucher_no)).catch(() => setNextNo(''));
  }, [isNew, h.journal_book_id, h.voucher_date, saves]);

  // minus sign = wrong side: totals/F2/save read the moved amount at once; the cell moves when the cursor leaves it (owner 04/12/2569)
  const effLines = useMemo(() => lines.map(normalizeDrCr), [lines]);
  const totals = useMemo(() => journalTotals(effLines), [effLines]);
  const setLine = (k: number, p: Partial<Line>) => { setDirty(true); setLines((ls) => ls.map((l) => (l.key === k ? { ...l, ...p } : l))); };
  const flipLine = (k: number) => setLines((ls) => ls.map((l) => (l.key === k ? normalizeDrCr(l) : l)));
  const jobs = useJobs();
  const jobOn = showJob(jobs.enabled, ...lines.map((l) => l.project_id));
  const addLine = () => {
    // บรรทัดใหม่: คำอธิบายเดิม · ไม่ใส่ยอดต่างให้เอง (เจ้าของ 04/12/2569 — ยังคีย์ไม่หมด · ต้องการยอดให้ดุลกด F2)
    (document.activeElement as HTMLElement | null)?.blur?.();
    setTimeout(() => {
      const n = blank();
      setLines((ls) => {
        n.description = h.description || (ls.at(-1)?.description ?? '');   // คำอธิบายหัวก่อน (เจ้าของ 17/11/2569) · ไม่มีคำอธิบายหัว = ตามบรรทัดก่อน
        // แผนก: บริษัทใช้แผนก = ตัวเติมด้านล่างเติมให้ (สาขาด้านบน → บรรทัดก่อน — เจ้าของ 03/12/2569) · ไม่ใช้แผนก = ตามบรรทัดก่อน (01/11/2569)
        if (!usesDept) n.department_id = ls.at(-1)?.department_id ?? null;
        n.project_id = ls.at(-1)?.project_id ?? null;   // Job ตามบรรทัดก่อน (เจ้าของ 17/11/2569)
        return [...ls, n];
      });
      setTimeout(() => gridRef.current?.querySelector<HTMLInputElement>(`tr[data-k="${n.key}"] input`)?.focus(), 0);
    }, 0);
  };
  /** Enter ที่ช่องเครดิตของบรรทัดที่มีบัญชีแต่ยังไม่มียอด → ไม่ไปบรรทัดถัดไป (ข้อกำหนดเจ้าของ 01/11/2569) */
  const amountMissing = (t: HTMLElement) => {
    if (t.dataset.credit == null) return false;
    const tr = t.closest<HTMLTableRowElement>('tr[data-k]');
    const l = lines.find((x) => String(x.key) === tr?.dataset.k);
    if (!l?.account_id || !d(l.debit || 0).isZero() || !d(l.credit || 0).isZero()) return false;
    const dr = tr?.querySelectorAll<HTMLInputElement>('input[inputmode=decimal]')[0];
    toast('ป้อนยอดเดบิตหรือเครดิตของบรรทัดนี้ก่อน', 'warn', dr ?? t);
    dr?.focus();
    return true;
  };
  /** รายการครบ: มีบัญชีทุกบรรทัดที่มียอด อย่างน้อย 2 บรรทัด และเดบิต = เครดิต */
  const complete = () => { const used = effLines.filter((l) => d(l.debit || 0).gt(0) || d(l.credit || 0).gt(0)); return used.length >= 2 && used.every((l) => l.account_id) && totals.balanced; };
  /** จากหัวใบสำคัญไปช่องเลขที่บัญชีบรรทัดแรกที่ยังว่าง (หรือบรรทัดแรก) */
  const toLines = () => {
    if (tab !== 'lines') setTab('lines');
    setTimeout(() => {
      const rows = [...(gridRef.current?.querySelectorAll<HTMLTableRowElement>('tbody tr[data-k]') ?? [])];
      const empty = rows.find((r) => !lines.find((l) => String(l.key) === r.dataset.k)?.account_id) ?? rows[0];
      const el = empty?.querySelector<HTMLInputElement>('input:not([disabled])');
      if (el) { el.focus(); el.select?.(); } else ed.end();
    }, 0);
  };
  const delLine = (k: number) => { setDirty(true); setLines((ls) => (ls.length > 1 ? ls.filter((l) => l.key !== k) : [blank()])); };

  const save = async (andNew = false, skipTaxCheck = false) => {
    if (!editable || busy) return;
    if (!h.journal_book_id) { setErr(new Error('เลือกสมุดรายวัน (แถบด้านบน) ก่อนบันทึก')); return; }
    // บรรทัดบัญชีภาษีซื้อ/ขาย/หัก ณ ที่จ่ายที่ยังไม่ได้ป้อนรายละเอียด (เลขที่ใบกำกับ ผู้ขาย …) — ถามก่อนบันทึก (ใบสำคัญใหม่)
    if (isNew && !skipTaxCheck) {
      const got = { vatP: drafts.vat.filter((v) => v.kind === 'P').reduce((t, v) => t.plus(d(v.vat_amount || 0)).plus(d(v.nonclaim_vat || 0)), d(0)),
        vatS: drafts.vat.filter((v) => v.kind === 'S').reduce((t, v) => t.plus(d(v.vat_amount || 0)), d(0)), wht: drafts.wht.reduce((t, w) => t.plus(d(w.tax_amount || 0)), d(0)) };
      const gaps = (['vatP', 'vatS', 'wht'] as const).filter((k) => sums[k].gt(0) && got[k].lt(sums[k]))
        .map((k) => ({ key: k, label: TAX_TABS.find(([x]) => x === k)![1], line: sums[k].toFixed(2), entered: got[k].toFixed(2) }));
      // ข้อกำหนดเจ้าของ 01/11/2569: เปิดหน้าต่างป้อนรายละเอียดทันที (ไม่ต้องกด + ป้อนรายละเอียด) · ตกลงแล้วบันทึกต่อ · ข้ามได้ (บันทึกโดยไม่เข้าแฟ้มภาษี)
      if (gaps.length) { setTaxFlow({ andNew }); setTab(gaps[0]!.key); setAutoOpen((n) => n + 1); return; }
    }
    setErr(null); setBusy(true);
    const body = { ...h, branch_id: br.body, voucher_no: ownNo || (manualNo ? null : undefined), description: h.description || null, reference: h.reference || null, lines: effLines.map((l) => ({ account_id: l.account_id, department_id: l.department_id, project_id: l.project_id ?? null, description: l.description || null, debit: l.debit || '0', credit: l.credit || '0', line_note: l.line_note || null, line_note_print: !!l.line_note_print })),
      ...(isNew ? { vat: drafts.vat.map(vatPayload), wht: drafts.wht.map(whtPayload) } : {}) };
    try {
      const r = isNew ? await api.post<{ id: string; voucher_no: string }>('/api/v1/gl/journals', body) : await api.put<{ id: string; voucher_no: string }>(`/api/v1/gl/journals/${id}`, body);
      toast(`บันทึกใบสำคัญ ${r.voucher_no} แล้ว${isNew && (drafts.vat.length || drafts.wht.length) ? ' พร้อมรายการภาษี' : ''}`); setSaves((n) => n + 1);
      if (isNew && assetGroups.data?.length) {
        const items = effLines.filter((l) => l.account_id && d(l.debit || 0).gt(0)).flatMap((l) => {
          const g = assetGroups.data!.find((x) => x.asset_account_id === l.account_id);
          const acc = acctOf(l.account_id);
          return g ? [{ group: g.id, group_name: `${g.code} ${g.name_th}`, account: acc ? `${acc.account_no} ${acc.name_th}` : '', cost: d(l.debit).toFixed(2), name: l.description || h.description || '', date: h.voucher_date }] : [];
        });
        if (items.length) { const ask = { voucher_no: r.voucher_no, items }; if (andNew) setAssetAsk(ask); else pendingAssetAsk = { forId: r.id, ask }; }
      }
      setDirty(false); if (!isNew) ed.lock(); setDrafts({ vat: [], wht: [] }); setTab('lines');
      qc.invalidateQueries({ queryKey: ['journals'] }); qc.invalidateQueries({ queryKey: ['journal', r.id] }); qc.invalidateQueries({ queryKey: ['accounts', 'bal'] }); qc.invalidateQueries({ queryKey: ['jv-last-desc'] });
      if (andNew || isNew) { setLines(andNew ? freshLines(bookTpl.data, '') : [blank(), blank()]); setH((x) => ({ ...x, description: '', reference: '' })); if (andNew) focusStart(); if (!andNew) nav(`/gl/journals/${r.id}`, { replace: true }); else nav(`/gl/journals/new?book=${h.journal_book_id}`, { replace: true }); }
    } catch (e) { setErr(e); } finally { setBusy(false); }
  };
  // ป้อนภาษีแล้ว/ข้าม → บันทึกต่อ (ตรวจยอดภาษีประเภทถัดไปอีกรอบ) — รอ state รายการภาษีใหม่ก่อน
  useEffect(() => { if (!resume) return; const r = resume; setResume(null); setTaxFlow(null); void save(r.andNew, r.skip); });
  const leave = (to: string) => (dirty && editable ? setLeaveAsk(to) : nav(to));
  useHotkeys({
    F9: () => save(), 'Ctrl+S': () => save(), 'Ctrl+Enter': () => save(true), 'Alt+C': () => !isNew && editBase && can('cancel') && setCancelAsk(true), 'Ctrl+F6': () => isNew && setCopyPick(true),
    'Ctrl+Insert': addLine, 'Alt+N': () => leave(newUrl(h.journal_book_id)), Escape: () => leave(`/gl/journals${h.journal_book_id ? `?book=${h.journal_book_id}` : ''}`),
  }, [h, lines, editable, editBase, dirty, busy, drafts], { inFields: ['Escape'] });   // Esc ในช่องก็ปิดใบสำคัญได้ (HANDOFF 211)

  const acctOf = (aid: string | null) => accts.data?.find((a) => a.id === aid);
  // แผนกรายบรรทัดเติมให้เอง (เจ้าของ 03/12/2569 docs/18 ข้อ 3): แผนกของสาขาด้านบน → บรรทัดก่อน · ไม่ทับที่เลือกเอง · เปลี่ยนสาขา = ค่าที่เติมให้ตาม
  const branchDept = useMemo(() => departmentForBranch(me?.branches.find((b) => b.id === br.value), depts.data), [me?.branches, br.value, depts.data]);
  useEffect(() => {
    if (!editable || !settings.data || !depts.data || !accts.data) return;
    setLines((ls) => fillLineDepartments(ls, { branchDept, companyUsesDept: usesDept, needsDept: (l) => !!acctOf(l.account_id)?.use_department }));
  }, [lines, branchDept, usesDept, editable, settings.data, depts.data, accts.data]);   // eslint-disable-line react-hooks/exhaustive-deps
  // ยอดที่ทำให้ดุล กด F2 เท่านั้น (owner 03/12/2569 + no auto-fill 04/12/2569, docs/18 sec 3)
  useBalanceFill({ gridRef, rows: effLines, enabled: editable && tab === 'lines',
    apply: (k, side, amt) => setLine(Number(k), side === 'debit' ? { debit: amt, credit: '' } : { credit: amt, debit: '' }) });
  // บรรทัดบัญชีภาษีซื้อ/ภาษีขาย/เช็คจ่าย/เช็ครับล่วงหน้า → แท็บป้อนรายละเอียด (S-GL-03 / S-GL-04)
  const roles = useQuery({ queryKey: ['default-accounts'], queryFn: () => api.get<Array<{ role: string; account_id: string }>>('/api/v1/gl/default-accounts') });
  const roleSum = (role: string, side: 1 | -1) => { const acc = roles.data?.find((r) => r.role === role)?.account_id; return acc ? lines.filter((l) => l.account_id === acc).reduce((t, l) => t.plus(d(l.debit || 0).minus(d(l.credit || 0)).times(side)), d(0)) : d(0); };
  // แท็บแสดงตลอด (ใบสำคัญใหม่ด้วย) พร้อมยอดบรรทัดบัญชีนั้น — ข้อกำหนดเจ้าของ 30/10/2569
  /**
   * บิล → ร่างบรรทัดใบสำคัญ (HANDOFF 171 · เจ้าของ 22/11/2569 ข้อ 2): บิลซื้อ (ผู้ขายไม่ใช่บริษัทนี้) = เดบิตรายการตามบิล (บัญชีจากรหัสที่เลือก) + ภาษีซื้อ · เครดิตยอดสุทธิ (+ ภาษีหัก ณ ที่จ่ายค้างจ่าย) เลือกบัญชีเอง
   * บิลขาย (ผู้ขายคือบริษัทนี้) = กลับข้าง: เครดิตรายการ + ภาษีขาย · เดบิตยอดรวม (เงินสด/ธนาคาร/ลูกหนี้ เลือกเอง) — ยอดก่อน VAT ตามประเภทราคาในบิล
   */
  const applyBill = (r: AiBillResult & { seller_check?: { status: string } }) => {
    const b = r.bill, sale = r.seller_check?.status === 'same' || r.seller_check?.status === 'misread';
    const role = (x: string) => roles.data?.find((q) => q.role === x)?.account_id ?? null;
    const accOf = (l: AiBillResult['lines'][number]) => { const no = accountNoOf(l); return no ? accts.data?.find((a) => a.account_no === no)?.id ?? null : null; };
    const vat = d(b.vat_amount ?? 0), sum = b.lines.reduce((t, l) => t.plus(d(l.amount || 0)), d(0));
    // ยอดก่อน VAT ของแต่ละบรรทัด: ราคารวม VAT = หักสัดส่วน VAT ออก (เศษสตางค์ไปบรรทัดสุดท้าย)
    const net = b.price_type === '1' && !vat.isZero() ? sum.minus(vat) : sum;
    const parts = b.lines.map((l) => (sum.isZero() ? d(0) : d(l.amount || 0).times(net).div(sum).toDecimalPlaces(2)));
    if (parts.length) parts[parts.length - 1] = parts.at(-1)!.plus(net.minus(parts.reduce((t, x) => t.plus(x), d(0))));
    const wht = b.wht ? d(b.wht.amount) : d(0), total = net.plus(vat);
    const side = (v: ReturnType<typeof d>, dr: boolean) => (dr ? { debit: v.toFixed(2), credit: '' } : { debit: '', credit: v.toFixed(2) });
    const desc = (x: string) => x.slice(0, 200);
    const out: Line[] = [
      ...r.lines.map((l, i) => ({ ...blank(), account_id: accOf(l), description: desc(l.description), ...side(parts[i]!, !sale) })),
      ...(vat.gt(0) ? [{ ...blank(), account_id: role(sale ? 'OUTPUT_VAT' : 'INPUT_VAT'), description: desc(((sale ? 'ภาษีขาย' : 'ภาษีซื้อ') + ' ' + b.doc_no).trim()), ...side(vat, !sale) }] : []),
      ...(wht.gt(0) && !sale ? [{ ...blank(), account_id: role('WHT_PAYABLE'), description: desc(('ภาษีหัก ณ ที่จ่าย ' + b.doc_no).trim()), ...side(wht, false) }] : []),
      { ...blank(), account_id: null, description: desc(((sale ? b.buyer.name : b.supplier.name) + ' ' + b.doc_no).trim()), ...side(total.minus(sale ? 0 : wht), sale) },
    ];
    setLines((ls) => [...ls.filter((l) => l.account_id || d(l.debit || 0).gt(0) || d(l.credit || 0).gt(0)), ...out]);
    setH((x) => ({ ...x, ...(b.doc_date ? { voucher_date: b.doc_date } : {}), ...(!x.description ? { description: desc(((sale ? 'ขาย ' : 'ซื้อ ') + (sale ? b.buyer.name : b.supplier.name) + ' ' + b.doc_no).trim()) } : {}), ...(!x.reference && b.doc_no ? { reference: b.doc_no.slice(0, 30) } : {}) }));
    setDirty(true);
    const missing = out.filter((l) => !l.account_id).length;
    return void toast(`เติมจาก${sale ? 'บิลขาย' : 'บิลซื้อ'}แล้ว — เลือกเลขที่บัญชีอีก ${missing} บรรทัด (บรรทัดยอดรวม: ${sale ? 'เงินสด/ธนาคาร/ลูกหนี้' : 'เงินสด/ธนาคาร/เจ้าหนี้'})${vat.gt(0) ? ' · กรอกรายละเอียดภาษีที่แท็บภาษี' : ''} · ตรวจยอดก่อนบันทึก`);
  };
  const sums = { vatP: roleSum('INPUT_VAT', 1), vatS: roleSum('OUTPUT_VAT', -1), wht: roleSum('WHT_PAYABLE', -1), chqP: roleSum('CHEQUE_PAID', -1), chqR: roleSum('CHEQUE_RECEIVED', 1) };
  const tabEditable = isNew ? editable : !!doc.data && doc.data.doc_status === 'N' && doc.data.editable;
  const linkInfo = { id: id ?? null, no: doc.data?.voucher_no ?? '', date: String(h.voucher_date).slice(0, 10) };
  const issueLines = new Set(((err as { issues?: Array<{ line?: number }> })?.issues ?? []).map((i) => i.line).filter((x) => x !== undefined));
  const book = books.data?.find((b) => b.id === h.journal_book_id);
  // ช่องคำอธิบาย (เจ้าของ 10/12/2569 ครั้งที่ 2): คำอธิบายของใบที่บันทึกล่าสุดในเล่มนี้ขึ้นเป็นตัวอักษรสีเทา (Enter/Tab = ใช้ต่อ · คีย์ทับ = ใหม่)
  // + คำอธิบายมาตรฐานของเล่มนี้ที่ผู้ใช้กำหนดไว้ (🔍/F4) — ไม่เก็บ/ไม่แนะนำคำที่เคยคีย์ทั้งหมด
  const lastDesc = useQuery({ queryKey: ['jv-last-desc', h.journal_book_id], enabled: isNew && editable && !!h.journal_book_id, queryFn: () => api.get<{ text: string | null }>('/api/v1/gl/journal-last-description', { book: h.journal_book_id }) });
  const descHint = isNew && editable && !h.description ? (lastDesc.data?.text ?? '') : '';
  const stdScreen = book ? `GL.JNL.${book.code}` : null;
  const std = useStdTexts(editable ? stdScreen : null);
  // ต้องเลือกเลขที่บัญชีก่อนคีย์จำนวนเงิน (คลิกเมาส์ข้ามไปช่องเงินได้ → พากลับช่องเลขที่บัญชี · เจ้าของ 10/12/2569)
  const needAccount = (l: { key: number; account_id: string | null }) => (e: { currentTarget: HTMLInputElement }) => {
    if (l.account_id || !editable) return;
    e.currentTarget.blur();
    toast('เลือกเลขที่บัญชีของบรรทัดนี้ก่อน แล้วจึงคีย์จำนวนเงิน', 'bad');
    setTimeout(() => gridRef.current?.querySelector<HTMLInputElement>(`tr[data-k="${l.key}"] .lk-in input`)?.focus(), 10);
  };
  // ปรับปรุง VAT ประจำเดือน: เฉพาะสมุดรายวันทั่วไป (00/JV) ใบใหม่ และบริษัทจด VAT ณ วันที่ใบสำคัญ — ย้ายจากปุ่ม % ข้างเลขที่ขึ้นแถบเครื่องมือ (เจ้าของ 10/12/2569)
  const vatAtDate = useVatAt(isNew ? h.voucher_date : null);
  const canVatClose = isNew && editable && !!book && (book.code === '00' || book.prefix?.toUpperCase() === 'JV') && vatAtDate.data?.registered === true;
  const j = doc.data;
  /** ใบสำคัญที่ระบบลงจากเอกสาร (แก้ที่เอกสารต้นทาง) */
  const fromDoc = !!j?.source_header_id && !j.editable;
  return (
    <div className={cx('page jv-page', book && 'book-colored', j?.doc_status === 'C' && 'doc-cancelled', tab === 'lines' && 'jv-fill')} data-tone="gl" style={bookStyle(bookColor(book))}>
      <div className="doc-title">
        <div className="jv-title">
          <p className="eyebrow">บัญชี › ลงประจำวัน › {book ? `${book.code} ${book.name_th}` : 'สมุดรายวัน'}</p>
          <div className="title-row"><h1 className="mono">{isNew ? (nextNo || 'ใบสำคัญใหม่') : j?.voucher_no}</h1><CancelStamp show={j?.doc_status === 'C'} /><SourceStamp doc={j} />
            {/* สมุดรายวันทุกเล่มเป็นแถบตลอด (เจ้าของ 17/11/2569): ใบใหม่ = เปลี่ยนสมุดของใบนี้ · ใบที่บันทึกแล้ว = ไปรายการของสมุดที่กด
                (เลือกดูใบเดิมหรือกด + บันทึกใบสำคัญ ต่อ · มีการแก้ค้างถามก่อนออก) */}
            <Tabs className="book-tabs" active={h.journal_book_id}
              onChange={(k) => { if (!isNew) { leave(`/gl/journals?book=${k}`); return; } if (k !== h.journal_book_id) { setDirty(true); setH({ ...h, journal_book_id: k }); } }}
              tabs={(books.data ?? []).map((b) => ({ key: b.id, label: `${b.prefix} ${b.name_th}`, color: bookColor(b),
                title: isNew ? (b.id === h.journal_book_id ? `กำลังบันทึกลง${b.name_th}` : `เปลี่ยนเป็น${b.name_th}`) : `ไปรายการใบสำคัญของ${b.name_th}` }))} />
          </div>
        </div>
        <div className="doc-state">
          <DocBranch value={br.value} onChange={(v) => { br.set(v); setDirty(true); }} disabled={!editable} />
          {isNew && <Pill tone="d">ใหม่ — ยังไม่บันทึก</Pill>}
          {j && j.doc_status === 'C' && <Pill tone="c">ยกเลิกแล้ว</Pill>}
          {j && j.doc_status === 'N' && <Pill tone="m">ลงบัญชีแล้ว</Pill>}
          {j && !j.editable && j.doc_status === 'N' && <Pill tone="x">มาจาก {j.source_doc_class ?? j.source_module ?? 'ระบบอื่น'} {j.source_doc_no && <DocLink id={j.source_header_id} no={j.source_doc_no} cls={j.source_doc_class} />}{FIX_AT_SOURCE}</Pill>}
          {dirty && editable && <Pill tone="d">มีการแก้ไขที่ยังไม่บันทึก</Pill>}
        </div>
      </div>
      <div className="toolbar" role="toolbar" aria-label="แถบเครื่องมือ">
        <div className="tb-group">
          <button onClick={() => leave(newUrl(h.journal_book_id))} title="ใบใหม่ (Alt+N) — หน้าจอว่าง เริ่มคีย์ใหม่">+ ใหม่</button>
          {!isNew && <button onClick={() => leave(newUrl(h.journal_book_id, `&copy=${id}`))} title="คัดลอกรายการของใบสำคัญนี้ไปเป็นใบใหม่ (เลขที่ใหม่ วันที่ทำการ)">📋 คัดลอก</button>}
          <button className="primary" disabled={!editable || busy} onClick={() => save()} title="บันทึก (F9 / Ctrl+S)">บันทึก <kbd>F9</kbd></button>
          {ed.editButton}
          <button disabled={!editable || busy} onClick={() => save(true)} title="บันทึกแล้วขึ้นใบใหม่ (Ctrl+Enter)">บันทึก+ใหม่</button>
        </div>
        <div className="tb-group">
          <button disabled={isNew || !editBase || !can('cancel')} onClick={() => setCancelAsk(true)} title={can('cancel') ? 'ยกเลิกเอกสาร (Alt+C)' : 'ไม่มีสิทธิ์ยกเลิกเอกสาร'}>ยกเลิกเอกสาร</button>
          <DocActions kind="journal" id={isNew ? undefined : id} menu="GL.JNL" typeId={h.journal_book_id} dirty={dirty}
            del={j && !j.source_header_id && (!j.source_module || j.source_module === 'GL') ? { cancelled: j.doc_status === 'C', cancelUrl: `/api/v1/gl/journals/${id}/cancel`, listPath: '/gl/journals', docNo: j.voucher_no } : undefined} />
        </div>
        <div className="tb-group">{editable && <AiBillButton target="journal" party="none" onApply={applyBill} />}<button onClick={() => leave(`/gl/journals${h.journal_book_id ? `?book=${h.journal_book_id}` : ''}`)} title="กลับไปรายการ (Esc)">รายการ <kbd>Esc</kbd></button>
          {can('add') && <button onClick={() => leave('/gl/journals/import')} title="นำเข้าใบสำคัญหลายใบจากแฟ้ม Excel (สมุดรายวันทุกเล่ม)">⬆ นำเข้า Excel</button>}
          {canVatClose && <button onClick={() => setVatAsk(true)} title="เติมรายการปิดภาษีขาย/ภาษีซื้อเข้าภาษีค้างจ่าย (หรือขอคืน) ของเดือนที่เลือก">% ปรับปรุง VAT ประจำเดือน</button>}</div>
      </div>
      {needBook && <BookChooser title="เลือกสมุดรายวัน" hint="ใบสำคัญนี้บันทึกลงสมุดไหน — เลขที่ใบสำคัญและต้นแบบรายการเป็นไปตามสมุดที่เลือก"
        items={books.data!.map((b) => ({ id: b.id, code: b.prefix, name: b.name_th, color: bookColor(b) }))}
        onPick={(k) => { setH((x) => ({ ...x, journal_book_id: k })); setTimeout(() => document.querySelector<HTMLInputElement>('.jv-head .date-in input')?.focus(), 80); }}
        onCancel={() => nav('/gl/journals')} />}
      {ed.dialog}
      <ErrorBox error={err ?? doc.error} />
      {/* Enter ช่องสุดท้ายของหัว (คำอธิบาย) → ไปคีย์รายการบัญชี — ถามบันทึกเมื่อคีย์รายการครบและดุลแล้ว (ข้อกำหนดเจ้าของ 01/11/2569) */}
      {/* หัวใบสำคัญแถวเดียว (เจ้าของ 17/11/2569: ให้ตารางรายการเห็นได้หลายบรรทัด) · ยอดเดบิต/เครดิต/ต่าง อยู่ท้ายตารางรายการ */}
      <fieldset disabled={!editable} onKeyDown={(e) => navKey(e, toLines)}>
        <div className="head-grid jv-head">
            <Field label="วันที่" req><DateInput value={h.voucher_date} onChange={(v) => { setDirty(true); setH({ ...h, voucher_date: v }); }} autoFocus={isNew} /></Field>
            <Field label="เลขที่ใบสำคัญ">
              <span className="lk-in">
                {isNew
                  ? <input value={noShown && !ownNo && !manualNo && nextNo ? nextNo : typedNo || noPrefix} maxLength={30} className={'mono' + (noShown && !ownNo && !manualNo ? ' auto-no' : '')} placeholder={manualNo ? 'ป้อนเลขที่ใบสำคัญ' : nextNo} aria-required={manualNo} aria-label="เลขที่ใบสำคัญ"
                      title={`${manualNo ? 'ป้อนเลขเอง (ตามค่าเริ่มต้นระบบบัญชี)' : ownNo ? 'คีย์เลขเอง — ห้ามซ้ำ' : `เว้นไว้ = เลขอัตโนมัติ ${nextNo}`} · 🔍/F4 เลือกต้นแบบ · 📋/Ctrl+F6 คัดลอกจากใบสำคัญอื่น`}
                      onChange={(e) => { setDirty(true); setNoShown(false); setTypedNo(manualNo ? e.target.value.replace(/\s/g, '') : withPrefix(noPrefix, e.target.value)); }}
                      onFocus={() => setNoShown(false)}
                      onBlur={(e) => { if (!ownNo && !manualNo) { setNoShown(true); toast(`ไม่ได้คีย์เลขที่เอง — ใช้เลขที่อัตโนมัติ ${nextNo} (ออกเลขจริงตอนบันทึก · ต้องการเลขเองให้คลิกช่องแล้วพิมพ์)`, 'warn', e.currentTarget); } }}
                      onKeyDown={(e) => {
                        if (e.key === 'F4') { e.preventDefault(); setTplPick(''); }
                        else if (e.key === 'Enter' && !ownNo) {
                          if (manualNo) { e.preventDefault(); e.stopPropagation(); toast('บริษัทตั้งให้ป้อนเลขที่ใบสำคัญเอง — คีย์เลขที่ก่อน', 'bad'); }
                        }
                      }} />
                  : <input readOnly value={j?.voucher_no ?? ''} className="mono" />}
                {isNew && <button type="button" className="icon-btn" onClick={() => setTplPick('')} title="เลือกต้นแบบวิธีการบันทึก (F4)">🔍</button>}
                {isNew && <button type="button" className="icon-btn" onClick={() => setCopyPick(true)} title="คัดลอกรายการจากใบสำคัญอื่น (Ctrl+F6)">📋</button>}
              </span>
            </Field>
            <Field label="อ้างอิง"><input value={h.reference} maxLength={30} onChange={(e) => { setDirty(true); setH({ ...h, reference: e.target.value }); }} /></Field>
            <Field label="คำอธิบาย"><span className="lk-in">
              <input id="jv-desc" className={descHint ? 'ghost-hint' : undefined} list={editable && std.data?.rows.length ? 'jv-desc-list' : undefined} autoComplete="off" value={h.description} maxLength={200}
                placeholder={descHint || undefined} onChange={(e) => setHeadDescription(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'F4' && editable && stdScreen) { e.preventDefault(); setStdPick(true); return; }
                  if ((e.key === 'Enter' || e.key === 'Tab') && descHint && !e.currentTarget.value) setHeadDescription(descHint);
                }}
                title={`ใช้เป็นคำอธิบายรายการของทุกบรรทัด (แก้รายบรรทัดได้) — แสดงในบัญชีแยกประเภท${descHint ? ' · ตัวอักษรสีเทา = คำอธิบายใบล่าสุด กด Enter ใช้ต่อ หรือคีย์ใหม่ทับได้เลย' : ''} · F4/🔍 คำอธิบายมาตรฐาน`} />
              {editable && <button type="button" className="icon-btn" onClick={() => setStdPick(true)} disabled={!stdScreen} title="คำอธิบายมาตรฐานของสมุดเล่มนี้ — เลือกใช้ / เพิ่ม / ลบ (F4)" aria-label="คำอธิบายมาตรฐาน">🔍</button>}
            </span>
              {editable && !!std.data?.rows.length && <datalist id="jv-desc-list">{std.data.rows.map((x) => <option key={x.id} value={x.text} />)}</datalist>}</Field>
        </div>
      </fieldset>
      {/* แท็บคลิกดูได้เสมอ (ข้อกำหนดเจ้าของ 31/10/2569) — ภาษีและเช็คเป็นระบบแยกจากรายการบัญชี */}
      <Tabs active={tab} onChange={setTab} tabs={[{ key: 'lines', label: 'รายการบัญชี', badge: lines.filter((l) => l.account_id).length },
        ...TAX_TABS.map(([key, label]) => ({ key, label, badge: sums[key].isZero() ? undefined : fmt(sums[key].abs().toFixed(2)) })), ...(!isNew ? [{ key: 'history', label: 'ประวัติการแก้ไข' }] : []), fileTab]} />
      <fieldset disabled={!editable} onKeyDown={(e) => navKey(e, ed.end)} className={cx(tab === 'lines' && 'jv-lines')}>
        {tab === 'lines' && (
          <div className="table-wrap lines" ref={gridRef} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && amountMissing(e.target as HTMLElement)) { e.preventDefault(); e.stopPropagation(); return; } if (e.key === 'Enter' && (e.target as HTMLElement).dataset.last != null && !e.defaultPrevented) { e.preventDefault(); e.stopPropagation(); if (complete()) ed.end(); else addLine(); } }}>
            <table className="grid">
              <thead><tr><th style={{ width: 36 }}>#</th><th style={{ width: 170 }}>เลขที่บัญชี</th><th>ชื่อบัญชี</th>{jobOn && <th style={{ width: 84 }} title="Job/โครงการ (ไม่บังคับ) — บรรทัดใหม่ใช้ Job ของบรรทัดก่อน">Job</th>}<th style={{ width: 110 }}>แผนก</th><th>คำอธิบายรายการ</th><th className="r" style={{ width: 140 }}>เดบิต</th><th className="r" style={{ width: 140 }}>เครดิต</th><th style={{ width: 40 }} /></tr></thead>
              <tbody>
                {lines.map((l, i) => {
                  const a = acctOf(l.account_id);
                  return (
                    <tr key={l.key} data-k={l.key} className={cx(issueLines.has(i) && 'has-err')}>
                      <td className="muted">{i + 1}</td>
                      <td><AccountCell required value={l.account_id} invalid={issueLines.has(i) && !l.account_id} onChange={(acc) => setLine(l.key, { account_id: acc?.id ?? null, ...(acc?.use_department && !l.department_id ? { dept_auto: undefined } : {}) })} /></td>
                      <td className="small">{a ? a.name_th : <span className="muted">—</span>}</td>
                      {jobOn && <td><JobSelect value={l.project_id} label={`Job บรรทัด ${i + 1}`} onChange={(v) => setLine(l.key, { project_id: v })} /></td>}
                      <td>
                        <select value={l.department_id ?? ''} onChange={(e) => setLine(l.key, userPickedDept(e.target.value || null))} data-navskip="" aria-label={`แผนก บรรทัด ${i + 1}`} title={l.dept_auto ? 'เติมให้ตามสาขาที่เลือกด้านบน — เลือกใหม่ได้' : undefined} aria-invalid={(a?.use_department && !l.department_id) || undefined} data-required={a?.use_department ? 'แผนก' : undefined}>
                          <option value="">{a?.use_department ? 'ต้องเลือก' : 'ไม่ระบุ'}</option>
                          {depts.data?.filter((x) => x.status === 'A').map((x) => <option key={x.id} value={x.id}>{x.code}</option>)}
                        </select>
                      </td>
                      <td><div className="desc-cell"><input value={l.description} maxLength={200} onChange={(e) => setLine(l.key, { description: e.target.value })} aria-label="คำอธิบายรายการ" placeholder={h.description || undefined} /><LineNoteButton note={l.line_note} print={l.line_note_print} disabled={!editable} label={l.description} onChange={(v) => setLine(l.key, v)} /></div><LineNotePreview note={l.line_note} print={l.line_note_print} /></td>
                      <td><MoneyInput value={l.debit} onChange={(v) => setLine(l.key, { debit: v, credit: v ? '' : l.credit })} onNegative={() => flipLine(l.key)} onFocus={needAccount(l)} data-side="debit" aria-label={`เดบิต บรรทัด ${i + 1}`} /></td>
                      <td><MoneyInput value={l.credit} onChange={(v) => setLine(l.key, { credit: v, debit: v ? '' : l.debit })} onNegative={() => flipLine(l.key)} onFocus={needAccount(l)} data-credit="" data-side="credit" aria-label={`เครดิต บรรทัด ${i + 1}`} {...(i === lines.length - 1 ? { 'data-last': '' } : {})} /></td>
                      <td><button type="button" className="icon-btn" tabIndex={-1} onClick={() => delLine(l.key)} title="ลบบรรทัด">✕</button></td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot><tr><td colSpan={5 + (jobOn ? 1 : 0)}><div className="jv-foot"><button type="button" onClick={addLine} title="Enter ที่ช่องเครดิตบรรทัดสุดท้ายเพิ่มบรรทัดใหม่พร้อมยอดต่าง">+ เพิ่มบรรทัด <kbd>Ctrl+Ins</kbd></button>
                <span className="totals">
                  <span className={cx(!totals.diff.isZero() && 'bad')}>ต่าง <b className="num">{fmt(totals.diff.abs())}</b></span>
                  {totals.balanced ? <span className="ok">ดุล ✓</span> : <span className="bad">ยังไม่ดุล</span>}
                  {!totals.diff.isZero() && editable && <span className="bal-hint" title="วางเคอร์เซอร์ที่บรรทัดที่ต้องการ แล้วกด F2 — ใส่ยอดส่วนต่างฝั่งที่ทำให้ดุล"><kbd>F2</kbd> ใส่ยอดให้ดุล</span>}
                  <span className="muted">รวม</span>
                </span></div></td><td className="r num">{fmt(totals.debit)}</td><td className="r num">{fmt(totals.credit)}</td><td /></tr></tfoot>
            </table>
          </div>
        )}
        {/* จอแคบ: ตารางเลื่อนซ้าย-ขวา → สรุปยอดอยู่ใต้ตารางให้เห็นโดยไม่ต้องเลื่อน (เจ้าของ 17/11/2569) */}
        {tab === 'lines' && <div className="jv-sum" aria-label="สรุปยอด">
          <span>เดบิต <b className="num">{fmt(totals.debit)}</b></span><span>เครดิต <b className="num">{fmt(totals.credit)}</b></span>
          <span className={cx(!totals.diff.isZero() && 'bad')}>ต่าง <b className="num">{fmt(totals.diff.abs())}</b></span>
          {totals.balanced ? <span className="ok">ดุล ✓</span> : <span className="bad">ยังไม่ดุล</span>}
        </div>}
      </fieldset>
      {tab === 'history' && id && <History table="gl_journal" rowId={id} />}
      {tab === 'files' && <AttachmentsTab kind="journal" id={id} />}
      {/* ใบสำคัญจากเอกสาร (ซื้อ ขาย รับ/จ่ายชำระ …): รายการภาษี/เช็คอยู่ที่เอกสารต้นทาง — ดู และแก้เลขที่/วันที่ใบกำกับ งวดที่ยื่นได้ที่นี่ */}
      {fromDoc && (tab === 'vatP' || tab === 'vatS') && <><p className="hint">จากเอกสารต้นทาง <DocLink id={j!.source_header_id} no={j!.source_doc_no} cls={j!.source_doc_class} /></p>
        <DocVatTab key={tab} headerId={j!.source_header_id!} cls={j!.source_doc_class ?? ''} kind={tab === 'vatP' ? 'P' : 'S'} exact /></>}
      {fromDoc && tab === 'wht' && <DocWhtList headerId={j!.source_header_id!} by="header" />}
      {fromDoc && (tab === 'chqP' || tab === 'chqR') && <JvChequeTab key={tab} direction={tab === 'chqP' ? 'P' : 'R'} journal={{ id: linkInfo.id, voucher_no: linkInfo.no, date: linkInfo.date }} lineAmount={sums[tab].toFixed(2)} editable={false} sourceHeaderId={j!.source_header_id} />}
      {!fromDoc && (isNew || doc.data) && (tab === 'vatP' || tab === 'vatS') && <JvVatTab key={tab} kind={tab === 'vatP' ? 'P' : 'S'} journal={linkInfo} lineVat={sums[tab].toFixed(2)} editable={tabEditable}
        drafts={drafts.vat} onDrafts={(v) => { setDrafts((x) => ({ ...x, vat: v })); setDirty(true); if (taxFlow) setResume({ andNew: taxFlow.andNew, skip: false }); }}
        autoOpen={taxFlow ? autoOpen : 0} onSkip={taxFlow ? () => setResume({ andNew: taxFlow.andNew, skip: true }) : undefined} onCancel={() => setTaxFlow(null)} />}
      {!fromDoc && (isNew || doc.data) && tab === 'wht' && <WhtTab field="journal_id" link={linkInfo} lineTax={sums.wht.toFixed(2)} editable={tabEditable} drafts={drafts.wht} onDrafts={(w) => { setDrafts((x) => ({ ...x, wht: w })); setDirty(true); if (taxFlow) setResume({ andNew: taxFlow.andNew, skip: false }); }}
        autoOpen={taxFlow ? autoOpen : 0} onSkip={taxFlow ? () => setResume({ andNew: taxFlow.andNew, skip: true }) : undefined} onCancel={() => setTaxFlow(null)} />}
      {!fromDoc && (isNew || doc.data) && (tab === 'chqP' || tab === 'chqR') && <JvChequeTab key={tab} direction={tab === 'chqP' ? 'P' : 'R'} journal={{ id: linkInfo.id, voucher_no: linkInfo.no, date: linkInfo.date }} lineAmount={sums[tab].toFixed(2)} editable={tabEditable} />}
      {j && <p className="hint">สร้างโดย {j.created_by_name ?? 'นำเข้าจากระบบเดิม'} · <DateText v={j.created_at.slice(0, 10)} /> · แก้ไขล่าสุด <DateText v={j.updated_at.slice(0, 10)} /></p>}
      {assetAsk && <Modal title="ลงบัญชีทรัพย์สินถาวร — บันทึกทะเบียนทรัพย์สิน?" size="confirm" onClose={() => setAssetAsk(null)} footer={<>
        <button autoFocus={assetAsk.items.length > 1} onClick={() => setAssetAsk(null)}>ภายหลัง <kbd>Esc</kbd></button>
        {assetAsk.items.length === 1 && <button className="primary" autoFocus onClick={() => { const it = assetAsk.items[0]!; setAssetAsk(null); nav(assetUrl(it, assetAsk.voucher_no)); }}>บันทึกทะเบียนทรัพย์สิน <kbd>Enter</kbd></button>}
      </>}>
        <p>ใบสำคัญ {assetAsk.voucher_no} ลงบัญชีทรัพย์สินถาวร — บันทึกทะเบียนทรัพย์สินเพื่อให้ระบบคิดค่าเสื่อมให้ (เติมกลุ่มบัญชี ราคาทุน วันที่ จากรายการนี้)</p>
        <ul className="asset-ask">{assetAsk.items.map((it, i) => <li key={i}>
          <span><b>{it.account}</b> · {it.group_name} · ราคาทุน <Money v={it.cost} />{it.name ? ` · ${it.name}` : ''}</span>
          {assetAsk.items.length > 1 && <button type="button" onClick={() => { setAssetAsk(null); nav(assetUrl(it, assetAsk.voucher_no)); }}>บันทึกทะเบียน</button>}
        </li>)}</ul>
        <p className="hint">ภายหลัง = บันทึกเองที่ บัญชี › รายการทรัพย์สิน{assetAsk.items.length > 1 ? ' · หลายรายการ: บันทึกทีละรายการ แล้วกลับมาที่ใบสำคัญนี้เพื่อทำรายการถัดไป' : ''}</p>
      </Modal>}
      {stdPick && stdScreen && book && <StdTextPicker screen={stdScreen} screenName={book.name_th} initial={h.description}
        onPick={(t) => { setHeadDescription(t); setStdPick(false); setTimeout(() => document.querySelector<HTMLInputElement>('#jv-desc')?.focus(), 30); }} onClose={() => setStdPick(false)} />}
      {vatAsk && <VatClosingModal workDate={h.voucher_date} onClose={() => setVatAsk(false)} onOk={fillVatClosing} />}
      <KeyHints keys={[['Enter', 'ช่องถัดไป (ช่องสุดท้าย = ถามบันทึก)'], ['Alt+E', 'แก้ไขเอกสารที่บันทึกแล้ว'], ['F4', 'ค้นหาบัญชี / ต้นแบบ (ที่ช่องเลขที่)'], ['Ctrl+F6', 'คัดลอกจากใบสำคัญอื่น'],['F9', 'บันทึก'], ['Ctrl+Enter', 'บันทึก+ใหม่'], ['Ctrl+Ins', 'เพิ่มบรรทัด'], ['F2', 'ใส่ยอดให้ดุล (บรรทัดที่เคอร์เซอร์อยู่)'], ['-', 'คีย์ผิดฝั่ง: ใส่ - หน้าตัวเลข = ย้ายไปอีกฝั่ง'], ['Alt+C', 'ยกเลิกเอกสาร'], ['Alt+P', 'พิมพ์'], ['Esc', 'กลับรายการ']]} />
      {cancelAsk && <CancelDialog onClose={() => setCancelAsk(false)} onOk={(reason) => api.post(`/api/v1/gl/journals/${id}/cancel`, { reason }).then(() => { toast('ยกเลิกใบสำคัญแล้ว'); setCancelAsk(false); qc.invalidateQueries({ queryKey: ['journal', id] }); qc.invalidateQueries({ queryKey: ['journals'] }); }).catch(toastError)} />}
      {tplPick !== null && (
        <Lookup<Template> title="เลือกต้นแบบวิธีการบันทึก" rows={templates.data ?? []} initial={tplPick}
          cols={[{ key: 'code', label: 'รหัส', w: 120 }, { key: 'name', label: 'รายละเอียด' }, { key: 'line_count', label: 'บรรทัด', w: 70, num: true }]}
          onPick={(t) => pickTemplate(t.id)} onClose={() => setTplPick(null)} onAdd={(t) => { setTplPick(null); setTplAdd(t); }} />
      )}
      {tplAdd !== null && <TemplateForm id={null} initialCode={tplAdd} onClose={() => setTplAdd(null)} onSaved={(tid) => { setTplAdd(null); pickTemplate(tid); }} />}
      {copyPick && <JournalPicker onClose={() => setCopyPick(false)} onPick={pickCopy} />}
      {replaceAsk && <Confirm title={replaceAsk.title} text="รายการบัญชีที่ป้อนไว้จะถูกแทนที่ทั้งหมด ต้องการทำต่อหรือไม่?" okText={replaceAsk.okText} onClose={() => setReplaceAsk(null)} onOk={replaceAsk.apply} />}
      {leaveAsk && <Confirm title="ยังไม่ได้บันทึก" text="มีการแก้ไขที่ยังไม่บันทึก ต้องการออกโดยไม่บันทึกหรือไม่?" okText="ออกโดยไม่บันทึก" danger onClose={() => setLeaveAsk(null)} onOk={() => { const to = leaveAsk; setLeaveAsk(null); setDirty(false); nav(to); }} />}
    </div>
  );
}

function CancelDialog({ onClose, onOk }: { onClose: () => void; onOk: (reason: string) => void }) {
  const [r, setR] = useState('');
  return (
    <Modal title="ยืนยันการยกเลิกเอกสาร" size="confirm" onClose={onClose} footer={<><button onClick={onClose}>ไม่ใช่</button><button className="danger" disabled={!r.trim()} onClick={() => onOk(r)}>ยกเลิกเอกสาร</button></>}>
      <p>ใบสำคัญที่ยกเลิกจะไม่ถูกนับในยอดบัญชี แต่ยังเก็บไว้ดูย้อนหลังได้ (ไม่ลบทิ้ง)</p>
      <Field label="เหตุผลที่ยกเลิก" req><ReasonInput value={r} onChange={setR} /></Field>
    </Modal>
  );
}

export function History({ table, rowId }: { table: string; rowId: string }) {
  const q = useQuery({ queryKey: ['history', table, rowId], queryFn: () => api.get<Array<{ seq: number; occurred_at: string; action: string; display_name: string | null; username: string | null; detail: unknown }>>('/api/v1/activity-log', { table, row_id: rowId }) });
  const ACT: Record<string, string> = { ADD: 'เพิ่ม', EDIT: 'แก้ไข', CANCEL: 'ยกเลิก', DELETE: 'ลบ', RENUMBER: 'เปลี่ยนรหัส' };
  return (
    <div className="table-wrap">
      <table className="grid">
        <thead><tr><th>เวลา</th><th>ผู้ใช้</th><th>การทำงาน</th><th>รายละเอียด</th></tr></thead>
        <tbody>
          {q.data?.map((r) => <tr key={r.seq}><td className="mono">{new Date(r.occurred_at).toLocaleString('th-TH')}</td><td>{r.display_name ?? r.username}</td><td>{ACT[r.action] ?? r.action}</td><td className="small muted">{r.detail ? JSON.stringify(r.detail).slice(0, 160) : ''}</td></tr>)}
          {!q.data?.length && <tr><td colSpan={4} className="empty">ยังไม่มีประวัติ (รายการที่นำเข้าจากระบบเดิมไม่มีประวัติก่อนนำเข้า)</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

export { Money };

/** เลือกเดือนที่จะปรับปรุงภาษีมูลค่าเพิ่ม */
function VatClosingModal({ workDate, onClose, onOk }: { workDate: string; onClose: () => void; onOk: (month: string) => void }) {
  const MONTHS = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
  const ys = useYearSystem();
  const y0 = Number(workDate.slice(0, 4));
  const [y, setY] = useState(y0);
  const [m, setM] = useState(Number(workDate.slice(5, 7)));
  return (
    <Modal title="ปรับปรุงภาษีมูลค่าเพิ่มประจำเดือน" size="confirm" onClose={onClose} footer={<><button onClick={onClose}>ยกเลิก</button><button className="primary" autoFocus onClick={() => onOk(`${y}-${String(m).padStart(2, '0')}`)}>เติมรายการ</button></>}>
      <p>เติมรายการ Dr ภาษีขาย / Cr ภาษีซื้อ / ผลต่างเข้าเจ้าหนี้ (หรือลูกหนี้) กรมสรรพากร จากยอดคงเหลือ ณ สิ้นเดือน — ตรวจแล้วกดบันทึก (คู่มือหน้า 315)</p>
      <div className="form-grid">
        <Field label="เดือน"><select value={m} onChange={(e) => setM(Number(e.target.value))}>{MONTHS.map((x, i) => <option key={x} value={i + 1}>{x}</option>)}</select></Field>
        <Field label="ปี"><select value={y} onChange={(e) => setY(Number(e.target.value))}>{[y0 - 2, y0 - 1, y0, y0 + 1].map((v) => <option key={v} value={v}>{ys === 'B' ? v + 543 : v}</option>)}</select></Field>
      </div>
    </Modal>
  );
}

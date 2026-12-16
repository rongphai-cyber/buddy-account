import { createContext, useContext, useEffect, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, type Me, ApiError } from './api';
import { applyTheme } from './theme';
import { loadDataNames } from './i18n';
import { dirtyWords } from './unsaved';

interface SessionValue { me: Me | null; loading: boolean; needsSetup: boolean; refresh: () => Promise<void>; select: (p: { company_id?: string; branch_id?: string | null; work_date?: string | null }) => Promise<void>; logout: () => Promise<void> }
const Ctx = createContext<SessionValue>({ me: null, loading: true, needsSetup: false, refresh: async () => {}, select: async () => {}, logout: async () => {} });
export const useSession = () => useContext(Ctx);

export function SessionProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const setup = useQuery({ queryKey: ['setup'], queryFn: () => api.get<{ needsSetup: boolean }>('/api/v1/setup/status'), staleTime: Infinity });
  const me = useQuery({
    queryKey: ['me'], retry: false, staleTime: 60_000,
    queryFn: async () => { try { return await api.get<Me>('/api/v1/auth/me'); } catch (e) { if (e instanceof ApiError && e.status === 401) return null; throw e; } },
  });
  useEffect(() => {
    // หมดเวลาเข้าระบบระหว่างคีย์ (HANDOFF 149): หน้าจอถูกแทนด้วยหน้าเข้าระบบ งานที่ยังไม่บันทึกเก็บไว้ไม่ได้ — บอกผู้ใช้ตรง ๆ ที่หน้าเข้าระบบ ไม่หายเงียบ
    const h = (ev: Event) => {
      const w = dirtyWords(); if (w.length) { try { sessionStorage.setItem('buddy.lostWork', w.join(', ')); } catch { /* ไม่มีที่เก็บ */ } }
      // 1 รหัส 1 เครื่อง (HANDOFF 156): เครื่องนี้ถูกแทนด้วยการเข้าระบบจากเครื่องอื่น — หน้าเข้าระบบบอกเหตุ
      if ((ev as CustomEvent<{ code?: string }>).detail?.code === 'SESSION_REPLACED') { try { sessionStorage.setItem('buddy.replaced', '1'); } catch { /* ไม่มีที่เก็บ */ } }
      // ไม่ได้ใช้งานนานเกินเวลาที่ผู้ดูแลตั้ง (เซิร์ฟเวอร์ปิด session — เช่น เครื่องปิดฝาค้างไว้) — หน้าเข้าระบบบอกเหตุ
      if ((ev as CustomEvent<{ code?: string }>).detail?.code === 'SESSION_IDLE') { try { sessionStorage.setItem('buddy.idle', '1'); } catch { /* ไม่มีที่เก็บ */ } }
      qc.setQueryData(['me'], null);
    };
    window.addEventListener('buddy:unauthorized', h);
    return () => window.removeEventListener('buddy:unauthorized', h);
  }, [qc]);
  // ธีมของบริษัทที่เลือกอยู่ (ข้อกำหนดเจ้าของ) — เปลี่ยนบริษัท/ออกจากระบบ ใส่ธีมใหม่ทันที
  // + สไตล์ของผู้ใช้คนนี้ (ปุ่ม 🎨 · HANDOFF 248) ทับเฉพาะข้อที่เลือก
  const themeKey = JSON.stringify([me.data?.ui_theme ?? null, me.data?.ui_style ?? null]);
  useEffect(() => { applyTheme(me.data?.ui_theme, me.data?.ui_style); }, [themeKey]);   // eslint-disable-line react-hooks/exhaustive-deps
  // โหมด EN: ชื่อภาษาอังกฤษของข้อมูลบริษัทที่เลือก
  useEffect(() => { void loadDataNames(me.data?.company?.id); }, [me.data?.company?.id]);
  const refresh = async () => { await qc.invalidateQueries({ queryKey: ['setup'] }); await qc.refetchQueries({ queryKey: ['me'] }); };
  const value: SessionValue = {
    me: me.data ?? null, loading: me.isLoading || setup.isLoading, needsSetup: !!setup.data?.needsSetup, refresh,
    async select(p) {
      const companyChanged = p.company_id && p.company_id !== me.data?.company?.id;
      await api.post('/api/v1/auth/select', p);
      if (companyChanged || p.branch_id !== undefined) qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'me' && q.queryKey[0] !== 'setup' });
      await qc.refetchQueries({ queryKey: ['me'] });
    },
    // ตั้ง me = null บนคิวรีเดิม (ไม่ clear() ทั้งหมดก่อน — clear() ถอดคิวรี me ที่หน้าจอเฝ้าอยู่ ทำให้หน้าเลือกโปรแกรมกดออกแล้วไม่ไปหน้าเข้าระบบ)
    async logout() { await api.post('/api/v1/auth/logout'); qc.setQueryData(['me'], null); qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'me' && q.queryKey[0] !== 'setup' }); },
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** สิทธิ์ของผู้ใช้ในเมนูนี้ (ใช้ซ่อน/ปิดปุ่ม — API ตรวจซ้ำเสมอ) · เมนูที่ยังไม่มีในตารางถือว่าใช้ได้ */
export function useCan(menu: string) {
  const { me } = useSession();
  const p = me?.perms?.[menu];
  return (action: import('./api').PermAction) => !p || p[action] !== false;
}

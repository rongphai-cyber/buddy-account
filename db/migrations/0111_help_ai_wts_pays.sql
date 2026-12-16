-- HANDOFF 338 (เจ้าของ 16/12/2569 "ก. WTS จ่าย"): ถามวิธีใช้งาน (purpose HELP) WTS จ่ายเสมอ — ไม่นับรวมยอด/เพดาน AI ของลูกค้า
-- เหมือน 0079 ทุกอย่าง ยกเว้นไม่รวมแถว HELP
CREATE OR REPLACE FUNCTION sys_tenant_ai_month_cost(p_company uuid) RETURNS numeric LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_scope text := nullif(current_setting('app.company_id', true), '');
BEGIN
  IF v_scope IS NOT NULL AND v_scope::uuid IS DISTINCT FROM p_company THEN
    RAISE EXCEPTION 'sys_tenant_ai_month_cost: company outside the current scope' USING ERRCODE = '42501';
  END IF;
  RETURN (SELECT coalesce(sum(g.cost_usd), 0) FROM sys_ai_usage g JOIN sys_company c ON c.id = g.company_id
           WHERE c.tenant_id = (SELECT x.tenant_id FROM sys_company x WHERE x.id = p_company)
             AND g.purpose <> 'HELP' AND g.deleted_at IS NULL AND g.created_at >= date_trunc('month', now()));
END $$;

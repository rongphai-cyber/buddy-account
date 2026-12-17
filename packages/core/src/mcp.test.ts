import { describe, expect, it } from 'vitest';
import { MCP_TOOLS, mcpDate, mcpRedirectProblem, mcpReportAllowed, mcpReports, mcpTool, reportParamNames } from './mcp.js';
import { flattenMenu, MENU } from './menu.js';

describe('HANDOFF 344: MCP read-only connector catalog', () => {
  it('every tool is read-only by design: no write-sounding names, no company/tenant parameter, menus exist', () => {
    const menus = new Set(flattenMenu(MENU).map((m) => m.code));
    expect(MCP_TOOLS.length).toBeGreaterThanOrEqual(15);
    expect(new Set(MCP_TOOLS.map((t) => t.name)).size).toBe(MCP_TOOLS.length);
    for (const t of MCP_TOOLS) {
      expect([t.name, /create|add|edit|update|delete|remove|cancel|post|save|write|approve|import/i.test(t.name)]).toEqual([t.name, false]);
      const props = Object.keys((t.input.properties ?? {}) as Record<string, unknown>);
      expect([t.name, props.filter((p) => /company|tenant|user/i.test(p))]).toEqual([t.name, []]);
      expect(t.input.additionalProperties).toBe(false);
      for (const m of t.menus) expect([t.name, m, menus.has(m)]).toEqual([t.name, m, true]);
      expect(/[฀-๿]/.test(t.title_th)).toBe(true);
    }
    expect(menus.has('SET.MCP')).toBe(true);
    expect(mcpTool('company_info')?.menus).toEqual([]);
    expect(mcpTool('delete_document')).toBeNull();
  });
  it('dates: ISO kept, Thai Buddhist year converted, impossible dates refused', () => {
    expect(mcpDate('2026-11-30')).toBe('2026-11-30');
    expect(mcpDate('2569-11-30')).toBe('2026-11-30');
    expect(mcpDate('2569-02-29')).toBeNull();
    expect(mcpDate('2026-13-01')).toBeNull();
    expect(mcpDate('30/11/2569')).toBeNull();
    expect(mcpDate(20261130)).toBeNull();
    expect(mcpDate('2569-11', 'month')).toBe('2026-11');
    expect(mcpDate('2026-11-01', 'month')).toBeNull();
  });
  it('redirect URIs: https anywhere, http only on the own machine, no fragments', () => {
    expect(mcpRedirectProblem('https://claude.ai/api/mcp/auth_callback')).toBeNull();
    expect(mcpRedirectProblem('http://localhost:6274/oauth/callback')).toBeNull();
    expect(mcpRedirectProblem('http://127.0.0.1/cb')).toBeNull();
    expect(mcpRedirectProblem('http://evil.example/cb')).toMatch(/https/);
    expect(mcpRedirectProblem('https://a.example/cb#x')).toMatch(/#/);
    expect(mcpRedirectProblem('javascript:alert(1)')).toMatch(/https/);
    expect(mcpRedirectProblem('not a url')).toMatch(/ไม่ถูกต้อง/);
  });
  it('report catalog: codes with parameter names, custom reports/forms excluded', () => {
    const r = mcpReports();
    expect(r.length).toBeGreaterThan(50);
    const aging = r.find((x) => x.code === '1.C.1')!;
    expect(aging.params).toContain('as_of (YYYY-MM-DD)');
    expect(aging.params).toContain('customer_from');
    expect(r.find((x) => x.code === '7.6')!.params.some((p) => p.startsWith('by (item|customer|salesperson|month'))).toBe(true);
    expect(r.some((x) => x.menu === 'RP.CUSTOM' || x.menu === 'RP.FORM')).toBe(false);
    expect(mcpReportAllowed('1.C.1')).toBe(true);
    expect(mcpReportAllowed('ZZZ')).toBe(false);
    expect(reportParamNames([{ key: 'date', kind: 'dateRange' }, { key: 'period', kind: 'period' }])).toEqual(['date_from (YYYY-MM-DD)', 'date_to (YYYY-MM-DD)', 'period (YYYY-MM)']);
  });
});

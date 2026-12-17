import Fastify, { type FastifyInstance } from 'fastify';
import cookie from '@fastify/cookie';
import fastifyStatic from '@fastify/static';
import { existsSync, readFileSync } from 'node:fs';
import { MENU } from '@buddy/core';
import { rlsAvailable, type Database } from './db.js';
import type { Config } from './config.js';
import { AppError, pgToAppError, sendError, zodToAppError } from './http.js';
import { isConsoleAction, noteAlert } from './alerts.js';
import { ZodError } from 'zod';
import { sql } from 'kysely';
import { attachAuth, authRoutes } from './modules/auth.js';
import { companyRoutes } from './modules/company.js';
import { companyAddressRoutes } from './modules/company-address.js';
import { companyVatRoutes } from './modules/company-vat.js';
import { glRoutes } from './modules/gl/routes.js';
import { reportRoutes } from './modules/gl/reports.js';
import { templateRoutes } from './modules/gl/templates.js';
import { priorYearRoutes } from './modules/gl/prior-year.js';
import { priorYearImportRoutes } from './modules/gl/prior-year-import.js';
import { budgetRoutes } from './modules/gl/budget.js';
import { attachPermissions, permissionRoutes, syncMenus } from './modules/permissions.js';
import { settingsRoutes, syncSettingDefs } from './modules/settings.js';
import { lookupRoutes, partyRoutes } from './modules/parties.js';
import { customerEnsureRoutes } from './modules/customer-ensure.js';
import { itemAccountGroupRoutes, itemRoutes } from './modules/items.js';
import { chartTemplateRoutes } from './modules/gl/chart-templates.js';
import { bankingRoutes } from './modules/banking.js';
import { docTypeRoutes } from './modules/doc-types.js';
import { dataTableRoutes } from './modules/data-tables.js';
import { docRoutes } from './modules/docs/routes.js';
import { repostBatchRoutes } from './modules/docs/repost-batch.js';
import { yearFixRoutes } from './modules/year-fix.js';
import { providerRoutes } from './modules/provider.js';
import { inviteRoutes } from './modules/invite.js';
import { usageRoutes } from './modules/usage.js';
import { projectRoutes } from './modules/projects.js';
import { tradeRoutes } from './modules/docs/trade.js';
import { settleRoutes } from './modules/docs/settle.js';
import { cashDocRoutes } from './modules/docs/cashdocs.js';
import { depositRefundRoutes } from './modules/docs/depositrefund.js';
import { billRoutes } from './modules/docs/bills.js';
import { pettyCashRoutes } from './modules/docs/pettycash.js';
import { openingRoutes } from './modules/docs/opening.js';
import { whtRoutes } from './modules/wht.js';
import { vatRoutes } from './modules/vat.js';
import { taxFilingRoutes } from './modules/tax-filing.js';
import { stdTextRoutes } from './modules/std-text.js';
import { billInboxRoutes } from './modules/bill-inbox.js';
import { accountRuleRoutes } from './modules/account-rules.js';
import { stockRoutes } from './modules/stock.js';
import { partyMovementRoutes } from './modules/party-movements.js';
import { stockDocRoutes } from './modules/docs/stockdocs.js';
import { stockCountRoutes } from './modules/docs/stockcount.js';
import { stockOpeningRoutes } from './modules/docs/stockopening.js';
import { serialRoutes } from './modules/serials.js';
import { bankDocRoutes } from './modules/docs/bankdocs.js';
import { chequeRoutes } from './modules/cheques.js';
import { bankReconRoutes } from './modules/bankrecon.js';
import { bankStatementRoutes } from './modules/bank-statements.js';
import { commissionRoutes } from './modules/commission.js';
import { rptRoutes } from './modules/reports/index.js';
import { dashboardRoutes } from './modules/reports/dashboard.js';
import { printRoutes } from './modules/print.js';
import { faPostingRoutes, faRoutes } from './modules/fa.js';
import { faRegisterRoutes } from './modules/fa-register.js';
import { yearEndRoutes } from './modules/gl/yearend.js';
import { backupRoutes } from './modules/backup.js';
import { noteRoutes } from './modules/notes.js';
import { apiKeyRoutes } from './modules/apikeys.js';
import { etaxRoutes } from './modules/etax.js';
import { aiRoutes } from './modules/ai.js';
import { helpAskRoutes } from './modules/help-ask.js';
import { companyAskRoutes } from './modules/company-ask.js';
import { aiDeskRoutes } from './modules/ai-desk.js';
import { substituteRoutes } from './modules/docs/substitute.js';
import { securityRoutes } from './modules/security.js';
import { emailCodeRoutes } from './modules/email-code.js';
import { passkeyRoutes } from './modules/passkey.js';
import { expressImportRoutes } from './modules/express-import.js';
import { pdpaRoutes } from './modules/pdpa.js';
import { tenantMoveRoutes } from './modules/tenant-move.js';
import { syncRoutes } from './modules/sync/index.js';
import { neighborRoutes } from './modules/neighbors.js';
import { companyImageRoutes } from './modules/company-images.js';
import { initFileStore, type FileStore } from './storage/index.js';
import { itemImageRoutes } from './modules/item-images.js';
import { attachmentRoutes } from './modules/attachments.js';
import { tradeImportRoutes } from './modules/trade-import.js';
import { docImportRoutes } from './modules/doc-import.js';
import { masterImportRoutes } from './modules/master-import.js';
import { importMapRoutes } from './modules/import-map.js';
import { journalImportRoutes } from './modules/gl/journal-import.js';
import { signupRoutes } from './modules/signup.js';
import { signupMailRoutes } from './modules/signup-mail.js';
import { i18nNameRoutes } from './modules/i18n-names.js';
import { changeRoutes } from './modules/changes.js';
import { arSettlementRoutes } from './modules/ar-settlements.js';
import { wtsRoutes } from './modules/wts.js';
import { wtsLivingRoutes } from './modules/wts-living.js';
import { tenantModuleRoutes } from './modules/tenant-modules.js';
import { companyMoveRoutes } from './modules/company-move.js';
import { providerActionRoutes } from './modules/provider-actions.js';
import { onlineRoutes } from './modules/online.js';
import { listExportRoutes } from './modules/list-export.js';
import { hubRoutes } from './modules/hub.js';
import { inventoryAccountRoutes } from './modules/gl/inventory.js';
import { payrollMasterRoutes } from './modules/payroll/master.js';
import { payrollRunRoutes } from './modules/payroll/runs.js';
import { payrollFormRoutes } from './modules/payroll/forms.js';
import { payrollFileRoutes } from './modules/payroll/files.js';
import { mcpOauthRoutes } from './modules/mcp-oauth.js';
import { mcpServerRoutes } from './modules/mcp-server.js';

export async function buildApp(database: Database, cfg: Config, opts: { files?: FileStore } = {}): Promise<FastifyInstance> {
  // ที่เก็บไฟล์ (docs/20 ข้อ 9): FILES_DRIVER=r2 → Cloudflare R2 · ไม่ตั้ง = local (รูปอยู่ในฐานข้อมูลเหมือนเดิม)
  const files = initFileStore(cfg, opts.files);
  // เชื่อ X-Forwarded-For/-Proto เฉพาะคำขอจากเครื่องนี้ (cloudflared ของ buddy.worktruesolution.net / buddyapp) → req.ip = IP จริงของผู้ใช้ในประวัติ · req.protocol = https
  // คำขอจากเครื่องอื่นในวงแลนส่ง header นี้มาก็ไม่เชื่อ (tools/tunnel/README.md)
  // บนคลาวด์ (cloud/worker.js): container รับคำขอจาก Worker เท่านั้น และ Worker เขียน X-Forwarded-* ใหม่ทุกครั้ง → BUDDY_TRUST_PROXY=1 เชื่อทุกต้นทาง
  const trustProxy = process.env.BUDDY_TRUST_PROXY === '1' ? true : ['127.0.0.1', '::1'];
  const app = Fastify({ logger: process.env.NODE_ENV === 'test' ? false : { level: process.env.LOG_LEVEL ?? 'info' }, bodyLimit: 20 * 1024 * 1024, trustProxy });
  await app.register(cookie);
  const { db } = database;

  app.setErrorHandler((err, req, reply) => {
    if (err instanceof AppError) {
      // HANDOFF 207: เจ้าหน้าที่ผู้ให้บริการโดนปฏิเสธข้อมูลของลูกค้าจริง — นับเพื่อแจ้งเตือนเมื่อซ้ำ ๆ
      if (err.code === 'PROVIDER_LOCKED' && req.auth?.isPlatform) noteAlert(db, 'LOCKED', { userId: req.auth.userId, username: req.auth.username }, { method: req.method, url: req.url, ip: req.ip, base: cfg.publicUrl });
      return sendError(reply, err);
    }
    if (err instanceof ZodError) return sendError(reply, zodToAppError(err));
    const pgErr = pgToAppError(err);
    if (pgErr) return sendError(reply, pgErr);
    const e = err as { statusCode?: number; message?: string };
    if (e.statusCode && e.statusCode < 500) return sendError(reply, new AppError(e.statusCode, 'BAD_REQUEST', e.message ?? 'คำขอไม่ถูกต้อง'));
    req.log.error(err);
    return sendError(reply, new AppError(500, 'INTERNAL', 'เกิดข้อผิดพลาดในระบบ กรุณาลองใหม่หรือติดต่อผู้ดูแล'));
  });

  attachAuth(app, db);
  // HANDOFF 207: รายการที่ศูนย์ผู้ให้บริการถี่ผิดปกติ (ต่อบัญชีเจ้าหน้าที่) → แจ้งเตือน
  app.addHook('onResponse', async (req, reply) => {
    const a = req.auth;
    if (a?.isPlatform && !a.apiKeyId && reply.statusCode < 500 && isConsoleAction(req.method, req.url)) noteAlert(db, 'BURST', { userId: a.userId, username: a.username }, { method: req.method, url: req.url, ip: req.ip, base: cfg.publicUrl });
  });
  await syncMenus(db);
  await syncSettingDefs(db);
  const rls = await rlsAvailable(database);
  if (!rls) app.log.warn('ไม่พบ role buddy_app หรือสลับเป็น buddy_app ไม่ได้ — ปิด Row-Level Security (ใช้การกรองในโค้ดอย่างเดียว · ดู docs/20 ข้อ 4)');
  attachPermissions(app, database, rls);
  // หน้าต่างทะเบียนทรัพย์สินหลังบันทึกเอกสารที่ลงบัญชีที่ดิน อาคารและอุปกรณ์ (hook ต่อจากตรวจสิทธิ์ — ต้องลงทะเบียนก่อน API อื่น)
  faRegisterRoutes(app, db);
  // ?db=1 = ตรวจว่าต่อฐานข้อมูลได้จริง (ตัวเฝ้าระบบ cloud/watch เรียกทุกนาที) — ต่อไม่ได้/ช้าเกิน 5 วินาที = 503
  app.get('/api/v1/health', async (req, reply) => {
    const base = { ok: true, mode: database.mode, version: appVersion() };
    if ((req.query as { db?: string } | undefined)?.db !== '1') return base;
    try {
      await Promise.race([
        sql`SELECT 1`.execute(database.raw),
        new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 5000).unref()),
      ]);
      return { ...base, db: 'ok', files: files.driver };   // ที่เก็บไฟล์ที่ใช้อยู่ (r2/local) — ตรวจหลังส่งกุญแจ R2 (HANDOFF 273)
    } catch {
      reply.code(503);
      return { ...base, ok: false, db: 'down', error: { code: 'DB_DOWN', message: 'โปรแกรมต่อฐานข้อมูลไม่ได้ — ตรวจสถานะ Supabase (โปรเจกต์ wts-prod) แล้วลองใหม่' } };
    }
  });
  app.get('/api/v1/menu', async () => MENU);
  authRoutes(app, db, cfg);
  inviteRoutes(app, db, cfg);
  providerRoutes(app, db);
  providerActionRoutes(app, db);
  onlineRoutes(app, db);
  usageRoutes(app, db);
  companyRoutes(app, database);
  companyAddressRoutes(app, db);
  companyVatRoutes(app, db);
  glRoutes(app, db);
  templateRoutes(app, db);
  priorYearRoutes(app, db);
  priorYearImportRoutes(app, db);
  budgetRoutes(app, db);
  permissionRoutes(app, db);
  settingsRoutes(app, db);
  lookupRoutes(app, db);
  partyRoutes(app, db);
  customerEnsureRoutes(app, db);
  partyMovementRoutes(app, db);
  itemAccountGroupRoutes(app, db);
  itemRoutes(app, db);
  chartTemplateRoutes(app, db);
  bankingRoutes(app, db);
  docTypeRoutes(app, db);
  dataTableRoutes(app, db);
  docRoutes(app, db);
  repostBatchRoutes(app, db);
  yearFixRoutes(app, db);
  projectRoutes(app, db);
  tradeRoutes(app, db);
  settleRoutes(app, db);
  cashDocRoutes(app, db);
  depositRefundRoutes(app, db);
  billRoutes(app, db);
  pettyCashRoutes(app, db);
  openingRoutes(app, db);
  whtRoutes(app, db);
  vatRoutes(app, db);
  taxFilingRoutes(app, db);
  stdTextRoutes(app, db);
  billInboxRoutes(app, db);
  accountRuleRoutes(app, db);
  stockRoutes(app, db);
  stockDocRoutes(app, db);
  stockCountRoutes(app, db);
  stockOpeningRoutes(app, db);
  serialRoutes(app, db);
  bankDocRoutes(app, db);
  chequeRoutes(app, db);
  bankReconRoutes(app, db);
  bankStatementRoutes(app, db);
  commissionRoutes(app, db);
  rptRoutes(app, db);
  dashboardRoutes(app, db);
  printRoutes(app, db);
  faRoutes(app, db);
  faPostingRoutes(app, db);
  yearEndRoutes(app, db);
  backupRoutes(app, database);
  noteRoutes(app, db);
  apiKeyRoutes(app, db);
  etaxRoutes(app, db);
  aiRoutes(app, db);
  helpAskRoutes(app, db);
  companyAskRoutes(app, db);
  aiDeskRoutes(app, db);
  substituteRoutes(app, db);
  securityRoutes(app, db);
  emailCodeRoutes(app, db);
  passkeyRoutes(app, db, cfg);
  expressImportRoutes(app, database);
  pdpaRoutes(app, db);
  tenantMoveRoutes(app, db);
  await syncRoutes(app, database);
  neighborRoutes(app, db);
  companyImageRoutes(app, db);
  itemImageRoutes(app, db);
  attachmentRoutes(app, db);
  payrollMasterRoutes(app, db);
  payrollRunRoutes(app, db);
  payrollFormRoutes(app, db);
  payrollFileRoutes(app, db);
  tradeImportRoutes(app, db);
  docImportRoutes(app, db);
  masterImportRoutes(app, db);
  importMapRoutes(app, db);
  journalImportRoutes(app, db);
  signupRoutes(app, database, cfg);
  signupMailRoutes(app, db, cfg);
  i18nNameRoutes(app, db);
  changeRoutes(app, db);
  arSettlementRoutes(app, db);
  wtsRoutes(app, db);
  wtsLivingRoutes(app, db);
  tenantModuleRoutes(app, db);
  companyMoveRoutes(app, db);
  hubRoutes(app, db, cfg);
  inventoryAccountRoutes(app, db);
  reportRoutes(app, db);
  // HANDOFF 215: ส่งออก Excel จากหน้ารายการ (เรียก API รายการเดิมซ้ำด้วย session เดิม)
  listExportRoutes(app, database, rls);
  // แอป AI ภายนอก (MCP อ่านอย่างเดียว · HANDOFF 344): การอนุญาต OAuth 2.1 + ประตู /mcp
  await mcpOauthRoutes(app, db, cfg);
  mcpServerRoutes(app, db, cfg);

  if (existsSync(cfg.webDist)) {
    await app.register(fastifyStatic, { root: cfg.webDist }); // wildcard: ไฟล์ที่ build ใหม่ใช้ได้ทันทีไม่ต้องเปิด server ใหม่
    app.setNotFoundHandler((req, reply) => {
      if (req.url.startsWith('/api/')) return sendError(reply, new AppError(404, 'NOT_FOUND', 'ไม่พบ API นี้'));
      return reply.sendFile('index.html');
    });
  }
  return app;
}

/** รุ่นของโปรแกรม = version.json ที่ราก repo (node tools/version/stamp.mjs) · BUDDY_VERSION ทับได้ · อ่านไม่ได้ = "dev" */
let cachedVersion: string | undefined;
export function appVersion(): string {
  if (cachedVersion) return cachedVersion;
  if (process.env.BUDDY_VERSION) return (cachedVersion = process.env.BUDDY_VERSION);
  try { cachedVersion = String(JSON.parse(readFileSync(new URL('../../../version.json', import.meta.url), 'utf8')).version ?? 'dev'); } catch { cachedVersion = 'dev'; }
  return cachedVersion;
}

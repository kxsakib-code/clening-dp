import crypto from 'crypto';
import {
  HIGH_RISK_AGENT_TOOLS,
  isAgentToolAuthorized,
  isSafeMediaUrl,
  type AgentAuditLogEntry,
  type AgentPendingApproval,
  type AgentPermissionKey,
  type Language,
  type OrderStatus,
  type Product,
} from '../src/lib/commerce';
import { runConfiguredAIText } from './aiRouter';
import { loadStore, saveStore } from './store';

export type AgentAToolName =
  | 'list_catalog_summary'
  | 'generate_sales_inventory_report'
  | 'create_product'
  | 'update_product_stock_or_price'
  | 'delete_product'
  | 'update_cms_content'
  | 'upsert_faq_item'
  | 'update_order_status'
  | 'update_payment_config';

export const AGENT_A_TOOL_PERMISSIONS: Record<AgentAToolName, AgentPermissionKey> = {
  list_catalog_summary: 'read_only',
  generate_sales_inventory_report: 'read_only',
  create_product: 'product_management',
  update_product_stock_or_price: 'inventory_management',
  delete_product: 'product_management',
  update_cms_content: 'cms_management',
  upsert_faq_item: 'content_editing',
  update_order_status: 'order_management',
  update_payment_config: 'cms_management',
};

export function appendAgentAudit(entry: Omit<AgentAuditLogEntry, 'id' | 'timestamp'>) {
  const db = loadStore();
  const full: AgentAuditLogEntry = {
    ...entry,
    id: `aud-${crypto.randomUUID().slice(0, 8)}`,
    timestamp: new Date().toISOString(),
  };
  db.agentAuditLogs = [full, ...db.agentAuditLogs].slice(0, 200);
  saveStore(db);
  return full;
}

export function executeAuthorizedAgentTool(params: {
  toolName: AgentAToolName;
  args: Record<string, unknown>;
  bypassApproval?: boolean;
  requestedBy: string;
}): {
  status: 'executed' | 'pending_approval' | 'denied';
  message: string;
  data?: unknown;
  approval?: AgentPendingApproval;
} {
  const db = loadStore();
  const { agentConfig } = db;
  const tenantId = agentConfig.tenantId;

  if (!agentConfig.agentA.enabled && !params.bypassApproval) {
    appendAgentAudit({
      tenantId,
      agentIdentity: 'agent_a_website_manager',
      action: params.toolName,
      targetResource: String(params.args.productId || params.args.orderNumber || 'store'),
      result: 'denied',
      approvalStatus: 'not_required',
      details: 'Agent A Website Management Agent is currently disabled.',
    });
    return { status: 'denied', message: 'Website Management Agent (Agent A) is currently disabled.' };
  }

  const requiredPerm = AGENT_A_TOOL_PERMISSIONS[params.toolName];
  if (!requiredPerm) {
    appendAgentAudit({
      tenantId,
      agentIdentity: 'agent_a_website_manager',
      action: String(params.toolName),
      targetResource: 'unknown',
      result: 'denied',
      approvalStatus: 'not_required',
      details: 'Tool is not on the authorized allowlist.',
    });
    return { status: 'denied', message: `Tool "${params.toolName}" is not in the authorized business allowlist.` };
  }

  if (!isAgentToolAuthorized(agentConfig.agentA.permissions, requiredPerm)) {
    appendAgentAudit({
      tenantId,
      agentIdentity: 'agent_a_website_manager',
      action: params.toolName,
      targetResource: String(params.args.productId || params.args.orderNumber || 'store'),
      result: 'denied',
      approvalStatus: 'not_required',
      details: `Missing required permission: ${requiredPerm}`,
    });
    return {
      status: 'denied',
      message: `Permission denied: Agent A does not have "${requiredPerm}" granted by the Admin.`,
    };
  }

  // High-risk approval gate
  if (
    !params.bypassApproval &&
    agentConfig.agentA.requireApprovalForHighRisk &&
    HIGH_RISK_AGENT_TOOLS.has(params.toolName)
  ) {
    const approval: AgentPendingApproval = {
      id: `apr-${crypto.randomUUID().slice(0, 8)}`,
      tenantId,
      toolName: params.toolName,
      summary: `Agent A requested high-risk action: ${params.toolName}`,
      args: params.args,
      requestedBy: params.requestedBy,
      createdAt: new Date().toISOString(),
      status: 'pending',
    };
    db.agentApprovals = [approval, ...db.agentApprovals].slice(0, 100);
    saveStore(db);
    appendAgentAudit({
      tenantId,
      agentIdentity: 'agent_a_website_manager',
      action: params.toolName,
      targetResource: String(params.args.productId || params.args.orderNumber || 'store'),
      result: 'pending_approval',
      approvalStatus: 'pending',
      details: `Queued for admin approval (${approval.id})`,
    });
    return {
      status: 'pending_approval',
      message: `High-risk action "${params.toolName}" requires admin approval before execution.`,
      approval,
    };
  }

  // Execute strictly bounded business tools
  const approvalTag = params.bypassApproval ? 'approved' : 'not_required';

  switch (params.toolName) {
    case 'list_catalog_summary': {
      const summary = db.products.map((p) => ({
        id: p.id,
        sku: p.sku,
        titleEn: p.titleEn,
        priceBDT: p.priceBDT,
        totalStock: p.variants.reduce((s, v) => s + v.stock, 0),
      }));
      appendAgentAudit({
        tenantId,
        agentIdentity: 'agent_a_website_manager',
        action: params.toolName,
        targetResource: 'catalog',
        result: 'success',
        approvalStatus: approvalTag,
        details: `Returned ${summary.length} products`,
      });
      return { status: 'executed', message: `Found ${summary.length} products in catalog.`, data: summary };
    }

    case 'generate_sales_inventory_report': {
      const totalRevenueBDT = db.orders.reduce((s, o) => s + o.totalBDT, 0);
      const lowStockProducts = db.products
        .map((p) => ({
          id: p.id,
          titleEn: p.titleEn,
          stock: p.variants.reduce((s, v) => s + v.stock, 0),
        }))
        .filter((x) => x.stock <= 8);
      const report = {
        tenantId,
        generatedAt: new Date().toISOString(),
        totalOrders: db.orders.length,
        totalRevenueBDT,
        totalProducts: db.products.length,
        totalCategories: db.categories.length,
        lowStockProducts,
      };
      appendAgentAudit({
        tenantId,
        agentIdentity: 'agent_a_website_manager',
        action: params.toolName,
        targetResource: 'reports',
        result: 'success',
        approvalStatus: approvalTag,
        details: `Orders: ${report.totalOrders}, Revenue: BDT ${report.totalRevenueBDT}`,
      });
      return {
        status: 'executed',
        message: `Sales & Inventory Report: ${report.totalOrders} orders totaling BDT ${report.totalRevenueBDT.toLocaleString()}, ${lowStockProducts.length} low-stock items.`,
        data: report,
      };
    }

    case 'create_product': {
      const titleEn = String(params.args.titleEn || '').trim();
      const titleBn = String(params.args.titleBn || titleEn).trim();
      const categoryId = String(params.args.categoryId || db.categories[0]?.id || 'cat-unstitched');
      const priceBDT = Math.max(1, Number(params.args.priceBDT) || 0);
      if (!titleEn || priceBDT <= 0) {
        return { status: 'denied', message: 'Valid titleEn and positive priceBDT are required.' };
      }
      const rawImg = String(params.args.imageUrl || '/src/assets/images/fuglu_dress_emerald_1796247328962.jpg');
      const imageUrl = isSafeMediaUrl(rawImg)
        ? rawImg
        : '/src/assets/images/fuglu_dress_emerald_1796247328962.jpg';
      const sku = String(params.args.sku || `FC-AG-${Date.now().toString().slice(-4)}`);
      const stock = Math.max(0, Math.floor(Number(params.args.stock) || 10));
      const newProd: Product = {
        id: `prod-${crypto.randomUUID().slice(0, 6)}`,
        categoryId,
        slug: titleEn.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
        titleBn,
        titleEn,
        subtitleBn: String(params.args.subtitleBn || ''),
        subtitleEn: String(params.args.subtitleEn || ''),
        descriptionBn: String(params.args.descriptionBn || ''),
        descriptionEn: String(params.args.descriptionEn || ''),
        sku,
        priceBDT,
        images: [imageUrl],
        variants: [
          {
            id: `v-${crypto.randomUUID().slice(0, 5)}`,
            labelBn: String(params.args.variantLabelBn || 'স্ট্যান্ডার্ড'),
            labelEn: String(params.args.variantLabelEn || 'Standard'),
            sku: `${sku}-1`,
            stock,
          },
        ],
        featured: true,
        isActive: true,
      };
      db.products.unshift(newProd);
      saveStore(db);
      appendAgentAudit({
        tenantId,
        agentIdentity: 'agent_a_website_manager',
        action: params.toolName,
        targetResource: newProd.id,
        result: 'success',
        approvalStatus: approvalTag,
        details: `Created "${newProd.titleEn}" at BDT ${newProd.priceBDT}`,
      });
      return { status: 'executed', message: `Created product "${newProd.titleEn}" (${newProd.id}).`, data: newProd };
    }

    case 'update_product_stock_or_price': {
      const productId = String(params.args.productId || '');
      const prod = db.products.find((p) => p.id === productId);
      if (!prod) return { status: 'denied', message: 'Product not found.' };
      if (params.args.priceBDT !== undefined) {
        prod.priceBDT = Math.max(1, Number(params.args.priceBDT));
      }
      if (params.args.stock !== undefined && prod.variants[0]) {
        prod.variants[0].stock = Math.max(0, Math.floor(Number(params.args.stock)));
      }
      saveStore(db);
      appendAgentAudit({
        tenantId,
        agentIdentity: 'agent_a_website_manager',
        action: params.toolName,
        targetResource: prod.id,
        result: 'success',
        approvalStatus: approvalTag,
        details: `Updated price/stock for ${prod.titleEn}`,
      });
      return { status: 'executed', message: `Updated ${prod.titleEn}.`, data: prod };
    }

    case 'delete_product': {
      const productId = String(params.args.productId || '');
      const before = db.products.length;
      db.products = db.products.filter((p) => p.id !== productId);
      if (db.products.length === before) return { status: 'denied', message: 'Product not found.' };
      saveStore(db);
      appendAgentAudit({
        tenantId,
        agentIdentity: 'agent_a_website_manager',
        action: params.toolName,
        targetResource: productId,
        result: 'success',
        approvalStatus: approvalTag,
        details: `Deleted product ${productId}`,
      });
      return { status: 'executed', message: `Deleted product ${productId}.` };
    }

    case 'update_cms_content': {
      if (typeof params.args.announcementBn === 'string') db.cms.announcementBn = params.args.announcementBn;
      if (typeof params.args.announcementEn === 'string') db.cms.announcementEn = params.args.announcementEn;
      if (typeof params.args.heroTitleBn === 'string') db.cms.heroTitleBn = params.args.heroTitleBn;
      if (typeof params.args.heroTitleEn === 'string') db.cms.heroTitleEn = params.args.heroTitleEn;
      saveStore(db);
      appendAgentAudit({
        tenantId,
        agentIdentity: 'agent_a_website_manager',
        action: params.toolName,
        targetResource: 'cms',
        result: 'success',
        approvalStatus: approvalTag,
        details: 'Updated CMS storefront copy',
      });
      return { status: 'executed', message: 'CMS storefront copy updated.', data: db.cms };
    }

    case 'upsert_faq_item': {
      const qBn = String(params.args.questionBn || '').trim();
      const qEn = String(params.args.questionEn || qBn).trim();
      const aBn = String(params.args.answerBn || '').trim();
      const aEn = String(params.args.answerEn || aBn).trim();
      if (!qEn || !aEn) return { status: 'denied', message: 'FAQ question and answer required.' };
      const faq = {
        id: `faq-${crypto.randomUUID().slice(0, 5)}`,
        questionBn: qBn,
        questionEn: qEn,
        answerBn: aBn,
        answerEn: aEn,
      };
      db.cms.pages.faqItems.push(faq);
      saveStore(db);
      appendAgentAudit({
        tenantId,
        agentIdentity: 'agent_a_website_manager',
        action: params.toolName,
        targetResource: faq.id,
        result: 'success',
        approvalStatus: approvalTag,
        details: `Added FAQ: ${faq.questionEn}`,
      });
      return { status: 'executed', message: `Added FAQ "${faq.questionEn}".`, data: faq };
    }

    case 'update_order_status': {
      const orderNumber = String(params.args.orderNumber || '').trim();
      const status = String(params.args.status || '') as OrderStatus;
      const allowed: OrderStatus[] = ['pending', 'confirmed', 'shipped', 'delivered', 'cancelled'];
      if (!allowed.includes(status)) return { status: 'denied', message: 'Invalid order status.' };
      const order = db.orders.find(
        (o) => o.orderNumber.toLowerCase() === orderNumber.toLowerCase() || o.id === orderNumber
      );
      if (!order) return { status: 'denied', message: 'Order not found.' };
      order.status = status;
      saveStore(db);
      appendAgentAudit({
        tenantId,
        agentIdentity: 'agent_a_website_manager',
        action: params.toolName,
        targetResource: order.orderNumber,
        result: 'success',
        approvalStatus: approvalTag,
        details: `Order status set to ${status}`,
      });
      return { status: 'executed', message: `Order ${order.orderNumber} updated to ${status}.`, data: order };
    }

    case 'update_payment_config': {
      if (typeof params.args.codEnabled === 'boolean') {
        db.cms.paymentConfig.codEnabled = params.args.codEnabled;
        db.cms.paymentConfig.methods.cod.enabled = params.args.codEnabled;
      }
      if (typeof params.args.bkashEnabled === 'boolean') {
        db.cms.paymentConfig.bkashEnabled = params.args.bkashEnabled;
        db.cms.paymentConfig.methods.bkash.enabled = params.args.bkashEnabled;
      }
      saveStore(db);
      appendAgentAudit({
        tenantId,
        agentIdentity: 'agent_a_website_manager',
        action: params.toolName,
        targetResource: 'paymentConfig',
        result: 'success',
        approvalStatus: approvalTag,
        details: 'Updated payment configuration',
      });
      return { status: 'executed', message: 'Payment configuration updated.' };
    }
  }
}

export async function runAgentANaturalLanguageCommand(params: {
  instruction: string;
  lang: Language;
  requestedBy: string;
}) {
  const db = loadStore();
  if (!db.agentConfig.agentA.enabled) {
    return {
      status: 'denied' as const,
      message: 'Website Management Agent (Agent A) is disabled. Enable it in Agent A settings or use Manual CMS.',
    };
  }

  const toolListDescription = [
    'Available authorized tools (return STRICT JSON ONLY with {"tool": string, "args": object}):',
    '1. list_catalog_summary {}',
    '2. generate_sales_inventory_report {}',
    '3. create_product {"titleEn": string, "titleBn": string, "categoryId": "cat-unstitched"|"cat-footwear"|"cat-cosmetics", "priceBDT": number, "stock": number}',
    '4. update_product_stock_or_price {"productId": string, "priceBDT"?: number, "stock"?: number}',
    '5. delete_product {"productId": string} (high-risk)',
    '6. update_cms_content {"announcementBn"?: string, "announcementEn"?: string, "heroTitleBn"?: string, "heroTitleEn"?: string}',
    '7. upsert_faq_item {"questionBn": string, "questionEn": string, "answerBn": string, "answerEn": string}',
    '8. update_order_status {"orderNumber": string, "status": "pending"|"confirmed"|"shipped"|"delivered"|"cancelled"} (high-risk)',
  ].join('\n');

  const aiResult = await runConfiguredAIText({
    lang: params.lang,
    systemOverride:
      `You are Agent A (Website Management Agent) for Fuglu Collection.\n` +
      `Translate the admin's instruction into a single JSON tool call from the allowlist below. Do not output markdown fences or extra prose.\n` +
      toolListDescription,
    prompt: params.instruction,
  });

  const rawText = aiResult.text.replace(/```json|```/g, '').trim();
  let parsed: { tool?: string; args?: Record<string, unknown> };
  try {
    parsed = JSON.parse(rawText) as { tool?: string; args?: Record<string, unknown> };
  } catch {
    return {
      status: 'error' as const,
      message: `Agent returned unstructured output instead of a tool call: ${rawText.slice(0, 200)}`,
    };
  }

  const toolName = parsed.tool as AgentAToolName;
  if (!toolName || !(toolName in AGENT_A_TOOL_PERMISSIONS)) {
    return {
      status: 'denied' as const,
      message: `Blocked unauthorized or unknown tool call "${String(parsed.tool)}".`,
    };
  }

  return executeAuthorizedAgentTool({
    toolName,
    args: parsed.args || {},
    requestedBy: params.requestedBy,
  });
}

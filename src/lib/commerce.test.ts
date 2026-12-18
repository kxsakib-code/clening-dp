import test from 'node:test';
import assert from 'node:assert/strict';
import {
  HIGH_RISK_AGENT_TOOLS,
  calculateCartTotals,
  calculateShippingFee,
  formatBDT,
  getTotalProductStock,
  isAgentToolAuthorized,
  isSafeMediaUrl,
  isValidPublicHttpUrl,
  maskSecretValue,
  type AgentPermissionKey,
} from './commerce';

test('calculateShippingFee applies Dhaka, outside Dhaka, and free threshold accurately', () => {
  assert.equal(calculateShippingFee('dhaka', 1500, 5000, 70, 130), 70);
  assert.equal(calculateShippingFee('outside_dhaka', 1500, 5000, 70, 130), 130);
  assert.equal(calculateShippingFee('outside_dhaka', 5000, 5000, 70, 130), 0);
  assert.equal(calculateShippingFee('dhaka', 0, 5000, 70, 130), 0);
});

test('calculateCartTotals computes itemCount, subtotal, deliveryFee, and total', () => {
  const result = calculateCartTotals(
    [
      { unitPriceBDT: 2000, quantity: 2 },
      { unitPriceBDT: 500, quantity: 1 },
    ],
    'dhaka',
    5000,
    70,
    130
  );
  assert.equal(result.itemCount, 3);
  assert.equal(result.subtotalBDT, 4500);
  assert.equal(result.deliveryFeeBDT, 70);
  assert.equal(result.totalBDT, 4570);
});

test('getTotalProductStock sums positive variant stock counts', () => {
  const total = getTotalProductStock({
    variants: [
      { id: '1', labelBn: 'A', labelEn: 'A', sku: 'S1', stock: 5 },
      { id: '2', labelBn: 'B', labelEn: 'B', sku: 'S2', stock: 8 },
    ],
  });
  assert.equal(total, 13);
});

test('formatBDT formats currency in Bengali and English', () => {
  assert.equal(formatBDT(4850, 'bn'), '৳ 4,850');
  assert.equal(formatBDT(4850, 'en'), 'BDT 4,850');
});

test('SSRF and media URL validators block private hosts and javascript schemes', () => {
  assert.equal(isValidPublicHttpUrl('https://api.openai.com/v1'), true);
  assert.equal(isValidPublicHttpUrl('http://127.0.0.1:8080'), false);
  assert.equal(isValidPublicHttpUrl('http://169.254.169.254/latest'), false);
  assert.equal(isValidPublicHttpUrl('http://192.168.1.1/admin'), false);
  assert.equal(isValidPublicHttpUrl('javascript:alert(1)'), false);
  assert.equal(isSafeMediaUrl('/src/assets/images/test.jpg'), true);
  assert.equal(isSafeMediaUrl('/uploads/file.png'), true);
  assert.equal(isSafeMediaUrl('javascript:alert(1)'), false);
});

test('maskSecretValue masks secrets safely without exposing middle characters', () => {
  assert.equal(maskSecretValue(undefined), '');
  assert.equal(maskSecretValue(''), '');
  assert.equal(maskSecretValue('123456'), '••••••');
  assert.equal(maskSecretValue('AIzaSyD123456789XY'), 'AIza••••XY');
});

test('Agent A authorization and high-risk tool gates enforce permissions properly', () => {
  const basePerms: Record<AgentPermissionKey, boolean> = {
    read_only: true,
    content_editing: false,
    product_management: false,
    product_image_management: false,
    inventory_management: false,
    order_management: false,
    customer_support_tools: false,
    cms_management: false,
    full_approved_website_management: false,
  };

  assert.equal(isAgentToolAuthorized(basePerms, 'read_only'), true);
  assert.equal(isAgentToolAuthorized(basePerms, 'product_management'), false);
  assert.equal(isAgentToolAuthorized(basePerms, 'order_management'), false);

  const productPerms = { ...basePerms, product_management: true };
  assert.equal(isAgentToolAuthorized(productPerms, 'product_management'), true);
  assert.equal(isAgentToolAuthorized(productPerms, 'read_only'), true);
  assert.equal(isAgentToolAuthorized(productPerms, 'order_management'), false);

  const fullPerms = { ...basePerms, full_approved_website_management: true };
  assert.equal(isAgentToolAuthorized(fullPerms, 'order_management'), true);
  assert.equal(isAgentToolAuthorized(fullPerms, 'cms_management'), true);

  assert.equal(HIGH_RISK_AGENT_TOOLS.has('delete_product'), true);
  assert.equal(HIGH_RISK_AGENT_TOOLS.has('update_order_status'), true);
  assert.equal(HIGH_RISK_AGENT_TOOLS.has('update_payment_config'), true);
  assert.equal(HIGH_RISK_AGENT_TOOLS.has('generate_sales_inventory_report'), false);
});

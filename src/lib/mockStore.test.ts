import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MOCK_ADMIN_USER,
  MOCK_CUSTOMER_USER,
  getMockSessionRole,
  getMockSessionUser,
  getMockState,
  mockApplyAgentACommand,
  mockCreateSupportTicket,
  mockDeleteCategory,
  mockGetAnalyticsSummary,
  mockGetCustomerOrders,
  mockGetWishlist,
  mockMergeWishlist,
  mockPlaceOrder,
  mockRecordAnalyticsEvent,
  mockSaveCategory,
  mockSaveCms,
  mockSaveProduct,
  mockSavePromoCode,
  mockTrackOrder,
  mockUpdateCustomer,
  mockUpdateOrderStatus,
  mockValidatePromoCode,
  resetMockStore,
  setMockSessionRole,
} from './mockStore';

test('mockStore seeds nested categories, 8 three-piece products, promo codes, sample orders, and wholesale tickets', () => {
  const state = resetMockStore();
  const topCats = state.categories.filter((c) => !c.parentId);
  assert.equal(topCats.length, 3);
  assert.ok(state.categories.length >= 10);
  assert.equal(state.products.length, 8);
  assert.ok(state.promoCodes.some((p) => p.code === 'DP10'));
  assert.equal(state.orders.length, 3);
  assert.equal(state.supportTickets.length, 1);

  const tracked = mockTrackOrder('dp-2026-10421');
  assert.ok(tracked);
  assert.equal(tracked.status, 'confirmed');
  assert.equal(tracked.totalBDT, 4720);
});

test('mockPlaceOrder validates promo codes, atomically decrements variant stock, and registers tracking', () => {
  const initial = resetMockStore();
  const prod1 = initial.products.find((p) => p.id === 'prod-1');
  assert.ok(prod1);
  const startStock = prod1.variants[0].stock;

  const promoCheck = mockValidatePromoCode('DP10', 9300);
  assert.equal(promoCheck.valid, true);
  assert.equal(promoCheck.discountBDT, 930);

  const order = mockPlaceOrder({
    customerUid: MOCK_CUSTOMER_USER.uid,
    customerName: 'Nadia Rahman',
    customerPhone: '01711000111',
    address: 'Banani Road 7',
    city: 'Dhaka',
    shippingZone: 'dhaka',
    paymentMethod: 'cod',
    promoCode: 'DP10',
    items: [{ productId: 'prod-1', variantId: prod1.variants[0].id, quantity: 2 }],
  });

  assert.match(order.orderNumber, /^DP-\d{4}-\d{5}$/);
  assert.equal(order.subtotalBDT, 9300);
  assert.equal(order.discountBDT, 930);
  assert.equal(order.promoCode, 'DP10');
  assert.equal(order.deliveryFeeBDT, 0);
  assert.equal(order.totalBDT, 8370);

  const after = getMockState();
  const updatedProd = after.products.find((p) => p.id === 'prod-1');
  assert.equal(updatedProd?.variants[0].stock, startStock - 2);

  const tracked = mockTrackOrder(order.orderNumber);
  assert.ok(tracked);
  assert.equal(tracked.itemCount, 2);
  assert.equal(tracked.discountBDT, 930);
  assert.equal(tracked.promoCode, 'DP10');
  assert.equal(tracked.status, 'pending');

  const custOrders = mockGetCustomerOrders(MOCK_CUSTOMER_USER.uid);
  assert.equal(custOrders[0].orderNumber, order.orderNumber);
});

test('mockPlaceOrder throws when requested quantity exceeds stock', () => {
  resetMockStore();
  assert.throws(() => {
    mockPlaceOrder({
      customerUid: null,
      customerName: 'Test Buyer',
      customerPhone: '01700000000',
      address: 'Dhaka',
      city: 'Dhaka',
      shippingZone: 'dhaka',
      paymentMethod: 'cod',
      items: [{ productId: 'prod-4', variantId: 'v-104-std', quantity: 99 }],
    });
  }, /Insufficient stock/);
});

test('mockStore protects core categories, saves promo codes, versions CMS, and tracks wishlist + analytics', () => {
  const initial = resetMockStore();
  assert.throws(() => mockDeleteCategory('cat-georgette'), /Core DP Fashion categories/i);

  const customCat = mockSaveCategory({
    slug: 'bridal-three-piece',
    parentId: 'cat-georgette',
    level: 1,
    nameBn: 'ব্রাইডাল থ্রি-পিস',
    nameEn: 'Bridal Three-Piece',
    descriptionBn: 'সীমিত সংস্করণ',
    descriptionEn: 'Limited edition festive three-piece sets',
    imageUrl: '/src/assets/images/dp_festive_three_piece_1796980745547.jpg',
    sortOrder: 40,
    isActive: true,
    isCore: false,
  });
  const countAfterAdd = getMockState().categories.length;
  assert.equal(countAfterAdd, initial.categories.length + 1);
  mockDeleteCategory(customCat.id);
  assert.equal(getMockState().categories.length, initial.categories.length);

  // Promo code save & validate
  const savedPromo = mockSavePromoCode({
    code: 'VIP15',
    descriptionBn: '১৫% ছাড়',
    descriptionEn: '15% VIP Offer',
    discountPercent: 15,
    minOrderBDT: 1000,
    startsAt: '2026-01-01T00:00:00.000Z',
    expiresAt: '2027-12-31T23:59:59.000Z',
    isActive: true,
  });
  assert.equal(savedPromo.code, 'VIP15');
  assert.equal(mockValidatePromoCode('VIP15', 2000).discountBDT, 300);

  // CMS Revision History
  const versions = mockSaveCms(
    { ...initial.cms, heroTitleEn: 'Updated Hero Heading' },
    undefined,
    { label: 'Unit Test Snapshot', savedBy: 'Tester' }
  );
  assert.ok(versions.length >= 1);
  assert.equal(versions[0].label, 'Unit Test Snapshot');
  assert.equal(versions[0].cms.heroTitleEn, 'Updated Hero Heading');

  // Wishlist guest merge on login
  const merged = mockMergeWishlist(MOCK_CUSTOMER_USER.uid, ['prod-2', 'prod-7']);
  assert.ok(merged.includes('prod-2'));
  assert.ok(merged.includes('prod-7'));
  assert.deepEqual(mockGetWishlist(MOCK_CUSTOMER_USER.uid), merged);

  // First-party analytics tracking
  mockRecordAnalyticsEvent({
    visitorId: 'vis-test-1',
    sessionId: 'ses-test-1',
    eventType: 'session_start',
    path: '/',
  });
  mockRecordAnalyticsEvent({
    visitorId: 'vis-test-1',
    sessionId: 'ses-test-1',
    eventType: 'page_view',
    path: '/shop',
  });
  const traffic = mockGetAnalyticsSummary();
  assert.ok(traffic.totalVisitors >= 1);
  assert.ok(traffic.totalSessions >= 1);
  assert.ok(traffic.totalPageViews >= 1);

  const savedProd = mockSaveProduct({
    categoryId: 'cat-lawn',
    subcategoryId: 'cat-lawn-printed',
    slug: 'kashmir-floral-lawn-set',
    titleBn: 'কাশ্মীর ফ্লোরাল লন থ্রি-পিস',
    titleEn: 'Kashmir Floral Lawn Three-Piece',
    subtitleBn: 'আনস্টিচড সুইস লন',
    subtitleEn: 'Unstitched Printed Swiss Lawn Set',
    descriptionBn: 'নরম প্রিন্টেড লন',
    descriptionEn: 'Breathable factory-printed Swiss lawn ensemble',
    sku: 'DP-3P-399',
    priceBDT: 2750,
    images: ['/src/assets/images/dp_lawn_printed_1796980746155.jpg'],
    variants: [
      { id: 'v-kashmir-std', labelBn: 'স্ট্যান্ডার্ড', labelEn: 'Standard', sku: 'DP-3P-399-STD', stock: 12 },
    ],
    featured: false,
    isActive: true,
  });

  const cmdRes = mockApplyAgentACommand({
    commandType: 'update_price',
    summary: 'Updated price to 2900',
    targetProductId: savedProd.id,
    priceBDT: 2900,
  });
  assert.equal(cmdRes.executed, true);
  assert.equal(getMockState().products.find((p) => p.id === savedProd.id)?.priceBDT, 2900);

  mockUpdateOrderStatus({
    orderId: 'ord-demo-10421',
    orderNumber: 'DP-2026-10421',
    status: 'shipped',
  });
  assert.equal(mockTrackOrder('DP-2026-10421')?.status, 'shipped');

  mockUpdateCustomer('demo-cust-1', {
    name: 'Nadia Karim',
    phone: '01711999888',
    defaultAddress: 'Gulshan 2',
    defaultCity: 'Dhaka',
  });
  assert.equal(getMockState().customers[0].name, 'Nadia Karim');

  const ticketId = mockCreateSupportTicket({
    source: 'wholesale_inquiry',
    customerName: 'Boutique Buyer',
    customerContact: '01722222222',
    question: 'Interested in 40 unstitched sets wholesale',
  });
  assert.ok(getMockState().supportTickets.some((t) => t.id === ticketId));
});

test('mock session helpers toggle between guest, customer, and admin test modes', () => {
  setMockSessionRole('none');
  assert.equal(getMockSessionRole(), 'none');
  assert.equal(getMockSessionUser(), null);

  const cust = setMockSessionRole('customer');
  assert.equal(cust?.uid, MOCK_CUSTOMER_USER.uid);

  const admin = setMockSessionRole('admin');
  assert.equal(admin?.email, MOCK_ADMIN_USER.email);

  setMockSessionRole('none');
});

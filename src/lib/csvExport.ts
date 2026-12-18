import type {
  AdminOrderAnalyticsReport,
  CustomerPublic,
  Order,
} from './commerce';

function sanitizeCsvCell(value: unknown): string {
  let raw = String(value ?? '').replace(/[\r\n]+/g, ' ');
  if (/^[=+\-@\t]/.test(raw)) {
    raw = `'${raw}`;
  }
  const escaped = raw.replace(/"/g, '""');
  return `"${escaped}"`;
}

export function buildOrdersCsv(orders: Order[]): string {
  const headers = [
    'Order Number',
    'Invoice Number',
    'Date',
    'Customer Name',
    'Phone',
    'Email',
    'City',
    'Shipping Zone',
    'Address',
    'Items',
    'Subtotal BDT',
    'Discount BDT',
    'Delivery Fee BDT',
    'Total BDT',
    'Promo Code',
    'Payment Method',
    'Payment Verification',
    'Order Status',
  ];

  const rows = orders.map((order) => {
    const itemsSummary = (order.items || [])
      .map(
        (it) =>
          `${it.titleEn} (${it.variantLabel}${it.color ? ` · ${it.color}` : ''}) x${it.quantity}`
      )
      .join('; ');
    return [
      order.orderNumber,
      order.invoiceNumber || `INV-${order.orderNumber}`,
      order.createdAt,
      order.customerName,
      order.customerPhone,
      order.customerEmail || '',
      order.city,
      order.shippingZone,
      order.address,
      itemsSummary,
      Math.round(order.subtotalBDT),
      Math.round(order.discountBDT || 0),
      Math.round(order.deliveryFeeBDT),
      Math.round(order.totalBDT),
      order.promoCode || '',
      order.paymentMethod,
      order.paymentVerificationStatus || 'pending_cod',
      order.status,
    ]
      .map(sanitizeCsvCell)
      .join(',');
  });

  return [headers.map(sanitizeCsvCell).join(','), ...rows].join('\n');
}

export function buildCustomersCsv(customers: CustomerPublic[]): string {
  const headers = ['UID', 'Name', 'Email', 'Phone', 'Default City', 'Default Address', 'Created At'];
  const rows = customers.map((customer) =>
    [
      customer.uid,
      customer.name,
      customer.email,
      customer.phone,
      customer.defaultCity,
      customer.defaultAddress,
      customer.createdAt,
    ]
      .map(sanitizeCsvCell)
      .join(',')
  );
  return [headers.map(sanitizeCsvCell).join(','), ...rows].join('\n');
}

export function buildTopProductsCsv(
  topProducts: AdminOrderAnalyticsReport['topProducts']
): string {
  const headers = ['Product ID', 'Title EN', 'Title BN', 'Units Sold', 'Revenue BDT'];
  const rows = topProducts.map((item) =>
    [
      item.productId,
      item.titleEn,
      item.titleBn,
      Math.round(item.units),
      Math.round(item.revenue),
    ]
      .map(sanitizeCsvCell)
      .join(',')
  );
  return [headers.map(sanitizeCsvCell).join(','), ...rows].join('\n');
}

export function triggerCsvDownload(filename: string, csvContent: string): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const bom = '\uFEFF';
  const blob = new Blob([bom, csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

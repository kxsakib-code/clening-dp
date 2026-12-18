import { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Calendar,
  Download,
  Eye,
  Info,
  Package,
  Printer,
  ShoppingBag,
  TrendingUp,
  Users,
} from 'lucide-react';
import {
  formatBDT,
  type AdminOrderAnalyticsReport,
  type AnalyticsTrafficSummary,
  type CustomerPublic,
  type Language,
  type Order,
  type OrderStatus,
  type Product,
} from '../../lib/commerce';
import {
  buildOrdersCsv,
  buildTopProductsCsv,
  triggerCsvDownload,
} from '../../lib/csvExport';

type DatePreset = 'today' | 'last_7' | 'this_month' | 'prev_month' | 'custom';

interface AdminAnalyticsSectionProps {
  lang: Language;
  orders: Order[];
  customers: CustomerPublic[];
  products: Product[];
  trafficSummary: AnalyticsTrafficSummary;
  orderAnalytics: AdminOrderAnalyticsReport | null;
  loadingAnalytics?: boolean;
  exportingAllOrders?: boolean;
  onDateRangeChange?: (fromIso: string, toIso: string) => Promise<void> | void;
  onExportAllOrders?: () => Promise<void> | void;
}

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0);
}

function endOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59, 999);
}

function toInputDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function AdminAnalyticsSection({
  lang,
  orders,
  products,
  trafficSummary,
  orderAnalytics,
  loadingAnalytics = false,
  exportingAllOrders = false,
  onDateRangeChange,
  onExportAllOrders,
}: AdminAnalyticsSectionProps) {
  const [mountNow] = useState(() => new Date());
  const [preset, setPreset] = useState<DatePreset>('this_month');
  const [customFrom, setCustomFrom] = useState(
    toInputDate(new Date(mountNow.getFullYear(), mountNow.getMonth(), 1))
  );
  const [customTo, setCustomTo] = useState(toInputDate(mountNow));

  const range = useMemo(() => {
    const todayStart = startOfDay(mountNow);
    const todayEnd = endOfDay(mountNow);

    if (preset === 'today') {
      return { from: todayStart, to: todayEnd, label: 'Today' };
    }
    if (preset === 'last_7') {
      const from = startOfDay(new Date(mountNow.getTime() - 6 * 86400_000));
      return { from, to: todayEnd, label: 'Last 7 Days' };
    }
    if (preset === 'this_month') {
      const from = new Date(mountNow.getFullYear(), mountNow.getMonth(), 1, 0, 0, 0, 0);
      return { from, to: todayEnd, label: 'This Month' };
    }
    if (preset === 'prev_month') {
      const from = new Date(mountNow.getFullYear(), mountNow.getMonth() - 1, 1, 0, 0, 0, 0);
      const to = new Date(mountNow.getFullYear(), mountNow.getMonth(), 0, 23, 59, 59, 999);
      return { from, to, label: 'Previous Month' };
    }
    const parsedFrom = customFrom ? startOfDay(new Date(`${customFrom}T00:00:00`)) : todayStart;
    const parsedTo = customTo ? endOfDay(new Date(`${customTo}T00:00:00`)) : todayEnd;
    return {
      from: Number.isNaN(parsedFrom.getTime()) ? todayStart : parsedFrom,
      to: Number.isNaN(parsedTo.getTime()) ? todayEnd : parsedTo,
      label: `${customFrom} → ${customTo}`,
    };
  }, [mountNow, preset, customFrom, customTo]);

  useEffect(() => {
    if (onDateRangeChange) {
      void onDateRangeChange(range.from.toISOString(), range.to.toISOString());
    }
  }, [range.from.getTime(), range.to.getTime()]);

  const todayStr = toInputDate(mountNow);
  const a = orderAnalytics;

  const todayOrdersCount = a ? a.todayOrders : 0;
  const todayPending = a ? a.todayPending : 0;
  const todayConfirmed = a ? a.todayConfirmed : 0;
  const todayRevenue = a ? a.todayRevenue : 0;
  const monthlyOrdersCount = a ? a.monthlyOrders : 0;
  const monthlyPending = a ? a.monthlyPending : 0;
  const monthlyDelivered = a ? a.monthlyDelivered : 0;
  const monthlyRevenue = a ? a.monthlyRevenue : 0;
  const totalCustomers = a ? a.totalCustomers : 0;
  const newCustomersInRange = a ? a.newCustomersInRange : 0;
  const inTransitCount = a ? a.inTransitCount : 0;
  const rangeTotalOrders = a ? a.rangeTotalOrders : 0;
  const rangeNonCancelledOrders = a ? a.rangeNonCancelledOrders : 0;
  const rangeRevenue = a ? a.rangeRevenue : 0;
  const rangeDiscounts = a ? a.rangeDiscounts : 0;
  const rangeAov =
    rangeNonCancelledOrders > 0 ? Math.round(rangeRevenue / rangeNonCancelledOrders) : 0;

  const statusBreakdown = a?.statusBreakdown || {
    pending: 0,
    confirmed: 0,
    shipped: 0,
    delivered: 0,
    cancelled: 0,
  };
  const dailySeries = a?.dailySeries || [];
  const topProducts = a?.topProducts || [];
  const maxDailyRevenue = Math.max(1, ...dailySeries.map((d) => d.revenue));

  const conversionRate =
    trafficSummary.totalSessions > 0 && a
      ? ((a.totalOrders / trafficSummary.totalSessions) * 100).toFixed(1)
      : '—';

  function handleExportCsv() {
    triggerCsvDownload(`dp-orders-${preset}-${todayStr}.csv`, buildOrdersCsv(orders));
  }

  function handleExportTopProductsCsv() {
    triggerCsvDownload(
      `dp-top-products-${preset}-${todayStr}.csv`,
      buildTopProductsCsv(topProducts)
    );
  }

  return (
    <div className="space-y-8 print-sheet-reset">
      <div className="atelier-panel p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="text-[11px] uppercase tracking-[0.18em] text-dp-accent-deep font-sans-ui font-semibold flex items-center gap-1.5">
            <BarChart3 className="w-3.5 h-3.5" />
            <span>
              {lang === 'bn' ? 'সার্ভার-এগ্রিগেটেড পারফরম্যান্স রিপোর্ট' : 'SQL-Aggregated Analytics & Reports'}
            </span>
          </div>
          <h2 className="font-display text-2xl font-semibold text-dp-ink">
            {lang === 'bn' ? 'অর্ডার, আয় ও ভিজিটর ইনসাইট' : 'Orders, Revenue & Visitor Intelligence'}
            {loadingAnalytics && (
              <span className="ml-2 text-xs font-sans-ui font-normal text-dp-accent-deep">
                Updating...
              </span>
            )}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2 no-print">
          {(
            [
              { id: 'today', labelEn: 'Today', labelBn: 'আজ' },
              { id: 'last_7', labelEn: 'Last 7 Days', labelBn: '৭ দিন' },
              { id: 'this_month', labelEn: 'This Month', labelBn: 'এই মাস' },
              { id: 'prev_month', labelEn: 'Previous Month', labelBn: 'গত মাস' },
              { id: 'custom', labelEn: 'Custom', labelBn: 'কাস্টম' },
            ] as { id: DatePreset; labelEn: string; labelBn: string }[]
          ).map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPreset(p.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
                preset === p.id
                  ? 'bg-dp-ink text-dp-accent-dark border-dp-ink'
                  : 'bg-dp-paper-muted text-dp-ink-soft border-dp-ink/12 hover:text-dp-ink'
              }`}
            >
              {lang === 'bn' ? p.labelBn : p.labelEn}
            </button>
          ))}
          <button
            type="button"
            onClick={handleExportCsv}
            className="atelier-btn-secondary px-3 py-1.5 text-xs flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5 text-dp-accent-deep" />
            <span>Page CSV</span>
          </button>
          {onExportAllOrders && (
            <button
              type="button"
              disabled={exportingAllOrders}
              onClick={() => void onExportAllOrders()}
              className="atelier-btn-secondary px-3 py-1.5 text-xs flex items-center gap-1.5 disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5 text-dp-accent-deep" />
              <span>{exportingAllOrders ? 'Exporting...' : 'All Orders CSV'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleExportTopProductsCsv}
            className="atelier-btn-secondary px-3 py-1.5 text-xs flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5 text-dp-accent-deep" />
            <span>Top Products CSV</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="atelier-btn-primary px-3.5 py-1.5 text-xs flex items-center gap-1.5"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print Report</span>
          </button>
        </div>
      </div>

      {preset === 'custom' && (
        <div className="atelier-panel p-4 flex flex-wrap items-center gap-4 text-xs">
          <Calendar className="w-4 h-4 text-dp-accent-deep" />
          <label className="flex items-center gap-2">
            <span className="text-dp-ink-soft">From:</span>
            <input
              type="date"
              value={customFrom}
              onChange={(e) => setCustomFrom(e.target.value)}
              className="atelier-input py-1.5 px-2.5 w-auto"
            />
          </label>
          <label className="flex items-center gap-2">
            <span className="text-dp-ink-soft">To:</span>
            <input
              type="date"
              value={customTo}
              onChange={(e) => setCustomTo(e.target.value)}
              className="atelier-input py-1.5 px-2.5 w-auto"
            />
          </label>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="atelier-panel p-5 space-y-1.5">
          <div className="text-[11px] uppercase tracking-wider text-dp-ink-soft flex items-center justify-between">
            <span>{lang === 'bn' ? 'আজকের অর্ডার' : "Today's Orders"}</span>
            <ShoppingBag className="w-3.5 h-3.5 text-dp-accent-deep" />
          </div>
          <div className="font-mono-num text-2xl font-semibold text-dp-ink">
            {todayOrdersCount}
          </div>
          <div className="text-xs text-dp-ink-soft font-mono-num">
            Pending: {todayPending} · Confirmed: {todayConfirmed} · Rev:{' '}
            {formatBDT(todayRevenue, lang)}
          </div>
        </div>

        <div className="atelier-panel p-5 space-y-1.5">
          <div className="text-[11px] uppercase tracking-wider text-dp-ink-soft flex items-center justify-between">
            <span>{lang === 'bn' ? 'এই মাসের অর্ডার ও আয়' : 'Monthly Summary'}</span>
            <TrendingUp className="w-3.5 h-3.5 text-dp-accent-deep" />
          </div>
          <div className="font-mono-num text-2xl font-semibold text-dp-ink">
            {formatBDT(monthlyRevenue, lang)}
          </div>
          <div className="text-xs text-dp-ink-soft font-mono-num">
            {monthlyOrdersCount} orders · Pending: {monthlyPending} · Delivered: {monthlyDelivered}
          </div>
        </div>

        <div className="atelier-panel p-5 space-y-1.5">
          <div className="text-[11px] uppercase tracking-wider text-dp-ink-soft flex items-center justify-between">
            <span>{lang === 'bn' ? 'ক্রেতা সংখ্যা' : 'Customers'}</span>
            <Users className="w-3.5 h-3.5 text-dp-accent-deep" />
          </div>
          <div className="font-mono-num text-2xl font-semibold text-dp-ink">
            {totalCustomers}
          </div>
          <div className="text-xs text-dp-ink-soft font-mono-num">
            +{newCustomersInRange} new in {range.label} · {products.length} catalog items
          </div>
        </div>

        <div className="atelier-panel p-5 space-y-1.5">
          <div className="text-[11px] uppercase tracking-wider text-dp-ink-soft flex items-center justify-between">
            <span>{lang === 'bn' ? 'ওয়েবসাইট ভিজিটর' : 'First-Party Traffic'}</span>
            <Eye className="w-3.5 h-3.5 text-dp-accent-deep" />
          </div>
          <div className="font-mono-num text-2xl font-semibold text-dp-ink">
            {trafficSummary.totalVisitors}{' '}
            <span className="text-xs font-normal text-dp-ink-soft">visitors</span>
          </div>
          <div className="text-xs text-dp-ink-soft font-mono-num">
            Today: {trafficSummary.todayVisitors} · Sessions: {trafficSummary.totalSessions} · Views:{' '}
            {trafficSummary.totalPageViews} · Conv: {conversionRate}%
          </div>
        </div>
      </div>

      <div className="atelier-panel border-dp-accent/45 p-4 flex items-start gap-3 text-xs text-dp-ink-soft">
        <Info className="w-4 h-4 text-dp-accent-deep shrink-0 mt-0.5" />
        <div>
          <span className="font-semibold text-dp-ink">
            {lang === 'bn' ? 'ডেলিভারি পাইপলাইন:' : 'Active Fulfillment Pipeline:'}
          </span>{' '}
          {lang === 'bn'
            ? `বর্তমানে ${inTransitCount}টি অর্ডার কনফার্মড বা শিপড অবস্থায় রয়েছে।`
            : `${inTransitCount} orders are currently in confirmed or shipped fulfillment stages.`}
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-7 atelier-panel p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-dp-ink/10 pb-3">
            <div>
              <h3 className="font-display text-xl font-semibold text-dp-ink">
                Revenue & Order Volume ({range.label})
              </h3>
              <p className="text-xs text-dp-ink-soft font-mono-num mt-0.5">
                {rangeNonCancelledOrders} fulfilled/active · Revenue:{' '}
                {formatBDT(rangeRevenue, lang)} · AOV: {formatBDT(rangeAov, lang)} · Promo Discounts:{' '}
                {formatBDT(rangeDiscounts, lang)}
              </p>
            </div>
          </div>

          {dailySeries.length === 0 ? (
            <div className="py-12 text-center text-xs text-dp-ink-soft">
              No non-cancelled orders in this date window.
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-end gap-2 h-44 pt-4 px-2 border-b border-dp-ink/12">
                {dailySeries.map((d) => {
                  const pct = Math.max(8, Math.round((d.revenue / maxDailyRevenue) * 100));
                  return (
                    <div
                      key={d.day}
                      className="flex-1 min-w-[26px] flex flex-col items-center justify-end gap-1.5 h-full group"
                      title={`${d.day}: ${d.orders} orders · ${formatBDT(d.revenue, lang)}`}
                    >
                      <span className="font-mono-num text-[10px] text-dp-ink-soft opacity-80">
                        {d.orders}
                      </span>
                      <div
                        className="w-full max-w-[38px] rounded-t-md bg-dp-ink group-hover:bg-dp-accent transition-colors"
                        style={{ height: `${pct}%` }}
                      />
                    </div>
                  );
                })}
              </div>
              <div className="flex items-center justify-between text-[11px] font-mono-num text-dp-ink-soft">
                <span>{dailySeries[0]?.day}</span>
                <span>{dailySeries[dailySeries.length - 1]?.day}</span>
              </div>
            </div>
          )}
        </div>

        <div className="xl:col-span-5 atelier-panel p-6 space-y-4">
          <div className="border-b border-dp-ink/10 pb-3">
            <h3 className="font-display text-xl font-semibold text-dp-ink">
              Order Status Breakdown ({range.label})
            </h3>
            <p className="text-xs text-dp-ink-soft mt-0.5 font-mono-num">
              Total in range: {rangeTotalOrders} orders
            </p>
          </div>
          <div className="space-y-3">
            {(['pending', 'confirmed', 'shipped', 'delivered', 'cancelled'] as OrderStatus[]).map(
              (st) => {
                const count = statusBreakdown[st] || 0;
                const pct =
                  rangeTotalOrders > 0 ? Math.round((count / rangeTotalOrders) * 100) : 0;
                return (
                  <div key={st} className="space-y-1 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="capitalize font-medium text-dp-ink">{st}</span>
                      <span className="font-mono-num text-dp-ink-soft">
                        {count} ({pct}%)
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-dp-paper-muted overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          st === 'cancelled'
                            ? 'bg-red-500/70'
                            : st === 'delivered'
                              ? 'bg-dp-ink'
                              : 'bg-dp-accent'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              }
            )}
          </div>
        </div>
      </div>

      <div className="atelier-panel overflow-hidden">
        <div className="px-6 py-4 border-b border-dp-ink/10 flex items-center justify-between">
          <h3 className="font-display text-xl font-semibold text-dp-ink flex items-center gap-2">
            <Package className="w-4 h-4 text-dp-accent-deep" />
            <span>Best-Selling Products ({range.label})</span>
          </h3>
          <span className="text-xs text-dp-ink-soft font-mono-num">{topProducts.length} items</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-dp-paper-muted text-[11px] uppercase tracking-wider text-dp-ink-soft">
              <tr>
                <th className="text-left px-6 py-3">Product</th>
                <th className="text-right px-6 py-3">Units Sold</th>
                <th className="text-right px-6 py-3">Gross Revenue</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-dp-ink/8">
              {topProducts.length === 0 ? (
                <tr>
                  <td colSpan={3} className="px-6 py-8 text-center text-xs text-dp-ink-soft">
                    No product sales recorded in this date range.
                  </td>
                </tr>
              ) : (
                topProducts.map((tp) => (
                  <tr key={tp.productId} className="hover:bg-dp-paper-muted/60">
                    <td className="px-6 py-3 font-medium text-dp-ink">
                      {lang === 'bn' ? tp.titleBn || tp.titleEn : tp.titleEn || tp.titleBn}
                    </td>
                    <td className="px-6 py-3 text-right font-mono-num text-dp-ink">
                      {tp.units}
                    </td>
                    <td className="px-6 py-3 text-right font-mono-num font-semibold text-dp-accent-deep">
                      {formatBDT(tp.revenue, lang)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

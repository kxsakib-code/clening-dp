import { Check, Clock, PackageCheck, Truck, XCircle } from 'lucide-react';
import type { Language, OrderStatus } from '../lib/commerce';

const STEPS: Array<{
  key: Exclude<OrderStatus, 'cancelled'>;
  labelEn: string;
  labelBn: string;
  Icon: typeof Clock;
}> = [
  { key: 'pending', labelEn: 'Placed', labelBn: 'অর্ডার প্রাপ্ত', Icon: Clock },
  { key: 'confirmed', labelEn: 'Confirmed', labelBn: 'নিশ্চিত', Icon: PackageCheck },
  { key: 'shipped', labelEn: 'Shipped', labelBn: 'পথে আছে', Icon: Truck },
  { key: 'delivered', labelEn: 'Delivered', labelBn: 'ডেলিভার্ড', Icon: Check },
];

export function OrderStatusTimeline({
  status,
  lang,
  surface = 'ivory',
}: {
  status: OrderStatus;
  lang: Language;
  surface?: 'ivory' | 'dark';
}) {
  const isDark = surface === 'dark';

  if (status === 'cancelled') {
    return (
      <div
        className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-lg border text-xs ${
          isDark
            ? 'bg-red-950/40 border-red-400/30 text-red-200'
            : 'bg-red-50 border-red-300/70 text-red-800'
        }`}
      >
        <XCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span className="font-medium">
          {lang === 'bn' ? 'অর্ডারটি বাতিল করা হয়েছে' : 'Order Cancelled'}
        </span>
      </div>
    );
  }

  const activeIdx = Math.max(
    0,
    STEPS.findIndex((s) => s.key === status)
  );

  return (
    <div className="w-full pt-1">
      <div className="grid grid-cols-4 gap-2">
        {STEPS.map((step, idx) => {
          const completed = idx <= activeIdx;
          const current = idx === activeIdx;
          const Icon = step.Icon;

          return (
            <div key={step.key} className="flex flex-col items-center text-center gap-1.5 relative">
              <div className="w-full flex items-center">
                <div
                  className={`h-[2px] flex-1 ${
                    idx === 0
                      ? 'bg-transparent'
                      : idx <= activeIdx
                        ? 'bg-dp-accent'
                        : isDark
                          ? 'bg-dp-on-dark/15'
                          : 'bg-dp-ink/12'
                  }`}
                />
                <span
                  className={`w-7 h-7 rounded-full flex items-center justify-center border transition-colors shrink-0 ${
                    current
                      ? 'bg-dp-accent border-dp-accent text-dp-accent-ink'
                      : completed
                        ? isDark
                          ? 'bg-dp-accent/25 border-dp-accent-dark text-dp-accent-dark'
                          : 'bg-dp-accent/15 border-dp-accent text-dp-accent-deep'
                        : isDark
                          ? 'bg-dp-ink border-dp-on-dark/20 text-dp-on-dark/60'
                          : 'bg-dp-paper border-dp-ink/15 text-dp-ink-soft'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                </span>
                <div
                  className={`h-[2px] flex-1 ${
                    idx === STEPS.length - 1
                      ? 'bg-transparent'
                      : idx < activeIdx
                        ? 'bg-dp-accent'
                        : isDark
                          ? 'bg-dp-on-dark/15'
                          : 'bg-dp-ink/12'
                  }`}
                />
              </div>
              <span
                className={`text-[11px] font-medium leading-tight ${
                  current
                    ? isDark
                      ? 'text-dp-accent-dark'
                      : 'text-dp-accent-deep'
                    : completed
                      ? isDark
                        ? 'text-dp-on-dark'
                        : 'text-dp-ink'
                      : isDark
                        ? 'text-dp-on-dark/60'
                        : 'text-dp-ink-soft'
                }`}
              >
                {lang === 'bn' ? step.labelBn : step.labelEn}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

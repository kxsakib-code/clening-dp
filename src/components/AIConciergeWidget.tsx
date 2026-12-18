import { useState, type FormEvent } from 'react';
import { MessageCircle, Send, Sparkles, TicketCheck, X } from 'lucide-react';
import {
  isValidPublicHttpUrl,
  type CustomerPublic,
  type Language,
  type Product,
  type SiteCMSConfig,
} from '../lib/commerce';
import type { AppAuthUser } from '../lib/supabaseClient';
import { isLocalMockModeEnabled } from '../lib/supabaseService';
import { t } from '../lib/i18n';
// TODO: REMOVE BEFORE PRODUCTION
import { getMockSessionRole, getMockState, mockCreateSupportTicket, mockTrackOrder } from '../lib/mockStore';

interface AIConciergeWidgetProps {
  lang: Language;
  cms: SiteCMSConfig;
  customer: CustomerPublic | null;
  authUser: AppAuthUser | null;
  products: Product[];
  onOpenProduct: (product: Product) => void;
}

interface ChatMessage {
  role: 'user' | 'assistant' | 'error';
  text: string;
  recommendedProductIds?: string[];
  ticketId?: string | null;
}

export function AIConciergeWidget({
  lang,
  cms,
  customer,
  authUser,
  products,
  onOpenProduct,
}: AIConciergeWidgetProps) {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [orderNumber, setOrderNumber] = useState('');
  const [customerContact, setCustomerContact] = useState('');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);

  async function handleAsk(e: FormEvent) {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || loading) return;
    setMessages((prev) => [...prev, { role: 'user', text: trimmed }]);
    setInput('');
    setLoading(true);

    try {
      const trimmedOrder = orderNumber.trim();
      const useMockCtx = isLocalMockModeEnabled() && getMockSessionRole() !== 'none';
      const mockState = useMockCtx ? getMockState() : null;
      const mockOrderSummary = useMockCtx && trimmedOrder ? mockTrackOrder(trimmedOrder) : null;

      const res = await fetch('/api/agent-b', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          message: trimmed,
          lang,
          customerName: customer?.name || authUser?.displayName || undefined,
          customerContact:
            customerContact.trim() || customer?.phone || customer?.email || undefined,
          customerUid: authUser?.uid || null,
          orderNumber: trimmedOrder || undefined,
          ...(useMockCtx && mockState
            ? {
                mockContext: {
                  products,
                  categories: mockState.categories,
                  dhakaDeliveryFee: cms.dhakaDeliveryFee,
                  outsideDhakaDeliveryFee: cms.outsideDhakaDeliveryFee,
                  freeShippingThreshold: cms.freeShippingThreshold,
                  orderTracking: mockOrderSummary,
                },
              }
            : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Agent B could not respond.');
      }

      if (useMockCtx && data.needsSupportTicket && data.ticketId) {
        mockCreateSupportTicket({
          id: String(data.ticketId),
          source: 'agent_b',
          customerUid: authUser?.uid || null,
          customerName: customer?.name || authUser?.displayName || 'Store Visitor',
          customerContact: customerContact.trim() || customer?.phone || customer?.email || '',
          orderNumber: trimmedOrder || undefined,
          question: trimmed,
          agentReplySummary: data.reply || '',
        });
      }

      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: data.reply || '',
          recommendedProductIds: Array.isArray(data.recommendedProductIds)
            ? data.recommendedProductIds
            : [],
          ticketId: data.ticketId || null,
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          role: 'error',
          text: err instanceof Error ? err.message : 'Unable to reach DP Fashion concierge.',
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  const hasWhatsapp = Boolean(cms.socialLinks.whatsappNumber.replace(/[^0-9]/g, ''));
  const hasMessenger = Boolean(cms.socialLinks.messengerUsername.trim());
  const safeFacebookUrl = isValidPublicHttpUrl(cms.socialLinks.facebookUrl)
    ? cms.socialLinks.facebookUrl.trim()
    : '';

  return (
    <div className="no-print fixed bottom-4 right-4 z-40 flex flex-col items-end gap-2.5">
      {open && (
        <div
          className="dp-modal-enter w-[calc(100vw-2rem)] sm:w-80 atelier-panel-dark rounded-xl border border-dp-accent-dark/40 overflow-hidden shadow-2xl"
          role="dialog"
          aria-label={t(lang, 'aiConciergeTitle')}
        >
          <div className="px-3.5 py-3 bg-dp-ink-input border-b border-dp-on-dark/10 flex items-center justify-between">
            <div className="space-y-0.5 min-w-0">
              <div className="text-xs font-semibold text-dp-on-dark flex items-center gap-1.5 truncate">
                <Sparkles className="w-3.5 h-3.5 text-dp-accent-dark shrink-0" aria-hidden="true" />
                <span className="truncate">{t(lang, 'aiConciergeTitle')}</span>
              </div>
              <div className="text-[10px] text-dp-on-dark/60 truncate">{t(lang, 'aiConciergeSubtitle')}</div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close AI assistant"
              className="w-7 h-7 rounded-full text-dp-on-dark/70 hover:text-dp-on-dark hover:bg-dp-ink flex items-center justify-center transition-colors shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="h-48 overflow-y-auto p-3 space-y-2.5 text-xs bg-dp-ink">
            {messages.length === 0 && (
              <div className="p-3 rounded-lg bg-dp-ink-input border border-dp-on-dark/10 text-[11px] text-dp-on-dark/75 leading-relaxed">
                {lang === 'bn'
                  ? 'আসসালামু আলাইকুম! DP Fashion-এর আনস্টিচড থ্রি-পিস, স্টক ও ডেলিভারি সম্পর্কে যেকোনো প্রশ্ন করুন।'
                  : 'Welcome to DP Fashion. Ask about unstitched three-piece collections, live stock, or delivery.'}
              </div>
            )}
            {messages.map((m, idx) => (
              <div key={idx} className="space-y-1.5">
                <div
                  className={`p-2.5 rounded-lg text-xs leading-relaxed whitespace-pre-wrap ${
                    m.role === 'user'
                      ? 'ml-6 bg-dp-accent/20 border border-dp-accent-dark/40 text-dp-on-dark'
                      : m.role === 'error'
                        ? 'bg-red-950/50 border border-red-400/30 text-red-200'
                        : 'mr-6 bg-dp-ink-input border border-dp-on-dark/10 text-dp-on-dark'
                  }`}
                >
                  {m.text}
                </div>
                {m.recommendedProductIds && m.recommendedProductIds.length > 0 && (
                  <div className="mr-6 flex flex-wrap gap-1">
                    {m.recommendedProductIds
                      .map((id) => products.find((p) => p.id === id))
                      .filter((p): p is Product => Boolean(p))
                      .slice(0, 2)
                      .map((prod) => (
                        <button
                          key={prod.id}
                          type="button"
                          onClick={() => onOpenProduct(prod)}
                          className="px-2 py-0.5 rounded bg-dp-ink-input border border-dp-accent-dark/40 text-[10px] text-dp-accent-dark hover:bg-dp-accent/20 transition-colors text-left truncate max-w-[200px]"
                        >
                          {lang === 'bn' ? prod.titleBn : prod.titleEn}
                        </button>
                      ))}
                  </div>
                )}
                {m.ticketId && (
                  <div className="mr-6 px-2.5 py-1.5 rounded-lg bg-dp-accent/15 border border-dp-accent-dark/35 text-[10px] text-dp-on-dark flex items-center gap-1.5">
                    <TicketCheck className="w-3 h-3 text-dp-accent-dark shrink-0" />
                    <span className="truncate">
                      {lang === 'bn' ? `টিকেট: ${m.ticketId}` : `Ticket: ${m.ticketId}`}
                    </span>
                  </div>
                )}
              </div>
            ))}
            {loading && (
              <div className="mr-6 p-2 rounded-lg bg-dp-ink-input border border-dp-on-dark/10 text-[11px] text-dp-on-dark/70">
                {lang === 'bn' ? 'যাচাই করা হচ্ছে...' : 'Checking catalog...'}
              </div>
            )}
          </div>

          <div className="px-3 py-2 bg-dp-ink-input border-t border-dp-on-dark/10 space-y-1.5 text-[10px] text-dp-on-dark/70">
            <div className="grid grid-cols-2 gap-1.5">
              <input
                value={orderNumber}
                onChange={(e) => setOrderNumber(e.target.value)}
                placeholder={lang === 'bn' ? 'অর্ডার # (ঐচ্ছিক)' : 'Order # (opt)'}
                aria-label="Order Number"
                className="px-2 py-1 rounded bg-dp-ink border border-dp-on-dark/15 font-mono-num text-dp-on-dark text-[10px] focus:outline-none focus:border-dp-accent-dark"
              />
              <input
                value={customerContact}
                onChange={(e) => setCustomerContact(e.target.value)}
                placeholder={lang === 'bn' ? 'ফোন/ইমেইল' : 'Phone/Email'}
                aria-label="Contact info"
                className="px-2 py-1 rounded bg-dp-ink border border-dp-on-dark/15 text-dp-on-dark text-[10px] focus:outline-none focus:border-dp-accent-dark"
              />
            </div>

            {(hasWhatsapp || hasMessenger || safeFacebookUrl) && (
              <div className="flex items-center justify-between pt-1 border-t border-dp-on-dark/10">
                <span className="text-dp-on-dark/50">{lang === 'bn' ? 'সরাসরি:' : 'Chat:'}</span>
                <div className="flex items-center gap-2.5">
                  {hasWhatsapp && (
                    <a
                      href={`https://wa.me/${cms.socialLinks.whatsappNumber.replace(/[^0-9]/g, '')}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-dp-accent-dark hover:underline"
                    >
                      WhatsApp
                    </a>
                  )}
                  {hasMessenger && (
                    <a
                      href={`https://m.me/${encodeURIComponent(cms.socialLinks.messengerUsername.trim())}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-dp-accent-dark hover:underline"
                    >
                      Messenger
                    </a>
                  )}
                </div>
              </div>
            )}
          </div>

          <form
            onSubmit={handleAsk}
            className="p-2.5 bg-dp-ink-input border-t border-dp-on-dark/10 flex gap-1.5"
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={t(lang, 'aiAskPlaceholder')}
              aria-label={t(lang, 'aiAskPlaceholder')}
              className="flex-1 px-2.5 py-1.5 rounded-lg bg-dp-ink border border-dp-on-dark/18 text-xs text-dp-on-dark focus:outline-none focus:border-dp-accent-dark"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              aria-label={t(lang, 'send')}
              className="atelier-btn-primary px-3 py-1.5 text-xs flex items-center justify-center disabled:opacity-40 shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>
      )}

      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label={t(lang, 'aiConciergeTitle')}
        className="px-3.5 py-2 rounded-full bg-dp-ink hover:bg-dp-ink-input text-dp-on-dark border border-dp-accent-dark/60 font-semibold text-xs shadow-xl flex items-center gap-2 transition-colors whitespace-nowrap"
      >
        <MessageCircle className="w-4 h-4 text-dp-accent-dark" />
        <span>{lang === 'bn' ? 'ডিপি ফ্যাশন সহায়ক' : 'DP Assistant'}</span>
      </button>
    </div>
  );
}

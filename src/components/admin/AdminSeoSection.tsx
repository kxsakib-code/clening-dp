import { useMemo, type FormEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FileSearch,
  Globe,
  Pencil,
  SearchCheck,
} from 'lucide-react';
import type { Category, Language, Product, SiteCMSConfig, TrackingConfig } from '../../lib/commerce';
import { auditCatalogSeo } from '../../lib/seo';

interface AdminSeoSectionProps {
  lang: Language;
  products: Product[];
  categories: Category[];
  cms: SiteCMSConfig;
  tracking: TrackingConfig;
  setTracking: (next: TrackingConfig) => void;
  onSaveIntegrations: (e: FormEvent) => Promise<void>;
  onEditProductSeo: (product: Product) => void;
}

const ISSUE_LABELS: Record<
  'missing_seo_title' | 'missing_seo_description' | 'short_description' | 'missing_tags',
  { en: string; bn: string }
> = {
  missing_seo_title: { en: 'Missing SEO Title', bn: 'SEO টাইটেল নেই' },
  missing_seo_description: { en: 'Missing Meta Description', bn: 'মেটা বিবরণ নেই' },
  short_description: { en: 'Short Description (<24 chars)', bn: 'বিবরণ সংক্ষিপ্ত' },
  missing_tags: { en: 'Missing SEO Tags', bn: 'ট্যাগ নেই' },
};

export function AdminSeoSection({
  lang,
  products,
  categories,
  cms,
  tracking,
  setTracking,
  onSaveIntegrations,
  onEditProductSeo,
}: AdminSeoSectionProps) {
  const audit = useMemo(
    () => auditCatalogSeo({ products, categories, cms, tracking }),
    [products, categories, cms, tracking]
  );

  const activeCategoryCount = useMemo(
    () => categories.filter((c) => c.isActive !== false).length,
    [categories]
  );

  return (
    <div className="space-y-8">
      <div className="atelier-panel p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="text-[11px] uppercase tracking-[0.18em] text-dp-accent-deep font-sans-ui font-semibold flex items-center gap-1.5">
            <SearchCheck className="w-3.5 h-3.5" />
            <span>{lang === 'bn' ? 'সার্চ ইঞ্জিন অপটিমাইজেশন ও ইনডেক্সিং' : 'SEO Audit & Indexing Console'}</span>
          </div>
          <h2 className="font-display text-2xl font-semibold text-dp-ink">
            {lang === 'bn' ? 'ক্যাটালগ SEO স্বাস্থ্য ও সার্চ কনসোল' : 'Catalog SEO Health & Search Console'}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href="/robots.txt"
            target="_blank"
            rel="noopener noreferrer"
            className="atelier-btn-secondary px-3.5 py-2 text-xs inline-flex items-center gap-1.5"
          >
            <Globe className="w-3.5 h-3.5 text-dp-accent-deep" />
            <span>robots.txt</span>
            <ExternalLink className="w-3 h-3" />
          </a>
          <a
            href="/sitemap.xml"
            target="_blank"
            rel="noopener noreferrer"
            className="atelier-btn-secondary px-3.5 py-2 text-xs inline-flex items-center gap-1.5"
          >
            <FileSearch className="w-3.5 h-3.5 text-dp-accent-deep" />
            <span>sitemap.xml</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="atelier-panel p-5 space-y-1.5">
          <div className="text-[11px] uppercase tracking-wider text-dp-ink-soft">
            Catalog SEO Score
          </div>
          <div className="font-mono-num text-2xl font-semibold text-dp-accent-deep">
            {audit.scorePercent}%
          </div>
          <div className="text-xs text-dp-ink-soft font-mono-num">
            {audit.passedProducts} / {audit.totalActiveProducts} active products complete
          </div>
        </div>

        <div className="atelier-panel p-5 space-y-1.5">
          <div className="text-[11px] uppercase tracking-wider text-dp-ink-soft">
            Missing Meta Titles / Desc
          </div>
          <div className="font-mono-num text-2xl font-semibold text-dp-ink">
            {audit.missingSeoTitleCount} / {audit.missingSeoDescriptionCount}
          </div>
          <div className="text-xs text-dp-ink-soft">Custom title & meta description coverage</div>
        </div>

        <div className="atelier-panel p-5 space-y-1.5">
          <div className="text-[11px] uppercase tracking-wider text-dp-ink-soft">
            Short Copy / Missing Tags
          </div>
          <div className="font-mono-num text-2xl font-semibold text-dp-ink">
            {audit.shortDescriptionCount} / {audit.missingTagsCount}
          </div>
          <div className="text-xs text-dp-ink-soft">Keyword & structured data readiness</div>
        </div>

        <div className="atelier-panel p-5 space-y-1.5">
          <div className="text-[11px] uppercase tracking-wider text-dp-ink-soft">
            Active Indexable Categories
          </div>
          <div className="font-mono-num text-2xl font-semibold text-dp-ink">
            {activeCategoryCount}
          </div>
          <div className="text-xs text-dp-ink-soft">Dynamic JSON-LD & canonical active</div>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Site Checks + Search Console Verification */}
        <form
          onSubmit={onSaveIntegrations}
          className="xl:col-span-5 atelier-panel p-6 space-y-5"
        >
          <div className="border-b border-dp-ink/10 pb-3">
            <h3 className="font-display text-xl font-semibold text-dp-ink">
              Technical SEO & Verification
            </h3>
            <p className="text-xs text-dp-ink-soft mt-1">
              Storefront renders canonical tags, JSON-LD schemas (Organization, WebSite, Product,
              BreadcrumbList, FAQPage), and noindex rules automatically.
            </p>
          </div>

          <div className="space-y-2.5">
            {audit.siteChecks.map((chk) => (
              <div
                key={chk.id}
                className="p-3 rounded-lg bg-dp-paper-muted border border-dp-ink/10 flex items-start gap-2.5 text-xs"
              >
                {chk.passed ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                )}
                <div>
                  <div className="font-semibold text-dp-ink">{chk.label}</div>
                  <div className="text-dp-ink-soft mt-0.5">{chk.detail}</div>
                </div>
              </div>
            ))}
          </div>

          <div className="pt-2 border-t border-dp-ink/10 space-y-3">
            <label className="block text-xs text-dp-ink-soft">
              Google Search Console Verification Token (`google-site-verification`)
            </label>
            <input
              value={tracking.googleSiteVerification || ''}
              onChange={(e) =>
                setTracking({ ...tracking, googleSiteVerification: e.target.value })
              }
              placeholder="Paste verification content token..."
              className="atelier-input text-xs py-2 font-mono-num"
            />
            <button type="submit" className="atelier-btn-primary px-5 py-2.5 text-xs">
              Save Verification Token
            </button>
          </div>
        </form>

        {/* Product SEO Issue Table */}
        <div className="xl:col-span-7 atelier-panel overflow-hidden">
          <div className="px-6 py-4 border-b border-dp-ink/10 flex items-center justify-between">
            <div>
              <h3 className="font-display text-xl font-semibold text-dp-ink">
                Products Needing SEO Enrichment ({audit.productIssues.length})
              </h3>
              <p className="text-xs text-dp-ink-soft mt-0.5">
                Fill custom SEO title, meta description, and keyword tags for higher search CTR.
              </p>
            </div>
          </div>

          {audit.productIssues.length === 0 ? (
            <div className="p-10 text-center text-xs text-emerald-800 bg-emerald-50/40">
              All {audit.totalActiveProducts} active products pass SEO metadata checks.
            </div>
          ) : (
            <div className="divide-y divide-dp-ink/10 max-h-[520px] overflow-y-auto">
              {audit.productIssues.map((item) => {
                const fullProduct = products.find((p) => p.id === item.productId);
                return (
                  <div
                    key={item.productId}
                    className="px-6 py-4 flex flex-wrap items-center justify-between gap-3 hover:bg-dp-paper-muted/50"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="font-medium text-sm text-dp-ink truncate">
                        {lang === 'bn' ? item.titleBn || item.titleEn : item.titleEn}
                      </div>
                      <div className="text-[11px] font-mono-num text-dp-ink-soft">
                        /product/{item.slug}
                      </div>
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {item.issues.map((code) => (
                          <span
                            key={code}
                            className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-200 text-[10px] font-medium"
                          >
                            {lang === 'bn' ? ISSUE_LABELS[code].bn : ISSUE_LABELS[code].en}
                          </span>
                        ))}
                      </div>
                    </div>
                    {fullProduct && (
                      <button
                        type="button"
                        onClick={() => onEditProductSeo(fullProduct)}
                        className="atelier-btn-secondary px-3.5 py-2 text-xs inline-flex items-center gap-1.5 shrink-0"
                      >
                        <Pencil className="w-3.5 h-3.5 text-dp-accent-deep" />
                        <span>{lang === 'bn' ? 'SEO এডিট' : 'Edit SEO'}</span>
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

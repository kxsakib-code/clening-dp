import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  ArrowUpDown,
  Award,
  CheckCircle2,
  Eye,
  Factory,
  Layers,
  MessageCircle,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Truck,
  X,
} from 'lucide-react';
import { Footer } from './components/Footer';
import { HeaderNav } from './components/HeaderNav';
import { MarqueeStrip } from './components/MarqueeStrip';
import { MediaImage } from './components/MediaImage';
import { ProductCard } from './components/ProductCard';
import {
  formatBDT,
  formatCartItemKey,
  getDescendantCategoryIds,
  getImagesForProductColor,
  getProductColorOptions,
  getTotalProductStock,
  isCosmeticsCategory,
  type CartItem,
  type Category,
  type CustomerPublic,
  type Language,
  type Order,
  type Product,
  type PromoPage,
  type SiteCMSConfig,
  type TrackingConfig,
} from './lib/commerce';
import {
  DEFAULT_CATEGORIES,
  DEFAULT_CMS,
  DEFAULT_PRODUCTS,
  DEFAULT_PROMO_PAGES,
  DEFAULT_TRACKING,
} from './lib/defaultSeed';
import { t } from './lib/i18n';
import {
  getTrackingConsent,
  initClientTrackingScripts,
  setTrackingConsent,
  trackStoreEvent,
  type TrackingConsentMode,
} from './lib/metaTracking';
// TODO: REMOVE BEFORE PRODUCTION
import {
  getMockSessionUser,
  getMockState,
  setMockSessionRole,
  subscribeMockSession,
} from './lib/mockStore';
import { buildJsonLdGraphs, buildRouteSeo, type SeoRoute } from './lib/seo';
import {
  checkIsAdmin,
  ensureAdminRecordAndSeed,
  fetchCustomerOrders,
  isLocalMockModeEnabled,
  mergeCustomerWishlistOnLogin,
  recordFirstPartyAnalyticsEvent,
  saveCustomerWishlist,
  subscribePublicStorefront,
  upsertCustomerProfile,
} from './lib/supabaseService';
import {
  signOutSupabase,
  supabase,
  toAppAuthUser,
  type AppAuthUser,
} from './lib/supabaseClient';

const AIConciergeWidget = lazy(() =>
  import('./components/AIConciergeWidget').then((m) => ({ default: m.AIConciergeWidget }))
);
const AdminPortal = lazy(() =>
  import('./components/AdminPortal').then((m) => ({ default: m.AdminPortal }))
);
const CartDrawer = lazy(() =>
  import('./components/CartDrawer').then((m) => ({ default: m.CartDrawer }))
);
const CheckoutModal = lazy(() =>
  import('./components/CheckoutModal').then((m) => ({ default: m.CheckoutModal }))
);
const CustomerPortal = lazy(() =>
  import('./components/CustomerPortal').then((m) => ({ default: m.CustomerPortal }))
);
const PromoLandingView = lazy(() =>
  import('./components/InfoPages').then((m) => ({ default: m.PromoLandingView }))
);
const StaticInfoPages = lazy(() =>
  import('./components/InfoPages').then((m) => ({ default: m.StaticInfoPages }))
);
const ProductDetailModal = lazy(() =>
  import('./components/ProductDetailModal').then((m) => ({ default: m.ProductDetailModal }))
);
const WholesalePage = lazy(() =>
  import('./components/WholesalePage').then((m) => ({ default: m.WholesalePage }))
);

type ActiveRoute =
  | 'home'
  | 'shop'
  | 'collections'
  | 'wholesale'
  | 'promo'
  | 'wishlist'
  | 'about'
  | 'faq'
  | 'contact'
  | 'shipping'
  | 'returns'
  | 'privacy'
  | 'terms'
  | 'track'
  | 'account'
  | 'admin'
  | 'not_found';

type SortOption = 'featured' | 'newest' | 'price_asc' | 'price_desc';
type SitePalette = 'jade-mist' | 'cerulean-amber' | 'classic-gold';

const CART_STORAGE_KEY = 'dp_bag_v1';
const WISHLIST_STORAGE_KEY = 'dp_wishlist_v1';
const VISITOR_ID_KEY = 'dp_visitor_v1';
const SESSION_ID_KEY = 'dp_session_v1';
const PALETTE_STORAGE_KEY = 'dp_studio_palette_v1';

const PALETTE_OPTIONS: {
  id: SitePalette;
  labelEn: string;
  labelBn: string;
  swatchClass: string;
}[] = [
  { id: 'jade-mist', labelEn: 'Jade & Mist', labelBn: 'জেড ও মিস্ট', swatchClass: 'bg-[#1F7A60]' },
  {
    id: 'cerulean-amber',
    labelEn: 'Cerulean & Amber',
    labelBn: 'সেরুলিয়ান ও অ্যাম্বার',
    swatchClass: 'bg-[#C78E28]',
  },
  { id: 'classic-gold', labelEn: 'Classic Gold', labelBn: 'ক্লাসিক গোল্ড', swatchClass: 'bg-[#C6A15B]' },
];

const ROUTE_PATHS: Record<Exclude<ActiveRoute, 'not_found'>, string> = {
  home: '/',
  shop: '/shop',
  collections: '/collections',
  wholesale: '/wholesale',
  promo: '/promo',
  wishlist: '/wishlist',
  track: '/track',
  about: '/about',
  faq: '/faq',
  contact: '/contact',
  shipping: '/shipping',
  returns: '/returns',
  privacy: '/privacy',
  terms: '/terms',
  account: '/account',
  admin: '/admin',
};

const FABRIC_CARDS = [
  {
    key: 'Georgette',
    labelEn: 'Georgette',
    labelBn: 'জর্জেট',
    descEn: 'Fluid drape & heavy multi-head embroidery for festive wear',
    descBn: 'উৎসব ও অনুষ্ঠানের জন্য সূক্ষ্ম এমব্রয়ডার্ড জর্জেট',
    image: '/src/assets/images/dp_georgette_embroidery_1796980745198.jpg',
  },
  {
    key: 'Lawn',
    labelEn: 'Swiss Lawn',
    labelBn: 'সুইস লন',
    descEn: 'Colorfast digital prints tailored for humid weather comfort',
    descBn: 'গরমে আরামদায়ক ও রঙ-পাকা ডিজিটাল প্রিন্টেড লন',
    image: '/src/assets/images/dp_lawn_printed_1796980746155.jpg',
  },
  {
    key: 'Cotton',
    labelEn: 'Combed Cotton',
    labelBn: 'কম্বড কটন',
    descEn: 'Pre-shrunk breathable weaves with crisp daily structure',
    descBn: 'দৈনন্দিন ব্যবহারের জন্য প্রি-শ্রাঙ্ক নরম সুতি থ্রি-পিস',
    image: '/src/assets/images/dp_cotton_chikankari_1796980746006.jpg',
  },
  {
    key: 'Silk & Organza',
    labelEn: 'Silk & Organza',
    labelBn: 'সিল্ক ও অর্গানজা',
    descEn: 'Sheer zari-bordered dupattas paired with tailored kameez',
    descBn: 'জারি বর্ডার অর্গানজা ওড়না ও সিল্ক ব্লেন্ড কালেকশন',
    image: '/src/assets/images/dp_festive_three_piece_1796980745547.jpg',
  },
];

const WORK_TYPES = [
  {
    key: 'Embroidery',
    labelEn: 'Multi-Head Embroidery',
    labelBn: 'মাল্টি-হেড এমব্রয়ডারি',
    captionEn: 'Resham & tonal floral threadwork produced on our floor',
    captionBn: 'নিজস্ব কারখানায় রেশম ও ফ্লোরাল সুতার কাজ',
  },
  {
    key: 'Printed',
    labelEn: 'Digital Printed',
    labelBn: 'ডিজিটাল প্রিন্ট',
    captionEn: 'Crisp Pakistani-inspired botanical & geometric motifs',
    captionBn: 'পাকিস্তানি অনুপ্রাণিত স্পষ্ট ফ্লোরাল ও জ্যামিতিক প্রিন্ট',
  },
  {
    key: 'Chikankari',
    labelEn: 'Chikankari',
    labelBn: 'চিকনকারি',
    captionEn: 'Textured schiffli & shadow-stitch panels with lace edging',
    captionBn: 'সূক্ষ্ম শিফলি ও চিকনকারি প্যানেলের আভিজাত্য',
  },
  {
    key: 'Zari & Sequin',
    labelEn: 'Zari & Sequin',
    labelBn: 'জারি ও সিকুইন',
    captionEn: 'Metallic zari borders and restrained evening shimmer',
    captionBn: 'দাওয়াত ও উৎসবের উপযোগী জারি ও সিকুইন বর্ডার',
  },
];

function parsePathname(pathname: string): {
  route: ActiveRoute;
  productSlug?: string;
  categorySlug?: string;
} {
  const clean = pathname.replace(/\/+$/, '') || '/';
  if (clean.startsWith('/product/')) {
    return { route: 'shop', productSlug: decodeURIComponent(clean.slice('/product/'.length)) };
  }
  if (clean.startsWith('/category/')) {
    return { route: 'shop', categorySlug: decodeURIComponent(clean.slice('/category/'.length)) };
  }
  if (clean === '/promo' || clean.startsWith('/promo/')) {
    return { route: 'promo' };
  }
  if (clean === '/admin/login') {
    return { route: 'admin' };
  }
  const match = (Object.entries(ROUTE_PATHS) as [ActiveRoute, string][]).find(
    ([, p]) => p === clean
  );
  return { route: match ? match[0] : 'not_found' };
}

function getOrCreateAnalyticsIds(): { visitorId: string; sessionId: string; isNewSession: boolean } {
  let visitorId = `vis-${Math.random().toString(36).slice(2, 10)}`;
  let sessionId = `ses-${Math.random().toString(36).slice(2, 10)}`;
  let isNewSession = false;

  try {
    const existingVid = localStorage.getItem(VISITOR_ID_KEY);
    if (existingVid) {
      visitorId = existingVid;
    } else {
      localStorage.setItem(VISITOR_ID_KEY, visitorId);
    }
    const existingSid = sessionStorage.getItem(SESSION_ID_KEY);
    if (existingSid) {
      sessionId = existingSid;
    } else {
      sessionStorage.setItem(SESSION_ID_KEY, sessionId);
      isNewSession = true;
    }
  } catch {
    isNewSession = true;
  }

  return { visitorId, sessionId, isNewSession };
}

function readGuestWishlist(): string[] {
  try {
    const raw = localStorage.getItem(WISHLIST_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

function splitHeroHeadline(title: string): { firstWord: string; rest: string } {
  const trimmed = title.trim();
  const idx = trimmed.search(/\s+/);
  if (idx === -1) return { firstWord: trimmed, rest: '' };
  return {
    firstWord: trimmed.slice(0, idx),
    rest: trimmed.slice(idx),
  };
}

export default function App() {
  const [lang, setLang] = useState<Language>('bn');
  const [palette, setPalette] = useState<SitePalette>(() => {
    try {
      const saved = localStorage.getItem(PALETTE_STORAGE_KEY);
      if (saved === 'jade-mist' || saved === 'cerulean-amber' || saved === 'classic-gold') {
        return saved;
      }
    } catch {
      // ignore storage errors
    }
    return 'jade-mist';
  });
  const [route, setRoute] = useState<ActiveRoute>(() => parsePathname(window.location.pathname).route);
  const [currentPath, setCurrentPath] = useState<string>(() => window.location.pathname || '/');
  const [pendingProductSlug, setPendingProductSlug] = useState<string | undefined>(
    () => parsePathname(window.location.pathname).productSlug
  );
  const [pendingCategorySlug, setPendingCategorySlug] = useState<string | undefined>(
    () => parsePathname(window.location.pathname).categorySlug
  );

  // Storefront Data
  const [cms, setCms] = useState<SiteCMSConfig>(DEFAULT_CMS);
  const [trackingConfig, setTrackingConfig] = useState<Partial<TrackingConfig>>(DEFAULT_TRACKING);
  const [trackingConsent, setTrackingConsentState] = useState<TrackingConsentMode>(() =>
    getTrackingConsent()
  );
  const [previewCmsDraft, setPreviewCmsDraft] = useState<SiteCMSConfig | null>(null);
  const [agentBEnabled, setAgentBEnabled] = useState(true);
  const [categories, setCategories] = useState<Category[]>(DEFAULT_CATEGORIES);
  const [products, setProducts] = useState<Product[]>(DEFAULT_PRODUCTS);
  const [promoPages, setPromoPages] = useState<PromoPage[]>(DEFAULT_PROMO_PAGES);

  const activeCms = previewCmsDraft || cms;

  // Shop Filters
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('all');
  const [selectedSubcategoryId, setSelectedSubcategoryId] = useState<string>('all');
  const [selectedFabric, setSelectedFabric] = useState<string>('all');
  const [selectedWorkType, setSelectedWorkType] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('featured');
  const [minPriceInput, setMinPriceInput] = useState('');
  const [maxPriceInput, setMaxPriceInput] = useState('');
  const [selectedColor, setSelectedColor] = useState<string>('all');
  const [inStockOnly, setInStockOnly] = useState(false);
  const [filtersDrawerOpen, setFiltersDrawerOpen] = useState(false);
  const [visibleShopCount, setVisibleShopCount] = useState(9);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  // Newsletter CTA strip state
  const [newsletterContact, setNewsletterContact] = useState('');
  const [newsletterSubscribed, setNewsletterSubscribed] = useState(false);

  // Modals & Drawers
  const [activeProduct, setActiveProduct] = useState<Product | null>(null);
  const [modalInitialColor, setModalInitialColor] = useState<string | undefined>(undefined);
  const [cartOpen, setCartOpen] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);

  // Shopping Bag & Wishlist
  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const saved = localStorage.getItem(CART_STORAGE_KEY);
      return saved ? (JSON.parse(saved) as CartItem[]) : [];
    } catch {
      return [];
    }
  });
  const [wishlistIds, setWishlistIds] = useState<string[]>(() => readGuestWishlist());

  // Auth State
  const [authUser, setAuthUser] = useState<AppAuthUser | null>(null);
  const [customer, setCustomer] = useState<CustomerPublic | null>(null);
  const [customerOrders, setCustomerOrders] = useState<Order[]>([]);
  const [isAdminUser, setIsAdminUser] = useState(false);
  const [adminName, setAdminName] = useState<string | null>(null);
  const [passwordRecoveryActive, setPasswordRecoveryActive] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // ignore storage quota errors
    }
  }, [cart]);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  useEffect(() => {
    document.documentElement.dataset.palette = palette;
    try {
      localStorage.setItem(PALETTE_STORAGE_KEY, palette);
    } catch {
      // ignore storage quota errors
    }
  }, [palette]);

  useEffect(() => {
    function handlePopState() {
      const pathname = window.location.pathname || '/';
      setCurrentPath(pathname);
      const parsed = parsePathname(pathname);
      setRoute(parsed.route);
      if (parsed.categorySlug) {
        const matchedCat = categories.find(
          (c) => c.slug === parsed.categorySlug && c.isActive !== false
        );
        if (matchedCat) {
          setSelectedCategoryId(matchedCat.id);
          setSelectedSubcategoryId('all');
        } else {
          setRoute('not_found');
        }
      } else if (parsed.route === 'shop' && !parsed.productSlug) {
        setSelectedCategoryId('all');
        setSelectedSubcategoryId('all');
      }
      if (parsed.productSlug) {
        const matched = products.find((p) => p.slug === parsed.productSlug);
        setActiveProduct(matched || null);
      } else {
        setActiveProduct(null);
      }
    }
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [products, categories]);

  // Live Supabase storefront subscription
  useEffect(() => {
    const unsub = subscribePublicStorefront({
      onCategories: (cats) => setCategories(cats),
      onProducts: (prods) => setProducts(prods),
      onPromoPages: (promos) => setPromoPages(promos),
      onCms: (nextCms, trackingPublic, nextAgentBEnabled) => {
        setCms(nextCms);
        setTrackingConfig(trackingPublic);
        setAgentBEnabled(nextAgentBEnabled);
        initClientTrackingScripts(trackingPublic);
      },
      onStockDelta: (productId, variantId, stock) => {
        setProducts((prev) =>
          prev.map((prod) =>
            prod.id !== productId
              ? prod
              : {
                  ...prod,
                  variants: prod.variants.map((v) =>
                    v.id === variantId ? { ...v, stock: Math.max(0, stock) } : v
                  ),
                }
          )
        );
      },
    });
    void trackStoreEvent({ eventName: 'PageView' });
    return () => unsub();
  }, []);

  // Analytics session + page view
  useEffect(() => {
    const { visitorId, sessionId, isNewSession } = getOrCreateAnalyticsIds();
    const path =
      route === 'not_found'
        ? window.location.pathname || '/404'
        : ROUTE_PATHS[route] || '/';
    if (isNewSession) {
      void recordFirstPartyAnalyticsEvent({
        visitorId,
        sessionId,
        eventType: 'session_start',
        path,
      });
    }
    void recordFirstPartyAnalyticsEvent({
      visitorId,
      sessionId,
      eventType: 'page_view',
      path,
    });
  }, [route]);

  const handleStorefrontDataChanged = useCallback(() => {
    if (isLocalMockModeEnabled() && !supabase) {
      const mockState = getMockState();
      setCategories(mockState.categories.filter((c) => c.isActive !== false));
      setProducts(mockState.products.filter((p) => p.isActive !== false));
      setPromoPages(mockState.promoPages.filter((p) => p.isPublished !== false));
      setCms(mockState.cms);
      setTrackingConfig(mockState.tracking);
      setAgentBEnabled(mockState.agentConfig.agentB.enabled !== false);
    }
  }, []);

  const syncSignedInUser = useCallback(async (user: AppAuthUser | null) => {
    setAuthUser(user);
    if (!user) {
      setCustomer(null);
      setCustomerOrders([]);
      setIsAdminUser(false);
      setAdminName(null);
      setWishlistIds(readGuestWishlist());
      return;
    }

    const adminFlag = await checkIsAdmin(user);
    setIsAdminUser(adminFlag);
    setAdminName(adminFlag ? user.displayName || user.email || 'Admin' : null);
    if (adminFlag) {
      ensureAdminRecordAndSeed(user).catch((err) =>
        console.warn('Bootstrap seed note:', err)
      );
    }

    try {
      const guestIds = readGuestWishlist();
      const [cust, ords, mergedWishlist] = await Promise.all([
        upsertCustomerProfile(user),
        fetchCustomerOrders(user.uid),
        mergeCustomerWishlistOnLogin(user.uid, guestIds),
      ]);
      setCustomer(cust);
      setCustomerOrders(ords);
      setWishlistIds(mergedWishlist);
      try {
        localStorage.setItem(WISHLIST_STORAGE_KEY, JSON.stringify(mergedWishlist));
      } catch {
        // ignore storage quota errors
      }
    } catch (err) {
      console.warn('Customer profile sync skipped:', err);
    }
  }, []);

  useEffect(() => {
    const mockAllowed = isLocalMockModeEnabled();
    if (!mockAllowed) {
      setMockSessionRole('none');
    }
    const initialMock = mockAllowed ? getMockSessionUser() : null;
    if (initialMock) {
      void syncSignedInUser(initialMock);
    }

    let hasLiveSupabaseUser = false;
    let unsubSupabase: (() => void) | undefined;

    if (supabase) {
      void supabase.auth.getSession().then(({ data }) => {
        const session = data.session;
        if (session?.user) {
          hasLiveSupabaseUser = true;
          if (mockAllowed) setMockSessionRole('none');
          void syncSignedInUser(toAppAuthUser(session.user, session.access_token));
        }
      });

      const { data: authListener } = supabase.auth.onAuthStateChange((event, session) => {
        if (event === 'PASSWORD_RECOVERY') {
          setPasswordRecoveryActive(true);
        }
        if (session?.user) {
          hasLiveSupabaseUser = true;
          if (mockAllowed) setMockSessionRole('none');
          void syncSignedInUser(toAppAuthUser(session.user, session.access_token));
        } else {
          hasLiveSupabaseUser = false;
          setPasswordRecoveryActive(false);
          void syncSignedInUser(mockAllowed ? getMockSessionUser() : null);
        }
      });
      unsubSupabase = () => authListener.subscription.unsubscribe();
    }

    const unsubMock = mockAllowed
      ? subscribeMockSession(() => {
          if (!hasLiveSupabaseUser) {
            void syncSignedInUser(getMockSessionUser());
          }
        })
      : () => {};

    return () => {
      unsubSupabase?.();
      unsubMock();
    };
  }, [syncSignedInUser]);

  const handleLogout = useCallback(async () => {
    if (isLocalMockModeEnabled()) setMockSessionRole('none');
    await signOutSupabase();
    setAuthUser(null);
    setCustomer(null);
    setCustomerOrders([]);
    setIsAdminUser(false);
    setAdminName(null);
    setPasswordRecoveryActive(false);
    setWishlistIds(readGuestWishlist());
  }, []);

  // Deep-linked product slug
  useEffect(() => {
    if (pendingProductSlug && products.length > 0) {
      const match = products.find((p) => p.slug === pendingProductSlug);
      if (match) {
        setActiveProduct(match);
      } else {
        setRoute('not_found');
      }
      setPendingProductSlug(undefined);
    }
  }, [pendingProductSlug, products]);

  // Deep-linked category slug
  useEffect(() => {
    if (pendingCategorySlug && categories.length > 0) {
      const match = categories.find((c) => c.slug === pendingCategorySlug && c.isActive !== false);
      if (match) {
        setSelectedCategoryId(match.id);
        setSelectedSubcategoryId('all');
        setRoute('shop');
      } else {
        setRoute('not_found');
      }
      setPendingCategorySlug(undefined);
    }
  }, [pendingCategorySlug, categories]);

  const activeCategoryForSeo = useMemo(
    () =>
      selectedCategoryId !== 'all'
        ? categories.find((c) => c.id === selectedCategoryId) || null
        : null,
    [categories, selectedCategoryId]
  );

  // SEO metadata & JSON-LD
  useEffect(() => {
    const upsertMeta = (attr: 'name' | 'property', key: string, content: string) => {
      let el = document.querySelector(`meta[${attr}="${key}"]`);
      if (!content) {
        el?.remove();
        return;
      }
      if (!el) {
        el = document.createElement('meta');
        el.setAttribute(attr, key);
        document.head.appendChild(el);
      }
      el.setAttribute('content', content);
    };

    const seoRoute: SeoRoute = activeProduct
      ? 'product'
      : route === 'shop' && activeCategoryForSeo
        ? 'category'
        : route;

    const metaEnv = (import.meta as { env?: Record<string, unknown> }).env ?? {};
    const stagingHostnames =
      typeof metaEnv.VITE_STAGING_HOSTNAMES === 'string' ? metaEnv.VITE_STAGING_HOSTNAMES : '';

    const seo = buildRouteSeo({
      route: seoRoute,
      lang,
      origin: window.location.origin,
      pathname: window.location.pathname,
      cms: activeCms,
      activeProduct,
      activePromo: route === 'promo' ? promoPages[0] || null : null,
      activeCategory: activeCategoryForSeo,
      stagingHostnames,
    });

    document.title = seo.title;
    upsertMeta('name', 'description', seo.description);
    upsertMeta('name', 'robots', seo.robots);
    upsertMeta('property', 'og:title', seo.title);
    upsertMeta('property', 'og:description', seo.description);
    upsertMeta('property', 'og:type', seo.ogType);
    upsertMeta('property', 'og:url', seo.canonicalUrl);
    if (seo.ogImage) upsertMeta('property', 'og:image', seo.ogImage);
    upsertMeta('name', 'twitter:title', seo.title);
    upsertMeta('name', 'twitter:description', seo.description);
    if (seo.ogImage) upsertMeta('name', 'twitter:image', seo.ogImage);
    upsertMeta(
      'name',
      'google-site-verification',
      (trackingConfig.googleSiteVerification || '').trim()
    );

    let canonical = document.querySelector('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.setAttribute('rel', 'canonical');
      document.head.appendChild(canonical);
    }
    canonical.setAttribute('href', seo.canonicalUrl);

    const graphs = buildJsonLdGraphs({
      origin: window.location.origin,
      cms: activeCms,
      categories,
      activeProduct,
      activeCategory: activeCategoryForSeo,
      route: seoRoute,
    });
    let ldScript = document.getElementById('dp-jsonld') as HTMLScriptElement | null;
    if (!ldScript) {
      ldScript = document.createElement('script');
      ldScript.id = 'dp-jsonld';
      ldScript.type = 'application/ld+json';
      document.head.appendChild(ldScript);
    }
    ldScript.textContent = JSON.stringify(graphs);
  }, [activeCms, lang, route, activeProduct, activeCategoryForSeo, promoPages, categories, trackingConfig]);

  // Search analytics debounce
  useEffect(() => {
    if (route !== 'shop') return;
    const trimmed = searchQuery.trim();
    if (trimmed.length < 2) return;
    const timer = window.setTimeout(() => {
      void trackStoreEvent({
        eventName: 'Search',
        searchQuery: trimmed.slice(0, 100),
        contentName: trimmed.slice(0, 100),
        externalId: authUser?.uid,
      });
    }, 600);
    return () => window.clearTimeout(timer);
  }, [route, searchQuery, authUser?.uid]);

  function navigateTo(next: ActiveRoute, pushUrl = true) {
    setRoute(next);
    setActiveProduct(null);
    setVisibleShopCount(9);
    const targetPath = next === 'not_found' ? '/404' : ROUTE_PATHS[next] || '/';
    setCurrentPath(targetPath);
    if (pushUrl && next !== 'not_found') {
      if (window.location.pathname !== targetPath) {
        window.history.pushState({ route: next }, '', targetPath);
      }
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function navigateByPath(path: string) {
    if (path.startsWith('/category/')) {
      const slug = decodeURIComponent(path.slice('/category/'.length));
      const matchedCat = categories.find((c) => c.slug === slug && c.isActive !== false);
      if (matchedCat) {
        openCategoryInShop(matchedCat.id);
        return;
      }
    }
    if (path === '/shop') {
      setSelectedCategoryId('all');
      setSelectedSubcategoryId('all');
      navigateTo('shop');
      return;
    }
    const parsed = parsePathname(path);
    if (parsed.route === 'admin') {
      setRoute('admin');
      setActiveProduct(null);
      setCurrentPath(path);
      if (window.location.pathname !== path) {
        window.history.pushState({ route: 'admin' }, '', path);
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    navigateTo(parsed.route);
  }

  function openShopWithFabric(fabric: string) {
    resetShopFilters();
    setSelectedFabric(fabric);
    navigateTo('shop');
  }

  function openShopWithWorkType(workType: string) {
    resetShopFilters();
    setSelectedWorkType(workType);
    navigateTo('shop');
  }

  function handleOpenSearch() {
    navigateTo('shop');
    window.setTimeout(() => {
      searchInputRef.current?.focus();
    }, 120);
  }

  function handleOpenProduct(product: Product, preferredColor?: string) {
    setModalInitialColor(preferredColor);
    setActiveProduct(product);
    const productPath = `/product/${encodeURIComponent(product.slug)}`;
    setCurrentPath(productPath);
    if (window.location.pathname !== productPath) {
      window.history.pushState({ route: 'shop', productSlug: product.slug }, '', productPath);
    }
    void trackStoreEvent({
      eventName: 'ViewContent',
      valueBDT: product.priceBDT,
      contentIds: [product.id],
      contentName: product.titleEn,
      userEmail: customer?.email,
      userPhone: customer?.phone,
      externalId: authUser?.uid,
    });
  }

  function handleCloseProduct() {
    setActiveProduct(null);
    setModalInitialColor(undefined);
    const backPath =
      route === 'not_found'
        ? '/shop'
        : route === 'shop' && activeCategoryForSeo?.slug
          ? `/category/${encodeURIComponent(activeCategoryForSeo.slug)}`
          : ROUTE_PATHS[route] || '/';
    setCurrentPath(backPath);
    if (window.location.pathname.startsWith('/product/')) {
      window.history.pushState({ route: route === 'not_found' ? 'shop' : route }, '', backPath);
    }
  }

  const handleToggleWishlist = useCallback(
    (productId: string) => {
      setWishlistIds((prev) => {
        const exists = prev.includes(productId);
        const nextIds = exists ? prev.filter((id) => id !== productId) : [productId, ...prev];
        try {
          localStorage.setItem(WISHLIST_STORAGE_KEY, JSON.stringify(nextIds));
        } catch {
          // ignore storage errors
        }
        if (authUser) {
          void saveCustomerWishlist(authUser.uid, nextIds);
        }
        return nextIds;
      });
    },
    [authUser]
  );

  function handleAddToCart(
    product: Product,
    variantId: string,
    quantity: number,
    buyNow = false,
    promoPageId?: string,
    selectedColor?: string
  ) {
    const variant = product.variants.find((v) => v.id === variantId) || product.variants[0];
    if (!variant) return;
    const isCosmetics = isCosmeticsCategory(product.categoryId, categories);
    const colorOptions = isCosmetics ? [] : getProductColorOptions(product, categories);
    const resolvedColorRaw = isCosmetics
      ? undefined
      : (variant.color || selectedColor || colorOptions[0]?.name)?.trim();
    const matchedColorOpt = resolvedColorRaw
      ? colorOptions.find((o) => o.name.toLowerCase() === resolvedColorRaw.toLowerCase())
      : undefined;
    const resolvedColor = matchedColorOpt?.name || resolvedColorRaw || undefined;

    const promo = promoPageId
      ? promoPages.find((p) => p.id === promoPageId && p.isPublished && p.productId === product.id)
      : undefined;
    const basePrice = promo ? promo.offerPriceBDT : product.priceBDT;
    const unitPriceBDT = basePrice + (variant.priceDeltaBDT || 0);
    const resolvedImage =
      getImagesForProductColor(product, resolvedColor, categories)[0] || product.images[0];
    const lineKey = formatCartItemKey(product.id, variant.id, resolvedColor);

    setCart((prev) => {
      const existing = prev.find(
        (i) => formatCartItemKey(i.productId, i.variantId, i.color) === lineKey
      );
      if (existing) {
        return prev.map((i) =>
          formatCartItemKey(i.productId, i.variantId, i.color) === lineKey
            ? {
                ...i,
                unitPriceBDT,
                promoPageId: promo?.id ?? i.promoPageId,
                quantity: Math.min(variant.stock, i.quantity + quantity),
              }
            : i
        );
      }
      return [
        ...prev,
        {
          productId: product.id,
          variantId: variant.id,
          titleBn: product.titleBn,
          titleEn: product.titleEn,
          variantLabelBn: variant.labelBn,
          variantLabelEn: variant.labelEn,
          ...(resolvedColor ? { color: resolvedColor } : {}),
          ...(matchedColorOpt?.nameBn || variant.colorBn
            ? { colorBn: variant.colorBn || matchedColorOpt?.nameBn }
            : {}),
          ...(matchedColorOpt?.hex || variant.colorHex
            ? { colorHex: variant.colorHex || matchedColorOpt?.hex }
            : {}),
          ...(variant.size ? { size: variant.size } : {}),
          imageUrl: resolvedImage,
          unitPriceBDT,
          quantity,
          ...(promo ? { promoPageId: promo.id } : {}),
        },
      ];
    });

    void trackStoreEvent({
      eventName: 'AddToCart',
      valueBDT: unitPriceBDT * quantity,
      contentIds: [product.id],
      contentName: `${product.titleEn}${resolvedColor ? ` (${resolvedColor})` : ''} × ${quantity}`,
      userEmail: customer?.email,
      userPhone: customer?.phone,
      externalId: authUser?.uid,
    });
    handleCloseProduct();

    if (buyNow) {
      void trackStoreEvent({
        eventName: 'InitiateCheckout',
        valueBDT: unitPriceBDT * quantity,
        contentIds: [product.id],
        contentName: product.titleEn,
        userEmail: customer?.email,
        userPhone: customer?.phone,
        externalId: authUser?.uid,
      });
      setCheckoutOpen(true);
    } else {
      setCartOpen(true);
    }
  }

  function handleQuickAddFromCard(product: Product, preferredColor?: string) {
    const firstAvailableVariant =
      product.variants.find((v) => v.stock > 0 && (!preferredColor || v.color === preferredColor)) ||
      product.variants.find((v) => v.stock > 0) ||
      product.variants[0];
    if (!firstAvailableVariant) return;
    handleAddToCart(product, firstAvailableVariant.id, 1, false, undefined, preferredColor);
  }

  function handleUpdateQty(productId: string, variantId: string, delta: number, color?: string) {
    const targetKey = formatCartItemKey(productId, variantId, color);
    setCart((prev) =>
      prev
        .map((item) =>
          formatCartItemKey(item.productId, item.variantId, item.color) === targetKey
            ? { ...item, quantity: item.quantity + delta }
            : item
        )
        .filter((item) => item.quantity > 0)
    );
  }

  function handleRemoveItem(productId: string, variantId: string, color?: string) {
    const targetKey = formatCartItemKey(productId, variantId, color);
    setCart((prev) =>
      prev.filter((i) => formatCartItemKey(i.productId, i.variantId, i.color) !== targetKey)
    );
  }

  // Category & Subcategory Helpers
  const topCategories = useMemo(
    () =>
      categories
        .filter((c) => c.isActive !== false && (!c.parentId || c.level === 0))
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [categories]
  );

  const shopSubcategories = useMemo(() => {
    if (selectedCategoryId === 'all') return [];
    const desc = new Set(getDescendantCategoryIds(categories, selectedCategoryId));
    return categories
      .filter((c) => c.isActive !== false && c.id !== selectedCategoryId && desc.has(c.id))
      .sort((a, b) => a.sortOrder - b.sortOrder);
  }, [categories, selectedCategoryId]);

  const availableColors = useMemo(() => {
    const set = new Set<string>();
    products
      .filter((p) => p.isActive !== false)
      .forEach((p) => {
        getProductColorOptions(p, categories).forEach((opt) => set.add(opt.name));
      });
    return Array.from(set).sort();
  }, [products, categories]);

  const availableFabrics = useMemo(() => {
    const defaults = ['Georgette', 'Lawn', 'Cotton', 'Silk & Organza'];
    const set = new Set<string>(defaults);
    products
      .filter((p) => p.isActive !== false && p.fabric)
      .forEach((p) => {
        if (p.fabric) set.add(p.fabric);
      });
    return Array.from(set);
  }, [products]);

  const availableWorkTypes = useMemo(() => {
    const defaults = ['Embroidery', 'Printed', 'Chikankari', 'Zari & Sequin'];
    const set = new Set<string>(defaults);
    products
      .filter((p) => p.isActive !== false && p.workType)
      .forEach((p) => {
        if (p.workType) set.add(p.workType);
      });
    return Array.from(set);
  }, [products]);

  const filteredProducts = useMemo(() => {
    const catDescendants =
      selectedCategoryId === 'all'
        ? null
        : new Set(getDescendantCategoryIds(categories, selectedCategoryId));
    const subDescendants =
      selectedSubcategoryId === 'all'
        ? null
        : new Set(getDescendantCategoryIds(categories, selectedSubcategoryId));

    const minP = minPriceInput ? Number(minPriceInput) : 0;
    const maxP = maxPriceInput ? Number(maxPriceInput) : Number.POSITIVE_INFINITY;
    const q = searchQuery.trim().toLowerCase();

    const matched = products.filter((p) => {
      if (p.isActive === false) return false;
      const matchesCat =
        !catDescendants ||
        catDescendants.has(p.categoryId) ||
        Boolean(p.subcategoryId && catDescendants.has(p.subcategoryId));

      const matchesSub =
        !subDescendants ||
        Boolean(p.subcategoryId && subDescendants.has(p.subcategoryId)) ||
        subDescendants.has(p.categoryId);

      const matchesFabric =
        selectedFabric === 'all' ||
        (p.fabric || '').toLowerCase() === selectedFabric.toLowerCase() ||
        (p.fabric || '').toLowerCase().includes(selectedFabric.toLowerCase());

      const matchesWorkType =
        selectedWorkType === 'all' ||
        (p.workType || '').toLowerCase() === selectedWorkType.toLowerCase() ||
        (p.workType || '').toLowerCase().includes(selectedWorkType.toLowerCase());

      const matchesQuery =
        !q ||
        p.titleBn.toLowerCase().includes(q) ||
        p.titleEn.toLowerCase().includes(q) ||
        p.subtitleBn.toLowerCase().includes(q) ||
        p.subtitleEn.toLowerCase().includes(q) ||
        (p.fabric || '').toLowerCase().includes(q) ||
        (p.workType || '').toLowerCase().includes(q) ||
        (p.tags || []).some((tg) => tg.toLowerCase().includes(q));

      const matchesPrice = p.priceBDT >= minP && p.priceBDT <= maxP;

      const matchesColor =
        selectedColor === 'all' ||
        getProductColorOptions(p, categories).some(
          (opt) => opt.name.toLowerCase() === selectedColor.toLowerCase()
        );

      const matchesStock = !inStockOnly || getTotalProductStock(p) > 0;

      return (
        matchesCat &&
        matchesSub &&
        matchesFabric &&
        matchesWorkType &&
        matchesQuery &&
        matchesPrice &&
        matchesColor &&
        matchesStock
      );
    });

    if (sortBy === 'price_asc') {
      return [...matched].sort((a, b) => a.priceBDT - b.priceBDT);
    }
    if (sortBy === 'price_desc') {
      return [...matched].sort((a, b) => b.priceBDT - a.priceBDT);
    }
    if (sortBy === 'newest') {
      return [...matched].sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    }
    return matched;
  }, [
    products,
    categories,
    selectedCategoryId,
    selectedSubcategoryId,
    selectedFabric,
    selectedWorkType,
    searchQuery,
    minPriceInput,
    maxPriceInput,
    selectedColor,
    inStockOnly,
    sortBy,
  ]);

  const hasActiveShopFilters =
    selectedCategoryId !== 'all' ||
    selectedSubcategoryId !== 'all' ||
    selectedFabric !== 'all' ||
    selectedWorkType !== 'all' ||
    searchQuery.trim() !== '' ||
    minPriceInput !== '' ||
    maxPriceInput !== '' ||
    selectedColor !== 'all' ||
    inStockOnly;

  function resetShopFilters() {
    setSelectedCategoryId('all');
    setSelectedSubcategoryId('all');
    setSelectedFabric('all');
    setSelectedWorkType('all');
    setSearchQuery('');
    setMinPriceInput('');
    setMaxPriceInput('');
    setSelectedColor('all');
    setInStockOnly(false);
    setSortBy('featured');
    setVisibleShopCount(9);
  }

  const activeProducts = useMemo(() => products.filter((p) => p.isActive !== false), [products]);

  const newArrivals = useMemo(
    () =>
      [...activeProducts]
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
        .slice(0, 4),
    [activeProducts]
  );

  const curatedPicks = useMemo(() => {
    const featured = activeProducts.filter((p) => p.featured);
    return (featured.length >= 4 ? featured : activeProducts).slice(0, 4);
  }, [activeProducts]);

  const wishlistProducts = useMemo(
    () => products.filter((p) => p.isActive !== false && wishlistIds.includes(p.id)),
    [products, wishlistIds]
  );

  const totalBagCount = cart.reduce((s, i) => s + i.quantity, 0);
  const categoryMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  function openCategoryInShop(categoryId: string, subcategoryId = 'all') {
    setSelectedCategoryId(categoryId);
    setSelectedSubcategoryId(subcategoryId);
    setSelectedFabric('all');
    setSelectedWorkType('all');
    setVisibleShopCount(9);
    const matchedCat = categoryId === 'all' ? null : categoryMap.get(categoryId);
    navigateTo('shop', false);
    const targetPath = matchedCat?.slug
      ? `/category/${encodeURIComponent(matchedCat.slug)}`
      : '/shop';
    setCurrentPath(targetPath);
    if (window.location.pathname !== targetPath) {
      window.history.pushState({ route: 'shop', categoryId }, '', targetPath);
    }
  }

  const heroTitleFull = lang === 'bn' ? activeCms.heroTitleBn : activeCms.heroTitleEn;
  const heroSplit = splitHeroHeadline(heroTitleFull);
  const whatsappClean = (activeCms.socialLinks?.whatsappNumber || '').replace(/[^\d]/g, '');

  const shownShopProducts = filteredProducts.slice(0, visibleShopCount);

  return (
    <div className="min-h-screen flex flex-col bg-dp-paper text-dp-ink">
      {/* Live Draft CMS Preview Banner */}
      {previewCmsDraft && (
        <div className="no-print bg-dp-accent text-dp-accent-ink px-4 py-2 text-xs font-semibold flex flex-wrap items-center justify-center gap-3 z-50">
          <Eye className="w-4 h-4" />
          <span>
            {lang === 'bn'
              ? 'ড্রাফট CMS প্রিভিউ মোড চালু আছে (এখনো প্রকাশিত হয়নি)'
              : 'Previewing Unsaved CMS Draft'}
          </span>
          <button
            type="button"
            onClick={() => navigateTo('admin')}
            className="px-3 py-1 rounded-full bg-dp-ink text-dp-on-dark text-[11px]"
          >
            {lang === 'bn' ? 'অ্যাডমিনে ফিরুন' : 'Return to Admin'}
          </button>
          <button
            type="button"
            onClick={() => setPreviewCmsDraft(null)}
            className="underline text-[11px]"
          >
            {lang === 'bn' ? 'প্রিভিউ বন্ধ করুন' : 'Exit Preview'}
          </button>
        </div>
      )}

      {/* Sections 1 & 2: Announcement Bar + Floating Glass Pill Header */}
      <HeaderNav
        lang={lang}
        onToggleLang={() => setLang((prev) => (prev === 'bn' ? 'en' : 'bn'))}
        cms={activeCms}
        currentPath={currentPath}
        onNavigate={navigateByPath}
        cartCount={totalBagCount}
        wishlistCount={wishlistIds.length}
        onOpenCart={() => setCartOpen(true)}
        onOpenSearch={handleOpenSearch}
        isAdmin={isAdminUser}
        isSignedIn={Boolean(authUser)}
        customerLabel={customer?.name || adminName || undefined}
      />

      <main className="flex-1">
        {route === 'home' && (
          <>
            {/* Section 3: Full-Bleed Dark Editorial Hero (~30% Ink Anchor) */}
            <section className="relative bg-dp-ink text-dp-on-dark overflow-hidden -mt-[76px] pt-[92px] pb-16 sm:pb-24">
              <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid lg:grid-cols-12 gap-10 lg:gap-12 items-center">
                {/* Left Editorial Narrative */}
                <div className="lg:col-span-6 space-y-6 pt-4 lg:pt-8">
                  <div className="flex items-center gap-3 text-[11px] font-sans-ui uppercase tracking-[0.22em] text-dp-accent-dark">
                    <span>
                      {lang === 'bn'
                        ? 'নিজস্ব গার্মেন্টস কারখানা · বাংলাদেশ'
                        : 'Manufacturer Direct · Own Factory in Bangladesh'}
                    </span>
                    <span className="h-px w-8 bg-dp-accent-dark/60" aria-hidden="true" />
                  </div>

                  <h1 className="font-display text-4xl sm:text-5xl lg:text-[3.6rem] font-semibold leading-[1.1] tracking-[-0.015em]">
                    <span className="dp-hero-first-word">{heroSplit.firstWord}</span>
                    {heroSplit.rest}
                  </h1>

                  <p className="text-sm sm:text-base text-dp-on-dark/78 leading-relaxed max-w-xl">
                    {lang === 'bn' ? activeCms.heroSubtitleBn : activeCms.heroSubtitleEn}
                  </p>

                  <div className="flex flex-wrap items-center gap-3.5 pt-2">
                    <button
                      type="button"
                      onClick={() => navigateTo('shop')}
                      className="atelier-btn-primary px-7 py-3.5 text-sm inline-flex items-center gap-2 whitespace-nowrap"
                    >
                      <span>{lang === 'bn' ? activeCms.heroCtaBn : activeCms.heroCtaEn}</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => navigateTo('wholesale')}
                      className="atelier-btn-secondary-dark px-6 py-3.5 text-sm whitespace-nowrap"
                    >
                      {lang === 'bn'
                        ? activeCms.heroSecondaryCtaBn || 'হোলসেল ইনকোয়ারি'
                        : activeCms.heroSecondaryCtaEn || 'Wholesale Inquiries'}
                    </button>
                  </div>

                  {/* Clean Trust Metrics Strip */}
                  <div className="pt-6 border-t border-dp-on-dark/12 grid grid-cols-3 gap-4 max-w-lg text-xs">
                    <div>
                      <div className="font-display text-lg font-semibold text-dp-accent-dark">
                        {lang === 'bn' ? '৩-পিস আনস্টিচড' : 'Unstitched 3-Pc'}
                      </div>
                      <div className="text-dp-on-dark/65">
                        {lang === 'bn' ? 'পাকিস্তানি অনুপ্রেরণা' : 'Pakistani Designs'}
                      </div>
                    </div>
                    <div>
                      <div className="font-display text-lg font-semibold text-dp-on-dark">
                        {lang === 'bn' ? 'ফ্যাক্টরি-ডিরেক্ট' : 'Retail Direct'}
                      </div>
                      <div className="text-dp-on-dark/65">
                        {lang === 'bn' ? 'স্বচ্ছ ফিক্সড প্রাইস' : 'Fixed Mill Pricing'}
                      </div>
                    </div>
                    <div>
                      <div className="font-display text-lg font-semibold text-dp-on-dark">
                        {lang === 'bn' ? '২৪–৪৮ ঘণ্টায়' : '24–48h Dhaka'}
                      </div>
                      <div className="text-dp-on-dark/65">
                        {lang === 'bn' ? 'সারা দেশে ডেলিভারি' : 'COD Nationwide'}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Right Editorial Hero Portrait Frame with Slow Ken Burns + Rotating Atelier Stamp */}
                <div className="lg:col-span-6 relative">
                  <div className="relative rounded-xl overflow-hidden border border-dp-on-dark/15 aspect-[4/5] max-h-[600px] w-full bg-dp-ink-input">
                    <img
                      src={activeCms.heroImageUrl || '/src/assets/images/dp_hero_editorial_1796980745036.jpg'}
                      alt={
                        lang === 'bn'
                          ? 'DP Fashion পাকিস্তানি অনুপ্রাণিত আনস্টিচড থ্রি-পিস'
                          : 'DP Fashion Pakistani-inspired Unstitched Three Piece ensemble'
                      }
                      className="w-full h-full object-cover dp-ken-burns"
                    />
                    <div className="dp-card-bottom-scrim absolute inset-x-0 bottom-0 p-5 sm:p-6 flex items-end justify-between gap-4">
                      <div>
                        <p className="text-[11px] font-sans-ui uppercase tracking-[0.2em] text-dp-accent-dark">
                          {lang === 'bn' ? 'নতুন ফ্যাক্টরি ব্যাচ' : 'Atelier Loom Release'}
                        </p>
                        <p className="font-display text-lg sm:text-xl text-dp-on-dark mt-0.5">
                          {lang === 'bn'
                            ? 'জর্জেট, সুইস লন ও কম্বড কটন'
                            : 'Georgette, Swiss Lawn & Cotton'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => navigateTo('collections')}
                        className="text-xs font-sans-ui uppercase tracking-wider text-dp-on-dark hover:text-dp-accent-dark whitespace-nowrap inline-flex items-center gap-1"
                      >
                        <span>{lang === 'bn' ? 'কালেকশন' : 'Collections'}</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Rotating Circular Atelier Badge Stamp (pure CSS) */}
                  <div
                    className="hidden sm:flex absolute -bottom-5 -left-5 w-24 h-24 rounded-full bg-dp-paper text-dp-ink border border-dp-ink/15 items-center justify-center shadow-lg"
                    aria-hidden="true"
                  >
                    <svg viewBox="0 0 100 100" className="w-20 h-20 dp-badge-spin">
                      <defs>
                        <path
                          id="dpStampCircle"
                          d="M 50, 50 m -36, 0 a 36,36 0 1,1 72,0 a 36,36 0 1,1 -72,0"
                        />
                      </defs>
                      <text
                        fill="currentColor"
                        fontSize="8.5"
                        fontWeight="600"
                        letterSpacing="2.2px"
                      >
                        <textPath href="#dpStampCircle">
                          DP FASHION • OWN FACTORY • 3-PIECE •
                        </textPath>
                      </text>
                    </svg>
                    <span className="absolute font-display text-xs font-semibold text-dp-accent-deep">
                      DP
                    </span>
                  </div>
                </div>
              </div>
            </section>

            {/* Section 4: Continuous Marquee Strip */}
            <MarqueeStrip lang={lang} />

            {/* Section 5: New Arrivals (4-Column 4:5 Portrait Grid on Paper Surface) */}
            <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-20 space-y-8">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-dp-ink/10 pb-5">
                <div className="space-y-1.5">
                  <p className="text-[11px] font-sans-ui uppercase tracking-[0.2em] text-dp-accent-deep font-semibold">
                    {lang === 'bn' ? 'সর্বশেষ সংযোজন' : 'Fresh From Loom Floor'}
                  </p>
                  <h2 className="font-display text-2xl sm:text-3xl lg:text-4xl font-semibold text-dp-ink">
                    {lang === 'bn' ? 'নতুন আগমন (New Arrivals)' : 'New Three-Piece Arrivals'}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    resetShopFilters();
                    setSortBy('newest');
                    navigateTo('shop');
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-sans-ui uppercase tracking-wider font-semibold text-dp-ink hover:text-dp-accent-deep transition-colors self-start sm:self-auto"
                >
                  <span>{lang === 'bn' ? 'সকল নতুন থ্রি-পিস' : 'View All New Arrivals'}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
                {newArrivals.map((product) => (
                  <ProductCard
                    key={product.id}
                    product={product}
                    categories={categories}
                    lang={lang}
                    isWishlisted={wishlistIds.includes(product.id)}
                    onToggleWishlist={handleToggleWishlist}
                    onSelectProduct={handleOpenProduct}
                    onQuickAdd={handleQuickAddFromCard}
                  />
                ))}
              </div>
            </section>

            {/* Section 6: Featured Collections (3 Staggered Image-First Cards) */}
            <section className="bg-dp-paper-muted/65 border-y border-dp-ink/8 py-14 sm:py-20">
              <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                  <div className="space-y-1.5 max-w-2xl">
                    <p className="text-[11px] font-sans-ui uppercase tracking-[0.2em] text-dp-accent-deep font-semibold">
                      {lang === 'bn' ? 'সিগনেচার হাউস' : 'Three-Piece Houses'}
                    </p>
                    <h2 className="font-display text-2xl sm:text-3xl lg:text-4xl font-semibold text-dp-ink">
                      {lang === 'bn'
                        ? activeCms.featuredCategoriesTitleBn || 'সিগনেচার থ্রি-পিস কালেকশন'
                        : activeCms.featuredCategoriesTitleEn || 'Signature Three-Piece Houses'}
                    </h2>
                    <p className="text-sm text-dp-ink-soft">
                      {lang === 'bn'
                        ? activeCms.featuredCategoriesSubtitleBn
                        : activeCms.featuredCategoriesSubtitleEn}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigateTo('collections')}
                    className="atelier-btn-secondary px-5 py-2.5 text-xs whitespace-nowrap self-start sm:self-auto"
                  >
                    {lang === 'bn' ? 'সকল কালেকশন' : 'Explore All Houses'}
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-6 lg:gap-8 pb-6">
                  {topCategories.slice(0, 3).map((cat, idx) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => openCategoryInShop(cat.id)}
                      className={`group text-left relative rounded-xl overflow-hidden bg-dp-ink aspect-[4/5] dp-showcase-card ${
                        idx === 1 ? 'md:translate-y-6' : idx === 2 ? 'md:translate-y-3' : ''
                      }`}
                    >
                      <img
                        src={cat.imageUrl}
                        alt={lang === 'bn' ? cat.nameBn : cat.nameEn}
                        loading="lazy"
                        className="w-full h-full object-cover"
                      />
                      <div className="dp-card-bottom-scrim absolute inset-0 flex flex-col justify-end p-6 text-dp-on-dark">
                        <span className="text-[11px] font-sans-ui uppercase tracking-[0.2em] text-dp-accent-dark mb-1">
                          {lang === 'bn' ? 'আনস্টিচড ৩-পিস' : 'Unstitched 3-Piece'}
                        </span>
                        <h3 className="font-display text-2xl font-semibold leading-snug">
                          {lang === 'bn' ? cat.nameBn : cat.nameEn}
                        </h3>
                        <p className="text-xs text-dp-on-dark/80 mt-1.5 line-clamp-2">
                          {lang === 'bn' ? cat.descriptionBn : cat.descriptionEn}
                        </p>
                        <span className="mt-4 inline-flex items-center gap-1.5 text-xs font-sans-ui uppercase tracking-wider text-dp-accent-dark">
                          <span>{lang === 'bn' ? 'দেখুন' : 'Shop House'}</span>
                          <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-1" />
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </section>

            {/* Section 7: Shop by Fabric */}
            <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-20 space-y-8">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-dp-ink/10 pb-5">
                <div className="space-y-1.5">
                  <p className="text-[11px] font-sans-ui uppercase tracking-[0.2em] text-dp-accent-deep font-semibold">
                    {lang === 'bn' ? 'ফ্যাব্রিক অনুযায়ী খুঁজুন' : 'Shop By Fabric'}
                  </p>
                  <h2 className="font-display text-2xl sm:text-3xl font-semibold text-dp-ink">
                    {lang === 'bn' ? 'জর্জেট, লন, কটন ও সিল্ক' : 'Georgette, Lawn, Cotton & Silk'}
                  </h2>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                {FABRIC_CARDS.map((fab) => (
                  <button
                    key={fab.key}
                    type="button"
                    onClick={() => openShopWithFabric(fab.key)}
                    className="group atelier-panel overflow-hidden text-left hover:border-dp-accent transition-colors flex flex-col"
                  >
                    <div className="aspect-[16/10] w-full overflow-hidden bg-dp-paper-muted">
                      <img
                        src={fab.image}
                        alt={lang === 'bn' ? fab.labelBn : fab.labelEn}
                        loading="lazy"
                        className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                      />
                    </div>
                    <div className="p-5 flex-1 flex flex-col justify-between gap-3">
                      <div className="space-y-1">
                        <h3 className="font-display text-lg font-semibold text-dp-ink group-hover:text-dp-accent-deep transition-colors">
                          {lang === 'bn' ? fab.labelBn : fab.labelEn}
                        </h3>
                        <p className="text-xs text-dp-ink-soft leading-relaxed">
                          {lang === 'bn' ? fab.descBn : fab.descEn}
                        </p>
                      </div>
                      <span className="inline-flex items-center gap-1.5 text-xs font-sans-ui uppercase tracking-wider font-semibold text-dp-ink">
                        <span>{lang === 'bn' ? 'কাপড় দেখুন' : 'Filter Fabric'}</span>
                        <ArrowRight className="w-3.5 h-3.5 text-dp-accent-deep" />
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            </section>

            {/* Section 8: Shop by Work Type */}
            <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-16 space-y-6">
              <div className="space-y-1">
                <p className="text-[11px] font-sans-ui uppercase tracking-[0.2em] text-dp-accent-deep font-semibold">
                  {lang === 'bn' ? 'নকশা ও কারুকাজ' : 'Shop By Craft & Work'}
                </p>
                <h2 className="font-display text-2xl sm:text-3xl font-semibold text-dp-ink">
                  {lang === 'bn' ? 'এমব্রয়ডারি, প্রিন্ট, চিকনকারি ও জারি' : 'Browse Decorative Work Techniques'}
                </h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {WORK_TYPES.map((work) => (
                  <button
                    key={work.key}
                    type="button"
                    onClick={() => openShopWithWorkType(work.key)}
                    className="group atelier-panel p-5 text-left hover:border-dp-accent transition-colors flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-2">
                      <div className="w-8 h-8 rounded-full bg-dp-paper-muted flex items-center justify-center text-dp-accent-deep">
                        <Sparkles className="w-4 h-4" />
                      </div>
                      <h3 className="font-display text-lg font-semibold text-dp-ink group-hover:text-dp-accent-deep transition-colors">
                        {lang === 'bn' ? work.labelBn : work.labelEn}
                      </h3>
                      <p className="text-xs text-dp-ink-soft leading-relaxed">
                        {lang === 'bn' ? work.captionBn : work.captionEn}
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-dp-ink group-hover:text-dp-accent-deep">
                      <span>{lang === 'bn' ? 'সবগুলো দেখুন' : 'Shop Work Type'}</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </span>
                  </button>
                ))}
              </div>
            </section>

            {/* Section 9: Curated Retail Picks (30% Ink Contrast Section) */}
            <section className="bg-dp-ink text-dp-on-dark py-16 sm:py-20">
              <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-dp-on-dark/12 pb-5">
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-sans-ui uppercase tracking-[0.2em] text-dp-accent-dark font-semibold">
                      {lang === 'bn' ? 'রিটেইল ফ্ল্যাগশিপ সংগ্রহ' : 'Factory-Direct Retail'}
                    </p>
                    <h2 className="font-display text-2xl sm:text-3xl lg:text-4xl font-semibold text-dp-on-dark">
                      {lang === 'bn'
                        ? activeCms.featuredProductsTitleBn || 'নির্বাচিত রিটেল সংগ্রহ'
                        : activeCms.featuredProductsTitleEn || 'Curated Retail Picks'}
                    </h2>
                    <p className="text-sm text-dp-on-dark/72">
                      {lang === 'bn'
                        ? activeCms.featuredProductsSubtitleBn
                        : activeCms.featuredProductsSubtitleEn}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigateTo('shop')}
                    className="atelier-btn-secondary-dark px-5 py-2.5 text-xs whitespace-nowrap self-start sm:self-auto"
                  >
                    {t(lang, 'shopAll')}
                  </button>
                </div>

                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
                  {curatedPicks.map((product) => (
                    <ProductCard
                      key={product.id}
                      product={product}
                      categories={categories}
                      lang={lang}
                      isWishlisted={wishlistIds.includes(product.id)}
                      onToggleWishlist={handleToggleWishlist}
                      onSelectProduct={handleOpenProduct}
                      onQuickAdd={handleQuickAddFromCard}
                      darkSurface
                    />
                  ))}
                </div>
              </div>
            </section>

            {/* Section 10: Manufacturer & Factory Introduction */}
            <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-20">
              <div className="grid lg:grid-cols-12 gap-10 lg:gap-12 items-center">
                <div className="lg:col-span-6">
                  <div className="rounded-xl overflow-hidden border border-dp-ink/12 aspect-[16/11] bg-dp-paper-muted">
                    <MediaImage
                      src="/src/assets/images/dp_garment_factory_1796980746181.jpg"
                      alt="DP Fashion garment production and quality floor in Bangladesh"
                      sizes="(max-width: 1024px) 100vw, 50vw"
                      className="w-full h-full object-cover"
                    />
                  </div>
                </div>
                <div className="lg:col-span-6 space-y-5">
                  <p className="text-[11px] font-sans-ui uppercase tracking-[0.2em] text-dp-accent-deep font-semibold">
                    {lang === 'bn' ? activeCms.storyEyebrowBn : activeCms.storyEyebrowEn}
                  </p>
                  <h2 className="font-display text-2xl sm:text-3xl lg:text-4xl font-semibold text-dp-ink">
                    {lang === 'bn' ? activeCms.storyTitleBn : activeCms.storyTitleEn}
                  </h2>
                  <p className="text-sm sm:text-base text-dp-ink-soft leading-relaxed">
                    {lang === 'bn' ? activeCms.storyBodyBn : activeCms.storyBodyEn}
                  </p>

                  <div className="grid sm:grid-cols-3 gap-4 pt-2">
                    <div className="atelier-panel p-4 space-y-1">
                      <Factory className="w-4 h-4 text-dp-accent-deep" />
                      <div className="text-xs font-semibold text-dp-ink">
                        {lang === 'bn' ? 'নিজস্ব কারখানা' : 'In-House Mill'}
                      </div>
                      <p className="text-[11px] text-dp-ink-soft">
                        {lang === 'bn' ? 'বুনন থেকে ফিনিশিং' : 'Embroidery & finishing'}
                      </p>
                    </div>
                    <div className="atelier-panel p-4 space-y-1">
                      <Layers className="w-4 h-4 text-dp-accent-deep" />
                      <div className="text-xs font-semibold text-dp-ink">
                        {lang === 'bn' ? 'পূর্ণ ৩-পিস মাপ' : 'Full Yardage'}
                      </div>
                      <p className="text-[11px] text-dp-ink-soft">
                        {lang === 'bn' ? '২.৫+ গজ কামিজ ও ওড়না' : '2.5+ yd unstitched sets'}
                      </p>
                    </div>
                    <div className="atelier-panel p-4 space-y-1">
                      <CheckCircle2 className="w-4 h-4 text-dp-accent-deep" />
                      <div className="text-xs font-semibold text-dp-ink">
                        {lang === 'bn' ? 'মান যাচাইকৃত' : 'Lot Inspected'}
                      </div>
                      <p className="text-[11px] text-dp-ink-soft">
                        {lang === 'bn' ? 'ডেলিভারির আগে চেক' : 'Pre-dispatch garment QC'}
                      </p>
                    </div>
                  </div>

                  <div className="pt-2 flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={() => navigateTo('about')}
                      className="atelier-btn-secondary px-5 py-2.5 text-xs"
                    >
                      {lang === 'bn' ? 'আমাদের কারখানা সম্পর্কে জানুন' : 'Read Factory Story'}
                    </button>
                  </div>
                </div>
              </div>
            </section>

            {/* Section 11: Wholesale Business Opportunity Band (Direct Contact Only) */}
            <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-16">
              <div className="bg-dp-ink text-dp-on-dark rounded-xl p-7 sm:p-10 lg:p-12 grid lg:grid-cols-12 gap-8 items-center">
                <div className="lg:col-span-8 space-y-3">
                  <p className="text-[11px] font-sans-ui uppercase tracking-[0.22em] text-dp-accent-dark">
                    {lang === 'bn' ? 'শো-রুম ও পাইকারি ডিলার' : 'Boutique & Showroom Buyers'}
                  </p>
                  <h2 className="font-display text-2xl sm:text-3xl font-semibold text-dp-on-dark">
                    {lang === 'bn'
                      ? 'আপনার বুটিক বা শো-রুমের জন্য সরাসরি ফ্যাক্টরি সাপ্লাই চান?'
                      : 'Sourcing Bulk Unstitched Three Piece for Your Boutique?'}
                  </h2>
                  <p className="text-sm text-dp-on-dark/76 max-w-2xl leading-relaxed">
                    {lang === 'bn'
                      ? 'এই ওয়েবসাইটের অনলাইন চেকআউট শুধুমাত্র খুচরা ক্রেতাদের জন্য। পাইকারি মূল্য, ক্যাটালগ লট ও ডিলারশিপের জন্য সরাসরি আমাদের কারখানা বিক্রয় ডেস্কের সাথে যোগাযোগ করুন।'
                      : 'Online checkout is reserved strictly for individual retail shoppers. Connect directly with our Bangladesh garment factory sales team for seasonal wholesale lots and boutique quotations.'}
                  </p>
                </div>
                <div className="lg:col-span-4 flex flex-wrap lg:justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => navigateTo('wholesale')}
                    className="atelier-btn-primary px-6 py-3 text-sm inline-flex items-center gap-2"
                  >
                    <span>{lang === 'bn' ? 'হোলসেল ইনকোয়ারি ফর্ম' : 'Wholesale Inquiry'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  {whatsappClean && (
                    <a
                      href={`https://wa.me/${whatsappClean}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="atelier-btn-secondary-dark px-5 py-3 text-sm inline-flex items-center gap-2"
                    >
                      <MessageCircle className="w-4 h-4 text-dp-accent-dark" />
                      <span>WhatsApp</span>
                    </a>
                  )}
                </div>
              </div>
            </section>

            {/* Section 12: Trust & Quality Highlights */}
            <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-16">
              <div className="grid md:grid-cols-3 gap-6">
                <div className="atelier-panel p-6 space-y-2.5">
                  <Award className="w-5 h-5 text-dp-accent-deep" />
                  <h3 className="font-display text-lg font-semibold text-dp-ink">
                    {lang === 'bn' ? 'সরাসরি কারখানার মূল্য' : 'Direct Factory Retail Value'}
                  </h3>
                  <p className="text-xs text-dp-ink-soft leading-relaxed">
                    {lang === 'bn'
                      ? 'মধ্যস্বত্বভোগী ছাড়াই আমাদের নিজস্ব উৎপাদিত পাকিস্তানি আনস্টিচড থ্রি-পিস সঠিক খুচরা মূল্যে।'
                      : 'Zero middleman markups — every retail three-piece set ships from our own weaving & embroidery floor.'}
                  </p>
                </div>
                <div className="atelier-panel p-6 space-y-2.5">
                  <ShieldCheck className="w-5 h-5 text-dp-accent-deep" />
                  <h3 className="font-display text-lg font-semibold text-dp-ink">
                    {lang === 'bn' ? 'রঙ ও কাপড়ের নিশ্চয়তা' : 'Colorfast & Yardage Checked'}
                  </h3>
                  <p className="text-xs text-dp-ink-soft leading-relaxed">
                    {lang === 'bn'
                      ? 'প্যাকিংয়ের আগে প্রতিটি থ্রি-পিসের এমব্রয়ডারি, ওড়নার মাপ ও রঙ যাচাই করা হয়।'
                      : 'Inspected thread density, generous kameez/salwar yardage, and true shade matching prior to dispatch.'}
                  </p>
                </div>
                <div className="atelier-panel p-6 space-y-2.5">
                  <Truck className="w-5 h-5 text-dp-accent-deep" />
                  <h3 className="font-display text-lg font-semibold text-dp-ink">
                    {lang === 'bn' ? 'ক্যাশ অন ডেলিভারি ও ৩ দিনে এক্সচেঞ্জ' : 'Retail COD & 3-Day Exchanges'}
                  </h3>
                  <p className="text-xs text-dp-ink-soft leading-relaxed">
                    {lang === 'bn'
                      ? `ঢাকায় ${formatBDT(activeCms.dhakaDeliveryFee, lang)} এবং ঢাকার বাইরে ${formatBDT(activeCms.outsideDhakaDeliveryFee, lang)} (৳ ${activeCms.freeShippingThreshold.toLocaleString()}+ অর্ডারে ফ্রি)।`
                      : `Inside Dhaka ${formatBDT(activeCms.dhakaDeliveryFee, lang)} · Outside ${formatBDT(activeCms.outsideDhakaDeliveryFee, lang)} · Free over ${formatBDT(activeCms.freeShippingThreshold, lang)}.`}
                  </p>
                </div>
              </div>
            </section>

            {/* Section 13: Newsletter / Direct Contact CTA Strip */}
            <section className="bg-dp-paper-muted border-t border-dp-ink/10 py-14">
              <div className="max-w-4xl mx-auto px-4 sm:px-6 text-center space-y-5">
                <p className="text-[11px] font-sans-ui uppercase tracking-[0.2em] text-dp-accent-deep font-semibold">
                  {lang === 'bn' ? 'নতুন ড্রপ ও সরাসরি সহায়তা' : 'Seasonal Drop Updates & Direct Desk'}
                </p>
                <h2 className="font-display text-2xl sm:text-3xl font-semibold text-dp-ink">
                  {lang === 'bn'
                    ? 'নতুন আনস্টিচড কালেকশনের খবর পান সবার আগে'
                    : 'Get First Word on Factory Retail Releases'}
                </h2>
                {newsletterSubscribed ? (
                  <p className="text-sm text-dp-ink font-medium py-2">
                    {lang === 'bn'
                      ? 'ধন্যবাদ! আপনার যোগাযোগ নম্বর বা ইমেইল তালিকাভুক্ত করা হয়েছে।'
                      : 'Thank you — you are on the DP Fashion seasonal release list.'}
                  </p>
                ) : (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (newsletterContact.trim().length >= 5) {
                        setNewsletterSubscribed(true);
                        setNewsletterContact('');
                      }
                    }}
                    className="flex flex-col sm:flex-row gap-2.5 max-w-md mx-auto"
                  >
                    <input
                      type="text"
                      required
                      minLength={5}
                      value={newsletterContact}
                      onChange={(e) => setNewsletterContact(e.target.value)}
                      placeholder={
                        lang === 'bn' ? 'আপনার ইমেইল বা WhatsApp নম্বর' : 'Email or WhatsApp number'
                      }
                      aria-label="Email or WhatsApp for updates"
                      className="atelier-input text-sm flex-1"
                    />
                    <button type="submit" className="atelier-btn-primary px-6 py-2.5 text-sm whitespace-nowrap">
                      {lang === 'bn' ? 'যুক্ত হোন' : 'Notify Me'}
                    </button>
                  </form>
                )}
                <div className="flex flex-wrap items-center justify-center gap-4 pt-1 text-xs text-dp-ink-soft">
                  <button
                    type="button"
                    onClick={() => navigateTo('track')}
                    className="hover:text-dp-ink underline"
                  >
                    {t(lang, 'navTrack')}
                  </button>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={() => navigateTo('contact')}
                    className="hover:text-dp-ink underline"
                  >
                    {t(lang, 'contactTitle')}
                  </button>
                </div>
              </div>
            </section>
          </>
        )}

        {/* COLLECTIONS DIRECTORY ROUTE */}
        {route === 'collections' && (
          <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 space-y-12">
            <div className="space-y-2 border-b border-dp-ink/12 pb-6">
              <p className="text-[11px] uppercase tracking-[0.2em] text-dp-accent-deep font-sans-ui font-semibold">
                DP FASHION · {lang === 'bn' ? 'থ্রি-পিস কালেকশন' : 'Unstitched Three Piece'}
              </p>
              <h1 className="font-display text-3xl sm:text-4xl font-semibold text-dp-ink">
                {lang === 'bn' ? 'সকল ফ্যাব্রিক ও কারুকাজ কালেকশন' : 'Collections Directory'}
              </h1>
              <p className="text-sm text-dp-ink-soft max-w-2xl">
                {lang === 'bn'
                  ? 'নিজস্ব কারখানায় উৎপাদিত জর্জেট, সুইস লন এবং কম্বড কটন থ্রি-পিস কালেকশন ব্রাউজ করুন।'
                  : 'Browse Pakistani-inspired Unstitched Three Piece collections directly from our garment factory across Georgette, Lawn, and Cotton.'}
              </p>
            </div>

            <div className="grid md:grid-cols-3 gap-6">
              {topCategories.map((cat) => {
                const subs = categories.filter(
                  (sub) => sub.isActive !== false && sub.parentId === cat.id
                );
                return (
                  <div key={cat.id} className="atelier-panel overflow-hidden flex flex-col">
                    <button
                      type="button"
                      onClick={() => openCategoryInShop(cat.id)}
                      className="relative aspect-[16/10] w-full overflow-hidden bg-dp-paper-muted text-left group"
                    >
                      <img
                        src={cat.imageUrl}
                        alt={lang === 'bn' ? cat.nameBn : cat.nameEn}
                        className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                      />
                    </button>
                    <div className="p-6 flex-1 flex flex-col justify-between gap-4">
                      <div className="space-y-2">
                        <h2 className="font-display text-2xl font-semibold text-dp-ink">
                          {lang === 'bn' ? cat.nameBn : cat.nameEn}
                        </h2>
                        <p className="text-xs text-dp-ink-soft leading-relaxed">
                          {lang === 'bn' ? cat.descriptionBn : cat.descriptionEn}
                        </p>
                        {subs.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 pt-2">
                            {subs.map((sub) => (
                              <button
                                key={sub.id}
                                type="button"
                                onClick={() => openCategoryInShop(cat.id, sub.id)}
                                className="px-2.5 py-1 rounded-full border border-dp-ink/15 text-[11px] text-dp-ink hover:border-dp-accent hover:bg-dp-paper-muted transition-colors"
                              >
                                {lang === 'bn' ? sub.nameBn : sub.nameEn}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => openCategoryInShop(cat.id)}
                        className="atelier-btn-primary px-5 py-2.5 text-xs self-start inline-flex items-center gap-1.5"
                      >
                        <span>{lang === 'bn' ? 'এই কালেকশন দেখুন' : 'Shop Collection'}</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="space-y-4">
              <h2 className="font-display text-2xl font-semibold text-dp-ink">
                {lang === 'bn' ? 'ফ্যাব্রিক অনুযায়ী ফিল্টার করুন' : 'Quick Filter by Fabric'}
              </h2>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {FABRIC_CARDS.map((fab) => (
                  <button
                    key={fab.key}
                    type="button"
                    onClick={() => openShopWithFabric(fab.key)}
                    className="atelier-panel p-4 text-left hover:border-dp-accent transition-colors"
                  >
                    <div className="font-display text-base font-semibold text-dp-ink">
                      {lang === 'bn' ? fab.labelBn : fab.labelEn}
                    </div>
                    <p className="text-xs text-dp-ink-soft mt-1">
                      {lang === 'bn' ? fab.descBn : fab.descEn}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* SHOP CATALOG WITH SMART FABRIC / WORK TYPE / CATEGORY FILTERS */}
        {route === 'shop' && (
          <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-12 space-y-6">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-5 border-b border-dp-ink/12 pb-6">
              <div className="space-y-1.5">
                <div className="text-[11px] uppercase tracking-[0.18em] text-dp-accent-deep font-sans-ui font-semibold">
                  DP FASHION · {lang === 'bn' ? 'রিটেল থ্রি-পিস ক্যাটালগ' : 'Retail Three-Piece Catalog'}
                </div>
                <div className="flex items-baseline gap-3">
                  <h1 className="font-display text-3xl sm:text-4xl font-semibold text-dp-ink">
                    {activeCategoryForSeo
                      ? lang === 'bn'
                        ? activeCategoryForSeo.nameBn
                        : activeCategoryForSeo.nameEn
                      : t(lang, 'navShop')}
                  </h1>
                  <span className="font-mono-num text-xs text-dp-ink-soft">
                    ({filteredProducts.length})
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap gap-2.5 w-full md:w-auto">
                <div className="relative flex-1 sm:w-64">
                  <Search className="w-4 h-4 text-dp-ink-soft absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    ref={searchInputRef}
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={t(lang, 'searchPlaceholder')}
                    aria-label={t(lang, 'searchPlaceholder')}
                    className="atelier-input w-full pl-10 pr-4 py-2.5 text-sm"
                  />
                </div>
                <div className="relative">
                  <ArrowUpDown className="w-3.5 h-3.5 text-dp-accent-deep absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <select
                    aria-label="Sort products"
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as SortOption)}
                    className="atelier-input w-full sm:w-auto pl-9 pr-5 py-2.5 text-xs"
                  >
                    <option value="featured">{t(lang, 'sortFeatured')}</option>
                    <option value="newest">{t(lang, 'sortNewest')}</option>
                    <option value="price_asc">{t(lang, 'sortPriceAsc')}</option>
                    <option value="price_desc">{t(lang, 'sortPriceDesc')}</option>
                  </select>
                </div>
                <button
                  type="button"
                  onClick={() => setFiltersDrawerOpen((v) => !v)}
                  className="atelier-btn-secondary px-4 py-2.5 text-xs inline-flex items-center gap-2 lg:hidden"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5 text-dp-accent-deep" />
                  <span>{lang === 'bn' ? 'ফিল্টার' : 'Filters'}</span>
                </button>
              </div>
            </div>

            {/* Category Tabs & Subcategory Chips */}
            <div className="space-y-3">
              <div className="flex overflow-x-auto gap-2 pb-1 no-scrollbar">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCategoryId('all');
                    setSelectedSubcategoryId('all');
                    setCurrentPath('/shop');
                    if (window.location.pathname !== '/shop') {
                      window.history.pushState({ route: 'shop' }, '', '/shop');
                    }
                  }}
                  className={`px-4 py-2 rounded-full text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    selectedCategoryId === 'all'
                      ? 'bg-dp-ink text-dp-on-dark'
                      : 'bg-dp-paper-elevated border border-dp-ink/12 text-dp-ink-soft hover:text-dp-ink'
                  }`}
                >
                  {t(lang, 'allCategories')}
                </button>
                {topCategories.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => openCategoryInShop(c.id)}
                    className={`px-4 py-2 rounded-full text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      selectedCategoryId === c.id
                        ? 'bg-dp-ink text-dp-on-dark'
                        : 'bg-dp-paper-elevated border border-dp-ink/12 text-dp-ink-soft hover:text-dp-ink'
                    }`}
                  >
                    {lang === 'bn' ? c.nameBn : c.nameEn}
                  </button>
                ))}
              </div>

              {shopSubcategories.length > 0 && (
                <div className="flex overflow-x-auto gap-2 pb-1 no-scrollbar">
                  <button
                    type="button"
                    onClick={() => setSelectedSubcategoryId('all')}
                    className={`px-3.5 py-1.5 rounded-full text-[11px] font-semibold whitespace-nowrap shrink-0 border transition-colors ${
                      selectedSubcategoryId === 'all'
                        ? 'bg-dp-accent border-dp-accent text-dp-accent-ink'
                        : 'bg-dp-paper-elevated border-dp-ink/12 text-dp-ink-soft hover:text-dp-ink'
                    }`}
                  >
                    {t(lang, 'allSubcategories')}
                  </button>
                  {shopSubcategories.map((sub) => (
                    <button
                      key={sub.id}
                      type="button"
                      onClick={() => setSelectedSubcategoryId(sub.id)}
                      className={`px-3.5 py-1.5 rounded-full text-[11px] font-medium whitespace-nowrap shrink-0 border transition-colors ${
                        selectedSubcategoryId === sub.id
                          ? 'bg-dp-accent border-dp-accent text-dp-accent-ink font-semibold'
                          : 'bg-dp-paper-elevated border-dp-ink/12 text-dp-ink-soft hover:text-dp-ink'
                      }`}
                    >
                      {lang === 'bn' ? sub.nameBn : sub.nameEn}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-[260px_1fr] gap-7 items-start">
              {/* Filter Sidebar / Mobile Drawer */}
              <aside
                className={`${
                  filtersDrawerOpen ? 'block' : 'hidden'
                } lg:block lg:sticky lg:top-24 atelier-panel p-5 space-y-5`}
              >
                <div className="flex items-center justify-between border-b border-dp-ink/10 pb-3">
                  <span className="text-xs font-semibold uppercase tracking-wider text-dp-ink">
                    {lang === 'bn' ? 'স্মার্ট ফিল্টার' : 'Filter Three Piece'}
                  </span>
                  {hasActiveShopFilters && (
                    <button
                      type="button"
                      onClick={resetShopFilters}
                      className="text-[11px] text-dp-accent-deep font-semibold hover:underline"
                    >
                      {lang === 'bn' ? 'সব রিসেট' : 'Reset'}
                    </button>
                  )}
                </div>

                {/* Fabric Filter */}
                <div className="space-y-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-dp-ink-soft">
                    {lang === 'bn' ? 'ফ্যাব্রিক (Fabric)' : 'Fabric'}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {availableFabrics.map((fab) => {
                      const active = selectedFabric.toLowerCase() === fab.toLowerCase();
                      return (
                        <button
                          key={fab}
                          type="button"
                          onClick={() => setSelectedFabric(active ? 'all' : fab)}
                          className={`px-2.5 py-1 rounded-full text-[11px] border transition-colors ${
                            active
                              ? 'bg-dp-ink border-dp-ink text-dp-on-dark'
                              : 'bg-dp-paper border-dp-ink/15 text-dp-ink hover:border-dp-accent'
                          }`}
                        >
                          {fab}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Work Type Filter */}
                <div className="space-y-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-dp-ink-soft">
                    {lang === 'bn' ? 'কাজের ধরন (Work Type)' : 'Work Type'}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {availableWorkTypes.map((wt) => {
                      const active = selectedWorkType.toLowerCase() === wt.toLowerCase();
                      return (
                        <button
                          key={wt}
                          type="button"
                          onClick={() => setSelectedWorkType(active ? 'all' : wt)}
                          className={`px-2.5 py-1 rounded-full text-[11px] border transition-colors ${
                            active
                              ? 'bg-dp-accent border-dp-accent text-dp-accent-ink font-semibold'
                              : 'bg-dp-paper border-dp-ink/15 text-dp-ink hover:border-dp-accent'
                          }`}
                        >
                          {wt}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Price Range */}
                <div className="space-y-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-dp-ink-soft">
                    {lang === 'bn' ? 'মূল্য পরিসীমা (BDT)' : 'Price Range (BDT)'}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="number"
                      min={0}
                      placeholder="Min ৳"
                      value={minPriceInput}
                      onChange={(e) => setMinPriceInput(e.target.value)}
                      className="atelier-input text-xs py-1.5 font-mono-num"
                    />
                    <input
                      type="number"
                      min={0}
                      placeholder="Max ৳"
                      value={maxPriceInput}
                      onChange={(e) => setMaxPriceInput(e.target.value)}
                      className="atelier-input text-xs py-1.5 font-mono-num"
                    />
                  </div>
                </div>

                {/* Colorway Filter */}
                {availableColors.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-dp-ink-soft">
                      {lang === 'bn' ? 'রং (Colorway)' : 'Colorway'}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {availableColors.map((col) => {
                        const active = selectedColor === col;
                        return (
                          <button
                            key={col}
                            type="button"
                            onClick={() => setSelectedColor(active ? 'all' : col)}
                            className={`px-2.5 py-1 rounded-full text-[11px] border transition-colors ${
                              active
                                ? 'bg-dp-ink border-dp-ink text-dp-on-dark'
                                : 'bg-dp-paper border-dp-ink/15 text-dp-ink hover:border-dp-accent'
                            }`}
                          >
                            {col}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* In Stock Toggle */}
                <label className="flex items-center gap-2.5 pt-2 border-t border-dp-ink/10 text-xs text-dp-ink cursor-pointer">
                  <input
                    type="checkbox"
                    checked={inStockOnly}
                    onChange={(e) => setInStockOnly(e.target.checked)}
                    className="accent-dp-accent"
                  />
                  <span>{lang === 'bn' ? 'শুধুমাত্র স্টকে থাকা থ্রি-পিস' : 'In Stock Only'}</span>
                </label>

                {filtersDrawerOpen && (
                  <button
                    type="button"
                    onClick={() => setFiltersDrawerOpen(false)}
                    className="lg:hidden atelier-btn-primary w-full py-2 text-xs inline-flex items-center justify-center gap-1"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>{lang === 'bn' ? 'ফলাফল দেখুন' : 'Apply Filters'}</span>
                  </button>
                )}
              </aside>

              {/* Filtered Grid + Load More */}
              <div className="space-y-8">
                {filteredProducts.length === 0 ? (
                  <div className="py-16 px-6 text-center atelier-panel space-y-4">
                    <p className="text-sm text-dp-ink-soft">
                      {lang === 'bn'
                        ? 'এই ফ্যাব্রিক বা ফিল্টারে কোনো থ্রি-পিস পাওয়া যায়নি।'
                        : 'No unstitched three-piece sets match your current filters.'}
                    </p>
                    <button
                      type="button"
                      onClick={resetShopFilters}
                      className="atelier-btn-secondary px-5 py-2.5 text-xs"
                    >
                      {lang === 'bn' ? 'সব ফিল্টার রিসেট করুন' : 'Clear All Filters'}
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
                      {shownShopProducts.map((product) => (
                        <ProductCard
                          key={product.id}
                          product={product}
                          categories={categories}
                          lang={lang}
                          isWishlisted={wishlistIds.includes(product.id)}
                          onToggleWishlist={handleToggleWishlist}
                          onSelectProduct={handleOpenProduct}
                          onQuickAdd={handleQuickAddFromCard}
                        />
                      ))}
                    </div>

                    {filteredProducts.length > visibleShopCount && (
                      <div className="flex justify-center pt-2">
                        <button
                          type="button"
                          onClick={() => setVisibleShopCount((c) => c + 6)}
                          className="atelier-btn-secondary px-7 py-2.5 text-xs"
                        >
                          {lang === 'bn'
                            ? `আরও দেখুন (${filteredProducts.length - visibleShopCount} বাকি)`
                            : `Load More (${filteredProducts.length - visibleShopCount} remaining)`}
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          </section>
        )}

        {/* WISHLIST ROUTE */}
        {route === 'wishlist' && (
          <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-8">
            <div className="flex flex-wrap items-end justify-between gap-4 border-b border-dp-ink/12 pb-5">
              <div className="space-y-1">
                <div className="text-[11px] uppercase tracking-[0.18em] text-dp-accent-deep font-sans-ui font-semibold">
                  DP FASHION · {t(lang, 'navWishlist')}
                </div>
                <h1 className="font-display text-3xl sm:text-4xl font-semibold text-dp-ink">
                  {t(lang, 'wishlistTitle')} ({wishlistProducts.length})
                </h1>
              </div>
              <button
                type="button"
                onClick={() => navigateTo('shop')}
                className="atelier-btn-secondary px-5 py-2 text-xs"
              >
                {t(lang, 'continueShopping')}
              </button>
            </div>

            {wishlistProducts.length === 0 ? (
              <div className="atelier-panel py-16 px-6 text-center space-y-4">
                <p className="text-sm text-dp-ink-soft">{t(lang, 'wishlistEmpty')}</p>
                <button
                  type="button"
                  onClick={() => navigateTo('shop')}
                  className="atelier-btn-primary px-6 py-2.5 text-xs"
                >
                  {t(lang, 'exploreCollection')}
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
                {wishlistProducts.map((product) => (
                  <ProductCard
                    key={product.id}
                    product={product}
                    categories={categories}
                    lang={lang}
                    isWishlisted
                    onToggleWishlist={handleToggleWishlist}
                    onSelectProduct={handleOpenProduct}
                    onQuickAdd={handleQuickAddFromCard}
                  />
                ))}
              </div>
            )}
          </section>
        )}

        <Suspense
          fallback={
            <div className="max-w-4xl mx-auto px-6 py-20 text-center text-sm text-dp-ink-soft">
              {lang === 'bn' ? 'লোড হচ্ছে...' : 'Loading view...'}
            </div>
          }
        >
          {route === 'wholesale' && (
            <WholesalePage
              lang={lang}
              cms={activeCms}
              onNavigateShop={() => navigateTo('shop')}
            />
          )}

          {route === 'promo' && (
            <PromoLandingView
              promoPages={promoPages}
              products={products}
              lang={lang}
              onOrderPromoProduct={(prod, promoPageId) => {
                const v = prod.variants[0];
                if (v) handleAddToCart(prod, v.id, 1, true, promoPageId);
              }}
            />
          )}

          {(route === 'about' ||
            route === 'faq' ||
            route === 'contact' ||
            route === 'shipping' ||
            route === 'returns' ||
            route === 'privacy' ||
            route === 'terms' ||
            route === 'track') && (
            <StaticInfoPages
              section={route}
              cms={activeCms}
              lang={lang}
              customerUid={authUser?.uid || null}
            />
          )}

          {route === 'account' && (
            <CustomerPortal
              key={customer?.id || 'guest'}
              lang={lang}
              customer={customer}
              authUser={authUser}
              customerOrders={customerOrders}
              wishlistProducts={wishlistProducts}
              passwordRecoveryActive={passwordRecoveryActive}
              onClearPasswordRecovery={() => setPasswordRecoveryActive(false)}
              onOpenProduct={handleOpenProduct}
              onToggleWishlist={handleToggleWishlist}
              onProfileUpdated={(updated) => setCustomer(updated)}
              onLogout={handleLogout}
            />
          )}

          {route === 'admin' && (
            <AdminPortal
              lang={lang}
              authUser={authUser}
              isAdmin={isAdminUser}
              adminName={adminName}
              passwordRecoveryActive={passwordRecoveryActive}
              onClearPasswordRecovery={() => setPasswordRecoveryActive(false)}
              onRefreshAuthState={async () => {
                if (supabase) {
                  const { data } = await supabase.auth.getSession();
                  if (data.session?.user) {
                    await syncSignedInUser(
                      toAppAuthUser(data.session.user, data.session.access_token)
                    );
                    return;
                  }
                }
                await syncSignedInUser(authUser);
              }}
              onAdminLogout={handleLogout}
              onStorefrontDataChanged={handleStorefrontDataChanged}
              onPreviewCmsDraft={(draft) => {
                setPreviewCmsDraft(draft);
                navigateTo('home');
              }}
            />
          )}

          {route === 'not_found' && (
            <section className="max-w-3xl mx-auto px-6 py-24 text-center space-y-6">
              <div className="text-[11px] uppercase tracking-[0.22em] text-dp-accent-deep font-sans-ui font-semibold">
                DP FASHION · 404
              </div>
              <h1 className="font-display text-3xl sm:text-5xl font-semibold text-dp-ink">
                {lang === 'bn' ? 'পৃষ্ঠাটি খুঁজে পাওয়া যায়নি' : 'Page Not Found'}
              </h1>
              <p className="text-sm text-dp-ink-soft max-w-md mx-auto leading-relaxed">
                {lang === 'bn'
                  ? 'আপনি যে লিংকটি খুঁজছেন তা সরানো হয়েছে বা সঠিক নয়। অনুগ্রহ করে হোমপেইজ অথবা থ্রি-পিস ক্যাটালগে ফিরুন।'
                  : 'The page or three-piece ensemble requested could not be found. Return home or browse our unstitched retail catalog.'}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => navigateTo('home')}
                  className="atelier-btn-primary px-6 py-3 text-sm"
                >
                  {t(lang, 'navHome')}
                </button>
                <button
                  type="button"
                  onClick={() => navigateTo('shop')}
                  className="atelier-btn-secondary px-6 py-3 text-sm"
                >
                  {t(lang, 'navShop')}
                </button>
              </div>
            </section>
          )}
        </Suspense>
      </main>

      {/* Section 14: Dark Ink Footer + Privacy Preference + Revertible Palette Switcher */}
      <Footer
        lang={lang}
        cms={activeCms}
        onNavigate={navigateByPath}
        isAdmin={isAdminUser}
      />

      <div className="no-print bg-dp-ink-deep text-dp-on-dark/65 text-[11px] px-4 py-2.5 border-t border-dp-on-dark/10">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              const next: TrackingConsentMode =
                trackingConsent === 'granted' ? 'essential' : 'granted';
              setTrackingConsent(next);
              setTrackingConsentState(next);
              if (next === 'granted') {
                initClientTrackingScripts(trackingConfig);
              }
            }}
            className="hover:text-dp-accent-dark transition-colors"
          >
            {lang === 'bn'
              ? `কুকি পছন্দ: ${trackingConsent === 'granted' ? 'স্ট্যান্ডার্ড' : 'শুধুমাত্র আবশ্যক'}`
              : `Privacy Preference: ${trackingConsent === 'granted' ? 'Standard Analytics' : 'Essential Only'}`}
          </button>

          <div
            className="flex flex-wrap items-center gap-2"
            role="group"
            aria-label={lang === 'bn' ? 'রঙের থিম নির্বাচন' : 'Color palette selector'}
          >
            <span className="text-dp-on-dark/50">
              {lang === 'bn' ? 'থিম রঙ:' : 'Palette:'}
            </span>
            {PALETTE_OPTIONS.map((opt) => {
              const active = palette === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setPalette(opt.id)}
                  aria-pressed={active}
                  className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded border transition-colors ${
                    active
                      ? 'border-dp-accent-dark text-dp-accent-dark bg-dp-on-dark/10 font-semibold'
                      : 'border-dp-on-dark/15 text-dp-on-dark/70 hover:text-dp-on-dark hover:border-dp-on-dark/35'
                  }`}
                >
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 border border-dp-on-dark/25 ${opt.swatchClass}`}
                    aria-hidden="true"
                  />
                  <span>{lang === 'bn' ? opt.labelBn : opt.labelEn}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setLang((prev) => (prev === 'bn' ? 'en' : 'bn'))}
            className="text-dp-accent-dark hover:underline"
          >
            {lang === 'bn' ? 'Switch to English' : 'বাংলায় দেখুন'}
          </button>
        </div>
      </div>

      {/* Modals & Drawers */}
      <Suspense fallback={null}>
        {activeProduct && (
          <ProductDetailModal
            product={activeProduct}
            category={categoryMap.get(activeProduct.categoryId)}
            categories={categories}
            initialColor={modalInitialColor}
            lang={lang}
            isWishlisted={wishlistIds.includes(activeProduct.id)}
            onToggleWishlist={handleToggleWishlist}
            onNavigateWholesale={() => {
              handleCloseProduct();
              navigateTo('wholesale');
            }}
            onClose={handleCloseProduct}
            onAddToCart={(prod, variantId, quantity, buyNow, selectedColor) =>
              handleAddToCart(prod, variantId, quantity, buyNow, undefined, selectedColor)
            }
          />
        )}

        {cartOpen && (
          <CartDrawer
            open={cartOpen}
            items={cart}
            cms={activeCms}
            lang={lang}
            onClose={() => setCartOpen(false)}
            onUpdateQty={handleUpdateQty}
            onRemoveItem={handleRemoveItem}
            onProceedCheckout={() => {
              setCartOpen(false);
              const sub = cart.reduce((s, i) => s + i.unitPriceBDT * i.quantity, 0);
              void trackStoreEvent({
                eventName: 'InitiateCheckout',
                valueBDT: sub,
                contentIds: cart.map((i) => i.productId),
                contentName: `${cart.length} items`,
                userEmail: customer?.email,
                userPhone: customer?.phone,
                externalId: authUser?.uid,
              });
              setCheckoutOpen(true);
            }}
          />
        )}

        {checkoutOpen && (
          <CheckoutModal
            open={checkoutOpen}
            items={cart}
            products={products}
            cms={activeCms}
            lang={lang}
            customer={customer}
            authUser={authUser}
            onClose={() => setCheckoutOpen(false)}
            onOrderSuccess={(ord) => {
              setCart([]);
              if (authUser) {
                setCustomerOrders((prev) => [ord, ...prev]);
              }
            }}
          />
        )}

        {agentBEnabled && (
          <AIConciergeWidget
            lang={lang}
            cms={activeCms}
            customer={customer}
            authUser={authUser}
            products={products}
            onOpenProduct={handleOpenProduct}
          />
        )}
      </Suspense>
    </div>
  );
}

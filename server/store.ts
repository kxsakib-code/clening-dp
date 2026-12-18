import fs from 'fs';
import path from 'path';
import { INITIAL_STORE_DATA, type StoreDatabase } from './seedData';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DATA_FILE = path.join(DATA_DIR, 'fuglu-store.json');

let memoryStore: StoreDatabase | null = null;

function cloneInitial(): StoreDatabase {
  return JSON.parse(JSON.stringify(INITIAL_STORE_DATA)) as StoreDatabase;
}

function fixBengaliBrandSpelling(str: string | undefined): string | undefined {
  if (typeof str !== 'string') return str;
  return str.replace(/ফুগলো/g, 'ফুগলু');
}

function fixDeepStrings<T>(val: T): T {
  if (typeof val === 'string') {
    return val.replace(/ফুগলো/g, 'ফুগলু') as unknown as T;
  }
  if (Array.isArray(val)) {
    return val.map((item) => fixDeepStrings(item)) as unknown as T;
  }
  if (val && typeof val === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      out[k] = fixDeepStrings(v);
    }
    return out as T;
  }
  return val;
}

const LEGACY_PLACEHOLDERS = new Set([
  '01812-572226',
  '+880 1812-572226',
  '8801812572226',
  'care@fuglucollection.com',
  'ব্লক সি, বনশ্রী, রামপুরা, ঢাকা-১২১৯, বাংলাদেশ',
  'Block C, Banasree, Rampura, Dhaka 1219, Bangladesh',
  'fuglucollection',
  'MBP-FUGLU-88241',
  '109482716253419',
  'GTM-FUGLU26',
  'https://sgtm.fuglucollection.com',
  'TT-FUGLU-9012',
  'G-FUGLU2026',
]);

function stripLegacyPlaceholder(val: string | undefined): string {
  if (!val) return '';
  return LEGACY_PLACEHOLDERS.has(val.trim()) ? '' : val;
}

export function loadStore(): StoreDatabase {
  if (memoryStore) return memoryStore;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(DATA_FILE)) {
      const raw = fs.readFileSync(DATA_FILE, 'utf-8');
      const parsed = fixDeepStrings(JSON.parse(raw) as Partial<StoreDatabase>);
      const base = cloneInitial();

      const cleanedBkashNum = stripLegacyPlaceholder(parsed.cms?.paymentConfig?.bkashNumber);
      const cleanedNagadNum = stripLegacyPlaceholder(parsed.cms?.paymentConfig?.nagadNumber);
      const cleanedRocketNum = stripLegacyPlaceholder(parsed.cms?.paymentConfig?.rocketNumber);

      const mergedCms = {
        ...base.cms,
        ...(parsed.cms || {}),
        brandNameBn: fixBengaliBrandSpelling(parsed.cms?.brandNameBn) || base.cms.brandNameBn,
        heroSubtitleBn: fixBengaliBrandSpelling(parsed.cms?.heroSubtitleBn) || base.cms.heroSubtitleBn,
        storyTitleBn: fixBengaliBrandSpelling(parsed.cms?.storyTitleBn) || base.cms.storyTitleBn,
        socialLinks: {
          ...base.cms.socialLinks,
          ...(parsed.cms?.socialLinks || {}),
          facebookUrl:
            !parsed.cms?.socialLinks?.facebookUrl ||
            parsed.cms.socialLinks.facebookUrl === 'https://www.facebook.com/'
              ? base.cms.socialLinks.facebookUrl
              : parsed.cms.socialLinks.facebookUrl,
          whatsappNumber: stripLegacyPlaceholder(parsed.cms?.socialLinks?.whatsappNumber),
          messengerUsername: stripLegacyPlaceholder(parsed.cms?.socialLinks?.messengerUsername),
        },
        paymentConfig: {
          ...base.cms.paymentConfig,
          ...(parsed.cms?.paymentConfig || {}),
          bkashNumber: cleanedBkashNum,
          nagadNumber: cleanedNagadNum,
          rocketNumber: cleanedRocketNum,
          methods: {
            cod: {
              ...base.cms.paymentConfig.methods.cod,
              ...(parsed.cms?.paymentConfig?.methods?.cod || {}),
            },
            bkash: {
              ...base.cms.paymentConfig.methods.bkash,
              ...(parsed.cms?.paymentConfig?.methods?.bkash || {}),
              accountNumber:
                stripLegacyPlaceholder(parsed.cms?.paymentConfig?.methods?.bkash?.accountNumber) ||
                cleanedBkashNum,
            },
            nagad: {
              ...base.cms.paymentConfig.methods.nagad,
              ...(parsed.cms?.paymentConfig?.methods?.nagad || {}),
              accountNumber:
                stripLegacyPlaceholder(parsed.cms?.paymentConfig?.methods?.nagad?.accountNumber) ||
                cleanedNagadNum,
            },
            rocket: {
              ...base.cms.paymentConfig.methods.rocket,
              ...(parsed.cms?.paymentConfig?.methods?.rocket || {}),
              accountNumber:
                stripLegacyPlaceholder(parsed.cms?.paymentConfig?.methods?.rocket?.accountNumber) ||
                cleanedRocketNum,
            },
            card: {
              ...base.cms.paymentConfig.methods.card,
              ...(parsed.cms?.paymentConfig?.methods?.card || {}),
            },
          },
        },
        pages: {
          ...base.cms.pages,
          ...(parsed.cms?.pages || {}),
          contactEmail: stripLegacyPlaceholder(parsed.cms?.pages?.contactEmail),
          contactPhone: stripLegacyPlaceholder(parsed.cms?.pages?.contactPhone),
          contactAddressBn: stripLegacyPlaceholder(parsed.cms?.pages?.contactAddressBn),
          contactAddressEn: stripLegacyPlaceholder(parsed.cms?.pages?.contactAddressEn),
          aboutBn: fixBengaliBrandSpelling(parsed.cms?.pages?.aboutBn) || base.cms.pages.aboutBn,
          privacyBn: fixBengaliBrandSpelling(parsed.cms?.pages?.privacyBn) || base.cms.pages.privacyBn,
        },
      };

      const rawTracking = parsed.tracking || ({} as Partial<StoreDatabase['tracking']>);
      const cleanedTracking = {
        ...base.tracking,
        ...rawTracking,
        metaBusinessId: stripLegacyPlaceholder(rawTracking.metaBusinessId),
        metaPixelId: stripLegacyPlaceholder(rawTracking.metaPixelId),
        gtmContainerId: stripLegacyPlaceholder(rawTracking.gtmContainerId),
        stapeServerUrl: stripLegacyPlaceholder(rawTracking.stapeServerUrl),
        tiktokPixelId: stripLegacyPlaceholder(rawTracking.tiktokPixelId),
        ga4MeasurementId: stripLegacyPlaceholder(rawTracking.ga4MeasurementId),
      };

      memoryStore = {
        ...base,
        ...parsed,
        cms: mergedCms,
        tracking: cleanedTracking,
        aiConfig: {
          ...base.aiConfig,
          ...(parsed.aiConfig || {}),
          systemInstructionBn:
            fixBengaliBrandSpelling(parsed.aiConfig?.systemInstructionBn) ||
            base.aiConfig.systemInstructionBn,
          features: { ...base.aiConfig.features, ...(parsed.aiConfig?.features || {}) },
        },
        agentConfig: {
          ...base.agentConfig,
          ...(parsed.agentConfig || {}),
          agentA: {
            ...base.agentConfig.agentA,
            ...(parsed.agentConfig?.agentA || {}),
            permissions: {
              ...base.agentConfig.agentA.permissions,
              ...(parsed.agentConfig?.agentA?.permissions || {}),
            },
          },
          agentB: {
            ...base.agentConfig.agentB,
            ...(parsed.agentConfig?.agentB || {}),
          },
          subscription: {
            ...base.agentConfig.subscription,
            ...(parsed.agentConfig?.subscription || {}),
            entitledAgents: {
              ...base.agentConfig.subscription.entitledAgents,
              ...(parsed.agentConfig?.subscription?.entitledAgents || {}),
            },
          },
        },
        categories: Array.isArray(parsed.categories) ? parsed.categories : base.categories,
        products: Array.isArray(parsed.products) ? parsed.products : base.products,
        promoPages: Array.isArray(parsed.promoPages) ? parsed.promoPages : base.promoPages,
        customers: Array.isArray(parsed.customers) ? parsed.customers : base.customers,
        admins: Array.isArray(parsed.admins) ? parsed.admins : base.admins,
        orders: Array.isArray(parsed.orders) ? parsed.orders : base.orders,
        contactInquiries: Array.isArray(parsed.contactInquiries) ? parsed.contactInquiries : [],
        trackingEvents: Array.isArray(parsed.trackingEvents) ? parsed.trackingEvents : base.trackingEvents,
        agentAuditLogs: Array.isArray(parsed.agentAuditLogs) ? parsed.agentAuditLogs : [],
        agentApprovals: Array.isArray(parsed.agentApprovals) ? parsed.agentApprovals : [],
      };
      return memoryStore;
    }
  } catch (err) {
    console.error('Failed to load store from disk, initializing fresh store:', err);
  }
  memoryStore = cloneInitial();
  saveStore(memoryStore);
  return memoryStore;
}

export function saveStore(db: StoreDatabase): void {
  memoryStore = db;
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpFile = `${DATA_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), 'utf-8');
  fs.renameSync(tmpFile, DATA_FILE);
}

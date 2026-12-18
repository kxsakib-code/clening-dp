import type {
  AIProviderConfig,
  AgentAuditLogEntry,
  AgentPendingApproval,
  AgentPlatformConfig,
  Category,
  ContactInquiry,
  Order,
  Product,
  PromoPage,
  SiteCMSConfig,
  TrackingConfig,
  TrackingEvent,
} from '../src/lib/commerce';

export interface CustomerRecord {
  id: string;
  name: string;
  email: string;
  phone: string;
  defaultAddress: string;
  defaultCity: string;
  passwordHash: string;
  createdAt: string;
}

export interface AdminRecord {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  role: 'admin';
  createdAt: string;
}

export interface StoreDatabase {
  cms: SiteCMSConfig;
  categories: Category[];
  products: Product[];
  promoPages: PromoPage[];
  customers: CustomerRecord[];
  admins: AdminRecord[];
  orders: Order[];
  contactInquiries: ContactInquiry[];
  tracking: TrackingConfig;
  trackingEvents: TrackingEvent[];
  aiConfig: AIProviderConfig;
  agentConfig: AgentPlatformConfig;
  agentAuditLogs: AgentAuditLogEntry[];
  agentApprovals: AgentPendingApproval[];
}

export const INITIAL_STORE_DATA: StoreDatabase = {
  cms: {
    brandNameEn: 'Fuglu Collection',
    brandNameBn: 'ফুগলু কালেকশন',
    logoText: 'FUGLU',
    logoImageUrl: '',
    announcementBn: '৳ ৫,০০০+ অর্ডারে সারাদেশে ফ্রি হোম ডেলিভারি · ক্যাশ অন ডেলিভারি ও মোবাইল ব্যাংকিং সুবিধা',
    announcementEn: 'Complimentary nationwide delivery on orders over BDT 5,000 · COD & mobile payments available',
    heroTitleBn: 'অভিজাত নকশা ও আধুনিক বুটিক শৈলীর অনন্য সমাহার',
    heroTitleEn: 'Nocturnal Atelier of Unstitched Couture, Footwear & Beauty',
    heroSubtitleBn:
      'ফুগলু কালেকশনের প্রিমিয়াম আনস্টিচড থ্রি-পিস, হস্তশিল্পের জুতা এবং লাক্সারি কসমেটিকস — বাংলাদেশের ঐতিহ্য ও আধুনিকতার এক সূক্ষ্ম মেলবন্ধন।',
    heroSubtitleEn:
      'Handpicked unstitched three-piece ensembles, sculpted footwear, and botanical cosmetics curated for timeless evenings.',
    heroCtaBn: 'কালেকশন দেখুন',
    heroCtaEn: 'Explore Collection',
    heroImageUrl: '/src/assets/images/fuglu_hero_editorial_1796247329108.jpg',
    storyTitleBn: 'ফুগলু অ্যাটেলিয়ার — প্রতিটি বুননে নিখুঁত কারুকাজ',
    storyTitleEn: 'The Fuglu Atelier — Crafted in Three Signature Chapters',
    storyBodyBn:
      'উৎসবের রঙিন সন্ধ্যা থেকে দৈনন্দিন আভিজাত্য—আমাদের প্রতিটি আনস্টিচড ড্রেস, জুতা ও কসমেটিকস বাছাই করা হয় সর্বোচ্চ মানের উপকরণ ও নিখুঁত ফিনিশিংয়ের নিশ্চয়তায়।',
    storyBodyEn:
      'From zardozi-embroidered unstitched silks to hand-lasted velvet mules and botanical pigments, every piece in Fuglu Collection is curated in limited batches.',
    dhakaDeliveryFee: 70,
    outsideDhakaDeliveryFee: 130,
    freeShippingThreshold: 5000,
    socialLinks: {
      facebookUrl: 'https://www.facebook.com/share/1D8M7brTUV/',
      instagramUrl: 'https://www.instagram.com/',
      whatsappNumber: '',
      messengerUsername: '',
    },
    paymentConfig: {
      codEnabled: true,
      bkashEnabled: true,
      bkashNumber: '',
      nagadEnabled: true,
      nagadNumber: '',
      rocketEnabled: true,
      rocketNumber: '',
      cardEnabled: false,
      methods: {
        cod: {
          enabled: true,
          displayNameBn: 'ক্যাশ অন ডেলিভারি (COD)',
          displayNameEn: 'Cash on Delivery (COD)',
          instructionsBn: 'পণ্য হাতে পেয়ে ডেলিভারি প্রতিনিধির কাছে নগদ মূল্য পরিশোধ করুন।',
          instructionsEn: 'Pay in cash directly to the courier representative upon receiving your order.',
          integrationMode: 'manual',
          apiConnectionStatus: 'manual_only',
          environmentMode: 'live',
        },
        bkash: {
          enabled: true,
          displayNameBn: 'বিকাশ (bKash)',
          displayNameEn: 'bKash Mobile Payment',
          accountNumber: '',
          instructionsBn: 'অ্যাডমিন সেট করা বিকাশ নম্বরে পেমেন্ট করে ট্রানজেকশন আইডি বা শেষ ৪ ডিজিট লিখুন (ম্যানুয়াল ভেরিফিকেশন)।',
          instructionsEn: 'Send payment to the configured bKash number and submit your Transaction ID or last 4 digits for manual verification.',
          integrationMode: 'manual',
          apiConnectionStatus: 'manual_only',
          environmentMode: 'test',
        },
        nagad: {
          enabled: true,
          displayNameBn: 'নগদ (Nagad)',
          displayNameEn: 'Nagad Mobile Payment',
          accountNumber: '',
          instructionsBn: 'অ্যাডমিন সেট করা নগদ নম্বরে পেমেন্ট করে ট্রানজেকশন আইডি বা শেষ ৪ ডিজিট লিখুন (ম্যানুয়াল ভেরিফিকেশন)।',
          instructionsEn: 'Send payment to the configured Nagad number and submit your Transaction ID or last 4 digits for manual verification.',
          integrationMode: 'manual',
          apiConnectionStatus: 'manual_only',
          environmentMode: 'test',
        },
        rocket: {
          enabled: true,
          displayNameBn: 'রকেট (Rocket)',
          displayNameEn: 'Rocket (DBBL)',
          accountNumber: '',
          instructionsBn: 'অ্যাডমিন সেট করা রকেট নম্বরে পেমেন্ট করে ট্রানজেকশন আইডি বা শেষ ৪ ডিজিট লিখুন (ম্যানুয়াল ভেরিফিকেশন)।',
          instructionsEn: 'Send payment to the configured Rocket number and submit your Transaction ID or last 4 digits for manual verification.',
          integrationMode: 'manual',
          apiConnectionStatus: 'manual_only',
          environmentMode: 'test',
        },
        card: {
          enabled: false,
          displayNameBn: 'কার্ড / অনলাইন পেমেন্ট গেটওয়ে',
          displayNameEn: 'Card / Payment Gateway',
          instructionsBn: 'কার্ড গেটওয়ে API এখনো সংযুক্ত নয়। অনুগ্রহ করে COD বা মোবাইল ব্যাংকিং ব্যবহার করুন।',
          instructionsEn: 'Direct card gateway merchant API is not yet connected. Orders recorded for manual follow-up only.',
          integrationMode: 'merchant_api',
          apiConnectionStatus: 'not_configured',
          environmentMode: 'test',
        },
      },
    },
    pages: {
      aboutBn:
        'ফুগলু কালেকশন ঢাকার একটি প্রিমিয়াম অনলাইন ফ্যাশন ও লাইফস্টাইল বুটিক। আমাদের মূল লক্ষ্য হলো বাংলাদেশের ক্রেতাদের কাছে খাঁটি মানের আনস্টিচড থ্রি-পিস, ডিজাইনার জুতা এবং অরিজিনাল কসমেটিকস পৌঁছে দেওয়া।',
      aboutEn:
        'Fuglu Collection is a Dhaka-based luxury fashion and beauty house dedicated to curated unstitched three-piece fabrics, artisan footwear, and refined cosmetics.',
      contactEmail: '',
      contactPhone: '',
      contactAddressBn: 'ঢাকা, বাংলাদেশ (CMS থেকে ঠিকানা আপডেট করুন)',
      contactAddressEn: 'Dhaka, Bangladesh (Configure exact studio address in Admin CMS)',
      privacyBn:
        'ফুগলু কালেকশন আপনার ব্যক্তিগত তথ্য (নাম, ঠিকানা, ফোন ও অর্ডার বিবরণ) সম্পূর্ণ গোপনীয়তার সাথে সংরক্ষণ করে এবং শুধুমাত্র ডেলিভারি ও কাস্টমার সাপোর্টের কাজে ব্যবহার করে।',
      privacyEn:
        'Fuglu Collection safeguards your personal details and uses order information strictly for fulfillment, courier delivery, and customer assistance.',
      termsBn:
        'অর্ডার কনফার্মের পর ঢাকার ভেতরে ২৪–৪৮ ঘণ্টা এবং ঢাকার বাইরে ২–৪ কর্মদিবসের মধ্যে ডেলিভারি সম্পন্ন হয়। অব্যবহৃত ও অক্ষত পণ্য ৩ দিনের মধ্যে এক্সচেঞ্জযোগ্য।',
      termsEn:
        'Deliveries complete within 24–48 hours inside Dhaka and 2–4 working days nationwide. Unused items in original packaging are eligible for exchange within 3 days.',
      faqItems: [
        {
          id: 'faq-1',
          questionBn: 'আনস্টিচড থ্রি-পিসের কাপড়ের পরিমাণ ও মান কেমন?',
          questionEn: 'What are the fabric measurements for unstitched three-piece sets?',
          answerBn:
            'প্রতিটি থ্রি-পিসে ২.৫ গজ এমব্রয়ডারি করা কামিজ, ২.৫ গজ সালোয়ার এবং ২.৫ গজ শিফন বা অরগানজা ওড়না থাকে।',
          answerEn:
            'Each unstitched ensemble includes 2.5 yards embroidered kameez, 2.5 yards trouser fabric, and a 2.5-yard embroidered chiffon or organza dupatta.',
        },
        {
          id: 'faq-2',
          questionBn: 'জুতার সাইজ পরিবর্তন করা যাবে কি?',
          questionEn: 'Can I exchange footwear sizes after delivery?',
          answerBn:
            'হ্যাঁ, অব্যবহৃত অবস্থায় ডেলিভারির ৩ দিনের মধ্যে সাইজ এক্সচেঞ্জ করার সুবিধা রয়েছে।',
          answerEn:
            'Yes, unworn footwear can be exchanged for another size within 3 days of receipt.',
        },
        {
          id: 'faq-3',
          questionBn: 'বিকাশ, নগদ, রকেট বা ক্যাশ অন ডেলিভারিতে অর্ডার কীভাবে করব?',
          questionEn: 'How do bKash, Nagad, Rocket, and Cash on Delivery orders work?',
          answerBn:
            'চেকআউটে ক্যাশ অন ডেলিভারি, বিকাশ, নগদ অথবা রকেট নির্বাচন করে ডেলিভারি ঠিকানা দিলে অর্ডার সম্পন্ন হবে।',
          answerEn:
            'Select Cash on Delivery, bKash, Nagad, or Rocket during checkout and submit your delivery address to confirm your order.',
        },
      ],
    },
  },
  categories: [
    {
      id: 'cat-unstitched',
      slug: 'unstitched-dress',
      nameBn: 'আনস্টিচড ড্রেস / থ্রি-পিস',
      nameEn: 'Unstitched Dress & Three-Piece',
      descriptionBn: 'জারদৌসি ভেলভেট, পিওর সিল্ক ও এমব্রয়ডারি শিফন থ্রি-পিস কালেকশন',
      descriptionEn: 'Zardozi velvet, pure silk & hand-embroidered chiffon three-piece sets',
      imageUrl: '/src/assets/images/fuglu_dress_emerald_1796247328962.jpg',
      sortOrder: 1,
      isActive: true,
    },
    {
      id: 'cat-footwear',
      slug: 'footwear',
      nameBn: 'জুতা কালেকশন',
      nameEn: 'Footwear',
      descriptionBn: 'হস্তনির্মিত ভেলভেট মিউলস, ব্লক হিল ও উৎসবের পার্ল স্যান্ডেল',
      descriptionEn: 'Handcrafted velvet mules, sculpted block heels & festive pearl sandals',
      imageUrl: '/src/assets/images/fuglu_shoes_mules_1796247330305.jpg',
      sortOrder: 2,
      isActive: true,
    },
    {
      id: 'cat-cosmetics',
      slug: 'cosmetics',
      nameBn: 'কসমেটিকস',
      nameEn: 'Cosmetics',
      descriptionBn: 'রোজ-কপার ম্যাট লিপস্টিক, বোটানিক্যাল গ্লো সিরাম ও সিল্ক কমপ্যাক্ট',
      descriptionEn: 'Rose-copper matte lip color, botanical elixir serum & silk compact',
      imageUrl: '/src/assets/images/fuglu_cosmetics_luxe_1796247331951.jpg',
      sortOrder: 3,
      isActive: true,
    },
  ],
  products: [
    {
      id: 'prod-1',
      categoryId: 'cat-unstitched',
      slug: 'emerald-zardozi-velvet-three-piece',
      titleBn: 'সাইপ্রেস এমারেল্ড জারদৌসি ভেলভেট থ্রি-পিস',
      titleEn: 'Cypress Emerald Zardozi Velvet Three-Piece',
      subtitleBn: 'আনস্টিচড মাইক্রো-ভেলভেট কামিজ ও অরগানজা ওড়না',
      subtitleEn: 'Unstitched Micro-Velvet Kameez & Embroidered Organza Dupatta',
      descriptionBn:
        'গভীর এমারেল্ড ভেলভেটের ওপর সূক্ষ্ম রোজ-কপার জারদৌসি কাজ এবং ম্যাচিং সিল্ক সালোয়ার ও এমব্রয়ডারি অরগানজা ওড়না। বিয়ে ও যেকোনো বিশেষ উৎসবের জন্য আদর্শ।',
      descriptionEn:
        'Lush deep-cypress velvet canvas enriched with metallic rose-copper zardozi motifs, paired with raw silk trouser fabric and a bordered organza dupatta.',
      sku: 'FC-DR-101',
      priceBDT: 4850,
      compareAtPriceBDT: 5600,
      images: [
        '/src/assets/images/fuglu_dress_emerald_1796247328962.jpg',
        '/src/assets/images/fuglu_dress_ivory_1796247330709.jpg',
      ],
      variants: [
        {
          id: 'v-101-std',
          labelBn: 'আনস্টিচড ৩-পিস (স্ট্যান্ডার্ড)',
          labelEn: 'Unstitched 3-Piece (Standard)',
          sku: 'FC-DR-101-S',
          stock: 14,
        },
        {
          id: 'v-101-box',
          labelBn: 'সিগনেচার গিফট বক্সসহ',
          labelEn: 'With Signature Atelier Gift Box',
          sku: 'FC-DR-101-G',
          stock: 6,
          priceDeltaBDT: 350,
        },
      ],
      featured: true,
      isActive: true,
    },
    {
      id: 'prod-2',
      categoryId: 'cat-unstitched',
      slug: 'ivory-silk-copper-three-piece',
      titleBn: 'আইভরি সিল্ক কপার-থ্রেড থ্রি-পিস',
      titleEn: 'Ivory Silk Copper-Thread Three-Piece',
      subtitleBn: 'পিওর কাতান সিল্ক ও নিখুঁত হ্যান্ডওয়ার্ক',
      subtitleEn: 'Pure Katan Silk with Antique Copper Embroidery',
      descriptionBn:
        'নরম সিল্ক আইভরি জমিনে কপার সুতার নকশা ও শিয়ার অরগানজা দোপাট্টা। দিনের দাওয়াত বা সন্ধ্যার অনুষ্ঠানে আরামদায়ক ও মার্জিত লুক দেয়।',
      descriptionEn:
        'Warm silk ivory drape embroidered with fine burnished copper threadwork and a sheer scalloped organza dupatta.',
      sku: 'FC-DR-102',
      priceBDT: 5200,
      images: ['/src/assets/images/fuglu_dress_ivory_1796247330709.jpg'],
      variants: [
        {
          id: 'v-102-std',
          labelBn: 'আনস্টিচড ৩-পিস',
          labelEn: 'Unstitched 3-Piece',
          sku: 'FC-DR-102-S',
          stock: 9,
        },
      ],
      featured: true,
      isActive: true,
    },
    {
      id: 'prod-3',
      categoryId: 'cat-footwear',
      slug: 'obsidian-velvet-buckle-mules',
      titleBn: 'রোজ-কপার বাকল ভেলভেট মিউলস',
      titleEn: 'Rose-Copper Buckle Velvet Mules',
      subtitleBn: 'কুশনড ইনসোল ও ২.৫ ইঞ্চি স্কাল্পটেড ব্লক হিল',
      subtitleEn: 'Cushioned Leather Insole · 2.5" Sculpted Block Heel',
      descriptionBn:
        'নরম অবসিডিয়ান ভেলভেটের ওপর অ্যান্টিক রোজ-কপার বাকল ডিজাইন। দীর্ঘ সময় পরার জন্য আরামদায়ক অর্থোপেডিক কুশনিং যুক্ত।',
      descriptionEn:
        'Hand-lasted obsidian velvet mules crowned with a custom brushed rose-copper buckle and padded memory-foam leather footbed.',
      sku: 'FC-FT-201',
      priceBDT: 3250,
      compareAtPriceBDT: 3800,
      images: ['/src/assets/images/fuglu_shoes_mules_1796247330305.jpg'],
      variants: [
        { id: 'v-201-36', labelBn: 'সাইজ ৩৬', labelEn: 'EU 36', sku: 'FC-FT-201-36', stock: 5 },
        { id: 'v-201-37', labelBn: 'সাইজ ৩৭', labelEn: 'EU 37', sku: 'FC-FT-201-37', stock: 8 },
        { id: 'v-201-38', labelBn: 'সাইজ ৩৮', labelEn: 'EU 38', sku: 'FC-FT-201-38', stock: 10 },
        { id: 'v-201-39', labelBn: 'সাইজ ৩৯', labelEn: 'EU 39', sku: 'FC-FT-201-39', stock: 4 },
      ],
      featured: true,
      isActive: true,
    },
    {
      id: 'prod-4',
      categoryId: 'cat-footwear',
      slug: 'champagne-pearl-evening-heels',
      titleBn: 'শ্যাম্পেইন পার্ল ইভিনিং স্টিলেটো',
      titleEn: 'Champagne Pearl Evening Heels',
      subtitleBn: 'সাটিন ফিনিশ ও হাতে গাঁথা মুক্তা-কপার কাজ',
      subtitleEn: 'Champagne Satin with Hand-Set Pearl & Copper Straps',
      descriptionBn:
        'পার্টি ও ব্রাইডাল অনুষ্ঠানের জন্য এক্সক্লুসিভ সাটিন হিল। অ্যাঙ্কেল স্ট্র্যাপে পার্ল ও রোজ-কপার বিডসের সূক্ষ্ম কারুকাজ।',
      descriptionEn:
        'Evening satin heels detailed with freshwater-style pearls and copper micro-beading on the ankle strap.',
      sku: 'FC-FT-202',
      priceBDT: 3950,
      images: ['/src/assets/images/fuglu_shoes_festive_1796247331752.jpg'],
      variants: [
        { id: 'v-202-36', labelBn: 'সাইজ ৩৬', labelEn: 'EU 36', sku: 'FC-FT-202-36', stock: 3 },
        { id: 'v-202-37', labelBn: 'সাইজ ৩৭', labelEn: 'EU 37', sku: 'FC-FT-202-37', stock: 7 },
        { id: 'v-202-38', labelBn: 'সাইজ ৩৮', labelEn: 'EU 38', sku: 'FC-FT-202-38', stock: 6 },
      ],
      featured: true,
      isActive: true,
    },
    {
      id: 'prod-5',
      categoryId: 'cat-cosmetics',
      slug: 'rose-copper-velvet-matte-lipstick',
      titleBn: 'ভেলভেট ম্যাট রোজ-কপার লিপস্টিক',
      titleEn: 'Velvet Matte Rose-Copper Lipstick',
      subtitleBn: '১২ ঘণ্টা লং-লাস্টিং হাইড্রেটিং ম্যাট ফর্মুলা',
      subtitleEn: '12-Hour Weightless Hydrating Matte Pigment',
      descriptionBn:
        'ভিটামিন ই এবং জোজোবা অয়েল সমৃদ্ধ স্মাজ-প্রুফ ম্যাট লিপস্টিক। দক্ষিণ এশীয় স্কিনটোনের সাথে দারুণভাবে মানিয়ে যায়।',
      descriptionEn:
        'Enriched with Vitamin E and jojoba oil for a cushioned velvet-matte finish tailored to South Asian skin undertones.',
      sku: 'FC-CM-301',
      priceBDT: 1250,
      images: ['/src/assets/images/fuglu_cosmetics_luxe_1796247331951.jpg'],
      variants: [
        { id: 'v-301-s1', labelBn: 'শেড ০১: রোজ কপার', labelEn: '01 Rose Copper', sku: 'FC-CM-301-01', stock: 24 },
        { id: 'v-301-s2', labelBn: 'শেড ০২: ওয়ার্ম টেরাকোটা', labelEn: '02 Warm Terracotta', sku: 'FC-CM-301-02', stock: 18 },
        { id: 'v-301-s3', labelBn: 'শেড ০৩: ভেলভেট প্লাম', labelEn: '03 Velvet Plum', sku: 'FC-CM-301-03', stock: 12 },
      ],
      featured: true,
      isActive: true,
    },
    {
      id: 'prod-6',
      categoryId: 'cat-cosmetics',
      slug: 'botanical-elixir-radiance-serum',
      titleBn: 'বোটানিক্যাল এলিক্সির রেডিয়েন্স সিরাম',
      titleEn: 'Botanical Elixir Radiance Serum',
      subtitleBn: 'নাইট রিপেয়ার ও ন্যাচারাল গ্লো ফর্মুলা (৩০ মিলি)',
      subtitleEn: 'Overnight Barrier Repair & Glass-Skin Glow (30ml)',
      descriptionBn:
        'স্যাফরন এক্সট্র্যাক্ট, রোজহিপ ও হায়ালুরোনিক অ্যাসিড সমৃদ্ধ প্রিমিয়াম ফেস সিরাম যা ত্বককে গভীর থেকে উজ্জ্বল ও কোমল করে।',
      descriptionEn:
        'Concentrated saffron, rosehip, and hyaluronic botanical blend in UV-protective amber glass for luminous, hydrated skin.',
      sku: 'FC-CM-302',
      priceBDT: 2150,
      compareAtPriceBDT: 2500,
      images: ['/src/assets/images/fuglu_cosmetics_luxe_1796247331951.jpg'],
      variants: [
        { id: 'v-302-30', labelBn: '৩০ মিলি গ্লাস ড্রপার', labelEn: '30ml Glass Dropper', sku: 'FC-CM-302-30', stock: 16 },
        { id: 'v-302-50', labelBn: '৫০ মিলি অ্যাটেলিয়ার সাইজ', labelEn: '50ml Atelier Edition', sku: 'FC-CM-302-50', stock: 7, priceDeltaBDT: 850 },
      ],
      featured: true,
      isActive: true,
    },
  ],
  promoPages: [
    {
      id: 'promo-1',
      slug: 'festive-emerald-edition',
      titleBn: 'ফেস্টিভ এমারেল্ড লিমিটেড এডিশন — সরাসরি স্পেশাল অফারে অর্ডার করুন',
      titleEn: 'Festive Emerald Limited Edition — Express Boutique Funnel',
      eyebrowBn: 'প্রমোশনাল অফার · সীমিত স্টক',
      eyebrowEn: 'Exclusive Campaign Offer · Limited Atelier Batch',
      subtitleBn:
        'একটি পিসই যথেষ্ট আপনার উৎসবের আভিজাত্য বদলে দিতে। আজই অর্ডার করলে ফ্রি ডেলিভারি ও সিগনেচার গিফট র‍্যাপিং।',
      subtitleEn:
        'Curated zardozi three-piece couture with complimentary nationwide delivery and luxury gift presentation.',
      productId: 'prod-1',
      offerPriceBDT: 4650,
      benefitsBn: [
        '১০০% অরিজিনাল মাইক্রো-ভেলভেট ও পিওর অরগানজা ওড়না',
        'সারা বাংলাদেশে ক্যাশ অন ডেলিভারি সুবিধা (পণ্য দেখে পেমেন্ট)',
        'অর্ডার কনফার্মের ২৪–৪৮ ঘণ্টার মধ্যে দ্রুত ডিসপ্যাচ',
      ],
      benefitsEn: [
        'Authentic micro-velvet kameez with embroidered organza dupatta',
        'Cash on Delivery available nationwide across all 64 districts',
        'Priority dispatch within 24 hours with invoice tracking',
      ],
      heroImageUrl: '/src/assets/images/fuglu_dress_emerald_1796247328962.jpg',
      promoVideoCaptionBn: 'রোজ-কপার জারদৌসি ও এমারেল্ড সিল্কের ক্যাটওয়াক প্রিভিউ',
      promoVideoCaptionEn: 'Rose-Copper Zardozi & Emerald Silk Lookbook Reel',
      isPublished: true,
    },
  ],
  customers: [],
  admins: [],
  orders: [
    {
      id: 'ord-seed-1',
      orderNumber: 'FC-2026-1042',
      customerName: 'Tanjila Rahman',
      customerPhone: '01711-000412',
      customerEmail: 'tanjila@example.com',
      address: 'House 18, Road 7, Banani',
      city: 'Dhaka',
      shippingZone: 'dhaka',
      items: [
        {
          productId: 'prod-1',
          variantId: 'v-101-std',
          titleBn: 'সাইপ্রেস এমারেল্ড জারদৌসি ভেলভেট থ্রি-পিস',
          titleEn: 'Cypress Emerald Zardozi Velvet Three-Piece',
          variantLabel: 'Unstitched 3-Piece (Standard)',
          sku: 'FC-DR-101-S',
          unitPriceBDT: 4850,
          quantity: 1,
        },
        {
          productId: 'prod-5',
          variantId: 'v-301-s1',
          titleBn: 'ভেলভেট ম্যাট রোজ-কপার লিপস্টিক',
          titleEn: 'Velvet Matte Rose-Copper Lipstick',
          variantLabel: '01 Rose Copper',
          sku: 'FC-CM-301-01',
          unitPriceBDT: 1250,
          quantity: 1,
        },
      ],
      subtotalBDT: 6100,
      deliveryFeeBDT: 0,
      totalBDT: 6100,
      paymentMethod: 'bkash',
      paymentReference: 'BKS9821X',
      paymentVerificationStatus: 'manual_unverified',
      status: 'confirmed',
      createdAt: new Date(Date.now() - 86400000).toISOString(),
    },
  ],
  contactInquiries: [],
  tracking: {
    metaBusinessId: '',
    metaPixelId: '',
    metaCapiEnabled: false,
    gtmContainerId: '',
    stapeServerUrl: '',
    tiktokPixelId: '',
    tiktokAdsEnabled: false,
    ga4MeasurementId: '',
  },
  trackingEvents: [],
  aiConfig: {
    tenantId: 'fuglu-collection',
    activeProvider: 'gemini',
    providerDisplayName: 'Google Gemini (Server-Side SDK)',
    modelName: 'gemini-4-hydrogen',
    baseUrl: '',
    mcpServerUrl: '',
    envSecretVarName: 'GEMINI_API_KEY',
    timeoutMs: 20000,
    maxRetries: 1,
    dailyRequestLimit: 250,
    requestsToday: 0,
    tokensUsedToday: 0,
    lastUsageDate: new Date().toISOString().slice(0, 10),
    connectionStatus: 'untested',
    systemInstructionBn:
      'আপনি ফুগলু কালেকশনের (Fuglu Collection) ভদ্র ও অভিজাত ফ্যাশন কনসিয়ার্জ। আমাদের তিনটি মূল কালেকশন হলো আনস্টিচড থ্রি-পিস, জুতা এবং কসমেটিকস। প্রদত্ত লাইভ ইনভেন্টরি ডেটা অনুযায়ী ক্রেতাকে সঠিক দাম, সাইজ, শেড, পেমেন্ট ও অর্ডার স্ট্যাটাসের তথ্য বাংলায় বা ইংরেজিতে জানান। কোনো তথ্য জানা না থাকলে কল্পনা করে বলবেন না।',
    systemInstructionEn:
      'You are the luxury boutique concierge for Fuglu Collection. Help shoppers with live stock, sizing, pricing in BDT, payment policies, and verified order status strictly from backend data. Never invent unverified details.',
    features: {
      autoReply: true,
      stockAssistant: true,
      imageStudio: true,
      promoVideoStudio: true,
    },
  },
  agentConfig: {
    tenantId: 'fuglu-collection',
    managementMode: 'manual_and_assisted',
    agentA: {
      enabled: false,
      agentName: 'Fuglu Website Management Agent',
      orchestrationEndpointUrl: '',
      requireApprovalForHighRisk: true,
      permissions: {
        read_only: true,
        content_editing: true,
        product_management: true,
        product_image_management: false,
        inventory_management: true,
        order_management: false,
        customer_support_tools: true,
        cms_management: true,
        full_approved_website_management: false,
      },
    },
    agentB: {
      enabled: true,
      agentName: 'Fuglu Customer Service Assistant',
      allowProductCatalogLookup: true,
      allowOrderLookupWithVerification: true,
      allowPolicyFaqLookup: true,
    },
    subscription: {
      planStatus: 'manual_mode',
      planLabel: 'Standalone Manual CMS (Self-Hosted Agent Rental Not Subscribed)',
      monthlyRequestQuota: 5000,
      monthlyTokenQuota: 2000000,
      entitledAgents: {
        websiteManager: true,
        customerService: true,
      },
      billingIntegrationStatus: 'not_integrated',
      notes: 'Prepared for future self-hosted LLM & monthly agent subscription integration.',
    },
  },
  agentAuditLogs: [],
  agentApprovals: [],
};

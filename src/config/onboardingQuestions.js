const option = (value, label) => ({ value, label });

export const SHARED_ONBOARDING_QUESTIONS = Object.freeze([
  {
    key: 'primaryGoal',
    label: 'What do you most want OrderFlow AI to help with first?',
    hint: 'This sets your first dashboard focus.',
    options: [
      option('grow_sales', 'Grow sales'),
      option('reduce_manual_work', 'Reduce manual work'),
      option('know_numbers', 'Understand my numbers'),
      option('serve_more_customers', 'Serve more customers'),
      option('control_stock', 'Control stock better'),
    ],
  },
  {
    key: 'mainPainPoint',
    label: 'What costs you the most time or money today?',
    hint: 'We use this to recommend the workflow to fix first.',
    options: [
      option('slow_response', 'Slow replies to customers'),
      option('stockouts', 'Running out or overstocking'),
      option('unpaid_orders', 'Chasing unpaid orders'),
      option('poor_visibility', 'Not knowing what is happening'),
      option('manual_notes', 'Too many manual notes'),
    ],
  },
  {
    key: 'customerVolume',
    label: 'How many customers do you serve in a month?',
    options: [
      option('under_50', 'Under 50'),
      option('50_to_200', '50 to 200'),
      option('200_to_1000', '200 to 1,000'),
      option('over_1000', 'More than 1,000'),
    ],
  },
  {
    key: 'teamSize',
    label: 'How many people run the business with you?',
    options: [
      option('solo', 'Just me'),
      option('small_team', '2 to 5 people'),
      option('growing_team', '6 to 20 people'),
      option('multi_branch', 'Multiple branches'),
    ],
  },
  {
    key: 'primaryChannel',
    label: 'Where do most of your customer conversations happen?',
    hint: 'This decides which channel setup we recommend first.',
    options: [
      option('whatsapp', 'WhatsApp'),
      option('physical_shop', 'At my shop or counter'),
      option('social_media', 'Social media'),
      option('phone', 'Phone calls'),
      option('online_store', 'My online store'),
    ],
  },
]);

export const ONBOARDING_QUESTIONS_BY_TYPE = Object.freeze({
  retail: Object.freeze([
    {
      key: 'stockModel',
      label: 'What kind of products do you sell most?',
      options: [
        option('fast_moving', 'Fast-moving everyday goods'),
        option('fashion', 'Fashion or seasonal items'),
        option('mixed', 'A mix of both'),
      ],
    },
    {
      key: 'storefrontPriority',
      label: 'Do you want a public page where customers can browse and order?',
      options: [
        option('yes', 'Yes, show it first'),
        option('not_yet', 'Not yet'),
        option('unsure', 'Help me decide later'),
      ],
    },
  ]),
  wholesale: Object.freeze([
    {
      key: 'pricingModel',
      label: 'How do you set prices for bulk buyers?',
      options: [
        option('fixed', 'Fixed price list'),
        option('negotiable', 'Negotiated per order'),
        option('contract', 'Contract prices'),
      ],
    },
    {
      key: 'quoteFrequency',
      label: 'How often do you send bulk quotes?',
      options: [
        option('daily', 'Daily'),
        option('weekly', 'Weekly'),
        option('monthly', 'Monthly'),
      ],
    },
  ]),
  distribution: Object.freeze([
    {
      key: 'supplierCount',
      label: 'How many suppliers do you buy from?',
      options: [
        option('one', 'One main supplier'),
        option('few', 'A few suppliers'),
        option('many', 'Many suppliers'),
      ],
    },
    {
      key: 'deliveryModel',
      label: 'How do goods usually reach your customers?',
      options: [
        option('pickup', 'Customers collect'),
        option('own_delivery', 'My own delivery team'),
        option('third_party', 'Third-party delivery'),
      ],
    },
  ]),
  service: Object.freeze([
    {
      key: 'serviceCategory',
      label: 'What kind of service do you provide?',
      hint: 'A clinic gets appointment workflows; a shopkeeper gets product workflows.',
      options: [
        option('clinic', 'Clinic or healthcare'),
        option('salon', 'Salon or grooming'),
        option('repair', 'Repair or maintenance'),
        option('professional', 'Professional consulting'),
        option('other', 'Another service'),
      ],
    },
    {
      key: 'bookingLoad',
      label: 'How busy is your appointment book?',
      options: [
        option('few_per_day', 'A few per day'),
        option('many_per_day', 'Many per day'),
        option('weekly', 'Mostly weekly'),
        option('seasonal', 'Seasonal'),
      ],
    },
    {
      key: 'noShowConcern',
      label: 'Are missed appointments a problem?',
      options: [
        option('yes', 'Yes, often'),
        option('sometimes', 'Sometimes'),
        option('no', 'Not really'),
      ],
    },
  ]),
});

export function getOnboardingQuestions(businessType) {
  return [
    ...SHARED_ONBOARDING_QUESTIONS,
    ...(ONBOARDING_QUESTIONS_BY_TYPE[businessType] ?? []),
  ];
}

const TYPE_FOCUS = Object.freeze({
  retail: {
    key: 'type-retail',
    to: '/products',
    label: 'Build your product catalogue',
    description: 'Retail works best when products, photos and stock are live first.',
    icon: 'Package',
    module: 'products',
  },
  wholesale: {
    key: 'type-wholesale',
    to: '/wholesale',
    label: 'Set your bulk price rules',
    description: 'Wholesale margin lives in repeatable volume pricing and quotes.',
    icon: 'BadgePercent',
    module: 'wholesale_pricing',
  },
  distribution: {
    key: 'type-distribution',
    to: '/distribution',
    label: 'Connect suppliers to stock',
    description: 'Distribution works best when purchase orders feed inventory.',
    icon: 'Truck',
    module: 'supplier_orders',
  },
  service: {
    key: 'type-service',
    to: '/bookings',
    label: 'Put your booking page to work',
    description: 'Service businesses grow when appointments and confirmations run cleanly.',
    icon: 'CalendarDays',
    module: 'bookings',
  },
});

const GOAL_FOCUS = Object.freeze({
  grow_sales: {
    key: 'goal-grow-sales',
    to: '/store',
    label: 'Open your customer page',
    description: 'Make it easy for buyers to find you and place orders.',
    icon: 'ShoppingCart',
    module: 'storefront',
  },
  reduce_manual_work: {
    key: 'goal-automation',
    to: '/assistant',
    label: 'Train your assistant on real records',
    description: 'Use verified catalogue, orders and policies instead of manual notes.',
    icon: 'Sparkles',
    module: 'ai_assistant',
  },
  know_numbers: {
    key: 'goal-numbers',
    to: '/reports',
    label: 'Review your reports',
    description: 'Decide from live sales, stock and customer records.',
    icon: 'Sparkles',
    module: 'reports',
  },
  serve_more_customers: {
    key: 'goal-serve-more',
    to: '/inbox',
    label: 'Organise customer conversations',
    description: 'Capture inquiries so nothing is lost between channels.',
    icon: 'Inbox',
    module: 'inbox',
  },
  control_stock: {
    key: 'goal-stock',
    to: '/inventory',
    label: 'Tighten inventory control',
    description: 'Track movements before stock affects sales.',
    icon: 'Boxes',
    module: 'inventory',
  },
});

const PAIN_FOCUS = Object.freeze({
  slow_response: {
    key: 'pain-slow-response',
    to: '/channels',
    label: 'Connect your fastest channel',
    description: 'WhatsApp replies are faster when the assistant can read live records.',
    icon: 'Inbox',
    module: 'channels',
  },
  stockouts: {
    key: 'pain-stockouts',
    to: '/inventory',
    label: 'Set reorder discipline',
    description: 'Start with the items customers ask for most.',
    icon: 'Boxes',
    module: 'inventory',
  },
  unpaid_orders: {
    key: 'pain-unpaid',
    to: '/payments',
    label: 'Track payment requests',
    description: 'Record promises to pay and verify before marking anything paid.',
    icon: 'CreditCard',
    module: 'payments',
  },
  poor_visibility: {
    key: 'pain-visibility',
    to: '/reports',
    label: 'Check your numbers weekly',
    description: 'Use reports to find the real bottleneck instead of guessing.',
    icon: 'Sparkles',
    module: 'reports',
  },
  manual_notes: {
    key: 'pain-manual',
    to: '/assistant',
    label: 'Replace notes with verified tools',
    description: 'Assistant answers come from records, not memory.',
    icon: 'Sparkles',
    module: 'ai_assistant',
  },
});

const CHANNEL_FOCUS = Object.freeze({
  whatsapp: {
    key: 'channel-whatsapp',
    to: '/channels',
    label: 'Finish WhatsApp setup',
    description: 'Your customers are already there. Connect the channel before promoting it.',
    icon: 'Inbox',
    module: 'channels',
  },
  physical_shop: {
    key: 'channel-shop',
    to: '/customers',
    label: 'Capture walk-in customers',
    description: 'Turn repeat walk-ins into traceable customer records.',
    icon: 'Users',
    module: 'customers',
  },
  social_media: {
    key: 'channel-social',
    to: '/store',
    label: 'Give social buyers a direct path',
    description: 'Send buyers to one reliable page instead of scattered DMs.',
    icon: 'ShoppingCart',
    module: 'storefront',
  },
  online_store: {
    key: 'channel-online',
    to: '/store',
    label: 'Tune your online store',
    description: 'Check product photos, prices and stock before driving traffic.',
    icon: 'ShoppingCart',
    module: 'storefront',
  },
});

const SCALE_FOCUS = Object.freeze({
  multi_branch: {
    key: 'scale-branches',
    to: '/team',
    label: 'Set up your team structure',
    description: 'Multiple locations need clear ownership and access.',
    icon: 'Users',
    module: 'team',
  },
  over_1000: {
    key: 'scale-volume',
    to: '/inventory',
    label: 'Protect your highest-volume items',
    description: 'At this volume, stock discipline protects the most revenue.',
    icon: 'Boxes',
    module: 'inventory',
  },
});

export function getFocusRecommendations({ businessType, answers = {} }) {
  const recommendations = [];

  const add = (recommendation) => {
    if (!recommendation) return;
    if (recommendations.some((item) => item.key === recommendation.key)) return;
    recommendations.push(recommendation);
  };

  add(TYPE_FOCUS[businessType]);
  add(PAIN_FOCUS[answers.mainPainPoint]);
  add(GOAL_FOCUS[answers.primaryGoal]);
  add(CHANNEL_FOCUS[answers.primaryChannel]);
  add(SCALE_FOCUS[answers.teamSize]);
  add(SCALE_FOCUS[answers.customerVolume]);

  return recommendations.filter(Boolean).slice(0, 4);
}

export function getAnswerLabel(question, value) {
  if (!question || !value) return '';
  const selected = question.options.find((item) => item.value === value);
  return selected?.label ?? value;
}

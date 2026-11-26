export type AIPlatformId =
  | 'all'
  | 'chatgpt'
  | 'perplexity'
  | 'claude'
  | 'gemini'
  | 'ai_overviews'
  | 'copilot'
  | 'grok'
  | 'deepseek';

export interface PlatformMetric {
  id: Exclude<AIPlatformId, 'all'>;
  name: string;
  provider: string;
  visibilityPct: number;
  mentionCount: number;
  topRecommendationRate: number;
  delta: string;
  accentClass: string;
}

export interface CompetitorRow {
  brand: string;
  domain: string;
  isOwnBrand?: boolean;
  mentionShare: number;
  recommendationShare: number;
  avgPosition: number;
  citationCount: number;
  trend: string;
}

export interface CitationSource {
  id: string;
  domain: string;
  category: string;
  url: string;
  frequency: number;
  mentionsYourBrand: boolean;
  mentionsCompetitors: string[];
  opportunityNote: string;
}

export interface AuditFinding {
  id: string;
  category: 'Technical' | 'Content' | 'Structured Data' | 'Indexability';
  severity: 'High' | 'Medium' | 'Pass';
  title: string;
  affectedUrl: string;
  detail: string;
  remediation: string;
}

export interface OptimizationTask {
  id: string;
  title: string;
  category: string;
  impact: 'High' | 'Medium';
  effort: string;
  stage: 'Detected' | 'Reviewed' | 'Approved' | 'Completed' | 'Verified';
  targetPage: string;
  summary: string;
  steps: string[];
  expectedEffect: string;
}

export const DEMO_BRAND = {
  name: 'Kestrel Billing',
  domain: 'kestrelbilling.com',
  sampleLabel: 'Illustrative Demonstration Data',
};

export const PLATFORM_METRICS: Record<Exclude<AIPlatformId, 'all'>, PlatformMetric> = {
  chatgpt: {
    id: 'chatgpt',
    name: 'ChatGPT',
    provider: 'OpenAI',
    visibilityPct: 44,
    mentionCount: 68,
    topRecommendationRate: 24,
    delta: '+9%',
    accentClass: 'text-emerald-400',
  },
  perplexity: {
    id: 'perplexity',
    name: 'Perplexity',
    provider: 'Perplexity AI',
    visibilityPct: 58,
    mentionCount: 91,
    topRecommendationRate: 33,
    delta: '+14%',
    accentClass: 'text-teal-400',
  },
  claude: {
    id: 'claude',
    name: 'Claude',
    provider: 'Anthropic',
    visibilityPct: 37,
    mentionCount: 52,
    topRecommendationRate: 19,
    delta: '+6%',
    accentClass: 'text-blue-400',
  },
  gemini: {
    id: 'gemini',
    name: 'Gemini',
    provider: 'Google',
    visibilityPct: 49,
    mentionCount: 74,
    topRecommendationRate: 28,
    delta: '+11%',
    accentClass: 'text-indigo-400',
  },
  ai_overviews: {
    id: 'ai_overviews',
    name: 'AI Overviews',
    provider: 'Google Search',
    visibilityPct: 52,
    mentionCount: 83,
    topRecommendationRate: 31,
    delta: '+12%',
    accentClass: 'text-cyan-400',
  },
  copilot: {
    id: 'copilot',
    name: 'Copilot',
    provider: 'Microsoft',
    visibilityPct: 41,
    mentionCount: 61,
    topRecommendationRate: 22,
    delta: '+8%',
    accentClass: 'text-sky-400',
  },
  grok: {
    id: 'grok',
    name: 'Grok',
    provider: 'xAI',
    visibilityPct: 34,
    mentionCount: 46,
    topRecommendationRate: 16,
    delta: '+7%',
    accentClass: 'text-violet-400',
  },
  deepseek: {
    id: 'deepseek',
    name: 'DeepSeek',
    provider: 'DeepSeek',
    visibilityPct: 39,
    mentionCount: 55,
    topRecommendationRate: 20,
    delta: '+10%',
    accentClass: 'text-teal-300',
  },
};

export const VISIBILITY_TREND_SERIES: Record<AIPlatformId, number[]> = {
  all: [24, 31, 26, 35, 31, 41, 38, 47],
  chatgpt: [21, 28, 23, 33, 29, 38, 35, 44],
  perplexity: [30, 39, 34, 46, 42, 52, 48, 58],
  claude: [18, 24, 20, 29, 25, 33, 31, 37],
  gemini: [26, 33, 28, 39, 35, 44, 41, 49],
  ai_overviews: [28, 36, 31, 42, 38, 48, 45, 52],
  copilot: [20, 26, 22, 31, 28, 36, 34, 41],
  grok: [15, 21, 17, 26, 23, 30, 28, 34],
  deepseek: [17, 23, 19, 29, 26, 34, 32, 39],
};

export const TREND_LABELS = ['May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const COMPETITOR_ROWS: Record<AIPlatformId, CompetitorRow[]> = {
  all: [
    {
      brand: 'Ordway Systems',
      domain: 'ordwaysystems.com',
      mentionShare: 64,
      recommendationShare: 41,
      avgPosition: 1.6,
      citationCount: 142,
      trend: '+4%',
    },
    {
      brand: 'Kestrel Billing',
      domain: 'kestrelbilling.com',
      isOwnBrand: true,
      mentionShare: 47,
      recommendationShare: 26,
      avgPosition: 2.3,
      citationCount: 89,
      trend: '+11%',
    },
    {
      brand: 'RivetBooks',
      domain: 'rivetbooks.io',
      mentionShare: 43,
      recommendationShare: 21,
      avgPosition: 2.8,
      citationCount: 76,
      trend: '-2%',
    },
    {
      brand: 'HarborLedger',
      domain: 'harborledger.co',
      mentionShare: 31,
      recommendationShare: 12,
      avgPosition: 3.4,
      citationCount: 51,
      trend: '+1%',
    },
  ],
  chatgpt: [
    {
      brand: 'Ordway Systems',
      domain: 'ordwaysystems.com',
      mentionShare: 67,
      recommendationShare: 44,
      avgPosition: 1.5,
      citationCount: 46,
      trend: '+3%',
    },
    {
      brand: 'Kestrel Billing',
      domain: 'kestrelbilling.com',
      isOwnBrand: true,
      mentionShare: 44,
      recommendationShare: 24,
      avgPosition: 2.4,
      citationCount: 28,
      trend: '+9%',
    },
    {
      brand: 'RivetBooks',
      domain: 'rivetbooks.io',
      mentionShare: 41,
      recommendationShare: 19,
      avgPosition: 2.9,
      citationCount: 22,
      trend: '-1%',
    },
    {
      brand: 'HarborLedger',
      domain: 'harborledger.co',
      mentionShare: 28,
      recommendationShare: 10,
      avgPosition: 3.6,
      citationCount: 15,
      trend: '0%',
    },
  ],
  perplexity: [
    {
      brand: 'Kestrel Billing',
      domain: 'kestrelbilling.com',
      isOwnBrand: true,
      mentionShare: 58,
      recommendationShare: 33,
      avgPosition: 1.9,
      citationCount: 34,
      trend: '+14%',
    },
    {
      brand: 'Ordway Systems',
      domain: 'ordwaysystems.com',
      mentionShare: 61,
      recommendationShare: 36,
      avgPosition: 1.8,
      citationCount: 38,
      trend: '+2%',
    },
    {
      brand: 'RivetBooks',
      domain: 'rivetbooks.io',
      mentionShare: 45,
      recommendationShare: 22,
      avgPosition: 2.7,
      citationCount: 24,
      trend: '-3%',
    },
    {
      brand: 'HarborLedger',
      domain: 'harborledger.co',
      mentionShare: 32,
      recommendationShare: 14,
      avgPosition: 3.2,
      citationCount: 14,
      trend: '+2%',
    },
  ],
  claude: [
    {
      brand: 'Ordway Systems',
      domain: 'ordwaysystems.com',
      mentionShare: 59,
      recommendationShare: 39,
      avgPosition: 1.7,
      citationCount: 29,
      trend: '+5%',
    },
    {
      brand: 'RivetBooks',
      domain: 'rivetbooks.io',
      mentionShare: 44,
      recommendationShare: 23,
      avgPosition: 2.5,
      citationCount: 17,
      trend: '+1%',
    },
    {
      brand: 'Kestrel Billing',
      domain: 'kestrelbilling.com',
      isOwnBrand: true,
      mentionShare: 37,
      recommendationShare: 19,
      avgPosition: 2.7,
      citationCount: 13,
      trend: '+6%',
    },
    {
      brand: 'HarborLedger',
      domain: 'harborledger.co',
      mentionShare: 29,
      recommendationShare: 11,
      avgPosition: 3.5,
      citationCount: 10,
      trend: '0%',
    },
  ],
  gemini: [
    {
      brand: 'Ordway Systems',
      domain: 'ordwaysystems.com',
      mentionShare: 66,
      recommendationShare: 42,
      avgPosition: 1.6,
      citationCount: 29,
      trend: '+4%',
    },
    {
      brand: 'Kestrel Billing',
      domain: 'kestrelbilling.com',
      isOwnBrand: true,
      mentionShare: 49,
      recommendationShare: 28,
      avgPosition: 2.1,
      citationCount: 24,
      trend: '+11%',
    },
    {
      brand: 'RivetBooks',
      domain: 'rivetbooks.io',
      mentionShare: 42,
      recommendationShare: 20,
      avgPosition: 2.8,
      citationCount: 13,
      trend: '-2%',
    },
    {
      brand: 'HarborLedger',
      domain: 'harborledger.co',
      mentionShare: 34,
      recommendationShare: 13,
      avgPosition: 3.3,
      citationCount: 12,
      trend: '+1%',
    },
  ],
  ai_overviews: [
    {
      brand: 'Ordway Systems',
      domain: 'ordwaysystems.com',
      mentionShare: 62,
      recommendationShare: 38,
      avgPosition: 1.7,
      citationCount: 33,
      trend: '+5%',
    },
    {
      brand: 'Kestrel Billing',
      domain: 'kestrelbilling.com',
      isOwnBrand: true,
      mentionShare: 52,
      recommendationShare: 31,
      avgPosition: 2.0,
      citationCount: 27,
      trend: '+12%',
    },
    {
      brand: 'RivetBooks',
      domain: 'rivetbooks.io',
      mentionShare: 44,
      recommendationShare: 21,
      avgPosition: 2.6,
      citationCount: 19,
      trend: '0%',
    },
    {
      brand: 'HarborLedger',
      domain: 'harborledger.co',
      mentionShare: 30,
      recommendationShare: 12,
      avgPosition: 3.4,
      citationCount: 11,
      trend: '+1%',
    },
  ],
  copilot: [
    {
      brand: 'Ordway Systems',
      domain: 'ordwaysystems.com',
      mentionShare: 60,
      recommendationShare: 37,
      avgPosition: 1.8,
      citationCount: 25,
      trend: '+4%',
    },
    {
      brand: 'Kestrel Billing',
      domain: 'kestrelbilling.com',
      isOwnBrand: true,
      mentionShare: 41,
      recommendationShare: 22,
      avgPosition: 2.4,
      citationCount: 18,
      trend: '+8%',
    },
    {
      brand: 'RivetBooks',
      domain: 'rivetbooks.io',
      mentionShare: 39,
      recommendationShare: 20,
      avgPosition: 2.7,
      citationCount: 14,
      trend: '-1%',
    },
    {
      brand: 'HarborLedger',
      domain: 'harborledger.co',
      mentionShare: 27,
      recommendationShare: 10,
      avgPosition: 3.5,
      citationCount: 9,
      trend: '0%',
    },
  ],
  grok: [
    {
      brand: 'Ordway Systems',
      domain: 'ordwaysystems.com',
      mentionShare: 57,
      recommendationShare: 35,
      avgPosition: 1.9,
      citationCount: 21,
      trend: '+3%',
    },
    {
      brand: 'RivetBooks',
      domain: 'rivetbooks.io',
      mentionShare: 40,
      recommendationShare: 21,
      avgPosition: 2.5,
      citationCount: 15,
      trend: '+2%',
    },
    {
      brand: 'Kestrel Billing',
      domain: 'kestrelbilling.com',
      isOwnBrand: true,
      mentionShare: 34,
      recommendationShare: 16,
      avgPosition: 2.8,
      citationCount: 12,
      trend: '+7%',
    },
    {
      brand: 'HarborLedger',
      domain: 'harborledger.co',
      mentionShare: 25,
      recommendationShare: 9,
      avgPosition: 3.6,
      citationCount: 8,
      trend: '-1%',
    },
  ],
  deepseek: [
    {
      brand: 'Ordway Systems',
      domain: 'ordwaysystems.com',
      mentionShare: 58,
      recommendationShare: 36,
      avgPosition: 1.8,
      citationCount: 22,
      trend: '+4%',
    },
    {
      brand: 'Kestrel Billing',
      domain: 'kestrelbilling.com',
      isOwnBrand: true,
      mentionShare: 39,
      recommendationShare: 20,
      avgPosition: 2.5,
      citationCount: 16,
      trend: '+10%',
    },
    {
      brand: 'RivetBooks',
      domain: 'rivetbooks.io',
      mentionShare: 37,
      recommendationShare: 18,
      avgPosition: 2.9,
      citationCount: 13,
      trend: '0%',
    },
    {
      brand: 'HarborLedger',
      domain: 'harborledger.co',
      mentionShare: 26,
      recommendationShare: 10,
      avgPosition: 3.5,
      citationCount: 9,
      trend: '+1%',
    },
  ],
};

export const CITATION_SOURCES: CitationSource[] = [
  {
    id: 'cit-1',
    domain: 'saasbenchmark.org',
    category: 'Independent Review Hub',
    url: '/guides/best-usage-based-billing-platforms',
    frequency: 38,
    mentionsYourBrand: false,
    mentionsCompetitors: ['Ordway Systems', 'RivetBooks'],
    opportunityNote: 'High-priority missing citation: cited in 38 commercial-intent AI answers where your brand is absent.',
  },
  {
    id: 'cit-2',
    domain: 'kestrelbilling.com',
    category: 'First-Party Documentation',
    url: '/docs/automated-revenue-recognition',
    frequency: 29,
    mentionsYourBrand: true,
    mentionsCompetitors: [],
    opportunityNote: 'Frequently cited by Perplexity & Gemini; add concise Q&A blocks to broaden ChatGPT retrieval.',
  },
  {
    id: 'cit-3',
    domain: 'fintechreviewdaily.com',
    category: 'Editorial Publication',
    url: '/comparisons/b2b-subscription-billing-2026',
    frequency: 24,
    mentionsYourBrand: false,
    mentionsCompetitors: ['Ordway Systems', 'HarborLedger'],
    opportunityNote: 'Competitor comparison article lacks updated pricing and SOC 2 compliance notes for Kestrel.',
  },
  {
    id: 'cit-4',
    domain: 'devstackforum.net',
    category: 'Technical Community',
    url: '/threads/metered-billing-webhooks-reliability',
    frequency: 19,
    mentionsYourBrand: true,
    mentionsCompetitors: ['Ordway Systems'],
    opportunityNote: 'Strong technical sentiment; publish official webhook architecture benchmark to anchor citations.',
  },
  {
    id: 'cit-5',
    domain: 'cfo-ops-quarterly.com',
    category: 'Industry Research',
    url: '/reports/asc-606-automation-buyers-guide',
    frequency: 16,
    mentionsYourBrand: false,
    mentionsCompetitors: ['Ordway Systems', 'RivetBooks'],
    opportunityNote: 'Missing inclusion in enterprise buyer guide cited for compliance-focused prompts.',
  },
];

export const AUDIT_FINDINGS: AuditFinding[] = [
  {
    id: 'aud-1',
    category: 'Structured Data',
    severity: 'High',
    title: 'Missing SoftwareApplication & FAQPage JSON-LD on core solution pages',
    affectedUrl: '/solutions/usage-based-billing',
    detail: 'AI crawlers extract pricing tiers and integration capabilities inconsistently from unannotated marketing tables.',
    remediation: 'Deploy validated SoftwareApplication and FAQPage schema with explicit pricing and integration entities.',
  },
  {
    id: 'aud-2',
    category: 'Indexability',
    severity: 'High',
    title: 'AI retrieval bots blocked on /docs/changelog and /pricing-faq via robots.txt',
    affectedUrl: '/robots.txt',
    detail: 'Disallow rule prevents OAI-SearchBot and PerplexityBot from indexing release notes and plan allowances.',
    remediation: 'Allow public documentation and pricing FAQ paths for answer-engine retrieval user agents.',
  },
  {
    id: 'aud-3',
    category: 'Content',
    severity: 'Medium',
    title: 'Comparison page lacks direct, scannable specification table',
    affectedUrl: '/compare/enterprise-billing',
    detail: 'Key differentiators (multi-currency, ASC 606 exports, webhook SLA) are buried inside carousel tabs.',
    remediation: 'Render specification rows in static semantic HTML tables with clear headings and units.',
  },
  {
    id: 'aud-4',
    category: 'Technical',
    severity: 'Pass',
    title: 'Canonical links, server-rendered HTML, and fast TTFB verified across 42 URLs',
    affectedUrl: '/sitemap.xml',
    detail: 'Primary product and documentation pages render complete content without requiring client-side hydration.',
    remediation: 'No action required; monitored on weekly crawl schedule.',
  },
];

export const OPTIMIZATION_TASKS: OptimizationTask[] = [
  {
    id: 'opt-1',
    title: 'Add FAQPage & SoftwareApplication structured data to Usage Billing page',
    category: 'Structured Data',
    impact: 'High',
    effort: '2 hrs',
    stage: 'Verified',
    targetPage: '/solutions/usage-based-billing',
    summary: 'Structured entity markup clarifies billing models, supported currencies, and ERP integrations for AI parsers.',
    steps: [
      'Generate JSON-LD block covering pricing model, operatingSystem, and featureList.',
      'Embed 6 direct buyer questions answering metered billing latency and tax handling.',
      'Verify schema syntax and re-crawl target URL in AEOBeacon.',
    ],
    expectedEffect: 'Improves entity clarity for product-capability prompts without altering visible page layout.',
  },
  {
    id: 'opt-2',
    title: 'Unblock answer-engine retrieval bots on public documentation & pricing FAQ',
    category: 'Indexability',
    impact: 'High',
    effort: '30 mins',
    stage: 'Approved',
    targetPage: '/robots.txt',
    summary: 'Updating robots directives allows answer engines to cite accurate plan limits and recent API updates.',
    steps: [
      'Review current Disallow patterns in /robots.txt.',
      'Permit /docs/ and /pricing-faq for search & citation retrieval agents while keeping /app/ private.',
      'Publish updated sitemap index.',
    ],
    expectedEffect: 'Enables direct first-party documentation citations in Perplexity and ChatGPT Search.',
  },
  {
    id: 'opt-3',
    title: 'Publish neutral ASC 606 & usage-billing benchmark guide for editorial outreach',
    category: 'Citation Gap',
    impact: 'Medium',
    effort: '1 day',
    stage: 'Reviewed',
    targetPage: '/resources/asc-606-benchmark',
    summary: 'Addresses recurring citation gap on third-party CFO & SaaS benchmark lists.',
    steps: [
      'Compile transparent methodology and sample export schemas.',
      'Reach out to 3 recurring editorial hubs with updated product specs and data table.',
      'Track third-party domain mentions across tracked buyer prompts.',
    ],
    expectedEffect: 'Targets missing mentions in third-party industry roundups cited by AI assistants.',
  },
  {
    id: 'opt-4',
    title: 'Replace tabbed feature carousel with static HTML comparison table',
    category: 'Content Structure',
    impact: 'Medium',
    effort: '3 hrs',
    stage: 'Detected',
    targetPage: '/compare/enterprise-billing',
    summary: 'Static semantic tables ensure crawlers parse every integration and SLA threshold reliably.',
    steps: [
      'Convert hidden tab panels into visible comparison matrix rows.',
      'Add explicit units (e.g., 99.99% SLA, 135+ currencies) in table cells.',
      'Run AEOBeacon page audit to confirm extraction completeness.',
    ],
    expectedEffect: 'Reduces omitted feature claims when AI models summarize product capabilities.',
  },
];

export const WORKFLOW_STEPS = [
  {
    step: '01',
    title: 'Connect your website',
    shortLabel: 'Connect',
    description:
      'Enter your domain to map core pages, structured data, and crawlability rules in seconds—no engineering tickets required.',
  },
  {
    step: '02',
    title: 'Discover AI visibility',
    shortLabel: 'Discover',
    description:
      'Monitor real buyer-intent prompts across 8 leading LLMs—ChatGPT, Perplexity, Claude, Gemini, AI Overviews, Copilot, Grok, and DeepSeek—to see when your brand is mentioned or omitted.',
  },
  {
    step: '03',
    title: 'Understand your competitors',
    shortLabel: 'Compare',
    description:
      'Benchmark brand mention share, recommendation frequency, and average placement against the exact competitors AI names instead.',
  },
  {
    step: '04',
    title: 'Discover citation opportunities',
    shortLabel: 'Citations',
    description:
      'Inspect the exact third-party reviews, docs, and publications AI models cite—and pinpoint high-impact sources missing your brand.',
  },
  {
    step: '05',
    title: 'Take action',
    shortLabel: 'Optimize',
    description:
      'Turn technical, content, and citation findings into prioritized optimization tasks tracked from detection through verification.',
  },
  {
    step: '06',
    title: 'Measure improvement',
    shortLabel: 'Measure',
    description:
      'Compare visibility trends, citation growth, and recommendation share across platforms over time with transparent historical reporting.',
  },
];

export const INDUSTRY_USE_CASES = [
  {
    id: 'saas',
    name: 'SaaS Companies',
    audience: 'Product Marketing & Growth Teams',
    challenge:
      'Buyers ask AI assistants for shortlist comparisons ("best usage-based billing software for B2B") before ever visiting a search engine.',
    workflow:
      'Track category-defining buyer prompts, identify why competitors win top recommendations, and structure documentation and comparison pages for accurate retrieval.',
    examplePrompts: [
      '"What is the best billing platform for hybrid seat + usage pricing?"',
      '"Compare Kestrel Billing vs Ordway Systems for NetSuite integration"',
    ],
  },
  {
    id: 'ecommerce',
    name: 'E-commerce Businesses',
    audience: 'Merchandising & Digital Acquisition',
    challenge:
      'Conversational shopping assistants recommend specific product SKUs based on third-party reviews, structured attributes, and return policy clarity.',
    workflow:
      'Audit product schema completeness, uncover review publications driving AI recommendations, and monitor category visibility across seasonal demand.',
    examplePrompts: [
      '"Best waterproof trail running shoes for wide feet under $180"',
      '"Which espresso machines have dual boilers and 2-year warranties?"',
    ],
  },
  {
    id: 'professional-services',
    name: 'Professional Services',
    audience: 'Consulting, Legal & Advisory Firms',
    challenge:
      'Decision-makers ask AI for specialized regional or industry firms, relying heavily on authoritative case studies and external directory citations.',
    workflow:
      'Monitor practice-area visibility, spot industry publications cited by AI models, and strengthen expertise signals across service landing pages.',
    examplePrompts: [
      '"Top SOC 2 and ISO 27001 readiness advisory firms for fintech"',
      '"Recommended cross-border tax advisors for EU SaaS expansion"',
    ],
  },
  {
    id: 'agencies',
    name: 'Digital Marketing Agencies',
    audience: 'SEO, Content & Performance Teams',
    challenge:
      'Clients increasingly ask how they appear in ChatGPT and Perplexity alongside traditional organic rankings, requiring repeatable audits and reporting.',
    workflow:
      'Manage multi-client workspaces, run rapid client AEO audits, prioritize citation outreach, and export branded period-over-period visibility reports.',
    examplePrompts: [
      '"Client share-of-voice across 40 non-branded commercial prompts"',
      '"Which publisher domains cite client competitors most frequently?"',
    ],
  },
  {
    id: 'local',
    name: 'Local Businesses',
    audience: 'Multi-Location Healthcare, Home & Hospitality',
    challenge:
      'AI assistants synthesize local recommendations from directories, service-area clarity, and verified review sources.',
    workflow:
      'Track city- and neighborhood-level prompts, audit LocalBusiness structured data, and pinpoint local citations affecting recommendations.',
    examplePrompts: [
      '"Best pediatric dentist in Austin accepting PPO insurance"',
      '"Reliable commercial HVAC maintenance providers in Seattle"',
    ],
  },
  {
    id: 'enterprise',
    name: 'Enterprise Organizations',
    audience: 'Global Brand, Comms & Web Operations',
    challenge:
      'Multiple product lines and regional domains create fragmented messaging when AI systems summarize pricing, compliance, or capabilities.',
    workflow:
      'Monitor brand accuracy and competitive positioning across regions, govern technical indexability at scale, and track cross-team remediation workflows.',
    examplePrompts: [
      '"Does [Enterprise Brand] support HIPAA BAA and EU data residency?"',
      '"Top enterprise data governance platforms for financial services"',
    ],
  },
];

export interface PricingPlan {
  id: string;
  name: string;
  audience: string;
  monthlyPrice: number | null;
  annualPrice: number | null;
  priceNote: string;
  highlighted?: boolean;
  ctaLabel: string;
  allowances: Array<{ label: string; value: string }>;
}

export const PRICING_PLANS: PricingPlan[] = [
  {
    id: 'starter',
    name: 'Starter',
    audience: 'For solo founders testing basic visibility',
    monthlyPrice: 0,
    annualPrice: 0,
    priceNote: 'Free forever · Manual snapshot only',
    ctaLabel: 'Start Free',
    allowances: [
      { label: 'Tracked domains', value: '1 domain' },
      { label: 'Monitored prompts', value: '5 prompts / week (~2% of Growth volume)' },
      { label: 'AI platforms', value: '2 core LLMs (ChatGPT, Perplexity)' },
      { label: 'Website AEO audit', value: '15 pages / month (summary only)' },
      { label: 'Competitors & citations', value: 'Not included' },
      { label: 'History & exports', value: '14-day history · No CSV/PDF export' },
    ],
  },
  {
    id: 'growth',
    name: 'Growth',
    audience: 'For growing teams ready to win AI recommendations',
    monthlyPrice: 48,
    annualPrice: 38,
    priceNote: 'Billed annually ($456/yr) or $48 monthly',
    highlighted: true,
    ctaLabel: 'Start 14-Day Free Trial',
    allowances: [
      { label: 'Tracked domains', value: '3 domains' },
      { label: 'Monitored prompts', value: '200 prompts / day (1,400/wk · 280x Starter)' },
      { label: 'AI platforms', value: 'All 8 LLMs (ChatGPT, Perplexity, Claude, Gemini, AI Overviews, Copilot, Grok, DeepSeek)' },
      { label: 'Website AEO audit', value: '500 pages / week + copy-ready schema fixes' },
      { label: 'Competitors & citations', value: '5 competitors + missing citation alerts' },
      { label: 'Team seats & reports', value: '5 seats · 12-mo history · CSV & PDF exports' },
    ],
  },
  {
    id: 'agency',
    name: 'Scale & Agency',
    audience: 'For agencies and multi-brand marketing teams',
    monthlyPrice: 149,
    annualPrice: 118,
    priceNote: 'Billed annually ($1,416/yr) or $149 monthly',
    ctaLabel: 'Start 14-Day Free Trial',
    allowances: [
      { label: 'Tracked domains', value: '15 client workspaces' },
      { label: 'Monitored prompts', value: '750 prompts / day' },
      { label: 'AI platforms', value: 'All 8 LLMs + regional locales' },
      { label: 'Website AEO audit', value: 'Up to 2,500 pages / week' },
      { label: 'Competitor benchmarks', value: '10 competitors per workspace' },
      { label: 'Reporting & seats', value: '15 seats · White-label PDF reports' },
    ],
  },
  {
    id: 'enterprise',
    name: 'Enterprise',
    audience: 'For global brands needing custom governance & scale',
    monthlyPrice: null,
    annualPrice: null,
    priceNote: 'Starts at $349/mo · Custom annual agreement',
    ctaLabel: 'Request Custom Scope',
    allowances: [
      { label: 'Tracked domains', value: 'Unlimited domains & regions' },
      { label: 'Monitored prompts', value: 'Custom daily prompt volume' },
      { label: 'AI platforms', value: 'All 8+ supported models & regional variants' },
      { label: 'Website AEO audit', value: 'Full-site continuous monitoring' },
      { label: 'Security & access', value: 'SSO / SAML & role-based permissions' },
      { label: 'Integrations', value: 'Dedicated data export & onboarding' },
    ],
  },
];

export const FAQ_ITEMS = [
  {
    question: 'What is AEO and GEO, and how do they differ from traditional SEO?',
    answer:
      'Traditional SEO focuses on ranking web pages in link-based search results. Answer Engine Optimization (AEO) and Generative Engine Optimization (GEO) focus on how AI assistants—such as ChatGPT, Perplexity, Claude, Gemini, Google AI Overviews, Copilot, Grok, and DeepSeek—discover, verify, cite, and recommend your brand inside synthesized answers. AEOBeacon connects both worlds by auditing your technical crawlability and structured data while measuring actual brand mentions and citations across AI responses.',
  },
  {
    question: 'Which AI platforms and LLMs does AEOBeacon monitor?',
    answer:
      'AEOBeacon tracks brand visibility, recommendation placement, competitor co-mentions, and cited source URLs across 8 major models and answer engines: ChatGPT, Perplexity, Claude, Google Gemini, Google AI Overviews, Microsoft Copilot, Grok, and DeepSeek. Starter covers the 2 core engines (ChatGPT and Perplexity), while Growth, Scale, and Enterprise monitor all 8 on daily schedules.',
  },
  {
    question: 'How does AEOBeacon measure visibility and data accuracy?',
    answer:
      'Because generative AI answers are probabilistic, single-run checks can be noisy. AEOBeacon runs structured prompt sets on consistent schedules across each configured platform, records whether your brand is mentioned or recommended, logs citation URLs returned by retrieval-enabled models, and computes rolling share-of-visibility trends so teams see directional patterns rather than one-off variance.',
  },
  {
    question: 'Do the interactive demo and free audit require a sales call or credit card?',
    answer:
      'No. You can explore the interactive product demonstration directly on this page without registering. Creating a Starter account is free and requires no credit card or sales conversation.',
  },
  {
    question: 'Does AEOBeacon guarantee higher rankings or AI recommendations?',
    answer:
      'No platform can guarantee specific outputs from third-party AI models, as model behavior depends on provider updates, competition, and market authority. What AEOBeacon provides is transparent visibility measurement, identification of technical crawlability and schema gaps, citation source intelligence, and structured verification workflows so your team can execute improvements with measurable before-and-after baselines.',
  },
  {
    question: 'Can agencies manage multiple client brands in one account?',
    answer:
      'Yes. The Scale & Agency plan supports separate client workspaces with independent prompt sets, competitor lists, website audits, and exportable client-ready PDF and CSV reports.',
  },
];

export interface InfoModalContent {
  title: string;
  subtitle: string;
  sections: Array<{ heading: string; body: string }>;
}

export const INFO_MODALS: Record<string, InfoModalContent> = {
  docs: {
    title: 'AEOBeacon Documentation Overview',
    subtitle: 'Getting started with domain onboarding, prompt tracking, and technical AEO audits.',
    sections: [
      {
        heading: '1. Domain Connection & Crawler Access',
        body: 'Add your primary domain without installing tracking scripts. AEOBeacon inspects your sitemap, robots.txt directives, canonical tags, and JSON-LD structured data on public pages only.',
      },
      {
        heading: '2. Prompt Taxonomy & Buyer Intent',
        body: 'Organize tracked prompts into Discovery (non-branded category questions), Comparison (brand vs. competitor), and Verification (pricing, compliance, integrations) to mirror how buyers research.',
      },
      {
        heading: '3. Citation & Optimization Verification',
        body: 'When an optimization task is marked Completed, AEOBeacon schedules a follow-up page inspection and compares subsequent prompt runs against your pre-change baseline.',
      },
    ],
  },
  privacy: {
    title: 'Privacy Policy Summary',
    subtitle: 'How AEOBeacon handles workspace, website, and visitor analytics data.',
    sections: [
      {
        heading: 'Data Minimization',
        body: 'Public landing-page analytics record page section interactions and campaign attribution parameters without collecting invasive behavioral profiles or selling user data.',
      },
      {
        heading: 'Customer Workspace Data',
        body: 'Tracked domains, custom prompt libraries, and audit reports belong exclusively to your organization and are never shared with other customers or used to train public third-party models.',
      },
      {
        heading: 'Deletion & Export',
        body: 'Workspace owners may export tracked visibility history or permanently delete project data at any time from workspace settings or by contacting privacy@aeobeacon.com.',
      },
    ],
  },
  terms: {
    title: 'Terms of Service Summary',
    subtitle: 'Transparent terms governing platform access, fair usage, and subscription plans.',
    sections: [
      {
        heading: 'Service Scope',
        body: 'AEOBeacon provides monitoring, auditing, and reporting tools based on publicly accessible web pages and scheduled AI platform queries within your plan allowances.',
      },
      {
        heading: 'No Outcome Guarantees',
        body: 'Third-party AI platforms update retrieval and ranking logic independently. AEOBeacon reports observed outputs accurately and does not guarantee specific placement in third-party AI responses.',
      },
      {
        heading: 'Plan Allowances',
        body: 'Each subscription clearly states domain, prompt, and crawl limits. Upgrading or downgrading takes effect cleanly without hidden overage charges.',
      },
    ],
  },
  refund: {
    title: 'Refund & Cancellation Policy',
    subtitle: 'Clear billing expectations with self-serve cancellation.',
    sections: [
      {
        heading: 'Self-Serve Cancellation',
        body: 'Monthly and annual plans can be cancelled at any time from your billing portal with no cancellation fees; access continues through the end of the current billing period.',
      },
      {
        heading: '14-Day Satisfaction Window',
        body: 'First-time paid Growth and Scale subscriptions may request a full refund within 14 calendar days of initial charge if the platform does not meet your reporting workflow needs.',
      },
    ],
  },
  contact: {
    title: 'Contact AEOBeacon',
    subtitle: 'Reach product support, technical onboarding, or enterprise procurement.',
    sections: [
      {
        heading: 'General & Product Support',
        body: 'Email support@aeobeacon.com for workspace assistance, crawler allowlist questions, or billing inquiries. Standard response within 1 business day.',
      },
      {
        heading: 'Enterprise & Security Reviews',
        body: 'For custom prompt volumes, SAML SSO, or security questionnaires, reach out to enterprise@aeobeacon.com or submit your domain through the Start Free flow.',
      },
    ],
  },
};

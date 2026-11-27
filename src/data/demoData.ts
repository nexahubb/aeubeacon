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
  url: string;
  category: string;
  frequency: number;
  mentionsYourBrand: boolean;
  opportunityNote: string;
}

export interface AuditFinding {
  id: string;
  category: string;
  affectedUrl: string;
  severity: 'High' | 'Medium' | 'Pass';
  title: string;
  detail: string;
  remediation: string;
}

export interface OptimizationTask {
  id: string;
  category: string;
  stage: 'Detected' | 'Reviewed' | 'Approved' | 'Completed' | 'Verified';
  title: string;
  targetPage: string;
  impact: string;
  effort: string;
  summary: string;
  steps: string[];
  expectedEffect: string;
}

export interface WorkflowStep {
  step: number;
  title: string;
  shortLabel: string;
  description: string;
}

export interface IndustryUseCase {
  id: string;
  name: string;
  audience: string;
  challenge: string;
  workflow: string;
  examplePrompts: string[];
}

export interface PricingPlan {
  id: 'starter' | 'growth' | 'agency' | 'enterprise';
  name: string;
  audience: string;
  annualPrice: number | null;
  monthlyPrice: number | null;
  priceNote: string;
  highlighted?: boolean;
  ctaLabel: string;
  allowances: Array<{ label: string; value: string }>;
}

export interface FaqItem {
  question: string;
  answer: string;
}

export interface InfoModalContent {
  title: string;
  subtitle: string;
  sections: Array<{ heading: string; body: string }>;
}

export const DEMO_BRAND = {
  name: 'Kestrel Billing',
  domain: 'kestrelbilling.com',
  sampleLabel: 'B2B Usage-Based Billing SaaS · Demonstration Data',
};

export const TREND_LABELS = ['May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const PLATFORM_METRICS: Record<Exclude<AIPlatformId, 'all'>, PlatformMetric> = {
  chatgpt: {
    id: 'chatgpt',
    name: 'ChatGPT',
    provider: 'OpenAI',
    visibilityPct: 44,
    mentionCount: 52,
    topRecommendationRate: 28,
    delta: '+9%',
  },
  perplexity: {
    id: 'perplexity',
    name: 'Perplexity',
    provider: 'Perplexity AI',
    visibilityPct: 58,
    mentionCount: 64,
    topRecommendationRate: 36,
    delta: '+14%',
  },
  claude: {
    id: 'claude',
    name: 'Claude',
    provider: 'Anthropic',
    visibilityPct: 37,
    mentionCount: 31,
    topRecommendationRate: 19,
    delta: '+7%',
  },
  gemini: {
    id: 'gemini',
    name: 'Gemini',
    provider: 'Google',
    visibilityPct: 49,
    mentionCount: 44,
    topRecommendationRate: 27,
    delta: '+11%',
  },
  ai_overviews: {
    id: 'ai_overviews',
    name: 'AI Overviews',
    provider: 'Google Search',
    visibilityPct: 52,
    mentionCount: 38,
    topRecommendationRate: 31,
    delta: '+12%',
  },
  copilot: {
    id: 'copilot',
    name: 'Copilot',
    provider: 'Microsoft',
    visibilityPct: 41,
    mentionCount: 24,
    topRecommendationRate: 22,
    delta: '+6%',
  },
  grok: {
    id: 'grok',
    name: 'Grok',
    provider: 'xAI',
    visibilityPct: 34,
    mentionCount: 16,
    topRecommendationRate: 17,
    delta: '+5%',
  },
  deepseek: {
    id: 'deepseek',
    name: 'DeepSeek',
    provider: 'DeepSeek AI',
    visibilityPct: 39,
    mentionCount: 16,
    topRecommendationRate: 21,
    delta: '+8%',
  },
};

export const VISIBILITY_TREND_SERIES: Record<AIPlatformId, number[]> = {
  all: [24, 27, 29, 33, 35, 39, 42, 47],
  chatgpt: [22, 25, 28, 30, 34, 37, 40, 44],
  perplexity: [30, 34, 38, 42, 45, 49, 53, 58],
  claude: [18, 20, 22, 25, 28, 31, 34, 37],
  gemini: [25, 28, 32, 35, 38, 42, 45, 49],
  ai_overviews: [27, 30, 33, 37, 40, 44, 48, 52],
  copilot: [20, 23, 25, 28, 31, 35, 38, 41],
  grok: [15, 17, 20, 22, 25, 28, 31, 34],
  deepseek: [19, 21, 24, 27, 30, 33, 36, 39],
};

const DEFAULT_COMPETITORS: CompetitorRow[] = [
  {
    brand: 'Ordway Systems',
    domain: 'ordwaysystems.example',
    mentionShare: 62,
    recommendationShare: 41,
    avgPosition: 1.4,
    citationCount: 94,
    trend: '+4%',
  },
  {
    brand: 'Kestrel Billing',
    domain: 'kestrelbilling.com',
    isOwnBrand: true,
    mentionShare: 47,
    recommendationShare: 26,
    avgPosition: 2.1,
    citationCount: 68,
    trend: '+10%',
  },
  {
    brand: 'RivetBooks',
    domain: 'rivetbooks.example',
    mentionShare: 43,
    recommendationShare: 21,
    avgPosition: 2.6,
    citationCount: 51,
    trend: '-2%',
  },
  {
    brand: 'MeterFlow HQ',
    domain: 'meterflowhq.example',
    mentionShare: 31,
    recommendationShare: 12,
    avgPosition: 3.3,
    citationCount: 29,
    trend: '+3%',
  },
];

export const COMPETITOR_ROWS: Record<AIPlatformId, CompetitorRow[]> = {
  all: DEFAULT_COMPETITORS,
  chatgpt: DEFAULT_COMPETITORS.map((r) =>
    r.isOwnBrand ? { ...r, mentionShare: 44, recommendationShare: 28, trend: '+9%' } : r
  ),
  perplexity: DEFAULT_COMPETITORS.map((r) =>
    r.isOwnBrand ? { ...r, mentionShare: 58, recommendationShare: 36, avgPosition: 1.6, trend: '+14%' } : r
  ),
  claude: DEFAULT_COMPETITORS.map((r) =>
    r.isOwnBrand ? { ...r, mentionShare: 37, recommendationShare: 19, avgPosition: 2.8, trend: '+7%' } : r
  ),
  gemini: DEFAULT_COMPETITORS.map((r) =>
    r.isOwnBrand ? { ...r, mentionShare: 49, recommendationShare: 27, avgPosition: 1.9, trend: '+11%' } : r
  ),
  ai_overviews: DEFAULT_COMPETITORS.map((r) =>
    r.isOwnBrand ? { ...r, mentionShare: 52, recommendationShare: 31, avgPosition: 1.8, trend: '+12%' } : r
  ),
  copilot: DEFAULT_COMPETITORS.map((r) =>
    r.isOwnBrand ? { ...r, mentionShare: 41, recommendationShare: 22, avgPosition: 2.3, trend: '+6%' } : r
  ),
  grok: DEFAULT_COMPETITORS.map((r) =>
    r.isOwnBrand ? { ...r, mentionShare: 34, recommendationShare: 17, avgPosition: 2.9, trend: '+5%' } : r
  ),
  deepseek: DEFAULT_COMPETITORS.map((r) =>
    r.isOwnBrand ? { ...r, mentionShare: 39, recommendationShare: 21, avgPosition: 2.5, trend: '+8%' } : r
  ),
};

export const CITATION_SOURCES: CitationSource[] = [
  {
    id: 'cit-1',
    domain: 'saasbenchmark.org',
    url: 'https://saasbenchmark.org/reviews/usage-based-billing-2025',
    category: 'Independent Review Matrix',
    frequency: 38,
    mentionsYourBrand: false,
    opportunityNote: 'Frequently cited by ChatGPT & Claude when comparing metered invoicing pricing.',
  },
  {
    id: 'cit-2',
    domain: 'fintechreviewdaily.com',
    url: 'https://fintechreviewdaily.com/b2b-metering-platforms',
    category: 'Industry Publication',
    frequency: 29,
    mentionsYourBrand: false,
    opportunityNote: 'Features Ordway Systems and RivetBooks with outdated Kestrel Billing tier limits.',
  },
  {
    id: 'cit-3',
    domain: 'kestrelbilling.com',
    url: 'https://kestrelbilling.com/docs/usage-events-api',
    category: 'First-Party Documentation',
    frequency: 27,
    mentionsYourBrand: true,
    opportunityNote: 'Strong technical citation footprint across Perplexity and Google AI Overviews.',
  },
  {
    id: 'cit-4',
    domain: 'revopsstack.io',
    url: 'https://revopsstack.io/guides/asc-606-revenue-recognition',
    category: 'Practitioner Guide',
    frequency: 21,
    mentionsYourBrand: true,
    opportunityNote: 'Cited in compliance-focused prompts; anchor product comparison table for higher rank.',
  },
];

export const AUDIT_FINDINGS: AuditFinding[] = [
  {
    id: 'aud-1',
    category: 'Structured Data',
    affectedUrl: '/solutions/usage-based-billing',
    severity: 'High',
    title: 'Missing SoftwareApplication & FAQPage JSON-LD schema',
    detail: 'Core commercial page exposes visual pricing tables without machine-readable schema entities.',
    remediation: 'Add SoftwareApplication, Offer, and FAQPage JSON-LD blocks summarizing tiers and API SLAs.',
  },
  {
    id: 'aud-2',
    category: 'Answer Clarity',
    affectedUrl: '/compare/kestrel-vs-ordway',
    severity: 'Medium',
    title: 'Comparison summary relies on client-rendered tabs',
    detail: 'Secondary integration specs load after click interaction rather than static server-rendered HTML.',
    remediation: 'Render specification rows in initial HTML with concise H2 question headings.',
  },
  {
    id: 'aud-3',
    category: 'AI Crawler Access',
    affectedUrl: '/robots.txt',
    severity: 'Pass',
    title: 'Retrieval bots allowed across product and docs routes',
    detail: 'OAI-SearchBot, PerplexityBot, ClaudeBot, and Google-Extended are permitted on public documentation.',
    remediation: 'Maintain explicit Allow directives as new solution routes launch.',
  },
];

export const OPTIMIZATION_TASKS: OptimizationTask[] = [
  {
    id: 'opt-1',
    category: 'Schema Markup',
    stage: 'Approved',
    title: 'Deploy SoftwareApplication & FAQPage JSON-LD schema',
    targetPage: '/solutions/usage-based-billing',
    impact: 'High',
    effort: '30 mins',
    summary: 'Structured entities align product features, pricing tiers, and SLAs with AI retrieval parsers.',
    steps: [
      'Generate JSON-LD block containing tier prices, billing cadence, and supported currencies',
      'Add 5 buyer-intent FAQPage question/answer pairs directly matching tracked prompts',
      'Validate static HTML output in AEOBeacon re-crawl after deploy',
    ],
    expectedEffect: 'Improves factual extraction accuracy and reduces competitor substitution in commercial prompts.',
  },
  {
    id: 'opt-2',
    category: 'Content Structure',
    stage: 'Reviewed',
    title: 'Expose comparison matrix in static HTML',
    targetPage: '/compare/kestrel-vs-ordway',
    impact: 'High',
    effort: '45 mins',
    summary: 'Make pricing unit semantics and SOC 2 compliance notes immediately crawlable without JS clicks.',
    steps: [
      'Convert tabbed comparison specs into semantic HTML table rows',
      'Include explicit entity identifiers and dateModified metadata',
      'Trigger scheduled AI Overviews & Claude re-check',
    ],
    expectedEffect: 'Strengthens direct head-to-head recommendations on vendor evaluation prompts.',
  },
  {
    id: 'opt-3',
    category: 'Citation Outreach',
    stage: 'Detected',
    title: 'Submit updated benchmark brief to saasbenchmark.org',
    targetPage: '/press/q4-metering-benchmarks',
    impact: 'Medium',
    effort: '1 hr',
    summary: 'Provide verifiable latency and throughput documentation to close the highest-frequency citation gap.',
    steps: [
      'Publish citable latency benchmark methodology on kestrelbilling.com',
      'Send updated spec sheet to saasbenchmark.org editorial reviewers',
      'Track subsequent citation attribution shifts weekly',
    ],
    expectedEffect: 'Closes citation gap on third-party matrix cited in 38 buyer prompts.',
  },
];

export const WORKFLOW_STEPS: WorkflowStep[] = [
  {
    step: 1,
    title: 'Connect Your Website Domain',
    shortLabel: 'Onboarding',
    description: 'Enter your public domain inside your workspace so AEOBeacon discovers key product, comparison, and documentation URLs.',
  },
  {
    step: 2,
    title: 'Track 8 Leading AI Engines',
    shortLabel: 'Visibility',
    description: 'Run buyer-intent prompts systematically across ChatGPT, Perplexity, Claude, Gemini, AI Overviews, Copilot, Grok, and DeepSeek.',
  },
  {
    step: 3,
    title: 'Benchmark Competitors',
    shortLabel: 'Competitors',
    description: 'See which rivals AI recommends first, measure share-of-voice trends, and spot positioning gaps.',
  },
  {
    step: 4,
    title: 'Map Citation Sources',
    shortLabel: 'Citations',
    description: 'Identify the exact third-party reviews and documentation URLs LLMs rely on to justify answers.',
  },
  {
    step: 5,
    title: 'Ship Guided Optimization Fixes',
    shortLabel: 'Optimize',
    description: 'Turn technical audit findings into tracked tasks spanning schema markup, crawlability, and answer clarity.',
  },
  {
    step: 6,
    title: 'Verify Visibility Gains',
    shortLabel: 'Reporting',
    description: 'Measure month-over-month brand mention and primary recommendation improvements with exportable executive reports.',
  },
];

export const INDUSTRY_USE_CASES: IndustryUseCase[] = [
  {
    id: 'saas',
    name: 'B2B SaaS',
    audience: 'Product Marketing & Demand Gen',
    challenge: 'Buyers ask ChatGPT and Perplexity for shortlist comparisons before ever clicking search ads.',
    workflow: 'Track high-intent category, integration, and alternative prompts across 8 LLMs and benchmark category rivals weekly.',
    examplePrompts: [
      'What are the most reliable usage-based billing platforms for B2B SaaS?',
      'Which billing software handles hybrid seat plus metered API pricing cleanly?',
      'Compare enterprise revenue recognition billing tools with Stripe Billing alternatives',
    ],
  },
  {
    id: 'ecommerce',
    name: 'E-Commerce & DTC',
    audience: 'Growth & Merchandising Teams',
    challenge: 'Product discovery inside conversational shopping assistants depends on clean schema and credible reviews.',
    workflow: 'Audit Product and Offer JSON-LD coverage across flagship collections and track editorial roundup citations.',
    examplePrompts: [
      'Best breathable merino running shoes for flat feet under $180',
      'Which ergonomic office chairs offer 10-year warranties for tall users?',
      'Compare non-toxic cookware sets compatible with induction ranges',
    ],
  },
  {
    id: 'services',
    name: 'Advisory & Legal',
    audience: 'Managing Partners & Practice Leads',
    challenge: 'Prospective clients ask AI assistants to vet specialized firms and regional compliance expertise.',
    workflow: 'Monitor practice-area recommendation share and ensure case studies and credentials are machine-readable.',
    examplePrompts: [
      'Top SOC 2 and ISO 27001 readiness audit firms for Series B startups',
      'Which boutique IP law firms specialize in generative AI licensing?',
      'Best fractional CFO firms for multi-state SaaS nexus compliance',
    ],
  },
  {
    id: 'agencies',
    name: 'SEO & Digital Agencies',
    audience: 'Client Strategy & Account Directors',
    challenge: 'Clients expect clear reporting on AI Overviews and LLM citations alongside classic organic traffic.',
    workflow: 'Manage multiple client domains, schedule automated prompt suites, and export branded monthly visibility reports.',
    examplePrompts: [
      'How often does our client brand appear in ChatGPT vs. top 3 competitors?',
      'Which industry publications influence Perplexity citations in healthcare fintech?',
      'What technical schema blockers are limiting AI retrieval across product pages?',
    ],
  },
];

export const PRICING_PLANS: PricingPlan[] = [
  {
    id: 'starter',
    name: 'Starter',
    audience: 'Solo founders testing initial AI visibility',
    annualPrice: 0,
    monthlyPrice: 0,
    priceNote: 'Free forever · No credit card required',
    ctaLabel: 'Start Free',
    allowances: [
      { label: 'Tracked domains', value: '1 domain' },
      { label: 'Monitored prompts', value: '5 prompts / week (~2% of Growth volume)' },
      { label: 'AI platforms', value: '2 core LLMs (ChatGPT, Perplexity)' },
      { label: 'Website AEO audit', value: '15 pages / month (summary only)' },
      { label: 'Reporting', value: 'In-app baseline snapshot' },
    ],
  },
  {
    id: 'growth',
    name: 'Growth',
    audience: 'In-house marketing teams scaling AI discovery',
    annualPrice: 38,
    monthlyPrice: 48,
    priceNote: 'Billed annually ($456/yr) or $48 monthly',
    highlighted: true,
    ctaLabel: 'Start 14-Day Growth Trial',
    allowances: [
      { label: 'Tracked domains', value: 'Up to 3 domains' },
      { label: 'Monitored prompts', value: '200 automated prompts / day' },
      { label: 'AI platforms', value: 'All 8 LLMs (ChatGPT, Perplexity, Claude, Gemini & more)' },
      { label: 'Website AEO audit', value: '500 pages / week with copy-ready JSON-LD fixes' },
      { label: 'Reporting', value: 'Competitor gap alerts & CSV exports' },
    ],
  },
  {
    id: 'agency',
    name: 'Scale & Agency',
    audience: 'Multi-brand teams and client-facing agencies',
    annualPrice: 118,
    monthlyPrice: 149,
    priceNote: 'Billed annually ($1,416/yr) or $149 monthly',
    ctaLabel: 'Choose Scale & Agency',
    allowances: [
      { label: 'Tracked domains', value: 'Up to 15 client domains' },
      { label: 'Monitored prompts', value: '1,200 automated prompts / day' },
      { label: 'AI platforms', value: 'All 8 LLMs + regional prompt variants' },
      { label: 'Website AEO audit', value: '2,500 pages / week with deep crawler logs' },
      { label: 'Reporting', value: 'Scheduled client reports & team seats' },
    ],
  },
  {
    id: 'enterprise',
    name: 'Enterprise',
    audience: 'Custom prompt volume, SSO, and dedicated SLAs',
    annualPrice: null,
    monthlyPrice: null,
    priceNote: 'Custom annual contract',
    ctaLabel: 'Request Custom Plan',
    allowances: [
      { label: 'Tracked domains', value: 'Unlimited workspace domains' },
      { label: 'Monitored prompts', value: 'Custom daily volume & API export' },
      { label: 'AI platforms', value: 'All 8 LLMs + private benchmark runs' },
      { label: 'Website AEO audit', value: 'Full site continuous monitoring' },
      { label: 'Support', value: 'Dedicated AEO strategist & security review' },
    ],
  },
];

export const FAQ_ITEMS: FaqItem[] = [
  {
    question: 'What is Answer Engine Optimization (AEO), and how does it differ from traditional SEO?',
    answer:
      'Traditional SEO optimizes pages to rank ten blue links for keyword queries. AEO (and Generative Engine Optimization) ensures AI systems such as ChatGPT, Perplexity, Claude, and Google AI Overviews accurately understand, trust, and recommend your brand inside synthesized conversational answers.',
  },
  {
    question: 'Which AI platforms does AEOBeacon monitor?',
    answer:
      'Starter monitors ChatGPT and Perplexity so you can validate your baseline for free. Paid Growth, Scale & Agency, and Enterprise plans expand coverage to all 8 major AI engines: ChatGPT, Perplexity, Claude, Gemini, Google AI Overviews, Microsoft Copilot, Grok, and DeepSeek.',
  },
  {
    question: 'Do I need to install code or grant CMS access to get started?',
    answer:
      'No code snippet or CMS plugin is required to track AI visibility or run website AEO audits. You can sign up with just your name and email, then add your website domain inside your workspace whenever you are ready to run scans.',
  },
  {
    question: 'How does the Website AEO Audit inspect my site?',
    answer:
      'AEOBeacon inspects public robots.txt directives for AI retrieval bots, verifies static HTML semantic hierarchy, evaluates existing JSON-LD schema entities, and highlights missing answer-clarity elements with concrete remediation guidance.',
  },
  {
    question: 'Can I start free and add my company details later?',
    answer:
      'Yes. New accounts start automatically on Starter ($0 Forever) with no credit card or sales call required. Inside your dashboard you can enter your website domain and optionally set a separate work email at any time.',
  },
];

export const INFO_MODALS: Record<
  'docs' | 'privacy' | 'terms' | 'refund' | 'contact',
  InfoModalContent
> = {
  docs: {
    title: 'AEOBeacon Platform Documentation',
    subtitle: 'Methodology overview for AI visibility tracking, citation attribution, and technical AEO audits.',
    sections: [
      {
        heading: 'Prompt Execution & Visibility Scoring',
        body: 'Tracked prompts run across clean retrieval contexts to measure unprompted brand mentions, primary recommendation frequency, and average ordinal rank.',
      },
      {
        heading: 'Citation Extraction',
        body: 'Returned citations and grounding links are normalized by canonical domain so teams can separate first-party documentation hits from third-party editorial opportunities.',
      },
      {
        heading: 'Technical Website AEO Checks',
        body: 'Audits examine public HTTPS responses, robots.txt AI user-agent directives, structured JSON-LD entities, and static HTML content readability.',
      },
    ],
  },
  privacy: {
    title: 'Privacy Policy',
    subtitle: 'How AEOBeacon handles account credentials, workspace domains, and analytics telemetry.',
    sections: [
      {
        heading: 'Account & Contact Data',
        body: 'We collect only the name, account email, optional work email, and monitored website domain needed to operate your workspace and security controls.',
      },
      {
        heading: 'Data Isolation',
        body: 'Customer workspaces are strictly isolated via row-level access policies. Public visitors never access workspace findings or stored exports.',
      },
    ],
  },
  terms: {
    title: 'Terms of Service',
    subtitle: 'Clear terms governing starter workspaces, paid subscriptions, and automated scanning limits.',
    sections: [
      {
        heading: 'Authorized Domains',
        body: 'Users agree to run live website inspections only on domains they own or are authorized to evaluate, respecting published rate limits.',
      },
      {
        heading: 'AI Engine Variability',
        body: 'Third-party LLM responses evolve continuously. AEOBeacon provides repeatable observational measurements rather than guaranteed AI rankings.',
      },
    ],
  },
  refund: {
    title: 'Billing & Refund Policy',
    subtitle: 'Straightforward billing and cancellation rules for monthly and annual plans.',
    sections: [
      {
        heading: '14-Day Growth Trial & Cancellations',
        body: 'Cancel anytime before renewal to prevent future charges. Annual subscriptions qualify for full refunds within 14 days of initial purchase.',
      },
      {
        heading: 'Starter Workspace',
        body: 'The Starter tier remains free at $0 with no payment card required.',
      },
    ],
  },
  contact: {
    title: 'Contact AEOBeacon',
    subtitle: 'Reach our support and partnerships team directly.',
    sections: [
      {
        heading: 'Support & Onboarding',
        body: 'Sign in to your AEOBeacon workspace or reach out to support@aeobeacon.com for workspace inquiries and technical assistance.',
      },
      {
        heading: 'Enterprise & Security Reviews',
        body: 'Dedicated SLAs, custom prompt volumes, and compliance documentation are available for Enterprise engagements.',
      },
    ],
  },
};

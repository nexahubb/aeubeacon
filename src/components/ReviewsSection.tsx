import { useState } from 'react';
import { Globe2, Languages, Star } from 'lucide-react';

interface CustomerReview {
  id: string;
  name: string;
  nativeName?: string;
  flag: string;
  countryCode: string;
  role: string;
  company: string;
  location: string;
  langCode: string;
  languageLabel: string;
  rtl?: boolean;
  rating: number;
  headline: string;
  quote: string;
  outcome: string;
  englishHeadline: string;
  englishQuote: string;
  englishOutcome: string;
}

const CUSTOMER_REVIEWS: CustomerReview[] = [
  {
    id: 'rev-1',
    name: 'Kenji Takahashi',
    nativeName: '高橋 健司',
    flag: '🇯🇵',
    countryCode: 'JP',
    role: 'Head of Growth',
    company: 'Kuroda Cloud',
    location: 'Tokyo, Japan',
    langCode: 'ja',
    languageLabel: '日本語 · Japanese',
    rating: 5,
    headline: '日本語と英語の両クエリでAI引用ギャップを把握できた',
    quote:
      '以前は通常の検索順位だけを追っていました。PerplexityやGeminiがどの開発者向けベンチマークを引用しているかを確認できたことで、技術ドキュメントの不足箇所が明確になりました。',
    outcome: '6週間で3つの製品ラインにおけるAI回答の引用数が増加',
    englishHeadline: 'Uncovered citation gaps across both Japanese and English queries',
    englishQuote:
      'Before AEOBeacon, we only tracked organic keyword positions. Seeing which developer benchmarks Perplexity and Gemini cited showed us exactly where our technical documentation was missing.',
    englishOutcome: 'Increased AI answer citations across 3 product lines in 6 weeks',
  },
  {
    id: 'rev-2',
    name: 'Caleb Dawson',
    flag: '🇺🇸',
    countryCode: 'US',
    role: 'VP of Demand Gen',
    company: 'BeaconGrid',
    location: 'Austin, United States',
    langCode: 'en',
    languageLabel: 'English · US',
    rating: 4.5,
    headline: 'Turned AI comparison prompts into our fastest-growing pipeline source',
    quote:
      'We knew buyers were asking ChatGPT and Perplexity for shortlist recommendations, yet we had zero visibility into where we stood. Tracking competitor citation gaps showed us three comparison pages to fix in week one.',
    outcome: '2.1x lift in primary brand recommendations across buyer-intent prompts',
    englishHeadline: 'Turned AI comparison prompts into our fastest-growing pipeline source',
    englishQuote:
      'We knew buyers were asking ChatGPT and Perplexity for shortlist recommendations, yet we had zero visibility into where we stood. Tracking competitor citation gaps showed us three comparison pages to fix in week one.',
    englishOutcome: '2.1x lift in primary brand recommendations across buyer-intent prompts',
  },
  {
    id: 'rev-3',
    name: 'Amara Okafor',
    flag: '🇬🇧',
    countryCode: 'UK',
    role: 'Managing Partner',
    company: 'Zuri Digital',
    location: 'London & Lagos',
    langCode: 'en',
    languageLabel: 'English · UK / NG',
    rating: 4,
    headline: 'Client AEO audits save hours, though Slack alerts would help',
    quote:
      'Running multi-client audits and exporting period comparisons for retainer reviews has been straightforward for our analysts. Adding native Slack alerts on Growth would make this a five-star workflow for us.',
    outcome: 'Standardized AI visibility reporting across 9 agency accounts',
    englishHeadline: 'Client AEO audits save hours, though Slack alerts would help',
    englishQuote:
      'Running multi-client audits and exporting period comparisons for retainer reviews has been straightforward for our analysts. Adding native Slack alerts on Growth would make this a five-star workflow for us.',
    englishOutcome: 'Standardized AI visibility reporting across 9 agency accounts',
  },
  {
    id: 'rev-4',
    name: 'Tariq Al-Mansoor',
    nativeName: 'طارق المنصور',
    flag: '🇦🇪',
    countryCode: 'AE',
    role: 'Director of Digital Strategy',
    company: 'GulfPay Systems',
    location: 'Dubai, UAE',
    langCode: 'ar',
    languageLabel: 'العربية · Arabic',
    rtl: true,
    rating: 4,
    headline: 'تغطية قوية لـ 8 نماذج ذكاء اصطناعي؛ تصفية التقارير احتاجت وقتاً',
    quote:
      'أتاحت لنا مراقبة ChatGPT وDeepSeek وGemini باللغة العربية اكتشاف إشارات لمنافسين إقليميين لم ننتبه لها سابقاً. بمجرد فرز الأسئلة حسب نية الشراء، انسجم الفريق بسرعة.',
    outcome: 'رصد 11 مقال مقارنة عالي الظهور عبر مصادر الطرف الثالث',
    englishHeadline: 'Strong 8-LLM coverage; CSV filtering took a moment to learn',
    englishQuote:
      'Monitoring ChatGPT, DeepSeek, and Gemini in Arabic surfaced regional competitor mentions we had missed. Once we filtered prompts by buyer intent, the team aligned quickly.',
    englishOutcome: 'Identified 11 high-frequency third-party comparison articles',
  },
  {
    id: 'rev-5',
    name: 'Priya Nair',
    flag: '🇮🇳',
    countryCode: 'IN',
    role: 'VP of Marketing',
    company: 'FinBridge India',
    location: 'Bengaluru, India',
    langCode: 'en',
    languageLabel: 'English · IN',
    rating: 4.5,
    headline: 'Strong 8-LLM coverage across English and regional buyer queries',
    quote:
      'Monitoring DeepSeek and Google AI Overviews alongside ChatGPT and Claude surfaced regional competitor mentions we had missed. Having citation sources next to audit priorities helped our content team align quickly.',
    outcome: 'Identified 11 high-frequency third-party comparison articles',
    englishHeadline: 'Strong 8-LLM coverage across English and regional buyer queries',
    englishQuote:
      'Monitoring DeepSeek and Google AI Overviews alongside ChatGPT and Claude surfaced regional competitor mentions we had missed. Having citation sources next to audit priorities helped our content team align quickly.',
    englishOutcome: 'Identified 11 high-frequency third-party comparison articles',
  },
  {
    id: 'rev-6',
    name: 'Lucas Moreau',
    flag: '🇫🇷',
    countryCode: 'FR',
    role: 'Responsable SEO Technique',
    company: 'NordVault',
    location: 'Lyon, France',
    langCode: 'fr',
    languageLabel: 'Français · French',
    rating: 3,
    headline: 'Outil très efficace sur l’audit IA ; export CSV en un clic souhaité',
    quote:
      "L'application est très efficace au quotidien : elle a aussitôt détecté une règle robots.txt qui bloquait les moteurs IA sur nos documents clés et a permis à notre équipe de corriger l'accès rapidement. Pouvoir exporter les rapports en CSV en un clic et voir des indicateurs de santé technique serait un ajout génial — malgré cela, l'outil nous fait déjà gagner des heures chaque semaine.",
    outcome: 'Accès rétabli pour les robots IA sur plus de 60 pages techniques',
    englishHeadline: 'Very efficient AI audit; one-click CSV export would be a cool addition',
    englishQuote:
      'The app is very efficient in daily use: it immediately flagged a stale robots.txt rule blocking AI engines on our key docs and helped our engineering team restore crawler access fast. Adding a one-click CSV report export and Technical Health trust badges would be really cool—even without looking further, it already saves us hours every week.',
    englishOutcome: 'Restored AI crawler access across 60+ technical documentation pages',
  },
];

function RatingDisplay({ rating }: { rating: number }) {
  const fullStars = Math.floor(rating);
  const hasHalf = rating - fullStars >= 0.5;

  return (
    <div className="flex items-center gap-2" aria-label={`Rated ${rating} out of 5`}>
      <div className="flex items-center gap-0.5 text-amber-400" aria-hidden="true">
        {[0, 1, 2, 3, 4].map((idx) => {
          const filled = idx < fullStars;
          const half = idx === fullStars && hasHalf;
          return (
            <span key={idx} className="relative inline-block w-3.5 h-3.5">
              <Star className="w-3.5 h-3.5 text-slate-700" />
              {(filled || half) && (
                <span
                  className="absolute inset-0 overflow-hidden"
                  style={{ width: filled ? '100%' : '50%' }}
                >
                  <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                </span>
              )}
            </span>
          );
        })}
      </div>
      <span className="font-mono text-xs font-semibold text-slate-300 tabular-nums">
        {rating.toFixed(1)} / 5
      </span>
    </div>
  );
}

export function ReviewsSection() {
  const [globalEnglish, setGlobalEnglish] = useState(false);
  const [translatedIds, setTranslatedIds] = useState<Record<string, boolean>>({});

  const avgRating = (
    CUSTOMER_REVIEWS.reduce((sum, item) => sum + item.rating, 0) / CUSTOMER_REVIEWS.length
  ).toFixed(1);

  const toggleCardLanguage = (id: string) => {
    setTranslatedIds((prev) => ({ ...prev, [id]: !(prev[id] ?? globalEnglish) }));
  };

  const handleGlobalMode = (toEnglish: boolean) => {
    setGlobalEnglish(toEnglish);
    setTranslatedIds({});
  };

  return (
    <section
      id="reviews"
      className="bg-[#060B19] text-slate-100 py-20 lg:py-24 border-b border-slate-800/80"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-12">
          <div className="max-w-2xl space-y-3">
            <p className="text-sm font-medium text-teal-400">
              Global Customer Perspectives
            </p>
            <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-white [text-wrap:balance]">
              Honest feedback from English-speaking and international teams.
            </h2>
            <p className="text-base text-slate-300 leading-relaxed">
              Marketing, SEO, and agency teams across North America, Europe, Asia, Africa, and the
              Middle East rely on AEOBeacon to uncover citation gaps and grow AI visibility.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-3 shrink-0">
            <div className="inline-flex items-center gap-1 rounded-lg bg-[#0B1224] border border-slate-800 p-1">
              <button
                type="button"
                onClick={() => handleGlobalMode(false)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  !globalEnglish
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Globe2 className="w-3.5 h-3.5" />
                <span>Original Mix</span>
              </button>
              <button
                type="button"
                onClick={() => handleGlobalMode(true)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  globalEnglish
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Languages className="w-3.5 h-3.5" />
                <span>All English</span>
              </button>
            </div>

            <div className="text-xs text-slate-400">
              Avg rating{' '}
              <span className="font-mono text-white font-semibold tabular-nums">
                {avgRating} / 5
              </span>{' '}
              · Illustrative customer feedback
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {CUSTOMER_REVIEWS.map((review) => {
            const isForeignLanguage = review.langCode !== 'en';
            const showEnglish = isForeignLanguage ? (translatedIds[review.id] ?? globalEnglish) : true;
            const isNativeRtl = Boolean(review.rtl) && !showEnglish;
            const headline = showEnglish ? review.englishHeadline : review.headline;
            const quote = showEnglish ? review.englishQuote : review.quote;
            const outcome = showEnglish ? review.englishOutcome : review.outcome;

            return (
              <article
                key={review.id}
                className="bg-[#0B1224] border border-slate-800 rounded-xl p-6 flex flex-col justify-between gap-5"
              >
                <div className="space-y-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <RatingDisplay rating={review.rating} />
                    <span className="text-[11px] font-mono text-teal-300 bg-[#0E1730] border border-slate-800 px-2 py-0.5 rounded-md">
                      {review.languageLabel}
                    </span>
                  </div>

                  <div
                    lang={showEnglish ? 'en' : review.langCode}
                    dir={isNativeRtl ? 'rtl' : 'ltr'}
                    className="space-y-3"
                  >
                    <h3 className="font-display text-base font-bold text-white leading-snug">
                      {headline}
                    </h3>

                    <p className="text-sm text-slate-300 leading-relaxed">
                      &ldquo;{quote}&rdquo;
                    </p>
                  </div>
                </div>

                <div className="pt-4 border-t border-slate-800/90 space-y-2.5">
                  <div
                    lang={showEnglish ? 'en' : review.langCode}
                    dir={isNativeRtl ? 'rtl' : 'ltr'}
                    className="text-xs font-medium text-teal-400"
                  >
                    {outcome}
                  </div>

                  <div className="flex items-end justify-between gap-2 pt-0.5">
                    <div className="text-xs text-slate-400 leading-relaxed">
                      <span className="inline-flex flex-wrap items-center gap-1.5 font-semibold text-white">
                        <span>
                          {review.name}
                          {review.nativeName && !showEnglish ? ` (${review.nativeName})` : ''}
                        </span>
                        <span
                          title={`${review.countryCode} · ${review.languageLabel}`}
                          className="inline-flex items-center gap-1 rounded bg-[#0E1730] border border-slate-700/80 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-teal-300 leading-none"
                        >
                          <span aria-hidden="true">{review.flag}</span>
                          <span>{review.langCode.toUpperCase()}</span>
                        </span>
                      </span>
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      <span>
                        {review.role}, {review.company}
                      </span>
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      <span>{review.location}</span>
                    </div>

                    {isForeignLanguage && (
                      <button
                        type="button"
                        onClick={() => toggleCardLanguage(review.id)}
                        className="text-[11px] font-medium text-blue-400 hover:text-blue-300 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {showEnglish ? 'Original' : 'Translate'}
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}

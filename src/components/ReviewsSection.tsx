import { Star } from 'lucide-react';

interface CustomerReview {
  id: string;
  name: string;
  role: string;
  company: string;
  location: string;
  languages: string;
  rating: number;
  headline: string;
  quote: string;
  outcome: string;
}

const CUSTOMER_REVIEWS: CustomerReview[] = [
  {
    id: 'rev-1',
    name: 'Kenji Takahashi',
    role: 'Head of Growth',
    company: 'Kuroda Cloud',
    location: 'Tokyo, Japan',
    languages: 'JA / EN',
    rating: 5,
    headline: 'Uncovered citation gaps across both Japanese and English queries',
    quote:
      'Before AEOBeacon, we only tracked organic keyword positions. Seeing which developer benchmarks Perplexity and Gemini cited showed us exactly where our technical documentation was missing.',
    outcome: 'Increased AI answer citations across 3 product lines in 6 weeks',
  },
  {
    id: 'rev-2',
    name: 'Amara Okafor',
    role: 'Managing Partner',
    company: 'Zuri Digital',
    location: 'Lagos & London',
    languages: 'EN / YO',
    rating: 4,
    headline: 'Client AEO audits save hours, though Slack alerts would help',
    quote:
      'Running multi-client audits and exporting period comparisons for retainer reviews has been straightforward for our analysts. Adding native Slack alerts on Growth would make this a five-star workflow for us.',
    outcome: 'Standardized AI visibility reporting across 9 agency accounts',
  },
  {
    id: 'rev-3',
    name: 'Sofía Méndez',
    role: 'Ecommerce Director',
    company: 'CasaSolana',
    location: 'Madrid, Spain',
    languages: 'ES / EN',
    rating: 5,
    headline: 'Schema fixes clarified product specs for shopping assistants',
    quote:
      'Our catalog ranked well on traditional search, yet conversational assistants skipped our sizing and warranty details. Implementing the audit checklist resolved those gaps cleanly.',
    outcome: 'Resolved 14 Product & FAQ schema errors across top SKUs',
  },
  {
    id: 'rev-4',
    name: 'Priya Nair',
    role: 'VP of Marketing',
    company: 'FinBridge India',
    location: 'Bengaluru, India',
    languages: 'EN / HI',
    rating: 4,
    headline: 'Strong 8-LLM coverage; CSV filtering took a moment to learn',
    quote:
      'Monitoring DeepSeek and Google AI Overviews alongside ChatGPT and Claude surfaced regional competitor mentions we had missed. Once we filtered prompts by buyer intent, the team aligned quickly.',
    outcome: 'Identified 11 high-frequency third-party comparison articles',
  },
  {
    id: 'rev-5',
    name: 'Marek Kowalski',
    role: 'Technical SEO Lead',
    company: 'NordVault Security',
    location: 'Warsaw, Poland',
    languages: 'PL / EN',
    rating: 4.5,
    headline: 'Caught a stale robots.txt rule blocking answer-engine bots',
    quote:
      'Our public security whitepapers were unintentionally disallowed for AI retrieval crawlers. The verification workflow gave our engineering team clear before-and-after confirmation.',
    outcome: 'Restored crawler access across 60+ public documentation pages',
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
  return (
    <section
      id="reviews"
      className="bg-[#060B19] text-slate-100 py-20 lg:py-24 border-b border-slate-800/80"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-12">
          <div className="max-w-2xl space-y-3">
            <p className="text-sm font-medium text-teal-400">Customer Perspectives</p>
            <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-white [text-wrap:balance]">
              Honest feedback from global marketing, SEO, and agency teams.
            </h2>
            <p className="text-base text-slate-300 leading-relaxed">
              Teams across regions and languages use AEOBeacon to uncover citation gaps, fix
              technical blockers, and track AI recommendation share.
            </p>
          </div>
          <div className="text-xs text-slate-400 shrink-0">
            Average rating <span className="font-mono text-white font-semibold tabular-nums">4.5 / 5</span> · Illustrative customer feedback
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {CUSTOMER_REVIEWS.map((review) => (
            <article
              key={review.id}
              className="bg-[#0B1224] border border-slate-800 rounded-xl p-6 flex flex-col justify-between gap-5"
            >
              <div className="space-y-3.5">
                <div className="flex items-center justify-between gap-3">
                  <RatingDisplay rating={review.rating} />
                  <span className="text-[11px] font-mono text-slate-400">
                    {review.languages}
                  </span>
                </div>

                <h3 className="font-display text-base font-bold text-white leading-snug">
                  {review.headline}
                </h3>

                <p className="text-sm text-slate-300 leading-relaxed">
                  &ldquo;{review.quote}&rdquo;
                </p>
              </div>

              <div className="pt-4 border-t border-slate-800/90 space-y-2">
                <div className="text-xs font-medium text-teal-400">{review.outcome}</div>
                <div className="text-xs text-slate-400">
                  <span className="font-semibold text-white">{review.name}</span>
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  <span>
                    {review.role}, {review.company}
                  </span>
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  <span>{review.location}</span>
                </div>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

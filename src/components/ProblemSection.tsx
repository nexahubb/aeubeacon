import { Search, MessageSquareText, AlertCircle, Check } from 'lucide-react';

export function ProblemSection() {
  return (
    <section className="bg-slate-50 text-slate-900 py-20 lg:py-24 border-b border-slate-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          {/* Narrative */}
          <div className="lg:col-span-5 space-y-5">
            <p className="text-sm font-semibold text-blue-700">The Visibility Blind Spot</p>
            <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-950 [text-wrap:balance]">
              Search rankings alone no longer reflect how buyers discover brands.
            </h2>
            <p className="text-base text-slate-600 leading-relaxed">
              Customers increasingly ask AI assistants to compare vendors, explain technical
              trade-offs, and recommend a shortlist before they ever click a search result.
            </p>
            <p className="text-base text-slate-600 leading-relaxed">
              When an assistant synthesizes a single answer, there is no page two. A site can rank
              well in traditional search yet be omitted from AI recommendations if its structured
              facts, third-party citations, and crawlability fall short.
            </p>

            <div className="pt-2 space-y-3 border-t border-slate-200">
              <div className="flex items-start gap-3 text-sm text-slate-700">
                <AlertCircle className="w-4 h-4 text-blue-700 mt-0.5 shrink-0" />
                <span>Traditional rank trackers only measure link positions, not synthesized brand mentions.</span>
              </div>
              <div className="flex items-start gap-3 text-sm text-slate-700">
                <AlertCircle className="w-4 h-4 text-blue-700 mt-0.5 shrink-0" />
                <span>AI citations often draw from third-party comparison hubs, docs, and community threads.</span>
              </div>
              <div className="flex items-start gap-3 text-sm text-slate-700">
                <AlertCircle className="w-4 h-4 text-blue-700 mt-0.5 shrink-0" />
                <span>Technical blocks and missing entity schema silently exclude your best pages.</span>
              </div>
            </div>
          </div>

          {/* Side-by-side Structural Comparison */}
          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-6 items-stretch">
            {/* Traditional SERP Card */}
            <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between space-y-5">
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-500">Traditional Search Results</span>
                  <Search className="w-4 h-4 text-slate-400" />
                </div>
                <div className="text-sm font-medium text-slate-800 bg-slate-100 rounded-lg px-3 py-2">
                  usage based billing software b2b
                </div>
                <div className="space-y-3 pt-1">
                  <div className="pb-3 border-b border-slate-100">
                    <div className="text-xs text-slate-400">Position 1 · Ad / Directory</div>
                    <div className="text-sm font-semibold text-blue-700">Top 12 Billing Platforms</div>
                  </div>
                  <div className="pb-3 border-b border-slate-100">
                    <div className="text-xs text-slate-400">Position 2 · Organic Result</div>
                    <div className="text-sm font-semibold text-blue-700">Kestrel Billing Overview</div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-400">Position 3 · Organic Result</div>
                    <div className="text-sm font-semibold text-blue-700">Ordway Systems Documentation</div>
                  </div>
                </div>
              </div>
              <p className="text-xs text-slate-500 pt-3 border-t border-slate-100">
                Shows ten blue links—no visibility into how AI models summarize or weigh your brand.
              </p>
            </div>

            {/* Synthesized AI Answer Card */}
            <div className="bg-[#0B1224] text-slate-100 border border-slate-800 rounded-xl p-6 flex flex-col justify-between space-y-5">
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-teal-400">Synthesized AI Answer</span>
                  <MessageSquareText className="w-4 h-4 text-teal-400" />
                </div>
                <div className="text-sm text-slate-200 bg-[#111A36] border border-slate-800 rounded-lg px-3 py-2">
                  &ldquo;Which B2B billing platform handles hybrid usage + seat pricing best?&rdquo;
                </div>
                <div className="space-y-2.5 text-sm text-slate-300 leading-relaxed">
                  <p>
                    For hybrid B2B billing, teams typically shortlist{' '}
                    <span className="text-white font-semibold">Ordway Systems</span> and{' '}
                    <span className="text-white font-semibold">RivetBooks</span> for automated
                    metered invoicing.
                  </p>
                  <div className="flex items-center justify-between text-xs bg-[#060B19] border border-slate-800 rounded-md px-3 py-2">
                    <span className="text-slate-400">Your brand status</span>
                    <span className="font-medium text-amber-300">Not mentioned in answer</span>
                  </div>
                  <div className="flex items-center justify-between text-xs bg-[#060B19] border border-slate-800 rounded-md px-3 py-2">
                    <span className="text-slate-400">Cited sources</span>
                    <span className="font-mono text-slate-300">saasbenchmark.org +2</span>
                  </div>
                </div>
              </div>
              <div className="pt-3 border-t border-slate-800 flex items-center gap-2 text-xs text-teal-300">
                <Check className="w-3.5 h-3.5 shrink-0" />
                <span>AEOBeacon exposes this gap and shows how to address it.</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

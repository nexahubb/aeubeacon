import type { ReactNode } from 'react';

interface PlatformLogoItem {
  id: string;
  name: string;
  company: string;
  mark: ReactNode;
}

const AI_PLATFORM_LOGOS: PlatformLogoItem[] = [
  {
    id: 'chatgpt',
    name: 'ChatGPT',
    company: 'OpenAI',
    mark: (
      <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" aria-hidden="true">
        <path
          d="M12 2.75a4.25 4.25 0 0 1 3.92 2.61 4.25 4.25 0 0 1 4.41 5.95 4.25 4.25 0 0 1-1.92 6.84 4.25 4.25 0 0 1-6.41 3.1 4.25 4.25 0 0 1-6.41-3.1 4.25 4.25 0 0 1-1.92-6.84 4.25 4.25 0 0 1 4.41-5.95A4.25 4.25 0 0 1 12 2.75Z"
          stroke="currentColor"
          strokeWidth="1.6"
        />
        <circle cx="12" cy="12" r="2.6" stroke="currentColor" strokeWidth="1.6" />
      </svg>
    ),
  },
  {
    id: 'claude',
    name: 'Claude',
    company: 'Anthropic',
    mark: (
      <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" aria-hidden="true">
        <path
          d="M12 3v18M4.5 7.5l15 9M19.5 7.5l-15 9"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      </svg>
    ),
  },
  {
    id: 'gemini',
    name: 'Gemini',
    company: 'Google',
    mark: (
      <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" aria-hidden="true">
        <path
          d="M12 2.5C12 8.2 15.8 12 21.5 12 15.8 12 12 15.8 12 21.5 12 15.8 8.2 12 2.5 12 8.2 12 12 8.2 12 2.5Z"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinejoin="round"
        />
      </svg>
    ),
  },
  {
    id: 'perplexity',
    name: 'Perplexity',
    company: 'Perplexity AI',
    mark: (
      <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" aria-hidden="true">
        <path
          d="M12 3v18M6.5 4.5 12 9.5l5.5-5M5 9.5h14v9H5v-9Z"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    ),
  },
  {
    id: 'copilot',
    name: 'Copilot',
    company: 'Microsoft',
    mark: (
      <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" aria-hidden="true">
        <rect x="3.5" y="5.5" width="7.5" height="6" rx="2" stroke="currentColor" strokeWidth="1.6" />
        <rect x="13" y="5.5" width="7.5" height="6" rx="2" stroke="currentColor" strokeWidth="1.6" />
        <path
          d="M5 13.5h14a2 2 0 0 1 2 2v1a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-1a2 2 0 0 1 2-2Z"
          stroke="currentColor"
          strokeWidth="1.6"
        />
      </svg>
    ),
  },
  {
    id: 'ai-overviews',
    name: 'AI Overviews',
    company: 'Google Search',
    mark: (
      <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" aria-hidden="true">
        <circle cx="11" cy="11" r="6.5" stroke="currentColor" strokeWidth="1.7" />
        <path d="m16 16 4.5 4.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    id: 'grok',
    name: 'Grok',
    company: 'xAI',
    mark: (
      <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" aria-hidden="true">
        <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="1.6" />
        <path d="M7.5 16.5 16.5 7.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    company: 'DeepSeek',
    mark: (
      <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" aria-hidden="true">
        <path
          d="M4 13c2.5-5 6.5-7 11.5-6.5 2 .2 3.6 1.5 4.5 3.3-2 .7-4 .7-6 0 1.4 2.4 1.6 5.2-.2 7.5-3.2 1-7.4-.6-9.8-4.3Z"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
      </svg>
    ),
  },
];

export function TrustedBySection() {
  return (
    <section
      aria-label="Trusted AI platform coverage"
      className="bg-[#070D1D] text-slate-300 py-10 sm:py-12 border-b border-slate-800/80"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col items-center text-center space-y-6">
          <p className="text-xs sm:text-sm font-medium text-slate-400 tracking-wide">
            Trusted visibility intelligence across industry-standard AI answer engines
          </p>

          <div className="w-full grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3 sm:gap-4 items-center">
            {AI_PLATFORM_LOGOS.map((platform) => (
              <div
                key={platform.id}
                className="group flex items-center justify-center gap-2.5 px-3 py-3 rounded-lg border border-slate-800/70 bg-[#0B1224]/60 text-slate-400 grayscale opacity-80 hover:opacity-100 hover:text-slate-200 hover:border-slate-700/80 transition-all duration-200"
              >
                <span className="shrink-0">{platform.mark}</span>
                <div className="text-left min-w-0">
                  <div className="font-display text-xs font-semibold tracking-tight whitespace-nowrap truncate">
                    {platform.name}
                  </div>
                  <div className="text-[10px] text-slate-500 whitespace-nowrap truncate">
                    {platform.company}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

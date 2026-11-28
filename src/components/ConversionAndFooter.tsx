import { ArrowRight } from 'lucide-react';
import { trackEvent } from '../lib/analytics';
import { SpotlightSurface } from './InteractiveSurface';

interface ConversionAndFooterProps {
  onStartFree: (sourceSection: string) => void;
  onExplorePlatform: () => void;
  onOpenInfoModal: (key: 'docs' | 'privacy' | 'terms' | 'refund' | 'contact') => void;
  onOpenAdminLogin: () => void;
}

export function ConversionAndFooter({
  onStartFree,
  onExplorePlatform,
  onOpenInfoModal,
  onOpenAdminLogin,
}: ConversionAndFooterProps) {
  return (
    <>
      {/* Section 15 — Final Conversion Section */}
      <section className="bg-[#060B19] text-slate-100 py-20 lg:py-28 border-b border-slate-800/80">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          <SpotlightSurface className="rounded-2xl bg-[#0B1224] border border-slate-800 p-8 sm:p-12 text-center">
            <div className="max-w-2xl mx-auto space-y-6">
              <p className="text-sm font-medium text-teal-400">Get Started with AEOBeacon</p>
              <h2 className="font-display text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-white [text-wrap:balance]">
                Your next customer may be asking AI for a recommendation.
              </h2>
              <p className="text-base sm:text-lg text-slate-300 leading-relaxed">
                Make sure your business is visible when those questions are asked.
              </p>

              <div className="flex flex-wrap items-center justify-center gap-4 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    trackEvent('section_conversion', {
                      section: 'final_conversion',
                      label: 'Start Free',
                    });
                    onStartFree('final_conversion');
                  }}
                  className="inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>Start Free</span>
                  <ArrowRight className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    trackEvent('section_conversion', {
                      section: 'final_conversion',
                      label: 'Explore AEOBeacon',
                    });
                    onExplorePlatform();
                  }}
                  className="inline-flex items-center justify-center px-6 py-3 text-sm font-semibold text-slate-100 bg-[#111A36] hover:bg-[#1A264B] border border-slate-700/80 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Explore AEOBeacon
                </button>
              </div>
            </div>
          </SpotlightSurface>
        </div>
      </section>

      {/* Section 16 — Footer */}
      <footer className="bg-[#060B19] text-slate-300 py-14">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-2 md:grid-cols-5 gap-8 pb-12 border-b border-slate-800/80">
            <div className="col-span-2 md:col-span-2 space-y-3">
              <a
                href="#top"
                className="font-display text-2xl font-extrabold tracking-tight text-white inline-flex items-center gap-3"
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  aria-hidden="true"
                  className="w-8 h-8 shrink-0"
                >
                  <rect
                    width="24"
                    height="24"
                    rx="6"
                    fill="#0F1936"
                    stroke="#3B82F6"
                    strokeWidth="1.6"
                  />
                  <path d="M12 4.6L18 17.4H14.8L12 11.1L9.2 17.4H6L12 4.6Z" fill="#3B82F6" />
                  <circle cx="12" cy="16.7" r="1.9" fill="#14B8A6" />
                </svg>
                <span>
                  AEO<span className="text-blue-400">Beacon</span>
                </span>
              </a>
              <p className="text-xs text-slate-400 max-w-xs leading-relaxed">
                AI search visibility, competitor intelligence, citation discovery, and technical AEO
                auditing built for modern marketing and web teams.
              </p>
            </div>

            <div className="space-y-3">
              <div className="text-xs font-semibold text-white">Product</div>
              <ul className="space-y-2 text-xs text-slate-400">
                <li>
                  <a href="#how-it-works" className="hover:text-white transition-colors">
                    How It Works
                  </a>
                </li>
                <li>
                  <a href="#platform" className="hover:text-white transition-colors">
                    Platform Capabilities
                  </a>
                </li>
                <li>
                  <a href="#interactive-demo" className="hover:text-white transition-colors">
                    Interactive Demo
                  </a>
                </li>
                <li>
                  <a href="#demo-video" className="hover:text-white transition-colors">
                    Product Video
                  </a>
                </li>
                <li>
                  <a href="#pricing" className="hover:text-white transition-colors">
                    Pricing
                  </a>
                </li>
              </ul>
            </div>

            <div className="space-y-3">
              <div className="text-xs font-semibold text-white">Resources</div>
              <ul className="space-y-2 text-xs text-slate-400">
                <li>
                  <button
                    type="button"
                    onClick={() => onOpenInfoModal('docs')}
                    className="hover:text-white transition-colors cursor-pointer"
                  >
                    Documentation
                  </button>
                </li>
                <li>
                  <a href="#faq" className="hover:text-white transition-colors">
                    AEO &amp; GEO FAQ
                  </a>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => onStartFree('footer_audit')}
                    className="hover:text-white transition-colors cursor-pointer"
                  >
                    Free Website Audit
                  </button>
                </li>
              </ul>
            </div>

            <div className="space-y-3">
              <div className="text-xs font-semibold text-white">Company &amp; Legal</div>
              <ul className="space-y-2 text-xs text-slate-400">
                <li>
                  <button
                    type="button"
                    onClick={() => onOpenInfoModal('contact')}
                    className="hover:text-white transition-colors cursor-pointer"
                  >
                    Contact
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => onOpenInfoModal('privacy')}
                    className="hover:text-white transition-colors cursor-pointer"
                  >
                    Privacy Policy
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => onOpenInfoModal('terms')}
                    className="hover:text-white transition-colors cursor-pointer"
                  >
                    Terms of Service
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => onOpenInfoModal('refund')}
                    className="hover:text-white transition-colors cursor-pointer"
                  >
                    Refund Policy
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={onOpenAdminLogin}
                    className="hover:text-teal-300 text-slate-400 transition-colors cursor-pointer"
                  >
                    Admin Console
                  </button>
                </li>
              </ul>
            </div>
          </div>

          <div className="pt-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
            <span>
              &copy; {new Date().getFullYear()} AEOBeacon. All rights reserved. Payments processed
              by Paddle.com (Merchant of Record).
            </span>
            <span>support@aeobeacon.com</span>
          </div>
        </div>
      </footer>
    </>
  );
}

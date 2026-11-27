import { useState, useEffect } from 'react';
import { LogIn, Menu, X } from 'lucide-react';
import { trackEvent } from '../lib/analytics';

interface NavbarProps {
  onStartFree: (sourceSection: string) => void;
  onLogIn: (sourceSection: string) => void;
}

const NAV_LINKS = [
  { label: 'How it works', href: '#how-it-works' },
  { label: 'Platform', href: '#platform' },
  { label: 'Interactive demo', href: '#interactive-demo' },
  { label: 'Pricing', href: '#pricing' },
  { label: 'FAQ', href: '#faq' },
];

export function Navbar({ onStartFree, onLogIn }: NavbarProps) {
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 16);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const handleLinkClick = (label: string) => {
    setMobileOpen(false);
    trackEvent('section_conversion', { section: 'navbar', label: `nav_${label.toLowerCase()}` });
  };

  return (
    <header
      className={`sticky top-0 z-40 transition-colors duration-200 ${
        scrolled
          ? 'bg-[#060B19]/92 backdrop-blur-md border-b border-slate-800/80'
          : 'bg-[#060B19]/80 backdrop-blur-sm border-b border-transparent'
      }`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-[72px] sm:h-20 flex items-center justify-between gap-6">
        {/* Zone 1: Commanding single-element Brand Wordmark */}
        <a
          href="#top"
          className="font-display text-2xl sm:text-[1.75rem] font-extrabold tracking-tight text-white whitespace-nowrap shrink-0 flex items-center gap-3 group"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden="true"
            className="w-8 h-8 sm:w-10 sm:h-10 shrink-0 transition-transform duration-200 group-hover:scale-105"
          >
            <rect width="24" height="24" rx="6" fill="#0F1936" stroke="#3B82F6" strokeWidth="1.6" />
            <path d="M12 4.6L18 17.4H14.8L12 11.1L9.2 17.4H6L12 4.6Z" fill="#3B82F6" />
            <circle cx="12" cy="16.7" r="1.9" fill="#14B8A6" />
          </svg>
          <span>
            AEO<span className="text-blue-400">Beacon</span>
          </span>
        </a>

        {/* Zone 2: Concise single-line navigation links */}
        <nav aria-label="Primary" className="hidden md:flex items-center gap-7">
          {NAV_LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              onClick={() => handleLinkClick(link.label)}
              className="text-sm font-medium text-slate-300 hover:text-white transition-colors whitespace-nowrap shrink-0 underline-offset-4 hover:underline"
            >
              {link.label}
            </a>
          ))}
        </nav>

        {/* Zone 3: Log in & Start Free actions */}
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              trackEvent('section_conversion', { section: 'navbar', label: 'Log in' });
              onLogIn('navbar');
            }}
            className="hidden sm:inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-200 hover:text-white bg-[#0B1224] hover:bg-[#111A36] border border-slate-700/80 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LogIn className="w-3.5 h-3.5 text-teal-400" />
            <span>Log in</span>
          </button>

          <button
            type="button"
            onClick={() => {
              trackEvent('section_conversion', { section: 'navbar', label: 'Start Free' });
              onStartFree('navbar');
            }}
            className="hidden sm:inline-flex items-center justify-center px-4 py-2 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Start Free
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-expanded={mobileOpen}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="md:hidden inline-flex items-center justify-center w-10 h-10 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800/70 transition-colors cursor-pointer"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="md:hidden bg-[#0B1224] border-b border-slate-800 px-4 py-4 space-y-2">
          {NAV_LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              onClick={() => handleLinkClick(link.label)}
              className="block px-3 py-2.5 text-sm font-medium text-slate-200 hover:text-white hover:bg-slate-800/60 rounded-lg"
            >
              {link.label}
            </a>
          ))}
          <div className="pt-2 grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                trackEvent('section_conversion', { section: 'navbar_mobile', label: 'Log in' });
                onLogIn('navbar_mobile');
              }}
              className="inline-flex items-center justify-center gap-1.5 py-2.5 px-4 text-sm font-medium text-slate-200 hover:text-white bg-[#060B19] border border-slate-700 rounded-lg transition-colors cursor-pointer"
            >
              <LogIn className="w-4 h-4 text-teal-400" />
              <span>Log in</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                trackEvent('section_conversion', { section: 'navbar_mobile', label: 'Start Free' });
                onStartFree('navbar_mobile');
              }}
              className="py-2.5 px-4 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors cursor-pointer"
            >
              Start Free
            </button>
          </div>
        </div>
      )}
    </header>
  );
}

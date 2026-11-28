import { useState, useEffect } from 'react';
import { X, ArrowRight, CheckCircle2, Mail, Building2, Globe } from 'lucide-react';
import { submitPublicLead } from '../lib/supabaseApi';
import { trackEvent } from '../lib/analytics';

interface EnterpriseSalesModalProps {
  isOpen: boolean;
  defaultEmail?: string;
  defaultName?: string;
  defaultDomain?: string;
  onClose: () => void;
  onSubmitted?: () => void;
}

export function EnterpriseSalesModal({
  isOpen,
  defaultEmail = '',
  defaultName = '',
  defaultDomain = '',
  onClose,
  onSubmitted,
}: EnterpriseSalesModalProps) {
  const [name, setName] = useState(defaultName);
  const [email, setEmail] = useState(defaultEmail);
  const [domain, setDomain] = useState(defaultDomain);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setName(defaultName);
    setEmail(defaultEmail);
    setDomain(defaultDomain === 'pending-setup.com' ? '' : defaultDomain);
    setNotes('');
    setSubmitted(false);
    setError('');
  }, [isOpen, defaultName, defaultEmail, defaultDomain]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const cleanName = name.trim();
    const cleanEmail = email.trim().toLowerCase();
    const cleanDomain = domain.trim().toLowerCase() || (cleanEmail.split('@')[1] ?? 'enterprise-inquiry');

    if (!cleanName) {
      setError('Please enter your name.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError('Please enter a valid work email address.');
      return;
    }

    setSubmitting(true);
    try {
      await submitPublicLead({
        type: 'register',
        name: cleanName,
        email: cleanEmail,
        domain: cleanDomain,
        plan: 'enterprise',
        sourceSection: 'pricing_enterprise_modal',
      });
      trackEvent('section_conversion', {
        section: 'pricing',
        label: 'enterprise_sales_inquiry',
      });
      setSubmitted(true);
      onSubmitted?.();
    } catch {
      setError('Unable to send inquiry right now. Please email sales@aeobeacon.com directly.');
    } finally {
      setSubmitting(false);
    }
  };

  const mailtoHref = `mailto:sales@aeobeacon.com?subject=${encodeURIComponent(
    'AEOBeacon Enterprise Plan Inquiry'
  )}&body=${encodeURIComponent(
    `Hi AEOBeacon Sales Team,\n\nI would like to discuss a custom Enterprise plan.\n\nName: ${name || ''}\nWork Email: ${email || ''}\nPrimary Domain: ${domain || ''}\nRequirements: ${notes || ''}\n`
  )}`;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="enterprise-sales-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
    >
      <div className="w-full max-w-lg bg-[#0B1224] text-slate-100 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-800 bg-[#0E1730] flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <Building2 className="w-5 h-5 text-teal-400" />
            <h2 id="enterprise-sales-title" className="font-display text-lg font-bold text-white">
              Contact Enterprise Sales
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Enterprise modal"
            className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6">
          {submitted ? (
            <div className="py-4 text-center space-y-4">
              <div className="inline-flex items-center justify-center w-12 h-12 rounded-full bg-teal-500/15 text-teal-400">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <h3 className="font-display text-xl font-bold text-white">
                Enterprise Inquiry Received
              </h3>
              <p className="text-xs text-slate-300 leading-relaxed max-w-md mx-auto">
                Thank you, <span className="font-semibold text-white">{name}</span>. Our solutions
                team will contact <span className="text-teal-300 font-semibold">{email}</span> with
                custom prompt volume pricing, SSO details, and SLA documentation.
              </p>
              <button
                type="button"
                onClick={onClose}
                className="px-5 py-2.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg cursor-pointer"
              >
                Close
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <p className="text-xs text-slate-300 leading-relaxed">
                Get unlimited workspace domains, custom daily prompt schedules, API exports, SSO,
                and a dedicated AEO strategist.
              </p>

              <form onSubmit={handleSubmit} className="space-y-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label htmlFor="ent-name" className="text-xs font-medium text-slate-300">
                      Full name
                    </label>
                    <input
                      id="ent-name"
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Alex Rivera"
                      className="w-full px-3.5 py-2 text-sm bg-[#060B19] border border-slate-700 rounded-lg text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="ent-email" className="text-xs font-medium text-slate-300">
                      Work email
                    </label>
                    <input
                      id="ent-email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="alex@company.com"
                      className="w-full px-3.5 py-2 text-sm bg-[#060B19] border border-slate-700 rounded-lg text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label htmlFor="ent-domain" className="text-xs font-medium text-slate-300">
                    Primary website domain
                  </label>
                  <div className="relative">
                    <Globe className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
                    <input
                      id="ent-domain"
                      type="text"
                      value={domain}
                      onChange={(e) => setDomain(e.target.value)}
                      placeholder="company.com"
                      className="w-full pl-9 pr-3.5 py-2 text-sm bg-[#060B19] border border-slate-700 rounded-lg text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label htmlFor="ent-notes" className="text-xs font-medium text-slate-300">
                    Prompt volume &amp; requirements (optional)
                  </label>
                  <textarea
                    id="ent-notes"
                    rows={3}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Number of domains, daily prompt targets, SSO or security review needs..."
                    className="w-full px-3.5 py-2 text-sm bg-[#060B19] border border-slate-700 rounded-lg text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                  />
                </div>

                {error && <p className="text-xs text-red-400">{error}</p>}

                <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
                  >
                    <span>{submitting ? 'Submitting...' : 'Request Custom Quote'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <a
                    href={mailtoHref}
                    className="inline-flex items-center justify-center gap-2 py-2.5 px-4 text-xs font-semibold text-slate-200 bg-[#060B19] hover:bg-[#111A36] border border-slate-700 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <Mail className="w-3.5 h-3.5 text-teal-400" />
                    <span>Email Sales</span>
                  </a>
                </div>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

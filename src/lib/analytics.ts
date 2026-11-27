export type AnalyticsEventName =
  | 'page_view'
  | 'hero_cta_click'
  | 'demo_video_play'
  | 'demo_video_complete'
  | 'interactive_demo_action'
  | 'free_audit_start'
  | 'free_audit_complete'
  | 'registration_start'
  | 'registration_complete'
  | 'pricing_interaction'
  | 'section_conversion'
  | 'web_vital';

export interface AttributionContext {
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
  referrer_domain: string | null;
  landing_path: string;
}

export interface TrackedEvent {
  event: AnalyticsEventName;
  section?: string;
  label?: string;
  metadata?: Record<string, string | number | boolean>;
  attribution: AttributionContext;
  timestamp: string;
}

const STORAGE_KEY = 'aeobeacon_analytics_events';
const ATTRIBUTION_KEY = 'aeobeacon_attribution';

function getAttribution(): AttributionContext {
  if (typeof window === 'undefined') {
    return {
      utm_source: null,
      utm_medium: null,
      utm_campaign: null,
      referrer_domain: null,
      landing_path: '/',
    };
  }

  try {
    const existing = window.sessionStorage.getItem(ATTRIBUTION_KEY);
    if (existing) {
      return JSON.parse(existing) as AttributionContext;
    }

    const params = new URLSearchParams(window.location.search);
    let referrerDomain: string | null = null;
    if (document.referrer) {
      try {
        referrerDomain = new URL(document.referrer).hostname;
      } catch {
        referrerDomain = null;
      }
    }

    const attribution: AttributionContext = {
      utm_source: params.get('utm_source'),
      utm_medium: params.get('utm_medium'),
      utm_campaign: params.get('utm_campaign'),
      referrer_domain: referrerDomain,
      landing_path: window.location.pathname,
    };

    window.sessionStorage.setItem(ATTRIBUTION_KEY, JSON.stringify(attribution));
    return attribution;
  } catch {
    return {
      utm_source: null,
      utm_medium: null,
      utm_campaign: null,
      referrer_domain: null,
      landing_path: '/',
    };
  }
}

export function trackEvent(
  event: AnalyticsEventName,
  payload?: {
    section?: string;
    label?: string;
    metadata?: Record<string, string | number | boolean>;
  }
): void {
  if (typeof window === 'undefined') return;

  const entry: TrackedEvent = {
    event,
    section: payload?.section,
    label: payload?.label,
    metadata: payload?.metadata,
    attribution: getAttribution(),
    timestamp: new Date().toISOString(),
  };

  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    const list: TrackedEvent[] = raw ? (JSON.parse(raw) as TrackedEvent[]) : [];
    const next = [...list.slice(-49), entry];
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota or private-mode restrictions
  }

  // Automatic Supabase Edge Function analytics forwarding (non-blocking)
  const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL || '').trim().replace(/\/$/, '');
  const supabaseKey = (
    import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    import.meta.env.VITE_SUPABASE_ANON_KEY ||
    ''
  ).trim();
  if (supabaseUrl && supabaseKey) {
    fetch(`${supabaseUrl}/functions/v1/public-ingest`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: supabaseKey,
        Authorization: `Bearer ${supabaseKey}`,
      },
      keepalive: true,
      body: JSON.stringify({
        action: 'analytics',
        ...entry,
      }),
    }).catch(() => {
      // Non-blocking background telemetry
    });
  }

  const win = window as unknown as { dataLayer?: Array<Record<string, unknown>> };
  if (Array.isArray(win.dataLayer)) {
    win.dataLayer.push({
      event: entry.event,
      section: entry.section,
      label: entry.label,
      ...entry.metadata,
      ...entry.attribution,
    });
  }
}

export function initWebVitalsMonitoring(): () => void {
  if (typeof window === 'undefined') {
    return () => {};
  }

  trackEvent('page_view', { section: 'landing', label: window.location.pathname });

  if (typeof PerformanceObserver === 'undefined') {
    return () => {};
  }

  const observers: PerformanceObserver[] = [];

  try {
    const lcpObserver = new PerformanceObserver((list) => {
      const entries = list.getEntries();
      const last = entries[entries.length - 1];
      if (last) {
        trackEvent('web_vital', {
          section: 'performance',
          label: 'LCP',
          metadata: { value_ms: Math.round(last.startTime) },
        });
      }
    });
    lcpObserver.observe({ type: 'largest-contentful-paint', buffered: true });
    observers.push(lcpObserver);
  } catch {
    // Unsupported entry type
  }

  try {
    let clsScore = 0;
    const clsObserver = new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as Array<
        PerformanceEntry & { hadRecentInput?: boolean; value?: number }
      >) {
        if (!entry.hadRecentInput && typeof entry.value === 'number') {
          clsScore += entry.value;
        }
      }
      trackEvent('web_vital', {
        section: 'performance',
        label: 'CLS',
        metadata: { score: Number(clsScore.toFixed(4)) },
      });
    });
    clsObserver.observe({ type: 'layout-shift', buffered: true });
    observers.push(clsObserver);
  } catch {
    // Unsupported entry type
  }

  return () => {
    observers.forEach((obs) => obs.disconnect());
  };
}

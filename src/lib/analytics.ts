import { getSupabaseClient } from './supabaseClient';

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
  | 'dashboard_tab_click'
  | 'platform_filter'
  | 'live_audit_run'
  | 'report_export'
  | 'workspace_setup_saved'
  | 'optimization_task_toggled'
  | 'user_signed_in'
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
const SESSION_ID_KEY = 'aeobeacon_session_id';

export function getAnalyticsSessionId(): string {
  if (typeof window === 'undefined') return '';
  try {
    const existing = window.sessionStorage.getItem(SESSION_ID_KEY);
    if (existing && /^[a-zA-Z0-9_-]{8,64}$/.test(existing)) {
      return existing;
    }
    const generated =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID().replace(/-/g, '')
        : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
    window.sessionStorage.setItem(SESSION_ID_KEY, generated);
    return generated;
  } catch {
    return '';
  }
}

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

async function dispatchTelemetry(entry: TrackedEvent, sessionId: string): Promise<void> {
  const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL || '').trim().replace(/\/$/, '');
  const supabaseKey = (
    import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    import.meta.env.VITE_SUPABASE_ANON_KEY ||
    ''
  ).trim();
  if (!supabaseUrl || !supabaseKey) return;

  const client = getSupabaseClient();
  let accessToken: string | null = null;

  if (client) {
    try {
      const { data: sessionData } = await client.auth.getSession();
      accessToken = sessionData.session?.access_token ?? null;
      if (accessToken) {
        const { error: rpcErr } = await client.rpc('record_user_event', {
          p_event_name: entry.event,
          p_section: entry.section || 'general',
          p_label: entry.label || '',
          p_metadata: entry.metadata ?? {},
          p_session_id: sessionId || null,
          p_utm_source: entry.attribution.utm_source,
          p_utm_medium: entry.attribution.utm_medium,
          p_utm_campaign: entry.attribution.utm_campaign,
          p_referrer_domain: entry.attribution.referrer_domain,
          p_landing_path: entry.attribution.landing_path,
        });
        if (!rpcErr) {
          return;
        }
      }
    } catch {
      // Fall through to Edge Function ingestion
    }
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    apikey: supabaseKey,
  };
  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }

  try {
    await fetch(`${supabaseUrl}/functions/v1/public-ingest`, {
      method: 'POST',
      headers,
      keepalive: true,
      body: JSON.stringify({
        action: 'analytics',
        sessionId,
        ...entry,
      }),
    });
  } catch {
    // Non-blocking background telemetry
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

  const sessionId = getAnalyticsSessionId();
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

  void dispatchTelemetry(entry, sessionId).catch(() => {
    // Non-blocking background telemetry
  });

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

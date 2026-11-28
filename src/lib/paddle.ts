import {
  PADDLE_CLIENT_TOKEN,
  PADDLE_ENVIRONMENT,
} from '../config/paddle';

export interface PaddleEventData {
  name?: string;
  data?: Record<string, unknown>;
}

interface PaddleCheckoutOpenOptions {
  items: Array<{ priceId: string; quantity: number }>;
  customer?: { email: string };
  customData?: Record<string, unknown>;
  settings?: {
    displayMode?: 'overlay' | 'inline';
    theme?: 'light' | 'dark';
    locale?: string;
    allowLogout?: boolean;
  };
}

interface PaddleGlobal {
  Environment: {
    set: (env: 'sandbox' | 'production') => void;
  };
  Initialize: (options: {
    token: string;
    eventCallback?: (event: PaddleEventData) => void;
  }) => void;
  Checkout: {
    open: (options: PaddleCheckoutOpenOptions) => void;
  };
}

declare global {
  interface Window {
    Paddle?: PaddleGlobal;
  }
}

const PADDLE_SCRIPT_SRC = 'https://cdn.paddle.com/paddle/v2/paddle.js';

let scriptLoadPromise: Promise<boolean> | null = null;
let paddleInitialized = false;
let currentEventCallback: ((event: PaddleEventData) => void) | null = null;

export function setPaddleEventCallback(cb: ((event: PaddleEventData) => void) | null) {
  currentEventCallback = cb;
}

export function loadPaddleScript(): Promise<boolean> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.resolve(false);
  }
  if (window.Paddle) {
    return Promise.resolve(true);
  }
  if (scriptLoadPromise) {
    return scriptLoadPromise;
  }

  scriptLoadPromise = new Promise<boolean>((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-paddle-js="true"]');
    if (existing) {
      if (window.Paddle) {
        resolve(true);
        return;
      }
      existing.addEventListener('load', () => resolve(Boolean(window.Paddle)), { once: true });
      existing.addEventListener('error', () => resolve(false), { once: true });
      return;
    }

    const script = document.createElement('script');
    script.src = PADDLE_SCRIPT_SRC;
    script.async = true;
    script.setAttribute('data-paddle-js', 'true');
    script.onload = () => resolve(Boolean(window.Paddle));
    script.onerror = () => {
      scriptLoadPromise = null;
      resolve(false);
    };
    document.head.appendChild(script);
  });

  return scriptLoadPromise;
}

export async function initPaddleBilling(
  onEvent?: (event: PaddleEventData) => void
): Promise<boolean> {
  if (onEvent) {
    currentEventCallback = onEvent;
  }
  const loaded = await loadPaddleScript();
  if (!loaded || !window.Paddle) {
    return false;
  }
  if (!paddleInitialized) {
    window.Paddle.Environment.set(PADDLE_ENVIRONMENT);
    window.Paddle.Initialize({
      token: PADDLE_CLIENT_TOKEN,
      eventCallback: (event) => {
        currentEventCallback?.(event);
      },
    });
    paddleInitialized = true;
  }
  return true;
}

export async function openPaddleCheckout(params: {
  priceId: string;
  email: string;
  userId: string;
}): Promise<void> {
  const ready = await initPaddleBilling();
  if (!ready || !window.Paddle) {
    throw new Error('Unable to load Paddle Checkout right now. Please refresh and try again.');
  }
  window.Paddle.Checkout.open({
    items: [{ priceId: params.priceId, quantity: 1 }],
    customer: {
      email: params.email,
    },
    customData: {
      userId: params.userId,
    },
    settings: {
      displayMode: 'overlay',
      theme: 'dark',
      locale: 'en',
      allowLogout: false,
    },
  });
}

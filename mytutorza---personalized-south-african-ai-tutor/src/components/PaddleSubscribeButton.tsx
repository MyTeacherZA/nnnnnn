import React, { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';

declare global {
  interface Window {
    Paddle?: any;
  }
}

let paddlePromise: Promise<void> | null = null;
let paddleInitialized = false;
let activeEventHandler: ((evt: any) => void) | null = null;

/** Paddle.Initialize() must run exactly once per page load. */
function initPaddle(clientToken: string, environment: string) {
  if (paddleInitialized || !window.Paddle) return;
  if (environment === 'sandbox') window.Paddle.Environment?.set?.('sandbox');
  window.Paddle.Initialize({
    token: clientToken,
    eventCallback: (evt: any) => {
      try {
        activeEventHandler?.(evt);
      } catch {
        /* ignore handler errors */
      }
    },
  });
  paddleInitialized = true;
}

function loadPaddleScript(): Promise<void> {
  if (window.Paddle) return Promise.resolve();
  if (paddlePromise) return paddlePromise;
  paddlePromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://cdn.paddle.com/paddle/v2/paddle.js';
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Paddle.js failed to load'));
    document.head.appendChild(script);
  });
  return paddlePromise;
}

interface Props {
  clientToken: string;
  environment: 'sandbox' | 'live' | string;
  priceId: string;
  planKey: string;
  email: string;
  userId?: string;
  onSuccess: () => void;
  onError: (message: string) => void;
}

export const PaddleSubscribeButton: React.FC<Props> = ({
  clientToken,
  environment,
  priceId,
  planKey,
  email,
  userId,
  onSuccess,
  onError,
}) => {
  const [loading, setLoading] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (!clientToken || !priceId) return;
    loadPaddleScript()
      .then(() => {
        if (cancelled || !window.Paddle) return;
        initPaddle(clientToken, environment);
        setReady(true);
      })
      .catch(() => {
        if (!cancelled) onError('Could not load Paddle checkout. Please try again.');
      });
    return () => {
      cancelled = true;
    };
  }, [clientToken, environment, priceId, onError]);

  const openCheckout = async () => {
    if (!window.Paddle || !priceId || !clientToken) return;
    setLoading(true);
    try {
      const handler = async (evt: any) => {
        const name = evt?.name || evt?.type;
        if (name === 'checkout.closed') {
          setLoading(false);
          return;
        }
        if (name !== 'checkout.completed') return;
        try {
          const txId = evt?.data?.transaction_id || evt?.data?.transaction?.id;
          if (txId) {
            const res = await fetch('/api/billing/paddle/confirm', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ transactionId: txId, email }),
            });
            const json = await res.json();
            if (!res.ok || json?.success === false) {
              onError(json?.error || 'Could not confirm your Paddle subscription.');
              return;
            }
          }
          onSuccess();
        } catch (err: any) {
          onError(err?.message || 'Could not confirm your Paddle subscription.');
        } finally {
          window.Paddle?.Checkout?.close?.();
          setLoading(false);
        }
      };

      activeEventHandler = handler;
      initPaddle(clientToken, environment);
      window.Paddle.Checkout.open({
        items: [{ priceId, quantity: 1 }],
        customer: email ? { email } : undefined,
        customData: { email, userId: userId || '', planKey },
        settings: {
          displayMode: 'overlay',
          theme: 'dark',
          successUrl: `${window.location.origin}/?paddle=success`,
        },
      });
    } catch (err: any) {
      setLoading(false);
      onError(err?.message || 'Could not open Paddle checkout.');
    }
  };

  if (!priceId || !clientToken) {
    return <p className="text-xs text-rose-300">This Paddle plan is not configured yet.</p>;
  }

  return (
    <button
      type="button"
      onClick={openCheckout}
      disabled={!ready || loading}
      className="w-full mt-3 px-4 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-sm font-black disabled:opacity-60 inline-flex items-center justify-center gap-2"
    >
      {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
      {loading ? 'Confirming…' : 'Subscribe with Paddle (primary)'}
    </button>
  );
};

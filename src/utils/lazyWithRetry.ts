import React, { ComponentType } from 'react';

const CHUNK_RELOAD_KEY = 'hostel_ease_chunk_reload_ts';

export function isChunkLoadError(err: any): boolean {
  const msg = String(err?.message || err || '').toLowerCase();
  return (
    msg.includes('failed to fetch dynamically imported module') ||
    msg.includes('importing a module script failed') ||
    msg.includes('loading chunk') ||
    msg.includes('error loading dynamically imported module') ||
    msg.includes('mime type')
  );
}

async function importWithBackoff<T extends ComponentType<any>>(
  importer: () => Promise<{ default: T }>,
  retries: number = 2,
  delayMs: number = 350,
  allowAutoReload: boolean = true
): Promise<{ default: T }> {
  let lastError: any;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await importer();
    } catch (err: any) {
      lastError = err;
      if (attempt < retries) {
        await new Promise(resolve => setTimeout(resolve, delayMs * (attempt + 1)));
        continue;
      }
    }
  }

  // If deployment updated chunk hashes while user had an old tab open,
  // allow one automatic clean reload per 30 seconds to fetch the new bundle manifest.
  if (allowAutoReload && typeof window !== 'undefined' && isChunkLoadError(lastError)) {
    try {
      const lastReload = Number(sessionStorage.getItem(CHUNK_RELOAD_KEY) || '0');
      if (!lastReload || Date.now() - lastReload > 30000) {
        sessionStorage.setItem(CHUNK_RELOAD_KEY, String(Date.now()));
        window.location.reload();
        // Keep Suspense pending briefly while browser navigates
        return await new Promise<{ default: T }>(() => {});
      }
    } catch {}
  }

  throw lastError;
}

/**
 * Resilient React.lazy wrapper that retries transient network/chunk errors
 * before surfacing an error to the portal-specific ErrorBoundary.
 */
export function lazyWithRetry<T extends ComponentType<any>>(
  importer: () => Promise<{ default: T }>,
  retries: number = 2,
  delayMs: number = 350
): React.LazyExoticComponent<T> {
  return React.lazy(() => importWithBackoff(importer, retries, delayMs, true));
}

export interface RetryableLazyOptions {
  retries?: number;
  delayMs?: number;
  allowAutoReload?: boolean;
}

/**
 * Retry-aware lazy component loader that solves React.lazy's permanent rejection cache.
 * When `retryKey` increments (e.g. user clicks "Try Again" on a portal ErrorBoundary),
 * a fresh React.lazy instance is created so the dynamic import is genuinely re-attempted.
 * Once loaded, the resolved component is cached for instant subsequent renders.
 */
export function createRetryableLazy<T extends ComponentType<any>>(
  importer: () => Promise<{ default: T }>,
  options: RetryableLazyOptions = {}
): React.FC<React.ComponentProps<T> & { retryKey?: number | string }> {
  const { retries = 2, delayMs = 350, allowAutoReload = true } = options;
  let resolvedComponent: T | null = null;
  let activeRetryKey: number | string | undefined = undefined;
  let activeLazy: React.LazyExoticComponent<T> | null = null;

  const RetryableLazyComponent: React.FC<React.ComponentProps<T> & { retryKey?: number | string }> = ({
    retryKey = 0,
    ...restProps
  }) => {
    if (resolvedComponent) {
      const Loaded = resolvedComponent as ComponentType<any>;
      return React.createElement(Loaded, restProps as any);
    }

    if (!activeLazy || activeRetryKey !== retryKey) {
      activeRetryKey = retryKey;
      activeLazy = React.lazy(async () => {
        const mod = await importWithBackoff(importer, retries, delayMs, allowAutoReload);
        resolvedComponent = mod.default;
        return mod;
      });
    }

    const LazyComp = activeLazy as ComponentType<any>;
    return React.createElement(LazyComp, restProps as any);
  };

  return RetryableLazyComponent;
}

import React, { ComponentType } from 'react';

const CHUNK_RELOAD_KEY = 'hostel_ease_chunk_reload_ts';

function isChunkLoadError(err: any): boolean {
  const msg = String(err?.message || err || '').toLowerCase();
  return (
    msg.includes('failed to fetch dynamically imported module') ||
    msg.includes('importing a module script failed') ||
    msg.includes('loading chunk') ||
    msg.includes('error loading dynamically imported module') ||
    msg.includes('mime type')
  );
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
  return React.lazy(async () => {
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
    if (typeof window !== 'undefined' && isChunkLoadError(lastError)) {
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
  });
}

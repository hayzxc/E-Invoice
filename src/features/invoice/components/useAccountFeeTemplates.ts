'use client';

import { useCallback, useEffect, useState } from 'react';
import { fetchFeeTemplates } from '../client/feeTemplateApi';
import type { SavedFeeTemplate } from '../types';

export type FeeTemplatesLoadState = 'loading' | 'ready' | 'failed';

/**
 * The signed-in account's saved fee packages, read from the server. A failed refresh keeps the
 * list already shown; only a first load that fails reports 'failed' (the UI offers a retry).
 */
export function useAccountFeeTemplates(onSessionExpired: () => void) {
  const [templates, setTemplates] = useState<SavedFeeTemplate[]>([]);
  const [loadState, setLoadState] = useState<FeeTemplatesLoadState>('loading');

  const reload = useCallback(async () => {
    setLoadState((prev) => (prev === 'ready' ? 'ready' : 'loading'));
    const result = await fetchFeeTemplates();
    if (result.status === 'ok') {
      setTemplates(result.items);
      setLoadState('ready');
      return;
    }
    if (result.status === 'unauthenticated') {
      onSessionExpired();
    }
    setLoadState((prev) => (prev === 'ready' ? 'ready' : 'failed'));
  }, [onSessionExpired]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { templates, loadState, reload };
}

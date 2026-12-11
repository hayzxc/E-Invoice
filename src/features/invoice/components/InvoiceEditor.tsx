'use client';

import dynamic from 'next/dynamic';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch } from 'react-hook-form';
import { ChevronDown, FilePlus2, Loader2, Save } from 'lucide-react';
import { DEFAULT_PPH_RATE_BPS } from '../constants';
import {
  createDefaultSettings,
  createEmptyDraft,
  createEmptyPalletsDraft,
  resolveBankOnTaxChange,
} from '../defaults';
import {
  cloneLinesWithFreshIds,
  feeTemplateInputFromDraft,
  filterFeeTemplatesByType,
  formatImportSummary,
} from '../logic/feeTemplates';
import { hasFormContent, withAccountInitials } from '../logic/accountInitials';
import { formatRupiah } from '../logic/formatRupiah';
import {
  removeMessrsMemoryEntry,
  upsertMessrsMemory,
  type MessrsMemoryEntry,
} from '../logic/messrsMemory';
import {
  syncContainerFumigationLines,
  upsertPresetFromLine,
  type ConsignmentSyncInput,
} from '../logic/presetLines';
import { computeTotals } from '../logic/totals';
import { buildInvoiceView } from '../logic/viewModel';
import { PALLETS_PRESETS } from '../presets';
import {
  ALPHA_AGRO_SAMPLE,
  ARSANTA_CAFAM_SAMPLE,
  LCL_BINAKARYA_SAMPLE,
  PALLETS_INDOKOM_SAMPLE,
} from '../samples';
import { SessionExpiredNotice } from '@/features/auth/components/SessionExpiredNotice';
import {
  deleteFeeTemplateRemote,
  importSavedTemplates,
  saveFeeTemplateRemote,
} from '../client/feeTemplateApi';
import { fetchNextInvoiceNumber, loadInvoiceForRevision, saveInvoice } from '../client/invoiceApi';
import {
  createInvoiceDraftSchema,
  feeTemplateInputSchema,
  invoiceSchema,
  type FeeTemplateInput,
} from '../schema';
import { clearDraft, loadDraft, saveDraft } from '../storage/draftStorage';
import {
  hasDecidedLocalImport,
  loadFeeTemplates,
  markLocalImportDecided,
} from '../storage/feeTemplateStorage';
import { loadMessrsMemory, saveMessrsMemory } from '../storage/messrsMemoryStorage';
import { loadSettings, saveSettings } from '../storage/settingsStorage';
import type {
  AppSettings,
  EditorSession,
  InvoiceDraft,
  InvoiceLine,
  InvoiceTemplateType,
  SavedFeeTemplate,
} from '../types';
import { AppHeader } from './AppHeader';
import { ConfirmDialog } from './ConfirmDialog';
import { LetterheadStampToggle } from './LetterheadStampToggle';
import { LineItemsEditor } from './LineItemsEditor';
import { LocalFeeTemplatesOffer } from './LocalFeeTemplatesOffer';
import { TotalsPanel } from './TotalsPanel';
import { useAccountFeeTemplates } from './useAccountFeeTemplates';
import { FumigationSection } from './sections/FumigationSection';
import { HeaderSection } from './sections/HeaderSection';
import { MessrsSection } from './sections/MessrsSection';
import { PaymentSection } from './sections/PaymentSection';
import { ShippingSection } from './sections/ShippingSection';

const DynamicPreviewPane = dynamic(() => import('./PreviewPane').then((mod) => mod.PreviewPane), {
  ssr: false,
  loading: () => (
    <div className="flex h-full min-h-[320px] items-center justify-center rounded-[6px] border border-[var(--border)] bg-[var(--surface)] text-[13px] text-[var(--muted)]">
      Memuat komponen preview...
    </div>
  ),
});

function formatSavedTime(date: Date): string {
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

function countFormErrors(obj: unknown): number {
  if (!obj || typeof obj !== 'object') {
    return 0;
  }
  if ('message' in obj && typeof (obj as { message?: unknown }).message === 'string') {
    return 1;
  }
  return Object.values(obj).reduce<number>((sum, val) => sum + countFormErrors(val), 0);
}

function consignmentSignature(consignment: ConsignmentSyncInput): string {
  return JSON.stringify([
    consignment.containerCount,
    consignment.containerSize,
    consignment.extraContainers ?? [],
  ]);
}

export function InvoiceEditor({
  defaultTemplateType = 'fumigation',
  userId,
  userDisplayName,
  preparerInitials,
}: {
  defaultTemplateType?: InvoiceTemplateType;
  /** The signed-in account: its saved fee packages, and its answer to the local import offer. */
  userId: string;
  userDisplayName: string;
  /** The signed-in user's initials; every new empty draft starts with them. */
  preparerInitials: string;
}) {
  const [settings, setSettings] = useState<AppSettings>(() => createDefaultSettings());
  // Settings for building empty drafts only, never saved: the browser-wide default initials give
  // way to the signed-in user's own.
  const draftSettings = useMemo(
    () => ({ ...settings, defaultPreparerInitials: preparerInitials }),
    [settings, preparerInitials],
  );
  const [messrsMemory, setMessrsMemory] = useState<MessrsMemoryEntry[]>([]);
  const [storageAvailable, setStorageAvailable] = useState(true);
  const [savedAtText, setSavedAtText] = useState<string>('');
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [mobileTab, setMobileTab] = useState<'form' | 'preview'>('form');
  const [sampleMenuOpen, setSampleMenuOpen] = useState(false);
  const [downloading, setDownloading] = useState(false);
  // Set synchronously, unlike `downloading`: a second click that passes validation before the
  // re-render would otherwise POST again and record the same invoice twice.
  const saveInFlightRef = useRef(false);
  const [validationSummary, setValidationSummary] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<
    null | { type: 'new' } | { type: 'sample'; sample: 'alpha' | 'arsanta' | 'lcl' | 'pallets' }
  >(null);
  const [session, setSession] = useState<EditorSession>({ mode: 'create' });
  const [sessionExpired, setSessionExpired] = useState(false);
  const handleSessionExpired = useCallback(() => setSessionExpired(true), []);
  const {
    templates: feeTemplates,
    loadState: feeTemplatesLoadState,
    reload: reloadFeeTemplates,
  } = useAccountFeeTemplates(handleSessionExpired);
  // Packages still kept in this browser from before they were stored per account.
  const [localFeeTemplates, setLocalFeeTemplates] = useState<SavedFeeTemplate[]>([]);
  const [importingLocal, setImportingLocal] = useState(false);
  const [pendingOverwrite, setPendingOverwrite] = useState<FeeTemplateInput | null>(null);
  const [pendingFeeTemplateDelete, setPendingFeeTemplateDelete] = useState<SavedFeeTemplate | null>(
    null,
  );
  // 0 until a create session needs a number preview; bumped for each new create session.
  const [numberPreviewRequest, setNumberPreviewRequest] = useState(0);

  const sampleMenuRef = useRef<HTMLDivElement>(null);
  const formContainerRef = useRef<HTMLDivElement>(null);

  const form = useForm<InvoiceDraft>({
    resolver: zodResolver(session.mode === 'create' ? createInvoiceDraftSchema : invoiceSchema),
    mode: 'onBlur',
    defaultValues:
      defaultTemplateType === 'pallets'
        ? createEmptyPalletsDraft(draftSettings)
        : createEmptyDraft(draftSettings),
  });

  const {
    register,
    control,
    reset,
    setValue,
    trigger,
    handleSubmit,
    formState: { errors },
  } = form;

  const watchedDraft = useWatch({ control }) as InvoiceDraft;

  const activeTemplateType: InvoiceTemplateType = watchedDraft.templateType ?? defaultTemplateType;

  const [debouncedDraft, setDebouncedDraft] = useState<InvoiceDraft>(watchedDraft);
  const initializedRef = useRef(false);
  const syncedConsignmentRef = useRef('');
  // Bumped for every draft put into the form; sections keyed on it drop their local UI state.
  const [formLoadCount, setFormLoadCount] = useState(0);

  // Every draft put into the form marks its consignment as already synced, so opening a saved
  // invoice never rewrites its Fumigation lines; only a later Consignment edit does.
  const loadDraftIntoForm = useCallback(
    (draft: InvoiceDraft) => {
      syncedConsignmentRef.current = consignmentSignature(draft);
      reset(draft);
      setDebouncedDraft(draft);
      setFormLoadCount((count) => count + 1);
    },
    [reset],
  );

  // Declared before the loading effect: on mount it must still see initializedRef as false.
  useEffect(() => {
    if (!initializedRef.current) {
      return;
    }
    const consignment = {
      containerCount: watchedDraft.containerCount,
      containerSize: watchedDraft.containerSize,
      extraContainers: watchedDraft.extraContainers,
    };
    const signature = consignmentSignature(consignment);
    if (signature === syncedConsignmentRef.current) {
      return;
    }
    syncedConsignmentRef.current = signature;
    if (activeTemplateType === 'pallets') {
      return;
    }
    const synced = syncContainerFumigationLines(watchedDraft.lines, settings.presets, consignment);
    if (synced !== watchedDraft.lines) {
      setValue('lines', synced, { shouldDirty: true, shouldValidate: true });
    }
  }, [
    activeTemplateType,
    watchedDraft.containerCount,
    watchedDraft.containerSize,
    watchedDraft.extraContainers,
    watchedDraft.lines,
    settings.presets,
    setValue,
  ]);

  // Preview only: the server assigns the final number on save (first save wins). Re-runs for every
  // new create session and every PPN switch; aborting the previous request keeps a slow answer for
  // the other tax mode from overwriting the current one.
  useEffect(() => {
    if (numberPreviewRequest === 0 || session.mode !== 'create') {
      return;
    }
    const controller = new AbortController();
    void (async () => {
      const suggested = await fetchNextInvoiceNumber(watchedDraft.ppnEnabled, {
        signal: controller.signal,
      });
      if (controller.signal.aborted) {
        return;
      }
      if (suggested.status === 'unauthenticated') {
        setSessionExpired(true);
      }
      setValue('invoiceNumber', suggested.status === 'ok' ? suggested.invoiceNumber : '');
    })();
    return () => controller.abort();
  }, [numberPreviewRequest, session.mode, watchedDraft.ppnEnabled, setValue]);

  useEffect(() => {
    const loadedSettings = loadSettings();
    setSettings(loadedSettings.settings);
    setMessrsMemory(loadMessrsMemory());
    if (!hasDecidedLocalImport(userId)) {
      setLocalFeeTemplates(loadFeeTemplates());
    }

    const loadedDraft = loadDraft(
      { ...loadedSettings.settings, defaultPreparerInitials: preparerInitials },
      defaultTemplateType,
    );
    setStorageAvailable(loadedDraft.storageAvailable);
    if (loadedDraft.corrupted) {
      setToastMessage('Draft tersimpan rusak dan telah dikembalikan ke bawaan.');
    }
    loadDraftIntoForm(withAccountInitials(loadedDraft.draft, preparerInitials));
    initializedRef.current = true;

    const editId = new URLSearchParams(window.location.search).get('editId');
    if (!editId) {
      setNumberPreviewRequest((request) => request + 1);
      return;
    }
    void (async () => {
      const loaded = await loadInvoiceForRevision(editId);
      if (loaded.status === 'unauthenticated') {
        setSessionExpired(true);
        return;
      }
      if (loaded.status === 'not_found') {
        // Deleted in Pencatatan. Start a real create session: without it the number preview
        // never runs, so the number would stay frozen across PPN switches.
        window.history.replaceState(null, '', window.location.pathname);
        setNumberPreviewRequest((request) => request + 1);
        setToastMessage(
          'Invoice yang akan direvisi sudah dihapus. Form dibuka sebagai invoice baru.',
        );
        return;
      }
      if (loaded.status === 'failed') {
        // Possibly temporary: keep ?editId so reloading the page retries the revision.
        setToastMessage(
          'Gagal memuat invoice untuk direvisi. Muat ulang halaman untuk mencoba lagi.',
        );
        return;
      }
      loadDraftIntoForm(loaded.draft);
      setSession(loaded.session);
      setToastMessage(`Mode revisi: Invoice ${loaded.session.originalInvoiceNumber} dimuat.`);
    })();
    // preparerInitials and userId come from the server render, so they are fixed for this page load.
  }, [defaultTemplateType, loadDraftIntoForm, preparerInitials, userId]);

  useEffect(() => {
    if (!toastMessage) {
      return;
    }
    const timer = window.setTimeout(() => setToastMessage(null), 5000);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedDraft(watchedDraft);
    }, 500);
    return () => window.clearTimeout(timer);
  }, [watchedDraft]);

  useEffect(() => {
    if (!initializedRef.current || !storageAvailable) {
      return;
    }
    const timer = window.setTimeout(() => {
      const ok = saveDraft(watchedDraft, defaultTemplateType);
      if (ok) {
        setSavedAtText(`Draft tersimpan ${formatSavedTime(new Date())}`);
      } else {
        setStorageAvailable(false);
      }
    }, 800);
    return () => window.clearTimeout(timer);
  }, [defaultTemplateType, watchedDraft, storageAvailable]);

  useEffect(() => {
    if (!sampleMenuOpen) {
      return;
    }
    const handleClickOutside = (event: MouseEvent) => {
      if (sampleMenuRef.current && !sampleMenuRef.current.contains(event.target as Node)) {
        setSampleMenuOpen(false);
      }
    };
    const handleEsc = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setSampleMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      window.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [sampleMenuOpen]);

  const previewView = useMemo(
    () => buildInvoiceView(debouncedDraft, settings),
    [debouncedDraft, settings],
  );

  const liveTotals = useMemo(() => computeTotals(watchedDraft), [watchedDraft]);

  const startCreateSession = useCallback(
    (draft: InvoiceDraft) => {
      loadDraftIntoForm(draft);
      setValidationSummary(null);
      setSession({ mode: 'create' });
      window.history.replaceState(null, '', window.location.pathname);
      setNumberPreviewRequest((request) => request + 1);
    },
    [loadDraftIntoForm],
  );

  const applyNewInvoice = useCallback(() => {
    clearDraft(defaultTemplateType);
    startCreateSession(
      defaultTemplateType === 'pallets'
        ? createEmptyPalletsDraft(draftSettings)
        : createEmptyDraft(draftSettings),
    );
  }, [defaultTemplateType, draftSettings, startCreateSession]);

  const applySample = useCallback(
    (sampleKey: 'alpha' | 'arsanta' | 'lcl' | 'pallets') => {
      const sample =
        sampleKey === 'alpha'
          ? ALPHA_AGRO_SAMPLE
          : sampleKey === 'arsanta'
            ? ARSANTA_CAFAM_SAMPLE
            : sampleKey === 'lcl'
              ? LCL_BINAKARYA_SAMPLE
              : PALLETS_INDOKOM_SAMPLE;
      startCreateSession({
        ...sample,
        messrs: [...sample.messrs],
        certificateNumbers: [...sample.certificateNumbers],
        bank: { ...sample.bank },
        lines: sample.lines.map((l) => ({ ...l })),
      });
    },
    [startCreateSession],
  );

  const requestNewInvoice = () => {
    if (hasFormContent(watchedDraft)) {
      setPendingAction({ type: 'new' });
    } else {
      applyNewInvoice();
    }
  };

  const requestSample = (sample: 'alpha' | 'arsanta' | 'lcl' | 'pallets') => {
    setSampleMenuOpen(false);
    if (hasFormContent(watchedDraft)) {
      setPendingAction({ type: 'sample', sample });
    } else {
      applySample(sample);
    }
  };

  const handleConfirmAction = () => {
    if (!pendingAction) {
      return;
    }
    if (pendingAction.type === 'new') {
      applyNewInvoice();
    } else {
      applySample(pendingAction.sample);
    }
    setPendingAction(null);
  };

  // The header switch and the fee-section switch are two views of this one field; the number
  // preview effect follows it to the matching PPN / Non-PPN sequence.
  const applyPpnWithDefaultBank = useCallback(
    (next: boolean) => {
      setValue('ppnEnabled', next, { shouldDirty: true, shouldValidate: true });
      const nextBank = resolveBankOnTaxChange(watchedDraft.bank, next);
      if (nextBank !== watchedDraft.bank) {
        setValue('bank.bankName', nextBank.bankName, { shouldDirty: true, shouldValidate: true });
        setValue('bank.accountName', nextBank.accountName, {
          shouldDirty: true,
          shouldValidate: true,
        });
        setValue('bank.accountNumber', nextBank.accountNumber, {
          shouldDirty: true,
          shouldValidate: true,
        });
      }
    },
    [setValue, watchedDraft.bank],
  );

  const handlePpnChange = (next: boolean) => applyPpnWithDefaultBank(next);

  const handleLetterheadStampChange = (next: boolean) => {
    const nextSettings: AppSettings = { ...settings, letterheadAndStamp: next };
    setSettings(nextSettings);
    if (!saveSettings(nextSettings)) {
      setToastMessage('Pilihan kop & stempel gagal disimpan di penyimpanan browser.');
    }
  };

  const recordMessrsMemory = useCallback((lines: string[]) => {
    setMessrsMemory((prev) => {
      const next = upsertMessrsMemory(prev, lines);
      if (next !== prev) {
        saveMessrsMemory(next);
      }
      return next;
    });
  }, []);

  const handleSaveLineAsPreset = useCallback(
    (line: InvoiceLine) => {
      const targetPresets =
        activeTemplateType === 'pallets'
          ? (settings.palletsPresets ?? PALLETS_PRESETS)
          : settings.presets;
      const result = upsertPresetFromLine(targetPresets, line, watchedDraft.containerSize);
      if (result.status === 'invalid') {
        setToastMessage('Isi deskripsi biaya terlebih dahulu sebelum menyimpan modul.');
        return;
      }
      if (result.status === 'unchanged') {
        return;
      }

      const nextSettings: AppSettings =
        activeTemplateType === 'pallets'
          ? { ...settings, palletsPresets: result.presets }
          : { ...settings, presets: result.presets };
      setSettings(nextSettings);
      const ok = saveSettings(nextSettings);
      if (!ok) {
        setToastMessage('Modul gagal disimpan di penyimpanan browser.');
        return;
      }

      const label = line.description.trim();
      setToastMessage(
        result.status === 'created'
          ? `Modul "${label}" disimpan dan siap dipakai di invoice lain.`
          : `Modul "${label}" diperbarui.`,
      );
    },
    [activeTemplateType, settings, watchedDraft.containerSize],
  );

  // Saves to the account on the server. A taken name is confirmed first (pendingOverwrite), then
  // sent again with overwrite.
  const submitFeeTemplate = useCallback(
    async (input: FeeTemplateInput, overwrite: boolean) => {
      const outcome = await saveFeeTemplateRemote(input, { overwrite });
      switch (outcome.status) {
        case 'created':
        case 'updated':
          setToastMessage(
            `Paket rincian "${outcome.template.name}" ${
              outcome.status === 'created' ? 'disimpan' : 'diperbarui'
            } di akun Anda.`,
          );
          void reloadFeeTemplates();
          return;
        case 'exists':
          setPendingOverwrite(input);
          return;
        case 'failed':
          setToastMessage(outcome.message);
          return;
        case 'unauthenticated':
          setSessionExpired(true);
          return;
      }
    },
    [reloadFeeTemplates],
  );

  const handleSaveFeeTemplate = useCallback(
    (name: string) => {
      const parsed = feeTemplateInputSchema.safeParse(
        feeTemplateInputFromDraft(
          name,
          activeTemplateType,
          watchedDraft,
          settings.pphRateBps ?? DEFAULT_PPH_RATE_BPS,
        ),
      );
      if (!parsed.success) {
        setToastMessage('Isi nama paket dan minimal 1 baris biaya sebelum menyimpan.');
        return;
      }
      void submitFeeTemplate(parsed.data, false);
    },
    [activeTemplateType, settings.pphRateBps, submitFeeTemplate, watchedDraft],
  );

  const handleConfirmOverwrite = useCallback(() => {
    if (pendingOverwrite) {
      void submitFeeTemplate(pendingOverwrite, true);
    }
    setPendingOverwrite(null);
  }, [pendingOverwrite, submitFeeTemplate]);

  const handleApplyFeeTemplate = useCallback(
    (template: SavedFeeTemplate) => {
      setValue('lines', cloneLinesWithFreshIds(template.lines), {
        shouldDirty: true,
        shouldValidate: true,
      });
      applyPpnWithDefaultBank(template.ppnEnabled);
      if (template.ppnRateBps !== undefined) {
        setValue('ppnRateBps', template.ppnRateBps, { shouldDirty: true, shouldValidate: true });
      }
      setValue('pphEnabled', template.pphEnabled, { shouldDirty: true, shouldValidate: true });
      if (template.pphRateBps !== undefined) {
        setValue('pphRateBps', template.pphRateBps, { shouldDirty: true, shouldValidate: true });
      }
      if (activeTemplateType === 'pallets') {
        setValue('ourFeeTitle', template.ourFeeTitle ?? '', {
          shouldDirty: true,
          shouldValidate: true,
        });
      }
      setToastMessage(`Paket rincian "${template.name}" dimuat.`);
    },
    [activeTemplateType, applyPpnWithDefaultBank, setValue],
  );

  const handleDeleteFeeTemplate = useCallback(
    (id: string) => {
      setPendingFeeTemplateDelete(feeTemplates.find((tpl) => tpl.id === id) ?? null);
    },
    [feeTemplates],
  );

  const handleConfirmFeeTemplateDelete = useCallback(async () => {
    const template = pendingFeeTemplateDelete;
    setPendingFeeTemplateDelete(null);
    if (!template) {
      return;
    }
    const outcome = await deleteFeeTemplateRemote(template.id);
    if (outcome.status === 'unauthenticated') {
      setSessionExpired(true);
      return;
    }
    setToastMessage(
      outcome.status === 'deleted'
        ? `Paket rincian "${template.name}" dihapus.`
        : 'Paket rincian biaya gagal dihapus. Coba lagi.',
    );
    void reloadFeeTemplates();
  }, [pendingFeeTemplateDelete, reloadFeeTemplates]);

  const handleImportLocalFeeTemplates = useCallback(async () => {
    setImportingLocal(true);
    const outcome = await importSavedTemplates(localFeeTemplates);
    setImportingLocal(false);
    if (outcome.status === 'unauthenticated') {
      setSessionExpired(true);
      return;
    }
    if (outcome.status === 'failed') {
      setToastMessage('Paket di browser ini gagal diimpor. Coba lagi.');
      return;
    }
    markLocalImportDecided(userId);
    setLocalFeeTemplates([]);
    setToastMessage(formatImportSummary(outcome, outcome.invalidCount));
    void reloadFeeTemplates();
  }, [localFeeTemplates, reloadFeeTemplates, userId]);

  const handleSkipLocalFeeTemplates = useCallback(() => {
    markLocalImportDecided(userId);
    setLocalFeeTemplates([]);
    setToastMessage(
      'Paket di browser ini tidak diimpor. Anda tetap bisa mengimpornya dari menu Pengaturan.',
    );
  }, [userId]);

  const handleDeleteMessrsMemory = useCallback((id: string) => {
    setMessrsMemory((prev) => {
      const next = removeMessrsMemoryEntry(prev, id);
      saveMessrsMemory(next);
      return next;
    });
  }, []);

  const onValidDownload = async (validDraft: InvoiceDraft) => {
    if (saveInFlightRef.current) {
      return;
    }
    saveInFlightRef.current = true;
    setValidationSummary(null);
    recordMessrsMemory(validDraft.messrs);
    setDownloading(true);
    try {
      // The PDF is only issued after the database accepted it, keeping all admins' archive in sync.
      const outcome = await saveInvoice(session, validDraft);
      if (outcome.status === 'unauthenticated') {
        setSessionExpired(true);
        return;
      }
      setSessionExpired(false);
      if (outcome.status !== 'saved') {
        setToastMessage(`${outcome.message} Download PDF dibatalkan.`);
        return;
      }

      const savedDraft: InvoiceDraft = { ...validDraft, invoiceNumber: outcome.invoiceNumber };
      setSession(outcome.session);
      setValue('invoiceNumber', outcome.invoiceNumber);
      saveDraft(savedDraft, defaultTemplateType);
      window.history.replaceState(
        null,
        '',
        `?editId=${encodeURIComponent(outcome.session.invoiceId)}`,
      );

      const { downloadInvoicePdf } = await import('../pdf/downloadPdf');
      const view = buildInvoiceView(savedDraft, settings);
      await downloadInvoicePdf(view, savedDraft.invoiceNumber, savedDraft.referenceNumber);

      if (outcome.wasRevision) {
        setToastMessage(`Revisi invoice ${outcome.invoiceNumber} disimpan & PDF diunduh.`);
      } else if (outcome.numberWasBumped) {
        setToastMessage(
          `Nomor ${validDraft.invoiceNumber} sudah dipakai admin lain; otomatis diganti ke ${outcome.invoiceNumber}. Invoice tercatat & PDF diunduh.`,
        );
      } else {
        setToastMessage(`Invoice ${outcome.invoiceNumber} tercatat & PDF diunduh.`);
      }
    } catch {
      setToastMessage('Gagal membuat file PDF. Silakan coba lagi.');
    } finally {
      saveInFlightRef.current = false;
      setDownloading(false);
    }
  };

  const onInvalidDownload = (formErrors: typeof errors) => {
    const count = Math.max(1, countFormErrors(formErrors));
    setValidationSummary(`${count} field perlu diperbaiki`);
    setMobileTab('form');
    window.setTimeout(() => {
      const firstAlert = formContainerRef.current?.querySelector('[role="alert"]');
      if (firstAlert) {
        firstAlert.scrollIntoView({ behavior: 'smooth', block: 'center' });
        const focusable = firstAlert.parentElement?.querySelector<HTMLElement>(
          'input, textarea, select, button',
        );
        focusable?.focus({ preventScroll: true });
      }
    }, 50);
  };

  const headerStatus = storageAvailable ? savedAtText : 'Draft tidak dapat disimpan di browser ini';

  return (
    <div className="flex min-h-screen flex-col">
      <AppHeader
        activePage={defaultTemplateType === 'pallets' ? 'pallets' : 'invoice'}
        statusText={headerStatus}
        userDisplayName={userDisplayName}
      />

      {sessionExpired ? <SessionExpiredNotice /> : null}

      {!storageAvailable ? (
        <div className="border-b border-[var(--border)] bg-[var(--warn-bg)] px-4 py-2 text-center text-[13px] text-[var(--warn-text)]">
          Draft tidak dapat disimpan di browser ini. Unduh PDF sebelum menutup halaman.
        </div>
      ) : null}

      {toastMessage ? (
        <div
          role="status"
          className="border-b border-[var(--border)] bg-[var(--warn-bg)] px-4 py-2 text-center text-[13px] text-[var(--warn-text)]"
        >
          {toastMessage}
        </div>
      ) : null}

      <div className="border-b border-[var(--border)] bg-[var(--surface)]">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2 px-4 py-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={requestNewInvoice}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-3 text-[13px] font-medium text-[var(--text)] transition-colors duration-150 hover:border-[var(--accent)] hover:text-[var(--accent)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
            >
              <FilePlus2 className="h-4 w-4" aria-hidden="true" />
              <span>Invoice baru</span>
            </button>

            <div className="relative" ref={sampleMenuRef}>
              <button
                type="button"
                aria-haspopup="menu"
                aria-expanded={sampleMenuOpen}
                onClick={() => setSampleMenuOpen((prev) => !prev)}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-3 text-[13px] font-medium text-[var(--text)] transition-colors duration-150 hover:border-[var(--accent)] hover:text-[var(--accent)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
              >
                <span>Muat contoh</span>
                <ChevronDown className="h-4 w-4 text-[var(--muted)]" aria-hidden="true" />
              </button>

              {sampleMenuOpen ? (
                <div
                  role="menu"
                  className="absolute left-0 z-30 mt-1 w-72 rounded-[6px] border border-[var(--border)] bg-[var(--surface)] py-1 shadow-lg"
                >
                  {defaultTemplateType === 'pallets' ? (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => requestSample('pallets')}
                      className="flex w-full items-center px-3 py-2 text-left text-[13px] text-[var(--text)] hover:bg-[var(--bg)] focus:bg-[var(--bg)] focus:outline-none"
                    >
                      Indokom Citra (Pallet Kayu, PPh 22 2% + PPN)
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => requestSample('alpha')}
                        className="flex w-full items-center px-3 py-2 text-left text-[13px] text-[var(--text)] hover:bg-[var(--bg)] focus:bg-[var(--bg)] focus:outline-none"
                      >
                        Alpha Agro (Fumigasi, tanpa PPN)
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => requestSample('arsanta')}
                        className="flex w-full items-center px-3 py-2 text-left text-[13px] text-[var(--text)] hover:bg-[var(--bg)] focus:bg-[var(--bg)] focus:outline-none"
                      >
                        Arsanta Cafam (Fumigasi, dengan PPN)
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => requestSample('lcl')}
                        className="flex w-full items-center px-3 py-2 text-left text-[13px] text-[var(--text)] hover:bg-[var(--bg)] focus:bg-[var(--bg)] focus:outline-none"
                      >
                        Binakarya Mandiri (LCL, satuan Cbm)
                      </button>
                    </>
                  )}
                </div>
              ) : null}
            </div>
          </div>

          {validationSummary ? (
            <div className="flex items-center">
              <span className="text-[13px] font-medium text-[var(--danger)]" role="alert">
                {validationSummary}
              </span>
            </div>
          ) : null}
        </div>
      </div>

      <div className="border-b border-[var(--border)] bg-[var(--surface)] px-4 py-2 lg:hidden">
        <div className="inline-flex w-full rounded-[6px] border border-[var(--border)] bg-[var(--bg)] p-0.5">
          <button
            type="button"
            onClick={() => setMobileTab('form')}
            className={`min-h-8 flex-1 rounded-[5px] text-[13px] font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
              mobileTab === 'form'
                ? 'bg-[var(--surface)] text-[var(--accent)]'
                : 'text-[var(--muted)]'
            }`}
          >
            Form
          </button>
          <button
            type="button"
            onClick={() => setMobileTab('preview')}
            className={`min-h-8 flex-1 rounded-[5px] text-[13px] font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
              mobileTab === 'preview'
                ? 'bg-[var(--surface)] text-[var(--accent)]'
                : 'text-[var(--muted)]'
            }`}
          >
            Preview
          </button>
        </div>
      </div>

      <main className="mx-auto flex w-full max-w-[1440px] flex-1 gap-5 px-4 py-4 pb-24 lg:pb-4">
        <div
          ref={formContainerRef}
          className={`w-full flex-col gap-4 lg:flex lg:max-w-[560px] lg:shrink-0 ${
            mobileTab === 'form' ? 'flex' : 'hidden'
          }`}
        >
          <form
            onSubmit={handleSubmit(onValidDownload, onInvalidDownload)}
            className="flex flex-col gap-4"
            noValidate
          >
            <HeaderSection
              session={session}
              register={register}
              errors={errors}
              invoiceDate={watchedDraft.invoiceDate}
              ppnEnabled={watchedDraft.ppnEnabled}
              ppnRateBps={watchedDraft.ppnRateBps}
              onPpnChange={handlePpnChange}
            />

            <MessrsSection
              value={watchedDraft.messrs}
              memoryEntries={messrsMemory}
              onChange={(next) => setValue('messrs', next, { shouldDirty: true })}
              onBlur={() => {
                recordMessrsMemory(watchedDraft.messrs);
                void trigger('messrs');
              }}
              onDeleteMemory={handleDeleteMessrsMemory}
              errors={errors}
            />

            <ShippingSection
              key={formLoadCount}
              templateType={activeTemplateType}
              register={register}
              errors={errors}
              setValue={setValue}
              containerCount={watchedDraft.containerCount}
              containerSize={watchedDraft.containerSize}
              extraContainers={watchedDraft.extraContainers ?? []}
              consignmentOverride={watchedDraft.consignmentOverride}
              containerSealNumber={watchedDraft.containerSealNumber}
              deliveryDate={watchedDraft.deliveryDate ?? ''}
              onSessionExpired={handleSessionExpired}
            />

            {activeTemplateType === 'fumigation' ? (
              <FumigationSection
                register={register}
                errors={errors}
                setValue={setValue}
                fumigationDate={watchedDraft.fumigationDate}
                fumigationPlace={watchedDraft.fumigationPlace}
                certificateNumbers={watchedDraft.certificateNumbers}
                certificateDate={watchedDraft.certificateDate}
                certificateDateLocale={watchedDraft.certificateDateLocale}
              />
            ) : null}

            {localFeeTemplates.length > 0 ? (
              <LocalFeeTemplatesOffer
                count={localFeeTemplates.length}
                busy={importingLocal}
                onImport={() => void handleImportLocalFeeTemplates()}
                onSkip={handleSkipLocalFeeTemplates}
              />
            ) : null}

            <LineItemsEditor
              templateType={activeTemplateType}
              ourFeeTitle={watchedDraft.ourFeeTitle ?? ''}
              onChangeOurFeeTitle={(next) =>
                setValue('ourFeeTitle', next, { shouldDirty: true, shouldValidate: true })
              }
              lines={watchedDraft.lines}
              presets={
                activeTemplateType === 'pallets'
                  ? (settings.palletsPresets ?? PALLETS_PRESETS)
                  : settings.presets
              }
              consignment={{
                containerCount: watchedDraft.containerCount,
                containerSize: watchedDraft.containerSize,
                extraContainers: watchedDraft.extraContainers,
              }}
              ppnEnabled={watchedDraft.ppnEnabled}
              ppnRateBps={watchedDraft.ppnRateBps}
              pphEnabled={Boolean(watchedDraft.pphEnabled)}
              pphRateBps={watchedDraft.pphRateBps ?? settings.pphRateBps ?? 200}
              errors={errors}
              onPpnToggle={handlePpnChange}
              onPphToggle={(next) =>
                setValue('pphEnabled', next, { shouldDirty: true, shouldValidate: true })
              }
              onChangeLines={(next) =>
                setValue('lines', next, { shouldDirty: true, shouldValidate: true })
              }
              onSavePreset={handleSaveLineAsPreset}
              savedFeeTemplates={filterFeeTemplatesByType(feeTemplates, activeTemplateType)}
              savedFeeTemplatesLoadState={feeTemplatesLoadState}
              onRetryLoadFeeTemplates={() => void reloadFeeTemplates()}
              suggestedTemplateName={watchedDraft.messrs[0] ?? ''}
              onSaveFeeTemplate={handleSaveFeeTemplate}
              onApplyFeeTemplate={handleApplyFeeTemplate}
              onDeleteFeeTemplate={handleDeleteFeeTemplate}
            />

            <PaymentSection
              sectionNumber={activeTemplateType === 'pallets' ? 5 : 6}
              register={register}
              errors={errors}
              setValue={setValue}
              bank={watchedDraft.bank}
              referenceNumber={watchedDraft.referenceNumber}
              invoiceDate={watchedDraft.invoiceDate}
              documentCodeOverride={watchedDraft.documentCodeOverride}
            />
          </form>

          <div className="sticky bottom-3 z-20">
            <TotalsPanel
              draft={watchedDraft}
              footer={
                <div className="hidden items-center justify-between gap-3 lg:flex">
                  <div className="min-w-0">
                    {validationSummary ? (
                      <span className="text-[13px] font-medium text-[var(--danger)]" role="alert">
                        {validationSummary}
                      </span>
                    ) : (
                      <span className="text-[12px] text-[var(--muted)]">
                        Catat ke database &amp; unduh PDF
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={downloading}
                    onClick={handleSubmit(onValidDownload, onInvalidDownload)}
                    className="inline-flex min-h-10 shrink-0 cursor-pointer items-center gap-2 rounded-[6px] bg-[var(--accent)] px-5 text-[13px] font-semibold text-white shadow-xs transition-colors duration-150 hover:bg-[#095973] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {downloading ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Save className="h-4 w-4" aria-hidden="true" />
                    )}
                    <span>Simpan</span>
                  </button>
                </div>
              }
            />
          </div>
        </div>

        <div className={`flex-1 flex-col lg:flex ${mobileTab === 'preview' ? 'flex' : 'hidden'}`}>
          <div className="sticky top-4 h-[calc(100vh-8rem)] min-h-[540px]">
            <DynamicPreviewPane
              view={previewView}
              toolbar={
                <LetterheadStampToggle
                  enabled={settings.letterheadAndStamp === true}
                  onChange={handleLetterheadStampChange}
                />
              }
            />
          </div>
        </div>
      </main>

      <div className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-between border-t border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 lg:hidden">
        <div>
          <span className="block text-[11px] text-[var(--muted)]">DUE TO US</span>
          <span className="text-[15px] font-semibold text-[var(--text)] tabular-nums">
            {formatRupiah(liveTotals.grandTotal)}
          </span>
        </div>
        <button
          type="button"
          disabled={downloading}
          onClick={handleSubmit(onValidDownload, onInvalidDownload)}
          className="inline-flex min-h-10 items-center gap-2 rounded-[6px] bg-[var(--accent)] px-4 text-[13px] font-medium text-white hover:bg-[#095973] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] disabled:opacity-60"
        >
          {downloading ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <Save className="h-4 w-4" aria-hidden="true" />
          )}
          <span>Simpan</span>
        </button>
      </div>

      <ConfirmDialog
        open={pendingOverwrite !== null}
        title="Timpa paket rincian biaya"
        message={`Paket "${pendingOverwrite?.name ?? ''}" sudah ada. Timpa dengan rincian biaya saat ini?`}
        confirmLabel="Timpa"
        onConfirm={handleConfirmOverwrite}
        onCancel={() => setPendingOverwrite(null)}
      />

      <ConfirmDialog
        open={pendingFeeTemplateDelete !== null}
        title="Hapus paket rincian biaya"
        message={`Hapus paket "${pendingFeeTemplateDelete?.name ?? ''}" dari akun Anda?`}
        confirmLabel="Hapus"
        danger
        onConfirm={() => void handleConfirmFeeTemplateDelete()}
        onCancel={() => setPendingFeeTemplateDelete(null)}
      />

      <ConfirmDialog
        open={pendingAction !== null}
        title={pendingAction?.type === 'new' ? 'Buat invoice baru' : 'Muat contoh invoice'}
        message="Isian form saat ini akan diganti. Lanjutkan?"
        confirmLabel={pendingAction?.type === 'new' ? 'Kosongkan form' : 'Muat contoh'}
        danger={pendingAction?.type === 'new'}
        onConfirm={handleConfirmAction}
        onCancel={() => setPendingAction(null)}
      />
    </div>
  );
}

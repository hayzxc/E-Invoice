'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Download,
  Minus,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import { AppHeader } from './AppHeader';
import { ConfirmDialog } from './ConfirmDialog';
import { FieldLabel, SectionCard, inputClassName } from './sections/FormField';
import { useAccountFeeTemplates } from './useAccountFeeTemplates';
import { saveMyPreparerInitials } from '@/features/auth/client/profileApi';
import { SessionExpiredNotice } from '@/features/auth/components/SessionExpiredNotice';
import { DEFAULT_PPH_RATE_BPS } from '../constants';
import { createDefaultSettings } from '../defaults';
import { deleteFeeTemplateRemote, importSavedTemplates } from '../client/feeTemplateApi';
import { formatImportSummary } from '../logic/feeTemplates';
import { DEFAULT_PRESETS, PALLETS_PRESETS } from '../presets';
import {
  applyFeeModuleBackupToSettings,
  parseFeeModuleBackup,
  serializeFeeModuleBackup,
} from '../storage/feeModuleBackup';
import { loadFeeTemplates, markLocalImportDecided } from '../storage/feeTemplateStorage';
import { loadSettings, resetSettings, saveSettings } from '../storage/settingsStorage';
import type { AppSettings, ChargePreset, SavedFeeTemplate } from '../types';

function PresetListSection({
  title,
  presets,
  onChangePresets,
  onRestoreDefaults,
}: {
  title: string;
  presets: ChargePreset[];
  onChangePresets: (updater: (prev: ChargePreset[]) => ChargePreset[]) => void;
  onRestoreDefaults: () => void;
}) {
  const addPreset = () => {
    const id = `preset-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const newPreset: ChargePreset = {
      id,
      label: 'Biaya baru',
      showQty: false,
      unitLabelFromContainer: false,
      defaultUnitLabel: '',
      suggestedPrice: null,
      taxable: true,
    };
    onChangePresets((prev) => [...prev, newPreset]);
  };

  const updatePreset = (index: number, patch: Partial<ChargePreset>) => {
    onChangePresets((prev) => prev.map((p, idx) => (idx === index ? { ...p, ...patch } : p)));
  };

  const movePreset = (from: number, to: number) => {
    if (to < 0 || to >= presets.length) {
      return;
    }
    onChangePresets((prev) => {
      const next = [...prev];
      const [item] = next.splice(from, 1);
      if (item) {
        next.splice(to, 0, item);
      }
      return next;
    });
  };

  const removePreset = (index: number) => {
    onChangePresets((prev) => prev.filter((_, idx) => idx !== index));
  };

  return (
    <SectionCard
      title={title}
      headerRight={
        <button
          type="button"
          onClick={onRestoreDefaults}
          className="text-[12px] font-medium text-[var(--accent)] hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] rounded"
        >
          Pulihkan preset
        </button>
      }
    >
      <div className="space-y-2">
        {presets.map((preset, index) => (
          <div
            key={preset.id}
            className="space-y-2 rounded-[6px] border border-[var(--border)] bg-[var(--bg)]/50 p-2.5"
          >
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-12 sm:items-center">
              <div className="sm:col-span-5">
                <input
                  type="text"
                  aria-label={`Nama preset ${index + 1}`}
                  value={preset.label}
                  onChange={(e) => updatePreset(index, { label: e.target.value })}
                  className={inputClassName}
                />
              </div>
              <div className="sm:col-span-3">
                <input
                  type="number"
                  aria-label={`Harga saran ${preset.label}`}
                  placeholder="Harga (opsional)"
                  value={preset.suggestedPrice ?? ''}
                  onChange={(e) => {
                    const raw = e.target.value;
                    if (raw === '') {
                      updatePreset(index, { suggestedPrice: null });
                    } else {
                      const parsed = Number.parseInt(raw, 10);
                      updatePreset(index, {
                        suggestedPrice: Number.isNaN(parsed) ? null : parsed,
                      });
                    }
                  }}
                  className={`${inputClassName} text-right tabular-nums`}
                />
              </div>
              <div className="sm:col-span-2">
                <input
                  type="text"
                  maxLength={6}
                  aria-label={`Satuan default ${preset.label}`}
                  placeholder={preset.unitLabelFromContainer ? 'Kontainer' : 'Satuan'}
                  disabled={preset.unitLabelFromContainer}
                  value={preset.unitLabelFromContainer ? '' : (preset.defaultUnitLabel ?? '')}
                  onChange={(e) => updatePreset(index, { defaultUnitLabel: e.target.value })}
                  className={`${inputClassName} disabled:opacity-50`}
                />
              </div>
              <div className="flex justify-end gap-1 sm:col-span-2">
                <button
                  type="button"
                  disabled={index === 0}
                  onClick={() => movePreset(index, index - 1)}
                  aria-label={`Naikkan preset ${preset.label}`}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-[6px] border border-[var(--border)] bg-[var(--surface)] text-[var(--muted)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] disabled:opacity-40"
                >
                  <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  disabled={index === presets.length - 1}
                  onClick={() => movePreset(index, index + 1)}
                  aria-label={`Turunkan preset ${preset.label}`}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-[6px] border border-[var(--border)] bg-[var(--surface)] text-[var(--muted)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] disabled:opacity-40"
                >
                  <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => removePreset(index)}
                  aria-label={`Hapus preset ${preset.label}`}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-[6px] border border-[var(--border)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--danger)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 text-[12px] text-[var(--text)]">
              <label className="inline-flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={preset.showQty}
                  onChange={(e) => updatePreset(index, { showQty: e.target.checked })}
                  className="h-4 w-4 accent-[var(--accent)]"
                />
                <span>Tampilkan Qty</span>
              </label>
              <label className="inline-flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={preset.unitLabelFromContainer}
                  onChange={(e) =>
                    updatePreset(index, { unitLabelFromContainer: e.target.checked })
                  }
                  className="h-4 w-4 accent-[var(--accent)]"
                />
                <span>Satuan ikuti kontainer</span>
              </label>
              <label className="inline-flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={preset.taxable}
                  onChange={(e) => updatePreset(index, { taxable: e.target.checked })}
                  className="h-4 w-4 accent-[var(--accent)]"
                />
                <span>Kena PPN</span>
              </label>
            </div>
          </div>
        ))}
      </div>

      <button
        type="button"
        onClick={addPreset}
        className="inline-flex min-h-9 items-center gap-1.5 rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-3 text-[13px] font-medium text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
      >
        <Plus className="h-4 w-4" aria-hidden="true" />
        <span>Tambah preset</span>
      </button>
    </SectionCard>
  );
}

export function SettingsView({
  userId,
  userDisplayName,
  savedPreparerInitials,
  autoPreparerInitials,
}: {
  /** The signed-in account, owner of the saved fee packages listed here. */
  userId: string;
  userDisplayName: string;
  /** "Inisial saya" stored on the account; null means the automatic initials are used. */
  savedPreparerInitials: string | null;
  autoPreparerInitials: string;
}) {
  const [settings, setSettings] = useState<AppSettings>(() => createDefaultSettings());
  const [myInitialsText, setMyInitialsText] = useState(savedPreparerInitials ?? '');
  const [storedMyInitials, setStoredMyInitials] = useState(savedPreparerInitials);
  const [saving, setSaving] = useState(false);
  const [sessionExpired, setSessionExpired] = useState(false);
  const handleSessionExpired = useCallback(() => setSessionExpired(true), []);
  const {
    templates: feeTemplates,
    loadState: feeTemplatesLoadState,
    reload: reloadFeeTemplates,
  } = useAccountFeeTemplates(handleSessionExpired);
  // Packages still kept in this browser from before they were stored per account.
  const [localFeeTemplates, setLocalFeeTemplates] = useState<SavedFeeTemplate[]>([]);
  const [importingFeeTemplates, setImportingFeeTemplates] = useState(false);
  const [pendingFeeTemplateDelete, setPendingFeeTemplateDelete] = useState<SavedFeeTemplate | null>(
    null,
  );
  const [ppnPercentText, setPpnPercentText] = useState('11');
  const [pphPercentText, setPphPercentText] = useState('2');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [storageWarning, setStorageWarning] = useState(false);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const loaded = loadSettings();
    setSettings(loaded.settings);
    setLocalFeeTemplates(loadFeeTemplates());
    setPpnPercentText(String(loaded.settings.ppnRateBps / 100).replace('.', ','));
    setPphPercentText(
      String((loaded.settings.pphRateBps ?? DEFAULT_PPH_RATE_BPS) / 100).replace('.', ','),
    );
    setStorageWarning(!loaded.storageAvailable);
  }, []);

  const parseRateBps = (text: string, fallback: number): number => {
    const parsed = Number.parseFloat(text.replace(',', '.'));
    return Number.isFinite(parsed) && parsed >= 0 && parsed <= 100
      ? Math.round(parsed * 100)
      : fallback;
  };

  // Saves "Inisial saya" to the account when it changed. Returns an error message, or null.
  const saveMyInitialsIfChanged = async (): Promise<string | null> => {
    if (myInitialsText.trim() === (storedMyInitials ?? '')) {
      return null;
    }
    const result = await saveMyPreparerInitials(myInitialsText);
    switch (result.status) {
      case 'ok':
        setStoredMyInitials(result.preparerInitials);
        setMyInitialsText(result.preparerInitials ?? '');
        return null;
      case 'invalid':
        return result.message;
      case 'unauthenticated':
        return 'Sesi login berakhir. Silakan login ulang untuk menyimpan inisial.';
      case 'failed':
        return 'Inisial gagal disimpan ke akun. Coba lagi.';
    }
  };

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving) {
      return;
    }
    setSaving(true);
    const initialsError = await saveMyInitialsIfChanged();
    setSaving(false);

    const ppnRateBps = parseRateBps(ppnPercentText, settings.ppnRateBps);
    const pphRateBps = parseRateBps(pphPercentText, settings.pphRateBps ?? DEFAULT_PPH_RATE_BPS);

    const nextSettings: AppSettings = {
      ...settings,
      ppnRateBps,
      pphRateBps,
    };
    const settingsOk = saveSettings(nextSettings);
    setSettings(nextSettings);
    if (initialsError) {
      setStatusMessage(initialsError);
    } else if (settingsOk) {
      setStatusMessage('Semua pengaturan disimpan. Berlaku untuk invoice baru dan preview.');
    } else {
      setStorageWarning(true);
      setStatusMessage('Pengaturan gagal disimpan di browser ini.');
    }
  };

  const handleRestoreDefaults = () => {
    const defaults = resetSettings();
    setSettings(defaults);
    setPpnPercentText(String(defaults.ppnRateBps / 100).replace('.', ','));
    setPphPercentText(
      String((defaults.pphRateBps ?? DEFAULT_PPH_RATE_BPS) / 100).replace('.', ','),
    );
    setStatusMessage('Pengaturan dikembalikan ke bawaan.');
  };

  const handleRestoreFumigationPresets = () => {
    setSettings((prev) => ({
      ...prev,
      presets: DEFAULT_PRESETS.map((p) => ({
        ...p,
        suggestedPriceByContainer: p.suggestedPriceByContainer
          ? { ...p.suggestedPriceByContainer }
          : undefined,
      })),
    }));
  };

  const handleRestorePalletsPresets = () => {
    setSettings((prev) => ({
      ...prev,
      palletsPresets: PALLETS_PRESETS.map((p) => ({ ...p })),
    }));
  };

  // Imports packages into the account: names it already has are skipped, never overwritten.
  // Returns the message to show, or null when the session ended.
  const importIntoAccount = async (
    templates: SavedFeeTemplate[],
  ): Promise<{ ok: boolean; message: string } | null> => {
    setImportingFeeTemplates(true);
    const outcome = await importSavedTemplates(templates);
    setImportingFeeTemplates(false);
    if (outcome.status === 'unauthenticated') {
      setSessionExpired(true);
      return null;
    }
    if (outcome.status === 'failed') {
      return { ok: false, message: 'Paket rincian biaya gagal diimpor ke akun. Coba lagi.' };
    }
    void reloadFeeTemplates();
    return { ok: true, message: formatImportSummary(outcome, outcome.invalidCount) };
  };

  const handleImportLocalTemplates = async () => {
    const result = await importIntoAccount(localFeeTemplates);
    if (!result) {
      return;
    }
    if (result.ok) {
      // The editor's offer would only repeat what was just done here.
      markLocalImportDecided(userId);
    }
    setStatusMessage(result.message);
  };

  const handleConfirmDeleteTemplate = async () => {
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
    setStatusMessage(
      outcome.status === 'deleted'
        ? `Paket rincian "${template.name}" dihapus.`
        : 'Paket rincian biaya gagal dihapus. Coba lagi.',
    );
    void reloadFeeTemplates();
  };

  const handleExportBackup = () => {
    if (feeTemplatesLoadState !== 'ready') {
      setStatusMessage('Paket rincian biaya belum termuat dari server. Coba lagi sebentar.');
      return;
    }
    const json = serializeFeeModuleBackup(settings, feeTemplates);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `modul-rincian-biaya-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
    setStatusMessage('Settingan modul rincian biaya dan paket milik Anda diekspor ke file JSON.');
  };

  const handleImportBackup = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) {
      return;
    }
    const text = await file.text();
    const parsed = parseFeeModuleBackup(text);
    if (!parsed.ok) {
      setStatusMessage(parsed.error);
      return;
    }
    // Presets and rates stay in this browser; the packages go to the account.
    const nextSettings = applyFeeModuleBackupToSettings(settings, parsed.data);
    const settingsOk = saveSettings(nextSettings);
    setSettings(nextSettings);
    setPpnPercentText(String(nextSettings.ppnRateBps / 100).replace('.', ','));
    setPphPercentText(
      String((nextSettings.pphRateBps ?? DEFAULT_PPH_RATE_BPS) / 100).replace('.', ','),
    );
    if (!settingsOk) {
      setStorageWarning(true);
    }
    const presetsText = settingsOk
      ? `Berhasil mengimpor ${nextSettings.presets.length} preset fumigasi dan ${nextSettings.palletsPresets?.length ?? 0} preset pallet.`
      : 'Preset terbaca, tetapi gagal disimpan ke penyimpanan browser.';
    if (parsed.data.feeTemplates.length === 0) {
      setStatusMessage(presetsText);
      return;
    }
    const result = await importIntoAccount(parsed.data.feeTemplates);
    if (result) {
      setStatusMessage(`${presetsText} ${result.message}`);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--bg)]">
      <AppHeader activePage="settings" userDisplayName={userDisplayName} />

      {sessionExpired ? <SessionExpiredNotice /> : null}

      <main className="mx-auto max-w-3xl px-4 py-6">
        <div className="mb-4">
          <h1 className="text-[18px] font-semibold text-[var(--text)]">Pengaturan</h1>
          <p className="mt-1 text-[13px] text-[var(--muted)]">
            Mengubah pengaturan hanya memengaruhi invoice baru serta ukuran kertas dan kop surat
            pada preview.
          </p>
        </div>

        {storageWarning ? (
          <div className="mb-4 rounded-[6px] bg-[var(--warn-bg)] px-3 py-2 text-[13px] text-[var(--warn-text)]">
            Penyimpanan browser tidak tersedia; perubahan tidak akan bertahan setelah refresh.
          </div>
        ) : null}

        {statusMessage ? (
          <div
            role="status"
            className="mb-4 rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-[13px] text-[var(--text)]"
          >
            {statusMessage}
          </div>
        ) : null}

        <form onSubmit={handleSave} className="space-y-4">
          <SectionCard title="Bank default">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <FieldLabel htmlFor="defaultBankName">Nama bank</FieldLabel>
                <input
                  id="defaultBankName"
                  type="text"
                  value={settings.defaultBank.bankName}
                  onChange={(e) =>
                    setSettings((prev) => ({
                      ...prev,
                      defaultBank: { ...prev.defaultBank, bankName: e.target.value },
                    }))
                  }
                  className={inputClassName}
                />
              </div>
              <div>
                <FieldLabel htmlFor="defaultAccountName">Nama rekening</FieldLabel>
                <input
                  id="defaultAccountName"
                  type="text"
                  value={settings.defaultBank.accountName}
                  onChange={(e) =>
                    setSettings((prev) => ({
                      ...prev,
                      defaultBank: { ...prev.defaultBank, accountName: e.target.value },
                    }))
                  }
                  className={inputClassName}
                />
              </div>
              <div>
                <FieldLabel htmlFor="defaultAccountNumber">Nomor rekening</FieldLabel>
                <input
                  id="defaultAccountNumber"
                  type="text"
                  value={settings.defaultBank.accountNumber}
                  onChange={(e) =>
                    setSettings((prev) => ({
                      ...prev,
                      defaultBank: { ...prev.defaultBank, accountNumber: e.target.value },
                    }))
                  }
                  className={`${inputClassName} tabular-nums`}
                />
              </div>
            </div>
          </SectionCard>

          <SectionCard title="Dokumen & Tarif Pajak">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
              <div>
                <FieldLabel htmlFor="myInitials">Inisial saya</FieldLabel>
                <input
                  id="myInitials"
                  type="text"
                  maxLength={10}
                  placeholder={autoPreparerInitials}
                  aria-describedby="myInitialsHint"
                  value={myInitialsText}
                  onChange={(e) => setMyInitialsText(e.target.value)}
                  className={inputClassName}
                />
                <p id="myInitialsHint" className="mt-1 text-[11px] text-[var(--muted)]">
                  Tersimpan di akun. Kosongkan untuk memakai inisial otomatis dari username.
                </p>
              </div>

              <div>
                <FieldLabel htmlFor="ppnPercent">Tarif PPN (%)</FieldLabel>
                <input
                  id="ppnPercent"
                  type="text"
                  inputMode="decimal"
                  value={ppnPercentText}
                  onChange={(e) => setPpnPercentText(e.target.value)}
                  className={`${inputClassName} tabular-nums`}
                />
              </div>

              <div>
                <FieldLabel htmlFor="pphPercent">Tarif PPh 22 (%)</FieldLabel>
                <input
                  id="pphPercent"
                  type="text"
                  inputMode="decimal"
                  value={pphPercentText}
                  onChange={(e) => setPphPercentText(e.target.value)}
                  className={`${inputClassName} tabular-nums`}
                />
              </div>

              <div>
                <span className="mb-1 block text-[13px] font-medium text-[var(--text)]">
                  Ukuran kertas
                </span>
                <div className="inline-flex rounded-[6px] border border-[var(--border)] bg-[var(--bg)] p-0.5">
                  {(['LEGAL', 'A4'] as const).map((size) => (
                    <button
                      key={size}
                      type="button"
                      onClick={() => setSettings((prev) => ({ ...prev, paperSize: size }))}
                      className={`min-h-8 rounded-[5px] px-3 text-[13px] font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
                        settings.paperSize === size
                          ? 'bg-[var(--surface)] text-[var(--accent)]'
                          : 'text-[var(--muted)]'
                      }`}
                    >
                      {size === 'LEGAL' ? 'Legal' : 'A4'}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="space-y-2.5 pt-1">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.letterheadUnits > 0}
                  onClick={() =>
                    setSettings((prev) => ({
                      ...prev,
                      letterheadUnits: prev.letterheadUnits > 0 ? 0 : 4,
                    }))
                  }
                  className="inline-flex min-h-9 cursor-pointer items-center gap-3 rounded text-[13px] font-medium text-[var(--text)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                >
                  <span
                    aria-hidden="true"
                    className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-150 ${
                      settings.letterheadUnits > 0 ? 'bg-[var(--accent)]' : 'bg-[var(--border)]'
                    }`}
                  >
                    <span
                      className={`inline-block h-3.5 w-3.5 rounded-full bg-white transition-transform duration-150 ${
                        settings.letterheadUnits > 0 ? 'translate-x-[18px]' : 'translate-x-[3px]'
                      }`}
                    />
                  </span>
                  <span>Sisakan ruang kop surat di atas</span>
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-label="Kurangi ruang kop surat"
                    disabled={settings.letterheadUnits <= 0}
                    onClick={() =>
                      setSettings((prev) => ({
                        ...prev,
                        letterheadUnits: Math.max(0, prev.letterheadUnits - 1),
                      }))
                    }
                    className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-[6px] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Minus className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <input
                    id="letterheadUnits"
                    type="number"
                    min={0}
                    max={20}
                    aria-label="Jumlah unit baris ruang kop surat"
                    value={settings.letterheadUnits}
                    onChange={(e) => {
                      const raw = Number.parseInt(e.target.value, 10);
                      const clamped = Number.isNaN(raw) ? 0 : Math.min(20, Math.max(0, raw));
                      setSettings((prev) => ({ ...prev, letterheadUnits: clamped }));
                    }}
                    className="h-9 w-16 rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-2 text-center text-[13px] font-semibold text-[var(--text)] tabular-nums focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                  />
                  <button
                    type="button"
                    aria-label="Tambah ruang kop surat"
                    disabled={settings.letterheadUnits >= 20}
                    onClick={() =>
                      setSettings((prev) => ({
                        ...prev,
                        letterheadUnits: Math.min(20, prev.letterheadUnits + 1),
                      }))
                    }
                    className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-[6px] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <span className="text-[12px] text-[var(--muted)]">unit</span>
                </div>
              </div>

              <p className="text-[12px] text-[var(--muted)] tabular-nums">
                Jarak dari tepi atas kertas ke baris <strong>Messrs / NO.</strong>: sekitar{' '}
                <strong className="text-[var(--text)]">
                  {(((54 + settings.letterheadUnits * 15) * 2.54) / 72).toFixed(1)} cm
                </strong>{' '}
                (0–20 unit, 1 unit ≈ 0,53 cm). Naikkan jika masih menumpuk dengan kop surat kertas.
              </p>
            </div>
          </SectionCard>

          <PresetListSection
            title="Preset biaya (Fumigasi)"
            presets={settings.presets}
            onChangePresets={(updater) =>
              setSettings((prev) => ({ ...prev, presets: updater(prev.presets) }))
            }
            onRestoreDefaults={handleRestoreFumigationPresets}
          />

          <PresetListSection
            title="Preset biaya (Pallet)"
            presets={settings.palletsPresets ?? []}
            onChangePresets={(updater) =>
              setSettings((prev) => ({
                ...prev,
                palletsPresets: updater(prev.palletsPresets ?? []),
              }))
            }
            onRestoreDefaults={handleRestorePalletsPresets}
          />

          <SectionCard
            title={`Paket rincian biaya tersimpan (${feeTemplates.length})`}
            headerRight={
              <div className="flex items-center gap-2">
                <input
                  ref={importInputRef}
                  type="file"
                  accept="application/json,.json"
                  onChange={handleImportBackup}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={handleExportBackup}
                  className="inline-flex min-h-8 items-center gap-1 rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[12px] font-medium text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Ekspor JSON</span>
                </button>
                <button
                  type="button"
                  onClick={() => importInputRef.current?.click()}
                  className="inline-flex min-h-8 items-center gap-1 rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[12px] font-medium text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                >
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Impor JSON</span>
                </button>
              </div>
            }
          >
            <p className="mb-3 text-[12px] text-[var(--muted)]">
              Paket tersimpan di akun Anda dan hanya terlihat oleh Anda, di perangkat mana pun.
            </p>
            {localFeeTemplates.length > 0 ? (
              <div className="mb-3 flex flex-wrap items-center gap-2 rounded-[6px] border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-[12px] text-[var(--muted)]">
                <span className="flex-1">
                  Browser ini masih menyimpan {localFeeTemplates.length} paket dari sebelum paket
                  disimpan per akun.
                </span>
                <button
                  type="button"
                  disabled={importingFeeTemplates}
                  onClick={() => void handleImportLocalTemplates()}
                  className="inline-flex min-h-8 items-center gap-1 rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-2.5 font-medium text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] disabled:opacity-50"
                >
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {importingFeeTemplates ? 'Mengimpor…' : 'Impor paket dari browser ini'}
                  </span>
                </button>
              </div>
            ) : null}
            {feeTemplatesLoadState === 'loading' ? (
              <p className="text-[13px] text-[var(--muted)]">Memuat paket rincian biaya…</p>
            ) : feeTemplatesLoadState === 'failed' ? (
              <div className="flex flex-wrap items-center gap-2 text-[13px] text-[var(--muted)]">
                <span role="alert">Paket rincian biaya gagal dimuat dari server.</span>
                <button
                  type="button"
                  onClick={() => void reloadFeeTemplates()}
                  className="min-h-8 rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[12px] font-medium text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                >
                  Coba lagi
                </button>
              </div>
            ) : feeTemplates.length === 0 ? (
              <p className="text-[13px] text-[var(--muted)]">
                Belum ada paket rincian biaya tersimpan. Simpan paket langsung dari editor invoice
                melalui tombol &quot;Simpan rincian biaya&quot;.
              </p>
            ) : (
              <div className="space-y-2">
                {feeTemplates.map((tpl) => {
                  const typeLabel = tpl.templateType === 'pallets' ? 'Pallet' : 'Fumigasi';
                  const tags = [
                    typeLabel,
                    `${tpl.lines.length} baris`,
                    tpl.ppnEnabled ? 'PPN' : null,
                    tpl.pphEnabled ? 'PPh 22' : null,
                  ]
                    .filter(Boolean)
                    .join(' · ');

                  return (
                    <div
                      key={tpl.id}
                      className="flex items-center justify-between gap-2 rounded-[6px] border border-[var(--border)] bg-[var(--bg)]/50 px-3 py-2"
                    >
                      <div>
                        <div className="text-[13px] font-medium text-[var(--text)]">{tpl.name}</div>
                        <div className="text-[12px] text-[var(--muted)]">{tags}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setPendingFeeTemplateDelete(tpl)}
                        aria-label={`Hapus paket ${tpl.name}`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-[6px] border border-[var(--border)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--danger)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </SectionCard>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <button
              type="button"
              onClick={handleRestoreDefaults}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-3.5 text-[13px] font-medium text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              <span>Pulihkan bawaan</span>
            </button>

            <button
              type="submit"
              disabled={saving}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-[6px] bg-[var(--accent)] px-4 text-[13px] font-medium text-white hover:bg-[#095973] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] disabled:opacity-60"
            >
              <Save className="h-4 w-4" aria-hidden="true" />
              <span>Simpan pengaturan</span>
            </button>
          </div>
        </form>
      </main>

      <ConfirmDialog
        open={pendingFeeTemplateDelete !== null}
        title="Hapus paket rincian biaya"
        message={`Hapus paket "${pendingFeeTemplateDelete?.name ?? ''}" dari akun Anda?`}
        confirmLabel="Hapus"
        danger
        onConfirm={() => void handleConfirmDeleteTemplate()}
        onCancel={() => setPendingFeeTemplateDelete(null)}
      />
    </div>
  );
}

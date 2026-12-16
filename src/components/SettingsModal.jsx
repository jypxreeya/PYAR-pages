import React, { useEffect, useRef, useState } from 'react';
import { X, Cloud, Download, Upload, Info } from 'lucide-react';
import {
  FONT_FAMILIES,
  FONT_SIZES,
  MAX_PAGES,
  PAPER_STYLES,
} from '../constants/notebookDefaults';
import { exportNotebookBundle, getStorageEstimate } from '../storage/notebookDb';

export default function SettingsModal({
  isOpen,
  settings,
  totalPages,
  currentBundle,
  isCloudConfigured,
  isOwnerMode,
  onUpdateSettings,
  onImportBackupBundle,
  onClose,
}) {
  const [storageInfo, setStorageInfo] = useState(null);
  const [importMsg, setImportMsg] = useState('');
  const fileInputRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return;
    getStorageEstimate().then(setStorageInfo);
  }, [isOpen]);

  if (!isOpen) return null;

  const handleExportJson = async () => {
    try {
      const bundle = await exportNotebookBundle(currentBundle);
      const blob = new Blob([JSON.stringify(bundle, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `pinkpages-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      // Ignore export errors gracefully
    }
  };

  const handleImportFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportMsg('');
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!parsed?.notebook || !Array.isArray(parsed?.pages) || parsed.pages.length === 0) {
        setImportMsg('Invalid PinkPages backup JSON file.');
        return;
      }
      await onImportBackupBundle?.(parsed);
      setImportMsg(`Imported and verified ${parsed.pages.length} pages to cloud!`);
    } catch (err) {
      setImportMsg(err?.message || 'Failed to import JSON backup.');
    } finally {
      e.target.value = '';
    }
  };

  const formatBytes = (bytes) => {
    if (!bytes) return '0 KB';
    if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  return (
    <div className="pp-modal-backdrop" onClick={onClose}>
      <div
        className="pp-modal-card"
        role="dialog"
        aria-label="Notebook Settings"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="pp-modal-header">
          <h3>PYAR Pages Settings</h3>
          <button type="button" className="pp-icon-btn" onClick={onClose} aria-label="Close settings">
            <X size={17} />
          </button>
        </div>

        <div className="pp-modal-body">
          <div className="pp-settings-group">
            <h4>Typography &amp; New Page Defaults</h4>
            <div className="pp-settings-grid">
              <label className="pp-settings-field">
                <span>Default Font</span>
                <select
                  className="pp-select"
                  disabled={!isOwnerMode}
                  value={settings.defaultFontFamily}
                  onChange={(e) => onUpdateSettings({ defaultFontFamily: e.target.value })}
                >
                  {FONT_FAMILIES.map((f) => (
                    <option key={f.label} value={f.value}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="pp-settings-field">
                <span>Default Font Size</span>
                <select
                  className="pp-select"
                  disabled={!isOwnerMode}
                  value={settings.defaultFontSize}
                  onChange={(e) => onUpdateSettings({ defaultFontSize: e.target.value })}
                >
                  {FONT_SIZES.map((sz) => (
                    <option key={sz} value={sz}>
                      {sz}
                    </option>
                  ))}
                </select>
              </label>

              <label className="pp-settings-field">
                <span>New Page Paper Style</span>
                <select
                  className="pp-select"
                  disabled={!isOwnerMode}
                  value={settings.defaultPageStyle?.paperStyle || 'ruled'}
                  onChange={(e) =>
                    onUpdateSettings({
                      defaultPageStyle: {
                        ...settings.defaultPageStyle,
                        paperStyle: e.target.value,
                      },
                    })
                  }
                >
                  {PAPER_STYLES.map((ps) => (
                    <option key={ps.id} value={ps.id}>
                      {ps.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>

          <div className="pp-settings-group">
            <h4>Notebook Experience</h4>
            <label className="pp-toggle-row">
              <span>Show automatic page numbers on sheet</span>
              <input
                type="checkbox"
                checked={settings.showPageNumbers !== false}
                onChange={(e) => onUpdateSettings({ showPageNumbers: e.target.checked })}
              />
            </label>
            <label className="pp-toggle-row">
              <span>Enable realistic page-flip animation</span>
              <input
                type="checkbox"
                checked={settings.animatePageFlip !== false}
                onChange={(e) => onUpdateSettings({ animatePageFlip: e.target.checked })}
              />
            </label>
          </div>

          <div className="pp-settings-group pp-storage-notice">
            <div className="pp-storage-title">
              <Cloud size={16} />
              <span>
                {isCloudConfigured
                  ? 'Shared Cloud Database (Supabase) + Local Cache'
                  : 'Local IndexedDB Storage'}
              </span>
            </div>
            <p className="pp-storage-text">
              {isCloudConfigured
                ? 'Your shared PinkPages notebook is stored in Supabase PostgreSQL and synced across devices with a local IndexedDB offline cache'
                : 'Your notes are stored locally in IndexedDB because Supabase environment variables are not configured yet'}{' '}
              ({totalPages} / {MAX_PAGES} pages
              {storageInfo ? ` · ~${formatBytes(storageInfo.usageBytes)} local cache` : ''}).
            </p>
            <div className="pp-storage-warning">
              <Info size={14} />
              <span>
                {isCloudConfigured
                  ? 'Public visitors have read-only access. Only Owner Mode (verified by your server-side PIN) can write changes to the cloud.'
                  : 'Configure VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to enable shared cloud storage across devices.'}
              </span>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="pp-secondary-btn"
                style={{ flex: 1 }}
                onClick={handleExportJson}
              >
                <Download size={14} />
                <span>Download JSON Backup</span>
              </button>
              {isOwnerMode && onImportBackupBundle && (
                <>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="application/json,.json"
                    style={{ display: 'none' }}
                    onChange={handleImportFile}
                  />
                  <button
                    type="button"
                    className="pp-secondary-btn"
                    style={{ flex: 1 }}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <Upload size={14} />
                    <span>Restore Backup to Cloud</span>
                  </button>
                </>
              )}
            </div>
            {importMsg && <div className="pp-pin-desc">{importMsg}</div>}
          </div>
        </div>
      </div>
    </div>
  );
}

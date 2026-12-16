import React, { useState } from 'react';
import { KeyRound, Loader2, Lock, X } from 'lucide-react';

export default function OwnerPinModal({ isOpen, onVerifyPin, onClose }) {
  const [pin, setPin] = useState('');
  const [isVerifying, setIsVerifying] = useState(false);
  const [error, setError] = useState('');

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!pin.trim() || isVerifying) return;
    setIsVerifying(true);
    setError('');
    try {
      await onVerifyPin(pin.trim());
      setPin('');
      onClose();
    } catch (err) {
      setError(err?.message || 'Incorrect owner PIN. Please try again.');
    } finally {
      setIsVerifying(false);
    }
  };

  return (
    <div className="pp-modal-backdrop" onClick={onClose}>
      <div
        className="pp-modal-card pp-pin-modal"
        role="dialog"
        aria-label="Unlock Owner Edit Mode"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="pp-modal-header">
          <div className="pp-pin-header-title">
            <Lock size={16} />
            <h3>Unlock Owner Edit Mode</h3>
          </div>
          <button type="button" className="pp-icon-btn" onClick={onClose} aria-label="Close">
            <X size={17} />
          </button>
        </div>

        <form className="pp-modal-body" onSubmit={handleSubmit}>
          <p className="pp-pin-desc">
            Public visitors have read-only access to this shared PinkPages notebook. Enter your owner PIN to edit notes, draw, and save changes to the cloud.
          </p>

          <label className="pp-settings-field">
            <span>Owner PIN</span>
            <div className="pp-pin-input-wrap">
              <KeyRound size={15} className="pp-pin-icon" />
              <input
                type="password"
                className="pp-pin-input"
                placeholder="Enter owner PIN…"
                value={pin}
                autoFocus
                onChange={(e) => {
                  setPin(e.target.value);
                  if (error) setError('');
                }}
              />
            </div>
          </label>

          {error && <div className="pp-pin-error">{error}</div>}

          <div className="pp-pin-actions">
            <button type="button" className="pp-secondary-btn" onClick={onClose}>
              Stay Read-Only
            </button>
            <button
              type="submit"
              className="pp-primary-btn pp-pin-submit"
              disabled={!pin.trim() || isVerifying}
            >
              {isVerifying ? (
                <>
                  <Loader2 size={14} className="pp-spin" />
                  <span>Verifying…</span>
                </>
              ) : (
                <span>Unlock Editing</span>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

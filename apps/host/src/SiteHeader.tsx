import { PLATFORM_NAME } from '@pd/theme';
import { useState } from 'preact/hooks';

export type SiteHeaderProps = {
  email: string;
  onSignOut: () => void;
  onDeleteAccount: () => void;
};

/** Desk page header: the wordmark and the signed-in gamemaster's account menu (D-58, D-66). */
export function SiteHeader({ email, onSignOut, onDeleteAccount }: SiteHeaderProps) {
  const [confirmDelete, setConfirmDelete] = useState(false);

  return (
    <header class="desk-header">
      <div class="desk-header-inner">
        <span class="wordmark">{PLATFORM_NAME}</span>
        <details class="account-menu">
          <summary>
            <span class="email">{email}</span>
          </summary>
          <div class="account-panel">
            <button type="button" class="btn" onClick={onSignOut}>
              Sign out
            </button>
            {confirmDelete ? (
              <div class="confirm" role="alertdialog" aria-label="Delete account">
                <p>Delete your gamemaster account? This cannot be undone.</p>
                <div class="confirm-actions">
                  <button type="button" class="btn btn-danger" onClick={onDeleteAccount}>
                    Delete account
                  </button>
                  <button type="button" class="btn" onClick={() => setConfirmDelete(false)}>
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <button type="button" class="btn btn-text danger-text" onClick={() => setConfirmDelete(true)}>
                Delete account…
              </button>
            )}
          </div>
        </details>
      </div>
    </header>
  );
}

import { useEffect, useState } from 'preact/hooks';
import type { Fullscreen } from './fullscreen';

export type AccountBarProps = {
  email: string;
  fullscreen: Fullscreen;
  onSignOut: () => void;
  onDeleteAccount: () => void;
};

/** The signed-in gamemaster: e-mail, fullscreen, sign out, and account deletion (D-58, D-61). */
export function AccountBar({ email, fullscreen, onSignOut, onDeleteAccount }: AccountBarProps) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [active, setActive] = useState(fullscreen.isActive());
  useEffect(() => fullscreen.onChange(() => setActive(fullscreen.isActive())), [fullscreen]);

  return (
    <header class="account">
      <span class="brand">Proszkowska Drift</span>
      <span class="email">{email}</span>
      {fullscreen.supported && (
        <button type="button" onClick={() => fullscreen.toggle()}>
          {active ? 'Exit fullscreen' : 'Fullscreen'}
        </button>
      )}
      <button type="button" onClick={onSignOut}>
        Sign out
      </button>
      {confirmDelete ? (
        <span class="confirm" role="alertdialog" aria-label="Delete account">
          Delete your gamemaster account? This cannot be undone.
          <button type="button" class="danger" onClick={onDeleteAccount}>
            Delete account
          </button>
          <button type="button" onClick={() => setConfirmDelete(false)}>
            Cancel
          </button>
        </span>
      ) : (
        <button type="button" class="quiet" onClick={() => setConfirmDelete(true)}>
          Delete account…
        </button>
      )}
    </header>
  );
}

"use client";

type MigrationDialogProps = {
  open: boolean;
  noteCount: number;
  busy: boolean;
  onImport: () => void;
  onDismiss: () => void;
  onDontAskAgain: () => void;
};

export function MigrationDialog({
  open,
  noteCount,
  busy,
  onImport,
  onDismiss,
  onDontAskAgain,
}: MigrationDialogProps) {
  if (!open) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      role="presentation"
    >
      <div
        role="dialog"
        aria-labelledby="migration-title"
        aria-modal="true"
        className="w-full max-w-md rounded-lg bg-white p-6 shadow-lg dark:bg-zinc-950"
      >
        <h2 id="migration-title" className="text-lg font-semibold">
          Import browser notes
        </h2>
        <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
          We found {noteCount} note{noteCount === 1 ? "" : "s"} saved only in
          this browser. Import copies them to your server account and removes
          the local-only copies on success.
        </p>
        <div className="mt-6 flex flex-wrap justify-end gap-2">
          <button
            type="button"
            className="rounded-md border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700"
            disabled={busy}
            onClick={onDontAskAgain}
          >
            Don&apos;t ask again
          </button>
          <button
            type="button"
            className="rounded-md border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700"
            disabled={busy}
            onClick={onDismiss}
          >
            Not now
          </button>
          <button
            type="button"
            className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white dark:bg-zinc-100 dark:text-zinc-900"
            disabled={busy}
            onClick={onImport}
          >
            {busy ? "Importing…" : "Import"}
          </button>
        </div>
      </div>
    </div>
  );
}
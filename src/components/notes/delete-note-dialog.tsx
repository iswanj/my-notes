"use client";

type DeleteNoteDialogProps = {
  open: boolean;
  noteTitle: string;
  onConfirm: () => void;
  onCancel: () => void;
};

export function DeleteNoteDialog({
  open,
  noteTitle,
  onConfirm,
  onCancel,
}: DeleteNoteDialogProps) {
  if (!open) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      role="presentation"
      onClick={onCancel}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="delete-note-title"
        aria-describedby="delete-note-desc"
        className="w-full max-w-md rounded-lg border border-zinc-200 bg-white p-6 shadow-lg dark:border-zinc-700 dark:bg-zinc-900"
        onClick={(event) => event.stopPropagation()}
      >
        <h2
          id="delete-note-title"
          className="text-lg font-semibold text-zinc-900 dark:text-zinc-50"
        >
          Delete note?
        </h2>
        <p
          id="delete-note-desc"
          className="mt-2 text-sm text-zinc-600 dark:text-zinc-400"
        >
          “{noteTitle}” will be permanently removed from this device. This
          cannot be undone.
        </p>
        <div className="mt-6 flex justify-end gap-3">
          <button
            type="button"
            className="rounded-md border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-800 hover:bg-zinc-50 dark:border-zinc-600 dark:text-zinc-100 dark:hover:bg-zinc-800"
            onClick={onCancel}
          >
            Cancel
          </button>
          <button
            type="button"
            className="rounded-md bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700"
            onClick={onConfirm}
          >
            Confirm delete
          </button>
        </div>
      </div>
    </div>
  );
}
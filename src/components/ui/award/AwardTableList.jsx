import { useState } from "react";
import { Check, Pencil, Trash2, Trophy, X } from "lucide-react";

export default function AwardTableList({ awardTables, loading, loadFailed, onOpen, onRename, onDelete }) {
  const [renamingId, setRenamingId] = useState("");
  const [draftName, setDraftName] = useState("");

  async function submitRename(awardId) {
    if (await onRename(awardId, draftName)) setRenamingId("");
  }

  if (loading) return <p className="text-xs text-gray-500">Loading awards…</p>;
  // A signed-out state is already reported by the parent's error line.
  if (!awardTables.length && loadFailed) return null;
  if (!awardTables.length) {
    return (
      <div
        role="status"
        className="flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-gray-300 bg-white px-4 py-10 text-center"
      >
        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-primary-50 text-primary-600">
          <Trophy size={24} aria-hidden="true" />
        </span>
        <p className="text-sm font-medium text-gray-700">No award tables yet.</p>
        <p className="text-xs text-gray-500">Create one with New Award Table.</p>
      </div>
    );
  }

  return (
    <ul className="space-y-2">
      {awardTables.map((table) => {
        const tenderCount = Object.keys(table.tenders ?? {}).length;
        const label = table.name || "Untitled award table";
        return (
          <li key={table.id} className="flex items-center gap-2 rounded-lg bg-white p-2">
            {renamingId === table.id ? (
              <form
                className="flex min-w-0 flex-1 items-center gap-1"
                onSubmit={(event) => {
                  event.preventDefault();
                  submitRename(table.id);
                }}
              >
                <input
                  autoFocus
                  maxLength={120}
                  value={draftName}
                  onChange={(event) => setDraftName(event.target.value)}
                  className="default min-w-0 flex-1"
                  aria-label="Award table name"
                />
                <button type="submit" className="secondary shrink-0 p-1" aria-label="Save award table name">
                  <Check size={14} />
                </button>
                <button
                  type="button"
                  className="secondary shrink-0 p-1"
                  aria-label="Cancel renaming award table"
                  onClick={() => setRenamingId("")}
                >
                  <X size={14} />
                </button>
              </form>
            ) : (
              <>
                <button
                  type="button"
                  className="min-w-0 flex-1 text-left text-base font-medium text-gray-700 transition-colors hover:text-primary-700"
                  onClick={() => onOpen(table.id)}
                >
                  {label}
                  <span className="ml-2 text-xs font-normal text-gray-500">
                    {tenderCount} tender{tenderCount === 1 ? "" : "s"}
                  </span>
                </button>
                <button
                  type="button"
                  className="secondary shrink-0 p-1"
                  aria-label={`Rename award table ${label}`}
                  onClick={() => {
                    setRenamingId(table.id);
                    setDraftName(table.name || "");
                  }}
                >
                  <Pencil size={14} />
                </button>
                <button
                  type="button"
                  className="secondary shrink-0 p-1"
                  aria-label={`Delete award table ${label}`}
                  onClick={() => onDelete(table.id)}
                >
                  <Trash2 size={14} />
                </button>
              </>
            )}
          </li>
        );
      })}
    </ul>
  );
}

import { useState } from "react";

function defaultAwardTableName() {
  return `Tender Awards - ${new Date().getFullYear()}`;
}

export default function NewAwardTableForm({ creating, onCreate, onCancel }) {
  const [name, setName] = useState(defaultAwardTableName);

  return (
    <form
      id="new-award-table-form"
      aria-label="New award table"
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        onCreate(name);
      }}
    >
      <label className="block space-y-1 text-sm text-gray-700" htmlFor="award-table-name">
        <span>Award Table Name</span>
        <input
          id="award-table-name"
          maxLength={120}
          value={name}
          onChange={(event) => setName(event.target.value)}
          className="default w-full"
          required
        />
      </label>
      <div className="flex gap-2">
        <button type="button" className="secondary flex-1" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className="default flex-1" disabled={creating || !name.trim()}>
          {creating ? "Creating..." : "Create"}
        </button>
      </div>
    </form>
  );
}

import { useState } from "react";

const EDITABLE_FIELDS = [
  ["contractorName", "Contractor name", "text"],
  ["contractorAddress", "Contractor address", "text"],
  ["contractAmount", "Contract amount (BDT)", "number"],
  ["estimatedCost", "Estimated cost (BDT)", "number"],
  ["awardDate", "Award date", "text"],
  ["noaRef", "NOA reference", "text"],
  ["remarks", "Remarks", "text"],
];

/** Manual entry for the award details of one tender. */
export default function AwardTenderEditor({ tender, onSubmit, onCancel }) {
  const [values, setValues] = useState(() => Object.fromEntries(
    EDITABLE_FIELDS.map(([field]) => [field, tender[field] ?? ""]),
  ));
  const [saving, setSaving] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setSaving(true);
    try {
      await onSubmit(values);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      aria-label={`Award details for tender ${tender.tenderID}`}
      className="grid grid-cols-2 gap-2 rounded-lg bg-gray-50 p-2"
      onSubmit={submit}
    >
      {EDITABLE_FIELDS.map(([field, label, type]) => (
        <label
          key={field}
          className={`space-y-1 text-xs text-gray-700 ${field === "contractorAddress" || field === "remarks" ? "col-span-2" : ""}`}
        >
          <span>{label}</span>
          <input
            type={type}
            step={type === "number" ? "any" : undefined}
            min={type === "number" ? 0 : undefined}
            value={values[field]}
            onChange={(event) =>
              setValues((current) => ({ ...current, [field]: event.target.value }))}
            className="default w-full"
          />
        </label>
      ))}
      <div className="col-span-2 flex gap-2">
        <button type="button" className="secondary flex-1" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className="default flex-1" disabled={saving}>
          {saving ? "Saving..." : "Save"}
        </button>
      </div>
    </form>
  );
}

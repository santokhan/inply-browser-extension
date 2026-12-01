import { LogIn, Pencil, Trash2 } from "lucide-react";
import { twMerge } from "tailwind-merge";

const CUSTOMER_FIELDS = [
  ["email", "email", "break-all text-gray-800"],
  ["password", "********", "text-gray-500"],
  ["businessName", "businessName", "break-words text-gray-800"],
  ["registeredAddress", "registeredAddress", "whitespace-pre-wrap break-words text-gray-600"],
];

export default function CustomerCard({ customer, active = false, copiedField, loggingIn = false, loginDisabled = false, onCopy, onEdit, onDelete, onLogin }) {
  const fields = [
    ...CUSTOMER_FIELDS,
    ...(customer.bankName ? [["bankName", "bankName", "break-words text-gray-600"]] : []),
    ...(customer.branchName ? [["branchName", "branchName", "break-words text-gray-600"]] : []),
  ];

  return (
    <li className="rounded-lg border border-gray-200 p-2">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1 space-y-0.5 text-sm">
          {active && (
            <span className="mb-1 inline-block rounded bg-green-100 px-2 py-0.5 text-xs font-semibold text-green-800">
              Active in extension
            </span>
          )}
          {fields.map(([field, valueKey, style]) => {
            const copiedKey = `${customer.id}:${field}`;
            const displayedValue = valueKey === "********" ? valueKey : customer[valueKey] || "";
            const value = field === "password" ? customer.password || "" : displayedValue;
            const fieldLabel = field === "businessName" ? "name" : field === "registeredAddress" ? "address" : field === "bankName" ? "bank name" : field === "branchName" ? "branch name" : field;

            return (
              <button
                key={field}
                type="button"
                title={copiedField === copiedKey ? "Copied" : "Click to copy"}
                aria-label={`Copy ${fieldLabel} for ${customer.email}`}
                onClick={() => onCopy(customer, field, value)}
                className={twMerge("relative block w-full cursor-pointer rounded px-1 text-left transition-colors hover:bg-primary-50 hover:text-primary-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-400", style)}
              >
                {displayedValue}
                {copiedField === copiedKey && (
                  <span role="status" className="absolute left-full top-0 z-10 ml-2 whitespace-nowrap rounded bg-gray-800 px-2 py-1 text-[10px] font-medium text-white shadow">
                    Copied
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <div className="flex shrink-0 flex-col items-stretch gap-1">
          <button type="button" aria-label="Edit customer" title="Edit" onClick={() => onEdit(customer)} className="secondary flex h-9 w-9 items-center justify-center p-1!">
            <Pencil size={16} className="shrink-0" />
          </button>
          <button type="button" aria-label="Delete customer" title="Delete" onClick={() => onDelete(customer)} className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-md border border-red-700 danger-gradient bg-red-600 p-1 text-white shadow-sm transition-colors hover:border-red-800 hover:bg-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2">
            <Trash2 size={16} />
          </button>
        </div>
      </div>
      <button
        type="button"
        onClick={() => onLogin(customer)}
        disabled={loginDisabled}
        aria-label={`Log in to eProcure as ${customer.email}`}
        className="mt-2 flex w-full cursor-pointer items-center justify-center gap-1 rounded-lg brand-gradient bg-primary-600 px-3 py-2 text-sm font-medium text-white shadow-sm transition-colors hover:bg-primary-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-primary-600"
      >
        <LogIn size={14} /> {loggingIn ? "Opening eProcure…" : "Login"}
      </button>
    </li>
  );
}

import { LogIn, Trash2 } from "lucide-react";

// The card shows only the name and email; the full details live on the profile page.
const CUSTOMER_FIELDS = [
  ["businessName", "font-semibold wrap-break-word text-gray-900"],
  ["email", "break-all text-gray-500"],
];

export function getCustomerInitial(customer) {
  const name =
    customer.businessName?.trim() || customer.email?.trim() || "Contractor";
  const nameWithoutPrefix = name.replace(/^(?:m\/s|ms)\b\.?\s*/i, "");
  return (Array.from(nameWithoutPrefix)[0] || "C").toUpperCase();
}

export default function ContractorCard({
  customer,
  active = false,
  loggingIn = false,
  loginDisabled = false,
  onDelete,
  onLogin,
  onProfile,
}) {
  return (
    <li className="rounded-xl bg-white shadow p-2">
      <div className="flex items-center justify-between gap-2">
        {/* The initial, name and email together open the contractor profile. */}
        <div className="grow">
          <button
            type="button"
            onClick={() => onProfile?.(customer)}
            aria-label={`View profile for ${customer.businessName || customer.email}`}
            title="View contractor profile"
            className="group flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
          >
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary-100 text-sm font-semibold text-primary-700 transition group-hover:bg-primary-200">
              {getCustomerInitial(customer)}
            </span>
            <span className="block min-w-0 flex-1 space-y-0.5 text-sm">
              {active && (
                <span className="mb-1 inline-block rounded bg-green-100 px-2 py-0.5 text-xs font-semibold text-green-800">
                  Active in extension
                </span>
              )}
              {CUSTOMER_FIELDS.map(([field, style]) => {
                const value = customer[field]?.trim();
                return value ? (
                  <span
                    key={field}
                    className={`block transition-colors group-hover:text-primary-800 ${style}`}
                  >
                    {value}
                  </span>
                ) : null;
              })}
            </span>
          </button>
        </div>
        <button
          type="button"
          aria-label="Delete customer"
          title="Delete"
          onClick={() => onDelete(customer)}
          className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-md border border-red-700 danger-gradient bg-red-600 p-1 text-white shadow-sm transition-colors hover:border-red-800 hover:bg-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2"
        >
          <Trash2 size={16} />
        </button>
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

import { useState } from "react";
import { LogOut } from "lucide-react";
import { useTenantAuth } from "../../hooks/useTenantAuth";
import useCustomerSession from "../../hooks/useCustomerSession";

function getCustomerInitial(name) {
  const nameWithoutPrefix = name.trim().replace(/^(?:m\/s|ms)\b\.?\s*/i, "");
  return (Array.from(nameWithoutPrefix)[0] || "C").toUpperCase();
}

export default function CustomerSessionStatus({ onProfileClick }) {
  const { tenant } = useTenantAuth();
  const { currentCustomer, signOutCustomer } = useCustomerSession();
  const [signingOutCustomer, setSigningOutCustomer] = useState(false);
  const [error, setError] = useState("");

  async function handleCustomerSignOut() {
    setSigningOutCustomer(true);
    setError("");
    try {
      await signOutCustomer();
    } catch (error) {
      setError(error.message || "Could not log the customer out of e-GP.");
    } finally {
      setSigningOutCustomer(false);
    }
  }

  if (!tenant) return null;

  const customerName =
    currentCustomer?.businessName?.trim() ||
    currentCustomer?.email ||
    "Customer";
  const customerInitial = getCustomerInitial(customerName);

  return (
    <div className="border-gray-200 bg-white p-2">
      {currentCustomer ? (
        <div role="status" className="flex items-center gap-1 justify-between">
          <div className="grow">
            <button
              type="button"
              onClick={onProfileClick}
              aria-label={`View contractor profile for ${customerName}`}
              title="View contractor profile"
              className="flex min-w-0 flex-1 items-center gap-2 rounded-lg px-1 py-0.5 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
            >
              <span
                aria-hidden="true"
                className="flex size-9 shrink-0 items-center justify-center rounded-xl brand-gradient text-white shadow-sm font-semibold text-base"
              >
                {customerInitial}
              </span>
              <span className="min-w-0 flex-1">
                <span
                  className="block truncate font-semibold"
                  title={customerName}
                >
                  {customerName}
                </span>
                {currentCustomer.businessName?.trim() && (
                  <span className="block truncate text-gray-500">
                    {currentCustomer.email}
                  </span>
                )}
              </span>
            </button>
          </div>
          <button
            type="button"
            onClick={handleCustomerSignOut}
            aria-label="Log customer out of e-GP"
            title={
              signingOutCustomer
                ? "Logging out of e-GP…"
                : "Log customer out of e-GP"
            }
            aria-busy={signingOutCustomer}
            disabled={signingOutCustomer}
            className="shrink-0 rounded-lg border border-red-200 hover:bg-red-100 px-2 py-1.5 text-sm font-semibold text-red-700 transition disabled:cursor-not-allowed disabled:opacity-50 flex items-center gap-1"
          >
            <LogOut className="size-4" aria-hidden="true" /> Logout
          </button>
        </div>
      ) : (
        <p>Use Login on a saved customer in Customers to start.</p>
      )}
      {error && (
        <p role="alert" className="mt-1 text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}

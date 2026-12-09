import { useState } from "react";
import { doc, serverTimestamp, updateDoc } from "firebase/firestore";
import { ArrowLeft, Eye, EyeOff } from "lucide-react";
import { toast } from "react-toastify";
import { useLocation, useParams } from "wouter";
import { db } from "../../../firebase/config";
import { tenantCustomerPath } from "../../../data/tenantCustomerPaths";
import useCustomerSession from "../../../hooks/useCustomerSession";
import { useTenantAuth } from "../../../hooks/useTenantAuth";
import { ACTIVE_CUSTOMER_KEY } from "../../../utils/extensionCustomer";
import { useContractor } from "./ContractorProfilePage";

const DETAIL_FIELDS = [
  { key: "businessName", label: "Business name" },
  { key: "registeredAddress", label: "Registered address", multiline: true },
  { key: "bankName", label: "Bank name" },
  { key: "branchName", label: "Branch name" },
];

function EditForm({ customer, onDone }) {
  const { currentCustomer } = useCustomerSession();
  const tenantUid = useTenantAuth().tenant?.uid;
  const [values, setValues] = useState(() => ({
    password: customer.password || "",
    ...Object.fromEntries(DETAIL_FIELDS.map(({ key }) => [key, customer[key] || ""])),
  }));
  const [showPassword, setShowPassword] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const update = (key, value) => setValues((current) => ({ ...current, [key]: value }));

  async function save(event) {
    event.preventDefault();
    if (!values.password.trim()) {
      setError("Customer password is required.");
      return;
    }
    if (!tenantUid) {
      setError("Sign in again to save this contractor.");
      return;
    }

    setSaving(true);
    setError("");
    try {
      const details = Object.fromEntries(DETAIL_FIELDS.map(({ key }) => [key, values[key].trim()]));
      await updateDoc(doc(db, ...tenantCustomerPath(tenantUid, customer.id)), {
        password: values.password,
        ...details,
        updatedAt: serverTimestamp(),
      });
      // Keep the active extension session in step, so forms and encryption use the new values.
      if (currentCustomer?.id === customer.id) {
        await chrome.storage.local.set({
          encryptPassword: values.password,
          [ACTIVE_CUSTOMER_KEY]: { ...currentCustomer, ...details },
        });
      }
      toast.success("Contractor updated.");
      onDone();
    } catch (err) {
      setError(err.message || "Could not save the contractor.");
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} className="mx-3 space-y-3 rounded-2xl border border-gray-200 bg-white p-3 shadow-sm">
      <div>
        <h3 className="text-base font-semibold tracking-tight text-gray-900">Edit contractor</h3>
        <p className="mt-0.5 text-xs text-gray-500">Update the saved e-GP login and business details.</p>
      </div>

      <label className="block space-y-1 text-xs font-medium text-gray-700">
        Login email
        <input type="email" value={customer.email || ""} readOnly className="default bg-gray-100 text-gray-500" aria-describedby="contractor-email-help" />
        <p id="contractor-email-help" className="text-xs font-normal text-gray-500">Email cannot be changed after a customer is added.</p>
      </label>

      <label className="block space-y-1 text-xs font-medium text-gray-700">
        Password
        <span className="flex gap-2">
          <input
            type={showPassword ? "text" : "password"}
            autoComplete="new-password"
            value={values.password}
            onChange={(event) => update("password", event.target.value)}
            className="default min-w-0"
            required
          />
          <button
            type="button"
            aria-label={showPassword ? "Hide password" : "Show password"}
            title={showPassword ? "Hide password" : "Show password"}
            onClick={() => setShowPassword((shown) => !shown)}
            className="secondary shrink-0 px-2"
          >
            {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        </span>
      </label>

      {DETAIL_FIELDS.map(({ key, label, multiline }) => (
        <label key={key} className="block space-y-1 text-xs font-medium text-gray-700">
          {label}
          {multiline ? (
            <textarea rows={3} value={values[key]} onChange={(event) => update(key, event.target.value)} className="default" />
          ) : (
            <input type="text" value={values[key]} onChange={(event) => update(key, event.target.value)} className="default" />
          )}
        </label>
      ))}

      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}

      <div className="flex gap-2">
        <button type="button" onClick={onDone} disabled={saving} className="secondary flex-1">Cancel</button>
        <button type="submit" disabled={saving} className="default flex-1">{saving ? "Saving..." : "Save"}</button>
      </div>
    </form>
  );
}

/** `#/contractors/:id/edit` route. */
export default function ContractorEditPage() {
  const { customerId } = useParams();
  const { customer, saved, loading, error: profileError, recordError } = useContractor(customerId);
  // The profile can show a session copy when the record fails to load; editing cannot.
  const error = profileError || recordError;
  const [, navigate] = useLocation();
  const backToProfile = () => navigate(`/contractors/${encodeURIComponent(customerId)}`);

  return (
    <section className="space-y-3 py-3">
      <button
        type="button"
        onClick={backToProfile}
        className="mx-3 inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-sm font-medium text-gray-600 transition hover:bg-gray-100 hover:text-gray-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
      >
        <ArrowLeft size={16} aria-hidden="true" /> Back to profile
      </button>
      {error ? (
        <p role="alert" className="px-3 text-sm text-red-600">{error}</p>
      ) : loading || !saved ? (
        <p className="px-3 text-sm text-gray-500">Loading contractor...</p>
      ) : (
        <EditForm customer={customer} onDone={backToProfile} />
      )}
    </section>
  );
}

import { useEffect, useState } from "react";
import { doc, getDoc } from "firebase/firestore";
import { ArrowLeft, Pencil } from "lucide-react";
import { db } from "../../../firebase/config";
import { useTenantAuth } from "../../../hooks/useTenantAuth";
import { tenantCustomerPath } from "../../../data/tenantCustomerPaths";
import useCustomerSession from "../../../hooks/useCustomerSession";
import { useLocation, useParams } from "wouter";
import ContractorProfile from "./ContractorProfile";

export function useContractor(customerId) {
  const { currentCustomer } = useCustomerSession();
  // Wait for the tenant sign-in to be restored; reading it once at mount misses it after a panel reload.
  const tenantUid = useTenantAuth().tenant?.uid;
  const sessionCustomer = currentCustomer?.id === customerId ? currentCustomer : null;
  const [state, setState] = useState({ customerId: "", customer: null, error: "" });

  // Always load the saved record: the active session does not keep the password.
  useEffect(() => {
    let active = true;
    if (!tenantUid) {
      setState({ customerId, customer: null, error: "Sign in again to view this contractor." });
      return;
    }
    getDoc(doc(db, ...tenantCustomerPath(tenantUid, customerId)))
      .then((snapshot) => {
        if (!active) return;
        setState(snapshot.exists()
          ? { customerId, customer: { id: snapshot.id, ...snapshot.data() }, error: "" }
          : { customerId, customer: null, error: "This contractor could not be found." });
      })
      .catch((err) => {
        if (active) setState({ customerId, customer: null, error: err.message || "Could not load this contractor." });
      });
    return () => { active = false; };
  }, [customerId, tenantUid]);

  const loaded = state.customerId === customerId;
  if (sessionCustomer) {
    // Show the session copy at once; the saved record (with the password and any edits) wins once loaded.
    // `saved` is true once the stored record has loaded; editing waits for it.
    return { customer: { ...sessionCustomer, ...(loaded ? state.customer : null) }, saved: loaded && !!state.customer, loading: false, error: "", recordError: state.error };
  }
  if (!loaded) return { customer: null, saved: false, loading: true, error: "" };
  return { customer: state.customer, saved: !!state.customer, loading: false, error: state.error };
}

/** Standalone `#/contractors/:id` route, shown in place of the home workspace. */
export default function ContractorProfilePage() {
  const { customerId } = useParams();
  const { customer, saved, loading, error } = useContractor(customerId);
  const [, navigate] = useLocation();

  return (
    <section className="space-y-3 py-3">
      <div className="mx-3 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => navigate("/")}
          className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-sm font-medium text-gray-600 transition hover:bg-gray-100 hover:text-gray-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
        >
          <ArrowLeft size={16} aria-hidden="true" /> Back
        </button>
        {customer && (
          <button
            type="button"
            onClick={() => navigate(`/contractors/${encodeURIComponent(customerId)}/edit`)}
            className="secondary inline-flex items-center gap-1.5"
          >
            <Pencil size={15} aria-hidden="true" /> Edit
          </button>
        )}
      </div>
      {loading ? (
        <p className="px-3 text-sm text-gray-500">Loading contractor...</p>
      ) : error ? (
        <p role="alert" className="px-3 text-sm text-red-600">{error}</p>
      ) : (
        <ContractorProfile customer={customer} loginReady={saved} />
      )}
    </section>
  );
}

import {
  tenantCustomersPath,
  tenantCustomerPath,
} from "../../../data/tenantCustomerPaths.js";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  updateDoc,
} from "firebase/firestore";
import { Eye, EyeOff, Plus, RotateCw, Search, X } from "lucide-react";
import { toast } from "react-toastify";
import { twMerge } from "tailwind-merge";
import { tenantAuth, db } from "../../../firebase/config";
import { CUSTOMER_LOGIN_ACTION } from "../../../utils/customerLogin";
import useCustomerSession from "../../../hooks/useCustomerSession";
import CustomerCard from "./CustomerCard";
import { useLocation } from "wouter";

const EMPTY_CUSTOMER = {
  email: "",
  password: "",
  businessName: "",
  registeredAddress: "",
  bankName: "",
  branchName: "",
};

function customersCollection(tenantUid) {
  return collection(db, ...tenantCustomersPath(tenantUid));
}

export default function CustomerAccounts() {
  const { currentCustomer, recordCustomerLogin } = useCustomerSession();
  const [, navigate] = useLocation();
  const [customers, setCustomers] = useState([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [customer, setCustomer] = useState(EMPTY_CUSTOMER);
  const [editingId, setEditingId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loggingInId, setLoggingInId] = useState(null);
  const loginPending = useRef(false);

  const loadCustomers = useCallback(async () => {
    const tenant = tenantAuth.currentUser;
    if (!tenant) throw new Error("Sign in again to load your customers.");

    const customerCollection = customersCollection(tenant.uid);
    const snapshot = await getDocs(customerCollection);

    // Bring forward the older single-profile document the first time the new
    // customer list is opened, so existing saved details remain available.
    if (snapshot.empty) {
      const legacyRef = doc(db, "customerProfiles", tenant.uid);
      const legacySnapshot = await getDoc(legacyRef);
      if (legacySnapshot.exists()) {
        const legacy = legacySnapshot.data();
        if (legacy.email || legacy.password) {
          await addDoc(customerCollection, {
            ...EMPTY_CUSTOMER,
            ...legacy,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          const migrated = await getDocs(customerCollection);
          setCustomers(
            migrated.docs.map((item) => ({ id: item.id, ...item.data() })),
          );
          return;
        }
      }
    }

    setCustomers(
      snapshot.docs.map((item) => ({ id: item.id, ...item.data() })),
    );
  }, []);

  useEffect(() => {
    let active = true;
    loadCustomers()
      .catch((err) => {
        if (active) setError(err.message || "Could not load your customers.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [loadCustomers]);

  async function reloadCustomers() {
    if (refreshing) return;
    setRefreshing(true);
    setError("");
    setMessage("");
    try {
      await loadCustomers();
    } catch (err) {
      setError(err.message || "Could not reload your customers.");
    } finally {
      setRefreshing(false);
    }
  }

  function update(field, value) {
    setCustomer((current) => ({ ...current, [field]: value }));
  }

  function startEdit(item) {
    setFormOpen(true);
    setEditingId(item.id);
    setCustomer({
      email: item.email || "",
      password: item.password || "",
      businessName: item.businessName || "",
      registeredAddress: item.registeredAddress || "",
      bankName: item.bankName || "",
      branchName: item.branchName || "",
    });
    setShowPassword(false);
    setMessage("");
    setError("");
  }

  function resetForm() {
    setFormOpen(false);
    setEditingId(null);
    setCustomer(EMPTY_CUSTOMER);
    setShowPassword(false);
  }

  async function saveCustomer(event) {
    event.preventDefault();
    if ((!editingId && !customer.email.trim()) || !customer.password.trim()) {
      setError("Contractor email and password are required.");
      setMessage("");
      return;
    }

    const normalizedEmail = customer.email.trim().toLowerCase();
    const duplicate =
      !editingId &&
      customers.some(
        (item) =>
          item.id !== editingId &&
          item.email?.trim().toLowerCase() === normalizedEmail,
      );
    if (duplicate) {
      setError("A customer with this email already exists.");
      setMessage("");
      return;
    }

    setSaving(true);
    setError("");
    setMessage("");
    try {
      const tenant = tenantAuth.currentUser;
      if (!tenant) throw new Error("Sign in again to save your customer.");
      const values = {
        password: customer.password,
        businessName: customer.businessName.trim(),
        registeredAddress: customer.registeredAddress.trim(),
        bankName: customer.bankName.trim(),
        branchName: customer.branchName.trim(),
        updatedAt: serverTimestamp(),
      };

      if (editingId) {
        await updateDoc(
          doc(db, ...tenantCustomerPath(tenant.uid, editingId)),
          values,
        );
        setMessage("Customer updated.");
      } else {
        await addDoc(customersCollection(tenant.uid), {
          ...values,
          email: customer.email.trim(),
          createdAt: serverTimestamp(),
        });
        setMessage("Customer added.");
      }
      resetForm();
      await loadCustomers();
    } catch (err) {
      setError(err.message || "Could not save the customer.");
    } finally {
      setSaving(false);
    }
  }

  async function removeCustomer(item) {
    if (
      !window.confirm(`Delete the customer ${item.businessName || item.email}?`)
    )
      return;
    setError("");
    setMessage("");
    try {
      const tenant = tenantAuth.currentUser;
      if (!tenant) throw new Error("Sign in again to delete this customer.");
      await deleteDoc(doc(db, ...tenantCustomerPath(tenant.uid, item.id)));
      if (editingId === item.id) resetForm();
      setCustomers((current) =>
        current.filter((record) => record.id !== item.id),
      );
      setMessage("Customer deleted.");
    } catch (err) {
      setError(err.message || "Could not delete the customer.");
    }
  }

  async function loginCustomer(item) {
    if (loginPending.current) return;
    loginPending.current = true;
    setLoggingInId(item.id);
    setError("");
    setMessage("");
    try {
      const tenantUid = tenantAuth.currentUser?.uid;
      if (!tenantUid)
        throw new Error("Sign in again before logging in a customer.");
      const result = await chrome.runtime.sendMessage({
        action: CUSTOMER_LOGIN_ACTION,
        email: item.email,
        password: item.password,
      });
      if (!result?.ok)
        throw new Error(
          result?.message || "Could not start the customer login.",
        );
      if (!result.submitted) {
        toast.info(result.message);
        return;
      }
      if (tenantAuth.currentUser?.uid !== tenantUid)
        throw new Error("Sign in again before selecting a customer.");
      await recordCustomerLogin(item, result);
      setMessage(result.message);
    } catch (err) {
      const message = err.message || "Customer login failed. Try again.";
      setError(message);
      toast.error(message);
    } finally {
      loginPending.current = false;
      setLoggingInId(null);
    }
  }

  if (loading)
    return (
      <div className="p-3 text-sm text-gray-500">Loading customers...</div>
    );

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredCustomers = customers.filter((item) =>
    [item.email, item.businessName, item.registeredAddress].some((value) =>
      (value || "").toLowerCase().includes(normalizedQuery),
    ),
  );

  return (
    <div className="m-3 space-y-3">
      {!formOpen && (
        <div>
          <div className="mb-3 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-gray-800">
                e-GP Contractors
              </h2>
              <p className="text-xs text-gray-500">
                {customers.length} saved{" "}
                {customers.length === 1 ? "contractor" : "contractors"}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={reloadCustomers}
                disabled={refreshing}
                aria-label={
                  refreshing ? "Reloading customers" : "Reload customers"
                }
                title={refreshing ? "Reloading customers" : "Reload customers"}
                className="secondary flex items-center justify-center p-2 disabled:cursor-wait disabled:opacity-50"
              >
                <RotateCw
                  size={16}
                  aria-hidden="true"
                  className={twMerge(
                    refreshing && "animate-spin motion-reduce:animate-none",
                  )}
                />
              </button>
              {!editingId && (
                <button
                  type="button"
                  onClick={() => {
                    resetForm();
                    setFormOpen(true);
                    setError("");
                    setMessage("");
                  }}
                  className="secondary flex items-center gap-1"
                >
                  <Plus size={14} /> Add Contractor
                </button>
              )}
            </div>
          </div>

          <div className="mb-3 space-y-1">
            <div className="flex items-center gap-2">
              <label className="relative min-w-0 flex-1">
                <span className="sr-only">Search customers</span>
                <Search
                  size={16}
                  aria-hidden="true"
                  className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-gray-400"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  placeholder="Search by email or name"
                  className="default pl-8!"
                />
              </label>
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  aria-label="Clear customer search"
                  title="Clear search"
                  className="secondary shrink-0 p-2"
                >
                  <X size={16} />
                </button>
              )}
            </div>
            {normalizedQuery && (
              <p role="status" className="text-xs text-gray-500">
                {filteredCustomers.length} of {customers.length} customers
              </p>
            )}
          </div>

          {customers.length === 0 ? (
            <p className="rounded-lg bg-gray-50 p-3 text-sm text-gray-500">
              No contractors yet. Select Add contractor to get started.
            </p>
          ) : filteredCustomers.length === 0 ? (
            <p className="rounded-lg bg-gray-50 p-3 text-sm text-gray-500">
              No contractors match your search.
            </p>
          ) : (
            <ul className="space-y-2">
              {filteredCustomers.map((item) => (
                <CustomerCard
                  key={item.id}
                  customer={item}
                  active={
                    !!currentCustomer?.email &&
                    item.email?.trim().toLowerCase() ===
                      currentCustomer.email.trim().toLowerCase()
                  }
                  loggingIn={loggingInId === item.id}
                  loginDisabled={
                    loggingInId !== null || !item.email || !item.password
                  }
                  onEdit={startEdit}
                  onDelete={removeCustomer}
                  onLogin={loginCustomer}
                  onProfile={(item) =>
                    navigate(`/contractors/${encodeURIComponent(item.id)}`)
                  }
                />
              ))}
            </ul>
          )}
        </div>
      )}

      {formOpen && (
        <form
          onSubmit={saveCustomer}
          className="rounded-xl border border-gray-200 bg-white p-3 shadow-sm space-y-3"
        >
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-gray-800">
                {editingId ? "Edit contractor" : "Add a contractor"}
              </h3>
              <p>
                {editingId
                  ? "Update e-GP contractor details"
                  : "Add e-GP contractor login details"}
              </p>
            </div>
            <button
              type="button"
              disabled={saving}
              aria-label={editingId ? "Cancel edit" : "Cancel adding contractor"}
              onClick={() => {
                resetForm();
                setError("");
                setMessage("");
              }}
              className="secondary flex items-center gap-1"
            >
              <X size={16} /> Cancel
            </button>
          </div>

          <label className="block space-y-1 text-xs font-medium text-gray-700">
            Contractor email
            <input
              type="email"
              autoComplete="off"
              autoFocus={!editingId}
              value={customer.email}
              readOnly={!!editingId}
              aria-describedby={editingId ? "contractor-email-help" : undefined}
              onChange={(e) => update("email", e.target.value)}
              className={twMerge(
                "default",
                editingId && "bg-gray-100 text-gray-500",
              )}
              required={!editingId}
            />
            {editingId && (
              <p
                id="contractor-email-help"
                className="text-xs font-normal text-gray-500"
              >
                Email cannot be changed after a contractor is added.
              </p>
            )}
          </label>

          <label className="block space-y-1 text-xs font-medium text-gray-700">
            Password
            <div className="flex gap-2">
              <input
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                value={customer.password}
                onChange={(e) => update("password", e.target.value)}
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
            </div>
          </label>

          {editingId && (
            <>
              <label className="block space-y-1 text-xs font-medium text-gray-700">
                Business name (optional)
                <input
                  type="text"
                  autoComplete="organization"
                  value={customer.businessName}
                  onChange={(e) => update("businessName", e.target.value)}
                  className="default"
                />
              </label>

              <label className="block space-y-1 text-xs font-medium text-gray-700">
                Registered address (optional)
                <textarea
                  rows={2}
                  autoComplete="street-address"
                  value={customer.registeredAddress}
                  onChange={(e) => update("registeredAddress", e.target.value)}
                  className="default resize-y"
                />
              </label>

              <label className="block space-y-1 text-xs font-medium text-gray-700">
                Bank name (optional)
                <input
                  type="text"
                  value={customer.bankName}
                  onChange={(e) => update("bankName", e.target.value)}
                  className="default"
                />
              </label>

              <label className="block space-y-1 text-xs font-medium text-gray-700">
                Branch name (optional)
                <input
                  type="text"
                  value={customer.branchName}
                  onChange={(e) => update("branchName", e.target.value)}
                  className="default"
                />
              </label>
            </>
          )}

          <button type="submit" disabled={saving} className="default w-full">
            {saving ? "Saving..." : editingId ? "Save changes" : "Add contractor"}
          </button>
        </form>
      )}
      {error && (
        <p role="alert" className="text-xs text-red-600">
          {error}
        </p>
      )}
      {message && (
        <p role="status" className="text-xs text-green-700">
          {message}
        </p>
      )}
    </div>
  );
}

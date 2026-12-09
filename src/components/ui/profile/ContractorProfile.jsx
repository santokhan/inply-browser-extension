import { useState } from "react";
import { Building2, Check, Copy, KeyRound, Landmark, LogIn, Mail, MapPin } from "lucide-react";
import useCustomerSession from "../../../hooks/useCustomerSession";
import useContractorLogin from "../../../hooks/useContractorLogin";
import { getCustomerInitial } from "./CustomerCard";

const SECTIONS = [
  {
    title: "Account",
    fields: [
      { key: "email", label: "Login email", Icon: Mail },
      { key: "password", label: "Password", Icon: KeyRound, secret: true },
    ],
  },
  {
    title: "Business",
    fields: [
      { key: "businessName", label: "Business name", Icon: Building2 },
      { key: "registeredAddress", label: "Registered address", Icon: MapPin },
    ],
  },
  {
    title: "Bank",
    fields: [
      { key: "bankName", label: "Bank name", Icon: Landmark },
      { key: "branchName", label: "Branch name", Icon: MapPin },
    ],
  },
];
const ALL_FIELDS = SECTIONS.flatMap(({ fields }) => fields);

// No image field is collected today; show one if a record ever carries it.
function customerImage(customer) {
  return customer?.photoURL || customer?.logoUrl || customer?.imageUrl || "";
}

function Avatar({ customer }) {
  const [failedSrc, setFailedSrc] = useState("");
  const src = customerImage(customer);
  const showImage = src && failedSrc !== src;

  return (
    <div className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl border-4 border-white bg-linear-to-br from-primary-400 to-primary-700 text-2xl font-semibold text-white shadow-md">
      {showImage ? (
        <img src={src} alt="" className="size-full object-cover" onError={() => setFailedSrc(src)} />
      ) : (
        <span aria-hidden="true">{getCustomerInitial(customer || {})}</span>
      )}
    </div>
  );
}

// One detail row; filled values copy on click. Secret values are masked.
function FieldRow({ label, Icon, value, secret = false }) {
  const [status, setStatus] = useState("");
  const filled = Boolean(value?.trim());

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setStatus("Copied");
    } catch {
      setStatus("Copy failed");
    }
    window.setTimeout(() => setStatus(""), 1800);
  }

  const content = (
    <>
      <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary-50 text-primary-600">
        <Icon size={16} aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[11px] font-medium uppercase tracking-wide text-gray-500">{label}</span>
        {filled ? (
          <span className={`mt-0.5 block whitespace-pre-wrap break-words text-sm text-gray-800 ${secret ? "tracking-widest" : ""}`}>
            {secret ? "******" : value}
          </span>
        ) : (
          <span className="mt-0.5 block text-sm italic text-gray-400">Not added yet</span>
        )}
      </span>
    </>
  );

  if (!filled) return <div className="flex items-start gap-3 px-3 py-2.5">{content}</div>;

  return (
    <button
      type="button"
      onClick={copy}
      title="Click to copy"
      aria-label={`Copy ${label.toLowerCase()}`}
      className="group relative flex w-full items-start gap-3 px-3 py-2.5 text-left transition-colors hover:bg-primary-50/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-400"
    >
      {content}
      <span className="mt-1.5 shrink-0 text-gray-300 transition-colors group-hover:text-primary-600">
        {status === "Copied" ? <Check size={15} className="text-emerald-500" aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
      </span>
      {status && (
        <span role="status" className="absolute right-9 top-2 rounded bg-gray-800 px-2 py-1 text-[10px] font-medium text-white shadow">
          {status}
        </span>
      )}
    </button>
  );
}

/** `loginReady` is false until the saved record (with the password) has loaded. */
export default function ContractorProfile({ customer, loginReady = true }) {
  const { currentCustomer } = useCustomerSession();
  const { login, loggingInId } = useContractorLogin();
  const email = customer?.email?.trim().toLowerCase();
  // Same rule as the contractor card: the active session matches by login email.
  const active = Boolean(customer?.id) && (currentCustomer?.id === customer.id
    || (Boolean(email) && currentCustomer?.email?.trim().toLowerCase() === email));
  const loggingIn = loggingInId === customer?.id;
  const loginDisabled = !loginReady || loggingInId !== null || !customer?.email || !customer?.password;
  const completed = ALL_FIELDS.filter(({ key }) => customer?.[key]?.trim()).length;
  const percent = Math.round((completed / ALL_FIELDS.length) * 100);
  const name = customer?.businessName?.trim() || "Unnamed contractor";

  return (
    <div className="mx-3 space-y-3">
      <section aria-labelledby="contractor-profile-heading" className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
        <div className="flex items-center gap-3 px-3 py-3">
          <Avatar customer={customer} />
          <div className="min-w-0 flex-1">
            {active && (
              <span className="mb-1 inline-block rounded bg-green-100 px-2 py-0.5 text-xs font-semibold text-green-800">
                Active in extension
              </span>
            )}
            <h3 id="contractor-profile-heading" className="wrap-break-word text-lg font-semibold leading-snug tracking-tight text-gray-900">
              {name}
            </h3>
            {customer?.email && <p className="mt-0.5 break-all text-sm text-gray-500">{customer.email}</p>}
          </div>
        </div>
        <div className="border-t border-gray-100 px-3 py-2.5">
          <button
            type="button"
            onClick={() => login(customer)}
            disabled={loginDisabled}
            aria-label={`Log in to eProcure as ${customer?.email || name}`}
            title={!customer?.email || (loginReady && !customer?.password) ? "Add the login email and password to log in" : undefined}
            className="flex w-full cursor-pointer items-center justify-center gap-1 rounded-lg brand-gradient bg-primary-600 px-3 py-2 text-sm font-medium text-white shadow-sm transition-colors hover:bg-primary-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-primary-600"
          >
            <LogIn size={14} aria-hidden="true" /> {loggingIn ? "Opening eProcure…" : "Login"}
          </button>
        </div>
      </section>

      {SECTIONS.map(({ title, fields }) => (
        <section key={title} className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
          <h4 className="border-b border-gray-100 bg-gray-50/70 px-3 py-2 text-xs font-semibold uppercase tracking-wide text-gray-500">{title}</h4>
          <div className="divide-y divide-gray-100">
            {fields.map(({ key, label, Icon, secret }) => (
              <FieldRow key={key} label={label} Icon={Icon} secret={secret} value={customer?.[key] || ""} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

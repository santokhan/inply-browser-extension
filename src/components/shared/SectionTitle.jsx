/** Section heading: gradient icon badge, title and a short subtitle. */
export default function SectionTitle({ id, icon: Icon, title, subtitle }) {
  return (
    <div className="flex items-center gap-3 px-3 py-3">
      <span className="brand-gradient flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary-600 text-white shadow-sm">
        <Icon size={18} aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <h2 id={id} className="text-base font-semibold leading-tight text-gray-900">
          {title}
        </h2>
        {subtitle && <p className="truncate text-xs text-gray-500">{subtitle}</p>}
      </div>
    </div>
  );
}

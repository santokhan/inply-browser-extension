import Awards from "../award/Awards";

/** Award tab: the signed-in tenant's award tables in awards/{uid}/awardTables. */
export default function AwardSection() {
  return (
    <section aria-label="Awards" className="space-y-3 border-t border-gray-200 px-3 py-3">
      <Awards />
    </section>
  );
}

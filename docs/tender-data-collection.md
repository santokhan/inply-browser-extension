# Tender data collection

The **Build Table** action in a notice signs in to eProcure with a saved customer
account, collects tender summary data, saves each successful result, and opens
the last collected tender brief in that same tab. After the brief loads, it
reads the page in memory to extract financial amounts.

## Process

```mermaid
flowchart TD
    Start[Click Build Table] --> Check[Check tender IDs and tenant session]
    Check --> Login[Sign in using a saved customer account]
    Login --> Search[Search All Tenders for a tender ID]
    Search --> Wait[Wait for the result table to load]
    Wait --> Read[Read the matching row from #resultTable]
    Read --> Found{Matching row found?}
    Found -->|No| Missing[Record ID as missing]
    Found -->|Yes| Save[Show row and save result]
    Save --> More{More tender IDs?}
    Missing --> More
    More -->|Yes| Search
    More -->|No| Brief[Open last collected tender brief in the same tab]
    Brief --> Load[Wait for the brief page to load]
    Load --> ReadPage[Read page in memory]
    ReadPage --> Extract[Extract price, tender security and estimate]
    Extract --> SavePage[Save financial amounts with tender data]
```

## Implementation details

- `src/components/ui/rule/BuildTableButton.jsx` owns the collection loop and
  table display. It signs in using the first saved customer account with
  credentials; no specific customer needs to be selected.
- Customer sign-in uses the existing `loginCustomer` background action. If
  eProcure requests verification, the extension waits for it to be completed
  before continuing in the signed-in tab.
- `clickAllTendersLink` starts the All Tenders search for each ID. The collector
  polls the original tab for up to 30 seconds and reads the row whose tender ID
  matches the requested ID.
- A successful row is added to the displayed table and passed to `onSave`.
  Save errors are reported, but do not prevent later IDs from being collected.
- After collection finishes, the extension finds the last successfully
  collected row, its `tenderBrief_*` link, and matching `viewtenderform_*` form.
  It sets the form target to `_self` and clicks the link. This runs eProcure's
  own `onclick` handler, which submits the tender form in the current tab.
- After navigation, the extension waits up to 30 seconds for the same tab to
  finish loading a new eProcure page and reads its contents in memory. Page text
  and URL are not saved.
- It reads tender security from the lot table's Tender/Proposal Security column
  marked "Amount in BDT", avoiding the separate security submission deadline.
  It reads Price from a labeled price or Tender/Proposal Document Price field,
  with a Bank Draft label as a fallback. It reads the estimate from a labeled
  estimated/project cost field. Values are saved as `price`, `security`, and
  `estimatedCost` and shown in
  the table. The existing `credit` field remains visible and its saved value is
  carried forward when rebuilding the table. Financial amounts are stored as
  numbers; missing amounts are stored as `null` and displayed as a dash.
- In the supplied notice markup, the lot security amount is `150000` and the
  document price is `2500`. The markup has no estimated project
  cost field, so `estimatedCost` will remain blank for that notice.
- If an ID has no matching row, it is reported as missing. If the tender brief
  link cannot be found, collection remains complete and the failure is logged
  to the console. If the detail page does not load or its financial details
  cannot be saved, the summary data remains saved and the issue is reported in
  the console or with a toast.

When a notice has multiple tender IDs, each is searched and saved in sequence.
The final navigation opens the brief for the last ID that was successfully
collected.

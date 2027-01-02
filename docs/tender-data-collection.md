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

## Tenderer profile detail routes

Business collection fetches the registration, company, personal, and bank detail
pages directly. It does not open or navigate the eProcure tab to those pages.

The collection process:

1. Confirm that the logged-in eProcure tab has a `View Profile` link.
2. Read `uId`, `tId`, and `cId` from the profile link.
3. Replace only the JSP route and fetch each detail page with the same session:
   `ViewRegistrationDetail.jsp`, `ViewCompanyDetail.jsp`,
   `ViewPersonalDetail.jsp`, and `ViewBankDetail.jsp`.
4. Parse the fetched HTML in memory.
5. Merge the company and bank fields used by the extension.
6. Leave the visible eProcure tab unchanged.

Requests use `credentials: "include"` and `cache: "no-store"` so they retain the
logged-in eProcure session and return a fresh page.

The tenderer profile details can be collected by changing only the JSP path.
The query parameters identify the same user, tender, and company for every
detail page:

- `uId`: tenderer user ID
- `tId`: tender ID
- `cId`: company ID

```text
/tenderer/ViewRegistrationDetail.jsp?uId=DEMO_USER&tId=DEMO_TENDER&cId=DEMO_COMPANY
/tenderer/ViewCompanyDetail.jsp?uId=DEMO_USER&tId=DEMO_TENDER&cId=DEMO_COMPANY
/tenderer/ViewPersonalDetail.jsp?uId=DEMO_USER&tId=DEMO_TENDER&cId=DEMO_COMPANY
/tenderer/ViewBankDetail.jsp?uId=DEMO_USER&tId=DEMO_TENDER&cId=DEMO_COMPANY
/tenderer/ViewDVCDetails.jsp?uId=DEMO_USER&tId=DEMO_TENDER&cId=DEMO_COMPANY
```

The available detail pages are registration, company, personal, and bank
details, plus audited financial statements. Each route can be opened directly;
its business information does not have to be reached through visible
navigation.

The registration route fetches registration-level information:

- E-mail ID
- Nationality
- Country of business
- Registration date and time
- Registration type
- Registration approval date
- Registration expiry date

The registration page uses a two-column label/value table. Labels are in a
`td.ff` cell, and their values are in the following `td` cell. The parser
normalizes label text, such as removing punctuation and whitespace, before
matching aliases. It should ignore the navigation list and read only the detail
table.

For the supplied registration page, the collected values are:

```text
e-mail ID: demo@example.com
Nationality: Demo Nationality
Country of Business: Demo Country
Registration date & time: 01/01/2025 10:00
Registration Type: Tenderer / Consultant
Registration Approval Date: 02/01/2025 10:00
Registration Expiry Date: 01/01/2030 10:00
```
The route is the JSP path, while `uId`, `tId`, and `cId` remain the same. Query
parameter order does not change the request. For example:

```html
<a href="/tenderer/ViewRegistrationDetail.jsp?uId=DEMO_USER&amp;cId=DEMO_COMPANY&amp;tId=DEMO_TENDER">View Profile</a>
```

## Company details route

The company details route returns the organization identity, ownership,
registration, address, contact, and business-category information.

```text
/tenderer/ViewCompanyDetail.jsp?uId=DEMO_USER&tId=DEMO_TENDER&cId=DEMO_COMPANY
```

Fields returned by the supplied company page include:

- Company Unique Identification No
- Company Registration No.
- Company's Legal Status
- Company Name
- Company Name in Bangla
- Owner National ID
- Owner Full Name
- Owner Permanent District
- Owner Passport No
- Women Owned Enterprise
- Company's Establishment Date
- Trade License Issue Date
- Trade License Expiry Date
- Tax Identification Number
- Trade License Number
- Business Identification Number (BIN)
- VAT Registration Number
- Nature of Business
- Registered Address
- Country
- State / District
- City / Town
- Thana / Upazila
- Post Code / Zip Code
- Phone No
- Fax No
- Corporate / Head office Address
- Corporate / Head office Country
- Corporate / Head office State / District
- Corporate / Head office City / Town
- Corporate / Head office Thana / Upazila
- Corporate / Head office Post Code / Zip Code
- Corporate / Head office Phone No
- Corporate / Head office Fax No
- Company's website

For the supplied page, the collected identity values are:

```text
Company Unique Identification No: DEMO-UID-001
Company Registration No.: DEMO-REG-001
Company's Legal Status: Proprietor
Company Name: Demo Enterprise
Company Name in Bangla: ডেমো এন্টারপ্রাইজ
Owner National ID: DEMO-NID-001
Owner Full Name: Demo Owner
Owner Permanent District: Demo District
Owner Passport No:
Women Owned Enterprise: No
Company's Establishment Date: 01-Jan-2020
Trade License Issue Date: 01-Jan-2026
Trade License Expiry Date: 31-Dec-2027
Tax Identification Number: DEMO-TIN-001
Trade License Number: DEMO-TLN-001
Business Identification Number (BIN): DEMO-BIN-001
VAT Registration Number: DEMO-VAT-001
```

The supplied page also contains separate registered and corporate/head-office
addresses:

```text
Registered Address:
Vill: Demo Village, Post: Demo Post, P.S- Demo Police Station, District: Demo District
Country: Demo Country
State / District: Demo District
City / Town: Demo City
Thana / Upazila: Demo Upazila
Post Code / Zip Code: 1000
Phone No: +000-0000-000000
Fax No:

Corporate / Head office Address:
Demo Road, Demo Area, Demo City-1000.
Country: Demo Country
State / District: Demo State
City / Town: Demo City
Thana / Upazila: Demo Corporation
Post Code / Zip Code: 1000
Phone No: +000-0000-000000
Fax No:
Company's website:
```

## Personal details route

The personal details route returns the tenderer's named representative and
contact information.

```text
/tenderer/ViewPersonalDetail.jsp?uId=DEMO_USER&tId=DEMO_TENDER&cId=DEMO_COMPANY
```

Fields returned by the supplied personal page include:

- Title
- First Name
- Middle Name
- Last Name
- Name in Bangla
- Gender
- National ID
- Passport No.
- Designation
- Department
- Address 1
- Address 2
- Country
- State / District
- City / Town
- Thana / UpaZilla
- Post Code / Zip Code
- Phone No
- Fax No
- Mobile No
- Website

For the supplied page, the collected values are:

```text
Title: Mr.
First Name: Md.
Middle Name: Sample
Last Name: Person
Name in Bangla: নমুনা ব্যক্তি
Gender: Male
National ID: DEMO-NID-001
Passport No.: 
Designation: Proprietor
Department: Admin & Finance
Address 1: Demo Village, Demo Post, Demo District
Address 2:
Country: Demo Country
State / District: Demo District
City / Town: Demo City
Thana / UpaZilla: Demo Upazila
Post Code / Zip Code: 1000
Phone No: +000-0000-000000
Fax No:
Mobile No: +000-0000-000000
Website:
```

## Bank account details route

The bank details route returns one or more bank accounts in a table.

```text
/tenderer/ViewBankDetail.jsp?uId=DEMO_USER&tId=DEMO_TENDER&cId=DEMO_COMPANY
```

Table columns:

- Beneficiary Name
- Account Title
- Account Title (As Per Bangladesh Bank Guideline)
- Account No
- Bank Name
- Branch Name
- Routing No
- Account Type

For the supplied page, the collected rows are:

| Beneficiary Name | Account Title | Account Title (As Per Bangladesh Bank Guideline) | Account No | Bank Name | Branch Name | Routing No | Account Type |
|---|---|---|---|---|---|---|---|
| Demo Person | Demo Enterprise | Demo Enterprise | DEMO-ACCOUNT-001 | DEMO BANK ONE | DEMO BRANCH | DEMO-ROUTE-001 | Current |
| Demo Enterprise | Demo Enterprise | Demo Enterprise | DEMO-ACCOUNT-002 | DEMO BANK TWO | Demo Branch | DEMO-ROUTE-002 | Current |
| Demo Enterprise | Demo Enterprise | Demo Enterprise | DEMO-ACCOUNT-003 | DEMO BANK THREE | Demo Branch | DEMO-ROUTE-003 | Current |

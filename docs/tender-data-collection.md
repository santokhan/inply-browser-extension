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

## Common document library mapping

The MAP workflow reads files from `/DocumentBriefcaseSrBean` using the
`GetDocumentsWithPagingCommon` action. It returns XML in a jqGrid-style
`<rows>` document. Each `<row>` uses its `id` attribute as the document ID;
the nested `<cell>` values are positional:

| Cell index | Meaning |
| --- | --- |
| 0 | Serial number |
| 1 | File name |
| 2 | Description |
| 3 | Signature/hash |
| 4 | File size |
| 5 | Upload date |
| 6 | Actions |

Example with demo-only values:

```xml
<rows>
  <page>1</page>
  <total>1</total>
  <records>1</records>
  <row id="DEMO_DOCUMENT_ID">
    <cell>1</cell>
    <cell>DEMO_FILE.pdf</cell>
    <cell>Demo document</cell>
    <cell>DEMO_SIGNATURE</cell>
    <cell>12345</cell>
    <cell>01/01/2025</cell>
    <cell>...</cell>
  </row>
</rows>
```

The extension displays these XML rows in its mapping table and uses the row
`id` as the selected file ID. To map an uploaded file to a tender document
type, the page provides this form:

```html
<tr>
  <input type="hidden" name="maplotid" id="maplotid" value="null">
  <td class="t-align-center ff" id="trMapBtn">
    <select name="manDocId" class="formTxtBox_1" id="manDocId">
      <option value="1926808">Valid Trade License</option>
      <option value="1926809">Valid TIN Certificate</option>
      <option value="1926810">VAT Registration Certificate</option>
      <option value="1926811">Documentary evidence of adequacy of liquid assets</option>
      <option value="0">Other</option>
    </select>
    <label class="formBtn_1">
      <input type="button" name="btnMap" id="btnMap" value="Map"
        onclick="return mapDocumentData();">
    </label>
  </td>
</tr>
```

The MAP dialog discovers the Tenderer Information Form's
`TendererFormDocMapLTM.jsp` link and parses its page with `DOMParser`. It finds
the `form#form1` controls `#maplotid`, `#manDocId`, and `#btnMap`, then reads
the actual `manDocId` options. XML file rows are grouped into accordions for
Unassigned and each document type. Select multiple files, choose a destination
type, and use **Assign selected**; **Clear assignment** returns selected files
to Unassigned. The summary and accordion headings show selection and assignment
counts.

On Apply, each file assigned to a document type is submitted as an individual
credentialed form-encoded POST to the Tenderer Information Map page. The
captured request shape is:

```text
POST /tenderer/TendererFormDocMapLTM.jsp
  ?btnMap=Map
  &tenderId=DEMO_TENDER
  &formId=DEMO_FORM
  &docIds=DEMO_DOCUMENT_ID

Content-Type: application/x-www-form-urlencoded

maplotid=null&manDocId=DEMO_DOCUMENT_TYPE_ID&formId=DEMO_FORM&tenderId=DEMO_TENDER
```

The server responds with a redirect (observed status `302`). The extension
follows it, reports submitted requests, and saves the file-to-document-type
assignments locally. Verify the resulting mapping in **View Mapped Documents**;
if a later request fails in a multi-file Apply, earlier requests may already
have been submitted.

On Tender Preparation, each saved form has its own Map link. For example, the
Tenderer Information Form row links to both its mapping page and its mapped
documents view:

```html
<a href="TendererFormDocMapLTM.jsp?tenderId=DEMO_TENDER&amp;formId=DEMO_FORM&amp;lotId=null">Map</a>
<a href="ViewMappedDocLTM.jsp?tenderId=DEMO_TENDER&amp;formId=DEMO_FORM" target="_blank">View</a>
```

The mapper should discover the `TendererFormDocMapLTM.jsp` link from the
relevant form row in Tender Preparation and use its URL as-is. The mapping page
is specific to a tender form, while the MAP dialog's file-to-document-type
assignments are reusable across tenders.
Submitting the mapping form reaches this endpoint:

```text
/tenderer/TendererFormDocMapLTM.jsp?tenderId=DEMO_TENDER&formId=DEMO_FORM&msg=1&lotId=null&val=mapped
```

The `val=mapped` route is associated with the submitted mapping flow. Saved
assignments include the file signature, file name, and serial number so they
can be matched against the XML file list on a later MAP fetch.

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

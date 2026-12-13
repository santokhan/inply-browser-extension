# Notice Gather process

Notice Gather uses one authenticated eProcure tab for the complete workflow.

1. Customer login finishes and the tab ID is saved in `chrome.storage.local` under `noticeGatherTabId`.
2. The same tab opens **Restricted Tenders**.
3. The tender ID is entered and searched.
4. The result row is read and the tender's basic information is saved.
5. The tender result opens its Dashboard.
6. The Dashboard opens `Docs.` (`LotPckDocs.jsp`) in the same tab.
7. The Documents page opens the first matching tender form link. When available, the row labeled `Tenderer's Quoted Price` is selected first.
8. The form page opens `View Notice` in the same tab by extracting its `window.open(...)` URL and assigning it to `window.location`.
9. The Notice page is parsed for price, security, and estimated cost. The `#FormMatrix` table is used to read `Total Estimated Cost` when present.
10. The collected details are saved back to the current notice in Firestore.

The tab ID remains stable throughout the navigation sequence, so every injected script and every page read targets the same eProcure tab.

==================================================
PRINTING & PATIENT HISTORY REPORTING
==================================================

TASK:
Implement a complete production-grade printing and PDF reporting system
for laboratory results and patient history.

The feature must support:

1. Printing the current/final laboratory report.
2. Printing preliminary reports where permitted.
3. Reprinting previously released reports.
4. Printing a patient's historical laboratory results.
5. Printing selected historical tests/results.
6. Printing a date-range patient history.
7. Exporting the same reports to PDF.
8. Arabic RTL, English LTR, and bilingual reports.
9. Maintaining historical report integrity.

==================================================
1. CURRENT RESULT PRINTING
==================================================

From an Order/Result screen provide:

[Preview]
[Print]
[Save PDF]
[Reprint]

The printed report must contain:

LABORATORY HEADER
- Laboratory logo
- Laboratory name
- Address
- Contact information
- License/accreditation information if configured

PATIENT INFORMATION
- Patient ID
- Patient name
- Age
- Date of birth
- Sex
- Mobile if configured
- Referring physician

ORDER INFORMATION
- Order number
- Registration date/time
- Specimen collection date/time
- Report date/time
- Barcode/specimen ID

RESULTS
- Test name
- Result
- Unit
- Reference interval/reference text
- Flag
- Method where configured
- Comments

REPORT FOOTER
- Authorized reviewer/validator
- Laboratory comments
- Report status
- Page number
- Generation date/time

==================================================
2. PATIENT HISTORY PRINTING
==================================================

Add a dedicated:

"Patient History"

screen.

The screen must display the complete historical laboratory activity
for the selected patient.

Example:

PATIENT:
Ahmed Hassan

--------------------------------------------
Date        Order       Test          Result
--------------------------------------------
16/09/2026  00125       Hb            13.2
16/09/2026  00125       WBC           7.4
12/06/2026  00081       Hb            12.8
12/06/2026  00081       WBC           8.1
10/01/2026  00012       Hb            11.9
--------------------------------------------

==================================================
3. HISTORY FILTERS
==================================================

Patient History must support:

- Date From
- Date To
- Department
- Test
- Profile
- Order
- Specimen
- Result status

Quick filters:

[Last 7 Days]
[Last 30 Days]
[Last 3 Months]
[Last 6 Months]
[Last Year]
[All History]

==================================================
4. SELECTIVE HISTORY PRINTING
==================================================

Allow the user to select:

- One or more visits
- One or more orders
- One or more tests
- A date range
- All historical results

Then:

[Print Selected History]

Do NOT force the user to print the entire patient history.

==================================================
5. HISTORY REPORT FORMAT
==================================================

Create a dedicated "Patient Laboratory History" report.

Header:

إتقان ناهيا / Laboratory Name
Patient Laboratory History

Patient:
Patient ID:
Date of Birth:
Sex:

Period:
From:
To:

Then display chronological results.

For numeric tests:

Date | Test | Result | Unit | Reference | Flag

Example:

16/09/2026 | Hb | 13.2 | g/dL | 13.5–17.5 | LOW
12/06/2026 | Hb | 12.8 | g/dL | 13.5–17.5 | LOW
10/01/2026 | Hb | 11.9 | g/dL | 13.5–17.5 | LOW

==================================================
6. TEST-SPECIFIC HISTORY
==================================================

From the patient history screen, the user must be able to select a
specific test and view its historical results.

Example:

Patient → History → Hb

Display:

Date        Result      Unit       Reference
----------------------------------------------
10/01/2026  11.9        g/dL       13.5–17.5
12/06/2026  12.8        g/dL       13.5–17.5
16/09/2026  13.2        g/dL       13.5–17.5

Provide:

[Print Test History]

==================================================
7. TREND VIEW
==================================================

For numeric tests, optionally provide a trend chart.

Example:

Hb
|
18 ┤
16 ┤
14 ┤       ●
12 ┤ ●          ●
10 ┤
   └────────────────
     Jan   Jun   Sep

The chart must use the historical result values.

The chart must NOT invent missing values.

Only numeric results with compatible units may be plotted together.

==================================================
8. HISTORICAL REFERENCE RANGE
==================================================

CRITICAL REQUIREMENT:

When displaying historical results, use the reference interval that was
applicable to that result when it was finalized.

Do NOT recalculate historical reference ranges using the laboratory's
current ACTIVE reference interval.

Example:

Result from January 2026:
Reference = 12.0–16.0

Laboratory changes range in July 2026:
Reference = 11.5–15.5

The January result must continue to display:

12.0–16.0

==================================================
9. REPORT VERSIONING
==================================================

Every released report must have a version.

Example:

Report #2026-00125
Version 1

If amended:

Version 2

The user must be able to reprint the correct historical version.

Provide:

[View Original]
[View Current]
[Print Version]

Do NOT overwrite the original report.

==================================================
10. PRINT PREVIEW
==================================================

Before printing, display a print preview.

The preview must accurately represent the final printed/PDF output.

Support:

- A4
- Portrait
- Landscape where configured
- Margins
- Header/footer
- Page numbers
- Multi-page reports

The default laboratory report format should be A4 portrait.

==================================================
11. MULTI-PAGE REPORTS
==================================================

If an order contains many tests:

Page 1
Patient information
Results

Page 2
Continuation of results

Every page should contain:

- Laboratory identity
- Patient name/ID
- Order number
- Page X of Y

Do not split a single structured result component incorrectly across pages.

==================================================
12. ARABIC SUPPORT
==================================================

Printing must correctly support:

Arabic
English
Arabic + English

Use proper RTL layout for Arabic.

Arabic and English must not overlap or reverse incorrectly.

Test names may be displayed:

اسم التحليل
Test Name

or according to the laboratory's configured report template.

==================================================
13. REPORT TEMPLATES
==================================================

Report templates must be configurable.

Administrator can configure:

- Logo
- Laboratory name
- Address
- Phone
- Header
- Footer
- Result columns
- Reference columns
- Signature
- Comments
- Fonts
- Arabic/English labels
- Page layout

Clinical values must NOT be hard-coded inside templates.

Reference intervals must come from the resolved historical result snapshot.

==================================================
14. REPORT STATUS
==================================================

Clearly identify:

PRELIMINARY
FINAL
AMENDED
CANCELLED

Cancelled reports must not be presented as valid final reports.

If a report is amended, clearly identify the amended version.

==================================================
15. SECURITY
==================================================

Only authorized users may:

- Print
- Reprint
- Export PDF
- View sensitive patient history

All print/reprint/export operations should be auditable.

Audit:

User
Patient
Order
Report Version
Action
Date/Time

Actions:

PRINT
REPRINT
PDF_EXPORT
HISTORY_PRINT
HISTORY_EXPORT
PREVIEW

==================================================
16. PATIENT HISTORY ACCESS
==================================================

From the patient profile provide:

[View History]

The history should include:

Visits
Orders
Tests
Results
Reports

Example navigation:

Patient
 ↓
History
 ↓
Select Date/Test
 ↓
View Results
 ↓
Print History

==================================================
17. HISTORY SUMMARY
==================================================

At the top of the history screen show:

Total Visits
Total Orders
Total Tests
Last Visit
Last Order
Pending Results

Example:

Patient History

Visits: 14
Orders: 18
Tests: 73
Last Visit: 16/09/2026

==================================================
18. RESULT COMPARISON
==================================================

Allow comparison of the same test across dates.

Example:

Hb

Date        Result    Change
--------------------------------
10/01/2026  11.9
12/06/2026  12.8      +0.9
16/09/2026  13.2      +0.4

Only calculate differences when the results use compatible units and
represent the same test definition.

==================================================
19. EMPTY HISTORY
==================================================

If the patient has no historical results:

Display:

"No previous laboratory results found."

Do not generate an empty medical table.

==================================================
20. PERFORMANCE
==================================================

Patient history must remain responsive with thousands of historical
results.

Use database indexing on:

patient_id
order_id
test_id
result_date
specimen_id

Do not load the entire database into memory.

==================================================
21. PRINTING ACCEPTANCE TESTS
==================================================

TEST 34:
Print a single final laboratory report.

Expected:
A4 PDF/print output with correct patient, order, result, unit,
reference interval and flag.

TEST 35:
Print a multi-test order.

Expected:
All tests appear correctly across multiple pages if required.

TEST 36:
Print Arabic report.

Expected:
Correct RTL rendering and Arabic text.

TEST 37:
Print bilingual report.

Expected:
Arabic and English render correctly.

TEST 38:
Open patient history.

Expected:
All historical finalized results are displayed chronologically.

TEST 39:
Filter history by date range.

Expected:
Only results inside the selected period are displayed.

TEST 40:
Select one test from history.

Expected:
Historical results for that test are displayed chronologically.

TEST 41:
Print selected patient history.

Expected:
Only selected records appear in the report.

TEST 42:
Change the laboratory reference interval after an old result was
finalized.

Expected:
The historical report continues to display the historical reference
interval associated with the old result.

TEST 43:
Amend a released report.

Expected:
Original report remains accessible and a new version is created.

TEST 44:
Reprint an old report.

Expected:
The exact historical report version can be reproduced.

TEST 45:
Export patient history as PDF.

Expected:
PDF contains exactly the selected historical results.

TEST 46:
Print a numeric test history.

Expected:
Trend/history values are displayed correctly.

TEST 47:
Print qualitative history.

Expected:
Results such as Positive/Negative or Detected/Not Detected are displayed
as text without numeric flagging.

TEST 48:
Verify audit trail.

Expected:
Print, reprint, preview, PDF export and history export events are logged.

==================================================
FINAL ACCEPTANCE CRITERIA
==================================================

The printing system is complete only when a laboratory user can perform:

Patient Search
→ Patient Profile
→ Patient History
→ Select Order/Test/Date Range
→ Preview
→ Print / PDF

AND:

Patient
→ Current Order
→ Validate
→ Final Report
→ Preview
→ Print
→ Reprint Later

without losing historical reference intervals, report versions,
patient information, or audit history.
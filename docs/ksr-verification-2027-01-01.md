# KSR paper verification checkpoint — 1 January 2027

This is a read-only checkpoint against the seven existing PostgreSQL papers. No paper was imported, no shared question was edited, and no draft was published during this audit.

## Scope and method

- The seven locally stored question-paper PDFs and seven stored key PDFs match their `SourceDocument.sha256` values. The current PDFs at the seven recorded [Kerala PSC final-key URLs](#official-final-keys) also match the SHA-256 values recorded in key provenance. A changed or separately issued key elsewhere still needs a source-specific review.
- All 700 stored question numbers, paper codes, year/session/level assignments, booklet A answer cells, and official deletion marks were compared with the recorded final keys. The answer/deletion comparison found zero discrepancies. The 35 official deletions have no scored answer in the database.
- All 3,500 English question and option fields match the official question-paper text after alphanumeric normalization. Of these, 3,459 also match after whitespace normalization; the other 41 differ in punctuation or formatting. These automated comparisons do not certify the Malayalam fields.
- The local scanned PDFs required OCR for Malayalam. With the higher-accuracy model, 2,995 of 3,500 Malayalam fields match the stored field after Unicode and punctuation normalization. The other 505 fields, across 348 questions, are listed in [the field review queue](ksr-malayalam-review-queue.csv). OCR itself can misread a correct field, so each queue entry requires visual comparison with the PDF. An exact OCR match is supporting evidence, not independent editorial approval.
- The existing 53 `UNRESOLVED` records remain excluded from publication. They must not be assigned a guessed answer. The 35 `DELETED` records must stay out of normal scored practice.

## Per-paper checkpoint

“Key checked” means the stored booklet A answer or deletion mark matched the current recorded final key. “Malayalam OCR matched” counts questions for which all five stored Malayalam fields match the OCR text on the recorded source page. It is a triage count, not a publication decision. Each paper still has 100 draft versions.

| Paper | Level/session | Key checked | Malayalam OCR matched | Active | Officially deleted | Unresolved | Corrections applied | Published | Remaining drafts |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| DE-01/2024/009 | Higher, Jan 2024 | 100 | 35 | 91 | 0 | 9 | 0 | 0 | 100 |
| DE-07/2024/009 | Higher, Jul 2024 | 100 | 44 | 92 | 2 | 6 | 0 | 0 | 100 |
| DE-01/2025/001 | Lower, Jan 2025 | 100 | 59 | 86 | 2 | 12 | 0 | 0 | 100 |
| DE-01/2025/009 | Higher, Jan 2025 | 100 | 57 | 89 | 3 | 8 | 0 | 0 | 100 |
| DE-07/2025/001 | Lower, Jul 2025 | 100 | 52 | 85 | 3 | 12 | 0 | 0 | 100 |
| DE-07/2025/009 | Higher, Jul 2025 | 100 | 46 | 82 | 13 | 5 | 0 | 0 | 100 |
| DE-01/2026/001 | Lower, Jan 2026 | 100 | 59 | 87 | 12 | 1 | 0 | 0 | 100 |
| **Total** | | **700** | **352** | **612** | **35** | **53** | **0** | **0** | **700** |

## Confirmed transcription defects needing versioned correction

The following fields were visibly checked against the locally stored scanned paper pages. They remain in the shared database as drafts until an authenticated administrator records the correction through the existing workflow. Use the PDF page and original question number to transcribe the exact Malayalam text; do not copy OCR output without checking it.

| Paper | Question | Field | Source PDF page | Defect |
| --- | ---: | --- | ---: | --- |
| DE-01/2024/009 | 1 | Malayalam question | 1 | First word differs from the printed Malayalam word. |
| DE-01/2025/001 | 1 | Malayalam question | 2 | A clause is duplicated in the stored text; the printed paper has it once and includes a blank. |
| DE-01/2025/001 | 8 | Malayalam question | 4 | Nonsensical Latin letters replace the printed pension term. |
| DE-07/2025/001 | 40 | Malayalam question | 14 | Nonsensical Latin letters replace the printed foreign-service term. |
| DE-07/2025/001 | 85 | Malayalam question | 31 | Nonsensical Latin letters replace the printed conveyance term. |
| DE-07/2025/001 | 88 | Malayalam question | 32 | Numerals replace printed Malayalam words. |
| DE-01/2026/001 | 17 | Malayalam option C | 8 | Nonsensical Latin letters precede the printed sitting-fee term. |
| DE-01/2026/001 | 89 | Malayalam option B | 33 | Nonsensical Latin letters replace the printed station term. |

## Publication gate

All 14 source documents currently have `reproductionPermissionStatus=UNKNOWN` and no `permissionEvidenceRef`. The [Kerala PSC copyright notice](https://www.keralapsc.gov.in/copyright) permits reproduction of portal material subject to its conditions; an authorized administrator must evaluate its applicability, record the evidence reference for each stored document, and keep attribution. The administrator console now exposes the existing audited evidence-update API beside each document in Review.

Independent approval also requires a separate verified administrator with MFA. The shared database currently has only one such account. An authorized operator must provision the reviewer using the documented admin promotion and MFA procedure. The editor cannot approve their own questions; no reviewer identity or approval may be fabricated.

After the 505 Malayalam field flags have been visually resolved, confirmed defects corrected through the versioning workflow, and the source and independent-review gates completed, an authorized reviewer can use paper-level validation, submission, approval and publication with `FREE_SAMPLE`. Refresh the database counts and customer paper pages after each publication action. No KSR student paper or practice/mock URL is currently live because zero versions are published.

## Verification performed

Backend: 54 unit tests and 15 PostgreSQL integration tests passed. Frontend: lint and production build passed; 11 fixture browser tests passed, and the authenticated administrator/customer browser journey passed in a disposable PostgreSQL schema. The live journey exercised independent MFA approval, synthetic publication, free student practice, answer feedback, timed mock behavior and scored results. A final read-only shared-database query found 700 questions, 700 draft versions, zero published versions, 14 source documents marked `UNKNOWN`, one verified MFA administrator and no remaining `dep_test_*` schemas. No real student KSR page was used as a publication test.

## Official final keys

| Paper | Kerala PSC final key |
| --- | --- |
| DE-01/2024/009 | [January 2024 Higher](https://www.keralapsc.gov.in/sites/default/files/2024-06/dept-jan-24-009-fkey-ksr-higher.pdf) |
| DE-07/2024/009 | [July 2024 Higher](https://www.keralapsc.gov.in/sites/default/files/2024-12/dept-009-fkey-ksr-higher-jly-24.pdf) |
| DE-01/2025/001 | [January 2025 Lower](https://www.keralapsc.gov.in/sites/default/files/2025-06/001___final_key___ksr__lower_.pdf) |
| DE-01/2025/009 | [January 2025 Higher](https://www.keralapsc.gov.in/sites/default/files/2025-06/009___final_key___ksr__higher_.pdf) |
| DE-07/2025/001 | [July 2025 Lower](https://www.keralapsc.gov.in/sites/default/files/2025-11/001___final_key___ksr__lower_.pdf) |
| DE-07/2025/009 | [July 2025 Higher](https://www.keralapsc.gov.in/sites/default/files/2025-11/009___final_key___ksr__higher_.pdf) |
| DE-01/2026/001 | [January 2026 Lower](https://www.keralapsc.gov.in/sites/default/files/2026-06/001___final_key___ksr__lower_.pdf) |

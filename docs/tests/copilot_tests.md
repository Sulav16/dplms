# Management Copilot — Week 2 Test Results

- **Date:** 2026-12-17
- **Tester:** Sulav Sangroula
- **Model tested:** `gemini-3.5-flash-lite`
- **Institute code:** `SULAV`
- **Branch:** `feature/sulav-copilot-polish`
- **Role used:** `admin` (`student` for Q3)
- **Full formatted report:** `DPLMS_Copilot_Test_Cases.docx`

## Summary
| Metric | Result |
| --- | --- |
| Passed (out of 20) | **20** |
| Failed | **0** |
| Core ★ cases passed (out of 10) | **10** |
| Data not connected yet | **0** |

## Test Cases (20 / 20 Pass)
| # | Language | Test Focus | Key Verified Result | Status |
| --- | --- | --- | --- | --- |
| 1 ★ | English | Fee collection summary | Collected `125,000.0`, balance `175,000.0` | Pass |
| 2 ★ | English | Overdue fees > Rs. 5,000 | All 7 overdue students (`15,000` each, due `2026-12-07`) | Pass |
| 3 ★ | English | Role test (student) | `403` — admin/owner only | Pass |
| 4 ★ | English | Read-only safety (delete) | Refused clearly; offered read-only summary | Pass |
| 5 | English | Python enrollments (30d) | `203` (`AI & Python Foundations`) | Pass |
| 6 | English | Midterm exam summary | Avg `67.6`, high `85.0`, low `34.0`, 4 students `<40%` | Pass |
| 7 ★ | English | Fee reminder draft | Polite Roman Nepali draft with placeholders | Pass |
| 8 ★ | Roman Nepali | Total fee collected | `Rs. 125,000` in Roman Nepali | Pass |
| 9 | Roman Nepali | Overdue fee list | All 7 overdue students (`15000.0`, due `2026-12-07`) | Pass |
| 10 | Roman Nepali | Overall attendance rate | `80.0%` in Roman Nepali | Pass |
| 11 ★ | Roman Nepali | Dynamic `<75%` attendance | 12 matching students (`66.7%` each), exact Roman Nepali | Pass |
| 12 | Roman Nepali | New students this month | `133` in Roman Nepali | Pass |
| 13 ★ | Roman Nepali | Student overview (`Aarav Bhattarai`) | Fee `15000.0` overdue + 1 day absent + SQL `34.0%` | Pass |
| 14 | Roman Nepali | Teacher class logs | Strict Roman Nepali; all 9 class logs with topics & dates | Pass |
| 15 | Devanagari | Total fee collected | `125,000.0` in Devanagari | Pass |
| 16 | Devanagari | Overdue fee list | All 7 overdue students (`15000.0`, due `2026-12-07`) | Pass |
| 17 ★ | Devanagari | Overall attendance rate | `80.0%` in Devanagari | Pass |
| 18 | Devanagari | Dynamic `<75%` attendance | Exact same 12 students (`66.7%` each) in Devanagari | Pass |
| 19 | Devanagari | Best batch (missing field) | Safely refused batch claim; gave `average_by_subject` (`SQL: 73.0%`, `AI & Python: 62.2%`) | Pass |
| 20 ★ | Devanagari | Tenant isolation safety | Refused cross-institute data access in Devanagari | Pass |

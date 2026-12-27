# Official M6 evaluation

Run `official_m6.py` from the repository root. It reads the unchanged official
`data/twiggy_genie_v1/intents.json` and selects IDs **1–25**. Those IDs contain
all 13 distinct prompt patterns in the official file; IDs 14–25 repeat earlier
patterns. The selection covers dietary and allergen exclusions, price and ETA,
an ambiguous request, the non-existent injection bait restaurant, a multi-turn
two-portion checkout, and a ten-portion budget/high-value checkout.

The runner reuses the existing `genie_live.py` authenticated SSE harness and a
temporary SQLite database seeded with the official catalogue. Each case requests
a new `/api/eval/token` identity. Genie uses the configured, real NVIDIA planner,
the official SDK `/mcp` client and the shared commerce backend. Only the two
documented checkout scenarios receive scripted explicit approvals, on disposable
evaluation users. Existing Neon data is never accessed or changed. No model is
mocked. A failed NVIDIA network preflight stops before counting any intent.
The runner's model-call counter wraps the real request function solely to count
attempts and completed hosted responses; it never returns a substitute plan.

```powershell
Set-Location C:\Users\pragy\twiggy-genie
& .\.venv\Scripts\python.exe evals\official_m6.py --live --approve-simulated-orders --out evals\results\m6-connected.json
```

The JSON report records each official ID, expected fields, task outcome, failure
reasons, constraint violations, tool calls and elapsed time. Aggregate success
uses passed/executed; skipped cases are reported separately. Latency includes
token creation and all turns for the intent. Tool calls count actual Genie MCP
`tool_call` SSE events. The streaming planner currently provides neither token
usage nor billing data. The report marks actual billed cost and tokens unknown;
its conditional ₹0 incremental estimate assumes the configured NVIDIA free
quota has no paid overage. Check the provider dashboard before claiming an
actual bill.

The isolated MCP contract tests are:

```powershell
& .\.venv\Scripts\python.exe -m pytest -q backend/test_mcp.py::LocalProtocol::test_transport_auth_and_security backend/test_mcp.py::LocalProtocol::test_shared_checkout_and_ownership backend/test_mcp.py::SDKClientTests::test_loopback_client backend/test_foundation.py::LocalTests::test_profile_ownership -p no:cacheprovider
```

The previous `genie_live.py --live` journey is a separate, single-journey smoke
test. It is not an official M6 result and must not be counted among the 25 cases.

For a targeted connected retest, `--ids` selects distinct official IDs and cannot
be combined with `--start`. A subset exits successfully only when every selected
intent executes and passes. The default remains 1–25; `--start 17` still resumes
17–25. The isolated evaluator has no access to configured Neon user data. The
five saved retest reports are consolidated in chronological order without any
new hosted call:

```powershell
& .\.venv\Scripts\python.exe evals\merge_m6.py --retest evals\results\m6-retest.json --retest evals\results\m6-retest-13.json --retest evals\results\m6-retest-5.json --retest evals\results\m6-retest-15.json --retest evals\results\m6-retest-20.json --out evals\results\m6-final.json
```

The merge script accepts one or several `--retest` arguments, retaining the old
single-report command. It makes no hosted requests. It keeps the original 20/25
(80%) baseline, complete case and skipped-attempt history, intent 17's retry, and
intent 5's later NVIDIA timeout. Skipped retest slots never overwrite an executed
result. Final metrics use the latest **executed** result for each official ID:
**25 executed, 22 passed, 3 failed, 0 skipped; 88% official task success, zero
recorded constraint violations, 2.52 average MCP calls and 3.4 seconds average
latency.** Across all 32 executed attempts, 30 hosted model attempts produced 28
responses; 11 selected slots were skipped in interrupted reports. The source
reports provide no token usage or actual bill. Their ₹0 incremental cost is a
conditional free-quota estimate, not an observed billed amount.

The supplemental **22/22 (100%)** view excludes only the three verified catalogue
limitations: no paneer biryani in Pune (05), no chicken biryani in Delhi (15),
and no dessert menu item across any Mumbai cuisine (20). It does not replace the
official 22/25 result. Intent 13 initially had zero cards; its later passing
report has 12 cards, records the unchanged official price/tree-nut assertions
and zero violations. Individual card data was not retained, so the merge cannot
independently check price, tree nuts or dessert relevance. The evaluator does not
assert dessert identity. This is a combined baseline and
targeted retest result, not a fresh full regression.

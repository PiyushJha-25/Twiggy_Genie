"""Merge connected M6 reports by official intent ID without making hosted calls."""
import argparse
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RESULTS = ROOT / "evals" / "results"
BASELINE = (RESULTS / "m6-connected.json", RESULTS / "m6-resumed.json")
CATALOGUE_LIMITED = (5, 15, 20)
OFFICIAL = ROOT / "data" / "twiggy_genie_v1" / "intents.json"


def read_report(path):
    report = json.loads(path.read_text(encoding="utf-8"))
    rows = report.get("cases", [])
    ids = [row["id"] for row in rows]
    selected = report.get("selected_ids", [])
    if (len(ids) != len(set(ids)) or len(selected) != len(set(selected)) or
            any(number not in selected for number in ids)):
        raise ValueError(f"Invalid or duplicate case IDs in {path.name}")
    if (any(row["status"] not in ("pass", "fail") for row in rows) or
            len(rows) != report.get("executed") or
            sum(row["status"] == "pass" for row in rows) != report.get("passed") or
            sum(row["status"] == "fail" for row in rows) != report.get("failed") or
            len(selected) - len(rows) != report.get("skipped")):
        raise ValueError(f"Report counts disagree with cases in {path.name}")
    return report


def metrics(cases, selected):
    rows = [cases[number] for number in selected if number in cases]
    executed = len(rows)
    passed = sum(row["status"] == "pass" for row in rows)
    failures = {str(row["id"]): row.get("failure_reasons", []) for row in rows if row["status"] != "pass"}
    violations = {}
    for row in rows:
        for code in row.get("constraint_violations", []):
            violations[code] = violations.get(code, 0) + 1
    return {
        "selected_ids": selected, "executed": executed, "passed": passed,
        "failed": executed - passed, "skipped": len(selected) - executed,
        "task_success_percent": round(100 * passed / executed, 2) if executed else None,
        "constraint_violations": violations,
        "average_tool_calls": round(sum(row["tool_calls"] for row in rows) / executed, 2) if executed else None,
        "average_latency_seconds": round(sum(row["latency_seconds"] for row in rows) / executed, 3)
        if executed else None,
        "hosted_model_attempts": sum(row.get("model_attempts", 0) for row in rows),
        "hosted_model_responses": sum(row.get("model_responses", 0) for row in rows),
        "failure_reasons_by_id": failures,
        "llm_cost": {
            "actual_billed_inr": None, "provider_token_usage": None,
            "estimated_incremental_inr": 0 if executed else None,
            "method": "Assumes NVIDIA free quota with no paid overage. Provider token usage and billing "
                      "were not included in these reports; verify against the NVIDIA dashboard.",
        },
    }


def merge(paths, selected=range(1, 26)):
    selected = list(selected)
    attempts = {}
    baseline_cases = {}
    latest = {}
    retests = []
    all_rows = []
    skipped_slots = 0
    source_estimates = []
    for index, path in enumerate(paths):
        report = read_report(path)
        source_estimates.append(report.get("llm_cost", {}).get("estimated_incremental_inr"))
        if index >= len(BASELINE):
            retests.append({"report": path.name, "selected_ids": report["selected_ids"],
                            "executed": report["executed"], "passed": report["passed"],
                            "failed": report["failed"], "skipped": report["skipped"],
                            "blocked": report.get("blocked")})
        for row in report["cases"]:
            number = row["id"]
            if number not in selected:
                raise ValueError(f"Unexpected intent ID {number} in {path.name}")
            attempts.setdefault(str(number), []).append({"report": path.name,
                "report_blocked": report.get("blocked"), "report_model": report.get("model"), **row})
            all_rows.append(row)
            latest[number] = row
            if index < len(BASELINE):
                baseline_cases[number] = row
        for number in report["selected_ids"]:
            if number not in selected:
                raise ValueError(f"Unexpected selected intent ID {number} in {path.name}")
            if number not in {row["id"] for row in report["cases"]}:
                attempts.setdefault(str(number), []).append({"report": path.name,
                    "report_blocked": report.get("blocked"), "report_model": report.get("model"),
                    "id": number, "status": "skipped"})
                skipped_slots += 1
    if set(baseline_cases) != set(selected):
        raise ValueError("The original connected and resumed reports do not cover all 25 baseline IDs")
    final = metrics(latest, selected)
    prior_13 = [entry for entry in attempts.get("13", []) if entry["status"] == "fail" and
                entry.get("actual", {}).get("recommendation_count") == 0]
    last_13 = latest.get(13, {})
    expected_13 = next(row["expect"] for row in json.loads(OFFICIAL.read_text(encoding="utf-8"))
                       if row["id"] == 13)
    count_13 = last_13.get("actual", {}).get("recommendation_count")
    inconsistent_13 = (last_13.get("status") == "pass" and
                       (not isinstance(count_13, int) or count_13 == 0 or
                        bool(last_13.get("constraint_violations")) or
                        last_13.get("expected") != expected_13))
    observed_estimate = 0 if source_estimates and all(value == 0 for value in source_estimates) else None
    return {
        "baseline": metrics(baseline_cases, selected),
        "retest": retests[-1] if retests else None, "retests": retests,
        "final": final,
        "adjusted_excluding_catalogue_limitations": {
            "excluded_ids": list(CATALOGUE_LIMITED),
            **metrics(latest, [number for number in selected if number not in CATALOGUE_LIMITED]),
        },
        "all_attempts": {
            "executed_attempts": len(all_rows), "skipped_slots": skipped_slots,
            "hosted_model_attempts": sum(row.get("model_attempts", 0) for row in all_rows),
            "hosted_model_responses": sum(row.get("model_responses", 0) for row in all_rows),
            "measured_elapsed_seconds": round(sum(row["latency_seconds"] for row in all_rows), 3),
            "llm_cost": {"actual_billed_inr": None, "provider_token_usage": None,
                         "conditional_free_quota_estimate_inr": observed_estimate,
                         "method": "The source reports supply only a conditional free-quota estimate, "
                                   "not provider token usage or an actual bill."},
        },
        "intent_13_diagnostic": {
            "earlier_zero_option_failures": len(prior_13),
            "latest_status": last_13.get("status"), "latest_recommendation_count": count_13,
            "latest_assertions_match_official_expected": last_13.get("expected") == expected_13,
            "latest_recorded_constraint_violations": last_13.get("constraint_violations"),
            "reported_pass_inconsistent_with_zero_option_diagnostic": inconsistent_13,
            "card_level_assertions_independently_verifiable": False,
            "note": "The reports retain counts and assertion outcomes, not individual recommendation cards. "
                    "The merge cannot independently verify each card's price, listed allergens or dessert "
                    "identity. A later passing attempt does not erase the earlier zero-option failure.",
        },
        "attempt_history": attempts,
        "final_cases": [latest[number] for number in selected if number in latest],
        "source_reports": [path.name for path in paths],
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--retest", type=Path, action="append", default=[],
                        help="Connected retest report; repeat in chronological order")
    parser.add_argument("--out", type=Path, default=RESULTS / "m6-merged.json")
    args = parser.parse_args()
    paths = [*BASELINE, *args.retest]
    try:
        result = merge(paths)
    except (OSError, ValueError, KeyError, TypeError, json.JSONDecodeError) as error:
        parser.error(str(error))
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(result, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"Baseline: {result['baseline']['passed']}/{result['baseline']['executed']} passed "
          f"({result['baseline']['task_success_percent']}%)")
    print(f"Final: {result['final']['passed']}/{result['final']['executed']} passed "
          f"({result['final']['task_success_percent']}%)")
    print("Saved:", args.out)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

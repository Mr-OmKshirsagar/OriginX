from copy import deepcopy
from datetime import datetime, timedelta, timezone

import pytest

from app.services.risk_alerts import build_risk_alerts, synthetic_risk_alerts
from tests.conftest import create_test_client

BASE = "Metro service will be suspended for 2 hours tomorrow for maintenance."
START = datetime(2026, 6, 12, tzinfo=timezone.utc)
NOW = START + timedelta(days=2)


def windows(counts):
    output = []
    for i, count in enumerate(counts):
        start = START + timedelta(hours=i)
        output.append({"start": start.isoformat(), "coverage": "complete", "events": [
            {"event_id": f"{i}-{j}", "timestamp": (start + timedelta(seconds=j)).isoformat(), "claim_text": BASE}
            for j in range(count)
        ]})
    return output


def build(rows, **kwargs):
    return build_risk_alerts(scope="authorized scope", anchor=BASE, window_minutes=60, windows=rows, now=NOW, **kwargs)


def test_fictional_surge_warns_one_window_before_observed_surge():
    r = synthetic_risk_alerts("surge")
    watch, surge = r["windows"][7:9]
    assert r["provenance"] == "synthetic"
    assert watch["state"] == "watch" and surge["state"] == "review_now"
    assert watch["end_exclusive"] == surge["start"]
    assert watch["projection"]["projected_count"] == 9
    assert watch["baseline"]["counts"] == [3, 2, 3, 2, 3, 5]
    assert watch["projection"]["reference_threshold"] == 8
    assert watch["new_mutation_candidates"][0]["event_ids"]
    assert len(watch["new_mutation_candidates"]) == 2
    assert not surge["new_mutation_candidates"]


def test_walk_forward_includes_false_alert_and_worse_than_persistence():
    b = synthetic_risk_alerts("surge")["backtest"]
    assert (b["issued"], b["evaluated"], b["pending"], b["skipped_incomplete_next_window"]) == (4, 4, 0, 0)
    assert (b["crossing_hits"], b["false_crossing_alerts"], b["missed_crossings"]) == (2, 1, 0)
    assert b["projection_mae"] == 4 and b["persistence_mae"] == 3.75
    # Frozen at issue time; not recomputed using the target hour.
    assert b["evaluations"][2]["reference_threshold"] == 8


def test_stable_windows_no_alerts_or_fake_performance():
    r = synthetic_risk_alerts("steady")
    assert [w["state"] for w in r["windows"]] == ["insufficient"] * 6 + ["routine"] * 8
    assert r["backtest"]["evaluated"] == 0
    assert r["backtest"]["projection_mae"] is None


def test_gap_is_not_zero_and_breaks_baseline_and_forecast_evaluation():
    r = synthetic_risk_alerts("gap")
    assert r["windows"][7]["comparable_count"] is None
    assert all(w["state"] == "insufficient" for w in r["windows"][7:])
    assert r["windows"][8]["observed_records"] == 12
    assert r["backtest"]["skipped_incomplete_next_window"] == 1
    assert r["backtest"]["evaluated"] == 0


def test_six_complete_windows_after_gap_restore_assessment():
    data = windows([2] * 15)
    data[7]["coverage"] = "partial"
    r = build(data)
    assert r["windows"][7]["comparable_count"] is None
    assert all(w["state"] == "insufficient" for w in r["windows"][7:14])
    assert r["windows"][14]["state"] == "routine"


def test_low_volume_baseline_does_not_trigger_even_large_spike():
    r = build(windows([1]*6+[30]))
    assert r["latest"]["state"] == "insufficient"
    assert r["latest"]["baseline"] is None


def test_complete_zero_valid_but_not_the_same_as_missing():
    r = build(windows([4, 0, 4, 0, 4, 0, 12]))
    assert r["windows"][1]["eligible"] and r["windows"][1]["comparable_count"] == 0
    assert r["latest"]["state"] == "review_now"


def test_exact_duplicate_deduplicated_and_timezone_equivalent():
    data = windows([2]*6+[8])
    copy = deepcopy(data[-1]["events"][0])
    copy["timestamp"] = "2026-06-12T11:30:00+05:30"
    copy["claim_text"] = "  " + BASE.upper()
    data[-1]["events"].append(copy)
    r = build(data)["latest"]
    assert r["eligible"] and r["observed_records"] == 8 and r["duplicates_collapsed"] == 1


def test_conflicting_ids_exclude_and_invalidate():
    data = windows([2]*6+[8])
    copy = deepcopy(data[-1]["events"][0])
    copy["claim_text"] = "Conflicting observation"
    data[-1]["events"].append(copy)
    r = build(data)["latest"]
    assert not r["eligible"] and r["conflicting_rows"] == 2
    assert r["state"] == "insufficient" and r["comparable_count"] is None


@pytest.mark.parametrize("stamp", ["bad", "2026-06-12T06:00:00", "2026-06-12T07:00:00Z", "2026-06-12T05:59:59Z"])
def test_invalid_or_outside_timestamp_invalidates_window(stamp):
    data = windows([2]*6+[8])
    data[-1]["events"][0]["timestamp"] = stamp
    r = build(data)["latest"]
    assert not r["eligible"] and r["invalid_rows"] == 1
    assert r["projection"] is None


def test_later_reused_id_cannot_retroactively_change_earlier_decision():
    data = windows([2,3,2,3,2,3,5,7,12])
    first = build(data[:-1])
    data[-1]["events"][0]["event_id"] = data[-2]["events"][0]["event_id"]
    later = build(data)
    assert later["windows"][:-1] == first["windows"]
    assert later["latest"]["reused_rows"] == 1 and later["latest"]["state"] == "insufficient"
    assert first["backtest"]["pending"] == 1
    assert later["backtest"]["skipped_incomplete_next_window"] == 1


def test_candidate_watch_when_no_count_surge_and_unrelated_text_not_cue():
    data = windows([2]*6+[3])
    data[-1]["events"][0]["claim_text"] = BASE.replace("2 hours","24 hours")
    data[-1]["events"][1]["claim_text"] = BASE.replace("will be","will not be")
    data[-1]["events"][2]["claim_text"] = "No new 90-seat library auditorium opens."
    r = build(data)["latest"]
    assert r["state"] == "watch" and r["projection"] is None
    assert len(r["new_mutation_candidates"]) == 2


def test_replay_prefix_invariance_for_all_decisions():
    data = windows([2,3,2,3,2,3,5,7,12,13,6])
    full = build(data)["windows"]
    for i in range(1,len(data)+1):
        assert build(data[:i])["windows"] == full[:i]


@pytest.mark.parametrize("bad", ["gap", "reversed", "unaligned", "future", "missing_records"])
def test_invalid_window_structure_rejected(bad):
    data = windows([2,2])
    if bad == "gap": data[1]["start"] = (START+timedelta(hours=2)).isoformat()
    if bad == "reversed": data.reverse()
    if bad == "unaligned": data[0]["start"] = (START+timedelta(minutes=1)).isoformat()
    if bad == "future": data[0]["start"] = NOW.isoformat()
    if bad == "missing_records": data[0]["coverage"] = "missing"
    with pytest.raises(ValueError):
        build(data)


def test_api_synthetic_modes_and_validation():
    client = create_test_client()
    for scenario in ["surge", "steady", "gap"]:
        response = client.post("/analysis/risk-alerts",json={"mode":"synthetic","scenario":scenario})
        assert response.status_code == 200 and response.json()["scenario"] == scenario
    assert client.post("/analysis/risk-alerts",json={"mode":"synthetic","scope":"real"}).status_code == 422
    assert client.post("/analysis/risk-alerts",json={"mode":"reddit"}).status_code == 422
    assert client.post("/analysis/risk-alerts",json={"mode":"synthetic","scenario":"bogus"}).status_code == 422
    payload = {"mode":"submitted","scope":"authorized forum","reference_claim":BASE,
               "window_minutes":60,"windows":windows([2]*6+[8])}
    response=client.post("/analysis/risk-alerts",json=payload)
    assert response.status_code == 200
    assert response.json()["coverage_authority"] == "submitter-declared; not independently verified"
    assert response.json()["latest"]["state"] == "review_now"
    assert client.post("/analysis/risk-alerts",json={**payload,"windows":windows([100,101])}).status_code == 422
    assert client.post("/analysis/risk-alerts",json={**payload,"scenario":"surge"}).status_code == 422
    assert client.post("/analysis/risk-alerts",json={**payload,"windows":[]}).status_code == 422


def test_rate_limit_rule_present():
    from app.middleware.rate_limit import _rules
    assert any(r.path == "/analysis/risk-alerts" and r.method == "POST" for r in _rules())

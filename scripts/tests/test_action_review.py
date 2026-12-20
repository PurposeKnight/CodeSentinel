import json
import runpy
from pathlib import Path
from unittest.mock import MagicMock, patch

import pytest

ENGINE = runpy.run_path(str(Path(__file__).parents[1] / "action_review.py"))


def test_static_review_never_executes_repository_code(tmp_path):
    marker = tmp_path / "executed.txt"
    (tmp_path / "main.py").write_text(f"open({str(marker)!r}, 'w').write('executed')\n")
    (tmp_path / "README.md").write_text("# Example")

    def security(target):
        return {"findings": [], "errors": []}, 100

    report = ENGINE["build_report"](
        tmp_path, ENGINE["DEFAULT_POLICY"], security_runner=security
    )
    assert not marker.exists()
    assert report["status"] == "completed"
    assert report["performance_score"] is None
    assert "not executed" in report["tasks"][2]["report"]["method"]


def test_scanner_failure_cannot_pass_policy(tmp_path):
    def security(target):
        return {"findings": [], "errors": ["scanner missing"]}, None

    report = ENGINE["build_report"](
        tmp_path, ENGINE["DEFAULT_POLICY"], security_runner=security
    )
    assert report["status"] == "failed"
    assert report["tasks"][0]["status"] == "failed"
    assert report["tasks"][-1]["status"] == "failed"


def test_scanner_subprocesses_do_not_inherit_credentials(monkeypatch):
    monkeypatch.setenv("GH_TOKEN", "secret")
    monkeypatch.setenv("ACTIONS_RUNTIME_TOKEN", "secret")
    monkeypatch.setenv("SLACK_WEBHOOK", "secret")
    result = MagicMock(returncode=0, stdout=b'{"results": []}')
    with patch("subprocess.run", return_value=result) as command:
        assert ENGINE["run_json"](["bandit"]) == {"results": []}
    environment = command.call_args.kwargs["env"]
    assert (
        not {"GH_TOKEN", "ACTIONS_RUNTIME_TOKEN", "SLACK_WEBHOOK"} & environment.keys()
    )


@pytest.mark.parametrize(
    "policy",
    [
        {"min_security_score": 101},
        {"enabled_agents": ["deployment-agent"]},
        {"min_overall_score": True},
        {"enabled_agents": ["unknown"]},
    ],
)
def test_invalid_policies_are_rejected(policy):
    with pytest.raises(ValueError):
        ENGINE["policy_from_json"](json.dumps(policy))

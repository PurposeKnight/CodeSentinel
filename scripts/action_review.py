"""Run a review on an ephemeral Actions runner without executing repository code."""

import ast
import json
import os
import re
import subprocess
import sys
import tempfile
import urllib.error
import urllib.request
from datetime import UTC, datetime
from pathlib import Path

AGENTS = [
    "security-agent",
    "code-review-agent",
    "testing-agent",
    "documentation-agent",
    "deployment-agent",
]
DEFAULT_POLICY = {
    "min_security_score": 70,
    "min_overall_score": 60,
    "enabled_agents": AGENTS,
}
EXCLUDE = {".git", "node_modules", ".venv", "venv", "dist", "build", ".next", "vendor"}


def github(path, *, method="GET", data=None):
    request = urllib.request.Request(
        "https://api.github.com" + path,
        data=json.dumps(data).encode() if data is not None else None,
        method=method,
        headers={
            "Authorization": f"Bearer {os.environ['GH_TOKEN']}",
            "Accept": "application/vnd.github+json",
            "User-Agent": "CodeSentinel",
            "Content-Type": "application/json",
        },
    )
    with urllib.request.urlopen(request, timeout=30) as response:
        body = response.read(5_000_000)
        return json.loads(body) if body else None


def policy_from_json(value):
    data = {**DEFAULT_POLICY, **json.loads(value or "{}")}
    for field in ("min_security_score", "min_overall_score"):
        if type(data[field]) is not int or not 0 <= data[field] <= 100:
            raise ValueError("Invalid policy score")
    if not isinstance(data["enabled_agents"], list) or not data["enabled_agents"]:
        raise ValueError("Enable at least one analysis agent")
    if not set(data["enabled_agents"]) <= set(AGENTS) or not any(
        agent != "deployment-agent" for agent in data["enabled_agents"]
    ):
        raise ValueError("Invalid enabled agents")
    return data


def run_json(command, *, report_file=None, valid_codes=(0, 1)):
    # Do not pass OAuth, Actions runtime, or notification credentials to scanners.
    env = {
        key: value
        for key, value in os.environ.items()
        if key
        in {
            "PATH",
            "HOME",
            "TMPDIR",
            "TEMP",
            "TMP",
            "SYSTEMROOT",
            "LANG",
            "SSL_CERT_FILE",
        }
    }
    result = subprocess.run(
        command, capture_output=True, timeout=180, env=env, check=False
    )
    if result.returncode not in valid_codes:
        raise RuntimeError(f"{command[0]} exited with code {result.returncode}")
    raw = Path(report_file).read_bytes() if report_file else result.stdout
    if not raw or len(raw) > 20_000_000:
        raise RuntimeError(f"{command[0]} produced an empty or oversized report")
    return json.loads(raw)


def finding(scanner, file, severity, description, line=None, recommendation=None):
    return {
        "scanner": scanner,
        "file": file,
        "severity": severity.lower(),
        "line": line,
        "description": description,
        "recommendation": recommendation
        or "Review this finding and apply the appropriate fix.",
    }


def security_analysis(target):
    findings, coverage, errors = [], [], []
    with tempfile.TemporaryDirectory(prefix="sentinel-reports-") as output:
        commands = {
            "bandit": [
                "bandit",
                "-r",
                str(target),
                "-f",
                "json",
                "-o",
                f"{output}/bandit.json",
            ],
            "semgrep": ["semgrep", "scan", "--config=auto", "--json", str(target)],
            "gitleaks": [
                "gitleaks",
                "detect",
                f"--source={target}",
                "--no-git",
                "--redact",
                "--report-format=json",
                f"--report-path={output}/gitleaks.json",
            ],
            "trivy": [
                "trivy",
                "fs",
                "--scanners",
                "vuln,misconfig",
                "--format",
                "json",
                "--output",
                f"{output}/trivy.json",
                str(target),
            ],
        }
        for name, command in commands.items():
            try:
                report_file = (
                    f"{output}/{name}.json"
                    if name in {"bandit", "gitleaks", "trivy"}
                    else None
                )
                data = run_json(
                    command,
                    report_file=report_file,
                    valid_codes=(0,) if name == "trivy" else (0, 1),
                )
                if name == "bandit":
                    if data.get("errors"):
                        raise RuntimeError("Bandit could not parse some source files")
                    for item in data.get("results", []):
                        findings.append(
                            finding(
                                name,
                                item["filename"],
                                item["issue_severity"],
                                item["issue_text"],
                                item.get("line_number"),
                            )
                        )
                elif name == "semgrep":
                    if data.get("errors"):
                        raise RuntimeError("Semgrep reported incomplete analysis")
                    for item in data.get("results", []):
                        extra = item.get("extra", {})
                        severity = {"ERROR": "high", "WARNING": "medium"}.get(
                            extra.get("severity"), "info"
                        )
                        findings.append(
                            finding(
                                name,
                                item["path"],
                                severity,
                                extra.get("message", "Pattern finding"),
                                item.get("start", {}).get("line"),
                            )
                        )
                elif name == "gitleaks":
                    for item in data or []:
                        findings.append(
                            finding(
                                name,
                                item.get("File", ""),
                                "high",
                                item.get("Description", "Potential exposed secret"),
                                item.get("StartLine"),
                                "Revoke the credential and remove it from source.",
                            )
                        )
                else:
                    for result in data.get("Results", []):
                        for item in result.get("Vulnerabilities") or []:
                            findings.append(
                                finding(
                                    name,
                                    result.get("Target", ""),
                                    item.get("Severity", "low"),
                                    f"{item.get('PkgName')}: {item.get('VulnerabilityID')}. "
                                    f"{item.get('Title', '')}",
                                    recommendation=(
                                        f"Upgrade: {item.get('FixedVersion') or 'patched version'}."
                                    ),
                                )
                            )
                        for item in result.get("Misconfigurations") or []:
                            findings.append(
                                finding(
                                    name,
                                    result.get("Target", ""),
                                    item.get("Severity", "low"),
                                    item.get("Title", "Misconfiguration"),
                                )
                            )
                coverage.append({"scanner": name, "status": "completed"})
            except (
                OSError,
                ValueError,
                RuntimeError,
                subprocess.TimeoutExpired,
            ) as error:
                errors.append(f"{name}: {error}")
                coverage.append(
                    {"scanner": name, "status": "failed", "reason": str(error)}
                )
        requirements = target / "requirements.txt"
        if requirements.is_file():
            try:
                # Only audit explicitly pinned PyPI dependencies; never build/install PR packages.
                lines = [
                    line.split("#")[0].strip()
                    for line in requirements.read_text().splitlines()
                ]
                lines = [line for line in lines if line]
                if not all(
                    re.fullmatch(r"[A-Za-z0-9_.-]+==[A-Za-z0-9_.+!-]+", line)
                    for line in lines
                ):
                    raise ValueError(
                        "Use a fully pinned requirements.txt without URLs or directives"
                    )
                safe_requirements = Path(output) / "requirements.txt"
                safe_requirements.write_text("\n".join(lines))
                data = run_json(
                    [
                        "pip-audit",
                        "-r",
                        str(safe_requirements),
                        "--disable-pip",
                        "--no-deps",
                        "--format",
                        "json",
                    ]
                )
                for dependency in data.get("dependencies", []):
                    for item in dependency.get("vulns", []):
                        findings.append(
                            finding(
                                "pip-audit",
                                "requirements.txt",
                                "high",
                                f"{dependency['name']} {dependency['version']}: {item['id']}",
                                recommendation=(
                                    f"Upgrade to {', '.join(item.get('fix_versions', []))}."
                                ),
                            )
                        )
                coverage.append({"scanner": "pip-audit", "status": "completed"})
            except (
                OSError,
                ValueError,
                RuntimeError,
                subprocess.TimeoutExpired,
            ) as error:
                errors.append(f"pip-audit: {error}")
                coverage.append(
                    {"scanner": "pip-audit", "status": "failed", "reason": str(error)}
                )
        else:
            coverage.append(
                {
                    "scanner": "pip-audit",
                    "status": "skipped",
                    "reason": "No root requirements.txt; lockfile coverage is provided by Trivy.",
                }
            )
    summary = {
        severity: sum(f["severity"] == severity for f in findings)
        for severity in ("critical", "high", "medium", "low", "info")
    }
    score = max(
        0, 100 - summary["critical"] * 25 - summary["high"] * 15 - summary["medium"] * 5
    )
    for item in findings:
        item["file"] = (
            str(item["file"]).removeprefix(str(target) + os.sep).removeprefix("./")
        )
    return {
        "findings": findings[:200],
        "summary": summary,
        "coverage": coverage,
        "total_findings": len(findings),
        "errors": errors,
    }, None if errors else score


def collect_files(target):
    files = {}
    for root, dirs, names in os.walk(target, followlinks=False):
        dirs[:] = sorted(d for d in dirs if d not in EXCLUDE)
        for name in sorted(names):
            path = Path(root) / name
            if path.is_symlink() or path.suffix not in {
                ".py",
                ".js",
                ".jsx",
                ".ts",
                ".tsx",
                ".md",
            }:
                continue
            if len(files) >= 500:
                return files, True
            with path.open(encoding="utf-8", errors="replace") as stream:
                files[path.relative_to(target).as_posix()] = stream.read(100_000)
    return files, False


def local_analysis(files):
    quality, tests = [], []
    functions, documented, syntax_errors = 0, 0, []
    for name, source in files.items():
        if name.endswith(".md"):
            continue
        if len(source.splitlines()) > 500:
            quality.append(
                finding(
                    "structure",
                    name,
                    "low",
                    "This source file exceeds 500 lines.",
                    recommendation="Consider splitting cohesive responsibilities.",
                )
            )
        if name.endswith(".py"):
            try:
                tree = ast.parse(source)
                for node in ast.walk(tree):
                    if isinstance(
                        node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)
                    ):
                        functions += 1
                        documented += bool(ast.get_docstring(node))
                        if getattr(node, "end_lineno", node.lineno) - node.lineno > 60:
                            quality.append(
                                finding(
                                    "structure",
                                    name,
                                    "low",
                                    f"{node.name} exceeds 60 lines.",
                                    node.lineno,
                                    "Extract small, independently testable functions where useful.",
                                )
                            )
            except SyntaxError:
                syntax_errors.append(name)
    test_files = [
        name
        for name in files
        if any(part in {"tests", "test", "__tests__"} for part in name.split("/"))
        or Path(name).name.startswith("test_")
        or ".test." in name
        or ".spec." in name
    ]
    if not test_files:
        tests.append(
            {
                "file": "Repository",
                "test_status": "none detected",
                "explanation": "No conventional test files were found in the sampled source tree.",
                "recommendations": [
                    "Add tests for critical behavior and failure paths."
                ],
            }
        )
    has_readme = any(name.lower().startswith("readme.") for name in files)
    docs = (
        []
        if has_readme
        else [
            finding(
                "documentation",
                "README.md",
                "low",
                "No root README was found.",
                recommendation="Document setup, usage, and verification.",
            )
        ]
    )
    return {
        "quality": {
            "findings": quality[:100],
            "architecture_score": max(0, 100 - len(quality) * 3),
            "performance_score": None,
            "syntax_errors": syntax_errors,
            "method": "Static structure heuristics; not AI or performance benchmarking.",
        },
        "testing": {
            "findings": tests,
            "test_files_found": len(test_files),
            "method": "File discovery only. Tests were not executed; coverage is not measured.",
        },
        "documentation": {
            "findings": docs,
            "documentation_score": int(
                (60 if has_readme else 0)
                + (40 * documented / functions if functions else 40)
            ),
            "method": "README presence and Python docstring ratio in sampled files.",
        },
    }


def build_report(target, policy, *, security_runner=security_analysis):
    now = datetime.now(UTC).isoformat()
    tasks, scores = [], {}
    files, truncated = collect_files(target)
    analysis = local_analysis(files)
    for agent in policy["enabled_agents"]:
        if agent == "deployment-agent":
            continue
        status, reason = "completed", None
        if agent == "security-agent":
            report, scores["security_score"] = security_runner(target)
            if report.get("errors"):
                status, reason = "failed", "; ".join(report["errors"])
        elif agent == "code-review-agent":
            report = analysis["quality"]
            scores["architecture_score"] = report["architecture_score"]
            if report["syntax_errors"]:
                status, reason = (
                    "failed",
                    "Python syntax errors: " + ", ".join(report["syntax_errors"]),
                )
        elif agent == "testing-agent":
            report = analysis["testing"]
        else:
            report = analysis["documentation"]
            scores["documentation_score"] = report["documentation_score"]
        tasks.append(
            {
                "id": agent,
                "agent": agent,
                "status": status,
                "reason": reason,
                "report": {
                    **report,
                    "analysis_scope": {
                        "sampled_files": len(files),
                        "truncated": truncated,
                    },
                },
                "created_at": now,
                "updated_at": now,
            }
        )
    available = [value for value in scores.values() if value is not None]
    overall = int(sum(available) / len(available)) if available else None
    failed = any(task["status"] == "failed" for task in tasks)
    reason = "All enabled checks passed. No deployment was triggered."
    if failed:
        reason = "One or more analysis tasks failed."
    if "deployment-agent" in policy["enabled_agents"]:
        if (
            not failed
            and scores.get("security_score") is not None
            and scores["security_score"] < policy["min_security_score"]
        ):
            failed, reason = (
                True,
                f"Security score is below the threshold of {policy['min_security_score']}.",
            )
        if not failed and overall is not None and overall < policy["min_overall_score"]:
            failed, reason = (
                True,
                f"Overall score is below the threshold of {policy['min_overall_score']}.",
            )
        tasks.append(
            {
                "id": "deployment-agent",
                "agent": "deployment-agent",
                "status": "failed" if failed else "completed",
                "reason": reason,
                "report": {
                    "status": "gated" if failed else "passed",
                    "details": reason,
                },
            }
        )
    repository = os.environ.get("REPOSITORY", "local/repository")
    return {
        "schema_version": 1,
        "repository": repository,
        "id": repository.replace("/", "~") + "~" + os.environ.get("RUN_ID", "1"),
        "pull_request_number": int(os.environ.get("PR_NUMBER", "1")),
        "head_sha": os.environ.get("HEAD_SHA"),
        "status": "failed" if failed else "completed",
        "score": overall,
        "security_score": scores.get("security_score"),
        "architecture_score": scores.get("architecture_score"),
        "performance_score": None,
        "documentation_score": scores.get("documentation_score"),
        "tasks": tasks,
        "created_at": now,
        "updated_at": now,
        "engine": "github-actions",
        "policy": policy,
    }


def main():
    command = sys.argv[1]
    if command == "plan":
        repo, number = os.environ["REPOSITORY"], os.environ["PR_NUMBER"]
        if (
            not re.fullmatch(r"[\w.-]+/[\w.-]+", repo)
            or not number.isdigit()
            or int(number) <= 0
        ):
            raise ValueError("Invalid pull request")
        data = github(f"/repos/{repo}/pulls/{number}")
        sha = data["head"]["sha"]
        if not re.fullmatch(r"[a-f0-9]{40}", sha):
            raise ValueError("Invalid head commit")
        with open(os.environ["GITHUB_OUTPUT"], "a") as stream:
            stream.write(f"head_sha={sha}\n")
    elif command == "scan":
        report = build_report(
            Path(sys.argv[2]).resolve(), policy_from_json(os.environ.get("POLICY"))
        )
        Path(sys.argv[3]).write_text(json.dumps(report), encoding="utf-8")
    elif command == "gate":
        report = json.loads(Path(sys.argv[2]).read_text())
        raise SystemExit(0 if report["status"] == "completed" else 1)
    elif command == "notify":
        report = json.loads(Path(sys.argv[2]).read_text())
        repo = os.environ["REPOSITORY"]
        if report.get("repository") != repo or not isinstance(
            report.get("pull_request_number"), int
        ):
            raise ValueError("Report identity mismatch")
        body = (
            f"## CodeSentinel review\n\nStatus: **{report['status']}** · "
            f"Score: {report.get('score')} / 100\n"
        )
        body += f"\n[Open workflow and full report]({os.environ['RUN_URL']})\n"
        for task in report.get("tasks", [])[:5]:
            body += f"\n- {task['agent']}: {task['status']}"
        body += (
            "\n\nStatic scan and heuristic recommendations; tests were not executed."
        )
        try:
            github(
                f"/repos/{repo}/issues/{report['pull_request_number']}/comments",
                method="POST",
                data={"body": body[:20_000]},
            )
        except urllib.error.HTTPError as error:
            if error.code != 403:
                raise
            print(
                "PR comment unavailable with this run's permissions; "
                "the report artifact is still available."
            )
        webhook = os.environ.get("SLACK_WEBHOOK", "")
        if webhook:
            if not webhook.startswith("https://hooks.slack.com/services/"):
                raise ValueError("Invalid Slack webhook")
            request = urllib.request.Request(
                webhook,
                data=json.dumps({"text": body}).encode(),
                headers={"Content-Type": "application/json"},
            )
            with urllib.request.urlopen(request, timeout=15):
                pass


if __name__ == "__main__":
    main()

import asyncio
import json
import pathlib
from typing import Any

from app.core.logging import get_logger
from app.infrastructure.scanners.base import Scanner, communicate_with_timeout

logger = get_logger(__name__)


class PipAuditScanner(Scanner):
    async def scan(self, target_dir: str) -> list[dict[str, Any]]:
        logger.info("pip_audit_scan_starting", target_dir=target_dir)

        # Check if project has Python dependency files
        path = pathlib.Path(target_dir)
        has_dep_file = any(
            (path / file).exists()
            for file in ["requirements.txt", "pyproject.toml", "setup.py", "Pipfile"]
        )
        if not has_dep_file:
            logger.info("pip_audit_skip_no_dependency_files")
            return []

        if not (path / "requirements.txt").is_file():
            raise RuntimeError(
                "Dependency audit requires a requirements.txt export for this project"
            )

        try:
            proc = await asyncio.create_subprocess_exec(
                "pip-audit",
                "-r",
                "requirements.txt",
                "--format",
                "json",
                cwd=target_dir,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.PIPE,
            )
            stdout, _ = await communicate_with_timeout(proc)
        except FileNotFoundError:
            logger.warning("pip_audit_binary_not_found")
            raise

        if proc.returncode not in (0, 1):
            raise RuntimeError(f"Scanner failed with exit code {proc.returncode}")

        findings = []
        try:
            output_str = stdout.decode("utf-8").strip()
            if not output_str:
                raise RuntimeError("Scanner returned an empty report")

            data = json.loads(output_str)
            dependencies = data.get("dependencies", [])
            for dep in dependencies:
                vulns = dep.get("vulns", [])
                for vuln in vulns:
                    findings.append(
                        {
                            "scanner": "pip-audit",
                            "vulnerability_id": vuln.get("id", "unknown"),
                            "file": "requirements.txt",
                            "line": None,
                            "severity": "high",
                            "description": (
                                f"Dependency {dep.get('name')} ({dep.get('version')}) "
                                f"has vulnerability: {vuln.get('description', '')}. "
                                f"Fix: {', '.join(vuln.get('fix_versions', [])) or 'N/A'}"
                            ),
                            "code_snippet": None,
                        }
                    )
        except Exception as exc:
            logger.warning("pip_audit_parse_failed", error=str(exc))
            raise

        logger.info("pip_audit_scan_completed", findings_count=len(findings))
        return findings

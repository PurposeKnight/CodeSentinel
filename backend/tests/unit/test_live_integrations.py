import asyncio
import subprocess
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from pydantic import ValidationError

from app.api.routes.repositories import unlink_repository
from app.core.config import Settings
from app.domain.models import User
from app.infrastructure.git_service import GitService
from app.infrastructure.scanners.base import communicate_with_timeout
from app.infrastructure.source_context import collect_source_context
from app.schemas.analysis import CodeAnalysisReport
from app.schemas.repositories import LinkRepositoryRequest, RepositorySettingsUpdate


@pytest.mark.asyncio
async def test_diff_includes_every_commit_in_a_pull_request(tmp_path):
    def git(*args):
        return (
            subprocess.run(
                ["git", "-c", "user.name=Test", "-c", "user.email=test@example.com", *args],
                cwd=tmp_path,
                check=True,
                capture_output=True,
            )
            .stdout.decode()
            .strip()
        )

    git("init")
    (tmp_path / "base.py").write_text("# base\n")
    git("add", ".")
    git("commit", "-m", "base")
    git("update-ref", "refs/codesentinel/base", "HEAD")
    for number in (1, 2):
        (tmp_path / f"change{number}.py").write_text(f"# change {number}\n")
        git("add", ".")
        git("commit", "-m", f"change {number}")
    diff = await GitService().get_diff(str(tmp_path))
    assert "change1.py" in diff
    assert "change2.py" in diff
    assert "base.py" not in diff


def test_ai_context_contains_real_excerpts_but_excludes_dependencies(tmp_path):
    (tmp_path / "main.py").write_text("def hello(): return 1")
    (tmp_path / "node_modules").mkdir()
    (tmp_path / "node_modules" / "dependency.js").write_text("ignored")
    context = collect_source_context(str(tmp_path))
    assert context["excerpts"] == {"main.py": "def hello(): return 1"}
    assert collect_source_context(str(tmp_path), limit=5)["excerpts"]["main.py"] == "def h"


@pytest.mark.parametrize(
    "report",
    [
        {"findings": [], "architecture_score": 100},
        {"findings": [], "architecture_score": 101, "performance_score": 80},
        {"findings": [], "architecture_score": "95", "performance_score": 80},
    ],
)
def test_missing_or_invalid_ai_scores_cannot_default_to_a_pass(report):
    with pytest.raises(ValidationError):
        CodeAnalysisReport.model_validate(report)


@pytest.mark.parametrize("url", ["http://localhost/private", "https://example.com/hook"])
def test_notification_urls_must_be_slack_webhooks(url):
    with pytest.raises(ValidationError):
        RepositorySettingsUpdate(slack_webhook_url=url)


@pytest.mark.asyncio
async def test_timed_out_scanner_is_terminated():
    proc = MagicMock(returncode=None)

    async def stall():
        await asyncio.sleep(1)

    proc.communicate = stall
    proc.wait = AsyncMock()
    with pytest.raises(TimeoutError):
        await communicate_with_timeout(proc, deadline_seconds=0.001)
    proc.kill.assert_called_once()
    proc.wait.assert_awaited_once()


@pytest.mark.asyncio
async def test_disconnect_removes_only_codesentinel_webhook():
    client = AsyncMock()
    response = MagicMock(status_code=200)
    response.json.return_value = [
        {"id": 1, "config": {"url": "https://dashboard.test/api/v1/webhooks/github"}},
        {"id": 2, "config": {"url": "https://another-app.test/webhook"}},
    ]
    client.get.return_value = response
    client.delete.return_value = MagicMock(status_code=204)
    context = AsyncMock()
    context.__aenter__.return_value = client
    redis = MagicMock()
    with (
        patch("app.api.routes.repositories.require_repository_access", new=AsyncMock()),
        patch("httpx.AsyncClient", return_value=context),
        patch("redis.Redis", return_value=redis),
    ):
        await unlink_repository(
            LinkRepositoryRequest(repository="org/repo"),
            User("u1", 1, "test", None, None, "real-token"),
            Settings(github_redirect_uri="https://dashboard.test/api/v1/auth/callback"),
            MagicMock(),
        )
    assert client.delete.call_count == 1
    assert client.delete.call_args.args[0].endswith("/hooks/1")
    redis.srem.assert_called_once_with("codesentinel:linked_repos", "org/repo")

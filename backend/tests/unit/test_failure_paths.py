from unittest.mock import AsyncMock

import pytest
from pydantic import ValidationError

from app.domain.models import AgentTask, PullRequestReview
from app.schemas.repositories import RepositorySettingsUpdate
from app.services.review_coordinator import ReviewCoordinator
from app.services.security_agent_service import SecurityAgentService


@pytest.mark.asyncio
@pytest.mark.parametrize("deployment_enabled", [True, False])
async def test_failed_analysis_cannot_pass_review(deployment_enabled):
    repository, notifier, publisher = AsyncMock(), AsyncMock(), AsyncMock()
    review = PullRequestReview("r1", "org/repo", 1, None, "pending", security_score=95)
    repository.get_review.return_value = review
    repository.get_repository_settings.return_value = {
        "enabled_agents": ["security-agent", "deployment-agent"]
        if deployment_enabled
        else ["security-agent"],
    }
    tasks = [AgentTask("t1", "r1", "security-agent", "failed")]
    repository.get_tasks.return_value = tasks
    await ReviewCoordinator(
        repository, notifier, event_publisher=publisher
    ).check_and_finalize_review("r1")
    assert repository.save_review.call_args.args[0].status == "failed"
    publisher.publish_agent_task.assert_not_awaited()


@pytest.mark.asyncio
async def test_scanner_failure_is_not_a_clean_security_report():
    service = SecurityAgentService(AsyncMock(), AsyncMock())
    service._scanners = [AsyncMock()]
    service._scanners[0].scan.side_effect = FileNotFoundError("scanner unavailable")
    with pytest.raises(RuntimeError, match="incomplete"):
        await service.run_security_analysis("org/repo", 1)


@pytest.mark.parametrize(
    "data",
    [
        {"min_security_score": 101},
        {"min_overall_score": -1},
        {"enabled_agents": []},
        {"enabled_agents": ["deployment-agent"]},
        {"enabled_agents": ["unknown"]},
    ],
)
def test_invalid_repository_policies_are_rejected(data):
    with pytest.raises(ValidationError):
        RepositorySettingsUpdate(**data)


@pytest.mark.asyncio
async def test_sample_ai_reports_cannot_authorize_live_release():
    repository, notifier, publisher = AsyncMock(), AsyncMock(), AsyncMock()
    repository.get_review.return_value = PullRequestReview(
        "r1",
        "org/repo",
        1,
        None,
        "pending",
        security_score=100,
    )
    repository.get_repository_settings.return_value = None
    repository.get_tasks.return_value = [
        AgentTask(
            "t1",
            "r1",
            "code-review-agent",
            "completed",
            report={"demo": True},
        )
    ]
    await ReviewCoordinator(
        repository,
        notifier,
        event_publisher=publisher,
    ).check_and_finalize_review("r1")
    assert repository.save_review.call_args.args[0].status == "failed"
    assert "sample analysis" in repository.save_task.call_args.args[0].reason
    publisher.publish_agent_task.assert_not_awaited()

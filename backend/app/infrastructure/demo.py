"""Local, disposable sample workspace. No external scans or notifications are sent."""

import asyncio
import uuid
from contextlib import asynccontextmanager
from dataclasses import replace
from datetime import UTC, datetime, timedelta

from app.domain.models import AgentTask, PullRequestReview

DEMO_REPOSITORIES = [
    (1, "PurposeKnight/CodeSentinel", "AI assisted pull request reviews and release checks."),
    (2, "pallets/flask", "A lightweight Python web application framework."),
    (3, "psf/requests", "HTTP for humans. A friendly Python networking library."),
]


def sample_report(agent: str, blocked: bool = False) -> dict:
    if agent == "security-agent":
        return {
            "demo": True,
            "summary": {"critical": 0, "high": 3 if blocked else 0, "medium": 1, "low": 0},
            "findings": [
                {
                    "scanner": "bandit",
                    "severity": "high" if blocked else "medium",
                    "file": "app/api.py",
                    "line": 28,
                    "vulnerability_id": "DEMO-001",
                    "description": "Sample finding: a request has no network timeout.",
                    "explanation": "A slow upstream service could hold a worker indefinitely.",
                    "recommendation": "Set a timeout and handle connection errors.",
                    "code_fix": "response = await client.get(url, timeout=10.0)",
                }
            ],
        }
    if agent == "code-review-agent":
        return {
            "demo": True,
            "architecture_score": 88,
            "performance_score": 82,
            "findings": [
                {
                    "file": "app/services/reviews.py",
                    "line": 42,
                    "severity": "low",
                    "explanation": "Sample suggestion: separate validation from persistence.",
                    "recommendation": "Move request validation into a dedicated schema.",
                }
            ],
        }
    if agent == "testing-agent":
        return {
            "demo": True,
            "findings": [
                {
                    "file": "tests/test_reviews.py",
                    "test_status": "partial",
                    "explanation": "Sample test recommendation for the failure path.",
                    "recommendations": ["Test an expired session.", "Test a scanner timeout."],
                }
            ],
        }
    if agent == "documentation-agent":
        return {"demo": True, "documentation_score": 92, "findings": []}
    return {
        "demo": True,
        "status": "gated" if blocked else "passed",
        "details": "Sample release decision. No deployment was triggered.",
    }


class MemoryReviewRepository:
    def __init__(self):
        self.reviews = {}
        self.tasks = {}
        self.users = {}
        self.sessions = {}
        self.settings = {}
        self.linked_repos = {"PurposeKnight/CodeSentinel", "pallets/flask"}
        self._locks = {}
        for index, (_, name, _) in enumerate(DEMO_REPOSITORIES[:2]):
            review_id = str(uuid.uuid4())
            blocked = index == 1
            timestamp = datetime.now(UTC) - timedelta(hours=index * 4 + 1)
            self.reviews[review_id] = PullRequestReview(
                review_id,
                name,
                24 + index,
                "demo-sample",
                "failed" if blocked else "completed",
                score=78 if blocked else 89,
                security_score=50 if blocked else 95,
                architecture_score=88,
                performance_score=82,
                documentation_score=92,
                created_at=timestamp,
                updated_at=timestamp,
            )
            for agent in (
                "security-agent",
                "code-review-agent",
                "testing-agent",
                "documentation-agent",
                "deployment-agent",
            ):
                task = AgentTask(
                    str(uuid.uuid4()),
                    review_id,
                    agent,
                    "failed" if blocked and agent == "deployment-agent" else "completed",
                    reason="Security score is below the minimum of 70."
                    if blocked and agent == "deployment-agent"
                    else None,
                    report=sample_report(agent, blocked),
                    created_at=timestamp,
                    updated_at=timestamp,
                )
                self.tasks[task.id] = task

    @asynccontextmanager
    async def review_lock(self, review_id):
        async with self._locks.setdefault(review_id, asyncio.Lock()):
            yield

    async def save_review(self, review):
        previous = self.reviews.get(review.id)
        self.reviews[review.id] = replace(
            review,
            created_at=previous.created_at if previous else datetime.now(UTC),
            updated_at=datetime.now(UTC),
        )

    async def update_review_scores(self, review_id, **scores):
        review = self.reviews[review_id]
        if review.status in {"completed", "failed"}:
            return
        updated = replace(review, **scores, status="running")
        await self.save_review(replace(updated, score=updated.calculate_overall_score()))

    async def save_task(self, task):
        old = self.tasks.get(task.id)
        self.tasks[task.id] = replace(
            task,
            created_at=old.created_at if old else datetime.now(UTC),
            updated_at=datetime.now(UTC),
        )

    async def get_review(self, review_id):
        return self.reviews.get(review_id)

    async def get_tasks(self, review_id):
        return [t for t in self.tasks.values() if t.review_id == review_id]

    async def list_reviews(self):
        return sorted(self.reviews.values(), key=lambda r: r.created_at, reverse=True)

    async def save_user(self, user):
        self.users[user.id] = user

    async def get_user(self, user_id):
        return self.users.get(user_id)

    async def get_user_by_github_id(self, github_id):
        return next((u for u in self.users.values() if u.github_id == github_id), None)

    async def save_session(self, session):
        self.sessions[session.session_token] = session

    async def get_session(self, token):
        return self.sessions.get(token)

    async def delete_session(self, token):
        self.sessions.pop(token, None)

    async def get_repository_settings(self, repository):
        return self.settings.get(repository)

    async def save_repository_settings(self, repository, settings):
        self.settings[repository] = {"repository": repository, **settings}


class DemoNotifier:
    async def publish_pr_review(self, **kwargs):
        pass


class DemoHealthService:
    async def check_dependencies(self):
        from app.schemas.health import DependencyHealth

        return {
            name: DependencyHealth(status="ok", detail="Demo mode; no live connection.")
            for name in ("postgres", "redis", "rabbitmq")
        }

    async def check_detailed_dependencies(self):
        dependencies = await self.check_dependencies()
        return {
            "demo": True,
            "dependencies": {name: value.model_dump() for name, value in dependencies.items()},
            "workers": {
                name: "simulated"
                for name in (
                    "planner-worker",
                    "security-worker",
                    "code-review-worker",
                    "testing-worker",
                    "documentation-worker",
                    "deployment-worker",
                )
            },
        }


class DemoEventPublisher:
    def __init__(self, repository):
        self.repository = repository
        self._jobs = set()

    async def publish_agent_task(self, **payload):
        job = asyncio.create_task(self._complete(payload))
        self._jobs.add(job)
        job.add_done_callback(self._jobs.discard)

    async def _complete(self, payload):
        from app.services.review_coordinator import ReviewCoordinator

        agent, review_id, task_id = (
            payload["agent"],
            payload["review_id"],
            payload["task_id"],
        )
        await self.repository.save_task(AgentTask(task_id, review_id, agent, "running"))
        await asyncio.sleep(1.5)
        report = sample_report(agent)
        scores = {}
        if agent == "security-agent":
            scores = {"security_score": 95}
        elif agent == "code-review-agent":
            scores = {"architecture_score": 88, "performance_score": 82}
        elif agent == "documentation-agent":
            scores = {"documentation_score": 92}
        if scores:
            await self.repository.update_review_scores(review_id, **scores)
        await self.repository.save_task(
            AgentTask(
                task_id,
                review_id,
                agent,
                "completed",
                report=report,
            )
        )
        await ReviewCoordinator(
            self.repository,
            DemoNotifier(),
            event_publisher=self,
            allow_sample_analysis=True,
        ).check_and_finalize_review(review_id)

    async def check(self):
        pass

    async def close(self):
        jobs = list(self._jobs)
        for job in jobs:
            job.cancel()
        await asyncio.gather(*jobs, return_exceptions=True)

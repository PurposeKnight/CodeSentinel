from fastapi import Request

from app.domain.ports import ReviewRepository
from app.infrastructure.postgres_repository import PostgresReviewRepository
from app.services.health_service import HealthService
from app.services.webhook_service import GitHubWebhookService


def get_health_service(request: Request) -> HealthService:
    if request.app.state.settings.demo_mode:
        from app.infrastructure.demo import DemoHealthService

        return DemoHealthService()
    return HealthService(
        postgres_pool=request.app.state.postgres_pool,
        redis_client=request.app.state.redis_client,
        event_publisher=request.app.state.event_publisher,
    )


def get_github_webhook_service(request: Request) -> GitHubWebhookService:
    return GitHubWebhookService(
        settings=request.app.state.settings,
        event_publisher=request.app.state.event_publisher,
    )


def get_review_repository(request: Request) -> ReviewRepository:
    if hasattr(request.app.state, "review_repository"):
        return request.app.state.review_repository
    return PostgresReviewRepository(pool=request.app.state.postgres_pool)


def get_event_publisher(request: Request):
    return request.app.state.event_publisher

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status

from app.api.dependencies.access import require_repository_access
from app.api.dependencies.services import get_event_publisher, get_review_repository
from app.api.routes.repositories import get_current_user_from_session
from app.domain.events import GitHubWebhookEvent
from app.domain.models import User
from app.domain.ports import EventPublisher, ReviewRepository
from app.schemas.reviews import (
    PullRequestReviewDetailSchema,
    PullRequestReviewSchema,
    StartReviewRequest,
)
from app.services.planner_service import PlannerService
from app.services.review_service import ReviewService

router = APIRouter()


@router.get(
    "/reviews",
    response_model=list[PullRequestReviewSchema],
    status_code=status.HTTP_200_OK,
)
async def list_reviews(
    repository: Annotated[ReviewRepository, Depends(get_review_repository)],
    user: Annotated[User, Depends(get_current_user_from_session)],
) -> list[PullRequestReviewSchema]:
    reviews = await repository.list_reviews()
    allowed = {}
    for name in {r.repository for r in reviews}:
        try:
            await require_repository_access(user, name)
            allowed[name] = True
        except HTTPException as exc:
            if exc.status_code != 403:
                raise
            allowed[name] = False
    return [PullRequestReviewSchema.model_validate(r) for r in reviews if allowed[r.repository]]


@router.post("/reviews", response_model=PullRequestReviewSchema, status_code=202)
async def start_review(
    data: StartReviewRequest,
    user: Annotated[User, Depends(get_current_user_from_session)],
    repository: Annotated[ReviewRepository, Depends(get_review_repository)],
    publisher: Annotated[EventPublisher, Depends(get_event_publisher)],
):
    await require_repository_access(user, data.repository)
    settings = await repository.get_repository_settings(data.repository)
    event = GitHubWebhookEvent(
        event="pull_request",
        delivery_id=None,
        action="opened",
        repository_full_name=data.repository,
        payload={"pull_request": {"number": data.pull_request_number}},
    )
    plan = PlannerService().plan_github_webhook(
        event,
        settings.get("enabled_agents") if settings else None,
    )
    if not plan:
        raise HTTPException(status_code=400, detail="Enable at least one analysis agent first.")
    review = await ReviewService(repository, publisher).create_review(plan)
    return PullRequestReviewSchema.model_validate(review)


@router.get(
    "/reviews/{review_id}",
    response_model=PullRequestReviewDetailSchema,
    status_code=status.HTTP_200_OK,
)
async def get_review(
    review_id: str,
    repository: Annotated[ReviewRepository, Depends(get_review_repository)],
    user: Annotated[User, Depends(get_current_user_from_session)],
) -> PullRequestReviewDetailSchema:
    import uuid

    try:
        uuid.UUID(review_id)
    except ValueError:
        raise HTTPException(status_code=404, detail="Review not found.") from None
    review = await repository.get_review(review_id)
    if not review:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Review with ID {review_id} not found.",
        )

    await require_repository_access(user, review.repository)
    tasks = await repository.get_tasks(review_id)

    return PullRequestReviewDetailSchema(
        id=review.id,
        repository=review.repository,
        pull_request_number=review.pull_request_number,
        delivery_id=review.delivery_id,
        status=review.status,
        score=review.score,
        security_score=review.security_score,
        performance_score=review.performance_score,
        architecture_score=review.architecture_score,
        documentation_score=review.documentation_score,
        created_at=review.created_at,
        updated_at=review.updated_at,
        tasks=tasks,
    )

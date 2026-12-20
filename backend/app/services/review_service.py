import uuid

from app.domain.events import PullRequestReviewPlan
from app.domain.models import AgentTask, PullRequestReview
from app.domain.ports import EventPublisher, ReviewRepository


class ReviewService:
    def __init__(self, repository: ReviewRepository, publisher: EventPublisher):
        self.repository = repository
        self.publisher = publisher

    async def create_review(self, plan: PullRequestReviewPlan) -> PullRequestReview:
        review = PullRequestReview(
            id=str(uuid.uuid4()),
            repository=plan.repository_full_name,
            pull_request_number=plan.pull_request_number,
            delivery_id=plan.delivery_id,
            status="pending",
        )
        await self.repository.save_review(review)
        tasks = [
            AgentTask(
                id=str(uuid.uuid4()),
                review_id=review.id,
                agent=t.agent,
                status="pending",
                reason=t.reason,
            )
            for t in plan.tasks
        ]
        for task in tasks:
            await self.repository.save_task(task)
        try:
            for task in tasks:
                await self.publisher.publish_agent_task(
                    review_id=review.id,
                    task_id=task.id,
                    agent=task.agent,
                    repository=review.repository,
                    pull_request_number=review.pull_request_number,
                )
        except Exception:
            from dataclasses import replace

            await self.repository.save_review(replace(review, status="failed"))
            raise
        return await self.repository.get_review(review.id) or review

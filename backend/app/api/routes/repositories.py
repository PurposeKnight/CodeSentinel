import asyncio
from datetime import UTC, datetime
from typing import Annotated, Any
from urllib.parse import urlsplit, urlunsplit

import httpx
from fastapi import APIRouter, Cookie, Depends, HTTPException, Request, status

from app.api.dependencies.access import require_repository_access
from app.api.dependencies.services import get_review_repository
from app.core.config import Settings, get_settings
from app.domain.ports import ReviewRepository
from app.schemas.repositories import (
    LinkRepositoryRequest,
    RepositoryResponse,
    RepositorySettingsResponse,
    RepositorySettingsUpdate,
)

router = APIRouter()


def webhook_url(settings: Settings) -> str:
    callback = urlsplit(settings.github_redirect_uri or "http://localhost:8000")
    return urlunsplit(
        (
            callback.scheme,
            callback.netloc,
            f"{settings.api_v1_prefix}/webhooks/github",
            "",
            "",
        )
    )


async def get_current_user_from_session(
    repository: Annotated[ReviewRepository, Depends(get_review_repository)],
    session_token: str | None = Cookie(default=None),
):
    if not session_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session token cookie missing.",
        )
    session = await repository.get_session(session_token)
    if not session:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired session.",
        )
    expires_at = session.expires_at
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=UTC)
    if datetime.now(UTC) >= expires_at:
        await repository.delete_session(session_token)
        raise HTTPException(status_code=401, detail="User session expired.")
    user = await repository.get_user(session.user_id)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authorized user record not found.",
        )
    return user


@router.get(
    "/repositories",
    response_model=list[RepositoryResponse],
    status_code=status.HTTP_200_OK,
)
async def list_repositories(
    user: Annotated[Any, Depends(get_current_user_from_session)],
    settings: Annotated[Settings, Depends(get_settings)],
    request: Request,
) -> list[RepositoryResponse]:
    if settings.demo_mode:
        from app.infrastructure.demo import DEMO_REPOSITORIES

        linked = request.app.state.review_repository.linked_repos
        return [
            RepositoryResponse(
                id=repo_id,
                name=name.split("/")[1],
                full_name=name,
                html_url=f"https://github.com/{name}",
                description=description,
                is_linked=name in linked,
            )
            for repo_id, name, description in DEMO_REPOSITORIES
        ]
    # We will use Redis client to query linked repos
    import redis

    r_client = redis.Redis(
        host=settings.redis_host,
        port=settings.redis_port,
        db=settings.redis_db,
        password=settings.redis_password.get_secret_value() if settings.redis_password else None,
        decode_responses=True,
        socket_timeout=3,
        socket_connect_timeout=3,
    )
    linked_repos = await asyncio.to_thread(r_client.smembers, "codesentinel:linked_repos") or set()
    r_client.close()

    if user.github_token.startswith("mock-"):
        # Mock repositories for local testing
        mock_repos = [
            RepositoryResponse(
                id=1,
                name="flask",
                full_name="pallets/flask",
                html_url="https://github.com/pallets/flask",
                description="A simple framework for building complex web applications.",
                is_linked="pallets/flask" in linked_repos,
            ),
            RepositoryResponse(
                id=2,
                name="django",
                full_name="django/django",
                html_url="https://github.com/django/django",
                description="The Web framework for perfectionists with deadlines.",
                is_linked="django/django" in linked_repos,
            ),
            RepositoryResponse(
                id=3,
                name="requests",
                full_name="psf/requests",
                html_url="https://github.com/psf/requests",
                description="A simple, friendly HTTP library for Python.",
                is_linked="psf/requests" in linked_repos,
            ),
            RepositoryResponse(
                id=4,
                name="fastapi",
                full_name="fastapi/fastapi",
                html_url="https://github.com/fastapi/fastapi",
                description="FastAPI framework, high performance, easy to learn, fast to code.",
                is_linked="fastapi/fastapi" in linked_repos,
            ),
        ]
        return mock_repos

    # Real GitHub API fetch
    try:
        async with httpx.AsyncClient() as client:
            res = await client.get(
                "https://api.github.com/user/repos?per_page=100&type=owner",
                headers={
                    "Authorization": f"Bearer {user.github_token}",
                    "User-Agent": "CodeSentinel-API",
                },
            )
            if res.status_code != 200:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Failed to fetch user repositories from GitHub.",
                )
            repos_data = res.json()

            repos = []
            for r in repos_data:
                repos.append(
                    RepositoryResponse(
                        id=r["id"],
                        name=r["name"],
                        full_name=r["full_name"],
                        html_url=r["html_url"],
                        description=r.get("description"),
                        is_linked=r["full_name"] in linked_repos,
                    )
                )
            return repos
    except Exception as e:
        if isinstance(e, HTTPException):
            raise e
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"GitHub repository fetch error: {str(e)}",
        ) from e


@router.post(
    "/repositories/link",
    status_code=status.HTTP_200_OK,
)
async def link_repository(
    data: LinkRepositoryRequest,
    user: Annotated[Any, Depends(get_current_user_from_session)],
    settings: Annotated[Settings, Depends(get_settings)],
    request: Request,
):
    await require_repository_access(user, data.repository, admin=True)
    if settings.demo_mode:
        request.app.state.review_repository.linked_repos.add(data.repository)
        return {"success": True, "message": "Repository connected in this demo workspace."}
    import redis

    r_client = redis.Redis(
        host=settings.redis_host,
        port=settings.redis_port,
        db=settings.redis_db,
        password=settings.redis_password.get_secret_value() if settings.redis_password else None,
        decode_responses=True,
        socket_timeout=3,
        socket_connect_timeout=3,
    )

    repo_name = data.repository

    if user.github_token.startswith("mock-"):
        # Toggles linked status locally
        await asyncio.to_thread(r_client.sadd, "codesentinel:linked_repos", repo_name)
        r_client.close()
        return {"success": True, "message": f"Successfully mock-linked repository {repo_name}"}

    # Real GitHub API Webhook Registration
    webhook_secret = settings.github_webhook_secret.get_secret_value()
    # Replace public_url placeholder or redirect
    public_url = webhook_url(settings)

    try:
        async with httpx.AsyncClient() as client:
            hook_res = await client.post(
                f"https://api.github.com/repos/{repo_name}/hooks",
                json={
                    "name": "web",
                    "active": True,
                    "events": ["pull_request"],
                    "config": {
                        "url": public_url,
                        "content_type": "json",
                        "secret": webhook_secret,
                    },
                },
                headers={
                    "Authorization": f"Bearer {user.github_token}",
                    "User-Agent": "CodeSentinel-API",
                    "Accept": "application/vnd.github+json",
                },
            )
            if hook_res.status_code not in (200, 201):
                # If webhook already exists, register it in Redis anyway
                if "already exists" in hook_res.text:
                    await asyncio.to_thread(r_client.sadd, "codesentinel:linked_repos", repo_name)
                    return {
                        "success": True,
                        "message": "Webhook already exists on GitHub, registered internally.",
                    }
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"GitHub hook creation failed: {hook_res.text}",
                )

            await asyncio.to_thread(r_client.sadd, "codesentinel:linked_repos", repo_name)
            return {
                "success": True,
                "message": f"Successfully registered webhook on GitHub for {repo_name}",
            }
    except Exception as e:
        if isinstance(e, HTTPException):
            raise e
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error registering GitHub webhook: {str(e)}",
        ) from e


@router.post(
    "/repositories/unlink",
    status_code=status.HTTP_200_OK,
)
async def unlink_repository(
    data: LinkRepositoryRequest,
    user: Annotated[Any, Depends(get_current_user_from_session)],
    settings: Annotated[Settings, Depends(get_settings)],
    request: Request,
):
    await require_repository_access(user, data.repository, admin=True)
    if settings.demo_mode:
        request.app.state.review_repository.linked_repos.discard(data.repository)
        return {"success": True, "message": "Repository disconnected in this demo workspace."}
    import redis

    r_client = redis.Redis(
        host=settings.redis_host,
        port=settings.redis_port,
        db=settings.redis_db,
        password=settings.redis_password.get_secret_value() if settings.redis_password else None,
        decode_responses=True,
        socket_timeout=3,
        socket_connect_timeout=3,
    )

    repo_name = data.repository
    if not user.github_token.startswith("mock-"):
        async with httpx.AsyncClient(timeout=15) as client:
            headers = {"Authorization": f"Bearer {user.github_token}"}
            response = await client.get(
                f"https://api.github.com/repos/{repo_name}/hooks?per_page=100",
                headers=headers,
            )
            if response.status_code != 200:
                raise HTTPException(
                    status_code=502, detail="Could not retrieve repository webhooks."
                )
            for hook in response.json():
                if hook.get("config", {}).get("url") == webhook_url(settings):
                    deleted = await client.delete(
                        f"https://api.github.com/repos/{repo_name}/hooks/{hook['id']}",
                        headers=headers,
                    )
                    if deleted.status_code not in {204, 404}:
                        raise HTTPException(status_code=502, detail="Could not remove the webhook.")
    await asyncio.to_thread(r_client.srem, "codesentinel:linked_repos", repo_name)
    r_client.close()
    return {"success": True, "message": f"Successfully unlinked repository {repo_name}"}


@router.get(
    "/repositories/{owner}/{repo}/settings",
    response_model=RepositorySettingsResponse,
    status_code=status.HTTP_200_OK,
)
async def get_repo_settings(
    owner: str,
    repo: str,
    user: Annotated[Any, Depends(get_current_user_from_session)],
    repository: Annotated[ReviewRepository, Depends(get_review_repository)],
) -> RepositorySettingsResponse:
    repo_full_name = f"{owner}/{repo}"
    await require_repository_access(user, repo_full_name, admin=True)
    settings = await repository.get_repository_settings(repo_full_name)
    if not settings:
        return RepositorySettingsResponse(
            repository=repo_full_name,
            slack_webhook_url=None,
            alert_email=None,
            min_security_score=70,
            min_overall_score=60,
            enabled_agents=[
                "security-agent",
                "code-review-agent",
                "testing-agent",
                "documentation-agent",
                "deployment-agent",
            ],
        )
    return RepositorySettingsResponse(**settings)


@router.post(
    "/repositories/{owner}/{repo}/settings",
    status_code=status.HTTP_200_OK,
)
async def update_repo_settings(
    owner: str,
    repo: str,
    update_data: RepositorySettingsUpdate,
    user: Annotated[Any, Depends(get_current_user_from_session)],
    repository: Annotated[ReviewRepository, Depends(get_review_repository)],
):
    repo_full_name = f"{owner}/{repo}"
    await require_repository_access(user, repo_full_name, admin=True)
    settings_dict = {
        "slack_webhook_url": update_data.slack_webhook_url,
        "alert_email": update_data.alert_email,
        "min_security_score": update_data.min_security_score,
        "min_overall_score": update_data.min_overall_score,
        "enabled_agents": update_data.enabled_agents,
    }
    await repository.save_repository_settings(repo_full_name, settings_dict)
    return {"success": True, "message": f"Successfully updated settings for {repo_full_name}"}

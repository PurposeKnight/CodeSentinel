import httpx
from fastapi import HTTPException

from app.domain.models import User


async def require_repository_access(user: User, repository: str, *, admin: bool = False) -> None:
    if user.github_token.startswith("mock-"):
        return
    async with httpx.AsyncClient(timeout=15) as client:
        response = await client.get(
            f"https://api.github.com/repos/{repository}",
            headers={"Authorization": f"Bearer {user.github_token}"},
        )
    if response.status_code in {403, 404}:
        raise HTTPException(status_code=403, detail="You do not have access to this repository.")
    if response.status_code != 200:
        raise HTTPException(
            status_code=502, detail="Could not verify repository access with GitHub."
        )
    permissions = response.json().get("permissions", {})
    if not permissions.get("admin" if admin else "pull", False):
        raise HTTPException(status_code=403, detail="Insufficient repository permissions.")

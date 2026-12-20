import asyncio
import base64
import os
import re

import httpx

from app.core.logging import get_logger

logger = get_logger(__name__)


class GitService:
    def __init__(self, token: str | None = None):
        self._token = token if token and not token.startswith("mock-") else None

    def _environment(self):
        env = {**os.environ, "GIT_TERMINAL_PROMPT": "0"}
        if self._token:
            credentials = base64.b64encode(f"x-access-token:{self._token}".encode()).decode()
            count = int(env.get("GIT_CONFIG_COUNT", "0"))
            env[f"GIT_CONFIG_KEY_{count}"] = "http.https://github.com/.extraheader"
            env[f"GIT_CONFIG_VALUE_{count}"] = f"AUTHORIZATION: basic {credentials}"
            env["GIT_CONFIG_COUNT"] = str(count + 1)
        return env

    async def _run(self, *arguments: str) -> str:
        proc = await asyncio.create_subprocess_exec(
            "git",
            *arguments,
            env=self._environment(),
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
        try:
            stdout, stderr = await asyncio.wait_for(proc.communicate(), timeout=300)
        except (TimeoutError, asyncio.CancelledError):
            if proc.returncode is None:
                proc.kill()
            await proc.communicate()
            raise
        if proc.returncode != 0:
            raise RuntimeError(f"Git command failed: {stderr.decode(errors='replace')[:1000]}")
        return stdout.decode("utf-8", errors="replace")

    async def clone_and_checkout_pr(self, repository: str, pr_number: int, target_dir: str) -> None:
        if not re.fullmatch(r"[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+", repository) or pr_number <= 0:
            raise ValueError("Invalid repository or pull request number")
        headers = {"User-Agent": "CodeSentinel"}
        if self._token:
            headers["Authorization"] = f"Bearer {self._token}"
        async with httpx.AsyncClient(timeout=20) as client:
            response = await client.get(
                f"https://api.github.com/repos/{repository}/pulls/{pr_number}",
                headers=headers,
            )
            response.raise_for_status()
            metadata = response.json()
        base_sha = metadata["base"]["sha"]
        head_sha = metadata["head"]["sha"]
        if not all(re.fullmatch(r"[a-fA-F0-9]{40}", sha) for sha in (base_sha, head_sha)):
            raise ValueError("GitHub returned an invalid commit reference")
        logger.info("git_checkout_pr", repository=repository, pr_number=pr_number)
        await self._run("clone", f"https://github.com/{repository}.git", target_dir)
        await self._run("-C", target_dir, "fetch", "origin", head_sha)
        await self._run("-C", target_dir, "checkout", "--detach", "FETCH_HEAD")
        await self._run(
            "-C",
            target_dir,
            "fetch",
            "origin",
            f"{base_sha}:refs/codesentinel/base",
        )

    async def get_diff(self, target_dir: str) -> str:
        # Three-dot diff covers the entire PR relative to its actual target branch.
        return await self._run(
            "-C",
            target_dir,
            "diff",
            "--no-ext-diff",
            "--no-textconv",
            "refs/codesentinel/base...HEAD",
        )

import asyncio
from typing import Any, Protocol


async def communicate_with_timeout(proc, deadline_seconds: float = 180):
    try:
        return await asyncio.wait_for(proc.communicate(), timeout=deadline_seconds)
    except (TimeoutError, asyncio.CancelledError):
        if proc.returncode is None:
            proc.kill()
        await proc.wait()
        raise


class Scanner(Protocol):
    async def scan(self, target_dir: str) -> list[dict[str, Any]]:
        """Run static analysis tool on the target directory.

        Returns a list of standardized vulnerability dictionaries.
        """

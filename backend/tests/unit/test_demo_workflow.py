import time

from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app


def test_demo_complete_user_journey():
    with TestClient(
        create_app(Settings(demo_mode=True, github_client_id="mock-client-id"))
    ) as client:
        assert client.get("/api/v1/reviews").status_code == 401
        assert client.get("/api/v1/config").json()["demo_mode"] is True
        client.get("/api/v1/auth/callback?code=mock-code", follow_redirects=False)
        assert client.get("/api/v1/auth/me").json()["username"] == "mock-user"
        repos = client.get("/api/v1/repositories").json()
        name = repos[0]["full_name"]
        policy = {
            "enabled_agents": ["security-agent", "code-review-agent", "deployment-agent"],
            "min_security_score": 99,
            "min_overall_score": 60,
        }
        assert client.post(f"/api/v1/repositories/{name}/settings", json=policy).status_code == 200
        result = client.post("/api/v1/reviews", json={"repository": name, "pull_request_number": 1})
        assert result.status_code == 202
        review_id = result.json()["id"]
        for _ in range(30):
            review = client.get(f"/api/v1/reviews/{review_id}").json()
            if review["status"] in {"completed", "failed"}:
                break
            time.sleep(0.1)
        assert review["status"] == "failed"
        assert review["security_score"] == 95
        gate = next(task for task in review["tasks"] if task["agent"] == "deployment-agent")
        assert "99" in gate["reason"]
        assert (
            client.post("/api/v1/repositories/unlink", json={"repository": name}).status_code == 200
        )
        assert not client.get("/api/v1/repositories").json()[0]["is_linked"]
        assert client.post("/api/v1/auth/logout").status_code == 200
        assert client.get("/api/v1/reviews").status_code == 401

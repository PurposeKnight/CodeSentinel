from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

AgentName = Literal[
    "security-agent",
    "code-review-agent",
    "testing-agent",
    "documentation-agent",
    "deployment-agent",
]


class RepositoryResponse(BaseModel):
    id: int
    name: str
    full_name: str
    html_url: str
    description: str | None = None
    is_linked: bool = False

    model_config = ConfigDict(from_attributes=True)


class LinkRepositoryRequest(BaseModel):
    repository: str = Field(pattern=r"^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$")


class RepositorySettingsResponse(BaseModel):
    repository: str
    slack_webhook_url: str | None = None
    alert_email: str | None = None
    min_security_score: int = 70
    min_overall_score: int = 60
    enabled_agents: list[str] = [
        "security-agent",
        "code-review-agent",
        "testing-agent",
        "documentation-agent",
        "deployment-agent",
    ]

    model_config = ConfigDict(from_attributes=True)


class RepositorySettingsUpdate(BaseModel):
    slack_webhook_url: str | None = None
    alert_email: str | None = None
    min_security_score: int = Field(default=70, ge=0, le=100)
    min_overall_score: int = Field(default=60, ge=0, le=100)
    enabled_agents: list[AgentName] = [
        "security-agent",
        "code-review-agent",
        "testing-agent",
        "documentation-agent",
        "deployment-agent",
    ]

    @field_validator("enabled_agents")
    @classmethod
    def require_analysis_agent(cls, agents: list[AgentName]) -> list[AgentName]:
        if not any(agent != "deployment-agent" for agent in agents):
            raise ValueError("At least one analysis agent must be enabled.")
        return list(dict.fromkeys(agents))

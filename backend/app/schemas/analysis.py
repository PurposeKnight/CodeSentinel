from typing import Any

from pydantic import BaseModel, Field


class AnalysisReport(BaseModel):
    findings: list[dict[str, Any]]


class CodeAnalysisReport(AnalysisReport):
    architecture_score: int = Field(ge=0, le=100, strict=True)
    performance_score: int = Field(ge=0, le=100, strict=True)


class DocumentationAnalysisReport(AnalysisReport):
    documentation_score: int = Field(ge=0, le=100, strict=True)

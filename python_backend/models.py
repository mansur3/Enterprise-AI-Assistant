"""Domain data contracts for Cases 10, 11, and 12.

Uses Python standard library dataclasses so every module executes natively
in zero-dependency environments as well as inside FastAPI + Pydantic v2.
"""
from __future__ import annotations

from dataclasses import asdict, dataclass, field
from typing import Any


@dataclass
class EnterpriseDocument:
    doc_id: str
    corpus: str  # "northstar_kb" | "meridian_reg" | "horizon_policy"
    title: str
    department: str
    owner: str
    version: str
    effective_date: str
    expiry_date: str | None
    superseded_date: str | None
    status: str  # "active" | "superseded" | "draft" | "deleted"
    sensitivity: str  # "public_internal" | "internal" | "restricted" | "confidential"
    acl_groups: list[str]
    jurisdiction: str  # "GLOBAL" | "UK" | "EU" | "US" | "SG"
    product: str  # "ALL" | "Retail Deposits" | "Mortgage Lending" | "Payments" | "Wealth Advisory" | "IT"
    source_uri: str
    content: str
    last_synced_at: str
    issuing_body: str = ""
    prior_doc_id: str | None = None

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass
class RetrievedChunk:
    chunk_id: str
    doc_id: str
    title: str
    version: str
    effective_date: str
    last_synced_at: str
    owner: str
    department: str
    jurisdiction: str
    product: str
    sensitivity: str
    source_uri: str
    section_heading: str
    passage: str
    bm25_score: float
    vector_score: float
    rrf_score: float
    rerank_score: float
    injection_sanitized: bool = False
    pii_redacted: bool = False

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass
class AccessControlContext:
    user_id: str
    user_name: str
    role: str
    acl_groups: list[str]
    department: str

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass
class ComplaintEvent:
    event_id: str
    case_ref: str
    channel: str  # "branch" | "phone" | "email" | "web" | "mobile" | "social"
    event_time: str
    text: str
    redacted_text: str
    language: str
    customer_ref_synthetic: str
    product: str
    consent_flag: bool

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass
class ComplaintCase:
    case_ref: str
    category: str
    subcategory: str
    jurisdiction: str
    product: str
    channel: str
    received_at: str
    deadline_rule_id: str
    deadline_due_at: str
    assigned_team: str
    case_status: str
    duplicate_of: str | None
    vulnerable_customer: bool
    resolution_code: str | None
    reopened: bool
    customer_ref_synthetic: str
    language: str
    summary: str
    missing_evidence: list[str] = field(default_factory=list)
    draft_response: str = ""
    draft_citations: list[str] = field(default_factory=list)
    approved_by: str | None = None
    approved_at: str | None = None
    events: list[ComplaintEvent] = field(default_factory=list)

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)

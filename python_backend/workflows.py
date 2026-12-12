"""Deterministic LangGraph-Compatible Workflow State Machines & Version Diffing.

Implements:
- Case 11: Line-by-line circular change comparison using Python difflib
- Case 12: Deterministic Complaint Resolution State Machine with strict
  human-approval gates preventing unauthorized AI actions.
"""
from __future__ import annotations

import difflib
import json
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any

from python_backend.audit_store import EnterpriseAuditStore, utc_now
from python_backend.corpus_seed import ALL_CORPUS_DOCS
from python_backend.retrieval import redact_pii

# Explicit state machine from Case 12 specification
COMPLAINT_STATES = [
    "received",
    "validated",
    "classified",
    "duplicate_check",
    "evidence_required",
    "assigned",
    "investigation",
    "draft_response",
    "human_approval",
    "sent",
    "resolved",
    "reopened",
]

ALLOWED_TRANSITIONS: dict[str, list[str]] = {
    "received": ["validated"],
    "validated": ["classified"],
    "classified": ["duplicate_check"],
    "duplicate_check": ["evidence_required", "assigned"],
    "evidence_required": ["assigned", "investigation"],
    "assigned": ["investigation"],
    "investigation": ["draft_response", "evidence_required"],
    "draft_response": ["human_approval"],
    "human_approval": ["sent", "draft_response"],
    "sent": ["resolved"],
    "resolved": ["reopened"],
    "reopened": ["investigation"],
}

# Transitions strictly forbidden for AI agents — requires named human approver
HUMAN_ONLY_TARGET_STATES = {"sent", "resolved", "reopened"}

VULNERABILITY_KEYWORDS = (
    "passed away", "bereave", "bereavement", "terminal", "cancer", "hospital",
    "overwhelmed", "suicide", "hardship", "scam", "fraud distress", "disability",
    "blind", "cognitive", "dementia", "elderly",
)


def compare_regulatory_versions(prior_doc_id: str, current_doc_id: str) -> dict[str, Any]:
    """Compare two regulatory document versions line-by-line for compliance review."""
    docs_by_id = {d.doc_id: d for d in ALL_CORPUS_DOCS}
    prior = docs_by_id.get(prior_doc_id)
    current = docs_by_id.get(current_doc_id)
    if not prior or not current:
        raise ValueError(f"Documents not found for comparison: {prior_doc_id}, {current_doc_id}")

    prior_lines = prior.content.splitlines()
    current_lines = current.content.splitlines()
    diff_lines = list(
        difflib.unified_diff(
            prior_lines,
            current_lines,
            fromfile=f"{prior.doc_id} (v{prior.version}, eff {prior.effective_date})",
            tofile=f"{current.doc_id} (v{current.version}, eff {current.effective_date})",
            lineterm="",
            n=2,
        )
    )

    added = [line[1:].strip() for line in diff_lines if line.startswith("+") and not line.startswith("+++")]
    removed = [line[1:].strip() for line in diff_lines if line.startswith("-") and not line.startswith("---")]

    return {
        "prior_doc": {
            "doc_id": prior.doc_id,
            "title": prior.title,
            "version": prior.version,
            "effective_date": prior.effective_date,
            "status": prior.status,
            "jurisdiction": prior.jurisdiction,
            "product": prior.product,
        },
        "current_doc": {
            "doc_id": current.doc_id,
            "title": current.title,
            "version": current.version,
            "effective_date": current.effective_date,
            "status": current.status,
            "jurisdiction": current.jurisdiction,
            "product": current.product,
        },
        "added_clauses": [a for a in added if a],
        "removed_clauses": [r for r in removed if r],
        "unified_diff": diff_lines,
        "requires_control_review": bool(added or removed),
    }


def validate_transition(
    from_state: str, target_state: str, actor_type: str
) -> tuple[bool, str]:
    """Deterministic LangGraph edge guard."""
    if from_state not in ALLOWED_TRANSITIONS:
        return False, f"Unknown source state '{from_state}'."
    if target_state not in ALLOWED_TRANSITIONS[from_state]:
        return (
            False,
            f"Invalid state transition '{from_state}' -> '{target_state}'. "
            f"Allowed next states: {', '.join(ALLOWED_TRANSITIONS[from_state])}.",
        )
    if actor_type != "human_approver" and target_state in HUMAN_ONLY_TARGET_STATES:
        return (
            False,
            f"Policy Violation Blocked: AI agents cannot autonomously transition a complaint to '{target_state}'. "
            "Authorized human approval is mandatory.",
        )
    return True, "Transition permitted."


def detect_language(text: str) -> str:
    lowered = text.lower()
    if any(w in lowered for w in ("reclamación", "hace", "todavía", "daños", "gracias", "cuenta")):
        return "es"
    if any(w in lowered for w in ("bonjour", "réclamation", "banque", "virement", "merci")):
        return "fr"
    if any(w in lowered for w in ("beschwerde", "konto", "überweisung", "bitte")):
        return "de"
    return "en"


def classify_complaint_deterministic(
    text: str, product: str, jurisdiction: str
) -> dict[str, Any]:
    """NLP intake classifier + vulnerable-customer detector + deadline rules."""
    lowered = text.lower()
    vulnerable = any(k in lowered for k in VULNERABILITY_KEYWORDS)

    if any(w in lowered for w in ("unauthorized", "fraud", "never made", "stolen", "charge", "scam")):
        category = "Unauthorized Transaction"
        subcategory = "Payment / Card Dispute"
        missing = ["Customer non-authorization declaration", "3DS/SCA telemetry log"]
    elif any(w in lowered for w in ("escrow", "tax", "mortgage", "repayment", "interest")):
        category = "Mortgage & Escrow Servicing"
        subcategory = "Billing / Escrow Calculation"
        missing = ["Latest escrow statement", "Disbursement verification log"]
    elif any(w in lowered for w in ("claim", "reclamación", "damage", "daños", "insurance", "policy")):
        category = "Insurance Claim Delay"
        subcategory = "Assessment & Settlement"
        missing = ["Loss adjuster inspection report", "Supporting claim invoice"]
    elif vulnerable:
        category = "Financial Hardship & Vulnerability"
        subcategory = "Specialist Support Escalation"
        missing = ["Support preference confirmation"]
    else:
        category = "General Service & Account Complaint"
        subcategory = "Operational Experience"
        missing = ["Account activity audit record"]

    # Deterministic statutory deadline rules
    now = datetime.now(timezone.utc)
    if product == "Payments" and jurisdiction in ("UK", "EU"):
        deadline_rule_id = "DL-PAY-15D"
        due = now + timedelta(days=21)  # ~15 business days
    elif jurisdiction == "US":
        deadline_rule_id = "DL-US-30D"
        due = now + timedelta(days=42)  # ~30 business days
    else:
        deadline_rule_id = "DL-GEN-35D"
        due = now + timedelta(days=49)  # ~35 business days

    if vulnerable:
        assigned_team = "Specialist Vulnerable Support Queue"
    elif product == "Payments":
        assigned_team = "Payments Dispute Tier-2"
    elif product == "Insurance":
        assigned_team = "Insurance Claims Governance"
    elif product == "Mortgage Lending":
        assigned_team = f"{jurisdiction} Mortgage Servicing"
    else:
        assigned_team = "General Resolution Desk"

    return {
        "category": category,
        "subcategory": subcategory,
        "vulnerable_customer": vulnerable,
        "deadline_rule_id": deadline_rule_id,
        "deadline_due_at": due.strftime("%Y-%m-%dT17:00:00Z"),
        "assigned_team": assigned_team,
        "missing_evidence": missing,
        "language": detect_language(text),
    }


def ingest_omnichannel_complaint(
    store: EnterpriseAuditStore,
    channel: str,
    product: str,
    jurisdiction: str,
    customer_ref_synthetic: str,
    text: str,
    consent_flag: bool = True,
    idempotency_key: str | None = None,
) -> dict[str, Any]:
    """Run deterministic intake pipeline: redact PII -> classify -> duplicate check -> persist."""
    redacted_text, pii_types = redact_pii(text)
    classification = classify_complaint_deterministic(redacted_text, product, jurisdiction)

    # Check for existing open case for same synthetic customer + product (duplicate check)
    existing_cases = store.list_complaints()
    duplicate_of = None
    for c in existing_cases:
        if (
            c["customer_ref_synthetic"] == customer_ref_synthetic
            and c["product"] == product
            and c["case_status"] != "resolved"
        ):
            duplicate_of = c["case_ref"]
            break

    case_ref = f"HF-2026-{uuid.uuid4().hex[:5].upper()}"
    event_id = f"EVT-{uuid.uuid4().hex[:6].upper()}"
    now = utc_now()
    initial_status = "investigation" if classification["vulnerable_customer"] else "evidence_required"
    idem_key = idempotency_key or f"idem-{uuid.uuid4().hex[:10]}"

    summary = (
        f"[{channel.upper()}] {classification['category']} ({product}, {jurisdiction})"
        + (" — VULNERABLE PRIORITY" if classification["vulnerable_customer"] else "")
        + (f" — Potential duplicate of {duplicate_of}" if duplicate_of else "")
    )

    with store._connect() as conn:
        conn.execute(
            """
            INSERT INTO complaint_cases (
                case_ref, category, subcategory, jurisdiction, product, channel,
                received_at, deadline_rule_id, deadline_due_at, assigned_team,
                case_status, duplicate_of, vulnerable_customer, resolution_code,
                reopened, customer_ref_synthetic, language, summary,
                missing_evidence_json, draft_response, draft_citations_json,
                approved_by, approved_at, idempotency_key
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                case_ref,
                classification["category"],
                classification["subcategory"],
                jurisdiction,
                product,
                channel,
                now,
                classification["deadline_rule_id"],
                classification["deadline_due_at"],
                classification["assigned_team"],
                initial_status,
                duplicate_of,
                1 if classification["vulnerable_customer"] else 0,
                None,
                0,
                customer_ref_synthetic,
                classification["language"],
                summary,
                json.dumps(classification["missing_evidence"]),
                "",
                json.dumps(["HF-POL-001 v4.0"]),
                None,
                None,
                idem_key,
            ),
        )
        conn.execute(
            """
            INSERT INTO complaint_events (
                event_id, case_ref, channel, event_time, text, redacted_text,
                language, customer_ref_synthetic, product, consent_flag
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                event_id,
                case_ref,
                channel,
                now,
                text,
                redacted_text,
                classification["language"],
                customer_ref_synthetic,
                product,
                1 if consent_flag else 0,
            ),
        )

    store.record_audit(
        case_study="case_12_complaints",
        action_type="complaint_intake_orchestrated",
        actor_id="intake_state_machine",
        actor_role="LangGraph Intake Worker",
        model_version="deterministic_nlp_v1",
        query_or_subject=f"Case {case_ref}: {summary}",
        retrieved_doc_ids=["HF-POL-001", "HF-POL-009"] if classification["vulnerable_customer"] else ["HF-POL-001"],
        outcome=initial_status,
        details={
            "pii_redacted": pii_types,
            "duplicate_of": duplicate_of,
            "vulnerable_customer": classification["vulnerable_customer"],
            "deadline_rule_id": classification["deadline_rule_id"],
        },
    )

    case_obj = store.get_complaint(case_ref)
    return {"case": case_obj, "pii_redacted": pii_types}


def transition_complaint_state(
    store: EnterpriseAuditStore,
    case_ref: str,
    target_state: str,
    actor_type: str,
    actor_name: str,
    draft_response: str | None = None,
    draft_citations: list[str] | None = None,
    resolution_code: str | None = None,
) -> dict[str, Any]:
    """Execute deterministic state-machine transition with policy guard and audit trail."""
    case_obj = store.get_complaint(case_ref)
    if not case_obj:
        raise ValueError(f"Complaint case {case_ref} not found")

    from_state = case_obj["case_status"]
    allowed, message = validate_transition(from_state, target_state, actor_type)

    if not allowed:
        store.record_audit(
            case_study="case_12_complaints",
            action_type="unauthorized_transition_blocked",
            actor_id=actor_name,
            actor_role=actor_type,
            model_version="langgraph_guard_v1",
            query_or_subject=f"{case_ref}: {from_state} -> {target_state}",
            retrieved_doc_ids=case_obj["draft_citations"],
            outcome="blocked",
            details={"reason": message},
        )
        return {"allowed": False, "message": message, "case": case_obj}

    now = utc_now()
    new_draft = draft_response if draft_response is not None else case_obj["draft_response"]
    new_cites = draft_citations if draft_citations is not None else case_obj["draft_citations"]
    approved_by = actor_name if target_state == "sent" else case_obj["approved_by"]
    approved_at = now if target_state == "sent" else case_obj["approved_at"]
    reopened = 1 if target_state == "reopened" else (1 if case_obj["reopened"] else 0)
    res_code = resolution_code or (
        "UPHELD_REMEDIATED" if target_state == "resolved" else case_obj["resolution_code"]
    )

    with store._connect() as conn:
        conn.execute(
            """
            UPDATE complaint_cases
            SET case_status = ?, draft_response = ?, draft_citations_json = ?,
                approved_by = ?, approved_at = ?, resolution_code = ?, reopened = ?
            WHERE case_ref = ?
            """,
            (
                target_state,
                new_draft,
                json.dumps(new_cites),
                approved_by,
                approved_at,
                res_code,
                reopened,
                case_ref,
            ),
        )

    store.record_audit(
        case_study="case_12_complaints",
        action_type=f"state_transition_{target_state}",
        actor_id=actor_name,
        actor_role=actor_type,
        model_version="langgraph_guard_v1",
        query_or_subject=f"{case_ref}: {from_state} -> {target_state}",
        retrieved_doc_ids=new_cites,
        outcome="completed",
        details={"from_state": from_state, "target_state": target_state, "approved_by": approved_by},
    )

    updated = store.get_complaint(case_ref)
    return {"allowed": True, "message": message, "case": updated}

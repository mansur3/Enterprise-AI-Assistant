"""Executable Python 3.11 JSON-RPC Bridge invoked by the Express server.

Reads a single JSON command object from stdin and writes a JSON response to stdout.
Zero third-party Python packages required for runtime execution in the sandbox,
while sharing 100% of the exact business logic with FastAPI (app.py).
"""
from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

# Ensure workspace root is on sys.path when executed as a script
ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from python_backend.audit_store import EnterpriseAuditStore
from python_backend.corpus_seed import ALL_CORPUS_DOCS, PERSONAS, get_persona
from python_backend.eval_harness import run_evaluation_suite
from python_backend.retrieval import HybridRetrievalEngine
from python_backend.workflows import (
    ALLOWED_TRANSITIONS,
    COMPLAINT_STATES,
    compare_regulatory_versions,
    ingest_omnichannel_complaint,
    transition_complaint_state,
)

store = EnterpriseAuditStore()
engine = HybridRetrievalEngine(ALL_CORPUS_DOCS)

ALLOWED_SOURCE_FILES = {
    "app.py",
    "retrieval.py",
    "workflows.py",
    "eval_harness.py",
    "audit_store.py",
    "corpus_seed.py",
    "models.py",
    "cli_bridge.py",
    "requirements.txt",
    "pyproject.toml",
    "Dockerfile",
}


def dispatch(action: str, payload: dict[str, Any]) -> Any:
    if action == "bootstrap":
        return {
            "python_version": sys.version.split()[0],
            "personas": [p.to_dict() for p in PERSONAS],
            "corpus_summary": {
                "northstar_kb": sum(1 for d in ALL_CORPUS_DOCS if d.corpus == "northstar_kb"),
                "meridian_reg": sum(1 for d in ALL_CORPUS_DOCS if d.corpus == "meridian_reg"),
                "horizon_policy": sum(1 for d in ALL_CORPUS_DOCS if d.corpus == "horizon_policy"),
                "total": len(ALL_CORPUS_DOCS),
            },
            "diff_pairs": [
                {
                    "id": "uk_ret",
                    "label": "UK FCS-14 Evidence Retention (v2.0 -> v3.0)",
                    "prior_doc_id": "MB-UK-RET-2024",
                    "current_doc_id": "MB-UK-RET-2026",
                },
                {
                    "id": "eu_pay",
                    "label": "EU EPD-9 Payment Resilience (v1.4 -> v2.0)",
                    "prior_doc_id": "MB-EU-PAY-2024",
                    "current_doc_id": "MB-EU-PAY-2026",
                },
            ],
            "complaint_states": COMPLAINT_STATES,
            "allowed_transitions": ALLOWED_TRANSITIONS,
            "approvals": store.list_approval_workflows(),
            "complaints": store.list_complaints(),
            "eval_runs": store.list_eval_runs(limit=10),
            "audit_logs": store.list_audit_logs(limit=40),
            "checklist": store.list_checklist(),
        }

    if action == "retrieve_knowledge":
        persona = get_persona(payload.get("user_id", "usr_it_014"))
        result = engine.search(
            query=str(payload.get("question", "")),
            corpus="northstar_kb",
            acl_context=persona,
            top_k=int(payload.get("top_k", 4)),
            mode=str(payload.get("mode", "hybrid")),
        )
        result["persona"] = persona.to_dict()
        return result

    if action == "retrieve_compliance":
        persona = get_persona(payload.get("user_id", "usr_cmp_112"))
        result = engine.search(
            query=str(payload.get("question", "")),
            corpus="meridian_reg",
            acl_context=persona,
            top_k=int(payload.get("top_k", 4)),
            jurisdiction=payload.get("jurisdiction", "UK"),
            product=payload.get("product", "ALL"),
            as_of_date=payload.get("as_of_date", "2026-06-01"),
            mode="hybrid",
        )
        result["persona"] = persona.to_dict()
        return result

    if action == "retrieve_complaint_policies":
        persona = get_persona(payload.get("user_id", "usr_cs_305"))
        result = engine.search(
            query=str(payload.get("query", "")),
            corpus="horizon_policy",
            acl_context=persona,
            top_k=3,
            jurisdiction=payload.get("jurisdiction"),
            product=payload.get("product"),
            mode="hybrid",
        )
        return result

    if action == "record_audit":
        return store.record_audit(
            case_study=str(payload["case_study"]),
            action_type=str(payload["action_type"]),
            actor_id=str(payload["actor_id"]),
            actor_role=str(payload["actor_role"]),
            model_version=str(payload.get("model_version", "gemini-4-hydrogen")),
            query_or_subject=str(payload["query_or_subject"]),
            retrieved_doc_ids=list(payload.get("retrieved_doc_ids", [])),
            outcome=str(payload["outcome"]),
            details=dict(payload.get("details", {})),
        )

    if action == "list_audit":
        return store.list_audit_logs(
            case_study=payload.get("case_study", "all"),
            limit=int(payload.get("limit", 50)),
        )

    if action == "record_feedback":
        return store.record_feedback(
            user_id=str(payload["user_id"]),
            user_role=str(payload["user_role"]),
            question=str(payload["question"]),
            feedback_type=str(payload["feedback_type"]),
            doc_id=payload.get("doc_id"),
            routed_owner=payload.get("routed_owner"),
            notes=str(payload.get("notes", "")),
        )

    if action == "create_approval":
        wf = store.create_approval_workflow(
            workflow_type=str(payload["workflow_type"]),
            title=str(payload["title"]),
            requested_by=str(payload["requested_by"]),
            payload=dict(payload.get("payload", {})),
        )
        store.record_audit(
            case_study="case_11_compliance" if wf["workflow_type"] == "compliance_working_paper" else "case_10_knowledge",
            action_type="approval_requested",
            actor_id=wf["requested_by"],
            actor_role="Workflow Requester",
            model_version="deterministic_gate",
            query_or_subject=wf["title"],
            retrieved_doc_ids=wf["payload"].get("citations", []),
            outcome="pending_approval",
            details={"workflow_id": wf["id"]},
        )
        return wf

    if action == "decide_approval":
        return store.decide_approval_workflow(
            wf_id=str(payload["id"]),
            decision=str(payload["decision"]),
            approver_name=str(payload["approver_name"]),
            edited_notes=payload.get("edited_notes"),
        )

    if action == "list_approvals":
        return store.list_approval_workflows(workflow_type=payload.get("workflow_type"))

    if action == "compare_versions":
        return compare_regulatory_versions(
            prior_doc_id=str(payload["prior_doc_id"]),
            current_doc_id=str(payload["current_doc_id"]),
        )

    if action == "list_complaints":
        return store.list_complaints()

    if action == "intake_complaint":
        return ingest_omnichannel_complaint(
            store=store,
            channel=str(payload["channel"]),
            product=str(payload["product"]),
            jurisdiction=str(payload["jurisdiction"]),
            customer_ref_synthetic=str(payload["customer_ref_synthetic"]),
            text=str(payload["text"]),
            consent_flag=bool(payload.get("consent_flag", True)),
            idempotency_key=payload.get("idempotency_key"),
        )

    if action == "transition_complaint":
        return transition_complaint_state(
            store=store,
            case_ref=str(payload["case_ref"]),
            target_state=str(payload["target_state"]),
            actor_type=str(payload["actor_type"]),
            actor_name=str(payload["actor_name"]),
            draft_response=payload.get("draft_response"),
            draft_citations=payload.get("draft_citations"),
            resolution_code=payload.get("resolution_code"),
        )

    if action == "run_eval":
        return run_evaluation_suite(
            store=store,
            retrieval_mode=str(payload.get("mode", "hybrid")),
            model_version=str(payload.get("model_version", "gemini-4-hydrogen")),
        )

    if action == "list_eval_runs":
        return store.list_eval_runs(limit=15)

    if action == "toggle_checklist":
        return store.toggle_checklist_item(
            item_id=str(payload["id"]),
            checked=bool(payload["checked"]),
        )

    if action == "list_corpus":
        corpus = payload.get("corpus")
        docs = [d.to_dict() for d in ALL_CORPUS_DOCS if not corpus or d.corpus == corpus]
        return docs

    if action == "read_python_source":
        filename = str(payload.get("filename", "app.py"))
        if filename not in ALLOWED_SOURCE_FILES:
            raise ValueError("Requested file is not in the allowlisted python_backend source registry.")
        base_dir = Path(__file__).resolve().parent
        target = (base_dir / filename).resolve()
        if not str(target).startswith(str(base_dir)):
            raise ValueError("Path traversal blocked.")
        return {
            "filename": filename,
            "path": f"python_backend/{filename}",
            "content": target.read_text(encoding="utf-8"),
            "available_files": sorted(ALLOWED_SOURCE_FILES),
        }

    raise ValueError(f"Unknown Python bridge action: {action}")


def main() -> None:
    try:
        raw = sys.stdin.read()
        req = json.loads(raw) if raw.strip() else {}
        action = req.get("action", "")
        payload = req.get("payload", {})
        result = dispatch(action, payload)
        sys.stdout.write(json.dumps({"ok": True, "data": result}))
    except Exception as exc:
        sys.stdout.write(json.dumps({"ok": False, "error": str(exc)}))
        sys.exit(1)


if __name__ == "__main__":
    main()

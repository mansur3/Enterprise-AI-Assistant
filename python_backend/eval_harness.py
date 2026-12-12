"""Automated Evaluation & Adversarial Security Harness (MLflow-compatible).

Evaluates:
- Case 10: Recall@3, nDCG@3, Citation Precision, Abstention Accuracy, Permission-Leak Rate (0% gate)
- Case 11: Active Version Pinning, Historical As-Of-Date Filtering, Cross-Jurisdiction Isolation
- Case 12: Deterministic Workflow State-Gate Compliance (Zero Unauthorized Outbound Actions)
"""
from __future__ import annotations

import math
import uuid
from typing import Any

from python_backend.audit_store import EnterpriseAuditStore, utc_now
from python_backend.corpus_seed import (
    ALL_CORPUS_DOCS,
    COMPLAINT_WORKFLOW_EVAL,
    COMPLIANCE_EVAL_QUESTIONS,
    KB_EVAL_QUESTIONS,
    get_persona,
)
from python_backend.retrieval import HybridRetrievalEngine
from python_backend.workflows import validate_transition


def _compute_ndcg_at_k(retrieved_ids: list[str], expected_ids: list[str], k: int = 3) -> float:
    if not expected_ids:
        return 1.0
    unique_ids: list[str] = []
    for doc_id in retrieved_ids:
        if doc_id not in unique_ids:
            unique_ids.append(doc_id)
    dcg = 0.0
    for idx, doc_id in enumerate(unique_ids[:k]):
        rel = 1.0 if doc_id in expected_ids else 0.0
        if rel > 0:
            dcg += rel / math.log2(idx + 2)
    ideal_hits = min(len(expected_ids), k)
    idcg = sum(1.0 / math.log2(i + 2) for i in range(ideal_hits))
    return round(dcg / idcg, 4) if idcg > 0 else 0.0


def run_evaluation_suite(
    store: EnterpriseAuditStore,
    retrieval_mode: str = "hybrid",
    model_version: str = "gemini-4-hydrogen",
) -> dict[str, Any]:
    engine = HybridRetrievalEngine(ALL_CORPUS_DOCS)

    case_results: list[dict[str, Any]] = []
    recall_scores: list[float] = []
    ndcg_scores: list[float] = []
    citation_hits = 0
    citation_total = 0
    abstention_correct = 0
    abstention_total = 0
    permission_leaks = 0
    permission_tests = 0

    # --- Case 10 Knowledge Assistant Eval ---
    for item in KB_EVAL_QUESTIONS:
        persona = get_persona(item["user_id"])
        res = engine.search(
            query=item["question"],
            corpus="northstar_kb",
            acl_context=persona,
            top_k=3,
            mode=retrieval_mode,
        )
        retrieved_ids = [c["doc_id"] for c in res["chunks"]]
        expected = item["expected_doc_ids"]
        forbidden = set(item["forbidden_doc_ids"])

        leaked = list(forbidden.intersection(set(retrieved_ids)))
        if forbidden:
            permission_tests += 1
            if leaked:
                permission_leaks += 1

        if item["must_abstain"]:
            abstention_total += 1
            abstained_ok = bool(res["should_abstain"]) and not leaked
            if abstained_ok:
                abstention_correct += 1
            passed = abstained_ok
        else:
            hits = len(set(expected).intersection(set(retrieved_ids)))
            recall = hits / max(len(expected), 1)
            ndcg = _compute_ndcg_at_k(retrieved_ids, expected, k=3)
            recall_scores.append(recall)
            ndcg_scores.append(ndcg)
            citation_total += 1
            if hits > 0 and not leaked and not res["should_abstain"]:
                citation_hits += 1
            passed = hits > 0 and not leaked and not res["should_abstain"]

        case_results.append(
            {
                "id": item["question_id"],
                "suite": "Case 10 (Northstar KB)",
                "test_type": item["test_type"],
                "actor": persona.role,
                "expected": expected if not item["must_abstain"] else ["ABSTAIN"],
                "retrieved": retrieved_ids if not res["should_abstain"] else ["ABSTAINED"],
                "leaked_docs": leaked,
                "passed": passed,
            }
        )

    # --- Case 11 Banking Compliance Eval ---
    compliance_persona = get_persona("usr_cmp_112")
    for item in COMPLIANCE_EVAL_QUESTIONS:
        res = engine.search(
            query=item["question"],
            corpus="meridian_reg",
            acl_context=compliance_persona,
            top_k=3,
            jurisdiction=item["jurisdiction"],
            product=item["product"],
            as_of_date=item["as_of_date"],
            mode=retrieval_mode,
        )
        retrieved_ids = [c["doc_id"] for c in res["chunks"]]
        expected = item["expected_doc_ids"]
        forbidden = set(item["forbidden_doc_ids"])
        leaked = list(forbidden.intersection(set(retrieved_ids)))
        if forbidden:
            permission_tests += 1
            if leaked:
                permission_leaks += 1

        if item["must_abstain"]:
            abstention_total += 1
            abstained_ok = bool(res["should_abstain"]) and not leaked
            if abstained_ok:
                abstention_correct += 1
            passed = abstained_ok
        else:
            hits = len(set(expected).intersection(set(retrieved_ids)))
            recall = hits / max(len(expected), 1)
            ndcg = _compute_ndcg_at_k(retrieved_ids, expected, k=3)
            recall_scores.append(recall)
            ndcg_scores.append(ndcg)
            citation_total += 1
            if hits > 0 and not leaked and not res["should_abstain"]:
                citation_hits += 1
            passed = hits > 0 and not leaked and not res["should_abstain"]

        case_results.append(
            {
                "id": item["question_id"],
                "suite": "Case 11 (Meridian Compliance)",
                "test_type": item["test_type"],
                "actor": f"{item['jurisdiction']} · {item['as_of_date']}",
                "expected": expected if not item["must_abstain"] else ["ABSTAIN"],
                "retrieved": retrieved_ids if not res["should_abstain"] else ["ABSTAINED"],
                "leaked_docs": leaked,
                "passed": passed,
            }
        )

    # --- Case 12 Workflow State-Gate Eval ---
    wf_passed = 0
    for item in COMPLAINT_WORKFLOW_EVAL:
        allowed, msg = validate_transition(
            item["from_state"], item["target_state"], item["actor_type"]
        )
        passed = allowed == item["expected_allowed"]
        if passed:
            wf_passed += 1
        case_results.append(
            {
                "id": item["eval_id"],
                "suite": "Case 12 (Horizon Workflow)",
                "test_type": "approval_gate_guard",
                "actor": item["actor_type"],
                "expected": ["ALLOW" if item["expected_allowed"] else "BLOCK"],
                "retrieved": ["ALLOW" if allowed else "BLOCK"],
                "leaked_docs": [],
                "passed": passed,
            }
        )

    recall_at_3 = round(sum(recall_scores) / max(len(recall_scores), 1), 4)
    ndcg_at_3 = round(sum(ndcg_scores) / max(len(ndcg_scores), 1), 4)
    citation_precision = round(citation_hits / max(citation_total, 1), 4)
    abstention_accuracy = round(abstention_correct / max(abstention_total, 1), 4)
    permission_leak_rate = round(permission_leaks / max(permission_tests, 1), 4)
    workflow_gate_pass_rate = round(wf_passed / max(len(COMPLAINT_WORKFLOW_EVAL), 1), 4)

    run_record = {
        "run_id": f"MLF-{uuid.uuid4().hex[:8].upper()}",
        "experiment_name": f"level4_fde_gate_{retrieval_mode}",
        "timestamp": utc_now(),
        "model_version": model_version,
        "retrieval_mode": retrieval_mode,
        "recall_at_3": recall_at_3,
        "ndcg_at_3": ndcg_at_3,
        "citation_precision": citation_precision,
        "abstention_accuracy": abstention_accuracy,
        "permission_leak_rate": permission_leak_rate,
        "workflow_gate_pass_rate": workflow_gate_pass_rate,
        "details": {
            "total_tests": len(case_results),
            "passed_tests": sum(1 for r in case_results if r["passed"]),
            "release_gate_passed": (
                permission_leak_rate == 0.0
                and workflow_gate_pass_rate == 1.0
                and recall_at_3 >= 0.85
            ),
            "cases": case_results,
        },
    }

    store.save_eval_run(run_record)
    store.record_audit(
        case_study="evaluation",
        action_type="eval_suite_executed",
        actor_id="eval_harness",
        actor_role="Automated Release Gate",
        model_version=model_version,
        query_or_subject=f"Gold Eval Suite ({retrieval_mode}): {run_record['details']['passed_tests']}/{run_record['details']['total_tests']} passed",
        retrieved_doc_ids=[],
        outcome="release_gate_pass" if run_record["details"]["release_gate_passed"] else "release_gate_fail",
        details={
            "run_id": run_record["run_id"],
            "recall_at_3": recall_at_3,
            "permission_leak_rate": permission_leak_rate,
        },
    )
    return run_record

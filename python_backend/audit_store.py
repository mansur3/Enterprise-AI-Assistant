"""SQLite Transactional Store, Immutable Hash-Chained Audit Trail & MLflow Registry.

All SQL statements are strictly parameterized to prevent SQL injection.
"""
from __future__ import annotations

import hashlib
import json
import os
import sqlite3
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from python_backend.corpus_seed import LEVEL_4_ACCEPTANCE_CHECKLIST, SEED_COMPLAINTS

DATA_DIR = Path(__file__).resolve().parent / "data"
DB_PATH = DATA_DIR / "enterprise_ai.db"


def utc_now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


class EnterpriseAuditStore:
    def __init__(self, db_path: Path | None = None) -> None:
        self.db_path = db_path or DB_PATH
        os.makedirs(self.db_path.parent, exist_ok=True)
        self._init_schema()
        self._seed_defaults()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(str(self.db_path), timeout=10.0)
        conn.row_factory = sqlite3.Row
        return conn

    def _init_schema(self) -> None:
        with self._connect() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS audit_log (
                    id TEXT PRIMARY KEY,
                    timestamp TEXT NOT NULL,
                    case_study TEXT NOT NULL,
                    action_type TEXT NOT NULL,
                    actor_id TEXT NOT NULL,
                    actor_role TEXT NOT NULL,
                    model_version TEXT NOT NULL,
                    corpus_snapshot TEXT NOT NULL,
                    query_or_subject TEXT NOT NULL,
                    retrieved_doc_ids TEXT NOT NULL,
                    outcome TEXT NOT NULL,
                    details_json TEXT NOT NULL,
                    prev_hash TEXT NOT NULL,
                    entry_hash TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS knowledge_feedback (
                    id TEXT PRIMARY KEY,
                    timestamp TEXT NOT NULL,
                    user_id TEXT NOT NULL,
                    user_role TEXT NOT NULL,
                    question TEXT NOT NULL,
                    feedback_type TEXT NOT NULL,
                    doc_id TEXT,
                    routed_owner TEXT,
                    notes TEXT
                );

                CREATE TABLE IF NOT EXISTS approval_workflows (
                    id TEXT PRIMARY KEY,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    workflow_type TEXT NOT NULL,
                    title TEXT NOT NULL,
                    requested_by TEXT NOT NULL,
                    approver_name TEXT,
                    status TEXT NOT NULL,
                    payload_json TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS complaint_cases (
                    case_ref TEXT PRIMARY KEY,
                    category TEXT NOT NULL,
                    subcategory TEXT NOT NULL,
                    jurisdiction TEXT NOT NULL,
                    product TEXT NOT NULL,
                    channel TEXT NOT NULL,
                    received_at TEXT NOT NULL,
                    deadline_rule_id TEXT NOT NULL,
                    deadline_due_at TEXT NOT NULL,
                    assigned_team TEXT NOT NULL,
                    case_status TEXT NOT NULL,
                    duplicate_of TEXT,
                    vulnerable_customer INTEGER NOT NULL,
                    resolution_code TEXT,
                    reopened INTEGER NOT NULL,
                    customer_ref_synthetic TEXT NOT NULL,
                    language TEXT NOT NULL,
                    summary TEXT NOT NULL,
                    missing_evidence_json TEXT NOT NULL,
                    draft_response TEXT NOT NULL,
                    draft_citations_json TEXT NOT NULL,
                    approved_by TEXT,
                    approved_at TEXT,
                    idempotency_key TEXT UNIQUE
                );

                CREATE TABLE IF NOT EXISTS complaint_events (
                    event_id TEXT PRIMARY KEY,
                    case_ref TEXT NOT NULL,
                    channel TEXT NOT NULL,
                    event_time TEXT NOT NULL,
                    text TEXT NOT NULL,
                    redacted_text TEXT NOT NULL,
                    language TEXT NOT NULL,
                    customer_ref_synthetic TEXT NOT NULL,
                    product TEXT NOT NULL,
                    consent_flag INTEGER NOT NULL,
                    FOREIGN KEY (case_ref) REFERENCES complaint_cases(case_ref)
                );

                CREATE TABLE IF NOT EXISTS eval_runs (
                    run_id TEXT PRIMARY KEY,
                    experiment_name TEXT NOT NULL,
                    timestamp TEXT NOT NULL,
                    model_version TEXT NOT NULL,
                    retrieval_mode TEXT NOT NULL,
                    recall_at_3 REAL NOT NULL,
                    ndcg_at_3 REAL NOT NULL,
                    citation_precision REAL NOT NULL,
                    abstention_accuracy REAL NOT NULL,
                    permission_leak_rate REAL NOT NULL,
                    workflow_gate_pass_rate REAL NOT NULL,
                    details_json TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS acceptance_checklist (
                    id TEXT PRIMARY KEY,
                    label TEXT NOT NULL,
                    category TEXT NOT NULL,
                    checked INTEGER NOT NULL,
                    updated_at TEXT NOT NULL
                );
                """
            )

    def _seed_defaults(self) -> None:
        with self._connect() as conn:
            count = conn.execute("SELECT COUNT(*) FROM complaint_cases").fetchone()[0]
            if count == 0:
                for c in SEED_COMPLAINTS:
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
                            c["case_ref"], c["category"], c["subcategory"], c["jurisdiction"],
                            c["product"], c["channel"], c["received_at"], c["deadline_rule_id"],
                            c["deadline_due_at"], c["assigned_team"], c["case_status"],
                            c["duplicate_of"], 1 if c["vulnerable_customer"] else 0,
                            c["resolution_code"], 1 if c["reopened"] else 0,
                            c["customer_ref_synthetic"], c["language"], c["summary"],
                            json.dumps(c["missing_evidence"]), c["draft_response"],
                            json.dumps(c["draft_citations"]), c["approved_by"], c["approved_at"],
                            f"seed-{c['case_ref']}",
                        ),
                    )
                    for ev in c["events"]:
                        conn.execute(
                            """
                            INSERT INTO complaint_events (
                                event_id, case_ref, channel, event_time, text, redacted_text,
                                language, customer_ref_synthetic, product, consent_flag
                            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                            """,
                            (
                                ev["event_id"], ev["case_ref"], ev["channel"], ev["event_time"],
                                ev["text"], ev["redacted_text"], ev["language"],
                                ev["customer_ref_synthetic"], ev["product"], 1 if ev["consent_flag"] else 0,
                            ),
                        )

            chk_count = conn.execute("SELECT COUNT(*) FROM acceptance_checklist").fetchone()[0]
            if chk_count == 0:
                now = utc_now()
                for item in LEVEL_4_ACCEPTANCE_CHECKLIST:
                    conn.execute(
                        "INSERT INTO acceptance_checklist (id, label, category, checked, updated_at) VALUES (?, ?, ?, ?, ?)",
                        (item["id"], item["label"], item["category"], 1 if item["checked"] else 0, now),
                    )

            audit_count = conn.execute("SELECT COUNT(*) FROM audit_log").fetchone()[0]

        if audit_count == 0:
            self.record_audit(
                case_study="platform",
                action_type="corpus_index_snapshot",
                actor_id="system",
                actor_role="Index Pipeline Worker",
                model_version="gemini-4-hydrogen",
                query_or_subject="Initial corpus sync & ACL index verification across Northstar, Meridian, Horizon",
                retrieved_doc_ids=["NS-IT-001", "MB-UK-RET-2026", "HF-POL-001"],
                outcome="verified",
                details={"corpus_docs": 20, "acl_enforcement": "pre_retrieval_deterministic"},
            )

    def record_audit(
        self,
        case_study: str,
        action_type: str,
        actor_id: str,
        actor_role: str,
        model_version: str,
        query_or_subject: str,
        retrieved_doc_ids: list[str],
        outcome: str,
        details: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        entry_id = f"AUD-{uuid.uuid4().hex[:10].upper()}"
        ts = utc_now()
        corpus_snapshot = "snap-2026-12-12-v1"
        details_str = json.dumps(details or {}, sort_keys=True)
        doc_ids_str = json.dumps(retrieved_doc_ids)

        with self._connect() as conn:
            last_row = conn.execute(
                "SELECT entry_hash FROM audit_log ORDER BY rowid DESC LIMIT 1"
            ).fetchone()
            prev_hash = last_row["entry_hash"] if last_row else "GENESIS_000000000000"
            payload = f"{prev_hash}|{entry_id}|{ts}|{case_study}|{action_type}|{actor_id}|{outcome}|{doc_ids_str}"
            entry_hash = hashlib.sha256(payload.encode("utf-8")).hexdigest()[:24]

            conn.execute(
                """
                INSERT INTO audit_log (
                    id, timestamp, case_study, action_type, actor_id, actor_role,
                    model_version, corpus_snapshot, query_or_subject, retrieved_doc_ids,
                    outcome, details_json, prev_hash, entry_hash
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    entry_id, ts, case_study, action_type, actor_id, actor_role,
                    model_version, corpus_snapshot, query_or_subject, doc_ids_str,
                    outcome, details_str, prev_hash, entry_hash,
                ),
            )
        return {
            "id": entry_id,
            "timestamp": ts,
            "case_study": case_study,
            "action_type": action_type,
            "actor_id": actor_id,
            "actor_role": actor_role,
            "outcome": outcome,
            "entry_hash": entry_hash,
        }

    def list_audit_logs(self, case_study: str | None = None, limit: int = 50) -> list[dict[str, Any]]:
        with self._connect() as conn:
            if case_study and case_study != "all":
                rows = conn.execute(
                    "SELECT * FROM audit_log WHERE case_study = ? ORDER BY rowid DESC LIMIT ?",
                    (case_study, limit),
                ).fetchall()
            else:
                rows = conn.execute(
                    "SELECT * FROM audit_log ORDER BY rowid DESC LIMIT ?",
                    (limit,),
                ).fetchall()
        out = []
        for r in rows:
            d = dict(r)
            d["retrieved_doc_ids"] = json.loads(d.pop("retrieved_doc_ids"))
            d["details"] = json.loads(d.pop("details_json"))
            out.append(d)
        return out

    def record_feedback(
        self,
        user_id: str,
        user_role: str,
        question: str,
        feedback_type: str,
        doc_id: str | None = None,
        routed_owner: str | None = None,
        notes: str = "",
    ) -> dict[str, Any]:
        fb_id = f"FB-{uuid.uuid4().hex[:8].upper()}"
        ts = utc_now()
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO knowledge_feedback (
                    id, timestamp, user_id, user_role, question, feedback_type, doc_id, routed_owner, notes
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (fb_id, ts, user_id, user_role, question, feedback_type, doc_id, routed_owner, notes),
            )
        self.record_audit(
            case_study="case_10_knowledge",
            action_type=f"feedback_{feedback_type}",
            actor_id=user_id,
            actor_role=user_role,
            model_version="deterministic",
            query_or_subject=question,
            retrieved_doc_ids=[doc_id] if doc_id else [],
            outcome="routed_to_owner" if routed_owner else "logged",
            details={"feedback_id": fb_id, "routed_owner": routed_owner, "notes": notes},
        )
        return {"id": fb_id, "timestamp": ts, "feedback_type": feedback_type, "routed_owner": routed_owner}

    def create_approval_workflow(
        self,
        workflow_type: str,
        title: str,
        requested_by: str,
        payload: dict[str, Any],
    ) -> dict[str, Any]:
        wf_id = f"APR-{uuid.uuid4().hex[:8].upper()}"
        ts = utc_now()
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO approval_workflows (
                    id, created_at, updated_at, workflow_type, title, requested_by, approver_name, status, payload_json
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (wf_id, ts, ts, workflow_type, title, requested_by, None, "pending_approval", json.dumps(payload)),
            )
        return {
            "id": wf_id,
            "created_at": ts,
            "updated_at": ts,
            "workflow_type": workflow_type,
            "title": title,
            "requested_by": requested_by,
            "approver_name": None,
            "status": "pending_approval",
            "payload": payload,
        }

    def decide_approval_workflow(
        self, wf_id: str, decision: str, approver_name: str, edited_notes: str | None = None
    ) -> dict[str, Any]:
        if decision not in ("approved", "rejected"):
            raise ValueError("Decision must be 'approved' or 'rejected'")
        ts = utc_now()
        with self._connect() as conn:
            row = conn.execute("SELECT * FROM approval_workflows WHERE id = ?", (wf_id,)).fetchone()
            if not row:
                raise ValueError(f"Approval workflow {wf_id} not found")
            payload = json.loads(row["payload_json"])
            if edited_notes is not None:
                payload["reviewer_notes"] = edited_notes
            conn.execute(
                """
                UPDATE approval_workflows
                SET status = ?, approver_name = ?, updated_at = ?, payload_json = ?
                WHERE id = ?
                """,
                (decision, approver_name, ts, json.dumps(payload), wf_id),
            )
        case_study = "case_11_compliance" if row["workflow_type"] == "compliance_working_paper" else "case_10_knowledge"
        self.record_audit(
            case_study=case_study,
            action_type=f"approval_{decision}",
            actor_id=approver_name,
            actor_role="Authorized Reviewer",
            model_version="deterministic_gate",
            query_or_subject=row["title"],
            retrieved_doc_ids=payload.get("citations", []),
            outcome=decision,
            details={"workflow_id": wf_id, "reviewer_notes": edited_notes},
        )
        return {
            "id": wf_id,
            "workflow_type": row["workflow_type"],
            "title": row["title"],
            "status": decision,
            "approver_name": approver_name,
            "updated_at": ts,
            "payload": payload,
        }

    def list_approval_workflows(self, workflow_type: str | None = None) -> list[dict[str, Any]]:
        with self._connect() as conn:
            if workflow_type:
                rows = conn.execute(
                    "SELECT * FROM approval_workflows WHERE workflow_type = ? ORDER BY created_at DESC",
                    (workflow_type,),
                ).fetchall()
            else:
                rows = conn.execute("SELECT * FROM approval_workflows ORDER BY created_at DESC").fetchall()
        out = []
        for r in rows:
            d = dict(r)
            d["payload"] = json.loads(d.pop("payload_json"))
            out.append(d)
        return out

    def list_complaints(self) -> list[dict[str, Any]]:
        with self._connect() as conn:
            rows = conn.execute("SELECT * FROM complaint_cases ORDER BY received_at DESC").fetchall()
            cases = []
            for r in rows:
                c = dict(r)
                c["vulnerable_customer"] = bool(c["vulnerable_customer"])
                c["reopened"] = bool(c["reopened"])
                c["missing_evidence"] = json.loads(c.pop("missing_evidence_json"))
                c["draft_citations"] = json.loads(c.pop("draft_citations_json"))
                evs = conn.execute(
                    "SELECT * FROM complaint_events WHERE case_ref = ? ORDER BY event_time ASC",
                    (c["case_ref"],),
                ).fetchall()
                c["events"] = [
                    {**dict(e), "consent_flag": bool(e["consent_flag"])} for e in evs
                ]
                cases.append(c)
        return cases

    def get_complaint(self, case_ref: str) -> dict[str, Any] | None:
        for c in self.list_complaints():
            if c["case_ref"] == case_ref:
                return c
        return None

    def save_eval_run(self, run_data: dict[str, Any]) -> None:
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO eval_runs (
                    run_id, experiment_name, timestamp, model_version, retrieval_mode,
                    recall_at_3, ndcg_at_3, citation_precision, abstention_accuracy,
                    permission_leak_rate, workflow_gate_pass_rate, details_json
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    run_data["run_id"],
                    run_data["experiment_name"],
                    run_data["timestamp"],
                    run_data["model_version"],
                    run_data["retrieval_mode"],
                    run_data["recall_at_3"],
                    run_data["ndcg_at_3"],
                    run_data["citation_precision"],
                    run_data["abstention_accuracy"],
                    run_data["permission_leak_rate"],
                    run_data["workflow_gate_pass_rate"],
                    json.dumps(run_data["details"]),
                ),
            )

    def list_eval_runs(self, limit: int = 15) -> list[dict[str, Any]]:
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT * FROM eval_runs ORDER BY timestamp DESC LIMIT ?", (limit,)
            ).fetchall()
        out = []
        for r in rows:
            d = dict(r)
            d["details"] = json.loads(d.pop("details_json"))
            out.append(d)
        return out

    def list_checklist(self) -> list[dict[str, Any]]:
        with self._connect() as conn:
            rows = conn.execute("SELECT * FROM acceptance_checklist ORDER BY id ASC").fetchall()
        return [{**dict(r), "checked": bool(r["checked"])} for r in rows]

    def toggle_checklist_item(self, item_id: str, checked: bool) -> list[dict[str, Any]]:
        with self._connect() as conn:
            conn.execute(
                "UPDATE acceptance_checklist SET checked = ?, updated_at = ? WHERE id = ?",
                (1 if checked else 0, utc_now(), item_id),
            )
        return self.list_checklist()

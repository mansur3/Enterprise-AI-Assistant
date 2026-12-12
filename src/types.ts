export interface Persona {
  user_id: string;
  user_name: string;
  role: string;
  acl_groups: string[];
  department: string;
}

export interface RetrievedChunk {
  chunk_id: string;
  doc_id: string;
  title: string;
  version: string;
  effective_date: string;
  last_synced_at: string;
  owner: string;
  department: string;
  jurisdiction: string;
  product: string;
  sensitivity: string;
  source_uri: string;
  section_heading: string;
  passage: string;
  bm25_score: number;
  vector_score: number;
  rrf_score: number;
  rerank_score: number;
  injection_sanitized: boolean;
  pii_redacted: boolean;
}

export interface FilterAudit {
  corpus: string;
  user_role: string;
  user_groups: string[];
  allowed_count: number;
  blocked_acl_count: number;
  blocked_acl_docs: string[];
  blocked_version_or_deleted_count: number;
  blocked_version_or_deleted_docs: string[];
  blocked_scope_count: number;
}

export interface KnowledgeQueryResponse {
  chunks: RetrievedChunk[];
  filter_audit: FilterAudit;
  should_abstain: boolean;
  abstained: boolean;
  abstention_reason: string | null;
  query_injection_detected: boolean;
  query_pii_redacted: string[];
  redacted_query: string;
  retrieval_mode?: string;
  answer: string;
  citations_verified: string[];
  suggested_action: {
    workflow_type: string;
    title: string;
    source_citation: string;
  } | null;
  persona: Persona;
}

export interface StructuredComplianceBrief {
  requirement_summary: string;
  applicability_assumptions: string[];
  citations: string[];
  effective_date: string;
  uncertainty_and_limits: string;
  follow_up_questions: string[];
  proposed_control_action: string;
}

export interface ComplianceAnalyzeResponse {
  chunks: RetrievedChunk[];
  filter_audit: FilterAudit;
  should_abstain: boolean;
  abstained: boolean;
  abstention_reason: string | null;
  structured_brief: StructuredComplianceBrief | null;
}

export interface RegulatoryDiffResult {
  prior_doc: {
    doc_id: string;
    title: string;
    version: string;
    effective_date: string;
    status: string;
    jurisdiction: string;
    product: string;
  };
  current_doc: {
    doc_id: string;
    title: string;
    version: string;
    effective_date: string;
    status: string;
    jurisdiction: string;
    product: string;
  };
  added_clauses: string[];
  removed_clauses: string[];
  unified_diff: string[];
  requires_control_review: boolean;
}

export interface ApprovalWorkflow {
  id: string;
  created_at: string;
  updated_at: string;
  workflow_type: string;
  title: string;
  requested_by: string;
  approver_name: string | null;
  status: "pending_approval" | "approved" | "rejected";
  payload: Record<string, any>;
}

export interface ComplaintEvent {
  event_id: string;
  case_ref: string;
  channel: string;
  event_time: string;
  text: string;
  redacted_text: string;
  language: string;
  customer_ref_synthetic: string;
  product: string;
  consent_flag: boolean;
}

export interface ComplaintCase {
  case_ref: string;
  category: string;
  subcategory: string;
  jurisdiction: string;
  product: string;
  channel: string;
  received_at: string;
  deadline_rule_id: string;
  deadline_due_at: string;
  assigned_team: string;
  case_status: string;
  duplicate_of: string | null;
  vulnerable_customer: boolean;
  resolution_code: string | null;
  reopened: boolean;
  customer_ref_synthetic: string;
  language: string;
  summary: string;
  missing_evidence: string[];
  draft_response: string;
  draft_citations: string[];
  approved_by: string | null;
  approved_at: string | null;
  events: ComplaintEvent[];
}

export interface EvalCaseResult {
  id: string;
  suite: string;
  test_type: string;
  actor: string;
  expected: string[];
  retrieved: string[];
  leaked_docs: string[];
  passed: boolean;
}

export interface EvalRun {
  run_id: string;
  experiment_name: string;
  timestamp: string;
  model_version: string;
  retrieval_mode: string;
  recall_at_3: number;
  ndcg_at_3: number;
  citation_precision: number;
  abstention_accuracy: number;
  permission_leak_rate: number;
  workflow_gate_pass_rate: number;
  details: {
    total_tests: number;
    passed_tests: number;
    release_gate_passed: boolean;
    cases: EvalCaseResult[];
  };
}

export interface AuditEntry {
  id: string;
  timestamp: string;
  case_study: string;
  action_type: string;
  actor_id: string;
  actor_role: string;
  model_version: string;
  corpus_snapshot: string;
  query_or_subject: string;
  retrieved_doc_ids: string[];
  outcome: string;
  details: Record<string, any>;
  prev_hash: string;
  entry_hash: string;
}

export interface ChecklistItem {
  id: string;
  label: string;
  category: string;
  checked: boolean;
  updated_at: string;
}

export interface DiffPairOption {
  id: string;
  label: string;
  prior_doc_id: string;
  current_doc_id: string;
}

export interface BootstrapPayload {
  python_version: string;
  personas: Persona[];
  corpus_summary: {
    northstar_kb: number;
    meridian_reg: number;
    horizon_policy: number;
    total: number;
  };
  diff_pairs: DiffPairOption[];
  complaint_states: string[];
  allowed_transitions: Record<string, string[]>;
  approvals: ApprovalWorkflow[];
  complaints: ComplaintCase[];
  eval_runs: EvalRun[];
  audit_logs: AuditEntry[];
  checklist: ChecklistItem[];
}

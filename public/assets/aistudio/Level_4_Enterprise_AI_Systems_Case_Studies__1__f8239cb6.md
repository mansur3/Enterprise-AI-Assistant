# Level 4 — Enterprise AI Systems: FDE End-to-End Solution Case Studies

**Use cases:** enterprise knowledge operations, banking compliance intelligence, omnichannel complaint resolution  
**Methods:** RAG, hybrid search, vector databases, reranking, LangChain, LangGraph, FastAPI, MLflow, observability, identity/access control, workflow integration  
**Delivery standard:** a production system that safely changes a business process, with clear ownership, measurable value, governance and support.

> All organisations, systems, data volumes, targets and business assumptions are synthetic. Regulatory obligations vary by jurisdiction. The system assists employees and must not replace authorised legal, compliance, risk or customer decisions.

## Level 4 is systems engineering, not just prompting

A production enterprise AI solution must handle source-of-truth data, document permissions, ingestion and freshness, retrieval quality, citations, model failure, prompt injection, PII, latency, cost, evaluation, audit, user adoption and incident response. RAG can ground answers in retrieved sources but does not guarantee truth. A polished chat interface is not a successful deployment unless it improves the underlying workflow.

## Common FDE architecture

`Enterprise sources → connectors/change capture → parsing/OCR → classification/redaction → versioned chunks + metadata/ACL → lexical index + vector index → hybrid retrieval → reranker → policy/context assembly → LLM → citation/grounding checks → workflow tool (approval gated) → user interface`

Platform services: SSO/OIDC, RBAC/ABAC, secrets manager, API gateway, FastAPI services, PostgreSQL/audit store, vector database, queue workers, MLflow or equivalent experiment/model registry, traces/metrics/logs, CI/CD, infrastructure-as-code, backup/restore and incident management.

## FDE engagement playbook

- **Discovery:** interview users and process owners; observe tasks; identify decision rights and exception paths.
- **Value case:** quantify current search/handling time, rework, backlog, error exposure and cost. Agree on a narrow first workflow.
- **Data and controls:** inventory systems, owners, access groups, freshness, retention, classification and legal basis.
- **Evaluation first:** create a gold set of real-world questions and expected source passages/answers with domain reviewers before selecting models.
- **Prototype:** establish baseline retrieval, citation and abstention performance. Compare lexical, vector and hybrid search.
- **Workflow integration:** connect the assistant to the actual system where work happens. Use explicit approvals for writes/actions.
- **Pilot and adoption:** shadow mode, limited cohort, training, feedback, weekly review and rollback.
- **Operate:** service SLOs, incident ownership, change management, model/prompt/index versioning, drift and value reviews.

---

# Case 10 — Multinational enterprise: secure knowledge assistant for employees and operations teams

## Enterprise problem

**Synthetic client:** Northstar Group has 25,000 employees across IT, HR, finance, procurement and engineering. Critical knowledge is distributed across document repositories, ticket histories, policy portals, wikis and runbooks. Staff search multiple systems, ask colleagues or rely on outdated copies. A general chatbot can invent policy details or expose documents a user is not allowed to see.

The business problem is **reducing time spent finding trusted operational knowledge while preserving document-level permissions, source freshness and accountability**.

## Discovery

Identify the top 10 recurring employee tasks and quantify search time, repeated questions, support tickets and incorrect answers. Map authoritative repositories, document owners, version/effective dates, ACL models, languages and update frequency. Select one bounded workflow (e.g., IT access troubleshooting) before attempting a company-wide assistant.

## End-to-end solution

1. Build connectors for approved repositories. Use incremental sync, deletion propagation and source version tracking.
2. Parse PDF/DOCX/HTML/wiki content, preserve headings/tables/source page and extract metadata.
3. Chunk by document structure, not arbitrary character count alone. Attach source ID, version, owner, effective date, sensitivity and ACL/group metadata to every chunk.
4. Build lexical search (BM25) and semantic vector search; combine with hybrid retrieval and a reranker.
5. At query time, enforce user identity and ACL filters before content reaches the model. Do not rely on the LLM to decide access.
6. Generate answers only from retrieved evidence, cite source passages and versions, show “last updated”, and abstain when evidence is weak, conflicting or expired.
7. Add feedback (“helpful”, “wrong source”, “outdated”, “access issue”) and route content defects to document owners.
8. Integrate with Teams/Slack/intranet and optionally create a ticket or request through an approval-gated tool.

## Synthetic corpus and evaluation data

Create `enterprise_kb_documents/` with 2,000 synthetic policy, runbook, FAQ and procedure documents. Metadata: `doc_id`, `title`, `department`, `owner`, `version`, `effective_date`, `expiry_date`, `sensitivity`, `acl_groups`, `source_uri`, `content`, `last_synced_at`. Create `kb_eval_questions.csv` with `question_id`, `user_role`, `question`, `expected_doc_ids`, `expected_passages`, `expected_answer_points`, `must_abstain`, `risk_level`. Include conflicting versions, deleted docs, restricted HR/finance documents, prompt-injection text embedded in documents and questions with no answer in the corpus.

Example: an employee asks how to request remote access. The assistant retrieves the current policy and runbook, checks the employee's access, cites the approved source and offers a link to the access request form. It must not reveal a restricted security incident report.

## Production design and KPIs

Services: connector workers, parser/OCR, chunk/index service, metadata/ACL store, hybrid retrieval API, reranker, answer orchestrator, citation validator, feedback API, audit store and web/chat UI. LangGraph can orchestrate retrieval, answer, verification and escalation states; keep critical access and approval logic deterministic.

Measure Recall@k, nDCG@k, answer groundedness, citation precision, abstention quality, permission-leak tests, task completion time, search-to-answer time, user adoption, ticket deflection validated by service owners, p95 latency and cost per successful task. Run role-based adversarial tests before release.

**FDE deliverables:** workflow discovery, source inventory, connector framework, ACL-aware index, RAG service, evaluation harness, chat integration, security test pack, observability dashboard, support playbook and value report.

---

# Case 11 — Banking: compliance and policy intelligence with evidence-grounded RAG

## Enterprise problem

**Synthetic client:** Meridian Bank operates across jurisdictions and maintains internal policies, regulator publications, circulars, control standards, procedures and archived versions. Compliance analysts must determine which requirements apply to a product, jurisdiction and effective date. Search results can be outdated, contradictory or taken out of context. Missing a relevant obligation can create regulatory exposure; citing the wrong version can mislead a control owner.

The business problem is **helping compliance professionals locate, compare and trace applicable requirements faster, without delegating legal interpretation or compliance sign-off to a model**.

## Discovery

Compliance, legal and policy owners define authoritative sources, jurisdiction scope, hierarchy of authority, effective dates, supersession rules and approval workflow. Determine how analysts currently produce obligation registers and evidence. Agree the exact questions the assistant may answer and the questions it must escalate.

## End-to-end solution

1. Ingest only approved regulator and internal sources. Capture source URL/reference, jurisdiction, issuing body, publication date, effective date, superseded date, document status and owner.
2. Parse circulars, tables, annexures and scanned PDFs with OCR where necessary. Retain page/paragraph anchors.
3. Build a versioned corpus and hybrid retrieval index. Filter by jurisdiction, product, effective date and analyst access before retrieval.
4. Rerank passages and generate a structured response: requirement summary, applicability assumptions, source citation, effective date, uncertainty and follow-up questions.
5. Compare current and prior versions to highlight textual changes; a compliance reviewer validates whether the change affects controls.
6. Generate draft obligation/control mapping only as a working paper. A named compliance owner approves, edits and publishes it.
7. Store query, retrieved passages, corpus snapshot, prompt/model version, draft, reviewer changes and final approval in an immutable audit trail.
8. Integrate with GRC/control management so approved actions can be assigned to control owners with due dates.

## Synthetic data

`regulatory_corpus/` containing 500 fictional circulars, policies, control standards and procedures; `compliance_eval.csv` containing 1,000 analyst questions with jurisdiction, as-of date, expected sources, expected answer elements, prohibited interpretations and must-escalate flag. Use fictional regulator names and clearly fictional obligations. Include superseded documents, contradictory drafts, annexures, tables, scanned pages and irrelevant lookalike clauses.

Example: “What is the current evidence-retention requirement for product X in jurisdiction Y as of date Z?” The assistant must filter by jurisdiction and date, cite the active source and disclose if the corpus does not contain a definitive answer.

## Controls, evaluation and KPIs

Use strict source allowlists, version pinning, ACLs, no public-web fallback unless explicitly approved, prompt-injection isolation, citation verification and mandatory human approval. Evaluate retrieval recall, source-version correctness, citation exactness, unsupported-claim rate, must-abstain accuracy, reviewer edit rate, analyst research time and audit completeness. A compliance expert signs off the answer set and release gates.

**FDE deliverables:** regulatory source register, versioning policy, compliance question taxonomy, synthetic corpus, evaluation set, ACL-aware RAG, change-comparison workflow, GRC integration, reviewer approval UI, audit evidence and governance runbook.

---

# Case 12 — Financial services: omnichannel complaint management and resolution orchestration

## Enterprise problem

**Synthetic client:** Horizon Financial provides banking, lending and insurance products. Complaints arrive through branches, phone, email, web forms, mobile apps and social channels. Each channel creates partial records. Staff manually classify issues, search policy documents, request evidence, draft responses, assign owners and track deadlines. Customers repeat their story, cases are duplicated and managers lack a reliable view of systemic problems.

The business problem is **one accountable complaint journey from intake to resolution, with less manual administration, better evidence and deadline visibility, and consistent customer communication**.

## Discovery

Map all channels and case systems. Identify customer identity resolution rules, consent, complaint definitions, jurisdiction-specific deadlines, vulnerable-customer processes, escalation routes, approved response templates, compensation authority and records retention. Baseline first acknowledgement, time to resolution, duplicate cases, repeat contacts, overdue cases, reopened cases, manual touches and complaint outcomes. Agree what the AI may draft versus what only a human may approve.

## End-to-end solution

### A. Intake and understanding
- Ingest channel events through APIs/webhooks and queue workers.
- Detect language, classify product/category, extract permitted entities and identify possible duplicate cases.
- Preserve original content and channel provenance. Resolve customer identity only through the bank's approved identity service, never by fuzzy text matching alone.
- Route ambiguous, high-risk or vulnerable-customer cases to specialist queues.

### B. Evidence and policy retrieval
- Retrieve only approved, current product terms, complaint procedures and response templates using ACL-aware hybrid RAG.
- Show source citations, effective dates and relevant case facts. If evidence conflicts or is missing, ask an employee to investigate.
- Never use a prior customer's confidential case as a response template unless explicitly permitted and properly de-identified.

### C. Workflow orchestration
Use LangGraph or a comparable state machine with explicit states:
`received → validated → classified → duplicate_check → evidence_required → assigned → investigation → draft_response → human_approval → sent → resolved/reopened`.

Each transition has deterministic preconditions, timeout handling, retry and audit. The LLM may summarise, extract, retrieve or draft. It cannot independently change a deadline, decide compensation, reject a complaint, close a case or send an external response without authorised approval.

### D. Employee experience and integrations
Build a case workbench showing unified timeline, classification suggestions, missing evidence, deadline, source citations, draft response and next recommended action. Integrate CRM, complaint/case platform, document store, notification service and GRC/reporting. Use idempotency keys and a transactional outbox pattern to avoid duplicate case creation or notifications.

## Synthetic data

Create:
- `complaint_events.csv`: `event_id`, `case_ref`, `channel`, `event_time`, `text`, `language`, `customer_ref_synthetic`, `product`, `consent_flag`.
- `complaint_cases.csv`: `case_ref`, `category`, `subcategory`, `jurisdiction`, `received_at`, `deadline_rule_id`, `assigned_team`, `case_status`, `duplicate_of`, `resolution_code`, `reopened`.
- `policy_corpus/`: fictional complaint policies, product terms, templates and escalation procedures with version/effective-date metadata.
- `complaint_workflow_eval.csv`: questions/tasks, expected classification, expected source, required human approval, prohibited action and expected next state.

Generate 30,000 cases with multiple channel events, duplicates, multilingual text, missing evidence, conflicting facts, deadline edge cases and synthetic vulnerability flags. All identities and account references must be fictional.

## Production architecture

`channel adapters → event bus → case intake service → NLP classification/NER → identity/case rules → ACL-aware RAG → workflow orchestrator → employee workbench → approved case-system actions → audit/analytics`

Supporting services: FastAPI APIs, PostgreSQL transactional store, object storage, vector + lexical search, model registry/MLflow, secrets management, SSO/RBAC, observability, queue retries, dead-letter queues and CI/CD. Separate model-serving and workflow services so a model rollback does not require replacing the case platform.

## KPIs and release gates

Measure acknowledgement time, resolution time, overdue rate, repeat contact, duplicate rate, manual touches per case, first-contact resolution, reopened rate, reviewer edit rate, classification/NER quality, retrieval/citation correctness, p95 latency, cost per case and customer satisfaction. Validate by product, channel, language and jurisdiction. Require zero unauthorised outbound actions in testing, complete auditability and human approval for material decisions.

**FDE deliverables:** current/future process maps, business case, data contracts, synthetic datasets, classification/NER models, RAG corpus and evaluation harness, LangGraph workflow, FastAPI services, employee workbench, CRM/case/GRC integrations, security threat model, deployment pipeline, dashboards, runbooks and measured pilot report.

---

## Cross-project enterprise controls

### Security and privacy
- Data minimisation, purpose limitation, retention/deletion, encryption and access control.
- PII/secret redaction before model or third-party processing where required.
- Tenant and document ACL enforcement at retrieval time.
- Threat modelling for prompt injection, data exfiltration, insecure tools and over-privileged service accounts.

### Reliability
- Timeouts, retries with backoff, idempotency, dead-letter queues, circuit breakers and graceful degradation.
- Human/manual fallback when model, vector database or upstream connector is unavailable.
- Versioned prompts, models, indexes, taxonomies and source snapshots.

### Evaluation and observability
- Maintain gold question/task sets owned by domain experts.
- Track retrieval recall, citation accuracy, groundedness, abstention, workflow completion, tool errors, latency and cost.
- Log enough for audit while avoiding unnecessary sensitive payload retention.
- Run regression and adversarial tests before every material release.

### Change management and adoption
- Name business, data, model, security and operational owners.
- Train users on confidence, limitations, overrides and escalation.
- Review feedback and KPI outcomes at an agreed cadence.
- Do not claim savings until a controlled pilot measures them against a credible baseline.

## Level 4 final acceptance checklist

- [ ] Business owner, operational owner and executive sponsor are named.
- [ ] Current workflow and baseline KPIs are documented.
- [ ] Source systems, data owners, permissions and retention are approved.
- [ ] Gold evaluation set covers normal, ambiguous, adversarial and no-answer cases.
- [ ] ACLs are enforced before retrieval and tested with negative access cases.
- [ ] Citations point to the correct source and version.
- [ ] Tool actions are allowlisted, least-privilege and approval-gated.
- [ ] Manual fallback and rollback are tested.
- [ ] Security, privacy, compliance and accessibility reviews are complete.
- [ ] Monitoring, incident response, support ownership and retraining/update cadence are operational.
- [ ] Pilot demonstrates measurable workflow improvement without unacceptable risk.

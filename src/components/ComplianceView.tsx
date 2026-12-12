import React, { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, FileDiff, Scale, Send } from "lucide-react";
import type {
  ApprovalWorkflow,
  ComplianceAnalyzeResponse,
  DiffPairOption,
  RegulatoryDiffResult,
} from "../types";

interface ComplianceViewProps {
  diffPairs: DiffPairOption[];
  approvals: ApprovalWorkflow[];
  onRefreshApprovals: () => Promise<void>;
  onRefreshAudit: () => Promise<void>;
}

const COMPLIANCE_PRESETS = [
  {
    label: "UK Retail Deposits Retention (2026 Active)",
    jurisdiction: "UK",
    product: "Retail Deposits",
    asOfDate: "2026-06-01",
    question: "What is the current evidence retention period, storage integrity rule, and retrieval SLA for UK Retail Deposits?",
  },
  {
    label: "UK Retail Deposits Historical (May 2025)",
    jurisdiction: "UK",
    product: "Retail Deposits",
    asOfDate: "2025-05-01",
    question: "What evidence retention requirement and retrieval SLA applied to UK Retail Deposits as of May 2025?",
  },
  {
    label: "EU Instant Payments & Fraud Reporting (2026)",
    jurisdiction: "EU",
    product: "Payments",
    asOfDate: "2026-06-01",
    question: "What are the Verification of Payee and major fraud incident reporting obligations under EPD-9?",
  },
  {
    label: "SG Payments Isolation Test (Must Abstain)",
    jurisdiction: "SG",
    product: "Payments",
    asOfDate: "2026-06-01",
    question: "What is the Singapore instant payment IBAN verification rule?",
  },
];

export default function ComplianceView({
  diffPairs,
  approvals,
  onRefreshApprovals,
  onRefreshAudit,
}: ComplianceViewProps) {
  const [jurisdiction, setJurisdiction] = useState("UK");
  const [product, setProduct] = useState("Retail Deposits");
  const [asOfDate, setAsOfDate] = useState("2026-06-01");
  const [question, setQuestion] = useState(COMPLIANCE_PRESETS[0].question);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ComplianceAnalyzeResponse | null>(null);

  // Version Diff state
  const [selectedPairId, setSelectedPairId] = useState(diffPairs[0]?.id || "uk_ret");
  const [diffResult, setDiffResult] = useState<RegulatoryDiffResult | null>(null);
  const [diffLoading, setDiffLoading] = useState(false);

  // Working paper approval notes
  const [reviewerNotes, setReviewerNotes] = useState<Record<string, string>>({});
  const complianceApprovals = approvals.filter((a) => a.workflow_type === "compliance_working_paper");

  useEffect(() => {
    const pair = diffPairs.find((p) => p.id === selectedPairId) || diffPairs[0];
    if (!pair) return;
    setDiffLoading(true);
    fetch(
      `/api/compliance/diff?prior_doc_id=${encodeURIComponent(pair.prior_doc_id)}&current_doc_id=${encodeURIComponent(pair.current_doc_id)}`
    )
      .then((r) => r.json())
      .then((data) => setDiffResult(data))
      .catch(() => setDiffResult(null))
      .finally(() => setDiffLoading(false));
  }, [selectedPairId, diffPairs]);

  async function runComplianceAnalysis(override?: {
    jurisdiction: string;
    product: string;
    asOfDate: string;
    question: string;
  }) {
    const j = override?.jurisdiction ?? jurisdiction;
    const p = override?.product ?? product;
    const d = override?.asOfDate ?? asOfDate;
    const q = (override?.question ?? question).trim();
    if (override) {
      setJurisdiction(j);
      setProduct(p);
      setAsOfDate(d);
      setQuestion(q);
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/compliance/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jurisdiction: j,
          product: p,
          as_of_date: d,
          question: q,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Compliance analysis failed");
      setResult(data);
      await onRefreshAudit();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to analyze compliance obligations");
    } finally {
      setLoading(false);
    }
  }

  async function submitWorkingPaper() {
    if (!result?.structured_brief) return;
    await fetch("/api/approvals", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        workflow_type: "compliance_working_paper",
        title: `${jurisdiction} · ${product} Obligation Mapping (${asOfDate})`,
        requested_by: "Hannah Lindholm (Senior Compliance Analyst)",
        payload: {
          citations: result.structured_brief.citations,
          summary: result.structured_brief.requirement_summary,
          proposed_control_action: result.structured_brief.proposed_control_action,
          effective_date: result.structured_brief.effective_date,
        },
      }),
    });
    await onRefreshApprovals();
    await onRefreshAudit();
  }

  async function decideWorkingPaper(id: string, decision: "approved" | "rejected") {
    await fetch(`/api/approvals/${id}/decide`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        decision,
        approver_name: "Dr. M. Alverez (Chief Compliance Officer)",
        edited_notes: reviewerNotes[id] || "Verified against authoritative circular; cleared for GRC control register.",
      }),
    });
    await onRefreshApprovals();
    await onRefreshAudit();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-1 border-b border-slate-200 pb-5">
        <div className="flex items-center justify-between gap-4">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Case 11: Meridian Bank Compliance & Policy Intelligence
          </h1>
          <span className="text-xs font-mono text-slate-500">
            Jurisdiction + As-Of-Date Pinning · Python difflib · Mandatory Human Sign-Off
          </span>
        </div>
        <p className="text-sm text-slate-600 max-w-3xl">
          Filters regulatory circulars strictly by jurisdiction, product, and point-in-time effective date before retrieval. Unapproved drafts and superseded versions are never cited as active obligations.
        </p>
      </div>

      {/* Filter & Query Bar */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1.5">Jurisdiction</label>
            <select
              value={jurisdiction}
              onChange={(e) => setJurisdiction(e.target.value)}
              className="w-full h-10 px-3 text-sm border border-slate-300 rounded-md bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-700"
            >
              <option value="UK">UK (APCA - Synthetic)</option>
              <option value="EU">EU (CBSB - Synthetic)</option>
              <option value="US">US (FCCB - Synthetic)</option>
              <option value="SG">SG (MMA - Synthetic)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1.5">Product Scope</label>
            <select
              value={product}
              onChange={(e) => setProduct(e.target.value)}
              className="w-full h-10 px-3 text-sm border border-slate-300 rounded-md bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-700"
            >
              <option value="Retail Deposits">Retail Deposits</option>
              <option value="Payments">Payments</option>
              <option value="Mortgage Lending">Mortgage Lending</option>
              <option value="Wealth Advisory">Wealth Advisory</option>
              <option value="ALL">All Products</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1.5">As-Of Date</label>
            <input
              type="date"
              value={asOfDate}
              onChange={(e) => setAsOfDate(e.target.value)}
              className="w-full h-10 px-3 text-sm font-mono border border-slate-300 rounded-md bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-700"
            />
          </div>
          <div className="flex items-end">
            <button
              type="button"
              onClick={() => runComplianceAnalysis()}
              disabled={loading}
              className="w-full h-10 px-4 bg-sky-900 hover:bg-sky-950 disabled:opacity-50 text-white text-sm font-medium rounded-md inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
            >
              <Scale className="w-4 h-4" />
              {loading ? "Analyzing..." : "Retrieve & Trace"}
            </button>
          </div>
        </div>

        <div>
          <textarea
            rows={2}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-md text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-700"
            placeholder="Enter compliance research question..."
          />
          <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
            <span className="text-slate-500 font-medium">Analyst test cases:</span>
            {COMPLIANCE_PRESETS.map((pr) => (
              <button
                key={pr.label}
                type="button"
                onClick={() => runComplianceAnalysis(pr)}
                className="text-sky-800 hover:text-sky-950 hover:underline whitespace-nowrap cursor-pointer"
              >
                {pr.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-4 text-sm text-red-800 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Structured Compliance Working Brief */}
      {result && (
        <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-200">
          <div className="p-5 flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                {result.abstained
                  ? "No Authoritative Active Obligation Found — Escalation Required"
                  : "Structured Regulatory Working Paper (Draft — Requires Compliance Sign-Off)"}
              </h2>
              <p className="text-xs text-slate-500 font-mono mt-0.5 tabular-nums">
                Scope: {jurisdiction} · {product} · As-Of {asOfDate} · {result.filter_audit.allowed_count} eligible source(s) · {result.filter_audit.blocked_version_or_deleted_count} draft/superseded excluded
              </p>
            </div>
            {!result.abstained && result.structured_brief && (
              <button
                type="button"
                onClick={submitWorkingPaper}
                className="px-4 py-2 bg-sky-900 hover:bg-sky-950 text-white text-xs font-medium rounded-md inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                Submit to Compliance Owner
              </button>
            )}
          </div>

          {result.abstained ? (
            <div className="p-5 text-sm text-amber-900 bg-amber-50">
              {result.abstention_reason}
            </div>
          ) : (
            result.structured_brief && (
              <div className="p-5 grid grid-cols-1 lg:grid-cols-12 gap-6 text-sm">
                <div className="lg:col-span-7 space-y-4">
                  <div>
                    <div className="text-xs font-medium text-slate-500 mb-1">Requirement Summary</div>
                    <p className="text-slate-900 leading-relaxed">
                      {result.structured_brief.requirement_summary}
                    </p>
                  </div>
                  <div>
                    <div className="text-xs font-medium text-slate-500 mb-1">Proposed GRC Control Mapping Action</div>
                    <p className="text-slate-800 bg-slate-50 border border-slate-200 rounded-md p-3">
                      {result.structured_brief.proposed_control_action}
                    </p>
                  </div>
                  <div>
                    <div className="text-xs font-medium text-slate-500 mb-1">Uncertainty & Legal Interpretation Limits</div>
                    <p className="text-xs text-slate-700 leading-relaxed">
                      {result.structured_brief.uncertainty_and_limits}
                    </p>
                  </div>
                </div>

                <div className="lg:col-span-5 space-y-4 border-t lg:border-t-0 lg:border-l border-slate-200 pt-4 lg:pt-0 lg:pl-6">
                  <div>
                    <div className="text-xs font-medium text-slate-500 mb-1">Pinned Active Citations</div>
                    <div className="text-xs font-mono text-sky-900 space-y-1">
                      {result.structured_brief.citations.map((c) => (
                        <div key={c}>{c}</div>
                      ))}
                      <div className="text-slate-500">Effective Date: {result.structured_brief.effective_date}</div>
                    </div>
                  </div>
                  <div>
                    <div className="text-xs font-medium text-slate-500 mb-1">Applicability Assumptions</div>
                    <ul className="list-disc pl-4 text-xs text-slate-700 space-y-1">
                      {result.structured_brief.applicability_assumptions.map((a, i) => (
                        <li key={i}>{a}</li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <div className="text-xs font-medium text-slate-500 mb-1">Reviewer Follow-Up Questions</div>
                    <ul className="list-disc pl-4 text-xs text-slate-700 space-y-1">
                      {result.structured_brief.follow_up_questions.map((fq, i) => (
                        <li key={i}>{fq}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            )
          )}
        </div>
      )}

      {/* Side-by-Side Regulatory Version Comparison (Python difflib) */}
      <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-200">
        <div className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <FileDiff className="w-4 h-4 text-slate-600" />
            <h3 className="text-sm font-semibold text-slate-900">
              Regulatory Version Change Comparison (Python difflib)
            </h3>
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md border border-slate-200">
            {diffPairs.map((pair) => (
              <button
                key={pair.id}
                type="button"
                onClick={() => setSelectedPairId(pair.id)}
                className={`px-3 py-1 text-xs font-medium rounded whitespace-nowrap cursor-pointer ${
                  selectedPairId === pair.id
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {pair.label}
              </button>
            ))}
          </div>
        </div>

        <div className="p-5">
          {diffLoading || !diffResult ? (
            <div className="text-xs text-slate-500">Computing version diff in Python...</div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-slate-600">
                <span>
                  Prior: {diffResult.prior_doc.doc_id} v{diffResult.prior_doc.version} ({diffResult.prior_doc.effective_date})
                </span>
                <span>
                  Active: {diffResult.current_doc.doc_id} v{diffResult.current_doc.version} ({diffResult.current_doc.effective_date})
                </span>
                <span className="text-amber-700 font-medium">
                  +{diffResult.added_clauses.length} added · -{diffResult.removed_clauses.length} removed · Control validation required
                </span>
              </div>
              <pre className="bg-slate-950 text-slate-100 rounded-md p-4 text-xs overflow-x-auto leading-relaxed">
                {diffResult.unified_diff.map((line, i) => {
                  let cls = "text-slate-300";
                  if (line.startsWith("+") && !line.startsWith("+++")) cls = "text-emerald-400 bg-emerald-950/40 block";
                  else if (line.startsWith("-") && !line.startsWith("---")) cls = "text-red-400 bg-red-950/40 block";
                  else if (line.startsWith("@@")) cls = "text-sky-400 block";
                  return (
                    <span key={i} className={cls}>
                      {line}
                      {"\n"}
                    </span>
                  );
                })}
              </pre>
            </div>
          )}
        </div>
      </div>

      {/* Compliance Owner GRC Approval Register */}
      <div className="bg-white border border-slate-200 rounded-lg">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">
            Compliance Working Papers & GRC Sign-Off Register
          </h3>
          <span className="text-xs font-mono text-slate-500 tabular-nums">
            {complianceApprovals.length} working papers
          </span>
        </div>
        {complianceApprovals.length === 0 ? (
          <div className="p-5 text-xs text-slate-500">
            Run a compliance analysis above and click "Submit to Compliance Owner" to stage an obligation mapping for mandatory human sign-off.
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {complianceApprovals.map((wp) => (
              <div key={wp.id} className="p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-sm font-semibold text-slate-900">{wp.title}</span>
                    <span className="ml-2 text-xs font-mono text-slate-500">{wp.id}</span>
                  </div>
                  <span
                    className={`text-xs font-mono font-medium ${
                      wp.status === "approved"
                        ? "text-emerald-700"
                        : wp.status === "rejected"
                          ? "text-red-700"
                          : "text-amber-700"
                    }`}
                  >
                    {wp.status === "approved"
                      ? `Published to GRC · Approved by ${wp.approver_name}`
                      : wp.status === "rejected"
                        ? `Rejected by ${wp.approver_name}`
                        : "Awaiting Compliance Owner Approval"}
                  </span>
                </div>
                <p className="text-xs text-slate-700 leading-relaxed">{wp.payload.summary}</p>
                {wp.status === "pending_approval" ? (
                  <div className="flex flex-col sm:flex-row gap-2 pt-1">
                    <input
                      type="text"
                      value={reviewerNotes[wp.id] || ""}
                      onChange={(e) =>
                        setReviewerNotes((prev) => ({ ...prev, [wp.id]: e.target.value }))
                      }
                      placeholder="Reviewer control verification note..."
                      className="flex-1 h-9 px-3 text-xs border border-slate-300 rounded-md"
                    />
                    <button
                      type="button"
                      onClick={() => decideWorkingPaper(wp.id, "approved")}
                      className="h-9 px-3.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium rounded-md whitespace-nowrap cursor-pointer"
                    >
                      Approve & Publish to GRC
                    </button>
                    <button
                      type="button"
                      onClick={() => decideWorkingPaper(wp.id, "rejected")}
                      className="h-9 px-3.5 border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer"
                    >
                      Reject
                    </button>
                  </div>
                ) : (
                  <div className="text-xs text-slate-500 flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                    Reviewer note: {wp.payload.reviewer_notes}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

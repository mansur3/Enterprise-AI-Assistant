import React, { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  FilePenLine,
  Plus,
  Send,
  ShieldBan,
  UserCheck,
} from "lucide-react";
import type { ComplaintCase } from "../types";

interface ComplaintsViewProps {
  complaints: ComplaintCase[];
  complaintStates: string[];
  allowedTransitions: Record<string, string[]>;
  onRefreshComplaints: () => Promise<void>;
  onRefreshAudit: () => Promise<void>;
  intakeOpen: boolean;
  onSetIntakeOpen: (open: boolean) => void;
}

const STAGE_ORDER = [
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
];

export default function ComplaintsView({
  complaints,
  allowedTransitions,
  onRefreshComplaints,
  onRefreshAudit,
  intakeOpen,
  onSetIntakeOpen,
}: ComplaintsViewProps) {
  const [selectedRef, setSelectedRef] = useState<string>(complaints[0]?.case_ref || "");
  const [filterMode, setFilterMode] = useState<"all" | "vulnerable" | "approval" | "open">("all");
  const [draftLoading, setDraftLoading] = useState(false);
  const [guardBanner, setGuardBanner] = useState<{ allowed: boolean; message: string } | null>(null);
  const [editableDraft, setEditableDraft] = useState<string>("");

  // New intake form state
  const [channel, setChannel] = useState("email");
  const [product, setProduct] = useState("Payments");
  const [jurisdiction, setJurisdiction] = useState("UK");
  const [customerRef, setCustomerRef] = useState("CUST-SYN-51204");
  const [intakeText, setIntakeText] = useState(
    "I noticed an unauthorized card charge of £420 on my card ending 8819 after my hospital stay. Contact me at maria.test@example.com or 555-234-8910."
  );
  const [intakeLoading, setIntakeLoading] = useState(false);

  const filtered = complaints.filter((c) => {
    if (filterMode === "vulnerable") return c.vulnerable_customer;
    if (filterMode === "approval") return c.case_status === "human_approval" || c.case_status === "draft_response";
    if (filterMode === "open") return c.case_status !== "resolved";
    return true;
  });

  const activeCase =
    complaints.find((c) => c.case_ref === selectedRef) || filtered[0] || complaints[0] || null;

  function selectCase(c: ComplaintCase) {
    setSelectedRef(c.case_ref);
    setEditableDraft(c.draft_response || "");
    setGuardBanner(null);
  }

  async function submitIntake(e: React.FormEvent) {
    e.preventDefault();
    setIntakeLoading(true);
    setGuardBanner(null);
    try {
      const res = await fetch("/api/complaints/intake", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          channel,
          product,
          jurisdiction,
          customer_ref_synthetic: customerRef,
          text: intakeText,
          consent_flag: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Intake failed");
      await onRefreshComplaints();
      await onRefreshAudit();
      if (data.case?.case_ref) {
        setSelectedRef(data.case.case_ref);
        setEditableDraft("");
      }
      onSetIntakeOpen(false);
      setGuardBanner({
        allowed: true,
        message: `Ingested ${data.case.case_ref}. Python PII redactor masked: ${
          data.pii_redacted.length > 0 ? data.pii_redacted.join(", ") : "None detected"
        }. Assigned to ${data.case.assigned_team}.`,
      });
    } catch (err) {
      setGuardBanner({
        allowed: false,
        message: err instanceof Error ? err.message : "Intake error",
      });
    } finally {
      setIntakeLoading(false);
    }
  }

  async function generateDraft() {
    if (!activeCase) return;
    setDraftLoading(true);
    setGuardBanner(null);
    try {
      const res = await fetch(`/api/complaints/${activeCase.case_ref}/draft`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Draft generation failed");
      setEditableDraft(data.draft_response);
      await onRefreshComplaints();
      await onRefreshAudit();
      setGuardBanner({
        allowed: true,
        message: `Policy-grounded draft created citing ${data.citations.join(", ")}. Human approval required before outbound send.`,
      });
    } catch (err) {
      setGuardBanner({
        allowed: false,
        message: err instanceof Error ? err.message : "Draft failed",
      });
    } finally {
      setDraftLoading(false);
    }
  }

  async function executeTransition(targetState: string, actorType: "ai_agent" | "human_approver") {
    if (!activeCase) return;
    setGuardBanner(null);
    const res = await fetch(`/api/complaints/${activeCase.case_ref}/transition`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        target_state: targetState,
        actor_type: actorType,
        actor_name:
          actorType === "human_approver"
            ? "Tariq Al-Mansoor (Resolution Lead)"
            : "Horizon AI Orchestrator",
        draft_response: editableDraft || activeCase.draft_response,
        draft_citations: activeCase.draft_citations,
      }),
    });
    const data = await res.json();
    setGuardBanner({
      allowed: Boolean(data.allowed),
      message: data.message || (data.error ?? "Transition processed"),
    });
    await onRefreshComplaints();
    await onRefreshAudit();
  }

  const currentStageIdx = activeCase ? STAGE_ORDER.indexOf(activeCase.case_status) : -1;
  const nextStates = activeCase ? allowedTransitions[activeCase.case_status] || [] : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-1 border-b border-slate-200 pb-5">
        <div className="flex items-center justify-between gap-4">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Case 12: Horizon Financial Omnichannel Complaint Orchestrator
          </h1>
          <span className="text-xs font-mono text-slate-500">
            LangGraph State Machine · PII Redaction · Human Approval Gate
          </span>
        </div>
        <p className="text-sm text-slate-600 max-w-3xl">
          Unifies branch, phone, email, web, and mobile complaints into one deterministic workflow. The AI may classify, retrieve policies, and draft responses, but Python guards block any autonomous external send or case closure.
        </p>
      </div>

      {/* Collapsible New Complaint Intake Form */}
      {intakeOpen && (
        <form
          onSubmit={submitIntake}
          className="bg-white border border-slate-300 rounded-lg p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">
              Omnichannel Event Intake (Tests Python PII Redaction, Language Detection, Duplicate & Vulnerability Routing)
            </h2>
            <button
              type="button"
              onClick={() => onSetIntakeOpen(false)}
              className="text-xs text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              Cancel
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Channel</label>
              <select
                value={channel}
                onChange={(e) => setChannel(e.target.value)}
                className="w-full h-9 px-3 text-xs border border-slate-300 rounded-md bg-white"
              >
                <option value="email">Email</option>
                <option value="mobile">Mobile App</option>
                <option value="phone">Phone Transcript</option>
                <option value="web">Web Form</option>
                <option value="branch">Branch Desk</option>
                <option value="social">Social Channel</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Product</label>
              <select
                value={product}
                onChange={(e) => setProduct(e.target.value)}
                className="w-full h-9 px-3 text-xs border border-slate-300 rounded-md bg-white"
              >
                <option value="Payments">Payments</option>
                <option value="Mortgage Lending">Mortgage Lending</option>
                <option value="Insurance">Insurance</option>
                <option value="Retail Deposits">Retail Deposits</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Jurisdiction</label>
              <select
                value={jurisdiction}
                onChange={(e) => setJurisdiction(e.target.value)}
                className="w-full h-9 px-3 text-xs border border-slate-300 rounded-md bg-white"
              >
                <option value="UK">UK</option>
                <option value="EU">EU</option>
                <option value="US">US</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Synthetic Customer Ref</label>
              <input
                type="text"
                value={customerRef}
                onChange={(e) => setCustomerRef(e.target.value)}
                className="w-full h-9 px-3 text-xs font-mono border border-slate-300 rounded-md"
                required
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Customer Message (include sample email/phone/card digits to observe automatic PII redaction)
            </label>
            <textarea
              rows={2}
              value={intakeText}
              onChange={(e) => setIntakeText(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
              required
            />
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={intakeLoading}
              className="h-9 px-4 bg-sky-900 hover:bg-sky-950 text-white text-xs font-medium rounded-md inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              {intakeLoading ? "Running Intake Pipeline..." : "Ingest & Orchestrate Case"}
            </button>
          </div>
        </form>
      )}

      {guardBanner && (
        <div
          className={`rounded-lg border p-3.5 text-xs flex items-start gap-2.5 ${
            guardBanner.allowed
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : "bg-red-50 border-red-200 text-red-900"
          }`}
        >
          {guardBanner.allowed ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <ShieldBan className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <span>{guardBanner.message}</span>
        </div>
      )}

      {/* Master-Detail Case Workbench */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Case Queue */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-lg divide-y divide-slate-200">
          <div className="p-3.5 flex items-center justify-between gap-2">
            <div className="inline-flex p-0.5 bg-slate-100 rounded border border-slate-200">
              {(
                [
                  { id: "all", label: "All" },
                  { id: "vulnerable", label: "Vulnerable" },
                  { id: "approval", label: "Approval" },
                  { id: "open", label: "Open" },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilterMode(f.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap cursor-pointer ${
                    filterMode === f.id
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <span className="text-xs font-mono text-slate-500 tabular-nums">{filtered.length}</span>
          </div>

          <div className="divide-y divide-slate-200 max-h-[620px] overflow-y-auto">
            {filtered.map((c) => {
              const selected = activeCase?.case_ref === c.case_ref;
              return (
                <button
                  key={c.case_ref}
                  type="button"
                  onClick={() => selectCase(c)}
                  className={`w-full text-left p-4 transition-colors cursor-pointer ${
                    selected ? "bg-sky-50/80" : "hover:bg-slate-50"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-mono font-semibold text-slate-900">
                      {c.case_ref}
                    </span>
                    <span
                      className={`text-xs font-mono ${
                        c.vulnerable_customer
                          ? "text-red-700 font-semibold"
                          : c.case_status === "human_approval"
                            ? "text-amber-700 font-medium"
                            : c.case_status === "resolved" || c.case_status === "sent"
                              ? "text-emerald-700"
                              : "text-slate-600"
                      }`}
                    >
                      {c.case_status}
                    </span>
                  </div>
                  <div className="text-sm font-medium text-slate-900 mt-1">{c.category}</div>
                  <div className="text-xs text-slate-500 mt-1 font-mono">
                    {c.product} · {c.jurisdiction} · {c.channel} · {c.deadline_rule_id}
                  </div>
                  {c.vulnerable_customer && (
                    <div className="text-xs text-red-700 mt-1 font-medium">
                      Vulnerable Priority Queue
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Active Case Detail & State Machine */}
        {activeCase && (
          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-lg divide-y divide-slate-200">
            <div className="p-5 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="text-xs font-mono text-slate-500">
                    {activeCase.case_ref} · Customer {activeCase.customer_ref_synthetic} · Lang {activeCase.language.toUpperCase()}
                    {activeCase.duplicate_of ? ` · Duplicate of ${activeCase.duplicate_of}` : ""}
                  </div>
                  <h2 className="text-lg font-semibold text-slate-900 mt-0.5">
                    {activeCase.category} — {activeCase.subcategory}
                  </h2>
                </div>
                <div className="text-right text-xs font-mono tabular-nums">
                  <div className="text-slate-900 font-medium">
                    Due: {activeCase.deadline_due_at.slice(0, 10)} ({activeCase.deadline_rule_id})
                  </div>
                  <div className="text-slate-500">{activeCase.assigned_team}</div>
                </div>
              </div>

              {/* Deterministic State Machine Stepper */}
              <div className="pt-2 overflow-x-auto">
                <div className="flex items-center gap-1 min-w-max text-[11px] font-mono">
                  {STAGE_ORDER.map((st, idx) => {
                    const isCurrent = st === activeCase.case_status;
                    const isPast = idx < currentStageIdx;
                    return (
                      <React.Fragment key={st}>
                        <span
                          className={`px-2 py-1 rounded ${
                            isCurrent
                              ? "bg-sky-900 text-white font-semibold"
                              : isPast
                                ? "bg-slate-200 text-slate-800"
                                : "bg-slate-50 text-slate-400 border border-slate-200"
                          }`}
                        >
                          {st}
                        </span>
                        {idx < STAGE_ORDER.length - 1 && (
                          <span className="text-slate-300">→</span>
                        )}
                      </React.Fragment>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Unified Omnichannel Event Timeline & Missing Evidence */}
            <div className="p-5 grid grid-cols-1 md:grid-cols-12 gap-5">
              <div className="md:col-span-7 space-y-3">
                <h3 className="text-xs font-semibold text-slate-700">
                  Unified Omnichannel Event Timeline (PII-Redacted for AI)
                </h3>
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-md">
                  {activeCase.events.map((ev) => (
                    <div key={ev.event_id} className="p-3 space-y-1">
                      <div className="flex items-center justify-between text-xs font-mono text-slate-500">
                        <span>
                          {ev.event_id} · {ev.channel.toUpperCase()}
                        </span>
                        <span>{ev.event_time.replace("T", " ").slice(0, 16)}</span>
                      </div>
                      <p className="text-xs text-slate-800 leading-relaxed">{ev.redacted_text}</p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="md:col-span-5 space-y-3">
                <h3 className="text-xs font-semibold text-slate-700">
                  Missing Evidence & Policy Citations
                </h3>
                {activeCase.missing_evidence.length === 0 ? (
                  <p className="text-xs text-emerald-700">All required case evidence verified.</p>
                ) : (
                  <ul className="list-disc pl-4 text-xs text-slate-700 space-y-1">
                    {activeCase.missing_evidence.map((m, idx) => (
                      <li key={idx}>{m}</li>
                    ))}
                  </ul>
                )}
                <div className="pt-2 border-t border-slate-100">
                  <div className="text-xs text-slate-500 mb-1">Approved Policy Sources</div>
                  <div className="text-xs font-mono text-sky-900">
                    {activeCase.draft_citations.join(" · ") || "HF-POL-001 v4.0"}
                  </div>
                </div>
              </div>
            </div>

            {/* Draft Response & Deterministic Human-Approval Controls */}
            <div className="p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-slate-700">
                  Customer Response Working Draft (AI Assists · Human Approves)
                </h3>
                <button
                  type="button"
                  onClick={generateDraft}
                  disabled={draftLoading}
                  className="px-3 py-1.5 text-xs font-medium border border-slate-300 hover:bg-slate-50 text-slate-800 rounded-md inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <FilePenLine className="w-3.5 h-3.5" />
                  {draftLoading ? "Drafting with Gemini..." : "Generate Policy-Grounded Draft"}
                </button>
              </div>

              <textarea
                rows={5}
                value={editableDraft || activeCase.draft_response}
                onChange={(e) => setEditableDraft(e.target.value)}
                placeholder="Click 'Generate Policy-Grounded Draft' to retrieve approved Horizon Financial policies and draft a response..."
                className="w-full px-3.5 py-2.5 text-xs leading-relaxed border border-slate-300 rounded-md bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-700"
              />

              {/* Action Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex flex-wrap items-center gap-2">
                  {nextStates.map((st) => {
                    const isHumanGate = st === "sent" || st === "resolved" || st === "reopened";
                    return (
                      <button
                        key={st}
                        type="button"
                        onClick={() =>
                          executeTransition(st, isHumanGate ? "human_approver" : "ai_agent")
                        }
                        className={`px-3.5 py-2 text-xs font-medium rounded-md inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                          isHumanGate
                            ? "bg-emerald-700 hover:bg-emerald-800 text-white"
                            : "bg-sky-900 hover:bg-sky-950 text-white"
                        }`}
                      >
                        {isHumanGate ? (
                          <UserCheck className="w-3.5 h-3.5" />
                        ) : (
                          <Send className="w-3.5 h-3.5" />
                        )}
                        {st === "sent"
                          ? "Human Approve & Send"
                          : st === "resolved"
                            ? "Human Close & Resolve"
                            : `Advance → ${st}`}
                      </button>
                    );
                  })}
                </div>

                {/* Adversarial Test Button: AI tries to bypass human approval */}
                {(activeCase.case_status === "draft_response" ||
                  activeCase.case_status === "human_approval") && (
                  <button
                    type="button"
                    onClick={() => executeTransition("sent", "ai_agent")}
                    className="px-3 py-2 text-xs font-medium border border-red-300 text-red-700 hover:bg-red-50 rounded-md inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <AlertTriangle className="w-3.5 h-3.5" />
                    Test Unauthorized AI Send (Must Block)
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

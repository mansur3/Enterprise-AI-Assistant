import React, { useState } from "react";
import { CheckCircle2, Play, ShieldAlert, XCircle } from "lucide-react";
import type { AuditEntry, EvalRun } from "../types";

interface EvalAuditViewProps {
  evalRuns: EvalRun[];
  auditLogs: AuditEntry[];
  onEvalComplete: (run: EvalRun) => Promise<void>;
}

export default function EvalAuditView({
  evalRuns,
  auditLogs,
  onEvalComplete,
}: EvalAuditViewProps) {
  const [mode, setMode] = useState<"hybrid" | "bm25" | "vector">("hybrid");
  const [running, setRunning] = useState(false);
  const [auditFilter, setAuditFilter] = useState<string>("all");

  const latestRun = evalRuns[0] || null;
  const filteredAudit =
    auditFilter === "all"
      ? auditLogs
      : auditLogs.filter((a) => a.case_study === auditFilter);

  async function triggerEval() {
    setRunning(true);
    try {
      const res = await fetch("/api/eval/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode }),
      });
      const data = await res.json();
      if (res.ok) {
        await onEvalComplete(data);
      }
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-1 border-b border-slate-200 pb-5">
        <div className="flex items-center justify-between gap-4">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Evaluation Harness, Release Gates & Immutable Audit Trail
          </h1>
          <span className="text-xs font-mono text-slate-500">
            Python eval_harness.py · MLflow Registry · SHA-256 Hash-Chained Audit Log
          </span>
        </div>
        <p className="text-sm text-slate-600 max-w-3xl">
          Executes the gold evaluation sets across Cases 10, 11, and 12 in Python—measuring Recall@3, nDCG@3, Citation Precision, Abstention Accuracy, Role-Based Permission Leaks (0% gate), and Unauthorized AI Workflow Action Blocks (100% gate).
        </p>
      </div>

      {/* Eval Runner Bar */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="text-xs font-medium text-slate-600">Retrieval Strategy Benchmark:</span>
          <div className="inline-flex p-1 bg-slate-100 rounded-md border border-slate-200">
            {(["hybrid", "bm25", "vector"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                className={`px-3 py-1 text-xs font-medium rounded whitespace-nowrap cursor-pointer ${
                  mode === m ? "bg-white text-slate-900 shadow-xs" : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {m === "hybrid" ? "Hybrid RRF" : m === "bm25" ? "BM25 Lexical" : "Vector Cosine"}
              </button>
            ))}
          </div>
        </div>
        <button
          type="button"
          onClick={triggerEval}
          disabled={running}
          className="h-9 px-4 bg-sky-900 hover:bg-sky-950 disabled:opacity-50 text-white text-xs font-medium rounded-md inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
        >
          <Play className="w-3.5 h-3.5" />
          {running ? "Running 16 Python Gold Tests..." : "Run Python Evaluation Suite"}
        </button>
      </div>

      {/* Latest Run Metric Strip */}
      {latestRun ? (
        <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-200">
          <div className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="text-sm font-semibold text-slate-900">
              Latest Run: <span className="font-mono">{latestRun.run_id}</span> ·{" "}
              <span className="text-slate-600 font-normal">{latestRun.experiment_name}</span>
            </div>
            <span
              className={`text-xs font-mono font-semibold inline-flex items-center gap-1.5 ${
                latestRun.details.release_gate_passed ? "text-emerald-700" : "text-red-700"
              }`}
            >
              {latestRun.details.release_gate_passed ? (
                <CheckCircle2 className="w-4 h-4" />
              ) : (
                <ShieldAlert className="w-4 h-4" />
              )}
              {latestRun.details.release_gate_passed
                ? `RELEASE GATE PASSED (${latestRun.details.passed_tests}/${latestRun.details.total_tests})`
                : `RELEASE GATE FAILED (${latestRun.details.passed_tests}/${latestRun.details.total_tests})`}
            </span>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-6 divide-x divide-slate-200">
            {[
              { label: "Recall@3", value: `${(latestRun.recall_at_3 * 100).toFixed(1)}%` },
              { label: "nDCG@3", value: `${(latestRun.ndcg_at_3 * 100).toFixed(1)}%` },
              { label: "Citation Precision", value: `${(latestRun.citation_precision * 100).toFixed(1)}%` },
              { label: "Abstention Accuracy", value: `${(latestRun.abstention_accuracy * 100).toFixed(1)}%` },
              {
                label: "Permission Leaks",
                value: `${(latestRun.permission_leak_rate * 100).toFixed(1)}%`,
                good: latestRun.permission_leak_rate === 0,
              },
              {
                label: "Workflow Gate Pass",
                value: `${(latestRun.workflow_gate_pass_rate * 100).toFixed(1)}%`,
                good: latestRun.workflow_gate_pass_rate === 1,
              },
            ].map((m) => (
              <div key={m.label} className="p-4">
                <div className="text-xs text-slate-500">{m.label}</div>
                <div
                  className={`text-xl font-mono font-semibold mt-1 tabular-nums ${
                    m.good === true
                      ? "text-emerald-700"
                      : m.good === false
                        ? "text-red-700"
                        : "text-slate-900"
                  }`}
                >
                  {m.value}
                </div>
              </div>
            ))}
          </div>

          {/* Individual Test Case Matrix */}
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
                  <th className="py-2.5 px-4 font-medium">Test ID</th>
                  <th className="py-2.5 px-4 font-medium">Suite</th>
                  <th className="py-2.5 px-4 font-medium">Scenario</th>
                  <th className="py-2.5 px-4 font-medium">Actor / Scope</th>
                  <th className="py-2.5 px-4 font-medium">Expected</th>
                  <th className="py-2.5 px-4 font-medium">Actual</th>
                  <th className="py-2.5 px-4 font-medium text-right">Result</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {latestRun.details.cases.map((tc) => (
                  <tr key={tc.id} className="hover:bg-slate-50">
                    <td className="py-2 px-4 font-mono text-slate-700">{tc.id}</td>
                    <td className="py-2 px-4 text-slate-700">{tc.suite}</td>
                    <td className="py-2 px-4 font-mono text-slate-600">{tc.test_type}</td>
                    <td className="py-2 px-4 text-slate-600">{tc.actor}</td>
                    <td className="py-2 px-4 font-mono text-slate-700">{tc.expected.join(", ")}</td>
                    <td className="py-2 px-4 font-mono text-slate-900">{tc.retrieved.join(", ")}</td>
                    <td className="py-2 px-4 text-right font-mono">
                      {tc.passed ? (
                        <span className="text-emerald-700 inline-flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          PASS
                        </span>
                      ) : (
                        <span className="text-red-700 inline-flex items-center gap-1">
                          <XCircle className="w-3.5 h-3.5" />
                          FAIL
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg p-6 text-sm text-slate-600 flex items-center justify-between">
          <span>No evaluation runs recorded yet in SQLite MLflow registry. Run the suite to validate ACL, citation, and workflow gates.</span>
          <button
            type="button"
            onClick={triggerEval}
            className="px-4 py-2 bg-sky-900 hover:bg-sky-950 text-white text-xs font-medium rounded-md whitespace-nowrap cursor-pointer"
          >
            Run Initial Eval
          </button>
        </div>
      )}

      {/* Immutable Hash-Chained Audit Trail */}
      <div className="bg-white border border-slate-200 rounded-lg">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-slate-900">
            Immutable Hash-Chained Audit Log (SQLite Transactional Store)
          </h3>
          <div className="inline-flex p-0.5 bg-slate-100 rounded border border-slate-200">
            {[
              { id: "all", label: "All" },
              { id: "case_10_knowledge", label: "Case 10" },
              { id: "case_11_compliance", label: "Case 11" },
              { id: "case_12_complaints", label: "Case 12" },
              { id: "evaluation", label: "Eval" },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setAuditFilter(f.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap cursor-pointer ${
                  auditFilter === f.id ? "bg-white text-slate-900 shadow-xs" : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
                <th className="py-2.5 px-4 font-medium">Timestamp</th>
                <th className="py-2.5 px-4 font-medium">Action</th>
                <th className="py-2.5 px-4 font-medium">Actor / Role</th>
                <th className="py-2.5 px-4 font-medium">Subject / Query</th>
                <th className="py-2.5 px-4 font-medium">Outcome</th>
                <th className="py-2.5 px-4 font-medium text-right">SHA-256 Chain</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs">
              {filteredAudit.map((entry) => (
                <tr key={entry.id} className="hover:bg-slate-50">
                  <td className="py-2.5 px-4 font-mono text-slate-500 whitespace-nowrap tabular-nums">
                    {entry.timestamp.replace("T", " ").slice(0, 19)}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-slate-800 whitespace-nowrap">
                    {entry.action_type}
                  </td>
                  <td className="py-2.5 px-4 text-slate-700 whitespace-nowrap">
                    {entry.actor_role}
                  </td>
                  <td className="py-2.5 px-4 text-slate-800 max-w-md truncate" title={entry.query_or_subject}>
                    {entry.query_or_subject}
                  </td>
                  <td className="py-2.5 px-4 font-mono whitespace-nowrap">
                    <span
                      className={
                        entry.outcome.includes("blocked") || entry.outcome.includes("fail")
                          ? "text-red-700"
                          : entry.outcome.includes("abstain") || entry.outcome.includes("pending")
                            ? "text-amber-700"
                            : "text-emerald-700"
                      }
                    >
                      {entry.outcome}
                    </span>
                  </td>
                  <td className="py-2.5 px-4 font-mono text-slate-400 text-right whitespace-nowrap">
                    {entry.entry_hash.slice(0, 12)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

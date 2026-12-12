import React, { useEffect, useState } from "react";
import { Check, CheckSquare, Copy, Download, FileCode2, Square } from "lucide-react";
import type { ChecklistItem } from "../types";

interface PythonStackViewProps {
  pythonVersion: string;
  checklist: ChecklistItem[];
  onToggleChecklist: (id: string, checked: boolean) => Promise<void>;
}

const PYTHON_MODULES = [
  { file: "app.py", desc: "FastAPI REST server, Pydantic v2 contracts, Google GenAI SDK" },
  { file: "retrieval.py", desc: "Pre-retrieval ACL filter, BM25 + Vector RRF + Reranker, Injection & PII Guards" },
  { file: "workflows.py", desc: "LangGraph-compatible Complaint State Machine & Python difflib Version Diff" },
  { file: "eval_harness.py", desc: "Gold evaluation runner (Recall@3, nDCG@3, ACL leak rate, workflow gate)" },
  { file: "audit_store.py", desc: "Parameterized SQLite store, SHA-256 hash-chained audit trail & MLflow table" },
  { file: "corpus_seed.py", desc: "Synthetic corpora for Northstar, Meridian Bank, Horizon Financial & Eval sets" },
  { file: "models.py", desc: "Typed domain dataclasses for documents, chunks, ACLs & complaints" },
  { file: "cli_bridge.py", desc: "Zero-dependency Python 3.11 JSON-RPC worker invoked live by server.ts" },
  { file: "requirements.txt", desc: "Production Python packages (FastAPI, LangGraph, google-genai, MLflow, BM25)" },
  { file: "pyproject.toml", desc: "PEP 621 package manifest & ruff linter config" },
  { file: "Dockerfile", desc: "Container build for standalone Python FastAPI deployment" },
];

export default function PythonStackView({
  pythonVersion,
  checklist,
  onToggleChecklist,
}: PythonStackViewProps) {
  const [selectedFile, setSelectedFile] = useState("app.py");
  const [sourceCode, setSourceCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setLoading(true);
    fetch(`/api/python-source?file=${encodeURIComponent(selectedFile)}`)
      .then((r) => r.json())
      .then((d) => setSourceCode(d.content || ""))
      .catch(() => setSourceCode("# Unable to load source file"))
      .finally(() => setLoading(false));
  }, [selectedFile]);

  function copyCode() {
    navigator.clipboard.writeText(sourceCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  function downloadFile() {
    const blob = new Blob([sourceCode], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = selectedFile;
    a.click();
    URL.revokeObjectURL(url);
  }

  const completedChecklist = checklist.filter((c) => c.checked).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-1 border-b border-slate-200 pb-5">
        <div className="flex items-center justify-between gap-4">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Python 3.11 Architecture, Required Packages & Source Modules
          </h1>
          <span className="text-xs font-mono text-slate-500">
            Live Runtime: Python {pythonVersion} · Gemini 4 Hydrogen · FastAPI + LangGraph + MLflow
          </span>
        </div>
        <p className="text-sm text-slate-600 max-w-3xl">
          Every retrieval score, ACL exclusion, prompt-injection neutralization, PII redaction, version diff, complaint state guard, and evaluation run in this workbench executes directly in Python under <span className="font-mono">python_backend/</span>.
        </p>
      </div>

      {/* Required Packages & Models Matrix */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200">
          <h2 className="text-sm font-semibold text-slate-900">
            Production Python Stack, Modules & AI Models
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                <th className="py-2.5 px-4 font-medium">Architecture Layer</th>
                <th className="py-2.5 px-4 font-medium">Python Packages / Models</th>
                <th className="py-2.5 px-4 font-medium">Implementation Module</th>
                <th className="py-2.5 px-4 font-medium">Production Role</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              <tr>
                <td className="py-2.5 px-4 font-medium text-slate-900">API & Schema Validation</td>
                <td className="py-2.5 px-4 font-mono text-sky-900">fastapi, uvicorn, pydantic&gt;=2.9</td>
                <td className="py-2.5 px-4 font-mono text-slate-700">python_backend/app.py</td>
                <td className="py-2.5 px-4 text-slate-600">REST endpoints, input bounds, RBAC dependency injection</td>
              </tr>
              <tr>
                <td className="py-2.5 px-4 font-medium text-slate-900">Generative AI & Grounding</td>
                <td className="py-2.5 px-4 font-mono text-sky-900">google-genai · gemini-4-hydrogen</td>
                <td className="py-2.5 px-4 font-mono text-slate-700">app.py / server.ts</td>
                <td className="py-2.5 px-4 text-slate-600">Citation-grounded Q&A, structured JSON briefs, complaint drafting</td>
              </tr>
              <tr>
                <td className="py-2.5 px-4 font-medium text-slate-900">Hybrid Retrieval & Rerank</td>
                <td className="py-2.5 px-4 font-mono text-sky-900">rank-bm25, numpy, scikit-learn, qdrant-client</td>
                <td className="py-2.5 px-4 font-mono text-slate-700">python_backend/retrieval.py</td>
                <td className="py-2.5 px-4 text-slate-600">Pre-retrieval ACL/Date filters, BM25 + Vector RRF, Injection/PII guards</td>
              </tr>
              <tr>
                <td className="py-2.5 px-4 font-medium text-slate-900">Workflow Orchestration</td>
                <td className="py-2.5 px-4 font-mono text-sky-900">langgraph, langchain-core, difflib</td>
                <td className="py-2.5 px-4 font-mono text-slate-700">python_backend/workflows.py</td>
                <td className="py-2.5 px-4 text-slate-600">Deterministic complaint state machine, human approval gates, version diff</td>
              </tr>
              <tr>
                <td className="py-2.5 px-4 font-medium text-slate-900">Audit, Storage & Eval</td>
                <td className="py-2.5 px-4 font-mono text-sky-900">sqlalchemy, psycopg, sqlite3, mlflow, pytest</td>
                <td className="py-2.5 px-4 font-mono text-slate-700">audit_store.py / eval_harness.py</td>
                <td className="py-2.5 px-4 text-slate-600">SHA-256 hash-chained audit trail, MLflow metrics, 0% ACL leak tests</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Live Source Explorer */}
      <div className="bg-white border border-slate-200 rounded-lg grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
        <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-slate-200 divide-y divide-slate-200">
          <div className="px-4 py-3 bg-slate-50 text-xs font-semibold text-slate-700">
            python_backend/ Source Files
          </div>
          <div className="divide-y divide-slate-100 max-h-[480px] overflow-y-auto">
            {PYTHON_MODULES.map((m) => (
              <button
                key={m.file}
                type="button"
                onClick={() => setSelectedFile(m.file)}
                className={`w-full text-left px-4 py-3 transition-colors cursor-pointer ${
                  selectedFile === m.file ? "bg-sky-50" : "hover:bg-slate-50"
                }`}
              >
                <div className="text-xs font-mono font-semibold text-slate-900 flex items-center gap-1.5">
                  <FileCode2 className="w-3.5 h-3.5 text-sky-800 shrink-0" />
                  {m.file}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">{m.desc}</div>
              </button>
            ))}
          </div>
        </div>

        <div className="lg:col-span-8 flex flex-col">
          <div className="px-4 py-2.5 bg-slate-900 text-slate-200 flex items-center justify-between gap-2">
            <span className="text-xs font-mono">python_backend/{selectedFile}</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={copyCode}
                className="px-2.5 py-1 text-xs bg-slate-800 hover:bg-slate-700 rounded inline-flex items-center gap-1.5 cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? "Copied" : "Copy"}
              </button>
              <button
                type="button"
                onClick={downloadFile}
                className="px-2.5 py-1 text-xs bg-sky-800 hover:bg-sky-700 text-white rounded inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Download
              </button>
            </div>
          </div>
          <pre className="p-4 bg-slate-950 text-slate-100 text-xs overflow-auto max-h-[480px] leading-relaxed flex-1">
            {loading ? "Loading Python source..." : sourceCode}
          </pre>
        </div>
      </div>

      {/* Level 4 Final Acceptance Checklist */}
      <div className="bg-white border border-slate-200 rounded-lg">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">
            Level 4 Production Readiness & Final Acceptance Checklist
          </h3>
          <span className="text-xs font-mono text-slate-600 tabular-nums">
            {completedChecklist} / {checklist.length} verified
          </span>
        </div>
        <div className="divide-y divide-slate-200">
          {checklist.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onToggleChecklist(item.id, !item.checked)}
              className="w-full text-left px-5 py-3 hover:bg-slate-50 flex items-center justify-between gap-4 cursor-pointer"
            >
              <div className="flex items-center gap-3">
                {item.checked ? (
                  <CheckSquare className="w-4 h-4 text-emerald-700 shrink-0" />
                ) : (
                  <Square className="w-4 h-4 text-slate-400 shrink-0" />
                )}
                <span className={`text-xs ${item.checked ? "text-slate-900" : "text-slate-600"}`}>
                  {item.label}
                </span>
              </div>
              <span className="text-xs font-mono text-slate-400 shrink-0">{item.category}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

import React, { useCallback, useEffect, useState } from "react";
import {
  BookOpen,
  ClipboardCheck,
  Code2,
  Inbox,
  Menu,
  Play,
  Plus,
  Scale,
  X,
} from "lucide-react";
import type { BootstrapPayload, EvalRun } from "./types";
import KnowledgeView from "./components/KnowledgeView";
import ComplianceView from "./components/ComplianceView";
import ComplaintsView from "./components/ComplaintsView";
import EvalAuditView from "./components/EvalAuditView";
import PythonStackView from "./components/PythonStackView";

type TabId = "knowledge" | "compliance" | "complaints" | "eval" | "python";

const NAV_ITEMS: Array<{ id: TabId; label: string; subtitle: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: "knowledge", label: "Knowledge Assistant", subtitle: "Case 10 · Northstar", icon: BookOpen },
  { id: "compliance", label: "Compliance Intel", subtitle: "Case 11 · Meridian", icon: Scale },
  { id: "complaints", label: "Complaint Flow", subtitle: "Case 12 · Horizon", icon: Inbox },
  { id: "eval", label: "Eval & Audit", subtitle: "MLflow · Security Gates", icon: ClipboardCheck },
  { id: "python", label: "Python Stack", subtitle: "FastAPI · Modules", icon: Code2 },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>("knowledge");
  const [data, setData] = useState<BootstrapPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [complaintIntakeOpen, setComplaintIntakeOpen] = useState(false);
  const [quickEvalRunning, setQuickEvalRunning] = useState(false);

  const loadBootstrap = useCallback(async () => {
    try {
      const res = await fetch("/api/bootstrap");
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to initialize Python backend");
      setData(json);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Initialization error");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadBootstrap();
  }, [loadBootstrap]);

  const refreshApprovals = useCallback(async () => {
    const res = await fetch("/api/approvals");
    if (res.ok) {
      const approvals = await res.json();
      setData((prev) => (prev ? { ...prev, approvals } : prev));
    }
  }, []);

  const refreshAudit = useCallback(async () => {
    const res = await fetch("/api/audit");
    if (res.ok) {
      const audit_logs = await res.json();
      setData((prev) => (prev ? { ...prev, audit_logs } : prev));
    }
  }, []);

  const refreshComplaints = useCallback(async () => {
    const res = await fetch("/api/complaints");
    if (res.ok) {
      const complaints = await res.json();
      setData((prev) => (prev ? { ...prev, complaints } : prev));
    }
  }, []);

  const handleEvalComplete = useCallback(
    async (run: EvalRun) => {
      setData((prev) => (prev ? { ...prev, eval_runs: [run, ...prev.eval_runs] } : prev));
      await refreshAudit();
    },
    [refreshAudit]
  );

  const handleToggleChecklist = useCallback(async (id: string, checked: boolean) => {
    const res = await fetch("/api/checklist/toggle", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, checked }),
    });
    if (res.ok) {
      const checklist = await res.json();
      setData((prev) => (prev ? { ...prev, checklist } : prev));
    }
  }, []);

  async function handleTopAction() {
    if (activeTab === "complaints") {
      setComplaintIntakeOpen(true);
      return;
    }
    setActiveTab("eval");
    setQuickEvalRunning(true);
    try {
      const res = await fetch("/api/eval/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "hybrid" }),
      });
      const run = await res.json();
      if (res.ok) await handleEvalComplete(run);
    } finally {
      setQuickEvalRunning(false);
    }
  }

  const currentNav = NAV_ITEMS.find((n) => n.id === activeTab) || NAV_ITEMS[0];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Desktop Sidebar (256px) */}
      <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 bg-white border-r border-slate-200">
        <div className="h-16 px-6 flex items-center border-b border-slate-200">
          <span className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
            Meridian FDE
          </span>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full text-left px-3 py-2.5 rounded-md transition-colors flex items-center gap-3 cursor-pointer ${
                  active
                    ? "bg-sky-50 text-sky-950 font-semibold"
                    : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? "text-sky-900" : "text-slate-400"}`} />
                <div className="min-w-0">
                  <div className="text-sm leading-tight truncate">{item.label}</div>
                  <div className="text-[11px] text-slate-500 font-normal truncate mt-0.5">
                    {item.subtitle}
                  </div>
                </div>
              </button>
            );
          })}
        </nav>

        {data && (
          <div className="p-4 border-t border-slate-200 text-xs text-slate-500 space-y-1 font-mono tabular-nums">
            <div className="text-slate-700 font-medium">Python {data.python_version} Engine</div>
            <div>
              Corpus: {data.corpus_summary.total} docs · {data.complaints.length} cases
            </div>
            <div>Audit chain: {data.audit_logs.length} entries</div>
          </div>
        )}
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-900/40" onClick={() => setMobileNavOpen(false)} />
          <div className="relative z-50 w-64 bg-white border-r border-slate-200 flex flex-col">
            <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200">
              <span className="text-base font-bold text-slate-900">Meridian FDE</span>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="p-3 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileNavOpen(false);
                    }}
                    className={`w-full text-left px-3 py-2.5 rounded-md flex items-center gap-3 ${
                      active ? "bg-sky-50 text-sky-950 font-semibold" : "text-slate-600"
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="text-sm">{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Strict 3-Zone Top Bar */}
        <header className="h-16 bg-white border-b border-slate-200 px-6 flex items-center justify-between gap-8 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-1.5 -ml-1.5 text-slate-600 hover:text-slate-900"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-sm text-slate-500 truncate whitespace-nowrap">
              Enterprise AI Systems <span className="mx-1.5 text-slate-300">/</span>
              <span className="font-medium text-slate-900">{currentNav.label}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={handleTopAction}
              disabled={quickEvalRunning}
              className="h-9 px-4 bg-sky-900 hover:bg-sky-950 disabled:opacity-50 text-white text-xs font-medium rounded-md inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              {activeTab === "complaints" ? (
                <>
                  <Plus className="w-3.5 h-3.5" />
                  New Complaint
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5" />
                  {quickEvalRunning ? "Running Suite..." : "Run Eval Suite"}
                </>
              )}
            </button>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 p-6 lg:p-8 max-w-[1320px] w-full mx-auto">
          {loading ? (
            <div className="space-y-4">
              <div className="h-8 w-80 bg-slate-200 rounded animate-pulse" />
              <div className="h-44 bg-white border border-slate-200 rounded-lg animate-pulse" />
              <div className="h-64 bg-white border border-slate-200 rounded-lg animate-pulse" />
            </div>
          ) : error || !data ? (
            <div className="bg-red-50 border border-red-200 rounded-lg p-5 text-sm text-red-800 space-y-2">
              <div className="font-semibold">Unable to connect to Python backend</div>
              <div>{error || "Unknown initialization error"}</div>
              <button
                type="button"
                onClick={loadBootstrap}
                className="px-3.5 py-1.5 bg-red-700 text-white text-xs font-medium rounded-md cursor-pointer"
              >
                Retry Connection
              </button>
            </div>
          ) : (
            <>
              {activeTab === "knowledge" && (
                <KnowledgeView
                  personas={data.personas}
                  approvals={data.approvals}
                  onRefreshApprovals={refreshApprovals}
                  onRefreshAudit={refreshAudit}
                />
              )}
              {activeTab === "compliance" && (
                <ComplianceView
                  diffPairs={data.diff_pairs}
                  approvals={data.approvals}
                  onRefreshApprovals={refreshApprovals}
                  onRefreshAudit={refreshAudit}
                />
              )}
              {activeTab === "complaints" && (
                <ComplaintsView
                  complaints={data.complaints}
                  complaintStates={data.complaint_states}
                  allowedTransitions={data.allowed_transitions}
                  onRefreshComplaints={refreshComplaints}
                  onRefreshAudit={refreshAudit}
                  intakeOpen={complaintIntakeOpen}
                  onSetIntakeOpen={setComplaintIntakeOpen}
                />
              )}
              {activeTab === "eval" && (
                <EvalAuditView
                  evalRuns={data.eval_runs}
                  auditLogs={data.audit_logs}
                  onEvalComplete={handleEvalComplete}
                />
              )}
              {activeTab === "python" && (
                <PythonStackView
                  pythonVersion={data.python_version}
                  checklist={data.checklist}
                  onToggleChecklist={handleToggleChecklist}
                />
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}

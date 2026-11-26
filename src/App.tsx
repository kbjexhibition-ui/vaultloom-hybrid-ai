import React, { useEffect, useMemo, useState } from 'react';
import {
  ShieldCheck,
  Cpu,
  Cloud,
  Wifi,
  WifiOff,
  FileText,
  Lock,
  Unlock,
  ArrowRight,
  Sparkles,
  CheckCircle2,
  Activity,
  Eye,
  EyeOff,
  Plus,
  RefreshCw,
  X,
  Columns2,
  Layers,
  Trash2,
  Moon,
  Sun,
} from 'lucide-react';
import { SAMPLE_DOCS, type SampleDocument } from './data/sampleDocs';
import { redactSensitiveData, rehydrateText } from './lib/piiEngine';
import {
  detectOnDeviceCapability,
  hasLiveFirebaseConfig,
  runHybridInference,
  type HybridModeKey,
  type HybridRunOutput,
} from './lib/hybridAi';

const MODES: Array<{ key: HybridModeKey; label: string; hint: string }> = [
  { key: 'PREFER_ON_DEVICE', label: 'Prefer On-Device', hint: 'Gemini Nano first, Cloud fallback' },
  { key: 'ONLY_ON_DEVICE', label: 'Only On-Device', hint: 'Strict 0-byte local execution' },
  { key: 'PREFER_IN_CLOUD', label: 'Prefer In-Cloud', hint: 'Cloud Gemini 2.5, Nano offline fallback' },
  { key: 'ONLY_IN_CLOUD', label: 'Only In-Cloud', hint: 'Cloud synthesis on redacted text' },
];

interface DocAnalysisState {
  triageOut: HybridRunOutput | null;
  cloudOut: HybridRunOutput | null;
}

export default function App() {
  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      return localStorage.getItem('vaultloom_theme') === 'dark';
    } catch {
      return false;
    }
  });

  const [docs, setDocs] = useState<SampleDocument[]>(SAMPLE_DOCS);
  const [openTabIds, setOpenTabIds] = useState<string[]>([SAMPLE_DOCS[0].id, SAMPLE_DOCS[1].id]);
  const [activeDocId, setActiveDocId] = useState<string>(SAMPLE_DOCS[0].id);
  const [viewMode, setViewMode] = useState<'split' | 'original' | 'redacted'>('split');

  const [inferenceMode, setInferenceMode] = useState<HybridModeKey>('PREFER_ON_DEVICE');
  const [simulateOffline, setSimulateOffline] = useState<boolean>(false);
  const [nanoStatus, setNanoStatus] = useState<{ available: boolean; label: string }>({
    available: false,
    label: 'Checking Chrome Gemini Nano...',
  });

  const [analysisByDoc, setAnalysisByDoc] = useState<Record<string, DocAnalysisState>>({});
  const [rehydrateEnabled, setRehydrateEnabled] = useState<boolean>(true);
  const [loadingStage, setLoadingStage] = useState<'TRIAGE' | 'CLOUD' | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem('vaultloom_theme', isDark ? 'dark' : 'light');
    } catch {
      // ignore storage restrictions
    }
  }, [isDark]);

  const activeDoc = useMemo(
    () => docs.find((d) => d.id === activeDocId) ?? docs[0],
    [docs, activeDocId]
  );

  const currentAnalysis = analysisByDoc[activeDoc.id] ?? { triageOut: null, cloudOut: null };
  const triageOut = currentAnalysis.triageOut;
  const cloudOut = currentAnalysis.cloudOut;

  const redaction = useMemo(
    () => redactSensitiveData(activeDoc.content),
    [activeDoc.content]
  );

  useEffect(() => {
    detectOnDeviceCapability().then(setNanoStatus);
  }, []);

  const handleOpenDocTab = (id: string) => {
    setOpenTabIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
    setActiveDocId(id);
  };

  const handleCloseTab = (id: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setOpenTabIds((prev) => {
      if (prev.length <= 1) return prev;
      const next = prev.filter((tid) => tid !== id);
      if (activeDocId === id) {
        const closedIdx = prev.indexOf(id);
        const fallback = next[Math.max(0, closedIdx - 1)] ?? next[0];
        setActiveDocId(fallback);
      }
      return next;
    });
  };

  const handleCloseOtherTabs = () => setOpenTabIds([activeDoc.id]);
  const handleOpenAllTabs = () => setOpenTabIds(docs.map((d) => d.id));

  const handleUpdateContent = (val: string) => {
    setDocs((prev) =>
      prev.map((d) =>
        d.id === activeDoc.id ? { ...d, content: val, updatedAt: 'Edited just now' } : d
      )
    );
  };

  const handleAddNewDoc = () => {
    const newId = `custom-${Date.now()}`;
    const nextDoc: SampleDocument = {
      id: newId,
      title: `Confidential Memo #${docs.length + 1}`,
      category: 'Legal NDA',
      updatedAt: 'Just now',
      sensitivity: 'High',
      content:
        'Draft memo for Dr. Elena Rostova (elena.rostova@apexbiolabs.io, +1-415-890-4412) regarding $350,000 USD licensing terms with Apex BioLabs Inc.',
    };
    setDocs((prev) => [nextDoc, ...prev]);
    setOpenTabIds((prev) => [...prev, newId]);
    setActiveDocId(newId);
  };

  const handleRunOnDeviceTriage = async () => {
    const targetId = activeDoc.id;
    setLoadingStage('TRIAGE');
    try {
      const res = await runHybridInference({
        stage: 'ON_DEVICE_TRIAGE',
        mode: inferenceMode === 'ONLY_IN_CLOUD' ? 'PREFER_ON_DEVICE' : inferenceMode,
        prompt: `Classify and summarize key sensitivity points locally:\n\n${redaction.redactedText}`,
        simulateOffline,
        docTitle: activeDoc.category,
      });
      setAnalysisByDoc((prev) => ({
        ...prev,
        [targetId]: { ...(prev[targetId] ?? { triageOut: null, cloudOut: null }), triageOut: res },
      }));
    } finally {
      setLoadingStage(null);
    }
  };

  const handleRunCloudDeepAnalysis = async () => {
    const targetId = activeDoc.id;
    setLoadingStage('CLOUD');
    try {
      const cloudMode: HybridModeKey =
        inferenceMode === 'ONLY_ON_DEVICE' ? 'ONLY_ON_DEVICE' : 'PREFER_IN_CLOUD';
      const res = await runHybridInference({
        stage: 'CLOUD_DEEP_ANALYSIS',
        mode: cloudMode,
        prompt: `Perform deep risk analysis and redline suggestions on this redacted document:\n\n${redaction.redactedText}`,
        simulateOffline,
        docTitle: activeDoc.category,
      });
      setAnalysisByDoc((prev) => ({
        ...prev,
        [targetId]: { ...(prev[targetId] ?? { triageOut: null, cloudOut: null }), cloudOut: res },
      }));
    } finally {
      setLoadingStage(null);
    }
  };

  const displayedCloudText = useMemo(() => {
    if (!cloudOut) return '';
    return rehydrateEnabled
      ? rehydrateText(cloudOut.text, redaction.entities)
      : cloudOut.text;
  }, [cloudOut, rehydrateEnabled, redaction.entities]);

  const latestTelemetry = cloudOut?.telemetry ?? triageOut?.telemetry ?? null;
  const liveSdk = hasLiveFirebaseConfig();

  const renderRedactedPane = () => (
    <div className="h-full overflow-y-auto whitespace-pre-wrap rounded-xl border border-emerald-200/80 bg-emerald-50/30 p-5 font-mono text-[13px] leading-7 text-slate-800 dark:border-emerald-900/60 dark:bg-emerald-950/20 dark:text-slate-200">
      {redaction.redactedText.split(/(\[[A-Z_]+_\d+\])/g).map((part, i) =>
        /^\[[A-Z_]+_\d+\]$/.test(part) ? (
          <span
            key={i}
            className="mx-0.5 inline-block rounded bg-indigo-100 px-1.5 py-0.5 text-[12px] font-semibold text-indigo-800 dark:bg-indigo-500/25 dark:text-indigo-200"
          >
            {part}
          </span>
        ) : (
          <React.Fragment key={i}>{part}</React.Fragment>
        )
      )}
    </div>
  );

  return (
    <div className={isDark ? 'dark' : ''}>
      <div className="flex h-screen w-screen overflow-hidden bg-[#F8FAFC] text-[#0F172A] transition-colors duration-200 dark:bg-[#0B0F19] dark:text-slate-100">
        {/* =================================================================== */}
        {/* LEFT PANE: Document & Tab Control Sidebar                           */}
        {/* =================================================================== */}
        <aside className="flex w-[276px] shrink-0 flex-col border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-[#111623]">
          <div className="flex h-14 items-center justify-between border-b border-slate-200 px-4 dark:border-slate-800">
            <div className="flex items-center gap-2.5">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#0F172A] text-white dark:bg-indigo-500">
                <ShieldCheck className="h-4 w-4" />
              </div>
              <div>
                <div className="text-sm font-semibold tracking-tight text-slate-900 dark:text-white">
                  VaultLoom
                </div>
                <div className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                  Hybrid Privacy AI
                </div>
              </div>
            </div>
            <button
              onClick={handleAddNewDoc}
              title="New Confidential Tab"
              className="flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-3 py-4">
            <div className="mb-2 flex items-center justify-between px-2">
              <span className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                <Layers className="h-3 w-3" />
                Vault Tabs ({openTabIds.length}/{docs.length})
              </span>
              <div className="flex items-center gap-1">
                <button
                  onClick={handleOpenAllTabs}
                  title="Open all documents as tabs"
                  className="rounded px-1.5 py-0.5 text-[10px] font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                >
                  All
                </button>
                <button
                  onClick={handleCloseOtherTabs}
                  title="Keep only active tab"
                  className="flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-medium text-slate-500 hover:bg-slate-100 hover:text-rose-600 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-rose-400"
                >
                  <Trash2 className="h-2.5 w-2.5" />
                  Tidy
                </button>
              </div>
            </div>

            <div className="space-y-1">
              {docs.map((doc) => {
                const active = doc.id === activeDoc.id;
                const isOpen = openTabIds.includes(doc.id);
                const hasResult = Boolean(
                  analysisByDoc[doc.id]?.triageOut || analysisByDoc[doc.id]?.cloudOut
                );
                return (
                  <div
                    key={doc.id}
                    onClick={() => handleOpenDocTab(doc.id)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => e.key === 'Enter' && handleOpenDocTab(doc.id)}
                    className={`group flex w-full cursor-pointer flex-col rounded-lg px-2.5 py-2.5 text-left transition ${
                      active
                        ? 'bg-slate-100 text-slate-900 ring-1 ring-slate-200 dark:bg-slate-800/90 dark:text-white dark:ring-slate-700'
                        : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/40 dark:hover:text-slate-100'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                            active
                              ? 'bg-indigo-600 dark:bg-indigo-400'
                              : isOpen
                                ? 'bg-emerald-500'
                                : 'bg-slate-300 dark:bg-slate-600'
                          }`}
                          title={active ? 'Active Tab' : isOpen ? 'Open in Tab' : 'Closed'}
                        />
                        <FileText
                          className={`h-3.5 w-3.5 shrink-0 ${
                            active ? 'text-slate-900 dark:text-white' : 'text-slate-400 dark:text-slate-500'
                          }`}
                        />
                        <span className="truncate text-xs font-semibold">{doc.title}</span>
                      </div>
                      {isOpen && openTabIds.length > 1 && (
                        <button
                          onClick={(e) => handleCloseTab(doc.id, e)}
                          title="Close tab"
                          className="rounded p-0.5 text-slate-400 opacity-0 transition hover:bg-slate-200 hover:text-slate-800 group-hover:opacity-100 dark:hover:bg-slate-700 dark:hover:text-white"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                    <div className="mt-1.5 flex items-center justify-between pl-5 text-[11px] text-slate-500 dark:text-slate-400">
                      <span>{doc.category}</span>
                      <div className="flex items-center gap-1">
                        {hasResult && (
                          <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
                            Analyzed
                          </span>
                        )}
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                            doc.sensitivity === 'Critical'
                              ? 'bg-amber-50 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300'
                              : 'bg-slate-200/70 text-slate-600 dark:bg-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {doc.sensitivity}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Local Token Vault Preview */}
            <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-[#0D111C]">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                  Local PII Vault
                </span>
                <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300">
                  {redaction.entities.length} masked
                </span>
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                Tokens stay strictly in local RAM. Cloud never sees original identifiers.
              </p>
              <div className="mt-2.5 max-h-48 space-y-1.5 overflow-y-auto pr-1">
                {redaction.entities.map((ent) => (
                  <div
                    key={ent.token}
                    className="flex items-center justify-between rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] dark:border-slate-800 dark:bg-[#151B2B]"
                  >
                    <span className="font-mono font-semibold text-indigo-700 dark:text-indigo-300">
                      {ent.token}
                    </span>
                    <span
                      className="max-w-[115px] truncate text-slate-500 dark:text-slate-400"
                      title={ent.original}
                    >
                      {ent.original}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Bottom Runtime Status */}
          <div className="border-t border-slate-200 bg-slate-50/70 p-3 text-[11px] dark:border-slate-800 dark:bg-[#0E1320]">
            <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
              <span className="flex items-center gap-1.5 font-medium">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                App Check
              </span>
              <span className="font-mono text-[10px] text-emerald-700 dark:text-emerald-400">
                {liveSdk ? 'LIVE' : 'DEBUG READY'}
              </span>
            </div>
            <div className="mt-1.5 flex items-center justify-between text-slate-500 dark:text-slate-400">
              <span className="truncate">{nanoStatus.label}</span>
            </div>
          </div>
        </aside>

        {/* =================================================================== */}
        {/* CENTER PANE: Multi-Tab Bar + Full-Width Split Document Workspace    */}
        {/* =================================================================== */}
        <main className="flex min-w-0 flex-1 flex-col bg-[#F8FAFC] dark:bg-[#0B0F19]">
          {/* Top Control Bar */}
          <header className="flex h-14 shrink-0 items-center justify-between border-b border-slate-200 bg-white px-5 dark:border-slate-800 dark:bg-[#111623]">
            <div className="flex min-w-0 items-center gap-3">
              <h1 className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                {activeDoc.title}
              </h1>
              <span className="shrink-0 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                {activeDoc.updatedAt}
              </span>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 dark:border-slate-700 dark:bg-[#161D2E]">
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  InferenceMode:
                </span>
                <select
                  value={inferenceMode}
                  onChange={(e) => setInferenceMode(e.target.value as HybridModeKey)}
                  className="bg-transparent text-xs font-semibold text-slate-900 outline-none dark:bg-[#161D2E] dark:text-slate-100"
                >
                  {MODES.map((m) => (
                    <option key={m.key} value={m.key}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>

              <button
                onClick={() => setSimulateOffline((v) => !v)}
                className={`flex items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                  simulateOffline
                    ? 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#161D2E] dark:text-slate-200 dark:hover:bg-slate-800'
                }`}
              >
                {simulateOffline ? (
                  <>
                    <WifiOff className="h-3.5 w-3.5" />
                    Offline Fallback Test
                  </>
                ) : (
                  <>
                    <Wifi className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    Online Hybrid
                  </>
                )}
              </button>

              {/* Light / Dark Theme Switcher */}
              <button
                onClick={() => setIsDark((d) => !d)}
                title={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
                className="flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-[#161D2E] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {isDark ? (
                  <>
                    <Sun className="h-3.5 w-3.5 text-amber-400" />
                    Light
                  </>
                ) : (
                  <>
                    <Moon className="h-3.5 w-3.5 text-indigo-600" />
                    Dark
                  </>
                )}
              </button>
            </div>
          </header>

          {/* Multi-Tab Strip */}
          <div className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-slate-200 bg-slate-100/80 px-4 pt-2 dark:border-slate-800 dark:bg-[#0D111C]">
            {openTabIds.map((tid) => {
              const tabDoc = docs.find((d) => d.id === tid);
              if (!tabDoc) return null;
              const isActive = tid === activeDoc.id;
              return (
                <div
                  key={tid}
                  onClick={() => setActiveDocId(tid)}
                  role="tab"
                  aria-selected={isActive}
                  className={`group flex max-w-[230px] cursor-pointer items-center gap-2 rounded-t-lg border border-b-0 px-3 py-2 text-xs font-medium transition ${
                    isActive
                      ? 'border-slate-200 bg-white text-slate-900 shadow-2xs dark:border-slate-800 dark:bg-[#111623] dark:text-white'
                      : 'border-transparent bg-transparent text-slate-500 hover:bg-slate-200/60 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800/60 dark:hover:text-slate-200'
                  }`}
                >
                  <FileText className="h-3.5 w-3.5 shrink-0 text-slate-400 dark:text-slate-500" />
                  <span className="truncate">{tabDoc.title}</span>
                  {openTabIds.length > 1 && (
                    <button
                      onClick={(e) => handleCloseTab(tid, e)}
                      title="Close tab"
                      className="ml-0.5 rounded p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-800 dark:hover:bg-slate-700 dark:hover:text-white"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </div>
              );
            })}
            <button
              onClick={handleAddNewDoc}
              title="New Tab"
              className="mb-1 ml-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-500 transition hover:bg-slate-200 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Full-Width Document Card Area */}
          <div className="flex min-h-0 flex-1 flex-col p-4">
            <div className="flex min-h-0 flex-1 flex-col rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-[#111623]">
              {/* Document Sub-Toolbar */}
              <div className="flex shrink-0 items-center justify-between border-b border-slate-100 px-5 py-2.5 dark:border-slate-800">
                <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-xs font-medium dark:bg-[#0B0F19]">
                  <button
                    onClick={() => setViewMode('split')}
                    className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 transition ${
                      viewMode === 'split'
                        ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-800 dark:text-white'
                        : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    <Columns2 className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                    Split View (Original + Redacted)
                  </button>
                  <button
                    onClick={() => setViewMode('original')}
                    className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 transition ${
                      viewMode === 'original'
                        ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-800 dark:text-white'
                        : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    <Unlock className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                    Original Only
                  </button>
                  <button
                    onClick={() => setViewMode('redacted')}
                    className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 transition ${
                      viewMode === 'redacted'
                        ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-800 dark:text-white'
                        : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    <Lock className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    Redacted Only
                  </button>
                </div>

                <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-mono text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                    {redaction.entities.length} PII entities · {redaction.bytesProtected} B shielded locally
                  </span>
                </div>
              </div>

              {/* Editor / Split Comparison Canvas */}
              <div className="min-h-0 flex-1 overflow-hidden p-5">
                {viewMode === 'split' ? (
                  <div className="grid h-full grid-cols-2 gap-4">
                    <div className="flex min-h-0 flex-col">
                      <div className="mb-2 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                        <span className="flex items-center gap-1.5">
                          <Unlock className="h-3 w-3 text-amber-600 dark:text-amber-400" />
                          Original Input (Local Browser Only)
                        </span>
                        <span className="font-mono font-normal normal-case text-slate-400 dark:text-slate-500">
                          Editable
                        </span>
                      </div>
                      <textarea
                        value={activeDoc.content}
                        onChange={(e) => handleUpdateContent(e.target.value)}
                        spellCheck={false}
                        className="h-full w-full resize-none rounded-xl border border-slate-200 bg-slate-50/40 p-5 text-[14px] leading-7 text-slate-800 outline-none focus:border-slate-400 focus:bg-white dark:border-slate-800 dark:bg-[#0D111C] dark:text-slate-200 dark:focus:border-indigo-500/70 dark:focus:bg-[#0E1320]"
                        placeholder="Paste any confidential legal, medical, or financial document here..."
                      />
                    </div>
                    <div className="flex min-h-0 flex-col">
                      <div className="mb-2 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                        <span className="flex items-center gap-1.5">
                          <Lock className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                          Redacted Cloud-Safe Payload (Live Sync)
                        </span>
                        <span className="font-mono font-normal normal-case text-emerald-600 dark:text-emerald-400">
                          0 B raw PII
                        </span>
                      </div>
                      {renderRedactedPane()}
                    </div>
                  </div>
                ) : viewMode === 'original' ? (
                  <textarea
                    value={activeDoc.content}
                    onChange={(e) => handleUpdateContent(e.target.value)}
                    spellCheck={false}
                    className="h-full w-full resize-none rounded-xl border border-slate-200 bg-slate-50/40 p-6 text-[14px] leading-7 text-slate-800 outline-none focus:border-slate-400 focus:bg-white dark:border-slate-800 dark:bg-[#0D111C] dark:text-slate-200 dark:focus:border-indigo-500/70 dark:focus:bg-[#0E1320]"
                    placeholder="Paste any confidential legal, medical, or financial document here..."
                  />
                ) : (
                  renderRedactedPane()
                )}
              </div>

              {/* Bottom Action Bar */}
              <div className="flex shrink-0 items-center justify-between gap-4 rounded-b-2xl border-t border-slate-100 bg-slate-50/60 px-5 py-3.5 dark:border-slate-800 dark:bg-[#0E1320]">
                <div className="truncate text-xs text-slate-500 dark:text-slate-400">
                  Step 1 runs locally via{' '}
                  <span className="font-semibold text-slate-700 dark:text-slate-200">Gemini Nano</span>.
                  Step 2 sends only tokenized text to Cloud Gemini.
                </div>
                <div className="flex shrink-0 items-center gap-2.5">
                  <button
                    onClick={handleRunOnDeviceTriage}
                    disabled={loadingStage !== null}
                    className="flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-900 transition hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-[#161D2E] dark:text-slate-100 dark:hover:bg-slate-800"
                  >
                    {loadingStage === 'TRIAGE' ? (
                      <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Cpu className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    )}
                    1. On-Device Shield &amp; Triage
                  </button>
                  <button
                    onClick={handleRunCloudDeepAnalysis}
                    disabled={loadingStage !== null}
                    className="flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50 dark:bg-indigo-600 dark:hover:bg-indigo-500"
                  >
                    {loadingStage === 'CLOUD' ? (
                      <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Cloud className="h-3.5 w-3.5 text-sky-300 dark:text-indigo-200" />
                    )}
                    2. Cloud Deep Analysis
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </main>

        {/* =================================================================== */}
        {/* RIGHT PANE: Hybrid Inference Inspector & Telemetry Panel            */}
        {/* =================================================================== */}
        <aside className="flex w-[400px] shrink-0 flex-col border-l border-slate-200 bg-white dark:border-slate-800 dark:bg-[#111623]">
          <div className="flex h-14 items-center justify-between border-b border-slate-200 px-5 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
              <span className="text-sm font-semibold text-slate-900 dark:text-white">
                Hybrid AI Inspector
              </span>
            </div>
            {latestTelemetry && (
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold ${
                  latestTelemetry.inferenceSource === 'ON_DEVICE'
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300'
                    : 'bg-sky-100 text-sky-800 dark:bg-sky-500/20 dark:text-sky-300'
                }`}
              >
                {latestTelemetry.inferenceSource === 'ON_DEVICE' ? (
                  <Cpu className="h-3 w-3" />
                ) : (
                  <Cloud className="h-3 w-3" />
                )}
                {latestTelemetry.inferenceSource}
              </span>
            )}
          </div>

          {/* Live Telemetry Strip */}
          <div className="grid grid-cols-3 gap-2 border-b border-slate-100 bg-slate-50/80 px-4 py-3 dark:border-slate-800 dark:bg-[#0D111C]">
            <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 dark:border-slate-800 dark:bg-[#151B2B]">
              <div className="text-[10px] font-medium text-slate-400 dark:text-slate-500">SOURCE</div>
              <div className="mt-0.5 font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                {latestTelemetry ? latestTelemetry.inferenceSource : 'IDLE'}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 dark:border-slate-800 dark:bg-[#151B2B]">
              <div className="text-[10px] font-medium text-slate-400 dark:text-slate-500">LATENCY</div>
              <div className="mt-0.5 font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                {latestTelemetry ? `${latestTelemetry.latencyMs} ms` : '—'}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 dark:border-slate-800 dark:bg-[#151B2B]">
              <div className="text-[10px] font-medium text-slate-400 dark:text-slate-500">PII SENT</div>
              <div className="mt-0.5 font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                0 Bytes
              </div>
            </div>
          </div>

          {/* Output Cards */}
          <div className="flex-1 space-y-4 overflow-y-auto p-4">
            <section className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#151B2B]">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white">
                  <Cpu className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  Stage 1 · On-Device Triage
                </span>
                {triageOut && (
                  <span className="font-mono text-[10px] text-emerald-700 dark:text-emerald-400">
                    {triageOut.telemetry.networkBytesSent} B net
                  </span>
                )}
              </div>
              {triageOut ? (
                <div className="mt-2.5 whitespace-pre-wrap text-xs leading-6 text-slate-700 dark:text-slate-300">
                  {triageOut.text}
                </div>
              ) : (
                <p className="mt-2 text-xs leading-relaxed text-slate-400 dark:text-slate-500">
                  Click &ldquo;1. On-Device Shield &amp; Triage&rdquo; to classify sensitivity locally with zero network transfer.
                </p>
              )}
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#151B2B]">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white">
                  <Cloud className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                  Stage 2 · Cloud Synthesis &amp; Re-hydration
                </span>
                {cloudOut && (
                  <button
                    onClick={() => setRehydrateEnabled((v) => !v)}
                    className="flex items-center gap-1 rounded-md border border-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    {rehydrateEnabled ? (
                      <>
                        <Eye className="h-3 w-3 text-indigo-600 dark:text-indigo-400" />
                        Re-hydrated
                      </>
                    ) : (
                      <>
                        <EyeOff className="h-3 w-3 text-slate-500 dark:text-slate-400" />
                        Raw Tokens
                      </>
                    )}
                  </button>
                )}
              </div>
              {cloudOut ? (
                <div className="mt-2.5 whitespace-pre-wrap text-xs leading-6 text-slate-700 dark:text-slate-300">
                  {displayedCloudText}
                </div>
              ) : (
                <p className="mt-2 text-xs leading-relaxed text-slate-400 dark:text-slate-500">
                  Approve Step 2 to send only the redacted payload to Firebase AI Logic Cloud Gemini, then re-hydrate names locally.
                </p>
              )}
            </section>

            {latestTelemetry?.fallbackReason && (
              <div className="flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-[11px] text-slate-600 dark:border-slate-800 dark:bg-[#0D111C] dark:text-slate-400">
                <Activity className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500" />
                <span>{latestTelemetry.fallbackReason}</span>
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}

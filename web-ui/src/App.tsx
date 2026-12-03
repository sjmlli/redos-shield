import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { analyze_regex, run_dfa_matcher, trace_dfa_execution } from './wasm-pkg/redos_shield_core';
import type {
  AnalysisReport,
  BacktrackStep,
  DfaTraceResult,
  MatcherBenchmarkResult,
} from './types/analyzer';
import { Header, type AppTab } from './components/Header';
import { Footer } from './components/Footer';
import { RegexEditor } from './components/RegexEditor';
import { VulnerabilityCard } from './components/VulnerabilityCard';
import { ExploitBuilder } from './components/ExploitBuilder';
import { EngineMatrixCard } from './components/EngineMatrixCard';
import { AiAdvisorCard } from './components/AiAdvisorCard';

const AutomataGraph = lazy(() =>
  import('./components/AutomataGraph').then((m) => ({ default: m.AutomataGraph }))
);
const BenchmarkPanel = lazy(() =>
  import('./components/BenchmarkPanel').then((m) => ({ default: m.BenchmarkPanel }))
);
const LiveSandboxPanel = lazy(() =>
  import('./components/LiveSandboxPanel').then((m) => ({ default: m.LiveSandboxPanel }))
);
const BacktrackDebuggerPanel = lazy(() =>
  import('./components/BacktrackDebuggerPanel').then((m) => ({ default: m.BacktrackDebuggerPanel }))
);
const EquivalenceTab = lazy(() =>
  import('./components/EquivalenceTab').then((m) => ({ default: m.EquivalenceTab }))
);
const ScannerTab = lazy(() =>
  import('./components/ScannerTab').then((m) => ({ default: m.ScannerTab }))
);

const ChunkFallback = () => (
  <div className="border border-[var(--border-strong)] bg-[var(--bg-surface)] p-6 font-mono text-xs text-[var(--text-muted)]">
    LOADING MODULE...
  </div>
);

export function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('analyzer');

  const [pattern, setPattern] = useState<string>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('q') ?? '^(a+)+$';
  });

  const [flags, setFlags] = useState<string>('');
  const [repeatCount, setRepeatCount] = useState<number>(35);
  const [sandboxInput, setSandboxInput] = useState<string>('aaaa');
  const [traceEnabled, setTraceEnabled] = useState<boolean>(false);
  const [activeBacktrackStep, setActiveBacktrackStep] = useState<BacktrackStep | null>(null);

  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const saved = localStorage.getItem('redos-shield-theme');
    return saved === 'dark' ? 'dark' : 'light';
  });

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    localStorage.setItem('redos-shield-theme', theme);
  }, [theme]);

  useEffect(() => {
    const url = new URL(window.location.href);
    if (pattern) {
      url.searchParams.set('q', pattern);
    } else {
      url.searchParams.delete('q');
    }
    window.history.replaceState({}, '', url.toString());
  }, [pattern]);

  const effectivePattern = useMemo(() => {
    if (!flags || !pattern) return pattern;
    if (pattern.startsWith('^')) return `^(?${flags})${pattern.slice(1)}`;
    return `(?${flags})${pattern}`;
  }, [pattern, flags]);

  const report: AnalysisReport = useMemo(() => {
    return analyze_regex(effectivePattern) as AnalysisReport;
  }, [effectivePattern]);

  const dfaTrace: DfaTraceResult | null = useMemo(() => {
    if (!report.is_valid_syntax || !traceEnabled) return null;
    return trace_dfa_execution(effectivePattern, sandboxInput) as DfaTraceResult;
  }, [pattern, sandboxInput, report.is_valid_syntax, traceEnabled]);

  const handleRunDfaMatcher = (pat: string, input: string): MatcherBenchmarkResult => {
    return run_dfa_matcher(pat, input) as MatcherBenchmarkResult;
  };

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex flex-col">
      <Header
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        theme={theme}
        onToggleTheme={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
      />

      {activeTab === 'analyzer' && (
        <main className="flex-1 max-w-[1440px] w-full mx-auto px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5 space-y-4">
            <RegexEditor
              pattern={pattern}
              onChange={setPattern}
              isValidSyntax={report.is_valid_syntax}
              errorMessage={report.error_message}
              flags={flags}
              onToggleFlag={(fl) =>
                setFlags((prev) => (prev.includes(fl) ? prev.replace(fl, '') : prev + fl))
              }
            />

            {report.is_valid_syntax && (
              <>
                <VulnerabilityCard pattern={pattern} report={report} />

                <ExploitBuilder
                  pattern={pattern}
                  report={report}
                  repeatCount={repeatCount}
                  onRepeatCountChange={setRepeatCount}
                  onApplySanitized={(fixed) => setPattern(fixed)}
                />

                {report.valid_samples && report.valid_samples.length > 0 && (
                  <section className="bg-[var(--bg-surface)] border border-[var(--border-strong)]">
                    <div className="border-b border-[var(--border-strong)] px-4 py-2 bg-[var(--bg-subtle)] flex items-center justify-between">
                      <span className="text-[11px] font-mono font-semibold uppercase tracking-wider text-[var(--text-primary)]">
                        POSITIVE TEST WITNESSES (VALID MATCH SAMPLES)
                      </span>
                      <span className="text-[10px] font-mono text-[var(--text-muted)]">DFA BFS</span>
                    </div>
                    <div className="p-3 flex flex-wrap gap-1.5 font-mono text-xs">
                      {report.valid_samples.map((sample, i) => (
                        <button
                          key={i}
                          onClick={() => {
                            setSandboxInput(sample);
                            setActiveBacktrackStep(null);
                            setTraceEnabled(true);
                            setActiveTab('sandbox');
                          }}
                          title="Click to trace this valid string in Sandbox"
                          className="px-2 py-1 border border-[var(--border-strong)] bg-[var(--bg-inset)] hover:bg-[var(--bg-subtle)] text-[#065F46] dark:text-[#6EE7B7] cursor-pointer"
                        >
                          {sample === '' ? 'ε (empty)' : JSON.stringify(sample)}
                        </button>
                      ))}
                    </div>
                  </section>
                )}

                <AiAdvisorCard pattern={pattern} report={report} onApplyPattern={setPattern} />

                <EngineMatrixCard pattern={pattern} report={report} />
              </>
            )}
          </div>

          <div className="lg:col-span-7 sticky top-6">
            <Suspense fallback={<ChunkFallback />}>
              <AutomataGraph
                nfaNodes={report.nfa_nodes}
                nfaEdges={report.nfa_edges}
                dfaNodes={report.dfa_nodes}
                dfaEdges={report.dfa_edges}
                productNodes={report.product_nodes}
                productEdges={report.product_edges}
                theme={theme}
                dfaTrace={null}
                traceEnabled={false}
                activeBacktrackStep={null}
              />
            </Suspense>
          </div>
        </main>
      )}

      {activeTab === 'sandbox' && (
        <main className="flex-1 max-w-[1440px] w-full mx-auto px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5 space-y-4">
            <RegexEditor
              pattern={pattern}
              onChange={setPattern}
              isValidSyntax={report.is_valid_syntax}
              errorMessage={report.error_message}
              flags={flags}
              onToggleFlag={(fl) =>
                setFlags((prev) => (prev.includes(fl) ? prev.replace(fl, '') : prev + fl))
              }
            />

            {report.is_valid_syntax && (
              <Suspense fallback={<ChunkFallback />}>
                <LiveSandboxPanel
                  testInput={sandboxInput}
                  onTestInputChange={(val) => {
                    setSandboxInput(val);
                    setActiveBacktrackStep(null);
                    setTraceEnabled(true);
                  }}
                  trace={dfaTrace}
                  isActive={traceEnabled}
                  onToggleActive={(active) => {
                    if (active) {
                      setActiveBacktrackStep(null);
                    }
                    setTraceEnabled(active);
                  }}
                  exploitSample={report.risk_level !== 'Safe' ? report.full_exploit_string : undefined}
                />

                <BacktrackDebuggerPanel
                  pattern={pattern}
                  report={report}
                  externalDeactivate={traceEnabled}
                  onActiveStepChange={(step) => {
                    setActiveBacktrackStep(step);
                    if (step) setTraceEnabled(false);
                  }}
                />

                <BenchmarkPanel
                  pattern={pattern}
                  report={report}
                  repeatCount={repeatCount}
                  runDfaMatcher={handleRunDfaMatcher}
                />
              </Suspense>
            )}
          </div>

          <div className="lg:col-span-7 sticky top-6">
            <Suspense fallback={<ChunkFallback />}>
              <AutomataGraph
                nfaNodes={report.nfa_nodes}
                nfaEdges={report.nfa_edges}
                dfaNodes={report.dfa_nodes}
                dfaEdges={report.dfa_edges}
                productNodes={report.product_nodes}
                productEdges={report.product_edges}
                theme={theme}
                dfaTrace={dfaTrace}
                traceEnabled={traceEnabled}
                activeBacktrackStep={activeBacktrackStep}
              />
            </Suspense>
          </div>
        </main>
      )}

      {activeTab === 'equivalence' && (
        <div className="flex-1">
          <Suspense fallback={<div className="max-w-[1440px] mx-auto px-6 py-6"><ChunkFallback /></div>}>
            <EquivalenceTab
              initialPattern={pattern}
              sanitizedPattern={report.sanitized_regex}
              onLoadIntoAnalyzer={(pat) => {
                setPattern(pat);
                setActiveTab('analyzer');
              }}
            />
          </Suspense>
        </div>
      )}

      {activeTab === 'scanner' && (
        <div className="flex-1">
          <Suspense fallback={<div className="max-w-[1440px] mx-auto px-6 py-6"><ChunkFallback /></div>}>
            <ScannerTab
              onSelectPattern={(pat) => {
                setPattern(pat);
                setActiveTab('analyzer');
              }}
            />
          </Suspense>
        </div>
      )}

      <Footer
        isValidSyntax={report.is_valid_syntax}
        riskLevel={report.risk_level}
        nfaStates={report.nfa_nodes.length}
        dfaStates={report.dfa_nodes.length}
      />
    </div>
  );
}

export default App;

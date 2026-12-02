import React, { useState } from 'react';
import type { AnalysisReport } from '../types/analyzer';

interface AiAdvisorCardProps {
  pattern: string;
  report: AnalysisReport;
  onApplyPattern: (pat: string) => void;
}

type Provider = 'local-heuristic' | 'gemini' | 'ollama';

export const AiAdvisorCard: React.FC<AiAdvisorCardProps> = ({
  pattern,
  report,
  onApplyPattern,
}) => {
  const [provider, setProvider] = useState<Provider>('local-heuristic');
  const [apiKey, setApiKey] = useState<string>(() => localStorage.getItem('redos-shield-gemini-key') ?? '');
  const [ollamaUrl, setOllamaUrl] = useState<string>('http://localhost:11434');
  const [ollamaModel, setOllamaModel] = useState<string>('llama3.2');
  const [showSettings, setShowSettings] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(false);
  const [aiResponse, setAiResponse] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const buildLocalSummary = () => {
    if (report.risk_level === 'Safe') {
      return [
        `• Automata Verdict: The expression /${pattern}/ compiles into a product automaton M² with no ambiguous cycles.`,
        `• Runtime Behavior: Every character advances the DFA deterministically in O(1) per symbol, yielding guaranteed O(n) linear execution across V8, Python, Rust, and Go.`,
        `• Recommendation: No structural rewrite needed.`,
      ].join('\n');
    }

    const fix = report.sanitized_regex ?? 'Use atomic groups (?>...) or possessive quantifiers (*+, ++) to prevent backtracking.';
    return [
      `• Root Cause (${report.complexity_notation}): Multiple overlapping paths in the ε-free NFA consume the exact same prefix ("${report.exploit_pump || 'a'}"), causing the backtracking VM to explore ${report.risk_level === 'Exponential' ? '2^n' : `n^${report.polynomial_degree}`} redundant branches when matching fails near "${report.exploit_suffix || '!'}".`,
      `• Deterministic Fix: Replace the ambiguous repetition with its minimized DFA equivalent: ${fix}`,
      `• Defense-in-Depth: If your runtime supports non-backtracking engines (such as Rust's regex crate or Google RE2), prefer them for untrusted user inputs.`,
    ].join('\n');
  };

  const handleAskAi = async () => {
    setErrorMsg(null);
    if (provider === 'local-heuristic') {
      setAiResponse(buildLocalSummary());
      return;
    }

    setLoading(true);
    const prompt = [
      `You are a formal automata and application security expert.`,
      `Analyze this regular expression: /${pattern}/`,
      `Static analysis result from Rust M² Product Automaton: Risk=${report.risk_level}, Complexity=${report.complexity_notation}, Deterministic Rewrite=${report.sanitized_regex ?? 'N/A'}, Witness Pump=${JSON.stringify(report.exploit_pump)}.`,
      `Provide a concise 3-bullet explanation: (1) Why catastrophic backtracking occurs here, (2) A clean human-readable refactored regex, and (3) Runtime mitigation advice.`,
    ].join('\n');

    try {
      if (provider === 'gemini') {
        if (!apiKey.trim()) {
          throw new Error('Please enter a Gemini API Key in Settings first.');
        }
        localStorage.setItem('redos-shield-gemini-key', apiKey.trim());
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(apiKey.trim())}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ parts: [{ text: prompt }] }],
            }),
          }
        );
        if (!res.ok) {
          throw new Error(`Gemini API HTTP ${res.status}: ${await res.text()}`);
        }
        const data = await res.json();
        const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
        setAiResponse(text || 'No response returned by Gemini.');
      } else if (provider === 'ollama') {
        const res = await fetch(`${ollamaUrl.replace(/\/$/, '')}/api/generate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: ollamaModel,
            prompt,
            stream: false,
          }),
        });
        if (!res.ok) {
          throw new Error(`Ollama HTTP ${res.status}`);
        }
        const data = await res.json();
        setAiResponse(data?.response || 'No response returned by Ollama.');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="bg-[var(--bg-surface)] border border-[var(--border-strong)]" dir="ltr">
      <div className="border-b border-[var(--border-strong)] px-4 py-2 bg-[var(--bg-subtle)] flex items-center justify-between">
        <span className="text-[11px] font-mono font-semibold uppercase tracking-wider text-[var(--text-primary)]">
          AI SECURITY ADVISOR &amp; REMEDIATION EXPLAINER
        </span>
        <button
          onClick={() => setShowSettings((s) => !s)}
          className="text-[10px] font-mono underline text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
        >
          {showSettings ? 'HIDE SETTINGS' : 'LLM SETTINGS'}
        </button>
      </div>

      <div className="p-4 space-y-3 font-mono text-xs">
        {showSettings && (
          <div className="p-3 border border-[var(--border-strong)] bg-[var(--bg-inset)] space-y-2.5">
            <div className="flex flex-wrap gap-2">
              {(['local-heuristic', 'gemini', 'ollama'] as Provider[]).map((p) => (
                <button
                  key={p}
                  onClick={() => setProvider(p)}
                  className={`px-2 py-1 text-[11px] border border-[var(--border-strong)] cursor-pointer ${
                    provider === p
                      ? 'bg-[var(--accent-inv-bg)] text-[var(--accent-inv-fg)] font-bold'
                      : 'bg-[var(--bg-surface)] text-[var(--text-primary)]'
                  }`}
                >
                  {p === 'local-heuristic'
                    ? 'OFFLINE ENGINE (FREE)'
                    : p === 'gemini'
                    ? 'GEMINI API'
                    : 'LOCAL OLLAMA'}
                </button>
              ))}
            </div>

            {provider === 'gemini' && (
              <input
                type="password"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder="Paste your Gemini API Key (stored locally in browser)..."
                className="w-full px-2.5 py-1.5 text-xs bg-[var(--bg-surface)] border border-[var(--border-strong)] focus:outline-none"
              />
            )}

            {provider === 'ollama' && (
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={ollamaUrl}
                  onChange={(e) => setOllamaUrl(e.target.value)}
                  placeholder="http://localhost:11434"
                  className="px-2.5 py-1.5 text-xs bg-[var(--bg-surface)] border border-[var(--border-strong)] focus:outline-none"
                />
                <input
                  type="text"
                  value={ollamaModel}
                  onChange={(e) => setOllamaModel(e.target.value)}
                  placeholder="llama3.2"
                  className="px-2.5 py-1.5 text-xs bg-[var(--bg-surface)] border border-[var(--border-strong)] focus:outline-none"
                />
              </div>
            )}
          </div>
        )}

        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] text-[var(--text-muted)]">
            Provider: <strong className="text-[var(--text-primary)]">{provider.toUpperCase()}</strong>
          </span>
          <div className="flex items-center gap-2">
            {report.sanitized_regex && report.risk_level !== 'Safe' && (
              <button
                onClick={() => onApplyPattern(report.sanitized_regex!)}
                className="px-2.5 py-1 text-[11px] border border-[var(--border-strong)] bg-[var(--bg-subtle)] hover:bg-[var(--bg-inset)] cursor-pointer"
              >
                APPLY SAFE REWRITE
              </button>
            )}
            <button
              onClick={handleAskAi}
              disabled={loading}
              className="px-3 py-1 text-[11px] font-bold border border-[var(--border-strong)] bg-[var(--accent-inv-bg)] text-[var(--accent-inv-fg)] cursor-pointer disabled:opacity-50"
            >
              {loading ? 'ANALYZING...' : 'EXPLAIN & REMEDIATE'}
            </button>
          </div>
        </div>

        {errorMsg && (
          <div className="p-2.5 border border-[#DC2626] bg-[#FEF2F2] dark:bg-[#7F1D1D]/40 text-[#991B1B] dark:text-[#FCA5A5] text-[11px]">
            {errorMsg}
          </div>
        )}

        {aiResponse && (
          <pre className="p-3 border border-[var(--border-strong)] bg-[var(--bg-inset)] text-[var(--text-primary)] whitespace-pre-wrap leading-relaxed text-[11px]">
            {aiResponse}
          </pre>
        )}
      </div>
    </section>
  );
};

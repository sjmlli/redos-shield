import React, { useState } from 'react';
import type { AnalysisReport } from '../types/analyzer';

interface AiAdvisorCardProps {
  pattern: string;
  report: AnalysisReport;
  onApplyPattern: (pat: string) => void;
}


function renderBidiSafeText(text: string, isFa: boolean) {
  if (!isFa) return text;
  const parts = text.split(/(\/[^\s\n]+\/|O\([^)]+\)|M²|NFA|DFA)/g);
  return parts.map((part, idx) =>
    /^(\/[^\s\n]+\/|O\([^)]+\)|M²|NFA|DFA)$/.test(part) ? (
      <bdi
        key={idx}
        dir="ltr"
        className="inline-block font-mono px-1 mx-0.5 bg-[var(--bg-surface)] border border-[var(--border-muted)] text-[var(--text-primary)]"
      >
        {part}
      </bdi>
    ) : (
      <React.Fragment key={idx}>{part}</React.Fragment>
    )
  );
}

type Provider = 'local-heuristic' | 'gemini' | 'ollama';
type OutputLang = 'en' | 'fa';
type ActionMode = 'explain' | 'refactor' | 'tests';

export const AiAdvisorCard: React.FC<AiAdvisorCardProps> = ({
  pattern,
  report,
  onApplyPattern,
}) => {
  const [provider, setProvider] = useState<Provider>('local-heuristic');
  const [outLang, setOutLang] = useState<OutputLang>('en');
  const [apiKey, setApiKey] = useState<string>(() => localStorage.getItem('redos-shield-gemini-key') ?? '');
  const [ollamaUrl, setOllamaUrl] = useState<string>('http://localhost:11434');
  const [ollamaModel, setOllamaModel] = useState<string>('llama3.2');
  const [showSettings, setShowSettings] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(false);
  const [aiResponse, setAiResponse] = useState<string | null>(null);
  const [lastMode, setLastMode] = useState<ActionMode>('explain');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const buildLocalSummary = (mode: ActionMode, lang: OutputLang = outLang) => {
    const fix = report.sanitized_regex ?? pattern;
    const sampleValid = report.valid_samples?.[0] ?? 'abc';
    const sampleExploit = report.full_exploit_string || 'aaaaaaaaaaaaaaaaaaaaaaaa!';

    if (mode === 'tests') {
      if (lang === 'fa') {
        return [
          `// تست‌های واحد (Unit Tests) تولید شده برای الگوی /${pattern}/:`,
          `describe('Regex Security & Regression Suite', () => {`,
          `  const re = new RegExp(${JSON.stringify(fix)});`,
          `  test('پذیرش ورودی معتبر (Valid Match)', () => {`,
          `    expect(re.test(${JSON.stringify(sampleValid)})).toBe(true);`,
          `  });`,
          `  test('مقاومت در برابر حمله ReDoS در کمتر از 50ms', () => {`,
          `    const t0 = performance.now();`,
          `    re.test(${JSON.stringify(sampleExploit)});`,
          `    expect(performance.now() - t0).toBeLessThan(50);`,
          `  });`,
          `});`,
        ].join('\n');
      }
      return [
        `// Generated Jest / Vitest Security & Regression Suite for /${pattern}/:`,
        `describe('Regex Security & Regression Suite', () => {`,
        `  const re = new RegExp(${JSON.stringify(fix)});`,
        `  test('accepts valid language sample', () => {`,
        `    expect(re.test(${JSON.stringify(sampleValid)})).toBe(true);`,
        `  });`,
        `  test('executes adversarial witness in < 50ms', () => {`,
        `    const t0 = performance.now();`,
        `    re.test(${JSON.stringify(sampleExploit)});`,
        `    expect(performance.now() - t0).toBeLessThan(50);`,
        `  });`,
        `});`,
      ].join('\n');
    }

    if (mode === 'refactor') {
      if (lang === 'fa') {
        return report.risk_level === 'Safe'
          ? `• عبارت /${pattern}/ هم‌اکنون خطی O(n) و بهینه است و نیازی به بازنویسی ندارد.`
          : `• عبارت آسیب‌پذیر: /${pattern}/ (${report.complexity_notation})\n• جایگزین قطعی و خطی O(n): /${fix}/\n• نکته: این عبارت دقیقاً همان زبان قبلی را می‌پذیرد اما بدون هیچ‌گونه Backtracking اجرا می‌شود.`;
      }
      return report.risk_level === 'Safe'
        ? `• /${pattern}/ is already deterministic O(n) and requires no refactoring.`
        : `• Vulnerable Pattern: /${pattern}/ (${report.complexity_notation})\n• Deterministic O(n) Rewrite: /${fix}/\n• Note: Preserves exact language equivalence while eliminating catastrophic backtracking.`;
    }

    // Default: explain
    if (lang === 'fa') {
      if (report.risk_level === 'Safe') {
        return [
          `• وضعیت اتوماتا: عبارت /${pattern}/ در اتوماتای حاصل‌ضرب M² هیچ حلقه مبهم یا هم‌پوشانی ندارد.`,
          `• رفتار اجرایی: هر کاراکتر در زمان ثابت O(1) پردازش می‌شود و کل رشته در زمان خطی O(n) در تمام موتورها (JS, Python, Rust, Go) اجرا می‌گردد.`,
          `• توصیه: ساختار فعلی کاملاً امن است و نیازی به تغییر ندارد.`,
        ].join('\n');
      }
      return [
        `• ریشه آسیب‌پذیری (${report.complexity_notation}): چندین مسیر هم‌پوشان در گراف NFA روی زیررشته "${report.exploit_pump || 'a'}" وجود دارد. هنگام عدم تطبیق در انتهای رشته ("${report.exploit_suffix || '!'}")، ماشین مجازی مجبور به بررسی ${report.risk_level === 'Exponential' ? '2^n' : `n^${report.polynomial_degree}`} مسیر تکراری می‌شود.`,
        `• راه‌حل قطعی: استفاده از عبارت بازنویسی‌شده خطی: ${fix}`,
        `• دفاع در عمق: در صورت امکان از موتورهای بدون Backtracking مثل Rust regex یا Google RE2 استفاده کنید.`,
      ].join('\n');
    }

    if (report.risk_level === 'Safe') {
      return [
        `• Automata Verdict: /${pattern}/ compiles into a product automaton M² with zero ambiguous cycles.`,
        `• Runtime Behavior: Advances deterministically in O(1) per symbol, guaranteeing O(n) linear execution across V8, Python, Rust, and Go.`,
        `• Recommendation: No structural rewrite needed.`,
      ].join('\n');
    }

    return [
      `• Root Cause (${report.complexity_notation}): Overlapping paths in the NFA consume "${report.exploit_pump || 'a'}", forcing the backtracking VM to explore ${report.risk_level === 'Exponential' ? '2^n' : `n^${report.polynomial_degree}`} redundant branches before failing at "${report.exploit_suffix || '!'}".`,
      `• Deterministic Fix: Replace with minimized DFA equivalent: ${fix}`,
      `• Defense-in-Depth: Prefer non-backtracking engines (Rust regex / Google RE2) for untrusted inputs.`,
    ].join('\n');
  };

  const handleAction = async (mode: ActionMode, targetLang: OutputLang = outLang) => {
    setLastMode(mode);
    setErrorMsg(null);
    if (provider === 'local-heuristic') {
      setAiResponse(buildLocalSummary(mode, targetLang));
      return;
    }

    setLoading(true);
    const langInstruction =
      targetLang === 'fa'
        ? 'Respond in clear technical Persian (فارسی), keeping regex patterns, code snippets, and Big-O notations in English.'
        : 'Respond concisely in technical English.';

    const taskInstruction =
      mode === 'explain'
        ? 'Explain the root cause of backtracking ambiguity (or why it is safe) in 3 concise bullet points.'
        : mode === 'refactor'
        ? 'Provide the cleanest human-readable O(n) refactored regex and explain why it is equivalent.'
        : 'Generate a concise Jest/Vitest unit test suite covering valid inputs and ReDoS timeout protection.';

    const prompt = [
      `You are a formal automata and application security expert.`,
      `Pattern: /${pattern}/`,
      `Rust M² Analysis: Risk=${report.risk_level}, Complexity=${report.complexity_notation}, Deterministic Rewrite=${report.sanitized_regex ?? 'N/A'}, Pump=${JSON.stringify(report.exploit_pump)}.`,
      taskInstruction,
      langInstruction,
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
        setAiResponse(data?.candidates?.[0]?.content?.parts?.[0]?.text || 'No response.');
      } else {
        const res = await fetch(`${ollamaUrl.replace(/\/$/, '')}/api/generate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ model: ollamaModel, prompt, stream: false }),
        });
        if (!res.ok) throw new Error(`Ollama HTTP ${res.status}`);
        const data = await res.json();
        setAiResponse(data?.response || 'No response.');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="bg-[var(--bg-surface)] border border-[var(--border-strong)]">
      <div className="border-b border-[var(--border-strong)] px-4 py-2 bg-[var(--bg-subtle)] flex items-center justify-between gap-2">
        <span className="text-[11px] font-mono font-semibold uppercase tracking-wider text-[var(--text-primary)]">
          AI SECURITY ADVISOR
        </span>

        <div className="flex items-center gap-2 font-mono text-[10px]">
          <div className="flex border border-[var(--border-strong)] bg-[var(--bg-surface)]">
            <button
              onClick={() => {
                setOutLang('en');
                if (aiResponse) handleAction(lastMode, 'en');
              }}
              className={`px-1.5 py-0.5 cursor-pointer ${
                outLang === 'en'
                  ? 'bg-[var(--accent-inv-bg)] text-[var(--accent-inv-fg)] font-bold'
                  : 'text-[var(--text-muted)]'
              }`}
            >
              EN
            </button>
            <button
              onClick={() => {
                setOutLang('fa');
                if (aiResponse) handleAction(lastMode, 'fa');
              }}
              className={`px-1.5 py-0.5 border-l border-[var(--border-strong)] cursor-pointer ${
                outLang === 'fa'
                  ? 'bg-[var(--accent-inv-bg)] text-[var(--accent-inv-fg)] font-bold'
                  : 'text-[var(--text-muted)]'
              }`}
            >
              FA
            </button>
          </div>

          <button
            onClick={() => setShowSettings((s) => !s)}
            className="underline text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            {showSettings ? 'CLOSE' : 'MODEL'}
          </button>
        </div>
      </div>

      <div className="p-4 space-y-3 font-mono text-xs">
        {showSettings && (
          <div className="p-3 border border-[var(--border-strong)] bg-[var(--bg-inset)] space-y-2.5">
            <div className="flex flex-wrap gap-1.5">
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
                  {p === 'local-heuristic' ? 'OFFLINE (FREE)' : p === 'gemini' ? 'GEMINI API' : 'LOCAL OLLAMA'}
                </button>
              ))}
            </div>

            {provider === 'gemini' && (
              <input
                type="password"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder="Gemini API Key..."
                className="w-full px-2.5 py-1.5 text-xs bg-[var(--bg-surface)] border border-[var(--border-strong)] focus:outline-none"
              />
            )}

            {provider === 'ollama' && (
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={ollamaUrl}
                  onChange={(e) => setOllamaUrl(e.target.value)}
                  className="px-2.5 py-1.5 text-xs bg-[var(--bg-surface)] border border-[var(--border-strong)] focus:outline-none"
                />
                <input
                  type="text"
                  value={ollamaModel}
                  onChange={(e) => setOllamaModel(e.target.value)}
                  className="px-2.5 py-1.5 text-xs bg-[var(--bg-surface)] border border-[var(--border-strong)] focus:outline-none"
                />
              </div>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-1.5">
          {([
            { mode: 'explain', label: loading && lastMode === 'explain' ? 'WORKING...' : 'EXPLAIN CAUSE' },
            { mode: 'refactor', label: loading && lastMode === 'refactor' ? 'WORKING...' : 'CLEAN REWRITE' },
            { mode: 'tests', label: loading && lastMode === 'tests' ? 'WORKING...' : 'UNIT TESTS' },
          ] as const).map(({ mode, label }) => {
            const isActive = lastMode === mode;
            return (
              <button
                key={mode}
                onClick={() => handleAction(mode)}
                disabled={loading}
                className={`px-2.5 py-1 text-[11px] border border-[var(--border-strong)] transition-colors cursor-pointer disabled:opacity-50 ${
                  isActive
                    ? 'bg-[var(--accent-inv-bg)] text-[var(--accent-inv-fg)] font-bold'
                    : 'bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-inset)]'
                }`}
              >
                {label}
              </button>
            );
          })}
          {report.sanitized_regex && report.risk_level !== 'Safe' && (
            <button
              onClick={() => onApplyPattern(report.sanitized_regex!)}
              className="ml-auto px-2 py-1 text-[10px] underline text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              Apply Fix →
            </button>
          )}
        </div>

        {errorMsg && (
          <div className="p-2.5 border border-[#DC2626] bg-[#FEF2F2] dark:bg-[#7F1D1D]/40 text-[#991B1B] dark:text-[#FCA5A5] text-[11px]">
            {errorMsg}
          </div>
        )}

        {aiResponse && (
          <pre
            dir={outLang === 'fa' && lastMode !== 'tests' ? 'rtl' : 'ltr'}
            className={`p-3 border border-[var(--border-strong)] bg-[var(--bg-inset)] text-[var(--text-primary)] whitespace-pre-wrap leading-relaxed text-xs ${
              outLang === 'fa' && lastMode !== 'tests' ? 'font-sans text-right' : 'font-mono text-left'
            }`}
          >
            {renderBidiSafeText(aiResponse, outLang === 'fa' && lastMode !== 'tests')}
          </pre>
        )}
      </div>
    </section>
  );
};

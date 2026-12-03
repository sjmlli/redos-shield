import React, { useState, useRef, useEffect } from 'react';
import type { AnalysisReport } from '../types/analyzer';
import type { AppTab } from './Header';

interface AiAdvisorCardProps {
  activeTab: AppTab;
  pattern: string;
  report: AnalysisReport;
  onApplyPattern: (pat: string) => void;
}

function renderBidiSafeText(text: string, isFa: boolean) {
  if (!isFa) return text;
  const parts = text.split(/(\/[^\s\n]+\/|O\([^)]+\)|2\^n|n\^\d+|M²|NFA|DFA|GNFA|SARIF)/g);
  return parts.map((part, idx) =>
    /^(\/[^\s\n]+\/|O\([^)]+\)|2\^n|n\^\d+|M²|NFA|DFA|GNFA|SARIF)$/.test(part) ? (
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
type ActionKey = 'primary' | 'secondary' | 'tertiary';

const TAB_ACTIONS: Record<AppTab, { key: ActionKey; label: string; promptTask: string }[]> = {
  analyzer: [
    { key: 'primary', label: 'EXPLAIN CAUSE', promptTask: 'Explain the root cause of backtracking ambiguity (or why it is safe) in 3 concise bullet points.' },
    { key: 'secondary', label: 'CLEAN REWRITE', promptTask: 'Provide the cleanest human-readable O(n) refactored regex and explain why it is equivalent.' },
    { key: 'tertiary', label: 'UNIT TESTS', promptTask: 'Generate a concise Jest/Vitest unit test suite covering valid inputs and ReDoS timeout protection.' },
  ],
  sandbox: [
    { key: 'primary', label: 'VM BOTTLENECK', promptTask: 'Explain how the backtracking VM behaves on the witness string and why stack depth spikes.' },
    { key: 'secondary', label: 'ATTACK VECTOR', promptTask: 'Explain how an attacker crafts the prefix, pump, and suffix to trigger catastrophic backtracking.' },
    { key: 'tertiary', label: 'MITIGATION', promptTask: 'Provide runtime timeout/engine mitigation steps for Node.js and Python.' },
  ],
  equivalence: [
    { key: 'primary', label: 'EQUIVALENCE PROOF', promptTask: 'Explain how product DFA construction proves L(R1) = L(R2) with zero distinguishing strings.' },
    { key: 'secondary', label: 'HOPCROFT DFA', promptTask: 'Explain how Hopcroft minimization and GNFA state elimination produce the canonical safe regex.' },
    { key: 'tertiary', label: 'EDGE CASES', promptTask: 'List boundary test cases (empty string, max length, invalid suffix) to verify equivalence.' },
  ],
  scanner: [
    { key: 'primary', label: 'AUDIT GUIDE', promptTask: 'Summarize how to prioritize Critical O(2^n) vs Polynomial O(n^k) findings in a codebase audit.' },
    { key: 'secondary', label: 'CI/CD GATE', promptTask: 'Explain how to integrate the CLI SARIF 2.1 output into GitHub Actions to block vulnerable PRs.' },
    { key: 'tertiary', label: 'AUTO-FIX SAFETY', promptTask: 'Explain why automated DFA-based code replacement is guaranteed not to break existing business logic.' },
  ],
};

export const AiAdvisorCard: React.FC<AiAdvisorCardProps> = ({
  activeTab,
  pattern,
  report,
  onApplyPattern,
}) => {
  const [isOpen, setIsOpen] = useState<boolean>(false);
  const [pos, setPos] = useState<{ x: number; y: number }>(() => ({
    x: typeof window !== 'undefined' ? Math.max(16, window.innerWidth - 76) : 24,
    y: typeof window !== 'undefined' ? Math.max(80, window.innerHeight - 96) : 500,
  }));

  const draggingRef = useRef(false);
  const movedRef = useRef(false);
  const dragOffsetRef = useRef({ x: 0, y: 0 });

  const [provider, setProvider] = useState<Provider>('local-heuristic');
  const [outLang, setOutLang] = useState<OutputLang>('en');
  const [apiKey, setApiKey] = useState<string>(() => localStorage.getItem('redos-shield-gemini-key') ?? '');
  const [ollamaUrl, setOllamaUrl] = useState<string>('http://localhost:11434');
  const [ollamaModel, setOllamaModel] = useState<string>('llama3.2');
  const [showSettings, setShowSettings] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(false);
  const [aiResponse, setAiResponse] = useState<string | null>(null);
  const [lastMode, setLastMode] = useState<ActionKey>('primary');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const onResize = () => {
      setPos((prev) => ({
        x: Math.min(Math.max(12, prev.x), window.innerWidth - 68),
        y: Math.min(Math.max(60, prev.y), window.innerHeight - 68),
      }));
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    draggingRef.current = true;
    movedRef.current = false;
    dragOffsetRef.current = { x: e.clientX - pos.x, y: e.clientY - pos.y };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!draggingRef.current) return;
    const nx = Math.min(Math.max(12, e.clientX - dragOffsetRef.current.x), window.innerWidth - 68);
    const ny = Math.min(Math.max(60, e.clientY - dragOffsetRef.current.y), window.innerHeight - 68);
    if (Math.abs(nx - pos.x) > 4 || Math.abs(ny - pos.y) > 4) movedRef.current = true;
    setPos({ x: nx, y: ny });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    e.currentTarget.releasePointerCapture(e.pointerId);
    if (!movedRef.current) {
      setIsOpen((prev) => {
        const next = !prev;
        if (next && !aiResponse) setTimeout(() => handleAction('primary', outLang), 0);
        return next;
      });
    }
  };

  const buildLocalSummary = (mode: ActionKey, lang: OutputLang = outLang) => {
    const fix = report.sanitized_regex ?? pattern;
    const sampleValid = report.valid_samples?.[0] ?? 'abc';
    const sampleExploit = report.full_exploit_string || 'aaaaaaaaaaaaaaaaaaaaaaaa!';
    const isFa = lang === 'fa';

    if (activeTab === 'sandbox') {
      if (mode === 'primary') {
        return isFa
          ? [
              `• تحلیل گلوگاه VM: برای الگوی /${pattern}/، ماشین مجازی در مواجهه با بخش تکرارشونده "${report.exploit_pump || 'a'}" دچار انشعاب مسیر می‌شود.`,
              `• پیچیدگی عقب‌گرد: در بدترین حالت ${report.risk_level === 'Safe' ? 'O(n) بدون عقب‌گرد اضافه' : report.complexity_notation} گام پردازشی مصرف می‌شود.`,
              `• پیشنهاد دیباگ: با کلید Space یا دکمه Step، پرش نشانگر روی گراف NFA را مشاهده کنید.`,
            ].join('\n')
          : [
              `• VM Bottleneck: On /${pattern}/, the backtracking VM branches repeatedly over pump "${report.exploit_pump || 'a'}".`,
              `• Worst-Case Steps: Consumes ${report.risk_level === 'Safe' ? 'O(n) linear steps' : report.complexity_notation} before halting.`,
              `• Debug Tip: Use Step or Spacebar to watch the NFA state cursor backtrack in real time.`,
            ].join('\n');
      }
      if (mode === 'secondary') {
        return isFa
          ? [
              `• ساختار رشته حمله (Witness): پیشوند "${report.exploit_prefix || ''}" ماشین را به حلقه مبهم هدایت می‌کند.`,
              `• پمپ تکرار ("${report.exploit_pump || 'a'}"): با افزایش طول این بخش، تعداد حالات پشته به صورت ${report.risk_level === 'Exponential' ? '2^n' : 'n^k'} رشد می‌کند.`,
              `• پسوند شکست ("${report.exploit_suffix || '!'}"): باعث شکست تطبیق در انتهای رشته و اجبار به امتحان تمام مسیرهای قبلی می‌شود.`,
            ].join('\n')
          : [
              `• Witness Anatomy: Prefix "${report.exploit_prefix || ''}" steers the VM into the ambiguous cycle.`,
              `• Pump ("${report.exploit_pump || 'a'}"): Expanding this segment scales stack states at ${report.risk_level === 'Exponential' ? '2^n' : 'n^k'}.`,
              `• Failing Suffix ("${report.exploit_suffix || '!'}"): Forces full backtracking across all prior branches.`,
            ].join('\n');
      }
      return isFa
        ? [
            `• جایگزینی قطعی: عبارت /${fix}/ تعداد عقب‌گردها را به صفر می‌رساند.`,
            `• دفاع در سطح موتور: در پایتون 3.11+ از گروه‌های اتمی یا در Node.js از کتابخانه RE2 استفاده کنید.`,
          ].join('\n')
        : [
            `• Deterministic Replacement: Switching to /${fix}/ reduces backtracks to zero.`,
            `• Engine Hardening: Use atomic groups in Python 3.11+ or Google RE2 in Node.js.`,
          ].join('\n');
    }

    if (activeTab === 'equivalence') {
      if (mode === 'primary') {
        return isFa
          ? [
              `• اثبات هم‌ارزی زبان‌ها: موتور از دو عبارت دو DFA مینیمم‌شده می‌سازد و تفاوت متقارن (Symmetric Difference) آن‌ها را بررسی می‌کند.`,
              `• نتیجه ریاضی: اگر هیچ رشته متمایزکننده‌ای در جستجوی BFS پیدا نشود، L(R₁) = L(R₂) با قطعیت ۱۰۰٪ اثبات می‌شود.`,
            ].join('\n')
          : [
              `• Formal Equivalence Proof: Compiles both expressions into minimized DFAs and checks their symmetric difference.`,
              `• Mathematical Guarantee: Zero distinguishing strings in BFS proves L(R₁) = L(R₂) with 100% certainty.`,
            ].join('\n');
      }
      if (mode === 'secondary') {
        return isFa
          ? [
              `• الگوریتم هاپکرافت: تمام حالت‌های هم‌ارز را در DFA ادغام کرده و گراف را به کوچک‌ترین شکل ممکن (${report.dfa_nodes.length} حالت) می‌رساند.`,
              `• حذف حالت‌های GNFA: با حذف گره‌های میانی، عبارت باقاعده خطی و بدون ابهام /${fix}/ استخراج می‌شود.`,
            ].join('\n')
          : [
              `• Hopcroft Minimization: Merges indistinguishable states down to ${report.dfa_nodes.length} canonical DFA states.`,
              `• GNFA State Elimination: Collapses intermediate transitions to synthesize safe linear regex /${fix}/.`,
            ].join('\n');
      }
      return isFa
        ? [
            `• تست رشته‌های مرزی: رشته‌های معتبر استخراج‌شده از DFA (${report.valid_samples.slice(0, 3).map((s) => JSON.stringify(s)).join(', ') || '"a"'}) را در کادر پایین صفحه مقایسه کنید.`,
          ].join('\n')
        : [
            `• Boundary Verification: Test DFA-derived samples (${report.valid_samples.slice(0, 3).map((s) => JSON.stringify(s)).join(', ') || '"a"'}) in the live tester below.`,
          ].join('\n');
    }

    if (activeTab === 'scanner') {
      let fileCount = 1;
      let vulnList: { file: string; line: number; pattern: string; risk: string; complexity: string }[] = [];
      try {
        const rawFiles = localStorage.getItem('redos_scanner_files_v1');
        if (rawFiles) fileCount = JSON.parse(rawFiles).length || 1;
        const rawFindings = localStorage.getItem('redos_scanner_findings_v1');
        if (rawFindings) {
          const all = JSON.parse(rawFindings);
          vulnList = all.filter((x: { risk: string }) => x.risk !== 'Safe');
        }
      } catch {}

      if (mode === 'primary') {
        const crit = vulnList.filter((v) => v.risk === 'Exponential');
        const poly = vulnList.filter((v) => v.risk === 'Polynomial');
        const details = vulnList
          .slice(0, 4)
          .map((v) => `${v.file}:L${v.line} /${v.pattern}/ (${v.complexity})`)
          .join(' | ');

        return isFa
          ? [
              `• ممیزی زنده (${fileCount} فایل): ${vulnList.length} الگوی آسیب‌پذیر شناسایی شد (${crit.length} بحرانی O(2^n) و ${poly.length} چندجمله‌ای).`,
              vulnList.length > 0
                ? `• موارد نیازمند اصلاح: ${details}`
                : `• وضعیت عالی: تمام الگوهای اسکن‌شده خطی O(n) و امن هستند.`,
              `• اولویت اقدام: ابتدا موارد بحرانی O(2^n) را اصلاح کنید یا دکمه AUTO-FIX CODE را بزنید.`,
            ].join('\n')
          : [
              `• Live Audit (${fileCount} file(s)): Found ${vulnList.length} vulnerable pattern(s) (${crit.length} Critical O(2^n), ${poly.length} Polynomial).`,
              vulnList.length > 0
                ? `• Flagged Locations: ${details}`
                : `• Clean Audit: All scanned patterns execute in linear O(n) time.`,
              `• Action Plan: Patch Critical O(2^n) patterns first or click AUTO-FIX CODE.`,
            ].join('\n');
      }
      if (mode === 'secondary') {
        return isFa
          ? [
              `• گیت امنیتی CI/CD: با دکمه EXPORT SARIF 2.1 خروجی استاندارد را دریافت کنید یا CLI را در GitHub Actions قرار دهید تا کد آسیب‌پذیر مرج نشود.`,
            ].join('\n')
          : [
              `• CI/CD Security Gate: Export SARIF 2.1 or run the Rust CLI in GitHub Actions to block vulnerable PRs automatically.`,
            ].join('\n');
      }
      return isFa
        ? [
            `• تضمین سلامت AUTO-FIX: جایگزینی خودکار کد فقط از تبدیل‌های DFA هم‌ارز استفاده می‌کند؛ بنابراین منطق برنامه شما بدون هیچ تغییری حفظ می‌شود.`,
          ].join('\n')
        : [
            `• Safe AUTO-FIX Guarantee: Patches use provably equivalent DFA rewrites, preserving 100% of your existing validation logic.`,
          ].join('\n');
    }

    if (mode === 'tertiary') {
      return isFa
        ? [
            `// تست‌های واحد (Unit Tests) برای الگوی /${pattern}/:`,
            `describe('Regex Security Suite', () => {`,
            `  const re = new RegExp(${JSON.stringify(fix)});`,
            `  test('پذیرش ورودی معتبر', () => expect(re.test(${JSON.stringify(sampleValid)})).toBe(true));`,
            `  test('مقاومت در برابر ReDoS < 50ms', () => {`,
            `    const t0 = performance.now();`,
            `    re.test(${JSON.stringify(sampleExploit)});`,
            `    expect(performance.now() - t0).toBeLessThan(50);`,
            `  });`,
            `});`,
          ].join('\n')
        : [
            `// Jest / Vitest Security Suite for /${pattern}/:`,
            `describe('Regex Security Suite', () => {`,
            `  const re = new RegExp(${JSON.stringify(fix)});`,
            `  test('accepts valid sample', () => expect(re.test(${JSON.stringify(sampleValid)})).toBe(true));`,
            `  test('blocks ReDoS in < 50ms', () => {`,
            `    const t0 = performance.now();`,
            `    re.test(${JSON.stringify(sampleExploit)});`,
            `    expect(performance.now() - t0).toBeLessThan(50);`,
            `  });`,
            `});`,
          ].join('\n');
    }

    if (mode === 'secondary') {
      if (isFa) {
        return report.risk_level === 'Safe'
          ? `• عبارت /${pattern}/ هم‌اکنون خطی O(n) و بهینه است و نیازی به بازنویسی ندارد.`
          : `• عبارت آسیب‌پذیر: /${pattern}/ (${report.complexity_notation})\n• جایگزین قطعی و خطی O(n): /${fix}/\n• نکته: این عبارت دقیقاً همان زبان قبلی را می‌پذیرد اما بدون هیچ‌گونه Backtracking اجرا می‌شود.`;
      }
      return report.risk_level === 'Safe'
        ? `• /${pattern}/ is already deterministic O(n) and requires no refactoring.`
        : `• Vulnerable Pattern: /${pattern}/ (${report.complexity_notation})\n• Deterministic O(n) Rewrite: /${fix}/\n• Note: Preserves exact language equivalence while eliminating backtracking.`;
    }

    if (isFa) {
      if (report.risk_level === 'Safe') {
        return [
          `• وضعیت اتوماتا: عبارت /${pattern}/ در اتوماتای حاصل‌ضرب M² هیچ حلقه مبهم یا هم‌پوشانی ندارد.`,
          `• رفتار اجرایی: کل رشته در زمان خطی O(n) در تمام موتورها (JS, Python, Rust, Go) اجرا می‌گردد.`,
          `• توصیه: ساختار فعلی کاملاً امن است و نیازی به تغییر ندارد.`,
        ].join('\n');
      }
      return [
        `• ریشه آسیب‌پذیری (${report.complexity_notation}): مسیرهای هم‌پوشان در NFA روی زیررشته "${report.exploit_pump || 'a'}" باعث بررسی ${report.risk_level === 'Exponential' ? '2^n' : `n^${report.polynomial_degree}`} شاخه تکراری هنگام شکست در "${report.exploit_suffix || '!'}" می‌شوند.`,
        `• راه‌حل قطعی: استفاده از عبارت بازنویسی‌شده خطی: ${fix}`,
        `• دفاع در عمق: در صورت امکان از موتورهای بدون Backtracking مثل Rust regex یا Google RE2 استفاده کنید.`,
      ].join('\n');
    }

    if (report.risk_level === 'Safe') {
      return [
        `• Automata Verdict: /${pattern}/ compiles into a product automaton M² with zero ambiguous cycles.`,
        `• Runtime Behavior: Guarantees O(n) linear execution across V8, Python, Rust, and Go.`,
        `• Recommendation: No structural rewrite needed.`,
      ].join('\n');
    }

    return [
      `• Root Cause (${report.complexity_notation}): Overlapping paths in the NFA consume "${report.exploit_pump || 'a'}", forcing ${report.risk_level === 'Exponential' ? '2^n' : `n^${report.polynomial_degree}`} redundant branches before failing at "${report.exploit_suffix || '!'}".`,
      `• Deterministic Fix: Replace with minimized DFA equivalent: ${fix}`,
      `• Defense-in-Depth: Prefer non-backtracking engines (Rust regex / Google RE2) for untrusted inputs.`,
    ].join('\n');
  };

  const handleAction = async (mode: ActionKey, targetLang: OutputLang = outLang) => {
    setLastMode(mode);
    setErrorMsg(null);
    if (provider === 'local-heuristic') {
      setAiResponse(buildLocalSummary(mode, targetLang));
      return;
    }

    setLoading(true);
    const currentTask = TAB_ACTIONS[activeTab].find((a) => a.key === mode)?.promptTask ?? '';
    const langInstruction =
      targetLang === 'fa'
        ? 'Respond in clear technical Persian (فارسی), keeping regex patterns, code snippets, and Big-O notations in English.'
        : 'Respond concisely in technical English.';

    const prompt = [
      `You are a formal automata and application security expert inside ReDoS-Shield (Active Tab: ${activeTab}).`,
      `Pattern: /${pattern}/`,
      `Rust M² Analysis: Risk=${report.risk_level}, Complexity=${report.complexity_notation}, Deterministic Rewrite=${report.sanitized_regex ?? 'N/A'}, Pump=${JSON.stringify(report.exploit_pump)}.`,
      currentTask,
      langInstruction,
    ].join('\n');

    try {
      if (provider === 'gemini') {
        if (!apiKey.trim()) throw new Error('Please enter a Gemini API Key in MODEL settings first.');
        localStorage.setItem('redos-shield-gemini-key', apiKey.trim());
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(apiKey.trim())}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
          }
        );
        if (!res.ok) throw new Error(`Gemini API HTTP ${res.status}`);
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

  useEffect(() => {
    if (isOpen && provider === 'local-heuristic') {
      setAiResponse(buildLocalSummary(lastMode, outLang));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, pattern]);

  useEffect(() => {
    const onScanUpdate = () => {
      if (isOpen && activeTab === 'scanner' && provider === 'local-heuristic') {
        setAiResponse(buildLocalSummary(lastMode, outLang));
      }
    };
    window.addEventListener('redos-scanner-updated', onScanUpdate);
    return () => window.removeEventListener('redos-scanner-updated', onScanUpdate);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, activeTab, provider, lastMode, outLang]);

  const actions = TAB_ACTIONS[activeTab];
  const isCodeOutput = activeTab === 'analyzer' && lastMode === 'tertiary';

  const popoverLeft = Math.min(Math.max(12, pos.x - 340), typeof window !== 'undefined' ? window.innerWidth - 404 : 20);
  const popoverTop =
    typeof window !== 'undefined' && pos.y > window.innerHeight / 2
      ? Math.max(64, pos.y - 340)
      : Math.min(pos.y + 64, typeof window !== 'undefined' ? window.innerHeight - 360 : 200);

  return (
    <>
      <button
        type="button"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        title="AI Security Advisor (Drag to move, click to toggle)"
        style={{ left: `${pos.x}px`, top: `${pos.y}px`, touchAction: 'none' }}
        className="fixed z-50 w-13 h-13 rounded-full border-2 border-[var(--border-strong)] bg-[var(--bg-surface)]/90 backdrop-blur-md shadow-xl flex items-center justify-center cursor-grab active:cursor-grabbing select-none hover:scale-105 transition-transform"
      >
        <span className="w-9 h-9 rounded-full border border-[var(--border-strong)] bg-[var(--accent-inv-bg)] text-[var(--accent-inv-fg)] flex flex-col items-center justify-center font-mono text-[10px] font-bold tracking-tighter">
          <span>AI</span>
          <span className={`w-1.5 h-1.5 rounded-full mt-0.5 ${report.risk_level === 'Exponential' ? 'bg-[#EF4444]' : report.risk_level === 'Polynomial' ? 'bg-[#F59E0B]' : 'bg-[#10B981]'}`} />
        </span>
      </button>

      {isOpen && (
        <section
          style={{ left: `${popoverLeft}px`, top: `${popoverTop}px` }}
          className="fixed z-50 w-[392px] max-w-[calc(100vw-24px)] bg-[var(--bg-surface)] border-2 border-[var(--border-strong)] shadow-2xl"
        >
          <div className="border-b border-[var(--border-strong)] px-3.5 py-2 bg-[var(--bg-subtle)] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-[#10B981]" />
              <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-[var(--text-primary)]">
                AI ADVISOR · {activeTab.toUpperCase()}
              </span>
            </div>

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
                {showSettings ? 'HIDE' : 'MODEL'}
              </button>

              <button
                onClick={() => setIsOpen(false)}
                className="px-1.5 py-0.5 border border-[var(--border-strong)] bg-[var(--bg-surface)] hover:bg-[var(--accent-inv-bg)] hover:text-[var(--accent-inv-fg)] font-bold cursor-pointer"
                title="Close"
              >
                ✕
              </button>
            </div>
          </div>

          <div className="p-3.5 space-y-2.5 font-mono text-xs">
            {showSettings && (
              <div className="p-2.5 border border-[var(--border-strong)] bg-[var(--bg-inset)] space-y-2">
                <div className="flex flex-wrap gap-1.5">
                  {(['local-heuristic', 'gemini', 'ollama'] as Provider[]).map((p) => (
                    <button
                      key={p}
                      onClick={() => setProvider(p)}
                      className={`px-2 py-1 text-[10px] border border-[var(--border-strong)] cursor-pointer ${
                        provider === p
                          ? 'bg-[var(--accent-inv-bg)] text-[var(--accent-inv-fg)] font-bold'
                          : 'bg-[var(--bg-surface)] text-[var(--text-primary)]'
                      }`}
                    >
                      {p === 'local-heuristic' ? 'OFFLINE (FREE)' : p === 'gemini' ? 'GEMINI API' : 'OLLAMA'}
                    </button>
                  ))}
                </div>

                {provider === 'gemini' && (
                  <input
                    type="password"
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                    placeholder="Gemini API Key..."
                    className="w-full px-2 py-1 text-xs bg-[var(--bg-surface)] border border-[var(--border-strong)] focus:outline-none"
                  />
                )}

                {provider === 'ollama' && (
                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      type="text"
                      value={ollamaUrl}
                      onChange={(e) => setOllamaUrl(e.target.value)}
                      className="px-2 py-1 text-xs bg-[var(--bg-surface)] border border-[var(--border-strong)] focus:outline-none"
                    />
                    <input
                      type="text"
                      value={ollamaModel}
                      onChange={(e) => setOllamaModel(e.target.value)}
                      className="px-2 py-1 text-xs bg-[var(--bg-surface)] border border-[var(--border-strong)] focus:outline-none"
                    />
                  </div>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-1.5">
              {actions.map(({ key, label }) => {
                const isActive = lastMode === key;
                return (
                  <button
                    key={key}
                    onClick={() => handleAction(key)}
                    disabled={loading}
                    className={`px-2 py-1 text-[10px] border border-[var(--border-strong)] transition-colors cursor-pointer disabled:opacity-50 ${
                      isActive
                        ? 'bg-[var(--accent-inv-bg)] text-[var(--accent-inv-fg)] font-bold'
                        : 'bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-inset)]'
                    }`}
                  >
                    {loading && isActive ? 'WORKING...' : label}
                  </button>
                );
              })}

              {report.sanitized_regex && report.risk_level !== 'Safe' && (
                <button
                  onClick={() => onApplyPattern(report.sanitized_regex!)}
                  className="ml-auto px-1.5 py-1 text-[10px] underline text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  Apply Fix →
                </button>
              )}
            </div>

            {errorMsg && (
              <div className="p-2 border border-[#DC2626] bg-[#FEF2F2] dark:bg-[#7F1D1D]/40 text-[#991B1B] dark:text-[#FCA5A5] text-[11px]">
                {errorMsg}
              </div>
            )}

            {aiResponse && (
              <pre
                dir={outLang === 'fa' && !isCodeOutput ? 'rtl' : 'ltr'}
                className={`p-2.5 max-h-56 overflow-y-auto border border-[var(--border-strong)] bg-[var(--bg-inset)] text-[var(--text-primary)] whitespace-pre-wrap leading-relaxed text-[11px] ${
                  outLang === 'fa' && !isCodeOutput ? 'font-sans text-right' : 'font-mono text-left'
                }`}
              >
                {renderBidiSafeText(aiResponse, outLang === 'fa' && !isCodeOutput)}
              </pre>
            )}
          </div>
        </section>
      )}
    </>
  );
};

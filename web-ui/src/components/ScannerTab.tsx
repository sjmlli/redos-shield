import React, { useMemo, useRef, useState } from 'react';
import { analyze_regex } from '../wasm-pkg/redos_shield_core';
import type { AnalysisReport } from '../types/analyzer';

interface ScannerTabProps {
  onSelectPattern: (pat: string) => void;
}

interface ScannedItem {
  id: string;
  file: string;
  line: number;
  pattern: string;
  report: AnalysisReport;
}

const SAMPLE_SOURCE = `// Sample authentication & routing validation file
const emailRegex = /^([a-zA-Z0-9]+)*@gmail\\.com$/;
const slugRegex = /^[a-z0-9_-]{3,16}$/;
const trimSpace = /^\\s+|\\s+$/;
const nestedPlus = new RegExp("^(a+)+$");
const safeHex = /^#[0-9a-fA-F]{6}$/;
const polyChain = /^a*a*a*b$/;
`;

function extractRegexPatterns(code: string): Array<{ line: number; pattern: string }> {
  const results: Array<{ line: number; pattern: string }> = [];
  const seen = new Set<string>();
  const lines = code.split(/\r?\n/);

  const literalRegex = /(?:^|[=(:,\[!&|?]\s*)\/((?:\\.|[^\\/\r\n])+)\/[gimsuy]*/g;
  const ctorRegex = /(?:new\s+RegExp|RegExp|re\.compile|regexp\.MustCompile)\s*\(\s*r?(["'`])((?:\\.|[^\\])*?)\1/g;

  lines.forEach((lineText, idx) => {
    const trimmed = lineText.trim();
    if (trimmed.startsWith('//') || trimmed.startsWith('#') || trimmed.startsWith('/*')) return;

    let match: RegExpExecArray | null;
    literalRegex.lastIndex = 0;
    while ((match = literalRegex.exec(lineText)) !== null) {
      const pat = match[1];
      if (pat && !seen.has(`${idx + 1}:${pat}`)) {
        seen.add(`${idx + 1}:${pat}`);
        results.push({ line: idx + 1, pattern: pat });
      }
    }

    ctorRegex.lastIndex = 0;
    while ((match = ctorRegex.exec(lineText)) !== null) {
      let pat = match[2];
      if (!lineText.includes('r"') && !lineText.includes("r'")) {
        pat = pat.replace(/\\\\/g, '\\');
      }
      if (pat && !seen.has(`${idx + 1}:${pat}`)) {
        seen.add(`${idx + 1}:${pat}`);
        results.push({ line: idx + 1, pattern: pat });
      }
    }
  });

  return results;
}

export const ScannerTab: React.FC<ScannerTabProps> = ({ onSelectPattern }) => {
  const [filesMap, setFilesMap] = useState<Array<{ name: string; content: string }>>([
    { name: 'auth-validators.ts', content: SAMPLE_SOURCE },
  ]);
  const [activeFileIdx, setActiveFileIdx] = useState<number>(0);
  const [showCliGuide, setShowCliGuide] = useState<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);

  const scannedItems: ScannedItem[] = useMemo(() => {
    const items: ScannedItem[] = [];
    filesMap.forEach((fileObj, fIdx) => {
      const extracted = extractRegexPatterns(fileObj.content);
      extracted.forEach((entry, idx) => {
        const report = analyze_regex(entry.pattern) as AnalysisReport;
        if (report.is_valid_syntax) {
          items.push({
            id: `${fIdx}-${idx}-${entry.line}`,
            file: fileObj.name,
            line: entry.line,
            pattern: entry.pattern,
            report,
          });
        }
      });
    });

    const rank = { Exponential: 0, Polynomial: 1, Safe: 2 };
    return items.sort((a, b) => rank[a.report.risk_level] - rank[b.report.risk_level]);
  }, [filesMap]);

  const handleFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const validExt = /\.(js|ts|jsx|tsx|py|go|java|rs|php|rb|txt)$/i;
    const loaded: Array<{ name: string; content: string }> = [];

    for (const file of Array.from(fileList)) {
      const relPath = (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
      if (
        relPath.includes('node_modules/') ||
        relPath.includes('/target/') ||
        relPath.includes('/dist/') ||
        relPath.includes('/.git/')
      ) {
        continue;
      }
      if (!validExt.test(file.name)) continue;
      if (file.size > 512 * 1024) continue;
      const text = await file.text();
      loaded.push({ name: relPath, content: text });
      if (loaded.length >= 150) break;
    }

    if (loaded.length > 0) {
      setFilesMap(loaded);
      setActiveFileIdx(0);
    }
  };

  const handleExportBatchSarif = () => {
    const vulns = scannedItems.filter((i) => i.report.risk_level !== 'Safe');
    const sarif = {
      $schema: 'https://raw.githubusercontent.com/oasis-tcs/sarif-spec/master/Schemata/sarif-schema-2.1.0.json',
      version: '2.1.0',
      runs: [
        {
          tool: { driver: { name: 'ReDoS-Shield', version: '1.0.0' } },
          results: vulns.map((v) => ({
            ruleId: v.report.risk_level === 'Exponential' ? 'REDOS-001' : 'REDOS-002',
            level: v.report.risk_level === 'Exponential' ? 'error' : 'warning',
            message: {
              text: `Pattern /${v.pattern}/ exhibits ${v.report.complexity_notation}. Suggested rewrite: ${v.report.sanitized_regex ?? 'N/A'}`,
            },
            locations: [{ physicalLocation: { artifactLocation: { uri: v.file }, region: { startLine: v.line, startColumn: 1 } } }],
          })),
        },
      ],
    };

    const blob = new Blob([JSON.stringify(sarif, null, 2)], { type: 'application/sarif+json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `redos-audit.sarif.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleAutoFixActiveFile = () => {
    const vulns = scannedItems.filter(
      (i) => i.file === activeFile.name && i.report.risk_level !== 'Safe' && i.report.sanitized_regex
    );
    if (vulns.length === 0) return;

    let updated = activeFile.content;
    for (const v of vulns) {
      const safe = v.report.sanitized_regex!;
      // Replace literal /pattern/
      updated = updated.split(`/${v.pattern}/`).join(`/${safe}/`);
      // Replace string constructor patterns ("pattern" or 'pattern')
      const escapedForDouble = v.pattern.replace(/\\/g, '\\\\');
      const safeForDouble = safe.replace(/\\/g, '\\\\');
      updated = updated.split(`"${escapedForDouble}"`).join(`"${safeForDouble}"`);
      updated = updated.split(`'${escapedForDouble}'`).join(`'${safeForDouble}'`);
    }

    setFilesMap((prev) =>
      prev.map((item, idx) => (idx === activeFileIdx ? { ...item, content: updated } : item))
    );
  };

  const handleDownloadFixedFile = () => {
    const blob = new Blob([activeFile.content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const baseName = activeFile.name.split('/').pop() || 'fixed-code.ts';
    a.download = `fixed-${baseName}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const activeFile = filesMap[activeFileIdx] ?? filesMap[0];
  React.useEffect(() => {
    try {
      const summary = scannedItems.map((i) => ({
        file: i.file,
        line: i.line,
        pattern: i.pattern,
        risk: i.report.risk_level,
        complexity: i.report.complexity_notation,
      }));
      localStorage.setItem('redos_scanner_findings_v1', JSON.stringify(summary));
      window.dispatchEvent(new Event('redos-scanner-updated'));
    } catch {}
  }, [scannedItems]);

  const expCount = scannedItems.filter((i) => i.report.risk_level === 'Exponential').length;
  const polyCount = scannedItems.filter((i) => i.report.risk_level === 'Polynomial').length;

  return (
    <div className="max-w-[1440px] w-full mx-auto px-6 py-6 space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-5 bg-[var(--bg-surface)] border border-[var(--border-strong)] flex flex-col">
          <div className="border-b border-[var(--border-strong)] px-4 py-2 bg-[var(--bg-subtle)] flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-mono font-semibold uppercase tracking-wider truncate max-w-[200px]">
              {filesMap.length > 1 ? `PROJECT (${filesMap.length} FILES)` : activeFile.name}
            </span>
            <div className="flex items-center gap-1.5">
              <input
                ref={fileInputRef}
                type="file"
                accept=".js,.ts,.jsx,.tsx,.py,.go,.java,.rs,.txt"
                onChange={(e) => handleFilesSelected(e.target.files)}
                className="hidden"
              />
              <input
                ref={(el) => {
                  folderInputRef.current = el;
                  if (el) {
                    el.setAttribute('webkitdirectory', '');
                    el.setAttribute('directory', '');
                  }
                }}
                type="file"
                multiple
                onChange={(e) => handleFilesSelected(e.target.files)}
                className="hidden"
              />
              <button
                onClick={() => {
                  setFilesMap([{ name: 'custom-snippet.ts', content: '' }]);
                  setActiveFileIdx(0);
                }}
                title="Start with an empty file"
                className="px-2 py-0.5 text-[11px] font-mono border border-[var(--border-strong)] bg-[var(--bg-surface)] hover:bg-[var(--bg-inset)] cursor-pointer"
              >
                NEW
              </button>
              <button
                onClick={() => {
                  setFilesMap([{ name: 'auth-validators.ts', content: SAMPLE_SOURCE }]);
                  setActiveFileIdx(0);
                }}
                title="Load sample vulnerable code"
                className="px-2 py-0.5 text-[11px] font-mono border border-[var(--border-strong)] bg-[var(--bg-surface)] hover:bg-[var(--bg-inset)] cursor-pointer"
              >
                SAMPLE
              </button>
              <button
                onClick={() => fileInputRef.current?.click()}
                className="px-2 py-0.5 text-[11px] font-mono border border-[var(--border-strong)] bg-[var(--bg-surface)] hover:bg-[var(--bg-inset)] cursor-pointer"
              >
                FILE
              </button>
              <button
                onClick={() => folderInputRef.current?.click()}
                className="px-2 py-0.5 text-[11px] font-mono font-bold border border-[var(--border-strong)] bg-[var(--accent-inv-bg)] text-[var(--accent-inv-fg)] cursor-pointer"
              >
                SCAN FOLDER
              </button>
            </div>
          </div>

          {filesMap.length > 1 && (
            <div className="px-3 py-2 border-b border-[var(--border-muted)] bg-[var(--bg-subtle)]">
              <select
                value={activeFileIdx}
                onChange={(e) => setActiveFileIdx(Number(e.target.value))}
                className="w-full font-mono text-xs bg-[var(--bg-surface)] border border-[var(--border-strong)] px-2 py-1"
              >
                {filesMap.map((f, idx) => (
                  <option key={idx} value={idx}>
                    {f.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <textarea
            value={activeFile.content}
            onChange={(e) => {
              const val = e.target.value;
              setFilesMap((prev) =>
                prev.map((item, idx) => (idx === activeFileIdx ? { ...item, content: val } : item))
              );
            }}
            spellCheck={false}
            rows={18}
            placeholder="Paste source code or select a folder to scan..."
            className="w-full p-4 font-mono text-xs bg-[var(--bg-inset)] text-[var(--text-primary)] focus:outline-none resize-y leading-relaxed"
          />
        </section>

        <section className="lg:col-span-7 bg-[var(--bg-surface)] border border-[var(--border-strong)]">
          <div className="border-b border-[var(--border-strong)] px-4 py-2 bg-[var(--bg-subtle)] flex flex-wrap items-center justify-between gap-2 font-mono text-xs">
            <div className="flex items-center gap-3">
              <span className="font-semibold">PATTERNS: {scannedItems.length}</span>
              <span className="text-[#991B1B] dark:text-[#FCA5A5] font-bold">CRITICAL: {expCount}</span>
              <span className="text-[#92400E] dark:text-[#FCD34D] font-bold">POLYNOMIAL: {polyCount}</span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                onClick={handleAutoFixActiveFile}
                disabled={expCount + polyCount === 0}
                title="Replace all vulnerable regexes in the active file with safe deterministic rewrites"
                className="px-2.5 py-1 text-[11px] font-bold border border-[#059669] bg-[#ECFDF5] dark:bg-[#064E3B]/50 text-[#065F46] dark:text-[#6EE7B7] disabled:opacity-40 cursor-pointer"
              >
                AUTO-FIX CODE
              </button>
              <button
                onClick={handleDownloadFixedFile}
                title="Download the patched source file"
                className="px-2.5 py-1 text-[11px] font-bold border border-[var(--border-strong)] bg-[var(--bg-surface)] hover:bg-[var(--bg-inset)] cursor-pointer"
              >
                DOWNLOAD FILE
              </button>
              <button
                onClick={handleExportBatchSarif}
                className="px-2.5 py-1 text-[11px] font-bold border border-[var(--border-strong)] bg-[var(--accent-inv-bg)] text-[var(--accent-inv-fg)] cursor-pointer"
              >
                EXPORT SARIF 2.1
              </button>
            </div>
          </div>

          <div className="overflow-x-auto max-h-[540px] overflow-y-auto">
            <table className="w-full text-left border-collapse font-mono text-xs">
              <thead>
                <tr className="border-b border-[var(--border-strong)] bg-[var(--bg-inset)] text-[10px] text-[var(--text-muted)] uppercase sticky top-0">
                  <th className="py-2 px-3">Location</th>
                  <th className="py-2 px-3">Classification</th>
                  <th className="py-2 px-3">Pattern &amp; Safe Rewrite</th>
                  <th className="py-2 px-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-muted)]">
                {scannedItems.map((item) => {
                  const isExp = item.report.risk_level === 'Exponential';
                  const isPoly = item.report.risk_level === 'Polynomial';
                  return (
                    <tr key={item.id} className="hover:bg-[var(--bg-subtle)]">
                      <td className="py-2.5 px-3 text-[11px] text-[var(--text-muted)]">
                        <div className="truncate max-w-[140px]" title={item.file}>
                          {item.file}
                        </div>
                        <div>L{item.line}</div>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span
                          className={`px-1.5 py-0.5 text-[10px] font-bold border ${
                            isExp
                              ? 'bg-[#FEF2F2] dark:bg-[#7F1D1D]/50 text-[#991B1B] dark:text-[#FCA5A5] border-[#DC2626]'
                              : isPoly
                              ? 'bg-[#FFFBEB] dark:bg-[#78350F]/50 text-[#92400E] dark:text-[#FCD34D] border-[#D97706]'
                              : 'bg-[#ECFDF5] dark:bg-[#064E3B]/50 text-[#065F46] dark:text-[#6EE7B7] border-[#059669]'
                          }`}
                        >
                          {item.report.complexity_notation}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 space-y-1">
                        <div className="font-semibold text-[var(--text-primary)] break-all">/{item.pattern}/</div>
                        {item.report.sanitized_regex && item.report.risk_level !== 'Safe' && (
                          <div className="text-[11px] text-[#059669] dark:text-[#6EE7B7]">
                            Rewrite: {item.report.sanitized_regex}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <button
                          onClick={() => onSelectPattern(item.pattern)}
                          className="px-2 py-1 text-[11px] border border-[var(--border-strong)] bg-[var(--bg-surface)] hover:bg-[var(--bg-inset)] cursor-pointer"
                        >
                          INSPECT →
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <div className="bg-[var(--bg-surface)] border border-[var(--border-strong)]">
        <button
          onClick={() => setShowCliGuide((prev) => !prev)}
          className="w-full px-4 py-2.5 bg-[var(--bg-subtle)] flex items-center justify-between text-xs font-mono font-semibold cursor-pointer"
        >
          <span>CI/CD &amp; NATIVE RUST CLI INTEGRATION</span>
          <span>{showCliGuide ? 'HIDE ▲' : 'SHOW COMMANDS ▼'}</span>
        </button>

        {showCliGuide && (
          <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-4 font-mono text-xs border-t border-[var(--border-strong)]">
            <pre className="p-3 bg-[var(--bg-inset)] border border-[var(--border-muted)] overflow-x-auto">
{`# Build & run native CLI scanner
cargo build --release -p redos-shield-cli
./target/release/redos-shield-cli ./src --sarif --fail-on-vuln > redos.sarif`}
            </pre>
            <pre className="p-3 bg-[var(--bg-inset)] border border-[var(--border-muted)] overflow-x-auto">
{`# GitHub Actions Step
- run: ./target/release/redos-shield-cli ./src --sarif --fail-on-vuln > redos.sarif
- uses: github/codeql-action/upload-sarif@v3
  with: { sarif_file: redos.sarif }`}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
};

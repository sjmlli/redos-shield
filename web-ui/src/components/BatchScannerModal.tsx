import React, { useMemo, useState } from 'react';
import { analyze_regex } from '../wasm-pkg/redos_shield_core';
import type { AnalysisReport, VulnerabilityLevel } from '../types/analyzer';

interface BatchScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectPattern: (pattern: string) => void;
}

export interface ScannedFinding {
  id: string;
  line: number;
  pattern: string;
  sourceContext: string;
  report: AnalysisReport;
}

const SAMPLE_SOURCE_CODE = `// Sample authentication & validation module
import re from 're';

const EMAIL_VALIDATOR = /^([a-zA-Z0-9]+)*@gmail\\.com$/;
const USERNAME_REGEX = /^[a-z0-9_-]{3,16}$/;
const TRIM_WHITESPACE = new RegExp("^\\\\s+|\\\\s+$");
const NESTED_PARSER = re.compile(r"^(a+)+$");
const SAFE_HEX = /^#[0-9a-fA-F]{6}$/;
const POLYNOMIAL_SCAN = /^a*a*a*b$/;
`;

function extractRegexesFromSource(code: string): Array<{ line: number; pattern: string; context: string }> {
  const lines = code.split(/\r?\n/);
  const findings: Array<{ line: number; pattern: string; context: string }> = [];
  const seen = new Set<string>();

  const addFinding = (line: number, rawPattern: string, context: string) => {
    const cleaned = rawPattern.trim();
    if (!cleaned || cleaned.length > 300) return;
    const key = `${line}:${cleaned}`;
    if (seen.has(key)) return;
    seen.add(key);
    findings.push({ line, pattern: cleaned, context: context.trim() });
  };

  lines.forEach((lineText, idx) => {
    const lineNum = idx + 1;
    const trimmed = lineText.trim();
    if (trimmed.startsWith('//') || trimmed.startsWith('#') || trimmed.startsWith('/*')) return;

    const literalRegex = /(?:^|[=(:,[!&|?]\s*)\/((?:\\.|[^\\/\r\n])+)\/[gimsuy]*/g;
    let match: RegExpExecArray | null;
    while ((match = literalRegex.exec(lineText)) !== null) {
      addFinding(lineNum, match[1], lineText);
    }

    const callRegex =
      /(?:new\s+RegExp|RegExp|re\.(?:compile|match|search|findall|sub)|regexp\.MustCompile)\s*\(\s*r?(["'`])((?:\\.|(?!\1)[^\\])*)\1/g;
    while ((match = callRegex.exec(lineText)) !== null) {
      let pat = match[2];
      if (!lineText.slice(match.index, match.index + 20).includes('r"') && !lineText.slice(match.index, match.index + 20).includes("r'")) {
        pat = pat.replace(/\\\\/g, '\\');
      }
      addFinding(lineNum, pat, lineText);
    }
  });

  return findings;
}

const RISK_ORDER: Record<VulnerabilityLevel, number> = {
  Exponential: 0,
  Polynomial: 1,
  Safe: 2,
};

export const BatchScannerModal: React.FC<BatchScannerModalProps> = ({
  isOpen,
  onClose,
  onSelectPattern,
}) => {
  const [sourceCode, setSourceCode] = useState<string>(SAMPLE_SOURCE_CODE);
  const [fileName, setFileName] = useState<string>('sample-auth-service.ts');

  const results: ScannedFinding[] = useMemo(() => {
    if (!isOpen) return [];
    const extracted = extractRegexesFromSource(sourceCode);
    const analyzed: ScannedFinding[] = extracted.map((item, idx) => ({
      id: `${item.line}-${idx}`,
      line: item.line,
      pattern: item.pattern,
      sourceContext: item.context,
      report: analyze_regex(item.pattern) as AnalysisReport,
    }));

    return analyzed.sort((a, b) => {
      const rA = a.report.is_valid_syntax ? RISK_ORDER[a.report.risk_level] : 3;
      const rB = b.report.is_valid_syntax ? RISK_ORDER[b.report.risk_level] : 3;
      return rA !== rB ? rA - rB : a.line - b.line;
    });
  }, [sourceCode, isOpen]);

  if (!isOpen) return null;

  const counts = {
    exponential: results.filter((r) => r.report.is_valid_syntax && r.report.risk_level === 'Exponential').length,
    polynomial: results.filter((r) => r.report.is_valid_syntax && r.report.risk_level === 'Polynomial').length,
    safe: results.filter((r) => r.report.is_valid_syntax && r.report.risk_level === 'Safe').length,
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = (ev) => {
      if (typeof ev.target?.result === 'string') setSourceCode(ev.target.result);
    };
    reader.readAsText(file);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
      <div className="bg-[var(--bg-surface)] border border-[var(--border-strong)] w-full max-w-5xl max-h-[90vh] flex flex-col">
        <div className="border-b border-[var(--border-strong)] px-5 py-3 bg-[var(--bg-subtle)] flex items-center justify-between">
          <div>
            <h2 className="text-xs font-mono font-bold uppercase tracking-wider text-[var(--text-primary)]">
              BATCH SOURCE CODE REGEX SCANNER — {fileName}
            </h2>
            <p className="text-[11px] font-mono text-[var(--text-muted)] mt-0.5">
              Extracts JS/TS literals, RegExp(), Python re.*, and Go regexp patterns for static M² analysis.
            </p>
          </div>
          <button
            onClick={onClose}
            className="text-xs font-mono px-3 py-1 border border-[var(--border-strong)] bg-[var(--bg-surface)] hover:bg-[var(--bg-inset)] cursor-pointer"
          >
            CLOSE [ESC]
          </button>
        </div>

        <div className="p-5 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-5 flex flex-col space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-[11px] font-mono px-2.5 py-1 border border-[var(--border-strong)] bg-[var(--bg-subtle)] hover:bg-[var(--bg-inset)] cursor-pointer">
                UPLOAD SOURCE FILE
                <input
                  type="file"
                  accept=".js,.ts,.jsx,.tsx,.py,.go,.java,.rs,.txt"
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </label>
              <button
                onClick={() => {
                  setFileName('sample-auth-service.ts');
                  setSourceCode(SAMPLE_SOURCE_CODE);
                }}
                className="text-[11px] font-mono underline text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                Load Sample Code
              </button>
            </div>

            <textarea
              value={sourceCode}
              onChange={(e) => setSourceCode(e.target.value)}
              rows={16}
              spellCheck={false}
              className="w-full flex-1 font-mono text-xs bg-[var(--bg-inset)] text-[var(--text-primary)] border border-[var(--border-strong)] p-3 focus:outline-none leading-relaxed"
            />
          </div>

          <div className="lg:col-span-7 flex flex-col space-y-3">
            <div className="grid grid-cols-4 border border-[var(--border-strong)] bg-[var(--bg-inset)] text-center font-mono text-xs">
              <div className="p-2 border-r border-[var(--border-muted)]">
                <div className="text-[10px] text-[var(--text-muted)]">EXTRACTED</div>
                <div className="font-bold mt-0.5">{results.length}</div>
              </div>
              <div className="p-2 border-r border-[var(--border-muted)]">
                <div className="text-[10px] text-[#991B1B] dark:text-[#FCA5A5]">CRITICAL (EDA)</div>
                <div className="font-bold text-[#991B1B] dark:text-[#FCA5A5] mt-0.5">{counts.exponential}</div>
              </div>
              <div className="p-2 border-r border-[var(--border-muted)]">
                <div className="text-[10px] text-[#92400E] dark:text-[#FCD34D]">VULN (IDA)</div>
                <div className="font-bold text-[#92400E] dark:text-[#FCD34D] mt-0.5">{counts.polynomial}</div>
              </div>
              <div className="p-2">
                <div className="text-[10px] text-[#065F46] dark:text-[#6EE7B7]">SAFE</div>
                <div className="font-bold text-[#065F46] dark:text-[#6EE7B7] mt-0.5">{counts.safe}</div>
              </div>
            </div>

            <div className="border border-[var(--border-strong)] overflow-x-auto max-h-[380px]">
              <table className="w-full text-left border-collapse font-mono text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-strong)] bg-[var(--bg-subtle)] text-[10px] text-[var(--text-muted)] uppercase">
                    <th className="py-2 px-2.5">Line</th>
                    <th className="py-2 px-2.5">Pattern</th>
                    <th className="py-2 px-2.5">Complexity</th>
                    <th className="py-2 px-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-muted)]">
                  {results.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="p-6 text-center text-[var(--text-muted)]">
                        No regular expressions detected in source code.
                      </td>
                    </tr>
                  ) : (
                    results.map((item) => {
                      const isExp = item.report.is_valid_syntax && item.report.risk_level === 'Exponential';
                      const isPoly = item.report.is_valid_syntax && item.report.risk_level === 'Polynomial';
                      return (
                        <tr key={item.id} className="hover:bg-[var(--bg-inset)]">
                          <td className="py-2 px-2.5 text-[var(--text-muted)]">L{item.line}</td>
                          <td className="py-2 px-2.5 max-w-[220px] truncate" title={item.pattern}>
                            /{item.pattern}/
                          </td>
                          <td className="py-2 px-2.5">
                            {!item.report.is_valid_syntax ? (
                              <span className="text-[10px] text-[var(--text-muted)]">UNSUPPORTED</span>
                            ) : isExp ? (
                              <span className="px-1.5 py-0.5 text-[10px] font-bold bg-[#FEF2F2] dark:bg-[#7F1D1D]/50 text-[#991B1B] dark:text-[#FCA5A5] border border-[#DC2626]">
                                O(2^n) EDA
                              </span>
                            ) : isPoly ? (
                              <span className="px-1.5 py-0.5 text-[10px] font-bold bg-[#FFFBEB] dark:bg-[#78350F]/50 text-[#92400E] dark:text-[#FCD34D] border border-[#D97706]">
                                O(n^{item.report.polynomial_degree}) IDA
                              </span>
                            ) : (
                              <span className="px-1.5 py-0.5 text-[10px] font-bold bg-[#ECFDF5] dark:bg-[#064E3B]/50 text-[#065F46] dark:text-[#6EE7B7] border border-[#059669]">
                                O(n) SAFE
                              </span>
                            )}
                          </td>
                          <td className="py-2 px-2.5 text-right">
                            <button
                              onClick={() => {
                                onSelectPattern(item.pattern);
                                onClose();
                              }}
                              className="px-2 py-0.5 text-[10px] font-bold border border-[var(--border-strong)] bg-[var(--accent-inv-bg)] text-[var(--accent-inv-fg)] cursor-pointer"
                            >
                              INSPECT
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

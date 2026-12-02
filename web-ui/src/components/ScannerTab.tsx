import React, { useState } from 'react';
import { BatchScannerModal } from './BatchScannerModal';

interface ScannerTabProps {
  onSelectPattern: (pat: string) => void;
}

const CLI_USAGE_SNIPPET = `# 1. Build the standalone Rust CLI binary
cargo build --release -p redos-shield-cli

# 2. Scan an entire codebase directory with colored terminal output
./target/release/redos-shield-cli ./src

# 3. Export SARIF 2.1.0 report & fail CI pipeline on ReDoS vulnerabilities
./target/release/redos-shield-cli ./src --sarif --fail-on-vuln > redos-results.sarif.json`;

const GITHUB_ACTION_SNIPPET = `name: ReDoS-Shield Static Security Gate
on: [push, pull_request]
jobs:
  redos-audit:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: cargo build --release -p redos-shield-cli
      - run: ./target/release/redos-shield-cli ./src --sarif --fail-on-vuln > redos.sarif
      - uses: github/codeql-action/upload-sarif@v3
        if: always()
        with:
          sarif_file: redos.sarif`;

export const ScannerTab: React.FC<ScannerTabProps> = ({ onSelectPattern }) => {
  const [modalOpen, setModalOpen] = useState<boolean>(true);

  return (
    <div className="max-w-[1440px] w-full mx-auto px-6 py-6 space-y-6" dir="ltr">
      <div className="bg-[var(--bg-surface)] border border-[var(--border-strong)] p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xs font-mono font-bold uppercase tracking-wider text-[var(--text-primary)]">
            SOURCE CODE &amp; CI/CD STATIC SCANNER
          </h2>
          <p className="text-xs font-mono text-[var(--text-muted)] mt-1">
            Scan files directly in your browser via WebAssembly or integrate the native Rust CLI into GitHub Actions.
          </p>
        </div>

        <button
          onClick={() => setModalOpen(true)}
          className="px-4 py-2 text-xs font-mono font-bold border border-[var(--border-strong)] bg-[var(--accent-inv-bg)] text-[var(--accent-inv-fg)] cursor-pointer"
        >
          OPEN BROWSER CODE SCANNER
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-[var(--bg-surface)] border border-[var(--border-strong)]">
          <div className="border-b border-[var(--border-strong)] px-4 py-2 bg-[var(--bg-subtle)] text-[11px] font-mono font-semibold uppercase">
            NATIVE RUST CLI USAGE (TERMINAL)
          </div>
          <pre className="p-4 text-xs font-mono bg-[var(--bg-inset)] text-[var(--text-primary)] overflow-x-auto leading-relaxed">
            {CLI_USAGE_SNIPPET}
          </pre>
        </section>

        <section className="bg-[var(--bg-surface)] border border-[var(--border-strong)]">
          <div className="border-b border-[var(--border-strong)] px-4 py-2 bg-[var(--bg-subtle)] text-[11px] font-mono font-semibold uppercase">
            GITHUB ACTIONS CI/CD GATE (SARIF 2.1.0)
          </div>
          <pre className="p-4 text-xs font-mono bg-[var(--bg-inset)] text-[var(--text-primary)] overflow-x-auto leading-relaxed">
            {GITHUB_ACTION_SNIPPET}
          </pre>
        </section>
      </div>

      <BatchScannerModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        onSelectPattern={onSelectPattern}
      />
    </div>
  );
};

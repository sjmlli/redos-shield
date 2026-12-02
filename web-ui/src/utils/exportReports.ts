import type { AnalysisReport } from '../types/analyzer';

function triggerDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportAsJson(pattern: string, report: AnalysisReport) {
  const payload = {
    tool: 'ReDoS-Shield',
    timestamp: new Date().toISOString(),
    pattern,
    classification: {
      risk_level: report.risk_level,
      complexity: report.complexity_notation,
      polynomial_degree: report.polynomial_degree,
    },
    automata_metrics: {
      epsilon_free_nfa_states: report.nfa_nodes.length,
      product_m2_states: report.product_nodes.length,
      minimized_dfa_states: report.dfa_nodes.length,
    },
    remediation: {
      deterministic_rewrite: report.sanitized_regex,
    },
    witness:
      report.risk_level !== 'Safe'
        ? {
            prefix: report.exploit_prefix,
            pump: report.exploit_pump,
            suffix: report.exploit_suffix,
            sample_payload: report.full_exploit_string,
          }
        : null,
  };
  triggerDownload('redos-shield-report.json', JSON.stringify(payload, null, 2), 'application/json');
}

export function exportAsMarkdown(pattern: string, report: AnalysisReport) {
  const md = [
    `# ReDoS-Shield Security Analysis Report`,
    ``,
    `- **Generated:** ${new Date().toISOString()}`,
    `- **Target Pattern:** \`/${pattern}/\``,
    `- **Risk Classification:** **${report.risk_level.toUpperCase()}** (\`${report.complexity_notation}\`)`,
    `- **Analysis Time (Rust/Wasm):** ${report.rust_execution_time_us} µs`,
    ``,
    `## Automata State Metrics`,
    `| Model | States (|Q|) | Transitions (|δ|) |`,
    `| :--- | :---: | :---: |`,
    `| ε-Free NFA | ${report.nfa_nodes.length} | ${report.nfa_edges.length} |`,
    `| Product M² | ${report.product_nodes.length} | ${report.product_edges.length} |`,
    `| Minimized DFA | ${report.dfa_nodes.length} | ${report.dfa_edges.length} |`,
    ``,
    `## Deterministic Remediation`,
    report.sanitized_regex
      ? `Recommended linear-time equivalent:\n\`\`\`regex\n${report.sanitized_regex}\n\`\`\``
      : `No deterministic rewrite required or DFA state limit reached.`,
    ``,
    ...(report.risk_level !== 'Safe'
      ? [
          `## Adversarial Witness String ($w = u \\cdot v^n \\cdot z$)`,
          `- **Prefix ($u$):** \`${JSON.stringify(report.exploit_prefix)}\``,
          `- **Pump ($v$):** \`${JSON.stringify(report.exploit_pump)}\``,
          `- **Suffix ($z$):** \`${JSON.stringify(report.exploit_suffix)}\``,
          `- **Sample Payload:** \`${report.full_exploit_string}\``,
        ]
      : []),
  ].join('\n');

  triggerDownload('redos-shield-advisory.md', md, 'text/markdown');
}

export function exportAsSarif(pattern: string, report: AnalysisReport) {
  const isVuln = report.risk_level !== 'Safe';
  const sarif = {
    $schema:
      'https://raw.githubusercontent.com/oasis-tcs/sarif-spec/master/Schemata/sarif-schema-2.1.0.json',
    version: '2.1.0',
    runs: [
      {
        tool: {
          driver: {
            name: 'ReDoS-Shield',
            version: '1.0.0',
            informationUri: 'https://github.com/redos-shield',
            rules: [
              {
                id: 'REDOS-001',
                name: 'ExponentialBacktrackingAmbiguity',
                shortDescription: { text: 'Exponential ReDoS Ambiguity (EDA / O(2^n))' },
                defaultConfiguration: { level: 'error' },
              },
              {
                id: 'REDOS-002',
                name: 'PolynomialBacktrackingAmbiguity',
                shortDescription: { text: 'Polynomial ReDoS Ambiguity (IDA / O(n^k))' },
                defaultConfiguration: { level: 'warning' },
              },
            ],
          },
        },
        results: isVuln
          ? [
              {
                ruleId: report.risk_level === 'Exponential' ? 'REDOS-001' : 'REDOS-002',
                level: report.risk_level === 'Exponential' ? 'error' : 'warning',
                message: {
                  text: `Regular expression /${pattern}/ exhibits ${report.complexity_notation}. Suggested deterministic rewrite: ${report.sanitized_regex ?? 'N/A'}`,
                },
                locations: [
                  {
                    physicalLocation: {
                      artifactLocation: { uri: 'regex-pattern-input' },
                      region: { startLine: 1, startColumn: 1 },
                    },
                  },
                ],
              },
            ]
          : [],
      },
    ],
  };

  triggerDownload(
    'redos-shield.sarif.json',
    JSON.stringify(sarif, null, 2),
    'application/sarif+json'
  );
}

export type VulnerabilityLevel = 'Safe' | 'Polynomial' | 'Exponential';

export interface GraphNode {
  id: number;
  label: string;
  is_start: boolean;
  is_accept: boolean;
  is_vulnerable: boolean;
}

export interface GraphEdge {
  from: number;
  to: number;
  label: string;
  is_vulnerable_loop: boolean;
}

export interface ProductGraphNode {
  id: number;
  label: string;
  is_diagonal: boolean;
  is_start: boolean;
  is_vulnerable: boolean;
}

export interface ProductGraphEdge {
  from: number;
  to: number;
  label: string;
  is_vulnerable_loop: boolean;
}

export interface AnalysisReport {
  is_valid_syntax: boolean;
  error_message: string | null;
  risk_level: VulnerabilityLevel;
  polynomial_degree: number;
  complexity_notation: string;
  exploit_prefix: string;
  exploit_pump: string;
  exploit_suffix: string;
  full_exploit_string: string;
  sanitized_regex: string | null;
  valid_samples: string[];
  nfa_nodes: GraphNode[];
  nfa_edges: GraphEdge[];
  dfa_nodes: GraphNode[];
  dfa_edges: GraphEdge[];
  product_nodes: ProductGraphNode[];
  product_edges: ProductGraphEdge[];
  rust_execution_time_us: number;
}

export interface MatcherBenchmarkResult {
  matched: boolean;
  execution_time_ms: number;
  error: string | null;
}

export interface CvePreset {
  id: string;
  name: string;
  package: string;
  pattern: string;
  description: string;
}

export const CVE_PRESETS: CvePreset[] = [
  {
    id: 'classic-nested',
    name: 'Classic Nested Quantifier',
    package: 'Textbook EDA',
    pattern: '^(a+)+$',
    description: 'Canonical catastrophic backtracking via nested unbounded quantifiers.',
  },
  {
    id: 'overlapping-alt',
    name: 'Overlapping Alternation Email',
    package: 'Validation Filter',
    pattern: '^([a-zA-Z0-9]+)*@gmail\\.com$',
    description: 'Exponential ambiguity inside quantified username group when suffix fails.',
  },
  {
    id: 'polynomial-ida-3',
    name: 'Chained Overlapping Loops (O(n³))',
    package: 'IDA Degree-3 Benchmark',
    pattern: '^a*a*a*b$',
    description: 'Three sequential overlapping loops producing cubic O(n^3) backtracking.',
  },
  {
    id: 'cve-2021-3807',
    name: 'CVE-2021-3807 (ansi-regex)',
    package: 'ansi-regex < 5.0.1',
    pattern: '[\\u001B\\u009B][[\\]()#;?]*(?:(?:(?:[a-zA-Z\\d]*(?:;[-a-zA-Z\\d\\/#&.:=?%@~_]*)*)?\\u0007)|(?:(?:\\d{1,4}(?:;\\d{0,4})*)?[\\dA-PR-TZcf-ntqry=><~]))',
    description: 'High-severity ReDoS in ANSI escape code stripping utility in Node.js ecosystem.',
  },
  {
    id: 'cve-2021-3749',
    name: 'CVE-2021-3749 (axios trim)',
    package: 'axios < 0.21.2',
    pattern: '^\\s+|\\s+$',
    description: 'Polynomial backtracking on leading/trailing whitespace trimming with large inputs.',
  },
  {
    id: 'cve-2020-7720',
    name: 'CVE-2020-7720 (node-forge)',
    package: 'node-forge < 0.10.0',
    pattern: '^([a-zA-Z][a-zA-Z0-9+.-]*):([^?#]*)(\\?([^#]*))?(#(.*))?$',
    description: 'Ambiguous URI scheme and path parsing leading to polynomial/super-linear slowdown.',
  },
  {
    id: 'cve-2022-25858',
    name: 'CVE-2022-25858 (terser)',
    package: 'terser < 5.14.2',
    pattern: '^\\s*\\/\\*\\*?([^*]|\\*+[^*/])*\\*+\\/\\s*$',
    description: 'Catastrophic backtracking on malformed JSDoc multi-line comment blocks.',
  },
];

export interface TraceEdge {
  from: number;
  to: number;
}

export interface DfaTraceResult {
  matched: boolean;
  visited_states: number[];
  traversed_edges: TraceEdge[];
  final_state: number | null;
  consumed_chars: number;
  error: string | null;
}

export interface BacktrackStep {
  step_index: number;
  state_id: number;
  char_index: number;
  action: 'ENTER' | 'MATCH' | 'BACKTRACK' | 'ACCEPT';
  stack_depth: number;
}

export interface BacktrackSimulationResult {
  matched: boolean;
  total_steps: number;
  backtrack_count: number;
  max_stack_depth: number;
  truncated: boolean;
  trace: BacktrackStep[];
}

export interface EquivalenceResult {
  are_equivalent: boolean;
  counterexample: string | null;
  matches_first: boolean;
  matches_second: boolean;
  dfa1_states: number;
  dfa2_states: number;
  error: string | null;
}

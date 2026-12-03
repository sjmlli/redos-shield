<p align="center">
  <h1 align="center">🛡️ ReDoS-Shield</h1>
  <p align="center"><b>Static Automata Ambiguity Analyzer, Adversarial Witness Synthesizer & Linear DFA Compiler</b></p>
  <p align="center">
    <a href="https://redos-shield.vercel.app"><img src="https://img.shields.io/badge/🚀_Live_Demo-Vercel-blue?style=for-the-badge" alt="Live Demo"></a>
    <img src="https://img.shields.io/badge/Rust-000000?style=for-the-badge&logo=rust&logoColor=white" alt="Rust">
    <img src="https://img.shields.io/badge/WebAssembly-654FF0?style=for-the-badge&logo=webassembly&logoColor=white" alt="WASM">
    <img src="https://img.shields.io/badge/React-20232A?style=for-the-badge&logo=react&logoColor=61DAFB" alt="React">
    <img src="https://img.shields.io/badge/TypeScript-007ACC?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript">
  </p>
</p>

---

## 🌟 Overview

**ReDoS-Shield** is a formal verification and security analysis workbench designed for Regular Expressions. Built with a zero-dependency Rust automata engine compiled to **WebAssembly (`wasm32`)** and paired with an engineering-grade **React + TypeScript** workbench, it statically detects Regular Expression Denial of Service (ReDoS) vulnerabilities, synthesizes minimal adversarial witness strings, rewrites vulnerable expressions into guaranteed linear-time equivalents, and benchmarks backtracking engines against $O(n)$ DFA execution.

🌐 **Experience it live:** [redos-shield.vercel.app](https://redos-shield.vercel.app)

---

## ✨ Key Capabilities

* 🔍 **Static Ambiguity Classification:** Exact detection of Exponential ($O(2^n)$), Polynomial ($O(n^k)$), and Linear ($O(n)$) time complexities using product automata.
* 🧬 **Adversarial Witness Synthesis:** Generates concrete attack strings ($w = u \cdot v^n \cdot z$) capable of triggering catastrophic backtracking in standard VM-based regex engines (V8, Python `re`, PCRE).
* ⚙️ **Linear-Time DFA Sanitization:** Compiles vulnerable NFAs into minimal DFAs and extracts equivalent $O(n)$ expressions via GNFA state elimination.
* 🐞 **Interactive Backtracking Debugger:** Step-by-step visualization of VM instruction pointers, backtracking stack frames, and explosion thresholds inside an isolated Web Worker sandbox with a safety kill-switch.
* 📂 **Codebase Scanner & CI/CD Integration:** Scans source files for vulnerable regex literals/constructors, provides one-click auto-fixes, and exports industry-standard **SARIF 2.1**, Markdown, JSON, and HTML audit reports.

---

## 🔬 Theoretical Foundation

### 1. Product Automaton ($M^2 = M \times M$) & Tarjan SCC Analysis
Given a regular expression $R$, the engine constructs a Thompson NFA, eliminates $\varepsilon$-transitions via $\varepsilon$-closure, and forms the reachable product automaton $M^2 = M \times M$ over intersected character intervals:
* 📈 **Exponential Degree of Ambiguity — EDA ($O(2^n)$):** Detected when a Strongly Connected Component (SCC) in $M^2$ contains both a diagonal state $(q,q)$ and an off-diagonal state $(p,q)$ ($p \neq q$). This proves the existence of two distinct cycles over the same substring $v$ starting and ending at state $q$.
* 📊 **Infinite / Polynomial Degree of Ambiguity — IDA ($O(n^k)$):** Detected when non-trivial SCCs exist strictly off-diagonal in $M^2$ without linking back to a diagonal state. The exact polynomial exponent $k$ is computed via longest-path dynamic programming over the condensation DAG of $M^2$.
* ✅ **Unambiguous ($O(n)$):** No non-trivial off-diagonal SCCs exist in $M^2$.

### 2. Adversarial Witness Synthesis ($w = u \cdot v^n \cdot z$)
For any vulnerable pattern, BFS traversal on $M^2$ extracts:
1. 🏁 **Prefix ($u$):** Shortest path from $(q_0, q_0)$ to the ambiguous SCC anchor.
2. 🔄 **Pump ($v$):** Shortest cycle traversing the ambiguous SCC.
3. 💥 **Killer Suffix ($z$):** Minimal character outside the accepting transition sets of active states after $u \cdot v^n$, forcing backtracking engines to exhaust all paths before failing.

### 3. Deterministic Sanitization via GNFA State Elimination
Vulnerable NFAs are converted via Powerset Construction into a DFA, minimized using Hopcroft's Partition Refinement, and transformed back into an equivalent linear-time regular expression using Generalized NFA (GNFA) state elimination.

---

## 🧪 CVE Corpus & Verification Suite

The engine is validated against real-world vulnerable patterns from the **CVE Corpus** (including `CVE-2017-16114`, `CVE-2018-3721`, `CVE-2021-3807`, and `CVE-2022-25883`) in `core-engine/tests/cve_corpus.rs`:

| Pattern | Vulnerability Class | Complexity | Synthesized Witness ($u \cdot v^n \cdot z$) | Sanitized Equivalent |
| :--- | :--- | :--- | :--- | :--- |
| `^(a+)+$` | Nested Quantifiers (EDA) | $O(2^n)$ | `"a".repeat(n) + "!"` | `^a+$` |
| `^([a-zA-Z0-9]+)*@gmail\.com$` | Overlapping Repetition (EDA) | $O(2^n)$ | `"a".repeat(n) + "!"` | `^[0-9A-Za-z]*@gmail\.com$` |
| `^\s+\|\s+$` | Overlapping Alternation (IDA) | $O(n^2)$ | `" ".repeat(n) + "!"` | `[\t-\r ]+` |
| `^a*a*a*b$` | Chained Quantifiers (IDA) | $O(n^3)$ | `"a".repeat(n) + "!"` | `^a*b$` |

---

## 🗂️ Project Architecture

```text
redos-shield/
├── core-engine/                  # 🦀 Rust static analysis & automata library
│   ├── src/
│   │   ├── parser.rs             # Recursive-descent AST parser & ASCII interval normalizer
│   │   ├── nfa.rs                # Thompson NFA construction & epsilon-closure elimination
│   │   ├── analyzer.rs           # M^2 product construction, Tarjan SCC, IDA degree & witness synthesis
│   │   ├── dfa.rs                # Subset construction, Hopcroft minimization & GNFA state elimination
│   │   ├── matcher.rs            # Guaranteed O(n) binary-search interval DFA matcher
│   │   └── lib.rs                # wasm-bindgen FFI bridge
│   └── tests/cve_corpus.rs       # Integration tests against real-world CVE patterns
├── cli-scanner/                  # 💻 Native Rust CLI scanner with SARIF 2.1 output
├── web-ui/                       # ⚛️ React + TypeScript + Tailwind technical workbench
│   └── src/
│       ├── components/           # Formal state diagrams (NFA / M^2 / DFA) & SVG growth charts
│       └── workers/              # Isolated Web Worker sandbox with kill-switch for JS RegExp
└── scripts/
    └── build-wasm.sh             # 🛠️ wasm-pack compilation pipeline

```
## 🚀 Getting Started & Local Development

### Prerequisites
* [Rust Toolchain](https://www.rust-lang.org/tools/install) (`rustc` & `cargo`)
* [wasm-pack](https://rustwasm.github.io/wasm-pack/installer/)
* [Node.js](https://nodejs.org/) (v18+) & `npm`

### 1. Run Unit & CVE Corpus Tests
```bash
cd core-engine
cargo test --test cve_corpus
cargo test
cargo clippy -- -D warnings
```

### 2. Compile Rust Core to WebAssembly
```bash
cd ..
./scripts/build-wasm.sh
```

### 3. Launch Web UI Workbench
```bash
cd web-ui
npm install
npm run dev
```

---

## 🛡️ License
Distributed under the MIT License. See [LICENSE](./LICENSE) for more information.

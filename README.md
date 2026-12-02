# ReDoS-Shield

**Static Automata Ambiguity Analyzer, Adversarial Witness Synthesizer & Linear DFA Compiler**

ReDoS-Shield is a formal verification and security analysis tool for Regular Expressions. Built with a zero-dependency **Rust** automata engine compiled to **WebAssembly (`wasm32`)** and paired with an engineering-grade **React + TypeScript** workbench, it statically detects Regular Expression Denial of Service (ReDoS) vulnerabilities, synthesizes minimal adversarial witness strings, rewrites vulnerable expressions into deterministic equivalents, and benchmarks backtracking engines against guaranteed $O(n)$ DFA execution.

---

## Theoretical Foundation

### 1. Product Automaton ($M^2 = M \times M$) & Tarjan SCC Analysis
Given a regular expression $R$, the engine constructs a Thompson NFA, eliminates $\varepsilon$-transitions via $\varepsilon$-closure, and forms the reachable product automaton $M^2 = M \times M$ over intersected character intervals:

- **Exponential Degree of Ambiguity — EDA ($O(2^n)$):** Detected when a Strongly Connected Component (SCC) in $M^2$ contains both a diagonal state $(q, q)$ and an off-diagonal state $(p, q)$ ($p \neq q$). This proves the existence of two distinct cycles over the same substring $v$ starting and ending at state $q$.
- **Infinite / Polynomial Degree of Ambiguity — IDA ($O(n^k)$):** Detected when non-trivial SCCs exist strictly off the diagonal in $M^2$ without linking back to a diagonal state. The exact polynomial exponent $k$ is computed via longest-path dynamic programming over the condensation DAG of $M^2$.
- **Unambiguous ($O(n)$):** No non-trivial off-diagonal SCCs exist in $M^2$.

### 2. Adversarial Witness Synthesis ($w = u \cdot v^n \cdot z$)
For any vulnerable pattern, BFS traversal on $M^2$ extracts:
1. **Prefix ($u$):** Shortest path from $(q_0, q_0)$ to the ambiguous SCC anchor.
2. **Pump ($v$):** Shortest cycle traversing the ambiguous SCC.
3. **Killer Suffix ($z$):** Minimal character outside the accepting transition set of active states after $u \cdot v^n$, forcing backtracking engines to exhaust all paths before failing.

### 3. Deterministic Sanitization via GNFA State Elimination
Vulnerable NFAs are converted via Powerset Construction into a DFA, minimized using **Hopcroft's Partition Refinement**, and converted back into an equivalent linear-time regular expression using **Generalized NFA (GNFA)** state elimination.

---

## Architecture

```text
redos-shield/
├── core-engine/                  # Rust static analysis & automata library
│   ├── src/
│   │   ├── parser.rs             # Recursive-descent AST parser & ASCII interval normalizer
│   │   ├── nfa.rs                # Thompson NFA construction & epsilon-closure elimination
│   │   ├── analyzer.rs           # M^2 product construction, Tarjan SCC, IDA degree & witness synthesis
│   │   ├── dfa.rs                # Subset construction, Hopcroft minimization & GNFA state elimination
│   │   ├── matcher.rs            # Guaranteed O(n) binary-search interval DFA matcher
│   │   └── lib.rs                # wasm-bindgen FFI bridge
│   └── tests/cve_corpus.rs       # Integration tests against real-world CVE patterns
├── web-ui/                       # React + TypeScript + Tailwind technical workbench
│   └── src/
│       ├── components/           # Formal state diagrams (NFA / M^2 / DFA) & SVG growth charts
│       └── workers/              # Isolated Web Worker sandbox with kill-switch for JS RegExp
└── scripts/
    └── build-wasm.sh             # wasm-pack compilation pipeline
cd core-engine
cargo test
cargo clippy -- -D warnings
cd ..
./scripts/build-wasm.sh
cd web-ui
npm install
npm run dev

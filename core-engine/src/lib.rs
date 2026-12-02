pub mod analyzer;
pub mod backtrack;
pub mod dfa;
pub mod equivalence;
pub mod matcher;
pub mod nfa;
pub mod parser;

use analyzer::{analyze_nfa, ProductGraphEdge, ProductGraphNode, VulnerabilityLevel};
use backtrack::{simulate_backtracking, BacktrackSimulationResult};
use dfa::{format_ranges_label, Dfa};
use equivalence::{check_dfa_equivalence, generate_valid_samples, EquivalenceResult};
use matcher::{match_dfa, trace_dfa, DfaTraceResult};
use nfa::{Nfa, TransitionLabel};
use parser::parse_regex;
use serde::Serialize;
use wasm_bindgen::prelude::*;

#[derive(Serialize)]
pub struct GraphNode {
    pub id: usize,
    pub label: String,
    pub is_start: bool,
    pub is_accept: bool,
    pub is_vulnerable: bool,
}

#[derive(Serialize)]
pub struct GraphEdge {
    pub from: usize,
    pub to: usize,
    pub label: String,
    pub is_vulnerable_loop: bool,
}

#[derive(Serialize)]
pub struct AnalysisReport {
    pub is_valid_syntax: bool,
    pub error_message: Option<String>,
    pub risk_level: VulnerabilityLevel,
    pub polynomial_degree: usize,
    pub complexity_notation: String,
    pub exploit_prefix: String,
    pub exploit_pump: String,
    pub exploit_suffix: String,
    pub full_exploit_string: String,
    pub sanitized_regex: Option<String>,
    pub valid_samples: Vec<String>,
    pub nfa_nodes: Vec<GraphNode>,
    pub nfa_edges: Vec<GraphEdge>,
    pub dfa_nodes: Vec<GraphNode>,
    pub dfa_edges: Vec<GraphEdge>,
    pub product_nodes: Vec<ProductGraphNode>,
    pub product_edges: Vec<ProductGraphEdge>,
    pub rust_execution_time_us: u64,
}

#[derive(Serialize)]
pub struct MatcherBenchmarkResult {
    pub matched: bool,
    pub execution_time_ms: f64,
    pub error: Option<String>,
}

#[wasm_bindgen]
pub fn analyze_regex(pattern: &str) -> JsValue {
    let start_us = current_time_us();

    let ast = match parse_regex(pattern) {
        Ok(ast) => ast,
        Err(err) => {
            let report = AnalysisReport {
                is_valid_syntax: false,
                error_message: Some(err.to_string()),
                risk_level: VulnerabilityLevel::Safe,
                polynomial_degree: 1,
                complexity_notation: "Invalid Syntax".to_string(),
                exploit_prefix: String::new(),
                exploit_pump: String::new(),
                exploit_suffix: String::new(),
                full_exploit_string: String::new(),
                sanitized_regex: None,
                valid_samples: Vec::new(),
                nfa_nodes: Vec::new(),
                nfa_edges: Vec::new(),
                dfa_nodes: Vec::new(),
                dfa_edges: Vec::new(),
                product_nodes: Vec::new(),
                product_edges: Vec::new(),
                rust_execution_time_us: current_time_us().saturating_sub(start_us),
            };
            return serde_wasm_bindgen::to_value(&report).unwrap();
        }
    };

    let nfa = Nfa::from_ast(&ast).to_epsilon_free();
    let vuln = analyze_nfa(&nfa);

    let nfa_nodes: Vec<GraphNode> = nfa
        .states
        .iter()
        .map(|s| GraphNode {
            id: s.id,
            label: format!("q{}", s.id),
            is_start: s.id == nfa.start,
            is_accept: s.is_accept,
            is_vulnerable: vuln.vulnerable_states.contains(&s.id),
        })
        .collect();

    let mut nfa_edges = Vec::new();
    for state in &nfa.states {
        for edge in &state.edges {
            if let TransitionLabel::Range(s, e) = edge.label {
                nfa_edges.push(GraphEdge {
                    from: state.id,
                    to: edge.to,
                    label: format_ranges_label(&[(s, e)]),
                    is_vulnerable_loop: vuln.vulnerable_edges.contains(&(state.id, edge.to)),
                });
            }
        }
    }

    let (dfa_nodes, dfa_edges, sanitized_regex, valid_samples, dfa_warning) = match Dfa::from_nfa(&nfa) {
        Ok(dfa) => {
            let samples = generate_valid_samples(&dfa, 6);
            let nodes: Vec<GraphNode> = dfa
                .states
                .iter()
                .map(|s| GraphNode {
                    id: s.id,
                    label: format!("S{}", s.id),
                    is_start: s.id == dfa.start,
                    is_accept: s.is_accept,
                    is_vulnerable: false,
                })
                .collect();

            let mut edges = Vec::new();
            for st in &dfa.states {
                for ed in &st.edges {
                    edges.push(GraphEdge {
                        from: st.id,
                        to: ed.to,
                        label: format_ranges_label(&ed.ranges),
                        is_vulnerable_loop: false,
                    });
                }
            }

            let sanitized = dfa.to_sanitized_regex();
            (nodes, edges, sanitized, samples, None)
        }
        Err(err) => (Vec::new(), Vec::new(), None, Vec::new(), Some(err.to_string())),
    };

    let elapsed_us = current_time_us().saturating_sub(start_us);

    let report = AnalysisReport {
        is_valid_syntax: true,
        error_message: dfa_warning,
        risk_level: vuln.risk_level,
        polynomial_degree: vuln.polynomial_degree,
        complexity_notation: vuln.complexity_notation,
        exploit_prefix: vuln.exploit_prefix,
        exploit_pump: vuln.exploit_pump,
        exploit_suffix: vuln.exploit_suffix,
        full_exploit_string: vuln.full_exploit_string,
        sanitized_regex,
        valid_samples,
        nfa_nodes,
        nfa_edges,
        dfa_nodes,
        dfa_edges,
        product_nodes: vuln.product_nodes,
        product_edges: vuln.product_edges,
        rust_execution_time_us: elapsed_us,
    };

    serde_wasm_bindgen::to_value(&report).unwrap()
}

#[wasm_bindgen]
pub fn run_dfa_matcher(pattern: &str, input: &str) -> JsValue {
    let ast = match parse_regex(pattern) {
        Ok(a) => a,
        Err(e) => {
            return serde_wasm_bindgen::to_value(&MatcherBenchmarkResult {
                matched: false,
                execution_time_ms: 0.0,
                error: Some(e.to_string()),
            })
            .unwrap();
        }
    };

    let nfa = Nfa::from_ast(&ast).to_epsilon_free();
    let dfa = match Dfa::from_nfa(&nfa) {
        Ok(d) => d,
        Err(e) => {
            return serde_wasm_bindgen::to_value(&MatcherBenchmarkResult {
                matched: false,
                execution_time_ms: 0.0,
                error: Some(e.to_string()),
            })
            .unwrap();
        }
    };

    let t0 = current_time_ms();
    let matched = match_dfa(&dfa, input);
    let t1 = current_time_ms();

    serde_wasm_bindgen::to_value(&MatcherBenchmarkResult {
        matched,
        execution_time_ms: (t1 - t0).max(0.0),
        error: None,
    })
    .unwrap()
}

#[wasm_bindgen]
pub fn trace_dfa_execution(pattern: &str, input: &str) -> JsValue {
    let ast = match parse_regex(pattern) {
        Ok(a) => a,
        Err(e) => {
            return serde_wasm_bindgen::to_value(&DfaTraceResult {
                matched: false,
                visited_states: Vec::new(),
                traversed_edges: Vec::new(),
                final_state: None,
                consumed_chars: 0,
                error: Some(e.to_string()),
            })
            .unwrap();
        }
    };

    let nfa = Nfa::from_ast(&ast).to_epsilon_free();
    let dfa = match Dfa::from_nfa(&nfa) {
        Ok(d) => d,
        Err(e) => {
            return serde_wasm_bindgen::to_value(&DfaTraceResult {
                matched: false,
                visited_states: Vec::new(),
                traversed_edges: Vec::new(),
                final_state: None,
                consumed_chars: 0,
                error: Some(e.to_string()),
            })
            .unwrap();
        }
    };

    let trace = trace_dfa(&dfa, input);
    serde_wasm_bindgen::to_value(&trace).unwrap()
}

#[wasm_bindgen]
pub fn simulate_nfa_backtracking(pattern: &str, input: &str, max_steps: usize) -> JsValue {
    let ast = match parse_regex(pattern) {
        Ok(a) => a,
        Err(_) => {
            return serde_wasm_bindgen::to_value(&BacktrackSimulationResult {
                matched: false,
                total_steps: 0,
                backtrack_count: 0,
                max_stack_depth: 0,
                truncated: false,
                trace: Vec::new(),
            })
            .unwrap();
        }
    };

    let nfa = Nfa::from_ast(&ast).to_epsilon_free();
    let sim = simulate_backtracking(&nfa, input, max_steps);
    serde_wasm_bindgen::to_value(&sim).unwrap()
}

fn current_time_ms() -> f64 {
    #[cfg(target_arch = "wasm32")]
    {
        if let Some(window) = web_sys::window() {
            if let Some(perf) = window.performance() {
                return perf.now();
            }
        }
        js_sys::Date::now()
    }
    #[cfg(not(target_arch = "wasm32"))]
    {
        use std::time::{SystemTime, UNIX_EPOCH};
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_secs_f64() * 1000.0)
            .unwrap_or(0.0)
    }
}

fn current_time_us() -> u64 {
    (current_time_ms() * 1000.0) as u64
}

#[wasm_bindgen]
pub fn check_regex_equivalence(pattern1: &str, pattern2: &str) -> JsValue {
    let ast1 = match parse_regex(pattern1) {
        Ok(a) => a,
        Err(e) => {
            return serde_wasm_bindgen::to_value(&EquivalenceResult {
                are_equivalent: false,
                counterexample: None,
                matches_first: false,
                matches_second: false,
                dfa1_states: 0,
                dfa2_states: 0,
                error: Some(format!("Pattern 1 syntax error: {e}")),
            })
            .unwrap();
        }
    };

    let ast2 = match parse_regex(pattern2) {
        Ok(a) => a,
        Err(e) => {
            return serde_wasm_bindgen::to_value(&EquivalenceResult {
                are_equivalent: false,
                counterexample: None,
                matches_first: false,
                matches_second: false,
                dfa1_states: 0,
                dfa2_states: 0,
                error: Some(format!("Pattern 2 syntax error: {e}")),
            })
            .unwrap();
        }
    };

    let nfa1 = Nfa::from_ast(&ast1).to_epsilon_free();
    let nfa2 = Nfa::from_ast(&ast2).to_epsilon_free();

    let dfa1 = match Dfa::from_nfa(&nfa1) {
        Ok(d) => d,
        Err(e) => {
            return serde_wasm_bindgen::to_value(&EquivalenceResult {
                are_equivalent: false,
                counterexample: None,
                matches_first: false,
                matches_second: false,
                dfa1_states: 0,
                dfa2_states: 0,
                error: Some(format!("Pattern 1 DFA error: {e}")),
            })
            .unwrap();
        }
    };

    let dfa2 = match Dfa::from_nfa(&nfa2) {
        Ok(d) => d,
        Err(e) => {
            return serde_wasm_bindgen::to_value(&EquivalenceResult {
                are_equivalent: false,
                counterexample: None,
                matches_first: false,
                matches_second: false,
                dfa1_states: 0,
                dfa2_states: 0,
                error: Some(format!("Pattern 2 DFA error: {e}")),
            })
            .unwrap();
        }
    };

    let res = check_dfa_equivalence(&dfa1, &dfa2);
    serde_wasm_bindgen::to_value(&res).unwrap()
}

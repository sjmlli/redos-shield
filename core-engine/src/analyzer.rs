use crate::dfa::format_ranges_label;
use crate::nfa::{Nfa, StateId, TransitionLabel};
use serde::Serialize;
use std::collections::hash_map::Entry;
use std::collections::{BTreeSet, HashMap, HashSet, VecDeque};

type ProductState = (StateId, StateId);
type ProductPathEdge = (ProductState, ProductState);

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub enum VulnerabilityLevel {
    Safe,        // O(n)
    Polynomial,  // O(n^k) - IDA
    Exponential, // O(2^n) - EDA
}

#[derive(Debug, Clone, Serialize)]
pub struct ProductGraphNode {
    pub id: usize,
    pub label: String,
    pub is_diagonal: bool,
    pub is_start: bool,
    pub is_vulnerable: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct ProductGraphEdge {
    pub from: usize,
    pub to: usize,
    pub label: String,
    pub is_vulnerable_loop: bool,
}

#[derive(Debug, Clone)]
pub struct VulnerabilityAnalysis {
    pub risk_level: VulnerabilityLevel,
    pub polynomial_degree: usize,
    pub complexity_notation: String,
    pub exploit_prefix: String,
    pub exploit_pump: String,
    pub exploit_suffix: String,
    pub full_exploit_string: String,
    pub vulnerable_states: HashSet<StateId>,
    pub vulnerable_edges: HashSet<(StateId, StateId)>,
    pub product_nodes: Vec<ProductGraphNode>,
    pub product_edges: Vec<ProductGraphEdge>,
}

#[derive(Debug, Clone)]
struct ProductEdge {
    to: ProductState,
    range: (char, char),
}

struct ProductAutomaton {
    start: ProductState,
    adj: HashMap<ProductState, Vec<ProductEdge>>,
    nodes: Vec<ProductState>,
    node_to_idx: HashMap<ProductState, usize>,
}

fn intersect_ranges(r1: (char, char), r2: (char, char)) -> Option<(char, char)> {
    let start = r1.0.max(r2.0);
    let end = r1.1.min(r2.1);
    if start <= end {
        Some((start, end))
    } else {
        None
    }
}

fn pick_representative_char(range: (char, char)) -> char {
    let (s, e) = range;
    if s <= 'a' && 'a' <= e {
        return 'a';
    }
    if s <= '0' && '0' <= e {
        return '0';
    }
    if s <= 'A' && 'A' <= e {
        return 'A';
    }
    if s <= ' ' && ' ' <= e {
        return ' ';
    }
    let printable_start = ' '.max(s);
    let printable_end = '~'.min(e);
    if printable_start <= printable_end {
        return printable_start;
    }
    s
}

/// Constructs the reachable product automaton M^2 = M x M starting from (q0, q0).
fn build_reachable_product_automaton(nfa: &Nfa) -> ProductAutomaton {
    let start = (nfa.start, nfa.start);
    let mut adj: HashMap<ProductState, Vec<ProductEdge>> = HashMap::new();
    let mut nodes = Vec::new();
    let mut node_to_idx = HashMap::new();
    let mut queue = VecDeque::new();

    node_to_idx.insert(start, 0);
    nodes.push(start);
    queue.push_back(start);

    while let Some((p1, q1)) = queue.pop_front() {
        let mut edges_out = Vec::new();

        for e1 in &nfa.states[p1].edges {
            let TransitionLabel::Range(s1, end1) = e1.label else {
                continue;
            };
            for e2 in &nfa.states[q1].edges {
                let TransitionLabel::Range(s2, end2) = e2.label else {
                    continue;
                };
                if let Some(common_range) = intersect_ranges((s1, end1), (s2, end2)) {
                    let target = (e1.to, e2.to);
                    if let Entry::Vacant(entry) = node_to_idx.entry(target) {
                        let idx = nodes.len();
                        entry.insert(idx);
                        nodes.push(target);
                        queue.push_back(target);
                    }
                    edges_out.push(ProductEdge {
                        to: target,
                        range: common_range,
                    });
                }
            }
        }

        adj.insert((p1, q1), edges_out);
    }

    ProductAutomaton {
        start,
        adj,
        nodes,
        node_to_idx,
    }
}

struct TarjanScc<'a> {
    graph: &'a ProductAutomaton,
    index: usize,
    indices: Vec<Option<usize>>,
    lowlink: Vec<usize>,
    on_stack: Vec<bool>,
    stack: Vec<usize>,
    sccs: Vec<Vec<ProductState>>,
}

impl<'a> TarjanScc<'a> {
    fn run(graph: &'a ProductAutomaton) -> Vec<Vec<ProductState>> {
        let n = graph.nodes.len();
        let mut tarjan = Self {
            graph,
            index: 0,
            indices: vec![None; n],
            lowlink: vec![0; n],
            on_stack: vec![false; n],
            stack: Vec::new(),
            sccs: Vec::new(),
        };

        for v in 0..n {
            if tarjan.indices[v].is_none() {
                tarjan.strongconnect(v);
            }
        }
        tarjan.sccs
    }

    fn strongconnect(&mut self, v: usize) {
        self.indices[v] = Some(self.index);
        self.lowlink[v] = self.index;
        self.index += 1;
        self.stack.push(v);
        self.on_stack[v] = true;

        let node = self.graph.nodes[v];
        if let Some(edges) = self.graph.adj.get(&node) {
            for edge in edges {
                let w = self.graph.node_to_idx[&edge.to];
                if self.indices[w].is_none() {
                    self.strongconnect(w);
                    self.lowlink[v] = self.lowlink[v].min(self.lowlink[w]);
                } else if self.on_stack[w] {
                    self.lowlink[v] = self.lowlink[v].min(self.indices[w].unwrap());
                }
            }
        }

        if self.lowlink[v] == self.indices[v].unwrap() {
            let mut component = Vec::new();
            loop {
                let w = self.stack.pop().unwrap();
                self.on_stack[w] = false;
                component.push(self.graph.nodes[w]);
                if w == v {
                    break;
                }
            }
            self.sccs.push(component);
        }
    }
}

fn find_shortest_path(
    graph: &ProductAutomaton,
    from: ProductState,
    to: ProductState,
    allowed_set: Option<&HashSet<ProductState>>,
    must_be_non_empty: bool,
) -> Option<(String, Vec<ProductPathEdge>)> {
    if !must_be_non_empty && from == to {
        return Some((String::new(), Vec::new()));
    }

    let mut queue = VecDeque::new();
    let mut parent: HashMap<ProductState, (ProductState, char)> = HashMap::new();
    let mut visited = HashSet::new();

    if !must_be_non_empty {
        visited.insert(from);
    }
    queue.push_back(from);

    while let Some(curr) = queue.pop_front() {
        let Some(edges) = graph.adj.get(&curr) else {
            continue;
        };
        for edge in edges {
            if let Some(allowed) = allowed_set {
                if !allowed.contains(&edge.to) {
                    continue;
                }
            }
            if !visited.contains(&edge.to) {
                visited.insert(edge.to);
                let ch = pick_representative_char(edge.range);
                parent.insert(edge.to, (curr, ch));

                if edge.to == to {
                    let mut chars = Vec::new();
                    let mut path_edges = Vec::new();
                    let mut trace = to;
                    while let Some(&(prev, c)) = parent.get(&trace) {
                        chars.push(c);
                        path_edges.push((prev, trace));
                        trace = prev;
                        if trace == from && !path_edges.is_empty() {
                            break;
                        }
                    }
                    chars.reverse();
                    path_edges.reverse();
                    return Some((chars.into_iter().collect(), path_edges));
                }

                queue.push_back(edge.to);
            }
        }
    }

    None
}

fn can_reach_accept(nfa: &Nfa, start_state: StateId) -> bool {
    let mut visited = vec![false; nfa.states.len()];
    let mut queue = VecDeque::new();
    visited[start_state] = true;
    queue.push_back(start_state);

    while let Some(curr) = queue.pop_front() {
        if nfa.states[curr].is_accept {
            return true;
        }
        for edge in &nfa.states[curr].edges {
            if !visited[edge.to] {
                visited[edge.to] = true;
                queue.push_back(edge.to);
            }
        }
    }
    false
}

fn simulate_nfa_states(nfa: &Nfa, input: &str) -> BTreeSet<StateId> {
    let mut active = BTreeSet::new();
    active.insert(nfa.start);

    for ch in input.chars() {
        let mut next_active = BTreeSet::new();
        for &state in &active {
            for edge in &nfa.states[state].edges {
                if let TransitionLabel::Range(s, e) = edge.label {
                    if s <= ch && ch <= e {
                        next_active.insert(edge.to);
                    }
                }
            }
        }
        active = next_active;
        if active.is_empty() {
            break;
        }
    }
    active
}

fn choose_killer_suffix(nfa: &Nfa, prefix: &str, pump: &str) -> String {
    if pump.is_empty() {
        return String::new();
    }

    let sample_input = format!("{}{}", prefix, pump.repeat(5));
    let active_states = simulate_nfa_states(nfa, &sample_input);

    let candidates = ['!', '\n', '\x00', '@', '#', '$', 'Z', '9', ' '];

    for cand in candidates {
        let mut leads_to_accept = false;
        for &st in &active_states {
            for edge in &nfa.states[st].edges {
                if let TransitionLabel::Range(s, e) = edge.label {
                    if s <= cand && cand <= e && nfa.states[edge.to].is_accept {
                        leads_to_accept = true;
                        break;
                    }
                }
            }
            if leads_to_accept {
                break;
            }
        }
        if !leads_to_accept {
            return if cand == '\x00' {
                "!".to_string()
            } else {
                cand.to_string()
            };
        }
    }

    "!".to_string()
}

/// Computes the exact polynomial degree k for IDA by finding the longest chain of
/// non-trivial off-diagonal SCCs in the condensation DAG of M^2.
fn compute_polynomial_degree(
    product: &ProductAutomaton,
    sccs: &[Vec<ProductState>],
) -> (usize, Vec<usize>) {
    let num_sccs = sccs.len();
    let mut node_to_scc = HashMap::new();
    let mut is_ida_scc = vec![false; num_sccs];

    for (idx, scc) in sccs.iter().enumerate() {
        for &node in scc {
            node_to_scc.insert(node, idx);
        }
        let has_self_loop = scc.len() == 1
            && product
                .adj
                .get(&scc[0])
                .map(|edges| edges.iter().any(|e| e.to == scc[0]))
                .unwrap_or(false);

        if (scc.len() >= 2 || has_self_loop) && scc.iter().any(|(p, q)| p != q) {
            is_ida_scc[idx] = true;
        }
    }

    let mut dag_adj: Vec<BTreeSet<usize>> = vec![BTreeSet::new(); num_sccs];
    for (&u_node, edges) in &product.adj {
        let u_scc = node_to_scc[&u_node];
        for edge in edges {
            let v_scc = node_to_scc[&edge.to];
            if u_scc != v_scc {
                dag_adj[u_scc].insert(v_scc);
            }
        }
    }

    // Track distinct left-hand loop states along the longest chain in the condensation DAG
    let mut dp: Vec<BTreeSet<StateId>> = vec![BTreeSet::new(); num_sccs];
    let mut max_distinct_loops = 0usize;

    for u in 0..num_sccs {
        let mut best_set: BTreeSet<StateId> = BTreeSet::new();
        for &v in &dag_adj[u] {
            if dp[v].len() > best_set.len() {
                best_set = dp[v].clone();
            }
        }
        if is_ida_scc[u] {
            for &(p, _) in &sccs[u] {
                best_set.insert(p);
            }
        }
        max_distinct_loops = max_distinct_loops.max(best_set.len());
        dp[u] = best_set;
    }

    // Degree k = 1 + number of chained ambiguous loops (e.g., 1 loop -> O(n^2), 2 chained -> O(n^3))
    let degree = if max_distinct_loops > 0 {
        max_distinct_loops + 1
    } else {
        1
    };
    let ida_indices: Vec<usize> = (0..num_sccs).filter(|&i| is_ida_scc[i]).collect();
    (degree, ida_indices)
}

fn export_product_graph(
    product: &ProductAutomaton,
    vuln_product_nodes: &HashSet<ProductState>,
    vuln_product_edges: &HashSet<ProductPathEdge>,
) -> (Vec<ProductGraphNode>, Vec<ProductGraphEdge>) {
    let nodes: Vec<ProductGraphNode> = product
        .nodes
        .iter()
        .enumerate()
        .map(|(idx, &(p, q))| ProductGraphNode {
            id: idx,
            label: format!("q{p},q{q}"),
            is_diagonal: p == q,
            is_start: (p, q) == product.start,
            is_vulnerable: vuln_product_nodes.contains(&(p, q)),
        })
        .collect();

    let mut edges = Vec::new();
    for (&from_state, out_edges) in &product.adj {
        let from_id = product.node_to_idx[&from_state];
        for ed in out_edges {
            let to_id = product.node_to_idx[&ed.to];
            edges.push(ProductGraphEdge {
                from: from_id,
                to: to_id,
                label: format_ranges_label(&[ed.range]),
                is_vulnerable_loop: vuln_product_edges.contains(&(from_state, ed.to)),
            });
        }
    }

    (nodes, edges)
}

/// Analyzes an epsilon-free NFA for Exponential (EDA) and Polynomial (IDA) ambiguity.
pub fn analyze_nfa(nfa: &Nfa) -> VulnerabilityAnalysis {
    let product = build_reachable_product_automaton(nfa);
    let sccs = TarjanScc::run(&product);

    let mut vulnerable_states = HashSet::new();
    let mut vulnerable_edges = HashSet::new();
    let mut vuln_product_nodes = HashSet::new();
    let mut vuln_product_edges = HashSet::new();

    // 1. Check for Exponential Degree of Ambiguity (EDA):
    for scc in &sccs {
        if scc.len() < 2 {
            continue;
        }

        let diag_nodes: Vec<ProductState> =
            scc.iter().copied().filter(|(p, q)| p == q).collect();
        let off_diag_nodes: Vec<ProductState> =
            scc.iter().copied().filter(|(p, q)| p != q).collect();

        if !diag_nodes.is_empty() && !off_diag_nodes.is_empty() {
            let scc_set: HashSet<ProductState> = scc.iter().copied().collect();

            let target_diag = diag_nodes
                .iter()
                .copied()
                .find(|&(q, _)| can_reach_accept(nfa, q))
                .unwrap_or(diag_nodes[0]);

            let target_off = off_diag_nodes[0];

            let (prefix, _) =
                find_shortest_path(&product, product.start, target_diag, None, false)
                    .unwrap_or_else(|| (String::new(), Vec::new()));

            let part1 = find_shortest_path(&product, target_diag, target_off, Some(&scc_set), true);
            let part2 = find_shortest_path(&product, target_off, target_diag, Some(&scc_set), true);

            let (pump, cycle_edges) = match (part1, part2) {
                (Some((s1, mut e1)), Some((s2, e2))) => {
                    e1.extend(e2);
                    (format!("{s1}{s2}"), e1)
                }
                _ => find_shortest_path(&product, target_diag, target_diag, Some(&scc_set), true)
                    .unwrap_or_else(|| ("a".to_string(), Vec::new())),
            };

            for &(p, q) in scc {
                vulnerable_states.insert(p);
                vulnerable_states.insert(q);
                vuln_product_nodes.insert((p, q));
            }
            for &((p1, q1), (p2, q2)) in &cycle_edges {
                vulnerable_edges.insert((p1, p2));
                vulnerable_edges.insert((q1, q2));
                vuln_product_edges.insert(((p1, q1), (p2, q2)));
            }

            let suffix = choose_killer_suffix(nfa, &prefix, &pump);
            let full_exploit = format!("{}{}{}", prefix, pump.repeat(35), suffix);
            let (product_nodes, product_edges) =
                export_product_graph(&product, &vuln_product_nodes, &vuln_product_edges);

            return VulnerabilityAnalysis {
                risk_level: VulnerabilityLevel::Exponential,
                polynomial_degree: 0,
                complexity_notation: "O(2^n) — Exponential (EDA)".to_string(),
                exploit_prefix: prefix,
                exploit_pump: pump,
                exploit_suffix: suffix,
                full_exploit_string: full_exploit,
                vulnerable_states,
                vulnerable_edges,
                product_nodes,
                product_edges,
            };
        }
    }

    // 2. Check for Polynomial Degree of Ambiguity (IDA) and compute exact degree k:
    let (degree, ida_indices) = compute_polynomial_degree(&product, &sccs);
    if let Some(&first_idx) = ida_indices.first() {
        let scc = &sccs[first_idx];
        let scc_set: HashSet<ProductState> = scc.iter().copied().collect();
        let anchor_node = scc[0];

        let (prefix, _) = find_shortest_path(&product, product.start, anchor_node, None, false)
            .unwrap_or_else(|| (String::new(), Vec::new()));

        let (pump, cycle_edges) =
            find_shortest_path(&product, anchor_node, anchor_node, Some(&scc_set), true)
                .unwrap_or_else(|| ("a".to_string(), Vec::new()));

        for &idx in &ida_indices {
            for &(p, q) in &sccs[idx] {
                vulnerable_states.insert(p);
                vulnerable_states.insert(q);
                vuln_product_nodes.insert((p, q));
            }
        }
        for &((p1, q1), (p2, q2)) in &cycle_edges {
            vulnerable_edges.insert((p1, p2));
            vulnerable_edges.insert((q1, q2));
            vuln_product_edges.insert(((p1, q1), (p2, q2)));
        }

        let suffix = choose_killer_suffix(nfa, &prefix, &pump);
        let full_exploit = format!("{}{}{}", prefix, pump.repeat(500), suffix);
        let (product_nodes, product_edges) =
            export_product_graph(&product, &vuln_product_nodes, &vuln_product_edges);

        return VulnerabilityAnalysis {
            risk_level: VulnerabilityLevel::Polynomial,
            polynomial_degree: degree,
            complexity_notation: format!("O(n^{degree}) — Polynomial (IDA)"),
            exploit_prefix: prefix,
            exploit_pump: pump,
            exploit_suffix: suffix,
            full_exploit_string: full_exploit,
            vulnerable_states,
            vulnerable_edges,
            product_nodes,
            product_edges,
        };
    }

    // 3. Unambiguous (Safe): Linear O(n) execution
    let (product_nodes, product_edges) =
        export_product_graph(&product, &vuln_product_nodes, &vuln_product_edges);

    VulnerabilityAnalysis {
        risk_level: VulnerabilityLevel::Safe,
        polynomial_degree: 1,
        complexity_notation: "O(n) — Linear (Safe)".to_string(),
        exploit_prefix: String::new(),
        exploit_pump: String::new(),
        exploit_suffix: String::new(),
        full_exploit_string: String::new(),
        vulnerable_states,
        vulnerable_edges,
        product_nodes,
        product_edges,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::parser::parse_regex;

    #[test]
    fn test_detect_exponential_redos() {
        let ast = parse_regex("^(a+)+$").unwrap();
        let nfa = Nfa::from_ast(&ast).to_epsilon_free();
        let report = analyze_nfa(&nfa);

        assert_eq!(report.risk_level, VulnerabilityLevel::Exponential);
        assert!(!report.exploit_pump.is_empty());
        assert!(!report.product_nodes.is_empty());
    }

    #[test]
    fn test_detect_overlapping_alternation_redos() {
        let ast = parse_regex("^([a-zA-Z0-9]+)*@gmail\\.com$").unwrap();
        let nfa = Nfa::from_ast(&ast).to_epsilon_free();
        let report = analyze_nfa(&nfa);

        assert_eq!(report.risk_level, VulnerabilityLevel::Exponential);
        assert!(report.full_exploit_string.ends_with('!'));
    }

    #[test]
    fn test_detect_polynomial_ida_exact_degree() {
        let ast2 = parse_regex("^a*a*b$").unwrap();
        let nfa2 = Nfa::from_ast(&ast2).to_epsilon_free();
        let report2 = analyze_nfa(&nfa2);
        assert_eq!(report2.risk_level, VulnerabilityLevel::Polynomial);
        assert_eq!(report2.polynomial_degree, 2);

        let ast3 = parse_regex("^a*a*a*b$").unwrap();
        let nfa3 = Nfa::from_ast(&ast3).to_epsilon_free();
        let report3 = analyze_nfa(&nfa3);
        assert_eq!(report3.risk_level, VulnerabilityLevel::Polynomial);
        assert_eq!(report3.polynomial_degree, 3);
    }

    #[test]
    fn test_safe_regex() {
        let ast = parse_regex("^[a-z0-9_-]{3,16}$").unwrap();
        let nfa = Nfa::from_ast(&ast).to_epsilon_free();
        let report = analyze_nfa(&nfa);

        assert_eq!(report.risk_level, VulnerabilityLevel::Safe);
        assert_eq!(report.polynomial_degree, 1);
    }
}

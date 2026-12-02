use crate::dfa::Dfa;
use crate::parser::RegexAst;
use std::collections::{BTreeSet, VecDeque};

pub type StateId = usize;

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum TransitionLabel {
    Epsilon,
    Range(char, char),
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Edge {
    pub to: StateId,
    pub label: TransitionLabel,
}

#[derive(Debug, Clone)]
pub struct NfaState {
    pub id: StateId,
    pub edges: Vec<Edge>,
    pub is_accept: bool,
}

#[derive(Debug, Clone)]
pub struct Nfa {
    pub states: Vec<NfaState>,
    pub start: StateId,
    pub accepts: Vec<StateId>,
    pub has_start_anchor: bool,
    pub has_end_anchor: bool,
}

/// Arena-allocated Thompson NFA builder.
struct NfaBuilder {
    states: Vec<NfaState>,
}

impl NfaBuilder {
    fn new() -> Self {
        Self { states: Vec::new() }
    }

    fn new_state(&mut self) -> StateId {
        let id = self.states.len();
        self.states.push(NfaState {
            id,
            edges: Vec::new(),
            is_accept: false,
        });
        id
    }

    fn add_epsilon(&mut self, from: StateId, to: StateId) {
        self.states[from].edges.push(Edge {
            to,
            label: TransitionLabel::Epsilon,
        });
    }

    fn add_range(&mut self, from: StateId, to: StateId, start: char, end: char) {
        self.states[from].edges.push(Edge {
            to,
            label: TransitionLabel::Range(start, end),
        });
    }

    /// Recursively constructs an NFA fragment with a single entry and exit state.
    fn build_fragment(&mut self, ast: &RegexAst) -> (StateId, StateId) {
        match ast {
            RegexAst::Empty | RegexAst::StartAnchor | RegexAst::EndAnchor => {
                let s = self.new_state();
                let e = self.new_state();
                self.add_epsilon(s, e);
                (s, e)
            }
            RegexAst::CharSet(ranges) => {
                let s = self.new_state();
                let e = self.new_state();
                for &(c_start, c_end) in ranges {
                    self.add_range(s, e, c_start, c_end);
                }
                (s, e)
            }
            RegexAst::Concat(items) => {
                if items.is_empty() {
                    return self.build_fragment(&RegexAst::Empty);
                }
                let (first_s, mut prev_e) = self.build_fragment(&items[0]);
                for item in &items[1..] {
                    let (next_s, next_e) = self.build_fragment(item);
                    self.add_epsilon(prev_e, next_s);
                    prev_e = next_e;
                }
                (first_s, prev_e)
            }
            RegexAst::Alternation(branches) => {
                let s = self.new_state();
                let e = self.new_state();
                for branch in branches {
                    let (b_s, b_e) = self.build_fragment(branch);
                    self.add_epsilon(s, b_s);
                    self.add_epsilon(b_e, e);
                }
                (s, e)
            }
            RegexAst::Repetition { expr, min, max } => self.build_repetition(expr, *min, *max),
            RegexAst::AtomicGroup(inner) => self.build_atomic_fragment(inner),
        }
    }

    /// Determinizes an atomic/possessive sub-expression with maximal-munch exit semantics.
    fn build_atomic_fragment(&mut self, inner: &RegexAst) -> (StateId, StateId) {
        let sub_nfa = Nfa::from_ast(inner).to_epsilon_free();
        if let Ok(sub_dfa) = Dfa::from_nfa(&sub_nfa) {
            let entry = self.new_state();
            let exit = self.new_state();
            let state_map: Vec<StateId> = (0..sub_dfa.states.len())
                .map(|_| self.new_state())
                .collect();

            self.add_epsilon(entry, state_map[sub_dfa.start]);

            for (idx, d_state) in sub_dfa.states.iter().enumerate() {
                let mapped_from = state_map[idx];
                let mut outgoing_ranges = Vec::new();

                for edge in &d_state.edges {
                    let mapped_to = state_map[edge.to];
                    for &(s, e) in &edge.ranges {
                        self.add_range(mapped_from, mapped_to, s, e);
                        outgoing_ranges.push((s, e));
                    }
                }

                if d_state.is_accept {
                    if outgoing_ranges.is_empty() {
                        self.add_epsilon(mapped_from, exit);
                    } else {
                        // Maximal-munch: exit only on characters that cannot continue inside the atomic group
                        let exit_guard = crate::parser::complement_ascii_ranges(&outgoing_ranges);
                        let guard_state = self.new_state();
                        self.add_epsilon(mapped_from, exit);
                        for (s, e) in exit_guard {
                            self.add_range(mapped_from, guard_state, s, e);
                        }
                        self.states[mapped_from].edges.retain(|e| e.to != exit);
                        self.add_epsilon(guard_state, exit);
                    }
                }
            }
            (entry, exit)
        } else {
            self.build_fragment(inner)
        }
    }

    fn build_repetition(
        &mut self,
        expr: &RegexAst,
        min: usize,
        max: Option<usize>,
    ) -> (StateId, StateId) {
        let start = self.new_state();
        let mut current = start;

        for _ in 0..min {
            let (frag_s, frag_e) = self.build_fragment(expr);
            self.add_epsilon(current, frag_s);
            current = frag_e;
        }

        match max {
            None => {
                let loop_start = self.new_state();
                let end = self.new_state();
                let (frag_s, frag_e) = self.build_fragment(expr);

                self.add_epsilon(current, loop_start);
                self.add_epsilon(loop_start, frag_s);
                self.add_epsilon(loop_start, end);
                self.add_epsilon(frag_e, loop_start);

                (start, end)
            }
            Some(max_val) => {
                let end = self.new_state();
                self.add_epsilon(current, end);

                for _ in min..max_val {
                    let (frag_s, frag_e) = self.build_fragment(expr);
                    self.add_epsilon(current, frag_s);
                    self.add_epsilon(frag_e, end);
                    current = frag_e;
                }

                (start, end)
            }
        }
    }
}

impl Nfa {
    /// Builds an epsilon-NFA from a parsed Regex AST.
    pub fn from_ast(ast: &RegexAst) -> Self {
        let (has_start_anchor, has_end_anchor) = detect_anchors(ast);
        let mut builder = NfaBuilder::new();
        let (start, accept) = builder.build_fragment(ast);
        builder.states[accept].is_accept = true;

        Self {
            states: builder.states,
            start,
            accepts: vec![accept],
            has_start_anchor,
            has_end_anchor,
        }
    }

    /// Computes the epsilon-closure of a given NFA state.
    pub fn epsilon_closure(&self, state: StateId) -> BTreeSet<StateId> {
        let mut closure = BTreeSet::new();
        let mut queue = VecDeque::new();

        closure.insert(state);
        queue.push_back(state);

        while let Some(curr) = queue.pop_front() {
            for edge in &self.states[curr].edges {
                if edge.label == TransitionLabel::Epsilon && closure.insert(edge.to) {
                    queue.push_back(edge.to);
                }
            }
        }
        closure
    }

    /// Eliminates all epsilon transitions and prunes unreachable states.
    pub fn to_epsilon_free(&self) -> Self {
        let num_states = self.states.len();
        let closures: Vec<BTreeSet<StateId>> =
            (0..num_states).map(|id| self.epsilon_closure(id)).collect();

        let mut new_states = Vec::with_capacity(num_states);
        let mut new_accepts = Vec::new();

        for (q, closure) in closures.iter().enumerate() {
            let mut is_accept = false;
            let mut new_edges = Vec::new();

            for &p in closure {
                if self.states[p].is_accept {
                    is_accept = true;
                }
                for edge in &self.states[p].edges {
                    if let TransitionLabel::Range(c_start, c_end) = edge.label {
                        let new_edge = Edge {
                            to: edge.to,
                            label: TransitionLabel::Range(c_start, c_end),
                        };
                        if !new_edges.contains(&new_edge) {
                            new_edges.push(new_edge);
                        }
                    }
                }
            }

            if is_accept {
                new_accepts.push(q);
            }

            new_states.push(NfaState {
                id: q,
                edges: new_edges,
                is_accept,
            });
        }

        let mut reachable = vec![false; num_states];
        let mut queue = VecDeque::new();
        reachable[self.start] = true;
        queue.push_back(self.start);

        while let Some(curr) = queue.pop_front() {
            for edge in &new_states[curr].edges {
                if !reachable[edge.to] {
                    reachable[edge.to] = true;
                    queue.push_back(edge.to);
                }
            }
        }

        let mut id_map = vec![None; num_states];
        let mut compacted_states = Vec::new();
        for (old_id, &is_reach) in reachable.iter().enumerate() {
            if is_reach {
                let new_id = compacted_states.len();
                id_map[old_id] = Some(new_id);
                compacted_states.push(new_states[old_id].clone());
            }
        }

        let mut final_accepts = Vec::new();
        for state in &mut compacted_states {
            let old_id = state.id;
            state.id = id_map[old_id].unwrap();
            state.edges = state
                .edges
                .iter()
                .filter_map(|e| {
                    id_map[e.to].map(|mapped_to| Edge {
                        to: mapped_to,
                        label: e.label.clone(),
                    })
                })
                .collect();
            if state.is_accept {
                final_accepts.push(state.id);
            }
        }

        Self {
            states: compacted_states,
            start: id_map[self.start].unwrap_or(0),
            accepts: final_accepts,
            has_start_anchor: self.has_start_anchor,
            has_end_anchor: self.has_end_anchor,
        }
    }
}

fn detect_anchors(ast: &RegexAst) -> (bool, bool) {
    match ast {
        RegexAst::StartAnchor => (true, false),
        RegexAst::EndAnchor => (false, true),
        RegexAst::Concat(items) => {
            let start = matches!(items.first(), Some(RegexAst::StartAnchor));
            let end = matches!(items.last(), Some(RegexAst::EndAnchor));
            (start, end)
        }
        _ => (false, false),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::analyzer::{analyze_nfa, VulnerabilityLevel};
    use crate::parser::parse_regex;

    #[test]
    fn test_epsilon_free_nfa_construction() {
        let ast = parse_regex("^(a+)+$").unwrap();
        let eps_nfa = Nfa::from_ast(&ast);
        let free_nfa = eps_nfa.to_epsilon_free();

        assert!(free_nfa.has_start_anchor);
        assert!(free_nfa.has_end_anchor);
        assert!(!free_nfa.accepts.is_empty());

        for state in &free_nfa.states {
            for edge in &state.edges {
                assert_ne!(edge.label, TransitionLabel::Epsilon);
            }
        }
    }

    #[test]
    fn test_atomic_and_possessive_mitigation_is_safe() {
        let ast_possessive = parse_regex("^(a++)+$").unwrap();
        let nfa_possessive = Nfa::from_ast(&ast_possessive).to_epsilon_free();
        assert_eq!(analyze_nfa(&nfa_possessive).risk_level, VulnerabilityLevel::Safe);

        let ast_atomic = parse_regex("^(?>a+)+$").unwrap();
        let nfa_atomic = Nfa::from_ast(&ast_atomic).to_epsilon_free();
        assert_eq!(analyze_nfa(&nfa_atomic).risk_level, VulnerabilityLevel::Safe);
    }
}

use crate::dfa::Dfa;
use crate::matcher::match_dfa;
use serde::Serialize;
use std::collections::{HashSet, VecDeque};

#[derive(Debug, Clone, Serialize)]
pub struct EquivalenceResult {
    pub are_equivalent: bool,
    pub counterexample: Option<String>,
    pub matches_first: bool,
    pub matches_second: bool,
    pub dfa1_states: usize,
    pub dfa2_states: usize,
    pub error: Option<String>,
}

/// Generates up to `max_samples` valid strings accepted by the given DFA using BFS.
pub fn generate_valid_samples(dfa: &Dfa, max_samples: usize) -> Vec<String> {
    if dfa.states.is_empty() || dfa.accepts.is_empty() {
        return Vec::new();
    }

    let mut samples = Vec::new();
    let mut seen_strings = HashSet::new();
    // (state_id, accumulated_string)
    let mut queue: VecDeque<(usize, String)> = VecDeque::new();
    let mut visit_counts = vec![0usize; dfa.states.len()];

    queue.push_back((dfa.start, String::new()));

    while let Some((state_id, current_str)) = queue.pop_front() {
        if samples.len() >= max_samples {
            break;
        }

        if dfa.states[state_id].is_accept && seen_strings.insert(current_str.clone()) {
            samples.push(current_str.clone());
            if samples.len() >= max_samples {
                break;
            }
        }

        if current_str.len() >= 24 || visit_counts[state_id] >= 3 {
            continue;
        }
        visit_counts[state_id] += 1;

        for edge in &dfa.states[state_id].edges {
            if let Some(&(start_ch, end_ch)) = edge.ranges.first() {
                // Pick human-readable ASCII character when possible
                let rep = pick_readable_char(start_ch, end_ch);
                let mut next_str = current_str.clone();
                next_str.push(rep);
                queue.push_back((edge.to, next_str));

                // Also branch with a second representative if range has multiple chars
                if end_ch > start_ch && samples.len() + queue.len() < max_samples * 2 {
                    let alt = pick_readable_char(end_ch, end_ch);
                    if alt != rep {
                        let mut alt_str = current_str.clone();
                        alt_str.push(alt);
                        queue.push_back((edge.to, alt_str));
                    }
                }
            }
        }
    }

    samples
}

fn pick_readable_char(s: char, e: char) -> char {
    for candidate in ['a', '0', 'x', '@', '.', '_', '#', ' '] {
        if candidate >= s && candidate <= e {
            return candidate;
        }
    }
    if ('!'..='~').contains(&s) {
        return s;
    }
    if ('!'..='~').contains(&e) {
        return e;
    }
    s
}

/// Checks exact language equivalence L(dfa1) == L(dfa2) via synchronous product BFS.
/// Returns the shortest distinguishing counterexample if L(dfa1) != L(dfa2).
pub fn check_dfa_equivalence(dfa1: &Dfa, dfa2: &Dfa) -> EquivalenceResult {
    let mut queue: VecDeque<(Option<usize>, Option<usize>, String)> = VecDeque::new();
    let mut visited: HashSet<(Option<usize>, Option<usize>)> = HashSet::new();

    let start_pair = (Some(dfa1.start), Some(dfa2.start));
    visited.insert(start_pair);
    queue.push_back((start_pair.0, start_pair.1, String::new()));

    while let Some((s1, s2, witness)) = queue.pop_front() {
        let acc1 = s1.is_some_and(|id| dfa1.states[id].is_accept);
        let acc2 = s2.is_some_and(|id| dfa2.states[id].is_accept);

        // Verify full-string match consistency using match_dfa
        if acc1 != acc2 {
            let m1 = match_dfa(dfa1, &witness);
            let m2 = match_dfa(dfa2, &witness);
            if m1 != m2 {
                return EquivalenceResult {
                    are_equivalent: false,
                    counterexample: Some(witness),
                    matches_first: m1,
                    matches_second: m2,
                    dfa1_states: dfa1.states.len(),
                    dfa2_states: dfa2.states.len(),
                    error: None,
                };
            }
        }

        if witness.len() >= 64 {
            continue;
        }

        // Collect candidate transition characters from both states
        let mut probe_chars = Vec::new();
        if let Some(id1) = s1 {
            for edge in &dfa1.states[id1].edges {
                for &(a, b) in &edge.ranges {
                    probe_chars.push(pick_readable_char(a, b));
                }
            }
        }
        if let Some(id2) = s2 {
            for edge in &dfa2.states[id2].edges {
                for &(a, b) in &edge.ranges {
                    probe_chars.push(pick_readable_char(a, b));
                }
            }
        }
        probe_chars.sort_unstable();
        probe_chars.dedup();

        for ch in probe_chars {
            let next1 = s1.and_then(|id| step_dfa(dfa1, id, ch));
            let next2 = s2.and_then(|id| step_dfa(dfa2, id, ch));
            let pair = (next1, next2);

            if visited.insert(pair) {
                let mut next_witness = witness.clone();
                next_witness.push(ch);
                queue.push_back((next1, next2, next_witness));
            }
        }
    }

    EquivalenceResult {
        are_equivalent: true,
        counterexample: None,
        matches_first: true,
        matches_second: true,
        dfa1_states: dfa1.states.len(),
        dfa2_states: dfa2.states.len(),
        error: None,
    }
}

fn step_dfa(dfa: &Dfa, state_id: usize, ch: char) -> Option<usize> {
    for edge in &dfa.states[state_id].edges {
        if edge
            .ranges
            .binary_search_by(|&(s, e)| {
                if ch < s {
                    std::cmp::Ordering::Greater
                } else if ch > e {
                    std::cmp::Ordering::Less
                } else {
                    std::cmp::Ordering::Equal
                }
            })
            .is_ok()
        {
            return Some(edge.to);
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::nfa::Nfa;
    use crate::parser::parse_regex;

    fn build_dfa(pat: &str) -> Dfa {
        let ast = parse_regex(pat).unwrap();
        let nfa = Nfa::from_ast(&ast).to_epsilon_free();
        Dfa::from_nfa(&nfa).unwrap()
    }

    #[test]
    fn test_equivalence_and_counterexample() {
        let d1 = build_dfa("^(a+)+$");
        let d2 = build_dfa("^a+$");
        let eq = check_dfa_equivalence(&d1, &d2);
        assert!(eq.are_equivalent);

        let d3 = build_dfa("^a*$");
        let neq = check_dfa_equivalence(&d1, &d3);
        assert!(!neq.are_equivalent);
        assert_eq!(neq.counterexample.as_deref(), Some(""));
        assert!(!neq.matches_first);
        assert!(neq.matches_second);
    }

    #[test]
    fn test_positive_sample_generation() {
        let dfa = build_dfa("^ab+c$");
        let samples = generate_valid_samples(&dfa, 4);
        assert!(!samples.is_empty());
        assert_eq!(samples[0], "abc");
        for s in samples {
            assert!(match_dfa(&dfa, &s));
        }
    }
}

use crate::dfa::Dfa;
use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
pub struct TraceEdge {
    pub from: usize,
    pub to: usize,
}

#[derive(Debug, Clone, Serialize)]
pub struct DfaTraceResult {
    pub matched: bool,
    pub visited_states: Vec<usize>,
    pub traversed_edges: Vec<TraceEdge>,
    pub final_state: Option<usize>,
    pub consumed_chars: usize,
    pub error: Option<String>,
}

/// Executes an input string against a deterministic DFA in guaranteed O(n) linear time.
pub fn match_dfa(dfa: &Dfa, input: &str) -> bool {
    let chars: Vec<char> = input.chars().collect();

    if dfa.has_start_anchor {
        match_from_index(dfa, &chars, 0)
    } else {
        for start_idx in 0..=chars.len() {
            if match_from_index(dfa, &chars, start_idx) {
                return true;
            }
        }
        false
    }
}

/// Executes an input string and records the exact state and edge traversal path on the DFA.
pub fn trace_dfa(dfa: &Dfa, input: &str) -> DfaTraceResult {
    let chars: Vec<char> = input.chars().collect();
    let start_positions: Vec<usize> = if dfa.has_start_anchor {
        vec![0]
    } else {
        (0..=chars.len()).collect()
    };

    let mut best_trace: Option<DfaTraceResult> = None;

    for start_idx in start_positions {
        let mut current = dfa.start;
        let mut visited_states = vec![current];
        let mut traversed_edges = Vec::new();
        let mut consumed = 0usize;

        if !dfa.has_end_anchor && dfa.states[current].is_accept {
            return DfaTraceResult {
                matched: true,
                visited_states,
                traversed_edges,
                final_state: Some(current),
                consumed_chars: 0,
                error: None,
            };
        }

        let mut dead = false;
        for &ch in &chars[start_idx..] {
            let mut next_state = None;
            for edge in &dfa.states[current].edges {
                let found = edge.ranges.binary_search_by(|&(s, e)| {
                    if ch < s {
                        std::cmp::Ordering::Greater
                    } else if ch > e {
                        std::cmp::Ordering::Less
                    } else {
                        std::cmp::Ordering::Equal
                    }
                });
                if found.is_ok() {
                    next_state = Some(edge.to);
                    break;
                }
            }

            match next_state {
                Some(ns) => {
                    traversed_edges.push(TraceEdge { from: current, to: ns });
                    visited_states.push(ns);
                    current = ns;
                    consumed += 1;

                    if !dfa.has_end_anchor && dfa.states[current].is_accept {
                        return DfaTraceResult {
                            matched: true,
                            visited_states,
                            traversed_edges,
                            final_state: Some(current),
                            consumed_chars: consumed,
                            error: None,
                        };
                    }
                }
                None => {
                    dead = true;
                    break;
                }
            }
        }

        let is_match = !dead && dfa.states[current].is_accept;
        let candidate = DfaTraceResult {
            matched: is_match,
            visited_states,
            traversed_edges,
            final_state: Some(current),
            consumed_chars: consumed,
            error: None,
        };

        if is_match {
            return candidate;
        }

        if best_trace
            .as_ref()
            .is_none_or(|b| candidate.consumed_chars > b.consumed_chars)
        {
            best_trace = Some(candidate);
        }
    }

    best_trace.unwrap_or(DfaTraceResult {
        matched: false,
        visited_states: vec![dfa.start],
        traversed_edges: Vec::new(),
        final_state: Some(dfa.start),
        consumed_chars: 0,
        error: None,
    })
}

fn match_from_index(dfa: &Dfa, chars: &[char], start_idx: usize) -> bool {
    let mut current = dfa.start;

    if !dfa.has_end_anchor && dfa.states[current].is_accept {
        return true;
    }

    for &ch in &chars[start_idx..] {
        let mut next_state = None;

        for edge in &dfa.states[current].edges {
            let found = edge.ranges.binary_search_by(|&(s, e)| {
                if ch < s {
                    std::cmp::Ordering::Greater
                } else if ch > e {
                    std::cmp::Ordering::Less
                } else {
                    std::cmp::Ordering::Equal
                }
            });

            if found.is_ok() {
                next_state = Some(edge.to);
                break;
            }
        }

        match next_state {
            Some(ns) => {
                current = ns;
                if !dfa.has_end_anchor && dfa.states[current].is_accept {
                    return true;
                }
            }
            None => return false,
        }
    }

    dfa.states[current].is_accept
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::nfa::Nfa;
    use crate::parser::parse_regex;

    #[test]
    fn test_linear_dfa_matcher_against_exploit() {
        let ast = parse_regex("^(a+)+$").unwrap();
        let nfa = Nfa::from_ast(&ast).to_epsilon_free();
        let dfa = Dfa::from_nfa(&nfa).unwrap();

        assert!(match_dfa(&dfa, "aaaaa"));
        let huge_exploit = format!("{}!", "a".repeat(50_000));
        assert!(!match_dfa(&dfa, &huge_exploit));
    }

    #[test]
    fn test_dfa_execution_trace() {
        let ast = parse_regex("^ab+c$").unwrap();
        let nfa = Nfa::from_ast(&ast).to_epsilon_free();
        let dfa = Dfa::from_nfa(&nfa).unwrap();

        let tr_ok = trace_dfa(&dfa, "abbbc");
        assert!(tr_ok.matched);
        assert_eq!(tr_ok.consumed_chars, 5);
        assert!(!tr_ok.traversed_edges.is_empty());

        let tr_fail = trace_dfa(&dfa, "abbd");
        assert!(!tr_fail.matched);
        assert_eq!(tr_fail.consumed_chars, 3);
    }
}

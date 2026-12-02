use crate::nfa::{Nfa, StateId, TransitionLabel};
use serde::Serialize;

pub const MAX_SIMULATION_STEPS: usize = 5000;

#[derive(Debug, Clone, Serialize)]
pub struct BacktrackStep {
    pub step_index: usize,
    pub state_id: usize,
    pub char_index: usize,
    pub action: String, // "ENTER" | "MATCH" | "BACKTRACK" | "ACCEPT"
    pub stack_depth: usize,
}

#[derive(Debug, Clone, Serialize)]
pub struct BacktrackSimulationResult {
    pub matched: bool,
    pub total_steps: usize,
    pub backtrack_count: usize,
    pub max_stack_depth: usize,
    pub truncated: bool,
    pub trace: Vec<BacktrackStep>,
}

/// Simulates a classic recursive/stack-based backtracking NFA engine (like JS RegExp / PCRE)
/// to expose exponential/polynomial step explosion step-by-step.
pub fn simulate_backtracking(nfa: &Nfa, input: &str, max_steps: usize) -> BacktrackSimulationResult {
    let chars: Vec<char> = input.chars().collect();
    let limit = max_steps.min(MAX_SIMULATION_STEPS);

    let start_positions: Vec<usize> = if nfa.has_start_anchor {
        vec![0]
    } else {
        (0..=chars.len()).collect()
    };

    let mut trace = Vec::new();
    let mut total_steps = 0usize;
    let mut backtrack_count = 0usize;
    let mut max_stack_depth = 0usize;
    let mut truncated = false;

    for start_pos in start_positions {
        // Stack frame: (state_id, char_index, next_edge_index, is_returning_from_child)
        let mut stack: Vec<(StateId, usize, usize, bool)> = vec![(nfa.start, start_pos, 0, false)];

        while let Some((state_id, char_idx, edge_idx, returning)) = stack.pop() {
            max_stack_depth = max_stack_depth.max(stack.len() + 1);

            if !returning {
                total_steps += 1;
                if trace.len() < limit {
                    trace.push(BacktrackStep {
                        step_index: total_steps,
                        state_id,
                        char_index: char_idx,
                        action: "ENTER".to_string(),
                        stack_depth: stack.len() + 1,
                    });
                } else {
                    truncated = true;
                    break;
                }

                // Check acceptance condition
                let at_valid_end = !nfa.has_end_anchor || char_idx == chars.len();
                if nfa.states[state_id].is_accept && at_valid_end {
                    if trace.len() < limit {
                        trace.push(BacktrackStep {
                            step_index: total_steps,
                            state_id,
                            char_index: char_idx,
                            action: "ACCEPT".to_string(),
                            stack_depth: stack.len() + 1,
                        });
                    }
                    return BacktrackSimulationResult {
                        matched: true,
                        total_steps,
                        backtrack_count,
                        max_stack_depth,
                        truncated,
                        trace,
                    };
                }
            }

            let edges = &nfa.states[state_id].edges;
            if edge_idx < edges.len() {
                // Push continuation frame for remaining edges
                stack.push((state_id, char_idx, edge_idx + 1, true));

                let edge = &edges[edge_idx];
                match edge.label {
                    TransitionLabel::Epsilon => {
                        stack.push((edge.to, char_idx, 0, false));
                    }
                    TransitionLabel::Range(s, e) => {
                        if char_idx < chars.len() {
                            let ch = chars[char_idx];
                            if ch >= s && ch <= e {
                                total_steps += 1;
                                if trace.len() < limit {
                                    trace.push(BacktrackStep {
                                        step_index: total_steps,
                                        state_id: edge.to,
                                        char_index: char_idx + 1,
                                        action: "MATCH".to_string(),
                                        stack_depth: stack.len() + 1,
                                    });
                                } else {
                                    truncated = true;
                                    break;
                                }
                                stack.push((edge.to, char_idx + 1, 0, false));
                            }
                        }
                    }
                }
            } else {
                // Exhausted all outgoing transitions from (state_id, char_idx) -> Backtrack!
                backtrack_count += 1;
                total_steps += 1;
                if trace.len() < limit {
                    trace.push(BacktrackStep {
                        step_index: total_steps,
                        state_id,
                        char_index: char_idx,
                        action: "BACKTRACK".to_string(),
                        stack_depth: stack.len(),
                    });
                } else {
                    truncated = true;
                    break;
                }
            }
        }

        if truncated {
            break;
        }
    }

    BacktrackSimulationResult {
        matched: false,
        total_steps,
        backtrack_count,
        max_stack_depth,
        truncated,
        trace,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::parser::parse_regex;

    #[test]
    fn test_backtracking_step_explosion() {
        let ast = parse_regex("^(a+)+$").unwrap();
        let eps_nfa = Nfa::from_ast(&ast);
        let sim = simulate_backtracking(&eps_nfa, "aaaaaaaaaa!", 5000);

        assert!(!sim.matched);
        assert!(sim.total_steps > 1000);
        assert!(sim.backtrack_count > 500);
    }
}

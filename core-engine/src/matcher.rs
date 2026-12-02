use crate::dfa::Dfa;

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
}

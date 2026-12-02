use crate::nfa::{Nfa, StateId, TransitionLabel};
use crate::parser::normalize_ranges;
use std::collections::{BTreeMap, BTreeSet, HashMap, VecDeque};
use thiserror::Error;

pub const MAX_DFA_STATES: usize = 2048;

#[derive(Error, Debug, Clone, PartialEq)]
pub enum DfaError {
    #[error("DFA state limit ({MAX_DFA_STATES}) exceeded due to state explosion")]
    DfaStateLimitExceeded,
}

#[derive(Debug, Clone)]
pub struct DfaEdge {
    pub to: usize,
    pub ranges: Vec<(char, char)>,
}

#[derive(Debug, Clone)]
pub struct DfaState {
    pub id: usize,
    pub edges: Vec<DfaEdge>,
    pub is_accept: bool,
}

#[derive(Debug, Clone)]
pub struct Dfa {
    pub states: Vec<DfaState>,
    pub start: usize,
    pub accepts: Vec<usize>,
    pub has_start_anchor: bool,
    pub has_end_anchor: bool,
}

/// Computes disjoint alphabet minterms across all NFA transitions.
fn compute_alphabet_partition(nfa: &Nfa) -> Vec<(char, char)> {
    let mut endpoints = BTreeSet::new();
    for state in &nfa.states {
        for edge in &state.edges {
            if let TransitionLabel::Range(s, e) = edge.label {
                let s_u32 = s as u32;
                let e_u32 = e as u32;
                endpoints.insert(s_u32);
                if let Some(next) = e_u32.checked_add(1) {
                    endpoints.insert(next);
                }
            }
        }
    }

    let pts: Vec<u32> = endpoints.into_iter().collect();
    let mut intervals = Vec::new();

    for window in pts.windows(2) {
        let start = window[0];
        let end = window[1] - 1;
        if start <= end {
            if let (Some(c1), Some(c2)) = (char::from_u32(start), char::from_u32(end)) {
                let covered = nfa.states.iter().any(|st| {
                    st.edges.iter().any(|ed| match ed.label {
                        TransitionLabel::Range(rs, re) => rs <= c1 && c2 <= re,
                        TransitionLabel::Epsilon => false,
                    })
                });
                if covered {
                    intervals.push((c1, c2));
                }
            }
        }
    }

    intervals
}

/// Merges parallel transitions sharing the same target DFA state.
fn merge_parallel_edges(raw_edges: Vec<(usize, (char, char))>) -> Vec<DfaEdge> {
    let mut grouped: BTreeMap<usize, Vec<(char, char)>> = BTreeMap::new();
    for (to, range) in raw_edges {
        grouped.entry(to).or_default().push(range);
    }

    grouped
        .into_iter()
        .map(|(to, ranges)| DfaEdge {
            to,
            ranges: normalize_ranges(ranges),
        })
        .collect()
}

impl Dfa {
    /// Converts an epsilon-free NFA into a minimized DFA via Subset Construction.
    pub fn from_nfa(nfa: &Nfa) -> Result<Self, DfaError> {
        let minterms = compute_alphabet_partition(nfa);
        let mut subset_to_id: BTreeMap<BTreeSet<StateId>, usize> = BTreeMap::new();
        let mut queue: VecDeque<BTreeSet<StateId>> = VecDeque::new();
        let mut states: Vec<DfaState> = Vec::new();
        let mut accepts: Vec<usize> = Vec::new();

        let mut start_set = BTreeSet::new();
        start_set.insert(nfa.start);

        subset_to_id.insert(start_set.clone(), 0);
        queue.push_back(start_set.clone());

        let start_accept = start_set.iter().any(|&s| nfa.states[s].is_accept);
        if start_accept {
            accepts.push(0);
        }
        states.push(DfaState {
            id: 0,
            edges: Vec::new(),
            is_accept: start_accept,
        });

        while let Some(current_subset) = queue.pop_front() {
            let current_id = subset_to_id[&current_subset];
            let mut raw_transitions = Vec::new();

            for &(c_start, c_end) in &minterms {
                let mut next_subset = BTreeSet::new();
                for &nfa_state in &current_subset {
                    for edge in &nfa.states[nfa_state].edges {
                        if let TransitionLabel::Range(rs, re) = edge.label {
                            if rs <= c_start && c_end <= re {
                                next_subset.insert(edge.to);
                            }
                        }
                    }
                }

                if next_subset.is_empty() {
                    continue;
                }

                let target_id = if let Some(&existing_id) = subset_to_id.get(&next_subset) {
                    existing_id
                } else {
                    if states.len() >= MAX_DFA_STATES {
                        return Err(DfaError::DfaStateLimitExceeded);
                    }
                    let new_id = states.len();
                    let is_acc = next_subset.iter().any(|&s| nfa.states[s].is_accept);
                    if is_acc {
                        accepts.push(new_id);
                    }
                    states.push(DfaState {
                        id: new_id,
                        edges: Vec::new(),
                        is_accept: is_acc,
                    });
                    subset_to_id.insert(next_subset.clone(), new_id);
                    queue.push_back(next_subset);
                    new_id
                };

                raw_transitions.push((target_id, (c_start, c_end)));
            }

            states[current_id].edges = merge_parallel_edges(raw_transitions);
        }

        let dfa = Self {
            states,
            start: 0,
            accepts,
            has_start_anchor: nfa.has_start_anchor,
            has_end_anchor: nfa.has_end_anchor,
        };

        Ok(dfa.minimize())
    }

    /// Minimizes the DFA using Hopcroft's partition refinement algorithm.
    pub fn minimize(&self) -> Self {
        let n = self.states.len();
        if n <= 1 {
            return self.clone();
        }

        let mut endpoints = BTreeSet::new();
        for st in &self.states {
            for ed in &st.edges {
                for &(s, e) in &ed.ranges {
                    endpoints.insert(s as u32);
                    if let Some(nxt) = (e as u32).checked_add(1) {
                        endpoints.insert(nxt);
                    }
                }
            }
        }
        let pts: Vec<u32> = endpoints.into_iter().collect();
        let mut alphabet = Vec::new();
        for w in pts.windows(2) {
            if w[0] < w[1] {
                if let (Some(c1), Some(c2)) = (char::from_u32(w[0]), char::from_u32(w[1] - 1)) {
                    alphabet.push((c1, c2));
                }
            }
        }

        let mut accept_set = BTreeSet::new();
        let mut non_accept_set = BTreeSet::new();
        for st in &self.states {
            if st.is_accept {
                accept_set.insert(st.id);
            } else {
                non_accept_set.insert(st.id);
            }
        }

        let mut partitions: Vec<BTreeSet<usize>> = Vec::new();
        if !accept_set.is_empty() {
            partitions.push(accept_set.clone());
        }
        if !non_accept_set.is_empty() {
            partitions.push(non_accept_set.clone());
        }

        let mut worklist: VecDeque<BTreeSet<usize>> = VecDeque::new();
        if !accept_set.is_empty() {
            worklist.push_back(accept_set);
        }
        if !non_accept_set.is_empty() {
            worklist.push_back(non_accept_set);
        }

        let mut trans_table: Vec<Vec<Option<usize>>> = vec![vec![None; alphabet.len()]; n];
        for st in &self.states {
            for ed in &st.edges {
                for &(rs, re) in &ed.ranges {
                    for (idx, &(as_, ae)) in alphabet.iter().enumerate() {
                        if rs <= as_ && ae <= re {
                            trans_table[st.id][idx] = Some(ed.to);
                        }
                    }
                }
            }
        }

        while let Some(splitter) = worklist.pop_front() {
            for sym_idx in 0..alphabet.len() {
                let mut predecessors = BTreeSet::new();
                for (s, row) in trans_table.iter().enumerate() {
                    if let Some(target) = row[sym_idx] {
                        if splitter.contains(&target) {
                            predecessors.insert(s);
                        }
                    }
                }

                if predecessors.is_empty() {
                    continue;
                }

                let mut next_partitions = Vec::with_capacity(partitions.len());
                for part in partitions {
                    let inter: BTreeSet<usize> =
                        part.intersection(&predecessors).copied().collect();
                    let diff: BTreeSet<usize> =
                        part.difference(&predecessors).copied().collect();

                    if !inter.is_empty() && !diff.is_empty() {
                        if inter.len() <= diff.len() {
                            worklist.push_back(inter.clone());
                        } else {
                            worklist.push_back(diff.clone());
                        }
                        next_partitions.push(inter);
                        next_partitions.push(diff);
                    } else {
                        next_partitions.push(part);
                    }
                }
                partitions = next_partitions;
            }
        }

        let mut old_to_new = vec![0; n];
        let start_part_idx = partitions
            .iter()
            .position(|p| p.contains(&self.start))
            .unwrap_or(0);
        partitions.swap(0, start_part_idx);

        for (new_id, part) in partitions.iter().enumerate() {
            for &old_id in part {
                old_to_new[old_id] = new_id;
            }
        }

        let mut min_states = Vec::with_capacity(partitions.len());
        let mut min_accepts = Vec::new();

        for (new_id, part) in partitions.iter().enumerate() {
            let repr = *part.iter().next().unwrap();
            let is_acc = self.states[repr].is_accept;
            if is_acc {
                min_accepts.push(new_id);
            }

            let mut raw_edges = Vec::new();
            for ed in &self.states[repr].edges {
                let mapped_to = old_to_new[ed.to];
                for &r in &ed.ranges {
                    raw_edges.push((mapped_to, r));
                }
            }

            min_states.push(DfaState {
                id: new_id,
                edges: merge_parallel_edges(raw_edges),
                is_accept: is_acc,
            });
        }

        Self {
            states: min_states,
            start: 0,
            accepts: min_accepts,
            has_start_anchor: self.has_start_anchor,
            has_end_anchor: self.has_end_anchor,
        }
    }

    /// Synthesizes an equivalent, unambiguous regular expression via GNFA State Elimination.
    pub fn to_sanitized_regex(&self) -> Option<String> {
        if self.accepts.is_empty() {
            return None;
        }

        let n = self.states.len();
        let s_new = n;
        let f_new = n + 1;

        let mut gnfa: HashMap<(usize, usize), RegexExpr> = HashMap::new();
        gnfa.insert((s_new, self.start), RegexExpr::Epsilon);

        for st in &self.states {
            for ed in &st.edges {
                let expr = ranges_to_regex_expr(&ed.ranges);
                insert_union(&mut gnfa, st.id, ed.to, expr);
            }
            if st.is_accept {
                insert_union(&mut gnfa, st.id, f_new, RegexExpr::Epsilon);
            }
        }

        // Eliminate states in ascending order of (in_degree * out_degree) heuristic
        let mut remaining: Vec<usize> = (0..n).collect();

        while !remaining.is_empty() {
            let best_pos = remaining
                .iter()
                .enumerate()
                .min_by_key(|&(_, &k)| {
                    let in_deg = gnfa.keys().filter(|&&(u, v)| v == k && u != k).count();
                    let out_deg = gnfa.keys().filter(|&&(u, v)| u == k && v != k).count();
                    in_deg * out_deg
                })
                .map(|(idx, _)| idx)
                .unwrap();

            let k = remaining.remove(best_pos);
            let loop_expr = gnfa.remove(&(k, k));

            let incoming: Vec<(usize, RegexExpr)> = gnfa
                .iter()
                .filter(|&(&(u, v), _)| v == k && u != k)
                .map(|(&(u, _), e)| (u, e.clone()))
                .collect();

            let outgoing: Vec<(usize, RegexExpr)> = gnfa
                .iter()
                .filter(|&(&(u, v), _)| u == k && v != k)
                .map(|(&(_, v), e)| (v, e.clone()))
                .collect();

            for &(u, _) in &incoming {
                gnfa.remove(&(u, k));
            }
            for (v, _) in &outgoing {
                gnfa.remove(&(k, *v));
            }

            let star_loop = loop_expr.map(|r| r.star());

            for (u, r_in) in &incoming {
                for (v, r_out) in &outgoing {
                    let mut combined = r_in.clone();
                    if let Some(ref mid) = star_loop {
                        combined = combined.concat(mid.clone());
                    }
                    combined = combined.concat(r_out.clone());
                    insert_union(&mut gnfa, *u, *v, combined);
                }
            }
        }

        let final_expr = gnfa.get(&(s_new, f_new))?;
        let core_pattern = final_expr.render();

        let mut result = String::new();
        if self.has_start_anchor {
            result.push('^');
        }
        result.push_str(&core_pattern);
        if self.has_end_anchor {
            result.push('$');
        }
        Some(result)
    }
}

/// Algebraic regex representation for simplifying expressions during state elimination.
#[derive(Debug, Clone, PartialEq, Eq)]
enum RegexExpr {
    Epsilon,
    Atom(String),
    Concat(Vec<RegexExpr>),
    Union(Vec<RegexExpr>),
    Star(Box<RegexExpr>),
}

impl RegexExpr {
    fn concat(self, other: Self) -> Self {
        match (self, other) {
            (RegexExpr::Epsilon, r) | (r, RegexExpr::Epsilon) => r,
            (RegexExpr::Concat(mut a), RegexExpr::Concat(b)) => {
                a.extend(b);
                RegexExpr::Concat(a)
            }
            (RegexExpr::Concat(mut a), b) => {
                a.push(b);
                RegexExpr::Concat(a)
            }
            (a, RegexExpr::Concat(mut b)) => {
                b.insert(0, a);
                RegexExpr::Concat(b)
            }
            (a, b) => RegexExpr::Concat(vec![a, b]),
        }
    }

    fn union(self, other: Self) -> Self {
        if self == other {
            return self;
        }
        let mut items = match self {
            RegexExpr::Union(v) => v,
            single => vec![single],
        };
        match other {
            RegexExpr::Union(v) => {
                for item in v {
                    if !items.contains(&item) {
                        items.push(item);
                    }
                }
            }
            single => {
                if !items.contains(&single) {
                    items.push(single);
                }
            }
        }
        if items.len() == 1 {
            items.pop().unwrap()
        } else {
            RegexExpr::Union(items)
        }
    }

    fn star(self) -> Self {
        match self {
            RegexExpr::Epsilon => RegexExpr::Epsilon,
            RegexExpr::Star(inner) => RegexExpr::Star(inner),
            other => RegexExpr::Star(Box::new(other)),
        }
    }

    fn render(&self) -> String {
        match self {
            RegexExpr::Epsilon => String::new(),
            RegexExpr::Atom(s) => s.clone(),
            RegexExpr::Concat(items) => {
                // Simplify adjacent `R R*` sequences into `R+`
                let mut out = String::new();
                let mut i = 0;
                while i < items.len() {
                    if i + 1 < items.len() {
                        if let RegexExpr::Star(ref inner) = items[i + 1] {
                            if **inner == items[i] {
                                let base = render_wrapped_for_quantifier(&items[i]);
                                out.push_str(&format!("{base}+"));
                                i += 2;
                                continue;
                            }
                        }
                    }
                    match &items[i] {
                        RegexExpr::Union(_) => out.push_str(&format!("({})", items[i].render())),
                        other => out.push_str(&other.render()),
                    }
                    i += 1;
                }
                out
            }
            RegexExpr::Union(branches) => {
                // Simplify `(ε | R)` into `R?`
                let has_eps = branches.contains(&RegexExpr::Epsilon);
                let non_eps: Vec<&RegexExpr> = branches
                    .iter()
                    .filter(|b| **b != RegexExpr::Epsilon)
                    .collect();

                if has_eps && non_eps.len() == 1 {
                    let base = render_wrapped_for_quantifier(non_eps[0]);
                    return format!("{base}?");
                }

                let parts: Vec<String> = non_eps.iter().map(|b| b.render()).collect();
                let joined = parts.join("|");
                if has_eps {
                    format!("({joined})?")
                } else {
                    joined
                }
            }
            RegexExpr::Star(inner) => {
                let base = render_wrapped_for_quantifier(inner);
                format!("{base}*")
            }
        }
    }
}

fn render_wrapped_for_quantifier(expr: &RegexExpr) -> String {
    match expr {
        RegexExpr::Atom(_) => expr.render(),
        _ => format!("({})", expr.render()),
    }
}

fn insert_union(gnfa: &mut HashMap<(usize, usize), RegexExpr>, u: usize, v: usize, expr: RegexExpr) {
    if let Some(existing) = gnfa.remove(&(u, v)) {
        gnfa.insert((u, v), existing.union(expr));
    } else {
        gnfa.insert((u, v), expr);
    }
}

fn escape_char_for_regex(c: char, in_class: bool) -> String {
    match c {
        '\n' => "\\n".to_string(),
        '\r' => "\\r".to_string(),
        '\t' => "\\t".to_string(),
        '\\' | '[' | ']' | '-' | '^' if in_class => format!("\\{c}"),
        '\\' | '.' | '+' | '*' | '?' | '(' | ')' | '[' | ']' | '{' | '}' | '|' | '^' | '$'
            if !in_class =>
        {
            format!("\\{c}")
        }
        c if c.is_ascii_control() => format!("\\x{:02x}", c as u32),
        c => c.to_string(),
    }
}

pub fn format_ranges_label(ranges: &[(char, char)]) -> String {
    if ranges.is_empty() {
        return "∅".to_string();
    }
    if ranges.len() == 1 && ranges[0].0 == ranges[0].1 {
        return escape_char_for_regex(ranges[0].0, false);
    }
    if ranges == [('0', '9')] {
        return "\\d".to_string();
    }
    if ranges == [('0', '9'), ('A', 'Z'), ('_', '_'), ('a', 'z')] {
        return "\\w".to_string();
    }
    if ranges == [('\x00', '\x09'), ('\x0B', '\x7F')] {
        return ".".to_string();
    }

    let mut cls = String::from("[");
    for &(s, e) in ranges {
        if s == e {
            cls.push_str(&escape_char_for_regex(s, true));
        } else {
            cls.push_str(&format!(
                "{}-{}",
                escape_char_for_regex(s, true),
                escape_char_for_regex(e, true)
            ));
        }
    }
    cls.push(']');
    cls
}

fn ranges_to_regex_expr(ranges: &[(char, char)]) -> RegexExpr {
    RegexExpr::Atom(format_ranges_label(ranges))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::parser::parse_regex;

    #[test]
    fn test_dfa_minimization_and_sanitization() {
        let ast = parse_regex("^(a+)+$").unwrap();
        let nfa = Nfa::from_ast(&ast).to_epsilon_free();
        let dfa = Dfa::from_nfa(&nfa).unwrap();

        assert_eq!(dfa.states.len(), 2);

        let sanitized = dfa.to_sanitized_regex().unwrap();
        assert_eq!(sanitized, "^a+$");
    }

    #[test]
    fn test_state_explosion_guard() {
        let ast = parse_regex(".*a.{15}").unwrap();
        let nfa = Nfa::from_ast(&ast).to_epsilon_free();
        let res = Dfa::from_nfa(&nfa);

        assert_eq!(res.unwrap_err(), DfaError::DfaStateLimitExceeded);
    }
}

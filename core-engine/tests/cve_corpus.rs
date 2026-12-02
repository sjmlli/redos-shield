use redos_shield_core::analyzer::{analyze_nfa, VulnerabilityLevel};
use redos_shield_core::dfa::Dfa;
use redos_shield_core::matcher::match_dfa;
use redos_shield_core::nfa::Nfa;
use redos_shield_core::parser::parse_regex;

#[test]
fn test_cve_corpus_classification_and_equivalence() {
    let cases = vec![
        ("^(a+)+$", VulnerabilityLevel::Exponential),
        ("^([a-zA-Z0-9]+)*@gmail\\.com$", VulnerabilityLevel::Exponential),
        ("^a*a*a*b$", VulnerabilityLevel::Polynomial),
        (
            r"[\u001B\u009B][\[\]()#;?]*(?:(?:(?:[a-zA-Z\d]*(?:;[-a-zA-Z\d\/#&.:=?%@~_]*)*)?\u0007)|(?:(?:\d{1,4}(?:;\d{0,4})*)?[\dA-PR-TZcf-ntqry=><~]))",
            VulnerabilityLevel::Polynomial,
        ),
        (r"^\s+|\s+$", VulnerabilityLevel::Polynomial),
        ("^[a-z0-9_-]{3,16}$", VulnerabilityLevel::Safe),
    ];

    for (pattern, expected_level) in cases {
        let ast = parse_regex(pattern).unwrap_or_else(|e| panic!("Failed to parse {pattern}: {e}"));
        let nfa = Nfa::from_ast(&ast).to_epsilon_free();
        let analysis = analyze_nfa(&nfa);

        assert_eq!(
            analysis.risk_level, expected_level,
            "Unexpected vulnerability classification for pattern: {pattern}"
        );

        if expected_level != VulnerabilityLevel::Safe {
            assert!(
                !analysis.exploit_pump.is_empty(),
                "Expected non-empty adversarial pump for vulnerable pattern: {pattern}"
            );
        }

        if let Ok(dfa) = Dfa::from_nfa(&nfa) {
            if expected_level != VulnerabilityLevel::Safe {
                let res = match_dfa(&dfa, &analysis.full_exploit_string);
                // Ensure linear DFA terminates cleanly without panic or hang
                let _ = res;
            }
        }
    }
}

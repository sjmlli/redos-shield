use redos_shield_core::analyzer::{analyze_nfa, VulnerabilityLevel};
use redos_shield_core::dfa::Dfa;
use redos_shield_core::nfa::Nfa;
use redos_shield_core::parser::parse_regex;
use regex::Regex;
use serde_json::json;
use std::env;
use std::fs;
use std::path::{Path, PathBuf};
use std::process;

#[derive(Debug)]
struct CliFinding {
    file: String,
    line: usize,
    pattern: String,
    risk: VulnerabilityLevel,
    complexity: String,
    sanitized: Option<String>,
}

fn main() {
    let args: Vec<String> = env::args().collect();
    if args.len() < 2 || args.contains(&"--help".to_string()) || args.contains(&"-h".to_string()) {
        print_help();
        return;
    }

    let target_path = PathBuf::from(&args[1]);
    let sarif_mode = args.contains(&"--sarif".to_string());
    let fail_on_vuln = args.contains(&"--fail-on-vuln".to_string());

    if !target_path.exists() {
        eprintln!("Error: Path '{}' does not exist.", target_path.display());
        process::exit(2);
    }

    let mut files = Vec::new();
    collect_source_files(&target_path, &mut files);

    let literal_re =
        Regex::new(r#"(?:^|[=(:,\[!&|?]\s*)/((?:\\.|[^\\/\r\n])+)/[gimsuy]*"#).unwrap();
    let call_re = Regex::new(
        r#"(?:new\s+RegExp|RegExp|re\.(?:compile|match|search|findall|sub)|regexp\.MustCompile)\s*\(\s*r?(["'`])((?:\\.|[^\\])*?)(["'`])"#,
    )
    .unwrap();

    let mut findings = Vec::new();

    for file_path in &files {
        let Ok(content) = fs::read_to_string(file_path) else {
            continue;
        };
        let rel_path = file_path.display().to_string();

        for (idx, line_str) in content.lines().enumerate() {
            let line_num = idx + 1;
            let trimmed = line_str.trim();
            if trimmed.starts_with("//") || trimmed.starts_with('#') || trimmed.starts_with("/*") {
                continue;
            }

            let mut line_patterns = Vec::new();
            for cap in literal_re.captures_iter(line_str) {
                if let Some(m) = cap.get(1) {
                    line_patterns.push(m.as_str().to_string());
                }
            }
            for cap in call_re.captures_iter(line_str) {
                if let (Some(q1), Some(m), Some(q2)) = (cap.get(1), cap.get(2), cap.get(3)) {
                    if q1.as_str() == q2.as_str() {
                        let mut pat = m.as_str().to_string();
                        if !line_str.contains("r\"") && !line_str.contains("r'") {
                            pat = pat.replace("\\\\", "\\");
                        }
                        line_patterns.push(pat);
                    }
                }
            }

            line_patterns.sort();
            line_patterns.dedup();

            for pat in line_patterns {
                if pat.is_empty() || pat.len() > 300 {
                    continue;
                }
                if let Ok(ast) = parse_regex(&pat) {
                    let nfa = Nfa::from_ast(&ast).to_epsilon_free();
                    let vuln = analyze_nfa(&nfa);
                    let sanitized = Dfa::from_nfa(&nfa)
                        .ok()
                        .and_then(|d| d.to_sanitized_regex());

                    findings.push(CliFinding {
                        file: rel_path.clone(),
                        line: line_num,
                        pattern: pat,
                        risk: vuln.risk_level,
                        complexity: vuln.complexity_notation,
                        sanitized,
                    });
                }
            }
        }
    }

    let vuln_count = findings
        .iter()
        .filter(|f| f.risk != VulnerabilityLevel::Safe)
        .count();

    if sarif_mode {
        print_sarif(&findings);
    } else {
        print_human_report(files.len(), &findings);
    }

    if fail_on_vuln && vuln_count > 0 {
        process::exit(1);
    }
}

fn collect_source_files(path: &Path, out: &mut Vec<PathBuf>) {
    if path.is_file() {
        out.push(path.to_path_buf());
        return;
    }
    let Ok(entries) = fs::read_dir(path) else {
        return;
    };
    for entry in entries.flatten() {
        let p = entry.path();
        let name = entry.file_name().to_string_lossy().to_string();
        if name.starts_with('.') || name == "node_modules" || name == "target" || name == "dist" {
            continue;
        }
        if p.is_dir() {
            collect_source_files(&p, out);
        } else if let Some(ext) = p.extension().and_then(|e| e.to_str()) {
            if matches!(ext, "js" | "ts" | "jsx" | "tsx" | "py" | "go" | "java" | "rs") {
                out.push(p);
            }
        }
    }
}

fn print_human_report(scanned_files: usize, findings: &[CliFinding]) {
    println!("=========================================================================");
    println!(" REDOS-SHIELD CLI - STATIC AUTOMATA AMBIGUITY SCANNER");
    println!(" Scanned Files: {} | Extracted Patterns: {}", scanned_files, findings.len());
    println!("=========================================================================");

    for f in findings {
        let badge = match f.risk {
            VulnerabilityLevel::Exponential => "\x1b[1;31m[CRITICAL / EDA]\x1b[0m",
            VulnerabilityLevel::Polynomial => "\x1b[1;33m[VULNERABLE / IDA]\x1b[0m",
            VulnerabilityLevel::Safe => "\x1b[1;32m[SAFE / LINEAR]\x1b[0m",
        };

        println!("{}:{}  {}  {}", f.file, f.line, badge, f.complexity);
        println!("   Pattern : /{}/", f.pattern);
        if f.risk != VulnerabilityLevel::Safe {
            if let Some(ref fix) = f.sanitized {
                println!("   Rewrite : {}", fix);
            }
        }
        println!("-------------------------------------------------------------------------");
    }
}

fn print_sarif(findings: &[CliFinding]) {
    let results: Vec<_> = findings
        .iter()
        .filter(|f| f.risk != VulnerabilityLevel::Safe)
        .map(|f| {
            let is_exp = f.risk == VulnerabilityLevel::Exponential;
            json!({
                "ruleId": if is_exp { "REDOS-001" } else { "REDOS-002" },
                "level": if is_exp { "error" } else { "warning" },
                "message": {
                    "text": format!(
                        "Pattern /{}/ exhibits {}. Suggested rewrite: {}",
                        f.pattern,
                        f.complexity,
                        f.sanitized.as_deref().unwrap_or("N/A")
                    )
                },
                "locations": [{
                    "physicalLocation": {
                        "artifactLocation": { "uri": f.file },
                        "region": { "startLine": f.line, "startColumn": 1 }
                    }
                }]
            })
        })
        .collect();

    let sarif = json!({
        "$schema": "https://raw.githubusercontent.com/oasis-tcs/sarif-spec/master/Schemata/sarif-schema-2.1.0.json",
        "version": "2.1.0",
        "runs": [{
            "tool": {
                "driver": {
                    "name": "ReDoS-Shield CLI",
                    "version": "1.0.0"
                }
            },
            "results": results
        }]
    });

    println!("{}", serde_json::to_string_pretty(&sarif).unwrap());
}

fn print_help() {
    println!("ReDoS-Shield CLI v1.0.0");
    println!("Usage: redos-shield-cli <FILE_OR_DIR> [--sarif] [--fail-on-vuln]");
}

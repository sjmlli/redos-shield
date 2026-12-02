use thiserror::Error;

#[derive(Error, Debug, Clone, PartialEq)]
pub enum ParseError {
    #[error("Syntax error at column {col}: {msg}")]
    SyntaxError { col: usize, msg: String },
    #[error("Unsupported feature at column {col}: {msg}")]
    UnsupportedFeature { col: usize, msg: String },
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum RegexAst {
    Empty,
    CharSet(Vec<(char, char)>),
    Concat(Vec<RegexAst>),
    Alternation(Vec<RegexAst>),
    Repetition {
        expr: Box<RegexAst>,
        min: usize,
        max: Option<usize>,
    },
    AtomicGroup(Box<RegexAst>),
    StartAnchor,
    EndAnchor,
}

/// Normalizes inclusive character intervals by sorting and merging overlapping/adjacent ranges.
pub fn normalize_ranges(mut ranges: Vec<(char, char)>) -> Vec<(char, char)> {
    if ranges.is_empty() {
        return ranges;
    }
    ranges.sort_by_key(|r| r.0);
    let mut merged: Vec<(char, char)> = Vec::with_capacity(ranges.len());
    for (start, end) in ranges {
        if let Some(last) = merged.last_mut() {
            let last_end_u32 = last.1 as u32;
            let start_u32 = start as u32;
            if start_u32 <= last_end_u32.saturating_add(1) {
                if end > last.1 {
                    last.1 = end;
                }
                continue;
            }
        }
        merged.push((start, end));
    }
    merged
}

/// Complements a set of character ranges over ASCII [0x00, 0x7F].
pub fn complement_ascii_ranges(ranges: &[(char, char)]) -> Vec<(char, char)> {
    let norm = normalize_ranges(ranges.to_vec());
    let mut comp = Vec::new();
    let mut cursor: u32 = 0x00;
    let max_ascii: u32 = 0x7F;

    for (s, e) in norm {
        let s_u32 = s as u32;
        let e_u32 = e as u32;
        if s_u32 > max_ascii {
            break;
        }
        if cursor < s_u32 {
            if let (Some(c1), Some(c2)) = (char::from_u32(cursor), char::from_u32(s_u32 - 1)) {
                comp.push((c1, c2));
            }
        }
        cursor = e_u32.saturating_add(1);
    }

    if cursor <= max_ascii {
        if let (Some(c1), Some(c2)) = (char::from_u32(cursor), char::from_u32(max_ascii)) {
            comp.push((c1, c2));
        }
    }
    comp
}

struct Parser {
    chars: Vec<char>,
    pos: usize,
}

impl Parser {
    fn new(input: &str) -> Self {
        Self {
            chars: input.chars().collect(),
            pos: 0,
        }
    }

    fn peek(&self) -> Option<char> {
        self.chars.get(self.pos).copied()
    }

    fn advance(&mut self) -> Option<char> {
        let ch = self.chars.get(self.pos).copied();
        if ch.is_some() {
            self.pos += 1;
        }
        ch
    }

    fn parse_alternation(&mut self) -> Result<RegexAst, ParseError> {
        let mut branches = vec![self.parse_concat()?];
        while self.peek() == Some('|') {
            self.advance();
            branches.push(self.parse_concat()?);
        }
        if branches.len() == 1 {
            Ok(branches.pop().unwrap())
        } else {
            Ok(RegexAst::Alternation(branches))
        }
    }

    fn parse_concat(&mut self) -> Result<RegexAst, ParseError> {
        let mut items = Vec::new();
        while let Some(ch) = self.peek() {
            if ch == ')' || ch == '|' {
                break;
            }
            items.push(self.parse_quantified()?);
        }
        if items.is_empty() {
            Ok(RegexAst::Empty)
        } else if items.len() == 1 {
            Ok(items.pop().unwrap())
        } else {
            Ok(RegexAst::Concat(items))
        }
    }

    fn parse_quantified(&mut self) -> Result<RegexAst, ParseError> {
        let atom = self.parse_atom()?;
        let mut current = atom;

        while let Some(ch) = self.peek() {
            let (min, max) = match ch {
                '*' => {
                    self.advance();
                    (0, None)
                }
                '+' => {
                    self.advance();
                    (1, None)
                }
                '?' => {
                    self.advance();
                    (0, Some(1))
                }
                '{' => {
                    let saved_pos = self.pos;
                    if let Ok(bounds) = self.parse_brace_quantifier() {
                        bounds
                    } else {
                        self.pos = saved_pos;
                        break;
                    }
                }
                _ => break,
            };

            let mut is_possessive = false;
            if self.peek() == Some('?') {
                // Lazy modifier
                self.advance();
            } else if self.peek() == Some('+') {
                // Possessive modifier (eliminates internal backtracking)
                self.advance();
                is_possessive = true;
            }

            let rep = RegexAst::Repetition {
                expr: Box::new(current),
                min,
                max,
            };

            current = if is_possessive {
                RegexAst::AtomicGroup(Box::new(rep))
            } else {
                rep
            };
        }

        Ok(current)
    }

    fn parse_brace_quantifier(&mut self) -> Result<(usize, Option<usize>), ParseError> {
        let start_col = self.pos + 1;
        self.advance(); // consume '{'
        let min = self.parse_number().ok_or_else(|| ParseError::SyntaxError {
            col: start_col,
            msg: "Expected integer in quantifier".into(),
        })?;

        let max = if self.peek() == Some(',') {
            self.advance();
            if self.peek() == Some('}') {
                None
            } else {
                let m = self.parse_number().ok_or_else(|| ParseError::SyntaxError {
                    col: self.pos + 1,
                    msg: "Expected upper bound integer".into(),
                })?;
                if m < min {
                    return Err(ParseError::SyntaxError {
                        col: start_col,
                        msg: format!("Quantifier upper bound {m} is less than lower bound {min}"),
                    });
                }
                Some(m)
            }
        } else {
            Some(min)
        };

        if self.advance() != Some('}') {
            return Err(ParseError::SyntaxError {
                col: self.pos + 1,
                msg: "Unclosed '{' quantifier".into(),
            });
        }

        Ok((min, max))
    }

    fn parse_number(&mut self) -> Option<usize> {
        let start = self.pos;
        while let Some(c) = self.peek() {
            if c.is_ascii_digit() {
                self.advance();
            } else {
                break;
            }
        }
        if self.pos == start {
            None
        } else {
            let s: String = self.chars[start..self.pos].iter().collect();
            s.parse().ok()
        }
    }

    fn parse_atom(&mut self) -> Result<RegexAst, ParseError> {
        let col = self.pos + 1;
        let ch = self.advance().ok_or_else(|| ParseError::SyntaxError {
            col,
            msg: "Unexpected end of pattern".into(),
        })?;

        match ch {
            '^' => Ok(RegexAst::StartAnchor),
            '$' => Ok(RegexAst::EndAnchor),
            '.' => Ok(RegexAst::CharSet(vec![('\x00', '\x09'), ('\x0B', '\x7F')])),
            '(' => {
                let mut is_atomic = false;
                if self.peek() == Some('?') {
                    self.advance(); // consume '?'
                    match self.peek() {
                        Some(':') => {
                            self.advance(); // non-capturing group (?:...)
                        }
                        Some('>') => {
                            self.advance(); // atomic group (?>...)
                            is_atomic = true;
                        }
                        Some('=') | Some('!') => {
                            return Err(ParseError::UnsupportedFeature {
                                col,
                                msg: "Lookahead assertions (?= / ?!) are outside regular automata scope".into(),
                            });
                        }
                        Some('<') => {
                            self.advance();
                            if matches!(self.peek(), Some('=') | Some('!')) {
                                return Err(ParseError::UnsupportedFeature {
                                    col,
                                    msg: "Lookbehind assertions are outside regular automata scope".into(),
                                });
                            }
                            // Named capturing group (?<name>...)
                            while let Some(c) = self.advance() {
                                if c == '>' {
                                    break;
                                }
                            }
                        }
                        _ => {}
                    }
                }
                let inner = self.parse_alternation()?;
                if self.advance() != Some(')') {
                    return Err(ParseError::SyntaxError {
                        col: self.pos + 1,
                        msg: "Unclosed '(' group".into(),
                    });
                }
                if is_atomic {
                    Ok(RegexAst::AtomicGroup(Box::new(inner)))
                } else {
                    Ok(inner)
                }
            }
            '[' => self.parse_char_class(),
            '\\' => {
                let ranges = self.parse_escape(col)?;
                Ok(RegexAst::CharSet(normalize_ranges(ranges)))
            }
            '*' | '+' | '?' => Err(ParseError::SyntaxError {
                col,
                msg: format!("Quantifier '{ch}' has no preceding atom"),
            }),
            literal => Ok(RegexAst::CharSet(vec![(literal, literal)])),
        }
    }

    fn parse_hex_exact(&mut self, digits: usize, col: usize) -> Result<char, ParseError> {
        let mut val: u32 = 0;
        for _ in 0..digits {
            let c = self.advance().ok_or_else(|| ParseError::SyntaxError {
                col,
                msg: "Incomplete hexadecimal/unicode escape sequence".into(),
            })?;
            let digit = c.to_digit(16).ok_or_else(|| ParseError::SyntaxError {
                col,
                msg: format!("Invalid hex digit '{c}' in escape sequence"),
            })?;
            val = (val << 4) | digit;
        }
        let mapped = if val <= 0x7F { val } else { 0x7F };
        char::from_u32(mapped).ok_or_else(|| ParseError::SyntaxError {
            col,
            msg: "Invalid character codepoint".into(),
        })
    }

    fn parse_escape(&mut self, col: usize) -> Result<Vec<(char, char)>, ParseError> {
        let esc = self.advance().ok_or_else(|| ParseError::SyntaxError {
            col,
            msg: "Trailing backslash '\\'".into(),
        })?;

        match esc {
            'd' => Ok(vec![('0', '9')]),
            'D' => Ok(complement_ascii_ranges(&[('0', '9')])),
            'w' => Ok(vec![('0', '9'), ('A', 'Z'), ('_', '_'), ('a', 'z')]),
            'W' => Ok(complement_ascii_ranges(&[
                ('0', '9'),
                ('A', 'Z'),
                ('_', '_'),
                ('a', 'z'),
            ])),
            's' => Ok(vec![(' ', ' '), ('\t', '\r')]),
            'S' => Ok(complement_ascii_ranges(&[(' ', ' '), ('\t', '\r')])),
            'n' => Ok(vec![('\n', '\n')]),
            'r' => Ok(vec![('\r', '\r')]),
            't' => Ok(vec![('\t', '\t')]),
            '0' => Ok(vec![('\0', '\0')]),
            'x' => {
                let c = self.parse_hex_exact(2, col)?;
                Ok(vec![(c, c)])
            }
            'u' => {
                let c = self.parse_hex_exact(4, col)?;
                Ok(vec![(c, c)])
            }
            '1'..='9' => Err(ParseError::UnsupportedFeature {
                col,
                msg: format!("Backreference '\\{esc}' makes the language non-regular"),
            }),
            other => Ok(vec![(other, other)]),
        }
    }

    fn parse_char_class(&mut self) -> Result<RegexAst, ParseError> {
        let start_col = self.pos;
        let negated = if self.peek() == Some('^') {
            self.advance();
            true
        } else {
            false
        };

        let mut ranges: Vec<(char, char)> = Vec::new();
        let mut first = true;

        while let Some(ch) = self.peek() {
            if ch == ']' && !first {
                self.advance();
                let normalized = normalize_ranges(ranges);
                let final_ranges = if negated {
                    complement_ascii_ranges(&normalized)
                } else {
                    normalized
                };
                return Ok(RegexAst::CharSet(final_ranges));
            }
            first = false;

            let start_char = self.parse_class_item()?;
            if self.peek() == Some('-') && self.chars.get(self.pos + 1) != Some(&']') {
                self.advance();
                let end_char = self.parse_class_item()?;
                if start_char > end_char {
                    return Err(ParseError::SyntaxError {
                        col: self.pos,
                        msg: format!("Invalid range '{start_char}-{end_char}' in character class"),
                    });
                }
                ranges.push((start_char, end_char));
            } else {
                match start_char {
                    '\u{E001}' => ranges.extend([('0', '9')]),
                    '\u{E002}' => ranges.extend([('0', '9'), ('A', 'Z'), ('_', '_'), ('a', 'z')]),
                    '\u{E003}' => ranges.extend([(' ', ' '), ('\t', '\r')]),
                    '\u{E004}' => ranges.extend(complement_ascii_ranges(&[('0', '9')])),
                    '\u{E005}' => ranges.extend(complement_ascii_ranges(&[
                        ('0', '9'),
                        ('A', 'Z'),
                        ('_', '_'),
                        ('a', 'z'),
                    ])),
                    '\u{E006}' => ranges.extend(complement_ascii_ranges(&[(' ', ' '), ('\t', '\r')])),
                    c => ranges.push((c, c)),
                }
            }
        }

        Err(ParseError::SyntaxError {
            col: start_col,
            msg: "Unclosed '[' character class".into(),
        })
    }

    fn parse_class_item(&mut self) -> Result<char, ParseError> {
        let col = self.pos + 1;
        let ch = self.advance().ok_or_else(|| ParseError::SyntaxError {
            col,
            msg: "Unexpected end inside character class".into(),
        })?;
        if ch == '\\' {
            let esc = self.advance().ok_or_else(|| ParseError::SyntaxError {
                col,
                msg: "Trailing '\\' inside character class".into(),
            })?;
            Ok(match esc {
                'd' => '\u{E001}',
                'w' => '\u{E002}',
                's' => '\u{E003}',
                'D' => '\u{E004}',
                'W' => '\u{E005}',
                'S' => '\u{E006}',
                'n' => '\n',
                'r' => '\r',
                't' => '\t',
                'x' => self.parse_hex_exact(2, col)?,
                'u' => self.parse_hex_exact(4, col)?,
                other => other,
            })
        } else {
            Ok(ch)
        }
    }
}

pub fn parse_regex(input: &str) -> Result<RegexAst, ParseError> {
    let mut parser = Parser::new(input);
    let ast = parser.parse_alternation()?;
    if parser.pos < parser.chars.len() {
        return Err(ParseError::SyntaxError {
            col: parser.pos + 1,
            msg: format!("Unexpected token '{}'", parser.chars[parser.pos]),
        });
    }
    Ok(ast)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_basic_nested_quantifier() {
        let ast = parse_regex("^(a+)+$").unwrap();
        assert!(matches!(ast, RegexAst::Concat(_)));
    }

    #[test]
    fn test_possessive_and_atomic_groups() {
        let ast1 = parse_regex("^(a++)+$").unwrap();
        let ast2 = parse_regex("^(?>a+)+$").unwrap();
        assert!(matches!(ast1, RegexAst::Concat(_)));
        assert!(matches!(ast2, RegexAst::Concat(_)));
    }

    #[test]
    fn test_non_capturing_and_unicode_escapes() {
        let ast = parse_regex(r"[\u001B\u009B](?:a+|b*?)").unwrap();
        assert!(matches!(ast, RegexAst::Concat(_)));
    }

    #[test]
    fn test_char_class_merging() {
        let ranges = normalize_ranges(vec![('a', 'c'), ('b', 'e'), ('f', 'g')]);
        assert_eq!(ranges, vec![('a', 'g')]);
    }

    #[test]
    fn test_syntax_error_column() {
        let err = parse_regex("abc(def").unwrap_err();
        assert!(matches!(err, ParseError::SyntaxError { .. }));
    }
}

/* tslint:disable */
/* eslint-disable */

export function analyze_regex(pattern: string): any;

export function check_regex_equivalence(pattern1: string, pattern2: string): any;

export function run_dfa_matcher(pattern: string, input: string): any;

export function simulate_nfa_backtracking(pattern: string, input: string, max_steps: number): any;

export function trace_dfa_execution(pattern: string, input: string): any;

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly analyze_regex: (a: number, b: number) => any;
    readonly check_regex_equivalence: (a: number, b: number, c: number, d: number) => any;
    readonly run_dfa_matcher: (a: number, b: number, c: number, d: number) => any;
    readonly simulate_nfa_backtracking: (a: number, b: number, c: number, d: number, e: number) => any;
    readonly trace_dfa_execution: (a: number, b: number, c: number, d: number) => any;
    readonly __wbindgen_malloc: (a: number, b: number) => number;
    readonly __wbindgen_realloc: (a: number, b: number, c: number, d: number) => number;
    readonly __wbindgen_free: (a: number, b: number, c: number) => void;
    readonly __externref_table_alloc: () => number;
    readonly __wbindgen_externrefs: WebAssembly.Table;
    readonly __wbindgen_start: () => void;
}

export type SyncInitInput = BufferSource | WebAssembly.Module;

/**
 * Instantiates the given `module`, which can either be bytes or
 * a precompiled `WebAssembly.Module`.
 *
 * @param {{ module: SyncInitInput }} module - Passing `SyncInitInput` directly is deprecated.
 *
 * @returns {InitOutput}
 */
export function initSync(module: { module: SyncInitInput } | SyncInitInput): InitOutput;

/**
 * If `module_or_path` is {RequestInfo} or {URL}, makes a request and
 * for everything else, calls `WebAssembly.instantiate` directly.
 *
 * @param {{ module_or_path: InitInput | Promise<InitInput> }} module_or_path - Passing `InitInput` directly is deprecated.
 *
 * @returns {Promise<InitOutput>}
 */
export default function __wbg_init (module_or_path?: { module_or_path: InitInput | Promise<InitInput> } | InitInput | Promise<InitInput>): Promise<InitOutput>;

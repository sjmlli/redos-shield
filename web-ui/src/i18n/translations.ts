export type Lang = 'en' | 'fa';

export const UI_TEXT = {
  en: {
    subtitle: 'STATIC AUTOMATA AMBIGUITY ANALYZER & DFA COMPILER',
    tabAnalyzer: '01. ANALYZER & GRAPH',
    tabSandbox: '02. SANDBOX & DEBUGGER',
    tabEquivalence: '03. EQUIVALENCE DIFF',
    tabScanner: '04. CODEBASE SCANNER & CLI',
    themeLabel: 'THEME',
    langLabel: 'FA / فارسی',
    validWitnessTitle: 'POSITIVE TEST WITNESSES (VALID MATCH SAMPLES)',
    validWitnessHint: 'Click any valid sample to trace its path in the DFA Sandbox:',
  },
  fa: {
    subtitle: 'تحلیل‌گر استاتیک ابهام اتوماتا و کامپایلر خطی DFA',
    tabAnalyzer: '۰۱. تحلیل‌گر و گراف اتوماتا',
    tabSandbox: '۰۲. آزمایشگاه زنده و دیباگر',
    tabEquivalence: '۰۳. مقایسه هم‌ارزی دو RegEx',
    tabScanner: '۰۴. اسکنر سورس‌کد و CLI',
    themeLabel: 'پوسته',
    langLabel: 'EN / English',
    validWitnessTitle: 'نمونه رشته‌های معتبر (POSITIVE WITNESSES)',
    validWitnessHint: 'برای مشاهده مسیر حرکت روی گراف DFA روی هر نمونه کلیک کنید:',
  },
} as const;

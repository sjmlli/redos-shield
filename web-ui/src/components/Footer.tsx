import React from 'react';

interface FooterProps {
  isValidSyntax: boolean;
  riskLevel: string;
  nfaStates: number;
  dfaStates: number;
}

export const Footer: React.FC<FooterProps> = ({
  isValidSyntax,
  riskLevel,
  nfaStates,
  dfaStates,
}) => {
  return (
    <footer className="border-t border-[var(--border-strong)] bg-[var(--bg-surface)] mt-auto">
      <div className="max-w-[1440px] mx-auto px-6 py-2.5 flex flex-wrap items-center justify-between gap-4 font-mono text-[11px] text-[var(--text-muted)]">
        <div className="flex items-center gap-4">
          <span className="flex items-center gap-1.5">
            <span
              className={`inline-block w-2 h-2 rounded-full ${
                !isValidSyntax
                  ? 'bg-[#DC2626]'
                  : riskLevel === 'Safe'
                  ? 'bg-[#059669]'
                  : 'bg-[#D97706]'
              }`}
            />
            STATUS: {!isValidSyntax ? 'SYNTAX ERROR' : riskLevel.toUpperCase()}
          </span>
          {isValidSyntax && (
            <span>
              NFA: {nfaStates} STATES · DFA: {dfaStates} STATES
            </span>
          )}
        </div>

        <div className="flex items-center gap-4">
          <span>ALGORITHMS: M² PRODUCT AUTOMATON · TARJAN SCC · HOPCROFT DFA</span>
        </div>
      </div>
    </footer>
  );
};

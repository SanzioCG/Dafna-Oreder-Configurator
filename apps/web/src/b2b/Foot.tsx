import type { ReactNode } from 'react';

/** Always in sight under a stage: what is still missing, and the one thing to do next. */
export function Foot({ says, children }: { says: string | null; children: ReactNode }) {
  return (
    <footer className="b2b-foot">
      <p data-testid="b2b-missing">{says}</p>
      {children}
    </footer>
  );
}

import type { ReactNode } from "react";

export function PersistentReadPane({ active, children }: { active: boolean; children: ReactNode }) {
  return (
    <div className="read-col" hidden={!active} aria-hidden={!active}>
      {children}
    </div>
  );
}

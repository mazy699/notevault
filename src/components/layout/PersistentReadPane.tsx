import type { ReactNode } from "react";

export function PersistentReadPane({ active, children }: { active: boolean; children: ReactNode }) {
  return (
    <div
      className={`read-col${active ? "" : " read-col-inactive"}`}
      aria-hidden={!active}
      inert={!active}
    >
      {children}
    </div>
  );
}

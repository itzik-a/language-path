import { useEffect, useRef } from "react";
import type { View } from "../lib/route";
import { KEY_GROUPS, screenKeys, type KeyGroup } from "../lib/shortcuts";
import { closeSheet, Sheet } from "./ui";

/** The keyboard shortcuts (opened with ?): this screen's first, then the rest. */
export function KeysSheet({ view, sub, onClose }: { view: View; sub?: string; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const here = screenKeys(view, sub);
  const groups = [...KEY_GROUPS.filter((g) => g.id === here), ...KEY_GROUPS.filter((g) => g.id !== here)];

  // ? again closes it, like Esc
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === "?" && !e.metaKey && !e.ctrlKey && !e.altKey) { e.preventDefault(); closeSheet(ref.current); } };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  return (
    <Sheet title="Keyboard shortcuts" onClose={onClose}>
      <div ref={ref} className="keys-sheet">
        <p className="muted small">Plain keys, with nothing typed in a box (there only ↵ and Esc count).</p>
        {groups.map((g) => <Group key={g.id} g={g} here={g.id === here} />)}
      </div>
    </Sheet>
  );
}

function Group({ g, here }: { g: KeyGroup; here: boolean }) {
  return (
    <section className={`keys-group${here ? " here" : ""}`}>
      <h3>{g.title}{here && <span className="tag">This screen</span>}</h3>
      <dl>
        {g.rows.map(([keys, what]) => (
          <div key={keys.join()} className="keys-row">
            <dt>{keys.map((k) => <kbd key={k}>{k}</kbd>)}</dt>
            <dd>{what}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

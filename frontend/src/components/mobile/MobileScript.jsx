export const MarkChip = ({ m, cat, onOpen }) => (
  <button data-testid={`mobile-mark-${m.id}`} onClick={() => onOpen(m.id)}
    className="mx-0.5 inline-flex items-center gap-1 rounded-sm border px-1.5 py-0.5 align-middle font-mono text-[11px] font-semibold"
    style={{ borderColor: cat?.color, color: cat?.color, background: `${cat?.color}1A` }}>
    {m.display}{m._pending && <span className="h-1.5 w-1.5 rounded-full bg-[hsl(var(--gold))]" />}
  </button>
);

export function MobileScript({ snap, catMap, onOpen }) {
  const byBlock = {};
  snap.marks.forEach((m) => { if (m.anchor?.type === "text" && !m.anchor_review) (byBlock[m.anchor.block_id] ||= []).push(m); });
  return (
    <div className="space-y-6 p-4" data-testid="mobile-script">
      {snap.scripts.map((s) => (
        <section key={s.id}>
          <p className="eyebrow">{s.name} · v{s.version || 1}</p>
          <div className="mt-3 space-y-3 font-script text-[17px] leading-relaxed">
            {(s.blocks || []).map((b) => (
              <p key={b.id} className={b.style === "heading" ? "font-sans text-sm font-semibold uppercase tracking-wider text-primary" : ""}>
                {(byBlock[b.id] || []).map((m) => <MarkChip key={m.id} m={m} cat={catMap[m.category_id]} onOpen={onOpen} />)} {b.text}
              </p>
            ))}
            {!s.blocks?.length && <p className="text-sm text-muted-foreground">{s.note}</p>}
          </div>
        </section>
      ))}
    </div>
  );
}

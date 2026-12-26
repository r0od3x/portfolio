import { useEffect, useRef } from "react";

/** A headline that rises into place. `loud` is the games' own lettering, which springs out to full width. */
export function Big({ lines, as: Tag = "h2", loud = false }: { lines: string[]; as?: "h1" | "h2" | "h3"; loud?: boolean }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const el = ref.current!;
    const io = new IntersectionObserver(([e]) => el.classList.toggle("landed", e.isIntersecting), { threshold: 0.3 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <Tag ref={ref} className={`big ${loud ? "loud" : ""}`} aria-label={lines.join(" ")}>
      {lines.map((l, i) => (
        <span key={l} aria-hidden style={{ "--i": i } as React.CSSProperties}><span>{l}</span></span>
      ))}
    </Tag>
  );
}

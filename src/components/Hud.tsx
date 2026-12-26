import { useCallback, useEffect, useRef, useState } from "react";
import { nav, profile } from "@/data/content";
import { tones } from "@/data/tones";
import { goTo, holdScroll } from "@/hooks/useLenis";
import { useWorldEvent } from "@/world/context";
import { setSound } from "@/world/sound";

/** Which section is under the top bar. */
function useSection() {
  const [act, set] = useState("hero");
  useEffect(() => {
    const all = [...document.querySelectorAll<HTMLElement>("[data-act]")];
    const look = () => {
      const here = all.findLast((s) => s.getBoundingClientRect().top <= 28);
      if (here) set(here.dataset.act!);
    };
    look();
    addEventListener("scroll", look, { passive: true });
    return () => removeEventListener("scroll", look);
  }, []);
  return act;
}

function Menu({ open, close }: { open: boolean; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
    if (open) { holdScroll(true); return () => holdScroll(false); }
  }, [open]);
  return (
    <dialog ref={ref} className="menu" onClose={close} aria-label="Menu">
      <button type="button" className="menu-close" onClick={close}>Close</button>
      <ul>
        {nav.map((n) => <li key={n.act}><button type="button" onClick={() => { close(); setTimeout(() => goTo(n.act), 60); }}>{n.label}</button></li>)}
        <li><a href={profile.resume} target="_blank" rel="noreferrer">Résumé</a></li>
      </ul>
    </dialog>
  );
}

/** The games are allowed to raise their voice. */
function Shout() {
  const [word, setWord] = useState<{ text: string; id: number } | null>(null);
  useWorldEvent("shout", useCallback((text: string) => setWord({ text, id: Date.now() }), []));
  useEffect(() => {
    if (!word) return;
    const id = setTimeout(() => setWord(null), 1500);
    return () => clearTimeout(id);
  }, [word]);
  return word ? <div className="shout" key={word.id} aria-hidden><span>{word.text}</span></div> : null;
}

export function Hud({ has3d }: { has3d: boolean }) {
  const [open, setOpen] = useState(false);
  const [sound, set] = useState(false);
  const act = useSection();
  const games = act === "chess" || act === "rabbits";
  return (
    <>
      <header className={`bar ${tones[act].dark ? "dark" : ""}`} style={{ backgroundColor: tones[act].bg }}>
        <button type="button" className="bar-name" onClick={() => goTo("hero")}>Reda Ghalbi</button>
        {has3d && games && (
          <button type="button" className="bar-sound" aria-pressed={sound} onClick={() => { set(!sound); void setSound(!sound); }}>
            Sound {sound ? "on" : "off"}
          </button>
        )}
        <nav aria-label="Sections">
          {nav.map((n) => <button type="button" key={n.act} onClick={() => goTo(n.act)}>{n.label}</button>)}
          <a href={profile.resume} target="_blank" rel="noreferrer">Résumé</a>
        </nav>
        <button type="button" className="bar-menu" aria-haspopup="dialog" onClick={() => setOpen(true)}>Menu</button>
      </header>
      {has3d && <Shout />}
      <Menu open={open} close={() => setOpen(false)} />
    </>
  );
}

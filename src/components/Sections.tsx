import { useCallback, useState } from "react";
import { cards, certificates, life, more, news, profile, projects, record, skills, type Project } from "@/data/content";
import { tones } from "@/data/tones";
import { goTo } from "@/hooks/useLenis";
import { GENERATIONS } from "@/world/acts/generations";
import { useWorld, useWorldEvent } from "@/world/context";
import { Big } from "./Big";

function Act({ id, className = "", children }: { id: string; className?: string; children: React.ReactNode }) {
  return (
    <section data-act={id} className={`act ${tones[id].dark ? "dark" : ""} ${className}`} style={{ "--bg": tones[id].bg } as React.CSSProperties}>
      {children}
    </section>
  );
}

export function Hero() {
  return (
    <Act id="hero" className="side hero">
      <div className="hold"><div className="col">
        <Big as="h1" lines={["Mohamed", "Reda Ghalbi"]} />
        <p className="lead">Final-year engineering student in AI and data science, based in Casablanca. I train models and build the software around them.</p>
        <p>Looking for a final-year internship (PFE) in 2027.</p>
        <p className="actions">
          <button type="button" className="solid" onClick={() => goTo("maintidoc")}>See my work</button>
          <a className="line" href={profile.resume} target="_blank" rel="noreferrer">Résumé (PDF)</a>
        </p>
      </div></div>
    </Act>
  );
}

export function About() {
  return (
    <Act id="about" className="side flow">
      <div className="col">
        <div className="beat">
          <p className="statement">I’m finishing an engineering degree at EMSI and a master’s with Université Côte d’Azur at the same time.</p>
          <p>I learn best by building the thing myself. I wrote a gradient boosting library to understand XGBoost, and evolved neural networks to understand genetic algorithms. Internships at FedEx, GPC and Crédit du Maroc taught me the rest: messy data, real users and deadlines.</p>
        </div>
        <div className="beat">
          <h2 className="sub">Recently</h2>
          <ul className="news">
            {news.map((n) => <li key={n.when}><span>{n.when}</span><p>{n.what}</p></li>)}
          </ul>
        </div>
      </div>
    </Act>
  );
}

function Boost() {
  const [s, set] = useState({ round: 0, rmse: 0.2, total: 40 });
  useWorldEvent("boost", useCallback((d: typeof s) => set(d), []));
  return (
    <div className="readout" aria-hidden>
      <p><b>{s.round}</b> of {s.total} trees</p>
      <p><b>{s.rmse.toFixed(3)}</b> average error</p>
      <i style={{ transform: `scaleX(${s.round / s.total})` }} />
    </div>
  );
}

function Approve() {
  const world = useWorld();
  const [ok, set] = useState(false);
  useWorldEvent("approved", useCallback((v: boolean) => set(v), []));
  if (!world) return null;
  return (
    <button type="button" className="solid" aria-pressed={ok} onClick={() => world.call("medai", "approve")}>
      {ok ? "Approved. Undo" : "Approve as the doctor"}
    </button>
  );
}

function Work({ p }: { p: Project }) {
  return (
    <Act id={p.act} className="side long">
      <div className="hold"><div className="col">
        <Big lines={[p.name]} />
        <p className="lead">{p.line}</p>
        <p>{p.body}{p.live && <span className="live"> {p.live}</span>}</p>
        <dl className="facts">
          {p.facts.map((f) => <div key={f.label}><dt>{f.label}</dt><dd>{f.value}</dd></div>)}
        </dl>
        {p.act === "minixgb" && <Boost />}
        {p.act === "medai" && <Approve />}
        <p className="fine">{p.stack}. {p.note} {p.repo && <a href={p.repo} target="_blank" rel="noreferrer">See the code</a>}</p>
      </div></div>
    </Act>
  );
}

export const Projects = () => projects.map((p) => <Work key={p.act} p={p} />);

function Trailer({ src, poster, name }: { src: string; poster: string; name: string }) {
  const [open, set] = useState(false);
  return (
    <>
      <button type="button" className="link" onClick={() => set(true)}>Watch the trailer</button>
      {open && (
        <dialog className="film" ref={(d) => { if (d && !d.open) d.showModal(); }} onClose={() => set(false)} onClick={(e) => { if (e.target === e.currentTarget) set(false); }} aria-label={`${name} trailer`}>
          <video src={src} poster={poster} autoPlay loop muted playsInline controls />
          <button type="button" onClick={() => set(false)}>Close</button>
        </dialog>
      )}
    </>
  );
}

export function Chess() {
  const world = useWorld();
  return (
    <Act id="chess" className="side gold long">
      <div className="hold"><div className="col">
        <Big lines={["Totally", "Normal", "Chess"]} loud />
        <p className="lead">Real chess, with a deck of cards that bends the rules.</p>
        <p>My current game, made in Godot: a card economy on top of full chess rules, and an opponent that searches ahead but can’t see your hand. Play a card below to see what it does.</p>
        <Trailer src="/media/totally-normal-chess.mp4" poster="/media/totally-normal-chess.webp" name="Totally Normal Chess" />
      </div>
      {world && (
        <div className="hand" data-solid role="group" aria-label="Play a card">
          {cards.map((c, i) => (
            <button type="button" key={c.id} style={{ "--n": i - 2 } as React.CSSProperties} onClick={() => world.call("chess", "play", c.id)}>
              <b>{c.name}</b><span>{c.text}</span><i>{c.cost} coins</i>
            </button>
          ))}
        </div>
      )}
      </div>
    </Act>
  );
}

type Hunt = { gen: number; caught: number; seconds: number; saved: number };

export function Rabbits() {
  const world = useWorld();
  const [i, set] = useState(GENERATIONS.length - 1);
  const [h, setHunt] = useState<Hunt>({ gen: 150, caught: 0, seconds: 0, saved: 0 });
  const [curve, setCurve] = useState<number[]>([]);
  useWorldEvent("hunt", useCallback((d: Hunt) => setHunt(d), []));
  useWorldEvent("curve", useCallback((d: number[]) => setCurve(d), []));
  const top = Math.max(...curve, 1);
  return (
    <Act id="rabbits" className="side pine long">
      <div className="hold"><div className="col">
        <Big lines={["Save the", "Rabbits!"]} loud />
        <p className="lead">Foxes that learned to hunt by evolution.</p>
        <p>They started with random brains, and a genetic algorithm kept whatever caught rabbits.<span className="live"> This is my simulation, running on your machine. Pick a generation, then tap the grass to throw a rock.</span></p>
        {world && (
          <div className="lab" data-solid>
            <div className="lab-top">
              <label htmlFor="gen">Generation <b>{GENERATIONS[i]}</b></label>
              <p><b>{h.caught}</b> caught in {Math.round(h.seconds)} s</p>
              <p><b>{h.saved}</b> foxes bonked</p>
            </div>
            <div className="lab-curve">
              <svg viewBox="0 0 150 40" preserveAspectRatio="none" aria-hidden>
                <path d={curve.map((v, k) => `${k ? "L" : "M"}${k} ${39 - (v / top) * 36}`).join("")} />
              </svg>
              <input id="gen" type="range" min={0} max={GENERATIONS.length - 1} value={i} aria-valuetext={`Generation ${GENERATIONS[i]}`}
                onChange={(e) => { const v = +e.target.value; set(v); world.call("rabbits", "generation", v); }} />
            </div>
            <p className="fine">The curve is the real training run. On eight test maps, 45 seconds each, generation 1 caught 67 rabbits and generation 150 caught 193.</p>
          </div>
        )}
        <p className="fine">
          TypeScript first, now being rebuilt in Godot with co-op for four.{" "}
          <a href="https://github.com/r0od3x/SAVETHERABBITS" target="_blank" rel="noreferrer">See the code</a>{" "}
          <Trailer src="/media/save-the-rabbits.mp4" poster="/media/save-the-rabbits.webp" name="Save the Rabbits!" />
        </p>
      </div></div>
    </Act>
  );
}

export function Record() {
  return (
    <Act id="record" className="side flow steps">
      <h2 className="sr">Experience and education</h2>
      <ol>
        {record.map((r) => (
          <li key={r.title}><div className="col">
            <p className="when">{r.when}</p>
            <Big as="h3" lines={[r.title]} />
            <p className="lead">{r.where}</p>
            <p>{r.what}</p>
          </div></li>
        ))}
      </ol>
    </Act>
  );
}

export function More() {
  return (
    <Act id="more" className="flow full">
      <Big lines={["More projects"]} />
      <ul className="list">
        {more.map((m) => (
          <li key={m.name}>
            <a href={m.href} target="_blank" rel="noreferrer">
              <strong>{m.name}</strong><span>{m.what}</span><em>{m.play ? "Play" : "Code"}</em><time>{m.year}</time>
            </a>
          </li>
        ))}
      </ul>
    </Act>
  );
}

export function Skills() {
  return (
    <Act id="skills" className="flow full">
      <Big lines={["Skills"]} />
      <dl className="skills">
        {skills.map((g) => <div key={g.title}><dt>{g.title}</dt><dd>{g.items}</dd></div>)}
      </dl>
      <div className="skills-foot">
        <div>
          <h3 className="sub">Certificates</h3>
          <ul>{certificates.map((c) => <li key={c.title}><strong>{c.title}</strong><span>{c.by}</span></li>)}</ul>
        </div>
        <div>
          <h3 className="sub">Beyond work</h3>
          <p>{life}</p>
        </div>
      </div>
    </Act>
  );
}

export function Contact() {
  const world = useWorld();
  const raise = (on: boolean) => () => world?.call("contact", "raise", on);
  return (
    <Act id="contact" className="contact">
      <div className="hold">
        <Big lines={["Available in 2027"]} />
        <p className="lead">I’m looking for a final-year internship (PFE) in machine learning, computer vision or data.</p>
        <p className="mail">
          <a href={`mailto:${profile.email}`} onPointerEnter={raise(true)} onPointerLeave={raise(false)} onFocus={raise(true)} onBlur={raise(false)}>{profile.email}</a>
        </p>
        <p className="links">
          <a href={profile.linkedin} target="_blank" rel="noreferrer">LinkedIn</a>
          <a href={profile.github} target="_blank" rel="noreferrer">GitHub</a>
          <a href={profile.resume} target="_blank" rel="noreferrer">Résumé</a>
        </p>
      </div>
    </Act>
  );
}

import { useEffect, useRef, useState } from "react";
import { gsap, prefersReducedMotion } from "@/lib/gsap";
import { SectionLabel } from "@/components/ui/SectionLabel";
import { games, type Game } from "@/data/content";

export function GameDev() {
  const sectionRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (prefersReducedMotion()) return;
    const ctx = gsap.context(() => {
      gsap.utils.toArray<HTMLElement>(".gd-game").forEach((game) => {
        gsap
          .timeline({ scrollTrigger: { trigger: game, start: "top 75%", once: true } })
          .fromTo(
            game.querySelector(".gd-screen"),
            { clipPath: "inset(100% 0% 0% 0% round 14px)" },
            { clipPath: "inset(0% 0% 0% 0% round 14px)", duration: 1.3, ease: "expo.inOut" }
          )
          .from(game.querySelectorAll(".gd-reveal"), { y: 30, autoAlpha: 0, duration: 1, stagger: 0.06 }, 0.3);
      });
    }, sectionRef);
    return () => ctx.revert();
  }, []);

  return (
    <section ref={sectionRef} id="games" className="page-x py-32 md:py-44">
      <SectionLabel index="04" label="Game dev" note="After hours" />

      <div className="mt-14 flex flex-wrap items-end justify-between gap-6 md:mt-20">
        <h2 className="text-[clamp(2.4rem,5.4vw,5.4rem)] font-medium leading-[0.95] tracking-[-0.045em]">
          I also make games, <span className="serif-i tracking-[-0.02em] text-fg-2">on the side.</span>
        </h2>
        <p className="max-w-[40ch] text-[15.5px] leading-relaxed text-fg-2">
          A hobby, and a good excuse to put AI where people can feel it: real-time, on screen, playing against you.
          Both are built in Godot.
        </p>
      </div>

      <div className="mt-20 flex flex-col gap-24 md:mt-28 md:gap-36">
        {games.map((game, i) => (
          <GameBlock key={game.slug} game={game} flip={i % 2 === 1} />
        ))}
      </div>
    </section>
  );
}

function GameBlock({ game, flip }: { game: Game; flip: boolean }) {
  return (
    <article className="gd-game grid-12 items-start gap-y-10">
      <div className={`col-span-12 lg:col-span-8 ${flip ? "lg:col-start-5 lg:row-start-1" : ""}`}>
        <GameVideo game={game} />
      </div>

      <div className={`col-span-12 lg:col-span-4 ${flip ? "lg:col-start-1 lg:row-start-1 lg:pr-4" : "lg:pl-4"}`}>
        <p className="gd-reveal label flex items-center justify-between text-fg-3">
          <span className="text-fg">{game.index}</span>
          <span>{game.status}</span>
        </p>
        <h3 className="gd-reveal mt-6 text-[clamp(2rem,3.4vw,3.2rem)] font-medium leading-[0.95] tracking-[-0.04em]">
          {game.name}
        </h3>
        <p className="gd-reveal serif-i mt-3 text-[clamp(1.25rem,1.8vw,1.6rem)] leading-[1.15] text-fg-2">
          {game.tagline}
        </p>
        <p className="gd-reveal mt-5 text-[15.5px] leading-relaxed text-fg-2">{game.description}</p>

        <ol className="mt-6 space-y-2.5">
          {game.facts.map((fact, i) => (
            <li key={fact} className="gd-reveal flex gap-4 text-[14.5px] leading-snug">
              <span className="label pt-0.5 text-accent">{String.fromCharCode(97 + i)}.</span>
              <span className="text-fg-2">{fact}</span>
            </li>
          ))}
        </ol>

        <p className="gd-reveal label mt-8 border-t border-line-2 pt-4 text-fg-3">{game.stack.join(" · ")}</p>
      </div>
    </article>
  );
}

/**
 * Muted looping trailer that only downloads when it comes near the viewport,
 * plays while visible and pauses off-screen. Reduced motion: no autoplay,
 * the poster stays until the visitor presses play.
 */
function GameVideo({ game }: { game: Game }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const barRef = useRef<HTMLSpanElement>(null);
  const [playing, setPlaying] = useState(false);
  const [near, setNear] = useState(false);
  const userPaused = useRef(false);

  // Start loading a little before it scrolls into view.
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setNear(true), { rootMargin: "600px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // Autoplay while at least a third is visible (unless the visitor paused it).
  useEffect(() => {
    const el = wrapRef.current;
    const video = videoRef.current;
    if (!el || !video || !near || prefersReducedMotion()) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting && !userPaused.current) video.play().catch(() => {});
        else if (!e.isIntersecting) video.pause();
      },
      { threshold: 0.35 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [near]);

  // Playback hairline, updated per frame only while playing.
  useEffect(() => {
    const video = videoRef.current;
    const bar = barRef.current;
    if (!video || !bar || !playing) return;
    let id = 0;
    const tick = () => {
      if (video.duration) bar.style.transform = `scaleX(${video.currentTime / video.duration})`;
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [playing]);

  const toggle = () => {
    const video = videoRef.current;
    if (!video) return;
    setNear(true);
    if (video.paused) {
      userPaused.current = false;
      video.play().catch(() => {});
    } else {
      userPaused.current = true;
      video.pause();
    }
  };

  return (
    <figure ref={wrapRef}>
      <div className="gd-screen graph-paper relative overflow-hidden rounded-[14px] border border-line">
        <video
          ref={videoRef}
          className="block aspect-video w-full object-cover"
          poster={game.poster}
          muted
          loop
          playsInline
          preload="none"
          src={near ? game.video : undefined}
          aria-label={`${game.name} trailer`}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
        />

        <span aria-hidden className="pointer-events-none absolute inset-0 bg-gradient-to-t from-ink/70 via-transparent to-ink/40" />

        <p className="label absolute left-4 top-4 text-fg/80">
          Fig. {game.index} — {game.name}, {game.caption.toLowerCase()}
        </p>

        <button
          type="button"
          onClick={toggle}
          className="label absolute bottom-4 right-4 flex items-center gap-2 rounded-full border border-fg/25 bg-ink/60 px-3.5 py-2 text-fg transition-colors hover:border-fg hover:bg-fg hover:text-ink"
        >
          <span className={`h-1.5 w-1.5 rounded-full ${playing ? "animate-pulse bg-ok" : "bg-fg-3"}`} />
          {playing ? "Pause" : "Play"}
        </button>

        <span aria-hidden className="absolute inset-x-0 bottom-0 h-[2px] bg-fg/10">
          {/* Inline transform, not Tailwind's scale-x-0: that uses the CSS `scale`
              property, which would multiply with the transform set per frame. */}
          <span ref={barRef} className="block h-full origin-left bg-accent" style={{ transform: "scaleX(0)" }} />
        </span>
      </div>
    </figure>
  );
}

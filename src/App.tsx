import { useEffect, useRef, useState } from "react";
import { Hud } from "@/components/Hud";
import { About, Chess, Contact, Hero, More, Projects, Rabbits, Record, Skills } from "@/components/Sections";
import { useLenis } from "@/hooks/useLenis";
import { WorldContext } from "@/world/context";
import type { World } from "@/world/World";

const still = matchMedia("(prefers-reduced-motion: reduce)").matches;

export default function App() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const back = useRef<HTMLDivElement>(null);
  const [world, setWorld] = useState<World | null>(null);
  const [flat, setFlat] = useState(false);
  useLenis(!still);

  useEffect(() => {
    let w: World | null = null;
    let dead = false;
    const goFlat = (why: unknown) => {
      // No WebGL, or a lost graphics card: the page works without them.
      console.warn("3D is off:", why);
      document.documentElement.classList.add("flat");
      setFlat(true);
      setWorld(null);
    };
    void (async () => {
      try {
        const { World } = await import("@/world/World");
        if (dead) return;
        w = new World(canvas.current!, back.current!, still);
        w.on("lost", () => { if (!dead) goFlat("context lost"); });
        w.load();
        w.begin();
        setWorld(w);
      } catch (e) {
        w?.destroy();
        goFlat(e);
      }
    })();
    return () => { dead = true; w?.destroy(); };
  }, []);

  return (
    <WorldContext value={world}>
      <div ref={back} className="back" aria-hidden />
      <canvas ref={canvas} className="world" aria-hidden />
      <Hud has3d={!flat} />
      <main>
        <Hero />
        <About />
        <Projects />
        <Record />
        <Chess />
        <Rabbits />
        <More />
        <Skills />
        <Contact />
      </main>
    </WorldContext>
  );
}

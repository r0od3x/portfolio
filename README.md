# ghalbireda.com

My portfolio. Behind the text is one floor of 1,600 tiles, 40 by 40, that rebuilds itself for each section: my portrait, storage racks, a gradient boosting surface, a plate of food, a timeline, a chessboard and a meadow.

Built with React 19, TypeScript, three.js, GSAP and Lenis. The design is explained in [`DESIGN.md`](DESIGN.md).

## Run it

```bash
npm install
npm run dev       # http://localhost:5173
npm run build     # type-checks, then builds to dist/
npm run preview   # serves the build
npm run lint
```

## Where things are

```
src/
  data/content.ts   every word on the site
  data/tones.ts     page colour of each section
  components/       Hud (top bar, menu), Sections, Big (headlines)
  world/
    World.ts        renderer, camera, scroll, events
    floor.ts        the 40x40 tiles and how they change shape
    acts/           one file per scene or group of scenes
    rigs.ts         how the rabbits and foxes move
  evolab/           the fox simulation from Save the Rabbits!
public/
  models/ audio/    from Totally Normal Chess and Save the Rabbits!
  evolab/           the evolved brains, one set per saved generation
scripts/            résumé and link preview
```

## Change something

- **Text:** `src/data/content.ts`. If a job or a project changes, edit `scripts/gen_resume.py` too and run it (`pip install reportlab`).
- **A new scene:** write an `Act` in `src/world/acts/`, then add an `<Act id="its-id">` in `Sections.tsx` and a colour in `tones.ts`. Acts and sections must be in the same order. The floor works out the transition by itself.
- **Link preview:** see the top of `scripts/gen_og_image.py`.
- **Address:** `SITE_URL` in `vite.config.ts` fills in the canonical link, Open Graph tags, `robots.txt` and `sitemap.xml`.

## Deploy

Static files in `dist/`. Vercel builds `main`.

## When 3D isn't an option

- Reduced motion: scenes cut instead of flying, and nothing moves on its own.
- No WebGL, or the GPU gives up: the same page as flat colour and text.
- Sound is off until someone turns it on.
- No third-party requests; fonts are self-hosted.

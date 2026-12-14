# renzoboy.dev

My portfolio: one continuous black-and-white film of my projects, skills, education and contact details.

Astro 7, TypeScript, three.js for the 3D, Lenis for smooth scrolling.

## Run it

```bash
npm ci
npm run dev
```

Then open http://localhost:4321.

The contributions grid under Contact needs a GitHub token in `.env.local` (`GITHUB_TOKEN`, a fine-grained token with no permissions is enough). Without one, the page leaves it out.

## Where things are

| Path | What |
| --- | --- |
| `src/pages/index.astro` | The home page |
| `src/pages/about.astro` | The About page (its film is `src/scripts/about.ts`) |
| `src/pages/contact.astro` | The Contact page (its theatre is `src/scripts/house.ts`) |
| `src/pages/credits.astro` | The Credits page |
| `src/pages/projects/[slug].astro` | Each project as a plain page |
| `src/info/projects.ts` | Project write-ups. Each has its own link, `/#projects/<slug>` |
| `src/info/education.ts` | Schools and coursework |
| `src/info/links.ts` | Email, profiles and the resume |
| `src/words.ts` | The passages shown in each project's full write-up |
| `src/scripts/scene.ts` | The film: scroll, the drum of projects, opening and closing them |
| `src/scripts/hero.ts` | The point sculpture on the first screen |
| `src/scripts/helix.ts` | The drum's tiles and the fish-eye lens |
| `src/scripts/rooms.ts` | The room behind each project's tile |
| `src/scripts/ending.ts` | The ending: the concrete shaft, the cable riser and the great fan (`fan.ts`) |
| `src/github.ts` | Contributions, fetched while building |

## Deploy

Pushing to `master` builds the site and publishes it to GitHub Pages. Vercel builds every push too. It also rebuilds every day, so the contributions stay current.

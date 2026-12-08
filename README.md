# renzoboy.dev

My portfolio: one page with my projects, skills, education and contact details.

Next.js 16 (static export), React 19, TypeScript, Tailwind CSS 4. The glass is plain WebGL 2, with no 3D library.

## Run it

```bash
npm ci
npm run dev
```

Then open http://localhost:3000.

The contributions calendar needs a GitHub token in `.env.local` (`GITHUB_TOKEN`, a fine-grained token with no permissions is enough). Without one, the page leaves the calendar out.

## Where things are

| Path | What |
| --- | --- |
| `app/page.tsx` | The page |
| `app/projects/data.ts` | Project write-ups. Each has its own link, `/#projects/<slug>` |
| `app/skills/data.ts` | Skills, and the code shown under the glass |
| `app/education/data.ts` | Schools and coursework |
| `app/glass/liquid.ts` | The glass: how it moves down the page and what it becomes. It takes the shape of each element marked `data-glass` |
| `app/glass/shaders.ts` | How the glass looks |
| `app/glass/name.ts` | Turns the name's letters into a rounded height map |
| `app/glass/fluid.ts` | The fluid simulation that thins the glass under the pointer |
| `app/lib/github.ts` | Contributions, fetched while building |

## Deploy

Pushing to `master` builds the site and publishes it to GitHub Pages. It also rebuilds every day, so the calendar stays current.

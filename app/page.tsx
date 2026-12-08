import Image from "next/image";
import Calendar from "./components/Calendar";
import Hero from "./components/Hero";
import Liquid from "./components/Liquid";
import Nav from "./components/Nav";
import Project from "./components/Project";
import { schools } from "./education/data";
import { getContributions } from "./lib/github";
import { links } from "./links";
import { projects } from "./projects/data";
import { code, skills } from "./skills/data";

// The whole site is this one page. It's rebuilt every day (deploy.yml), which
// is what keeps the contributions calendar current.
export default async function Home() {
  const contributions = await getContributions();
  return (
    <div className="page">
      <Liquid />
      <a href="#projects" className="skip btn ink">
        Skip to projects
      </a>
      <Nav />
      <Hero />
      <main className="wrap">
        <section id="projects">
          <h2>Projects</h2>
          <ul className="index">
            {projects.map(({ slug, name, summary }) => (
              <li key={slug}>
                <a href={`#projects/${slug}`}>{name}</a>
                <p className="dim">{summary}</p>
              </li>
            ))}
          </ul>
          {projects.map((project) => (
            <Project key={project.slug} project={project} />
          ))}
        </section>

        <section id="skills">
          <h2>Skills</h2>
          <dl className="skills">
            {skills.map(({ area, names }) => (
              <div key={area}>
                <dt>{area}</dt>
                <dd>{names}</dd>
              </div>
            ))}
          </dl>
          <div className="sheet" data-glass="sheet" aria-hidden="true">
            {code.wide.map((lines) => (
              <pre key={lines[0]}>{lines.join("\n")}</pre>
            ))}
            <pre className="narrow">{code.narrow.join("\n")}</pre>
          </div>
          <p className="under dim">
            Code from VerifAI, Revora and this site.<span className="hint"> Move across the glass to read more.</span>
          </p>
        </section>

        <section id="education">
          <h2>Education</h2>
          <div className="schools">
            {schools.map((school) => (
              <div key={school.name}>
                <h3>{school.name}</h3>
                <p>{school.degree.replace(" · ", ", ")}</p>
                <p className="dim">{[school.period, school.detail, ...(school.honors ?? [])].filter(Boolean).join(", ")}</p>
                {school.courses && (
                  <details>
                    <summary>Coursework</summary>
                    <ul>
                      {school.courses.map(({ name, project }) => (
                        <li key={name}>{project ? <a href={`#projects/${project}`}>{name}</a> : name}</li>
                      ))}
                    </ul>
                  </details>
                )}
              </div>
            ))}
          </div>
        </section>

        <section>
          {contributions && <Calendar contributions={contributions} />}
          <p className="github">
            {contributions && <span>{contributions.total} contributions in the last year</span>}
            <a href={links.github} target="_blank" rel="noreferrer">
              github.com/renzoboyy
            </a>
          </p>
        </section>

        <section>
          <h2>Outside work</h2>
          <div className="personal">
            <Image src="/assets/portrait.webp" width={1260} height={1200} alt="Portrait of Jed Lawrence Engbino" />
            <p>
              I go by Renz. I went to school in Jeddah and now study in Manila. I&apos;ve worked as a junior barista and
              still love brewing coffee. When I&apos;m not building something, I&apos;m probably out running. I also work
              on{" "}
              <a href={links.handled} target="_blank" rel="noreferrer">
                Handled
              </a>
              .
            </p>
          </div>
        </section>
      </main>

      <footer className="wrap" id="contact">
        <h2>Contact</h2>
        <a className="email" href={`mailto:${links.email}`}>
          {links.email}
        </a>
        <nav className="dock" data-glass="dock" aria-label="Contact">
          <a href={links.resume} target="_blank">
            Open resume
          </a>
          <a href={`mailto:${links.email}`}>Email</a>
          <a href={links.linkedin} target="_blank" rel="noreferrer">
            LinkedIn
          </a>
          <a href={links.github} target="_blank" rel="noreferrer">
            GitHub
          </a>
        </nav>
      </footer>
    </div>
  );
}

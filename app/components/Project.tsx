import type { Project as Data } from "../projects/data";
import Demo from "./Demo";

export default function Project({ project }: { project: Data }) {
  const { slug, name, summary, role, event, video, description, highlights, steps, tech, closing, source } = project;
  const title = (
    <h3>
      <a href={`#projects/${slug}`}>{name}</a>
    </h3>
  );
  return (
    <article id={`projects/${slug}`}>
      {video ? (
        <Demo name={name} video={video}>
          {title}
        </Demo>
      ) : (
        <div className="untaped">{title}</div>
      )}

      <p className="summary">{summary}</p>
      <div className="write-up">
        <div>
          <p className="role">{role.replace(" · ", ", ")}</p>
          <p className="dim">{event.replaceAll(" · ", ", ")}</p>
          {description.map((text) => (
            <p key={text}>{text}</p>
          ))}
        </div>
        <ul>
          {highlights.map((text) => (
            <li key={text}>{text}</li>
          ))}
        </ul>
      </div>

      <details>
        <summary>
          {steps.heading}
          <span className="sr-only">: {name}</span>
        </summary>
        <div className="steps">
          {steps.items.map(({ step, text }) => (
            <div key={step}>
              <h4>{step}</h4>
              <p>{text}</p>
            </div>
          ))}
        </div>
        <p className="closing">{closing}</p>
      </details>

      <p className="made-with">
        <span className="dim">{tech.join(", ")}</span>
        {"href" in source ? (
          <a href={source.href} target="_blank" rel="noreferrer">
            {source.label}
            <span className="sr-only">: {name}</span>
          </a>
        ) : (
          <span>{source.note}</span>
        )}
      </p>
    </article>
  );
}

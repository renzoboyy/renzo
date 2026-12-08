import { links } from "../links";

export default function Hero() {
  return (
    <header className="hero" id="top">
      <h1>Jed Lawrence Engbino</h1>
      <p>
        I&apos;m an Information Systems student who connects what a business needs with the software that does it. I
        learn how the work gets done, then design and build a system that fits.
      </p>
      <p className="open">Open to internships, up to 6 months, remote or near Manila</p>
      <div className="actions">
        <a className="btn ink" href={links.resume} target="_blank">
          Open resume
        </a>
        <a className="btn line" href={`mailto:${links.email}`}>
          Email me
        </a>
      </div>
    </header>
  );
}

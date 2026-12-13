// The write-ups' passages, shared by every way of showing them. Shorter than the plain page's words: each is read in passing.
// How each project's write-up is shown, while the three are tried side by side:
//   walk: through the demo like a door, into its room; demo: the demo grows beside the words and plays the part each is about;
//   slides: as Fojcik does, the open project's strip fills with a slide per passage, deeper into its room each time, and its
//   panel reads that passage; points: the demo breaks into points that gather into a figure of each passage (points.ts); page: a page of its own, as About is; drum: the film stays, the open project moves aside for the words
export const writeUp: Record<string, "walk" | "demo" | "page" | "drum" | "points" | "slides"> = { revora: "slides", barangay: "slides", verifai: "slides" };
// The part of each project's demo (seconds, from and to) shown with each passage: What was built, the work's three, What I learned
export const parts: Record<string, [number, number][]> = {
  revora: [[0, 6.5], [14, 18.3], [6.5, 13.6], [20.2, 24], [9.4, 24]],
  barangay: [[0, 38], [14, 16], [24, 26], [26, 28], [20, 22]],
  verifai: [[0, 4], [4, 6], [6, 9], [9, 11], [11, 12]],
};
// Where each demo starts on its drum tile (seconds), and where it returns when the project closes: Barangay's opens on its certificates
export const drumFrom: Record<string, number> = { barangay: 14.5 };
export const words: Record<string, { built: string[]; rest: { title: string; text: string[] }[] }> = {
  revora: {
    built: [
      "Revora was planned as a platform that connects waste generators with upcyclers. That exchange was left for a later phase and was not built.",
      "What was built is the verified onboarding it depends on, with the business rules and security in the SQL Server database itself. I designed and built nearly all of it.",
    ],
    rest: [
      { title: "Register", text: ["A seven-step form runs one stored procedure against a normalized 15-table schema. In a single transaction it saves the address, ID, branch, entity and user records together, or not at all.", "Triggers hash the password and log the submission."] },
      { title: "Review", text: ["Administrators work through a pending queue, where a SQL function flags each application as On Track, Due Soon or Overdue.", "Only the staff login can run the approval procedures, and every decision and note goes to the audit log."] },
      { title: "Secure", text: [] },
    ],
  },
  barangay: {
    built: [
      "A web system for Barangay 43 in Pasay City that replaces paper records with one place for residents, households, document requests, duty schedules and reports.",
      "I joined once the first modules were in place and built the next phase on top of them, mostly from barangay stakeholder feedback.",
    ],
    rest: [
      { title: "Certificates", text: ["I designed five official certificate templates, from Barangay Clearance to Certificate of Guardianship, each rendered as a branded PDF.", "The Punong Barangay's e-signature is optional, and staff can update it from the app."] },
      { title: "Households", text: ["When a primary head is deactivated, the secondary head takes over automatically. Reactivated residents return as regular members.", "A household left without a head shows a warning, with a dialog to assign new ones."] },
      { title: "Security", text: ["The audit log could not see users signed in with JWT, so I attached the signed-in user to every request and added login and export logging.", "Admin-only pages are blocked to everyone else, and idle sessions end after 10 minutes."] },
    ],
  },
  verifai: {
    built: [
      "A research assistant prototype set inside a Google Docs style editor. A student highlights a claim, and it finds related papers, checks that each one exists, and shows where it supports or contradicts the claim.",
      "My team built it at HackFest GDG Loyola. I led the backend and AI integration, and my teammates focused on the interface and visual design.",
    ],
    rest: [
      { title: "Discover", text: ["Gemini suggests papers for the highlighted claim. Parallel CrossRef lookups then confirm each DOI, title and author list.", "When nothing matches, it falls back to a Google Scholar search."] },
      { title: "Ground", text: ["The student pastes the paper's text. Gemini labels the result as an exact match, a related passage or a contradiction of the claim.", "The API is called through the server, so its key never reaches the browser."] },
      { title: "Review", text: ["Relevant passages are highlighted in the paper by color, alongside an APA citation and a synthesis paragraph.", "A 100-point rubric scores each source on recency and relevance."] },
    ],
  },
};

// Every project, in the order the page shows them. To add one, add an entry
// here (and its demo under public/assets/projects). Each has its own link,
// /#projects/<slug>.
export type Project = {
  slug: string;
  name: string;
  // Where and when it was made
  event: string;
  // What it does, in one plain line
  summary: string;
  role: string;
  // The demo, and a still of its opening frame that shows until it plays.
  // Left out until there's a real one.
  video?: { src: string; poster: string; label: string };
  description: string[];
  highlights: string[];
  // Three parts under a heading, e.g. "How it works"
  steps: { heading: string; items: { step: string; text: string }[] };
  tech: string[];
  closing: string;
  // Public repo (`repo` explains one whose name differs from the project's), or a note when there isn't one
  source: { href: string; label: string; repo?: string } | { note: string };
};

export const projects: Project[] = [
  {
    slug: "bantay",
    name: "Bantay",
    event: "Personal Project · November to December 2026",
    summary: "Sends instant transfers safely and holds the suspicious ones",
    role: "Solo Developer · Ledger, Fraud Rules & Web",
    video: {
      src: "/assets/projects/Bantay/Bantay-demo-loop.mp4",
      poster: "/assets/projects/Bantay/poster.webp",
      label: "Demo of Bantay holding a scam transfer and surviving 20 transfers at once",
    },
    description: [
      "Bantay is a simulated instant-transfer ledger with fraud monitoring, shown working inside an invented e-wallet. A visitor sends money, sees each check the ledger ran on it, and decides what happens to a transfer it holds.",
      "Instant transfers are hard to take back, so the checks run before the receiver can touch the money. Everything in it is synthetic: no real banks, accounts or people.",
    ],
    highlights: [
      "Built a double-entry ledger in PostgreSQL with plain SQL, where the database itself refuses negative balances and entries that do not sum to zero",
      "Locked both accounts for each transfer, so 20 sent at the same moment from an account that can afford 10 end on exactly zero",
      "Made retries safe: a transfer repeated after a lost connection is charged once",
      "Wrote five fraud rules that park suspicious money in a suspense account until an analyst releases or rejects it",
      "Kept the ledger and the audit log append-only, so a mistake is corrected with a new entry and never an edit",
      "Tested each safeguard by removing it, to prove that a test fails without it",
    ],
    steps: {
      heading: "How a transfer works",
      items: [
        {
          step: "Transfer",
          text: "Both accounts are locked in a fixed order inside one database transaction. The ledger then checks for a duplicate, checks the balance, and writes matching debit and credit entries, or nothing at all.",
        },
        {
          step: "Hold",
          text: "Five rules look at the amount, the number and total of recent transfers, money passed straight on, and brand-new accounts. If one fires, the money waits in suspense and a case opens for an analyst.",
        },
        {
          step: "Attack",
          text: "The wallet invites visitors to beat it by losing signal, splitting a large amount, passing on stolen money, or sending 20 transfers at once. Each attack runs against the real ledger.",
        },
      ],
    },
    tech: [
      "Python",
      "FastAPI",
      "PostgreSQL",
      "Next.js",
      "TypeScript",
      "Docker",
      "GitHub Actions",
    ],
    closing:
      "This project taught me that a safeguard only counts once something fails without it. Removing each one and watching a test break told me more than seeing every test pass.",
    source: {
      href: "https://github.com/renzoboyy/bantay",
      label: "View on GitHub",
    },
  },
  {
    slug: "revora",
    name: "Revora",
    event: "Database Management Course Project · May to August 2026",
    summary: "Sign-up and ID checks for a planned marketplace that reuses waste materials",
    role: "Lead Developer · Database & Backend",
    video: {
      src: "/assets/projects/Revora/Revora-ssms-demo.mp4",
      poster: "/assets/projects/Revora/poster.webp",
      label: "Revora database and admin dashboard demo",
    },
    description: [
      "Revora was envisioned as a platform that connects waste generators with upcyclers, so surplus materials like plastics, paper, and fabric scraps go back into production instead of landfills. The material exchange itself was planned for a later phase and was not built.",
      "What was built is the verified onboarding it depends on: a registration portal where people and businesses prove their identity with a government ID or TIN, a user dashboard, and an admin dashboard for approving accounts. I designed and built nearly all of it, focusing on putting the business rules and security in the SQL Server database itself.",
    ],
    highlights: [
      "Designed a normalized 15-table schema and ER diagram with six reporting views, including a Region, Province, City, and Barangay address hierarchy",
      "Wrote registration as a single T-SQL transaction that saves the address, ID, branch, entity, and user records together or not at all",
      "Used triggers to hash passwords and write an audit log entry for every submission and status change",
      "Built a least-privilege security model with three SQL Server logins, explicit DENY rules, and Dynamic Data Masking on personal data",
      "Built the admin dashboard, with an approval queue, SLA flags, a review panel, and live counters",
    ],
    steps: {
      heading: "How it works",
      items: [
        {
          step: "Register",
          text: "A seven-step form submits to sp_RegisterUser, which only the revora_api login can run. In one transaction it finds or creates the address and inserts the ID, branch, entity, and user rows, while triggers hash the password and log the submission.",
        },
        {
          step: "Review",
          text: "Administrators work through a pending queue where a SQL function flags each application as On Track, Due Soon, or Overdue. Only the revora_staff login can run the approval procedures, and every decision and note is written to the audit log.",
        },
        {
          step: "Secure",
          text: "Each login gets only the access it needs. An attempted DELETE as revora_api fails with SQL Server error 229, and the staff and API logins see masked emails, phone numbers, and ID numbers.",
        },
      ],
    },
    tech: [
      "SQL Server",
      "T-SQL",
      "SSMS",
      "Node.js",
      "Express",
      "JavaScript",
      "HTML/CSS",
    ],
    closing:
      "My biggest takeaway was treating the database as the last line of defense. Constraints, transactions, and permissions keep the data correct and private even if the application layer gets something wrong.",
    source: {
      href: "https://github.com/renzoboyy/INFODBM_REVORA",
      label: "View on GitHub",
    },
  },
  {
    slug: "barangay",
    name: "Barangay Management System",
    event: "Barangay 43, Pasay City · May to August 2026",
    summary: "Resident records, certificates and reports for a local government office",
    role: "Backend Developer · Documents, Households & Security",
    video: {
      src: "/assets/projects/BMS/BMS-contributions-demo.mp4",
      poster: "/assets/projects/BMS/poster.webp",
      label: "Demo of my contributions to the Barangay Management System",
    },
    description: [
      "A web system for Barangay 43, Zone 06 in Pasay City that replaces paper records with one place to manage residents, households, document requests, duty schedules, announcements, and reports. Staff sign in with role-based accounts, and every action is recorded in an audit trail.",
      "Most of my work came from barangay stakeholder feedback, like the official certificate layouts and the rules for who heads a household. I joined once the first version of the modules was in place and built the next phase on top of it: the official certificates and reports, the household succession rules, and fixes to security and the audit trail.",
    ],
    highlights: [
      "Designed five official certificate templates, from Barangay Clearance to Certificate of Guardianship, each rendered as a branded PDF",
      "Added an optional Punong Barangay e-signature, with a name and signature image that staff can update from the app",
      "Implemented household succession rules, promoting the secondary head automatically when the primary head is deactivated",
      "Fixed the audit trail so every change, login, and report export records the correct staff member",
      "Tightened access with admin-only pages, two role tiers, duplicate resident checks, and a 10-minute idle timeout",
    ],
    steps: {
      heading: "Key features I built",
      items: [
        {
          step: "Certificates & Reports",
          text: "Each document type has its own template with the barangay seal and details like the resident's relationship or years of cohabitation. I also built the cleanup drive attendance sheet and added the barangay header to the other report PDFs.",
        },
        {
          step: "Household Succession",
          text: "When a primary head is deactivated, the secondary head takes over automatically. Reactivated residents return as regular members, and a household left without a head shows a warning with a dialog to assign new heads.",
        },
        {
          step: "Security & Audit",
          text: "The audit log could not see users signed in with JWT, so I attached the signed-in user to every request and added login and export logging. Admin-only pages are now blocked, and admins cannot change their own role.",
        },
      ],
    },
    tech: [
      "Python",
      "Django",
      "Django REST Framework",
      "MySQL",
      "React",
      "WeasyPrint",
      "django-auditlog",
    ],
    closing:
      "This project taught me to extend a system someone else started, fitting new requirements into models and screens that were already in use.",
    source: { note: "Source code available on request" },
  },
  {
    slug: "verifai",
    name: "VerifAI",
    event: "HackFest GDG Loyola 2026 · Ateneo De Manila University · March 2026",
    summary: "Finds sources for student research papers and checks that they exist",
    role: "Lead Developer · Backend & AI Integration",
    video: {
      src: "/assets/projects/VerifAI/VerifAI-demo-loop.mp4",
      poster: "/assets/projects/VerifAI/poster.webp",
      label: "VerifAI demo",
    },
    description: [
      "At HackFest GDG Loyola, my team built VerifAI, a research assistant prototype set inside a Google Docs style editor. A student highlights a claim in their paper, and the tool finds related peer-reviewed literature, checks that each source exists, and shows where the paper supports or contradicts the claim.",
      "I led development of the backend and AI integration, covering the Flask server, the Gemini and CrossRef pipeline, and the credibility rubric. My teammates focused on the interface and visual design.",
    ],
    highlights: [
      "Built the Flask backend and a server-side proxy for the Gemini API, so the API key never reaches the browser",
      "Designed a two-step source check: Gemini suggests papers, then parallel CrossRef lookups confirm each DOI, title, and author list",
      "Developed the 100-point credibility rubric, which scores each source on recency and relevance",
      "Wrote the technical documentation, including data flow diagrams, use cases, and the SRS",
    ],
    steps: {
      heading: "How it works",
      items: [
        {
          step: "Discover",
          text: "Gemini returns candidate papers for the highlighted claim. The backend verifies each one against CrossRef and falls back to a Google Scholar search when no match is found.",
        },
        {
          step: "Ground",
          text: "The student pastes the paper's text. Gemini labels the result as an exact match, a related passage, or a contradiction of the claim.",
        },
        {
          step: "Review",
          text: "Relevant passages are highlighted in the paper by color, alongside the rubric verdict, an APA citation, and a synthesis paragraph.",
        },
      ],
    },
    tech: [
      "Python",
      "Flask",
      "Gemini 2.5 Flash",
      "CrossRef API",
      "JavaScript",
      "HTML/CSS",
    ],
    closing:
      "The main lesson I took from this project was how to make LLM output dependable: rather than trusting the model's answers directly, I validated them against an authoritative source before showing them to the user.",
    source: {
      href: "https://github.com/renzoboyy/Verifork",
      label: "View on GitHub",
      repo: "my fork, Verifork",
    },
  },
  {
    slug: "inventory",
    name: "Supplier & Inventory Management System",
    event: "Enterprise Programming Course Project · May to August 2025",
    summary: "Keeps a business's suppliers and products in one place",
    role: "Solo Developer · Full Stack",
    description: [
      "A web app for keeping a business's supplier and product records in one place, built on my own for my Enterprise Programming course. Staff register and sign in, then add, search, edit, and delete suppliers and products from sortable tables.",
      "It was my first enterprise-style .NET solution: an ASP.NET Core 8 MVC app over SQL Server, with the data model and repositories split into their own class libraries. The schema also models purchase orders, as groundwork for stock levels to come from orders.",
    ],
    highlights: [
      "Built the schema code-first with Entity Framework Core over four migrations: suppliers, products, ASP.NET Identity, and purchase orders",
      "Modeled purchase orders as header and detail tables with one-to-many relationships and restricted deletes, so a supplier or product on an order can't be removed",
      "Added registration and sign-in with ASP.NET Identity, a cookie that expires after 10 idle minutes, and sign-in required for every records page",
      "Wrote a generic repository in its own class library, with AutoMapper between entities and view models, wired up through dependency injection",
      "Validated input with data annotations, and added DataTables for search and paging and confirmation dialogs before deletes",
    ],
    steps: {
      heading: "How it's built",
      items: [
        {
          step: "Data",
          text: "Entity classes in a Suppliers.DataModel library define the SQL Server schema, mapped onto named tables and columns with the Fluent API. Each change ships as an EF Core migration.",
        },
        {
          step: "Access",
          text: "Products go through IGenericRepo<T>, a reusable add, get, update, and delete layer in its own library, injected into the controller. AutoMapper turns entities into view models and back.",
        },
        {
          step: "Web",
          text: "MVC controllers and Razor views behind [Authorize], with anti-forgery tokens on sign-in, edits, and deletes, styled with Bootstrap and DataTables.",
        },
      ],
    },
    tech: [
      "C#",
      "ASP.NET Core 8 MVC",
      "Entity Framework Core",
      "SQL Server",
      "ASP.NET Identity",
      "AutoMapper",
      "Razor",
      "Bootstrap",
      "DataTables",
    ],
    closing:
      "This project taught me how an enterprise solution is layered: keeping the data model, data access, and web app in separate projects made each piece easier to change, and code-first migrations kept the database in step with the code.",
    source: { note: "Source code available on request" },
  },
];

// Only what my public repositories show
export const skills = [
  { area: "Databases", names: "SQL Server, T-SQL" },
  { area: "Backend", names: "Node.js, Express, Python, Flask" },
  { area: "Frontend", names: "TypeScript, JavaScript, React, Next.js, Tailwind CSS, HTML/CSS" },
  { area: "APIs", names: "Gemini, CrossRef" },
  { area: "Also", names: "C#, Java, GitHub Actions" },
];

// The code under the glass: real lines from three public repositories
const verifai = [
  "def crossref_lookup(title, authors=\"\", year=\"\"):",
  "    \"\"\"Query CrossRef for one paper; return the best-matching DOI URL or None.\"\"\"",
  "    query = title",
  "    if authors:",
  "        # Take first author surname only for better match",
  "        first_author = authors.split(\"&\")[0].split(\",\")[0].strip()",
  "        query += \" \" + first_author",
  "    if year:",
  "        query += \" \" + str(year)",
  "    params = {",
  "        \"query.bibliographic\": query,",
  "        \"rows\": 3,",
];
const revora = [
  "-- API: cannot delete any row in any user table",
  "DENY DELETE ON OBJECT::[dbo].[Users]            TO [revora_api_user];",
  "DENY DELETE ON OBJECT::[dbo].[AuditLog]         TO [revora_api_user];",
  "DENY DELETE ON OBJECT::[dbo].[Entities]         TO [revora_api_user];",
];
// app/lib/github.ts
const site = [
  "async function load(token: string): Promise<Contributions> {",
  "  const res = await fetch(\"https://api.github.com/graphql\", {",
  "    method: \"POST\",",
  "    headers: {",
  "      Authorization: `bearer ${token}`,",
  "      \"Content-Type\": \"application/json\",",
  "    },",
  "    body: JSON.stringify({ query: QUERY, variables: { login: USER } }),",
  "    next: { revalidate: CONTRIBUTIONS_REVALIDATE },",
  "  });",
  "  if (!res.ok) throw new Error(`GitHub GraphQL: HTTP ${res.status}`);",
  "  const json = (await res.json()) as Response;",
  "  const calendar = json.data?.user?.contributionsCollection.contributionCalendar;",
  "  if (!calendar) {",
  "    throw new Error(`GitHub GraphQL: ${json.errors?.[0]?.message ?? \"no calendar\"}`);",
  "  }",
  "  return {",
];

export const code = {
  wide: [verifai.slice(0, 9), [...revora, "", ...site.slice(0, 4)]],
  narrow: [...verifai.slice(0, 5), "", ...revora.slice(0, 3), "", ...site.slice(0, 4)],
};

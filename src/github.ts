// The GitHub contributions calendar, read once while the page is built (the same numbers as the profile page). The
// token (GITHUB_TOKEN in the repository's .env.local, loaded by astro.config) stays on the build machine; the page gets
// only the counts. null when there is no token or GitHub fails: the page then leaves the calendar out.
const QUERY = `query($login: String!) { user(login: $login) { contributionsCollection { contributionCalendar {
  totalContributions weeks { contributionDays { contributionCount weekday } } } } } }`;

export type Calendar = { total: number; weeks: number[][] }; // weeks[w][weekday] = count (a partial first or last week is padded with -1)

// Read once per build, however many pages show it
let once: Promise<Calendar | null> | null = null;
export const contributions = () => (once ??= read());

async function read(login = "renzoboyy"): Promise<Calendar | null> {
  const token = process.env.GITHUB_TOKEN;
  if (!token) return null;
  try {
    const res = await fetch("https://api.github.com/graphql", {
      method: "POST",
      headers: { Authorization: `bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ query: QUERY, variables: { login } }),
    });
    if (!res.ok) throw new Error(`GitHub GraphQL: HTTP ${res.status}`);
    const cal = (await res.json()).data?.user?.contributionsCollection.contributionCalendar;
    if (!cal) throw new Error("GitHub GraphQL: no calendar");
    const weeks = cal.weeks.map((w: { contributionDays: { contributionCount: number; weekday: number }[] }) => {
      const days = [-1, -1, -1, -1, -1, -1, -1];
      for (const d of w.contributionDays) days[d.weekday] = d.contributionCount;
      return days;
    });
    return { total: cal.totalContributions, weeks };
  } catch (err) {
    console.error(err);
    return null;
  }
}

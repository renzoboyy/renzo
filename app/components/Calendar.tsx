import type { Contributions } from "../lib/github";
import Beads from "./Beads";

const day = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" });

// GitHub's calendar as glass beads: weeks are columns, Sunday to Saturday.
// Phones show the last 26 weeks.
export default function Calendar({ contributions: { total, days } }: { contributions: Contributions }) {
  if (!days.length) return null;
  const before = new Date(`${days[0].date}T00:00:00Z`).getUTCDay();
  const weeks = Math.ceil((before + days.length) / 7);
  return (
    <Beads label={`${total} GitHub contributions in the last year`} weeks={weeks}>
      {days.map(({ date, count, level }, i) => (
        <i
          key={date}
          className={`l${level}${Math.floor((i + before) / 7) < weeks - 26 ? " old" : ""}`}
          style={i === 0 ? { gridRowStart: before + 1 } : undefined}
          title={`${count} ${count === 1 ? "contribution" : "contributions"} on ${day.format(new Date(`${date}T00:00:00Z`))}`}
        />
      ))}
    </Beads>
  );
}

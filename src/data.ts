import { projects as all } from "./info/projects";

// The prototype shows three projects; the Supplier & Inventory system stays in the site's data but is left out here
export const projects = all.filter((p) => p.slug !== "inventory");


// Three stills taken from each project's demo (public/stills/<folder>), shown with the video in an open project
export const stills = (p: (typeof projects)[number]) => (p.video ? [2, 3, 4].map((n) => `/stills/${p.video!.src.split("/").at(-2)}/still-${n}.jpg`) : []);

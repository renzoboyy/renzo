import { defineConfig } from "astro/config";

// The GitHub token for the contributions calendar (read at build time only, never sent to the page)
try { process.loadEnvFile(".env.local"); } catch {}
export default defineConfig({ site: "https://renzoboy.dev" });

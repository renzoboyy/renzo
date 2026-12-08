import type { Metadata, Viewport } from "next";
import { Host_Grotesk } from "next/font/google";
import "./globals.css";

const hostGrotesk = Host_Grotesk({ variable: "--font-host", subsets: ["latin"] });

const title = "Jed Lawrence Engbino, Information Systems student";
const description =
  "I connect what a business needs with the software that does it. Projects, skills and resume. Open to internships, up to 6 months, remote or near Manila.";

export const metadata: Metadata = {
  metadataBase: new URL("https://renzoboy.dev"),
  title,
  description,
  openGraph: { title, description, url: "/", siteName: "Jed Lawrence Engbino", type: "website" },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = { themeColor: "#fbfbfb", colorScheme: "light" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={hostGrotesk.variable}>
      <head>
        <meta name="darkreader-lock" />
      </head>
      <body>{children}</body>
    </html>
  );
}

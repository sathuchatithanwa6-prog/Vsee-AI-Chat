import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = { title: "Vsee AI — Think beyond", description: "A thoughtful AI workspace for ideas, files and images." };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="th"><body>{children}</body></html>;
}
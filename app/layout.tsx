import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
  applicationName: "Solum",
  title: "Solum — Private settlement infrastructure",
  description: "Privacy-preserving settlement infrastructure for LP secondaries on the Canton Network.",
  openGraph: {
    type: "website",
    title: "Solum — Private settlement infrastructure",
    description: "Privacy-preserving settlement infrastructure for LP secondaries on the Canton Network.",
    images: [{ url: "/images/solum-hero.webp", width: 1672, height: 941, alt: "Solum private-market settlement infrastructure" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Solum — Private settlement infrastructure",
    description: "Privacy-preserving settlement infrastructure for LP secondaries on the Canton Network.",
    images: ["/images/solum-hero.webp"],
  },
};

export const viewport: Viewport = {
  colorScheme: "dark",
  themeColor: "#0b0f11",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" data-scroll-behavior="smooth" className={`${GeistSans.variable} ${GeistMono.variable}`}>
      <body>{children}</body>
    </html>
  );
}

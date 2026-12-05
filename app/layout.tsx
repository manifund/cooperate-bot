import type { Metadata } from "next";
import { Chakra_Petch, Geist, Geist_Mono, Literata } from "next/font/google";
import type { ReactNode } from "react";
import { ChatDock } from "@/components/chat-dock";
import { CommandPalette } from "@/components/command-palette";
import { RsvpBar } from "@/components/rsvp-bar";
import { TopBar } from "@/components/top-bar";
import { event } from "@/lib/event";
import { Providers } from "./providers";
import "./globals.css";

const geist = Geist({ variable: "--font-geist", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });
// @bot's voice: a subtly robotic face for everything the site's bot says.
const chakraPetch = Chakra_Petch({
  variable: "--font-chakra-petch",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});
const literata = Literata({
  variable: "--font-literata",
  subsets: ["latin"],
  style: ["normal", "italic"],
  axes: ["opsz"],
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.SITE_URL ?? "https://cooperate.bot"),
  title: { default: event.name, template: `%s | ${event.name}` },
  description: event.tagline,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      className={`${geist.variable} ${geistMono.variable} ${literata.variable} ${chakraPetch.variable} antialiased`}
    >
      <body className="min-h-dvh">
        <Providers>
          <TopBar />
          <RsvpBar />
          {children}
          <ChatDock />
          <CommandPalette />
        </Providers>
      </body>
    </html>
  );
}

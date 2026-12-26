import type { Metadata } from "next";
import "./globals.css";
import Providers from "@/components/Providers";
import AppShell from "@/components/layout/AppShell";
import GlobalLoader from "@/components/layout/GlobalLoader";

export const metadata: Metadata = {
  title: "FPS Smart Management System",
  description: "Fair Price Shop transaction management and analytics",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <head>
        <link
          href="https://fonts.googleapis.com/css2?family=Hanken+Grotesk:wght@400;500;600;700&family=IBM+Plex+Mono:wght@400;500;600&family=Noto+Sans+Devanagari:wght@400;500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="flex h-dvh flex-col overflow-y-hidden">
        <Providers>
          <GlobalLoader />
          <AppShell>{children}</AppShell>
        </Providers>
      </body>
    </html>
  );
}

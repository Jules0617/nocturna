import type { Metadata } from "next";
import "./globals.css";
import { Toaster } from "@/components/ui/toaster";

export const metadata: Metadata = {
  title: "Nocturna — Assistant IA conversationnel et codeur",
  description: "Nocturna : assistant conversationnel façon Claude — il répond, explique, débogue et code des projets complets avec aperçu en direct.",
  keywords: ["Nocturna", "assistant IA", "conversation", "code", "Claude", "Next.js"],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="fr" suppressHydrationWarning>
      <body className="antialiased bg-background text-foreground">
        {children}
        <Toaster />
      </body>
    </html>
  );
}

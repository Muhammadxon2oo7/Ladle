import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import { Header } from "@/components/header";
import "./globals.css";

// Only fetched where San Francisco is missing, so it is not preloaded.
const inter = Inter({ subsets: ["latin"], axes: ["opsz"], variable: "--font-inter", preload: false });

export const metadata: Metadata = {
  title: { default: "Ladle: cook for who is coming", template: "%s · Ladle" },
  description:
    "Ladle helps school kitchens cook fewer meals that nobody eats, with no more meals short overall. Replayed on ten years of real lunches.",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#000000" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={inter.variable}>
      <body className="flex min-h-dvh flex-col">
        <a href="#main" className="button button-primary fixed left-4 top-4 z-50 -translate-y-24 focus:translate-y-0">
          Skip to content
        </a>
        <Header />
        <main id="main" className="flex-1">
          {children}
        </main>
        <footer className="mx-auto w-full max-w-6xl px-5 pb-12 pt-6">
          <p className="tiny max-w-3xl border-t border-line pt-6 text-soft">
            Meal counts and strike dates: Ville de Nantes / Nantes Métropole open data, Licence Ouverte. Canteen
            report: Nantes Métropole, CC BY-SA. School holidays: French Ministry of Education. Ladle is an
            independent student project and is not affiliated with either.
          </p>
        </footer>
      </body>
    </html>
  );
}

import type { Metadata, Viewport } from "next";
import "./globals.css";
import RegisterSW from "@/components/RegisterSW";

export const metadata: Metadata = {
  title: "Blue Drop Water – Water Plant Management by PokitBio",
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
  description: "Deliveries, customers and monthly bills",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [{ url: "/favicon.ico", sizes: "any" }, { url: "/icon-192.png", type: "image/png", sizes: "192x192" }],
    apple: "/apple-touch-icon.png",
  },
  appleWebApp: { capable: true, title: "Blue Drop Water", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: "#0D2B5E",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="antialiased">
        <RegisterSW />
        {children}
      </body>
    </html>
  );
}

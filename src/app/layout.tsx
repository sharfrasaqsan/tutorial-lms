import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { ServiceWorkerRegistrar } from "@/components/pwa/ServiceWorkerRegistrar";
import "./globals.css";

const bricolageGrotesque = localFont({
  src: "./fonts/bricolage-grotesque-latin-wght-normal.woff2",
  variable: "--font-bricolage",
  display: "swap",
  weight: "200 800",
});

const inter = localFont({
  src: "./fonts/inter-latin-wght-normal.woff2",
  variable: "--font-inter",
  display: "swap",
  weight: "100 900",
});

const notoSansSinhala = localFont({
  src: "./fonts/noto-sans-sinhala-sinhala-wght-normal.woff2",
  variable: "--font-sinhala",
  display: "swap",
  weight: "100 900",
});

const notoSansTamil = localFont({
  src: "./fonts/noto-sans-tamil-tamil-wght-normal.woff2",
  variable: "--font-tamil",
  display: "swap",
  weight: "100 900",
});

export const metadata: Metadata = {
  title: "Tutorial College LMS",
  description: "Class notes, scheduled MCQ exams, and marks tracking.",
  robots: {
    index: false,
    follow: false,
  },
};

export const viewport: Viewport = {
  themeColor: "#C23B1E",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${bricolageGrotesque.variable} ${inter.variable} ${notoSansSinhala.variable} ${notoSansTamil.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-bg text-ink font-sans">
        <ServiceWorkerRegistrar />
        {children}
      </body>
    </html>
  );
}

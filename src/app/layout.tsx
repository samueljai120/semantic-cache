import type { Metadata } from "next";
import { Fraunces, Hanken_Grotesk, Geist_Mono } from "next/font/google";
import "./globals.css";

const fraunces = Fraunces({ variable: "--font-display", subsets: ["latin"], style: ["normal", "italic"] });
const hanken = Hanken_Grotesk({ variable: "--font-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Semantic Cache · LeumaStudio",
  description: "Embed the prompt, match a similar past prompt, serve the cached answer. By LeumaStudio.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${fraunces.variable} ${hanken.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col bg-[#FAF8F3] text-[#171411]">{children}</body>
    </html>
  );
}

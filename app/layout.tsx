import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import { Toaster } from "sonner";
import { PrivacyProvider } from "@/lib/hooks/use-privacy";
import "./globals.css";

const sans = Inter({ subsets: ["latin"], variable: "--font-geist-sans" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-geist-mono" });

export const metadata: Metadata = {
  title: "Jarvis Pessoal",
  description: "Seu hub pessoal — finanças, calendário, tarefas, notas.",
  icons: { icon: "/favicon.ico" },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="pt-BR" className={`${sans.variable} ${mono.variable}`}>
      <body>
        <div className="ambient-bg" />
        <PrivacyProvider>
          {children}
          <Toaster richColors position="top-center" theme="dark" />
        </PrivacyProvider>
      </body>
    </html>
  );
}

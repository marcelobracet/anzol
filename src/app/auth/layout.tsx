import type { Metadata, Viewport } from "next";
import { Geist } from "next/font/google";
import "../globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });

// Lê ?erro e ?modo da URL no request: renderiza bloqueando, sem static shell (igual ao Studio).
export const instant = false;

export const metadata: Metadata = {
  title: "Entrar · Anzol Studio",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1 };

// Root layout da tela de entrar: fora do layout do Studio, que exige sessão.
// O proxy só deixa chegar aqui pelo host do Studio, em /entrar.
export default function AuthLayout({ children }: LayoutProps<"/auth">) {
  return (
    <html lang="pt-BR" className={`${geistSans.variable} h-full antialiased`}>
      <body className={`${geistSans.className} min-h-full bg-muted/30`}>{children}</body>
    </html>
  );
}

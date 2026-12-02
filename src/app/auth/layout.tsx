import type { Metadata, Viewport } from "next";
import { Inter, Manrope } from "next/font/google";
import "../globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const manrope = Manrope({ variable: "--font-manrope", subsets: ["latin"], weight: ["600", "700", "800"] });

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
    <html lang="pt-BR" className={`studio ${inter.variable} ${manrope.variable} h-full antialiased`}>
      <body className={`${inter.className} min-h-full bg-canvas`}>{children}</body>
    </html>
  );
}

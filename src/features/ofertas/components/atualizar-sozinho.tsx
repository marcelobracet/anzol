"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

// Enquanto a coleta anda, recarrega os dados do servidor a cada poucos segundos.
export function AtualizarSozinho({ ativo, cadaMs = 4000 }: { ativo: boolean; cadaMs?: number }) {
  const router = useRouter();
  useEffect(() => {
    if (!ativo) return;
    const t = setInterval(() => router.refresh(), cadaMs);
    return () => clearInterval(t);
  }, [ativo, cadaMs, router]);
  return null;
}

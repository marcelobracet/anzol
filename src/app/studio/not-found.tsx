import Link from "next/link";

// 404 do Studio: quiz que não existe, foi arquivado ou endereço errado.
export default function StudioNotFound() {
  return (
    <main className="mx-auto flex min-h-[70dvh] max-w-md flex-col items-center justify-center gap-4 px-6 py-12 text-center">
      <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" className="text-primary" aria-hidden="true">
        <path d="M15 3v11a5 5 0 0 1-10 0v-2" />
        <path d="M5 12l-2 3" />
        <circle cx="15" cy="3" r="1.2" className="fill-money stroke-money" />
      </svg>
      <p className="text-xs font-semibold tracking-widest text-muted-foreground">ERRO 404</p>
      <h1 className="font-heading text-3xl font-extrabold">Nada mordeu a isca aqui</h1>
      <p className="text-muted-foreground">Esta página não existe ou foi movida. Se era um quiz, ele pode ter sido arquivado.</p>
      <Link href="/" className="mt-2 inline-flex h-10 items-center rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary/90">
        Ir para os quizzes
      </Link>
    </main>
  );
}

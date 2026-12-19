import Link from "next/link";
import { requireStudioUser } from "@/features/auth/require-studio-user";
import { TudoEmBlocos } from "@/features/quiz/components/tudo-em-blocos";

export default async function TudoEmBlocosPage() {
  await requireStudioUser();
  return (
    <div className="mx-auto grid max-w-3xl gap-5 px-4 py-8 sm:px-8">
      <nav aria-label="Caminho" className="text-sm text-muted-foreground">
        <Link href="/" className="hover:text-foreground">Quizzes</Link> / Tudo em blocos
      </nav>
      <h1 className="font-heading text-2xl font-bold">Tudo em blocos</h1>
      <section className="rounded-2xl border bg-card p-5">
        <TudoEmBlocos />
      </section>
    </div>
  );
}

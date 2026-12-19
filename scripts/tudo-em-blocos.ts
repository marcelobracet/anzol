/**
 * Tudo em blocos no banco (spec 0002, decisão do João em 19/12/2026): converte as etapas de tipo antigo do
 * rascunho de cada quiz. Não mexe em versão publicada; o que está no ar só muda quando alguém publicar.
 *
 * Rodar na raiz do repo, com SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY do ambiente que vai ser convertido:
 *
 *   npx tsx --conditions=react-server --env-file=.env.local scripts/tudo-em-blocos.ts            # só mostra
 *   npx tsx --conditions=react-server --env-file=.env.local scripts/tudo-em-blocos.ts --aplicar  # grava
 *
 * Cada gravação usa a revisão esperada do rascunho (quem estiver editando não perde nada: o quiz sai como
 * "conflito" e entra na próxima rodada) e fica no histórico do rascunho, de onde o Studio desfaz.
 * Rodar de novo é seguro: quiz já em blocos sai como "ja_em_blocos".
 */
import { converterRascunhos } from "@/features/quiz/converter-rascunhos";
import { quizService } from "@/features/quiz/server";

async function main() {
  const aplicar = process.argv.includes("--aplicar");
  if (!process.env.SUPABASE_URL) throw new Error("Defina SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY (ex.: --env-file=.env.local)");
  const linhas = await converterRascunhos(quizService(), { aplicar });
  console.table(linhas);
  const total = (s: string) => linhas.filter((l) => l.situacao === s).length;
  console.log(
    aplicar
      ? `Convertidos: ${total("convertido")} · já em blocos: ${total("ja_em_blocos")} · conflito: ${total("conflito")} · erro: ${total("erro")}`
      : `Seriam convertidos: ${total("seria_convertido")} · já em blocos: ${total("ja_em_blocos")} · erro: ${total("erro")}. Rode com --aplicar para gravar.`,
  );
  if (total("erro") || total("conflito")) process.exitCode = 1;
}

void main();

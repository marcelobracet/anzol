import "server-only";
import { quizService } from "@/features/quiz/server";
import { createPropostaService } from "./service";
import { propostasStore } from "./store";

export const propostaService = () => {
  const store = propostasStore();
  return createPropostaService({ quizzes: quizService(), propostas: store.propostas, historico: store.historico });
};

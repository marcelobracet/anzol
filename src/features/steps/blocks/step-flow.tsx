"use client";

import { createContext, useContext } from "react";

// Ligação entre o bloco interativo da etapa e os botões: o interativo diz se a pessoa já pode seguir,
// se está ocupado (ex.: enviando o formulário) e o que fazer ao tocar no botão.
export type StepFlow = {
  ready: boolean;
  busy: boolean;
  // Sem submit, o botão só avança.
  submit?: () => void;
};

export type StepFlowApi = { flow: StepFlow; register: (flow: StepFlow | null) => void };

const IDLE: StepFlow = { ready: true, busy: false };
export const StepFlowContext = createContext<StepFlowApi>({ flow: IDLE, register: () => {} });
export const useStepFlow = () => useContext(StepFlowContext);
export const IDLE_FLOW = IDLE;

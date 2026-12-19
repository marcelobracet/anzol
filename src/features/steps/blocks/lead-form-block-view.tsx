"use client";

import { useCallback, useEffect, useRef, useState, type Dispatch } from "react";
import type { QuizAction } from "@/features/runtime/engine";
import { t } from "@/features/runtime/i18n";
import { interpolate, type InterpolationContext } from "@/features/runtime/interpolate";
import { defaultPhoneCountry, normalizeLead, type LeadErrors, type LeadInput } from "@/features/tracking/lead";
import type { RuntimeContext } from "../step-view-props";
import type { Block } from "./schema";
import { useStepFlow } from "./step-flow";
import { animationClass, blockBoxCss, legacySpace, textStyleCss, type BlockStyle } from "./style";

type LeadFormBlock = Extract<Block, { type: "leadForm" }>;

const INPUT =
  "min-h-12 w-full rounded-[var(--q-radius)] border-2 border-transparent bg-[var(--q-surface)] px-4 text-base outline-none focus:border-[var(--q-primary)] aria-invalid:border-red-500";
const FIELD_ATTRS = {
  name: { type: "text", autoComplete: "name", inputMode: "text" },
  email: { type: "email", autoComplete: "email", inputMode: "email" },
  phone: { type: "tel", autoComplete: "tel", inputMode: "tel" },
} as const;

type Props = {
  block: LeadFormBlock;
  stepId: string;
  ctx: InterpolationContext;
  dispatch?: Dispatch<QuizAction>;
  runtime?: RuntimeContext;
  isLast?: boolean;
  look?: BlockStyle;
};

// Formulário em bloco: o botão da etapa envia. Mesma validação e mesmo envio da etapa Captura de lead.
export default function LeadFormBlockView({ block, stepId, ctx, dispatch, runtime, isLast = false, look }: Props) {
  const locale = runtime?.locale ?? "pt";
  const [values, setValues] = useState<LeadInput>({});
  const [consented, setConsented] = useState(false);
  const [errors, setErrors] = useState<LeadErrors>({});
  const [status, setStatus] = useState<"idle" | "sending" | "error">("idle");
  const phoneCountry = block.fields.phone.defaultCountry ?? defaultPhoneCountry(locale);
  const keys = (["name", "email", "phone"] as const).filter((k) => block.fields[k].enabled);
  const { register } = useStepFlow();
  // O submit lê o estado mais novo sem re-registrar a cada tecla.
  const latest = useRef({ values, consented });
  useEffect(() => {
    latest.current = { values, consented };
  });

  const submit = useCallback(async () => {
    if (!runtime) return;
    const { values, consented } = latest.current;
    const local = normalizeLead(values, block.fields, phoneCountry);
    if (!local.success) return setErrors(local.errors);
    if (block.consent && !consented) return;
    setErrors({});
    setStatus("sending");
    const outcome = await runtime.track("lead", stepId, { lead: { ...values, consented } });
    if (!outcome.ok) {
      setStatus("error");
      if (outcome.fieldErrors) setErrors(outcome.fieldErrors);
      return;
    }
    runtime.onLead(local.data.name?.split(" ")[0]);
    if (!isLast) dispatch?.({ type: "next" });
    else setStatus("idle");
  }, [runtime, block.fields, block.consent, phoneCountry, stepId, isLast, dispatch]);

  const ready = !block.consent || consented;
  useEffect(() => {
    register({ ready, busy: status === "sending", submit: () => void submit() });
    return () => register(null);
  }, [ready, status, submit, register]);

  // Estilo vale para cada campo.
  const legacy = legacySpace(look);
  const fieldCss = look ? { ...blockBoxCss({ ...look, width: undefined, alignSelf: undefined, position: undefined }), ...textStyleCss({ ...look, spaceAbove: undefined, spaceBelow: undefined }) } : undefined;
  return (
    <form
      noValidate
      className={animationClass(look) || undefined}
      style={legacy.top || legacy.bottom ? { marginTop: legacy.top, marginBottom: legacy.bottom } : undefined}
      onSubmit={(e) => {
        e.preventDefault();
        if (ready) void submit();
      }}
    >
      <div className="grid gap-4">
        {keys.map((key) => {
          const field = block.fields[key];
          const error = errors[key];
          return (
            <label key={key} className="grid gap-1.5 text-sm font-medium">
              {interpolate(field.label, ctx)}
              {field.required && <span className="sr-only"> ({t(locale, "required")})</span>}
              <input
                {...FIELD_ATTRS[key]}
                name={key}
                className={INPUT}
                style={fieldCss}
                placeholder={field.placeholder}
                value={values[key] ?? ""}
                aria-invalid={Boolean(error)}
                required={field.required}
                maxLength={key === "email" ? 254 : 120}
                onChange={(e) => setValues((v) => ({ ...v, [key]: e.target.value }))}
              />
              {error && <span className="text-xs text-red-600">{t(locale, error)}</span>}
            </label>
          );
        })}
        {block.consent && (
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-0.5 size-5 shrink-0" checked={consented} onChange={(e) => setConsented(e.target.checked)} required />
            <span>
              {interpolate(block.consent.text, ctx)}{" "}
              <a href={block.consent.privacyPolicyUrl} target="_blank" rel="noreferrer" className="underline">
                ↗
              </a>
            </span>
          </label>
        )}
      </div>
      {status === "error" && Object.keys(errors).length === 0 && (
        <p role="alert" className="mt-4 text-sm text-red-600">
          {t(locale, "sendError")}
        </p>
      )}
      {/* Enter no teclado envia, como na etapa de hoje. */}
      <button type="submit" hidden aria-hidden tabIndex={-1} />
    </form>
  );
}

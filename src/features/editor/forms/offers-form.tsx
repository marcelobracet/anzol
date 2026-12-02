"use client";

import type { Offer } from "@/features/quiz/document/schema";
import { ShoppingCart } from "lucide-react";
import { CheckboxField, Field, Section, SelectField, TextField } from "../components/fields";
import { errorAt, type EditorIssue } from "../document-ops";

const PROVIDERS = [
  { value: "hotmart", label: "Hotmart" },
  { value: "kiwify", label: "Kiwify" },
] as const;

const pad = (n: number) => String(n).padStart(2, "0");

// datetime-local trabalha no fuso do navegador; o documento guarda ISO em UTC.
function toLocalInput(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function fromLocalInput(value: string): string {
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "" : d.toISOString();
}

type Props = {
  offers: Offer[];
  issues?: EditorIssue[];
  usedBy: (id: string) => number;
  onAdd: () => void;
  onChange: (offer: Offer) => void;
  onRemove: (id: string) => void;
};

export function OffersForm({ offers, issues, usedBy, onAdd, onChange, onRemove }: Props) {
  return (
    <div className="grid gap-4">
      <header className="flex items-center gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary" aria-hidden>
          <ShoppingCart className="size-4" />
        </span>
        <div className="min-w-0">
          <p className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">Checkout</p>
          <h2 className="truncate font-heading font-bold">Ofertas ({offers.length})</h2>
        </div>
      </header>
      <p className="text-xs text-muted-foreground">
        As UTMs (e src/sck) da URL do quiz são repassadas ao checkout e substituem as que estiverem no link.
      </p>
      {offers.map((offer, i) => {
        const path = ["offers", i];
        const uses = usedBy(offer.id);
        return (
          <Section
            key={offer.id}
            title={`Oferta ${i + 1} · ${uses === 0 ? "sem etapa" : uses === 1 ? "usada por 1 etapa" : `usada por ${uses} etapas`}`}
            aside={
              <button
                type="button"
                className="text-xs text-destructive disabled:opacity-40"
                disabled={uses > 0}
                title={uses > 0 ? "Tire a oferta das etapas que a usam antes de remover" : undefined}
                onClick={() => onRemove(offer.id)}
              >
                Remover
              </button>
            }
          >
            <div className="grid grid-cols-2 gap-2">
              <SelectField label="Plataforma" value={offer.provider} options={PROVIDERS} onChange={(provider) => onChange({ ...offer, provider })} />
              <TextField
                label="ID do produto"
                hint="Liga a compra (webhook) ao quiz"
                maxLength={64}
                value={offer.productId}
                onChange={(v) => onChange({ ...offer, productId: v.trim() || undefined })}
              />
            </div>
            <TextField
              label="Link do checkout (preço cheio)"
              placeholder="https://pay.hotmart.com/..."
              value={offer.fullPriceUrl}
              onChange={(fullPriceUrl) => onChange({ ...offer, fullPriceUrl: fullPriceUrl.trim() })}
              error={errorAt(issues, ...path, "fullPriceUrl")}
            />
            <CheckboxField
              label="Tem preço promocional com prazo"
              checked={Boolean(offer.promo)}
              onChange={(on) =>
                onChange({ ...offer, promo: on ? { url: "", expiresAt: new Date(Date.now() + 86_400_000).toISOString() } : undefined })
              }
            />
            {offer.promo && (
              <>
                <TextField
                  label="Link do checkout promocional"
                  value={offer.promo.url}
                  onChange={(url) => onChange({ ...offer, promo: { ...offer.promo!, url: url.trim() } })}
                  error={errorAt(issues, ...path, "promo", "url")}
                />
                <Field label="Promoção termina em" hint="Horário deste computador. Depois disso o checkout volta ao preço cheio." error={errorAt(issues, ...path, "promo", "expiresAt")}>
                  <input
                    type="datetime-local"
                    className="w-full rounded-md border border-input bg-background px-2.5 py-1.5 text-sm"
                    value={toLocalInput(offer.promo.expiresAt)}
                    onChange={(e) => onChange({ ...offer, promo: { ...offer.promo!, expiresAt: fromLocalInput(e.target.value) } })}
                  />
                </Field>
              </>
            )}
          </Section>
        );
      })}
      <button type="button" className="rounded-lg border border-dashed py-2 text-sm text-muted-foreground hover:bg-muted hover:text-foreground" onClick={onAdd}>
        + Oferta
      </button>
    </div>
  );
}

# Padrão de UTM dos anúncios

Cole no campo **Parâmetros de URL** de cada anúncio na Meta (nível do anúncio). A Meta troca o que está entre `{{ }}` pelo valor real no clique.

```
utm_source=facebook&utm_medium=paid&utm_campaign={{campaign.name}}|{{campaign.id}}&utm_term={{adset.name}}|{{adset.id}}&utm_content={{ad.name}}|{{ad.id}}&src={{placement}}
```

| Parâmetro | Recebe | Para que serve no Anzol |
|---|---|---|
| `utm_source` | `facebook` | Origem do tráfego |
| `utm_medium` | `paid` | Separa pago de orgânico |
| `utm_campaign` | nome e id da campanha | Corte por campanha |
| `utm_term` | nome e id do conjunto | Corte por público |
| `utm_content` | nome e id do anúncio | Corte por criativo |
| `src` | posicionamento (feed, stories, reels…) | Corte por posicionamento |

## Por que nome **e** id

O nome pode ser renomeado no gerenciador e quebrar o histórico; o id nunca muda. Com os dois, o painel mostra o nome e agrupa pelo id.

## O que o Anzol faz com isso

- Guarda as UTMs do **primeiro acesso** da sessão em todos os eventos (`events.utm`) e na sessão de checkout.
- Repassa as UTMs ao link da Hotmart (e o `xcod` liga a compra à sessão), então a compra herda campanha, conjunto e anúncio.
- Guarda à parte o `fbclid` e o referrer do primeiro toque (`events.fbclid`, `events.referrer`), mesmo sem o cookie `_fbc`.

## Regras

- Não usar espaço nem acento nos nomes de campanha/conjunto/anúncio (a URL fica mais limpa); prefira `-`.
- Cada valor é cortado em 200 caracteres.
- `?ab=A` / `?ab=B` só para testar ou para campanha dedicada a uma variante; o tráfego normal não leva `ab`.

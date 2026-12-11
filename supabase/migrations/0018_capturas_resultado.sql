-- O captura.json inteiro (telas, grafo, mídias, cores, fontes) gravado pelo worker ao concluir.
-- O criar_quiz do MCP monta o rascunho daqui: o arquivo em disco fica só na VPS que capturou.
alter table public.capturas add column resultado jsonb;

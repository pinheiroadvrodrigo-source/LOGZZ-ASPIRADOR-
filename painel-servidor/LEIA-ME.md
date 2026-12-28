# Painel de campanhas

- `/painel/`: a página do painel (senha pedida na entrada; os dados só saem do servidor com ela).
- `/rastreio.js`: mede visitas e cliques de saída. Em cada presell nova, antes de `</body>`:
  `<script src="/rastreio.js" data-produto="SLUG" defer></script>`. O SLUG precisa existir em Produtos, no painel.
- `banco.sql`: tabelas, no schema `rastreio` do Supabase (projeto `olvvrkhrxkbwnfgbgesc`), fora da API pública.
- `index.ts`: Edge Function `rastreio`, publicada com `verify_jwt` desligado porque ela confere as próprias chaves.

As chaves ficam na tabela `rastreio.config` e nunca neste repositório, que é público:
`hash_painel` (SHA-256 da senha), `chave_vendas` (webhooks) e `chave_ads` (script do Google Ads).

Os campos da Braip foram escritos sem a documentação oficial à mão. Conferir em `rastreio.avisos` quando chegar o primeiro aviso real.

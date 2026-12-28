// Edge Function "rastreio": recebe visitas, vendas e custos, e entrega os números ao painel.
// Rotas: POST /evento (páginas) · POST /venda/braip e /venda/hotmart (webhooks)
//        POST /ads (script do Google Ads) · POST /painel (painel, com senha)
import postgres from "npm:postgres@3.4.5";

const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { prepare: false, max: 2, idle_timeout: 20 });

const ORIGENS = [
  "https://www.ofertasbrasilshop.com.br",
  "https://ofertasbrasilshop.com.br",
  "https://trustedpickhub.com",
  "https://www.trustedpickhub.com",
];
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (dados: unknown, status = 200) =>
  Response.json(dados, { status, headers: { ...CORS, "Cache-Control": "no-store" } });

class Erro extends Error {
  constructor(public status: number, msg: string) { super(msg); }
}

// deno-lint-ignore no-explicit-any
type Obj = Record<string, any>;

const texto = (v: unknown, max = 200) => {
  if (typeof v !== "string" && typeof v !== "number") return null;
  const t = String(v).trim().slice(0, max);
  return t || null;
};

async function hash(s: string) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

async function config(chave: string): Promise<string | null> {
  const [r] = await sql`select valor from rastreio.config where chave = ${chave}`;
  return r?.valor ?? null;
}

async function exigir(chave: string, recebido: string | null, jaEmHash = false) {
  const certo = await config(chave);
  if (!certo || !recebido) throw new Erro(401, "Acesso negado");
  if (await hash(recebido) !== (jaEmHash ? certo : await hash(certo))) throw new Erro(401, "Acesso negado");
}

const bearer = (req: Request) => req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? null;

async function corpo(req: Request, max: number): Promise<Obj> {
  const cru = await req.text();
  if (cru.length > max) throw new Erro(413, "Conteúdo grande demais");
  try {
    const o = JSON.parse(cru);
    if (o && typeof o === "object") return o;
  } catch { /* pode ser formulário */ }
  if ((req.headers.get("content-type") ?? "").includes("form-urlencoded")) return formulario(cru);
  throw new Erro(400, "Conteúdo inválido");
}

// a[b][0][c]=x  ->  { a: { b: { 0: { c: "x" } } } }
function formulario(cru: string): Obj {
  const raiz: Obj = Object.create(null);
  for (const [k, v] of new URLSearchParams(cru)) {
    const partes = k.replace(/\]/g, "").split("[");
    let o = raiz;
    partes.forEach((p, i) => {
      if (i === partes.length - 1) o[p] = v;
      else o = o[p] = (o[p] && typeof o[p] === "object") ? o[p] : Object.create(null);
    });
  }
  return raiz;
}

/* ---------- visitas e cliques ---------- */

const ROBO = /bot|crawl|spider|headless|lighthouse|preview|facebookexternalhit|adsbot|mediapartners/i;

async function evento(req: Request) {
  const origem = req.headers.get("origin");
  if (!origem || !ORIGENS.includes(origem)) throw new Erro(403, "Origem não autorizada");
  if (ROBO.test(req.headers.get("user-agent") ?? "")) return json({ ok: true });
  const c = await corpo(req, 4000);
  const id = String(c.id ?? "");
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)) throw new Erro(400, "Visita inválida");
  const clique = c.tipo === "clique" ? 1 : 0;
  const gclid = texto(c.gclid, 300) ?? texto(c.gbraid, 300) ?? texto(c.wbraid, 300);
  // O limite por hora protege o banco contra alguém mandando visitas falsas em massa.
  await sql`
    insert into rastreio.visitas (id, produto, do_google_ads, gclid, utm_source, utm_campaign, utm_term, dispositivo, clicou_em, cliques)
    select ${id}, p.slug, ${gclid !== null}, ${gclid}, ${texto(c.utm_source, 100)}, ${texto(c.utm_campaign, 100)},
           ${texto(c.utm_term, 100)}, ${c.celular === true ? "celular" : "computador"},
           case when ${clique}::int = 1 then now() end, ${clique}
    from rastreio.produtos p
    where p.slug = ${texto(c.produto, 60) ?? ""}
      and (select count(*) from rastreio.visitas where criada > now() - interval '1 hour') < 3000
    on conflict (id) do update set
      cliques = least(rastreio.visitas.cliques + excluded.cliques, 1000),
      clicou_em = coalesce(rastreio.visitas.clicou_em, excluded.clicou_em)`;
  return json({ ok: true });
}

/* ---------- vendas ---------- */

type Venda = {
  transacao: string; status: string; status_original: string | null; valor: number | null; comissao: number | null;
  moeda: string; src: string | null; gclid: string | null; produto_nome: string | null; pistas: (string | null)[];
  quando: Date | null;
};

const num = (v: unknown) => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const lista = (v: unknown): Obj[] => v && typeof v === "object" ? Object.values(v as Obj) as Obj[] : [];

// Datas sem fuso vêm no horário de Brasília.
function data(v: unknown): Date | null {
  if (typeof v === "number") return new Date(v);
  if (typeof v !== "string" || !v) return null;
  const iso = v.trim().replace(" ", "T");
  const d = new Date(/(Z|[+-]\d\d:?\d\d)$/.test(iso) ? iso : iso + (iso.length === 10 ? "T12:00:00" : "") + "-03:00");
  return isNaN(d.getTime()) ? null : d;
}

const STATUS_BRAIP: Record<string, string> = {
  "1": "pendente", "2": "aprovada", "3": "cancelada", "4": "reembolsada", "5": "reembolsada", "6": "pendente",
  "7": "pendente", "8": "pendente", "9": "pendente", "10": "pendente", "11": "pendente", "12": "cancelada",
};

// A Braip manda os valores em centavos.
export function lerBraip(c: Obj): Venda | null {
  const transacao = texto(c.trans_key, 100);
  const status = STATUS_BRAIP[String(c.trans_status_code ?? "")];
  if (!transacao || !status) return null;
  let meta: Obj = c.meta ?? {};
  if (typeof meta === "string") try { meta = JSON.parse(meta); } catch { meta = {}; }
  const minha = lista(c.commissions).find((x) => /afiliad/i.test(String(x?.type ?? "")));
  const cent = (v: unknown) => { const n = num(v); return n === null ? null : n / 100; };
  return {
    transacao, status, status_original: texto(c.trans_status, 60), valor: cent(c.trans_value), comissao: cent(minha?.value),
    moeda: texto(c.currency, 3) ?? "BRL", src: texto(meta.src, 100), gclid: texto(meta.gclid, 300),
    produto_nome: texto(c.product_name), pistas: [texto(meta.src), texto(c.product_key), texto(meta.utm_campaign)],
    quando: data(c.trans_createdate),
  };
}

const EVENTO_HOTMART: Record<string, string> = {
  PURCHASE_APPROVED: "aprovada", PURCHASE_COMPLETE: "aprovada", PURCHASE_BILLET_PRINTED: "pendente",
  PURCHASE_DELAYED: "pendente", PURCHASE_PROTEST: "pendente", PURCHASE_CANCELED: "cancelada",
  PURCHASE_EXPIRED: "cancelada", PURCHASE_REFUNDED: "reembolsada", PURCHASE_CHARGEBACK: "reembolsada",
};

export function lerHotmart(c: Obj): Venda | null {
  const compra = c.data?.purchase ?? {};
  const transacao = texto(compra.transaction, 100);
  const status = EVENTO_HOTMART[String(c.event ?? "")];
  if (!transacao || !status) return null;
  const minha = lista(c.data?.commissions).find((x) => String(x?.source ?? "").toUpperCase() === "AFFILIATE");
  const t: Obj = { ...(compra.origin ?? {}), ...(compra.tracking ?? {}) };
  const src = texto(t.source ?? t.src, 100);
  return {
    transacao, status, status_original: texto(c.event, 60), valor: num(compra.price?.value), comissao: num(minha?.value),
    moeda: texto(minha?.currency_value ?? compra.price?.currency_value, 3) ?? "BRL", src, gclid: null,
    produto_nome: texto(c.data?.product?.name), pistas: [src, texto(c.data?.product?.id), texto(t.source_sck ?? t.sck)],
    quando: data(compra.order_date ?? c.creation_date),
  };
}

// Tira do aviso guardado tudo que identifica alguém. Só passam campos sobre a transação.
const PERMITIDO = /^(trans_|product|commissions?$|type$|value$|percentage$|currency|meta$|src$|sck$|source|utm_|status|event$|version$|data$|purchase$|price$|full_price$|tracking$|origin$|transaction$|approved_date$|order_date$|id$|\d+$)/;
export function limpar(v: unknown, nivel = 0): unknown {
  if (nivel > 7) return null;
  if (Array.isArray(v)) return v.slice(0, 20).map((x) => limpar(x, nivel + 1));
  if (v && typeof v === "object") {
    return Object.fromEntries(Object.entries(v).slice(0, 80).map(([k, x]) => [
      k.slice(0, 60),
      PERMITIDO.test(k) ? limpar(x, nivel + 1) : "[removido]",
    ]));
  }
  return typeof v === "string" ? v.slice(0, 300) : v;
}

async function venda(plataforma: "braip" | "hotmart", req: Request, url: URL) {
  await exigir("chave_vendas", url.searchParams.get("k"));
  const c = await corpo(req, 100_000);
  const v = plataforma === "braip" ? lerBraip(c) : lerHotmart(c);
  const nome = plataforma === "braip" ? "Braip" : "Hotmart";
  await sql.begin(async (tx) => {
    await tx`insert into rastreio.avisos (plataforma, resultado, conteudo)
      values (${nome}, ${v ? v.status : "não reconhecido"}, ${tx.json(limpar(c) as never)})`;
    await tx`delete from rastreio.avisos where id <= (select max(id) - 500 from rastreio.avisos)`;
    if (!v) return;
    const produtos = await tx`select slug, apelidos from rastreio.produtos`;
    let produto: string | null = null;
    for (const p of v.pistas) {
      const achado = p && produtos.find((x) => x.slug === p || x.apelidos.includes(p));
      if (achado) { produto = achado.slug; break; }
    }
    await tx`
      insert into rastreio.vendas (plataforma, transacao, criada, produto, produto_nome, status, status_original, valor, comissao, moeda, src, gclid)
      values (${nome}, ${v.transacao}, ${v.quando ?? new Date()}, ${produto}, ${v.produto_nome}, ${v.status}, ${v.status_original},
              ${v.valor}, ${v.comissao}, ${v.moeda}, ${v.src}, ${v.gclid})
      on conflict (plataforma, transacao) do update set
        status = case
          -- um aviso atrasado de "pendente" não desfaz uma venda já resolvida
          when excluded.status = 'pendente' and rastreio.vendas.status <> 'pendente' then rastreio.vendas.status
          when excluded.status = 'aprovada' and rastreio.vendas.status = 'reembolsada' then rastreio.vendas.status
          else excluded.status end,
        status_original = excluded.status_original, atualizada = now(),
        valor = coalesce(excluded.valor, rastreio.vendas.valor),
        comissao = coalesce(excluded.comissao, rastreio.vendas.comissao),
        produto = coalesce(rastreio.vendas.produto, excluded.produto),
        src = coalesce(excluded.src, rastreio.vendas.src),
        gclid = coalesce(excluded.gclid, rastreio.vendas.gclid)`;
  });
  return json({ ok: true, reconhecido: !!v });
}

/* ---------- custos do Google Ads ---------- */

const DIA = /^\d{4}-\d{2}-\d{2}$/;

async function ads(req: Request) {
  await exigir("chave_ads", bearer(req));
  const c = await corpo(req, 8_000_000);
  if (!DIA.test(c.de) || !DIA.test(c.ate) || !Array.isArray(c.campanhas) || !Array.isArray(c.termos)) {
    throw new Erro(400, "Formato inválido");
  }
  const base = (r: Obj) => {
    if (!DIA.test(r.dia) || r.dia < c.de || r.dia > c.ate) throw new Erro(400, "Dia fora do período");
    return {
      dia: r.dia as string, campanha_id: String(r.id).slice(0, 30),
      impressoes: Math.round(num(r.impressoes) ?? 0), cliques: Math.round(num(r.cliques) ?? 0),
      custo: num(r.custo) ?? 0, conversoes: num(r.conversoes) ?? 0,
    };
  };
  const campanhas = (c.campanhas as Obj[]).map((r) => ({
    ...base(r), campanha: String(r.nome).slice(0, 200), situacao: String(r.situacao ?? "").slice(0, 30),
  }));
  // O mesmo termo pode vir em mais de uma linha (um por grupo de anúncios): soma antes de gravar.
  const soma = new Map<string, ReturnType<typeof base> & { termo: string }>();
  for (const r of c.termos as Obj[]) {
    const t = { ...base(r), termo: String(r.termo).slice(0, 200) };
    const k = `${t.dia}|${t.campanha_id}|${t.termo}`;
    const ja = soma.get(k);
    if (!ja) soma.set(k, t);
    else for (const m of ["impressoes", "cliques", "custo", "conversoes"] as const) ja[m] += t[m];
  }
  const termos = [...soma.values()];
  await sql.begin(async (tx) => {
    await tx`delete from rastreio.ads where dia between ${c.de} and ${c.ate}`;
    await tx`delete from rastreio.ads_termos where dia between ${c.de} and ${c.ate}`;
    for (let i = 0; i < campanhas.length; i += 1000) await tx`insert into rastreio.ads ${tx(campanhas.slice(i, i + 1000))}`;
    for (let i = 0; i < termos.length; i += 1000) await tx`insert into rastreio.ads_termos ${tx(termos.slice(i, i + 1000))}`;
    await tx`insert into rastreio.config values ('ultimo_ads', ${new Date().toISOString()})
      on conflict (chave) do update set valor = excluded.valor`;
  });
  return json({ ok: true, campanhas: campanhas.length, termos: termos.length });
}

/* ---------- painel ---------- */

async function resumo(c: Obj) {
  if (!DIA.test(c.de) || !DIA.test(c.ate) || c.de > c.ate) throw new Erro(400, "Período inválido");
  const { de, ate } = c;
  const [visitas, vendas, custos, termos, produtos, [estado]] = await Promise.all([
    sql`select to_char(criada at time zone 'America/Sao_Paulo', 'YYYY-MM-DD') dia, produto,
          count(*)::int visitas, count(*) filter (where do_google_ads)::int visitas_ads,
          count(clicou_em)::int cliques, count(*) filter (where dispositivo = 'celular')::int celular
        from rastreio.visitas
        where criada >= ${de}::date::timestamp at time zone 'America/Sao_Paulo'
          and criada < (${ate}::date + 1)::timestamp at time zone 'America/Sao_Paulo'
        group by 1, 2 order by 1`,
    sql`select id::int, plataforma, transacao, to_char(criada at time zone 'America/Sao_Paulo', 'YYYY-MM-DD') dia,
          to_char(criada at time zone 'America/Sao_Paulo', 'HH24:MI') hora, produto, produto_nome, status,
          valor::float, comissao::float, moeda, gclid is not null do_anuncio
        from rastreio.vendas
        where criada >= ${de}::date::timestamp at time zone 'America/Sao_Paulo'
          and criada < (${ate}::date + 1)::timestamp at time zone 'America/Sao_Paulo'
        order by criada desc limit 2000`,
    sql`select dia::text, campanha_id, campanha, situacao, impressoes, cliques, custo::float, conversoes::float
        from rastreio.ads where dia between ${de} and ${ate} order by dia`,
    sql`select campanha_id, termo, sum(impressoes)::int impressoes, sum(cliques)::int cliques,
          sum(custo)::float custo, sum(conversoes)::float conversoes
        from rastreio.ads_termos where dia between ${de} and ${ate}
        group by 1, 2 order by sum(custo) desc, sum(impressoes) desc limit 500`,
    sql`select slug, nome, plataforma, apelidos, campanhas, ativo from rastreio.produtos order by criado, nome`,
    sql`select (select valor from rastreio.config where chave = 'ultimo_ads') ads,
          (select max(greatest(criada, clicou_em)) from rastreio.visitas) visita,
          (select max(recebido) from rastreio.avisos where plataforma = 'Braip') braip,
          (select max(recebido) from rastreio.avisos where plataforma = 'Hotmart') hotmart`,
  ]);
  return { visitas, vendas, custos, termos, produtos, estado };
}

async function salvarVenda(c: Obj) {
  const comissao = num(c.comissao);
  if (!DIA.test(c.dia) || comissao === null || comissao < 0 || comissao > 1e6) throw new Erro(400, "Confira a data e a comissão");
  const [p] = await sql`select nome, plataforma from rastreio.produtos where slug = ${texto(c.produto, 60) ?? ""}`;
  if (!p) throw new Erro(400, "Escolha o produto");
  await sql`insert into rastreio.vendas (plataforma, transacao, criada, produto, produto_nome, status, status_original, comissao)
    values ('Manual', ${crypto.randomUUID()}, (${c.dia}::date + time '12:00') at time zone 'America/Sao_Paulo', ${c.produto}, ${p.nome},
            'aprovada', 'Lançada à mão', ${comissao})`;
}

async function salvarProduto(c: Obj) {
  const slug = texto(c.slug, 60) ?? "", nome = texto(c.nome, 100);
  if (!/^[a-z0-9-]{2,60}$/.test(slug) || !nome) throw new Erro(400, "Confira o nome e o endereço da página");
  const codigos = (v: unknown) => String(v ?? "").split(/[\s,;]+/).filter(Boolean).slice(0, 20).map((x) => x.slice(0, 100));
  const linha = { slug, nome, plataforma: texto(c.plataforma, 40) ?? "", apelidos: codigos(c.apelidos), campanhas: codigos(c.campanhas), ativo: c.ativo !== false };
  await sql`insert into rastreio.produtos ${sql(linha)} on conflict (slug) do update set
    nome = excluded.nome, plataforma = excluded.plataforma, apelidos = excluded.apelidos, campanhas = excluded.campanhas, ativo = excluded.ativo`;
}

async function painel(req: Request) {
  await exigir("hash_painel", bearer(req), true);
  const c = await corpo(req, 10_000);
  switch (c.acao) {
    case "resumo": return json(await resumo(c));
    case "chaves": return json({ vendas: await config("chave_vendas"), ads: await config("chave_ads") });
    case "salvar_venda": await salvarVenda(c); return json({ ok: true });
    case "excluir_venda":
      // Só apaga as lançadas à mão; as que vieram da plataforma são o registro dela.
      await sql`delete from rastreio.vendas where id = ${num(c.id) ?? 0} and plataforma = 'Manual'`;
      return json({ ok: true });
    case "salvar_produto": await salvarProduto(c); return json({ ok: true });
  }
  throw new Erro(400, "Ação desconhecida");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  const url = new URL(req.url);
  const rota = url.pathname.replace(/^\/(functions\/v1\/)?rastreio/, "").replace(/\/$/, "");
  try {
    if (req.method !== "POST") throw new Erro(405, "Use POST");
    if (rota === "/evento") return await evento(req);
    if (rota === "/venda/braip") return await venda("braip", req, url);
    if (rota === "/venda/hotmart") return await venda("hotmart", req, url);
    if (rota === "/ads") return await ads(req);
    if (rota === "/painel") return await painel(req);
    throw new Erro(404, "Rota não encontrada");
  } catch (e) {
    if (e instanceof Erro) return json({ erro: e.message }, e.status);
    console.error(rota, e);
    return json({ erro: "Erro interno" }, 500);
  }
});

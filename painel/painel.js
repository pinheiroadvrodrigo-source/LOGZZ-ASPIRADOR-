(() => {
"use strict";
const API = "https://olvvrkhrxkbwnfgbgesc.supabase.co/functions/v1/rastreio";
const $ = (id) => document.getElementById(id);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const guarda = {
  ler(k) { try { return localStorage.getItem(k); } catch { return null; } },
  por(k, v) { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* navegação privada */ } },
};
const icone = (d) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const I = {
  painel: '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
  campanhas: '<path d="M3 11v3l14 5V6L3 11zM7 15v4h4v-2.6M20.5 10.5v4"/>',
  termos: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  vendas: '<circle cx="12" cy="12" r="9"/><path d="m8.5 12 2.5 2.5 4.5-5"/>',
  produtos: '<path d="m12 3 8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9"/>',
  integracoes: '<path d="M10 14a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.700-5.700l-1 1M14 10a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.700 5.700l1-1"/>',
  olho: '<path d="M2 12s3.600-6.500 10-6.500S22 12 22 12s-3.600 6.500-10 6.500S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  clique: '<path d="m10 10 4 10 2-4.200 4.200-1.800zM9 3v3M3 9h3M4.800 4.800l2 2M13.200 4.800l-2 2M4.800 13.200l2-2"/>',
  dinheiro: '<circle cx="12" cy="12" r="9"/><path d="M15 9c-.5-1-1.600-1.500-3-1.500-1.700 0-3 .8-3 2.200 0 3 6 1.600 6 4.600 0 1.400-1.300 2.200-3 2.200-1.400 0-2.500-.5-3-1.500M12 5.800v12.400"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>', x: '<path d="m6 6 12 12M18 6 6 18"/>',
  atualizar: '<path d="M4 4v5h5M4.600 9a8 8 0 1 1-.6 4"/>',
  barras: '<path d="M5 20v-6M10 20V9M15 20v-8M20 20V5"/>',
};
const MENU = [
  ["Visão geral", [["resumo", "Resumo", I.painel], ["campanhas", "Campanhas", I.campanhas], ["termos", "Termos de pesquisa", I.termos], ["vendas", "Vendas", I.vendas]]],
  ["Ajustes", [["produtos", "Produtos", I.produtos], ["integracoes", "Integrações", I.integracoes]]],
];
const TITULOS = Object.fromEntries(MENU.flatMap(([, l]) => l.map(([id, nome]) => [id, nome])));

/* ---------- formatos e datas (sempre horário de Brasília) ---------- */
const inteiro = new Intl.NumberFormat("pt-BR");
const reais = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const brl = (v) => v === null ? "–" : reais.format(v);
const pct = (a, b) => b ? (100 * a / b).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + "%" : "–";
const hojeBR = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
const somaDias = (dia, n) => { const d = new Date(dia + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const curto = (dia) => dia.slice(8) + "/" + dia.slice(5, 7);
const longo = (dia) => curto(dia) + "/" + dia.slice(0, 4);
const momento = (iso) => iso ? new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : null;
const soma = (l, f) => l.reduce((t, x) => t + (f(x) || 0), 0);
const plural = (n, um, varios) => `${inteiro.format(n)} ${n === 1 ? um : varios}`;

/* ---------- estado ---------- */
let senha = guarda.ler("painel_senha");
let demo = false, dados = null, pedido = 0;
const PERIODOS = [["hoje", "Hoje"], ["ontem", "Ontem"], ["7", "Últimos 7 dias"], ["30", "Últimos 30 dias"], ["livre", "Personalizado"]];
const filtro = { periodo: "7", de: "", ate: "", produto: "", campanha: "" };

function intervalo() {
  const hoje = hojeBR();
  if (filtro.periodo === "hoje") return [hoje, hoje];
  if (filtro.periodo === "ontem") return [somaDias(hoje, -1), somaDias(hoje, -1)];
  if (filtro.periodo === "livre") return [filtro.de, filtro.ate];
  return [somaDias(hoje, 1 - Number(filtro.periodo)), hoje];
}

async function api(acao, extra = {}, comSenha = senha) {
  let r;
  try {
    r = await fetch(API + "/painel", { method: "POST", headers: { Authorization: "Bearer " + comSenha, "Content-Type": "application/json" }, body: JSON.stringify({ acao, ...extra }) });
  } catch { throw new Error("Não consegui falar com o servidor. Confira a internet e tente de novo."); }
  const c = await r.json().catch(() => ({}));
  if (r.status === 401) { const e = new Error("Senha incorreta."); e.senha = true; throw e; }
  if (!r.ok) throw new Error(c.erro || "O servidor respondeu com erro.");
  return c;
}

async function carregar() {
  const [de, ate] = intervalo();
  if (!de || !ate || de > ate) { $("erro").textContent = "Escolha uma data inicial antes da final."; return; }
  const n = ++pedido;
  $("erro").textContent = "";
  $("tela").classList.add("carregando");
  try {
    const novo = demo ? dadosDemo(de, ate) : await api("resumo", { de, ate });
    if (n !== pedido) return;
    dados = novo;
    preencherFiltros();
    desenhar();
  } catch (e) {
    if (n !== pedido) return;
    if (e.senha) return pedirSenha("A senha mudou. Entre de novo.");
    $("erro").textContent = e.message;
  } finally { if (n === pedido) $("tela").classList.remove("carregando"); }
}

/* ---------- cruzamento de campanha com produto ---------- */
const produtoDaCampanha = (id, nome) =>
  (dados.produtos.find((p) => p.campanhas.includes(id)) ||
   dados.produtos.find((p) => nome && nome.toLowerCase().includes(p.nome.toLowerCase())))?.slug ?? null;
const nomeProduto = (slug) => dados.produtos.find((p) => p.slug === slug)?.nome ?? null;

/* Campanhas do período, com os números do Google. A linha mais recente dá o nome e a situação. */
function campanhas() {
  const m = new Map();
  for (const c of dados.custos) {
    const x = m.get(c.campanha_id) ?? { id: c.campanha_id, impressoes: 0, cliques: 0, custo: 0 };
    x.nome = c.campanha; x.situacao = c.situacao;
    x.impressoes += c.impressoes; x.cliques += c.cliques; x.custo += c.custo;
    m.set(c.campanha_id, x);
  }
  return [...m.values()].map((c) => ({ ...c, produto: produtoDaCampanha(c.id, c.nome) })).sort((a, b) => b.custo - a.custo);
}

/* Visitas e vendas são ligadas à campanha pelo produto; por isso filtrar uma campanha filtra o produto dela. */
function recorte() {
  const camp = filtro.campanha ? campanhas().find((c) => c.id === filtro.campanha) : null;
  const produto = camp ? camp.produto : filtro.produto;
  const doProduto = (x) => camp ? x.produto === produto : !produto || x.produto === produto;
  return {
    visitas: dados.visitas.filter(doProduto),
    vendas: dados.vendas.filter(doProduto),
    custos: dados.custos.filter((c) => camp ? c.campanha_id === camp.id : !produto || produtoDaCampanha(c.campanha_id, c.campanha) === produto),
    termos: dados.termos.filter((t) => camp ? t.campanha_id === camp.id : !produto || produtoDaCampanha(t.campanha_id, nomeCampanha(t.campanha_id)) === produto),
  };
}
const nomeCampanha = (id) => dados.custos.findLast?.((c) => c.campanha_id === id)?.campanha ?? dados.custos.find((c) => c.campanha_id === id)?.campanha ?? "";
const aprovadas = (l) => l.filter((v) => v.status === "aprovada");
const comissao = (l) => soma(l.filter((v) => v.moeda === "BRL"), (v) => v.comissao);

function preencherFiltros() {
  const op = (v, t, sel) => `<option value="${esc(v)}"${v === sel ? " selected" : ""}>${esc(t)}</option>`;
  const cs = campanhas().filter((c) => !filtro.produto || c.produto === filtro.produto);
  if (!cs.some((c) => c.id === filtro.campanha)) filtro.campanha = "";
  $("f-produto").innerHTML = op("", "Todos", filtro.produto) + dados.produtos.map((p) => op(p.slug, p.nome, filtro.produto)).join("");
  $("f-campanha").innerHTML = op("", "Todas", filtro.campanha) + cs.map((c) => op(c.id, c.nome, filtro.campanha)).join("");
}

/* ---------- telas ---------- */
const vazio = (t, p) => `<div class="cartao vazio"><b>${t}</b>${p}</div>`;
const numero = (ic, titulo, valor, nota, classe = "") => `<div class="cartao"><h3>${icone(ic)}${titulo}</h3><b class="${classe}">${valor}</b><p>${nota}</p></div>`;

function telaResumo() {
  const r = recorte(), [de, ate] = intervalo();
  const visitas = soma(r.visitas, (v) => v.visitas), pagas = soma(r.visitas, (v) => v.visitas_ads), saida = soma(r.visitas, (v) => v.cliques);
  const gasto = soma(r.custos, (c) => c.custo), cliquesAds = soma(r.custos, (c) => c.cliques), impr = soma(r.custos, (c) => c.impressoes);
  const ok = aprovadas(r.vendas), pend = r.vendas.filter((v) => v.status === "pendente");
  const ganho = comissao(ok), lucro = ganho - gasto;
  const semAds = !demo && !dados.estado.ads;
  const fora = ok.filter((v) => v.moeda !== "BRL").length;
  const semValor = ok.filter((v) => v.comissao === null).length;
  const avisoVenda = [fora && `${plural(fora, "venda", "vendas")} em outra moeda fora da conta`, semValor && `${plural(semValor, "venda", "vendas")} sem comissão informada`].filter(Boolean).join(" · ");
  $("tela").innerHTML = `
    <div class="topo"><h2>Indicadores</h2><span class="ajuda">${longo(de)}${de === ate ? "" : " a " + longo(ate)}, horário de Brasília</span></div>
    ${semAds ? `<p class="ajuda atencao">O gasto ainda não chega do Google Ads. <a href="#integracoes" style="color:inherit">Ligar agora</a></p>` : ""}
    <div class="numeros">
      ${numero(I.olho, "Visitas", inteiro.format(visitas), `${inteiro.format(pagas)} do Google Ads`)}
      ${numero(I.clique, "Cliques de saída", inteiro.format(saida), `${pct(saida, visitas)} das visitas foram para a oferta`)}
      ${numero(I.vendas, "Vendas confirmadas", inteiro.format(ok.length), pend.length ? `mais ${plural(pend.length, "pendente", "pendentes")}` : `${pct(ok.length, saida)} dos cliques de saída`)}
      ${numero(I.dinheiro, "Comissão", brl(ganho), avisoVenda || "das vendas confirmadas")}
      ${numero(I.campanhas, "Gasto no Google", semAds ? "–" : brl(gasto), semAds ? "aguardando ligação" : `${plural(cliquesAds, "clique", "cliques")}, ${plural(impr, "impressão", "impressões")}`)}
      ${numero(I.barras, "Lucro", semAds ? "–" : brl(lucro), semAds ? "aguardando ligação" : "comissão menos gasto", semAds ? "" : lucro > 0 ? "bom" : lucro < 0 ? "ruim" : "")}
      ${numero(I.clique, "Custo por clique", semAds || !cliquesAds ? "–" : brl(gasto / cliquesAds), `CTR do anúncio: ${pct(cliquesAds, impr)}`)}
      ${numero(I.dinheiro, "Custo por venda", semAds || !ok.length ? "–" : brl(gasto / ok.length), ok.length ? `comissão média ${brl(ganho / ok.length)}` : "nenhuma venda no período")}
    </div>
    <div class="graficos" id="graficos"></div>`;
  const dias = []; for (let d = de; d <= ate && dias.length < 400; d = somaDias(d, 1)) dias.push(d);
  if (dias.length < 2) return;
  const porDia = (l, f) => { const m = {}; l.forEach((x) => m[x.dia] = (m[x.dia] || 0) + (f(x) || 0)); return dias.map((d) => m[d] || 0); };
  grafico("Visitas e cliques por dia", dias, [
    { nome: "Visitas", cor: "var(--s1)", v: porDia(r.visitas, (v) => v.visitas) },
    { nome: "Cliques de saída", cor: "var(--s2)", v: porDia(r.visitas, (v) => v.cliques) }], (n) => inteiro.format(n));
  grafico("Gasto e comissão por dia", dias, [
    { nome: "Gasto", cor: "var(--s2)", v: porDia(r.custos, (c) => c.custo) },
    { nome: "Comissão", cor: "var(--s3)", v: porDia(ok.filter((v) => v.moeda === "BRL"), (v) => v.comissao) }], brl);
}

function grafico(titulo, dias, series, fmt) {
  const cx = document.createElement("div");
  cx.className = "cartao grafico";
  cx.innerHTML = `<h3>${titulo}</h3><div class="legenda">${series.map((s) => `<span><i style="background:${s.cor}"></i>${s.nome}</span>`).join("")}</div><div class="plot"><svg role="img" aria-label="${titulo}"></svg><div class="dica" hidden></div></div>`;
  $("graficos").append(cx);
  const svg = cx.querySelector("svg"), dica = cx.querySelector(".dica");
  const bruto = Math.max(...series.flatMap((s) => s.v), 1), p10 = 10 ** Math.floor(Math.log10(bruto));
  let max = [1, 2, 4, 5, 10].map((k) => k * p10).find((k) => k >= bruto);
  if (max < 2) max = 2;
  const A = 200, t = 10, b = 24, e = 8 + 7.5 * Math.max(...[max, max / 2].map((n) => inteiro.format(n).length)), dir = 10;
  let L = 0; const x = (i) => e + (L - e - dir) * i / (dias.length - 1), y = (v) => t + (A - t - b) * (1 - v / max);
  const desenha = () => {
    L = svg.clientWidth; if (!L) return;
    svg.setAttribute("viewBox", `0 0 ${L} ${A}`);
    const passo = Math.max(1, Math.ceil(dias.length / Math.max(2, Math.floor((L - e) / 62))));
    svg.innerHTML = [0, max / 2, max].map((v) => `<line x1="${e}" x2="${L - dir}" y1="${y(v)}" y2="${y(v)}" stroke="var(--linha)"/><text x="${e - 6}" y="${y(v) + 4}" text-anchor="end">${inteiro.format(v)}</text>`).join("") +
      dias.map((d, i) => (dias.length - 1 - i) % passo ? "" : `<text x="${x(i)}" y="${A - 6}" text-anchor="${i === dias.length - 1 ? "end" : "middle"}">${curto(d)}</text>`).join("") +
      series.map((s) => `<polyline fill="none" stroke="${s.cor}" stroke-width="2" stroke-linejoin="round" points="${s.v.map((v, i) => `${x(i)},${y(v)}`).join(" ")}"/>`).join("") +
      `<g class="mira" visibility="hidden"><line y1="${t}" y2="${A - b}" stroke="var(--tinta2)"/>${series.map((s) => `<circle r="4.5" fill="${s.cor}" stroke="var(--cartao)" stroke-width="2"/>`).join("")}</g>`;
  };
  new ResizeObserver(desenha).observe(svg);
  desenha();
  const mover = (ev) => {
    const i = Math.min(dias.length - 1, Math.max(0, Math.round((ev.clientX - svg.getBoundingClientRect().left - e) / (L - e - dir) * (dias.length - 1))));
    const g = svg.querySelector(".mira"); if (!g) return;
    g.setAttribute("visibility", "visible");
    g.firstChild.setAttribute("x1", x(i)); g.firstChild.setAttribute("x2", x(i));
    g.querySelectorAll("circle").forEach((c, k) => { c.setAttribute("cx", x(i)); c.setAttribute("cy", y(series[k].v[i])); });
    dica.hidden = false;
    dica.innerHTML = `<b>${longo(dias[i])}</b>` + series.map((s) => `<br>${s.nome}: ${fmt(s.v[i])}`).join("");
    dica.style.left = Math.min(L - dica.offsetWidth, Math.max(0, x(i) > L / 2 ? x(i) - dica.offsetWidth - 12 : x(i) + 12)) + "px";
  };
  svg.addEventListener("pointermove", mover); svg.addEventListener("pointerdown", mover);
  svg.addEventListener("pointerleave", () => { dica.hidden = true; svg.querySelector(".mira")?.setAttribute("visibility", "hidden"); });
}

const SITUACAO = { ENABLED: "Ativa", PAUSED: "Pausada", REMOVED: "Removida" };
/* Regra combinada com o Rodrigo: olhar os termos com 50 cliques e pensar em pausar com 75 sem venda. */
function leitura(cliques, vendas, lucro) {
  if (vendas) return lucro >= 0 ? ["bom", "Dando lucro"] : ["atencao", "Vende, mas gasta mais do que ganha"];
  if (cliques < 50) return ["", `Cedo para julgar: ${cliques} de 50 cliques`];
  if (cliques < 75) return ["atencao", "Sem venda: revise os termos de pesquisa"];
  return ["ruim", `${cliques} cliques sem venda: considere pausar`];
}

function telaCampanhas() {
  const r = recorte(), ids = new Set(r.custos.map((c) => c.campanha_id));
  const cs = campanhas().filter((c) => ids.has(c.id));
  if (!cs.length) {
    $("tela").innerHTML = vazio("Nenhuma campanha neste período", dados.estado.ads ? "Escolha um período maior." : `Falta ligar o Google Ads em <a href="#integracoes" style="color:inherit">Integrações</a>.`);
    return;
  }
  $("tela").innerHTML = `<p class="ajuda">Visitas e vendas entram na campanha pelo produto. A leitura considera só o período escolhido.</p><div class="lista">` + cs.map((c) => {
    const vis = dados.visitas.filter((v) => v.produto === c.produto), ok = aprovadas(dados.vendas.filter((v) => c.produto && v.produto === c.produto));
    const ganho = comissao(ok), lucro = ganho - c.custo, [cor, frase] = leitura(c.cliques, ok.length, lucro);
    const d = [["Gasto", brl(c.custo)], ["Impressões", inteiro.format(c.impressoes)], ["Cliques", inteiro.format(c.cliques)], ["CTR", pct(c.cliques, c.impressoes)],
      ["CPC", c.cliques ? brl(c.custo / c.cliques) : "–"], ["Visitas pagas", c.produto ? inteiro.format(soma(vis, (v) => v.visitas_ads)) : "–"], ["Cliques de saída", c.produto ? inteiro.format(soma(vis, (v) => v.cliques)) : "–"],
      ["Vendas", inteiro.format(ok.length)], ["Comissão", brl(ganho)], ["Lucro", `<span class="${lucro > 0 ? "bom" : lucro < 0 ? "ruim" : ""}">${brl(lucro)}</span>`]];
    return `<article class="cartao item"><div class="nome"><h3>${esc(c.nome)}</h3><span class="ajuda">${SITUACAO[c.situacao] ?? ""}</span></div>
      <p class="${cor || "ajuda"}">${frase}</p>
      ${c.produto ? "" : `<p class="ajuda">Sem produto ligado. Coloque o número ${esc(c.id)} em <a href="#produtos" style="color:inherit">Produtos</a>.</p>`}
      <dl>${d.map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join("")}</dl></article>`;
  }).join("") + `</div>`;
}

function telaTermos() {
  const { termos } = recorte();
  if (!termos.length) {
    $("tela").innerHTML = vazio("Nenhum termo neste período", dados.estado.ads ? "O Google esconde termos com poucas buscas e pode levar um dia para mostrar os novos." : `Falta ligar o Google Ads em <a href="#integracoes" style="color:inherit">Integrações</a>.`);
    return;
  }
  $("tela").innerHTML = `<p class="ajuda">O que as pessoas digitaram, do mais caro para o mais barato. O Google não mostra todos os termos, então a soma fica abaixo do gasto total.</p>
    <div class="cartao rolar"><table><thead><tr><th>Termo</th><th>Custo</th><th>Cliques</th><th>Impr.</th><th>CPC</th><th>Conv.</th></tr></thead><tbody>${termos.map((t) =>
    `<tr><td>${esc(t.termo)}</td><td>${brl(t.custo)}</td><td>${inteiro.format(t.cliques)}</td><td>${inteiro.format(t.impressoes)}</td><td>${t.cliques ? brl(t.custo / t.cliques) : "–"}</td><td>${inteiro.format(t.conversoes)}</td></tr>`).join("")}</tbody></table></div>`;
}

const STATUS = { aprovada: ["bom", "Confirmada"], pendente: ["atencao", "Pendente"], cancelada: ["", "Cancelada"], reembolsada: ["ruim", "Reembolsada"] };
function telaVendas() {
  const { vendas } = recorte();
  $("tela").innerHTML = `
    <form class="cartao form" id="nova-venda"><h2 class="larga">Lançar venda à mão</h2><p class="ajuda larga">Use para plataformas que não avisam o painel sozinhas.</p>
      <div><label for="v-produto">Produto</label><select id="v-produto" required>${dados.produtos.map((p) => `<option value="${esc(p.slug)}">${esc(p.nome)}</option>`).join("")}</select></div>
      <div><label for="v-dia">Data</label><input id="v-dia" type="date" required value="${hojeBR()}" max="${hojeBR()}"></div>
      <div><label for="v-comissao">Sua comissão em reais</label><input id="v-comissao" inputmode="decimal" placeholder="78,50" required></div>
      <button class="principal">Lançar venda</button><p class="erro larga" role="alert"></p></form>
    ${vendas.length ? `<div class="cartao rolar"><table><thead><tr><th>Produto</th><th>Comissão</th><th>Situação</th><th>Data</th><th>Origem</th><th></th></tr></thead><tbody>${vendas.map((v) =>
      `<tr><td>${esc(nomeProduto(v.produto) ?? v.produto_nome ?? "Não identificado")}</td><td>${v.comissao === null ? "–" : v.moeda === "BRL" ? brl(v.comissao) : esc(v.moeda) + " " + v.comissao.toLocaleString("pt-BR")}</td><td class="${STATUS[v.status][0]}">${STATUS[v.status][1]}</td><td>${curto(v.dia)} ${esc(v.hora)}</td><td>${esc(v.plataforma)}${v.do_anuncio ? ", anúncio" : ""}</td><td>${v.plataforma === "Manual" ? `<button class="secundario" data-excluir="${v.id}">Excluir</button>` : ""}</td></tr>`).join("")}</tbody></table></div>`
      : vazio("Nenhuma venda neste período", "Quando a Braip ou a Hotmart avisarem uma venda, ela aparece aqui.")}`;
  enviarCom($("nova-venda"), () => {
    const bruto = $("v-comissao").value.trim().replace(/^R\$\s*/, "");
    const valor = bruto.includes(",") ? bruto.replace(/\./g, "").replace(",", ".") : bruto;
    if (!/^\d+(\.\d{1,2})?$/.test(valor)) throw new Error("Escreva a comissão assim: 78,50");
    return api("salvar_venda", { produto: $("v-produto").value, dia: $("v-dia").value, comissao: valor });
  });
  $("tela").querySelectorAll("[data-excluir]").forEach((b) => b.onclick = async () => {
    if (b.dataset.certeza !== "1") { b.dataset.certeza = "1"; b.textContent = "Confirmar exclusão"; return; }
    if (demo) return void ($("erro").textContent = "Saia da demonstração para excluir.");
    b.disabled = true;
    try { await api("excluir_venda", { id: Number(b.dataset.excluir) }); carregar(); } catch (e) { $("erro").textContent = e.message; b.disabled = false; }
  });
}

function enviarCom(form, fn) {
  form.onsubmit = async (ev) => {
    ev.preventDefault();
    const erro = form.querySelector(".erro"), bt = form.querySelector("button.principal");
    erro.textContent = "";
    if (demo) { erro.textContent = "Saia da demonstração para salvar."; return; }
    bt.disabled = true;
    try { await fn(); await carregar(); } catch (e) { erro.textContent = e.message; } finally { bt.disabled = false; }
  };
}

function telaProdutos(editar) {
  const p = dados.produtos.find((x) => x.slug === editar);
  $("tela").innerHTML = `
    <div class="lista">${dados.produtos.map((x) => `<article class="cartao item"><div class="nome"><h3>${esc(x.nome)}</h3><span class="ajuda">${esc(x.plataforma)}${x.ativo ? "" : " · inativo"}</span></div>
      <p class="ajuda">Página: /${esc(x.slug)}/ · Campanha: ${esc(x.campanhas.join(", ") || "pelo nome")}</p><div><button class="secundario" data-editar="${esc(x.slug)}">Editar</button></div></article>`).join("")}</div>
    <form class="cartao form" id="form-produto"><h2 class="larga">${p ? "Editar " + esc(p.nome) : "Novo produto"}</h2>
      <div><label for="p-nome">Nome</label><input id="p-nome" required value="${esc(p?.nome)}"></div>
      <div><label for="p-slug">Endereço da página</label><input id="p-slug" required pattern="[a-z0-9\\-]{2,60}" placeholder="nome-do-produto" autocapitalize="none" value="${esc(p?.slug)}"${p ? " readonly" : ""}></div>
      <div><label for="p-plat">Plataforma</label><input id="p-plat" value="${esc(p?.plataforma)}"></div>
      <div><label for="p-camp">Número da campanha no Google Ads</label><input id="p-camp" value="${esc(p?.campanhas.join(", "))}"></div>
      <div class="larga"><label for="p-apel">Códigos que chegam na venda (src, código do produto)</label><input id="p-apel" autocapitalize="none" value="${esc(p?.apelidos.join(", "))}"></div>
      <label class="marcar larga"><input type="checkbox" id="p-ativo"${p && !p.ativo ? "" : " checked"}> Produto ativo</label>
      <div class="botoes larga"><button class="principal">Salvar produto</button>${p ? `<button type="button" class="secundario" id="cancelar">Cancelar</button>` : ""}</div><p class="erro larga" role="alert"></p>
      <p class="ajuda larga">A página nova também precisa da linha de medição, que o Claude coloca ao criar a presell.</p></form>`;
  $("tela").querySelectorAll("[data-editar]").forEach((b) => b.onclick = () => { telaProdutos(b.dataset.editar); $("form-produto").scrollIntoView({ block: "center" }); $("p-nome").focus(); });
  if (p) $("cancelar").onclick = () => telaProdutos();
  enviarCom($("form-produto"), () => api("salvar_produto", { slug: $("p-slug").value.trim(), nome: $("p-nome").value, plataforma: $("p-plat").value, campanhas: $("p-camp").value, apelidos: $("p-apel").value, ativo: $("p-ativo").checked }));
}

const scriptAds = (chave) => `/* Manda ao painel os números das campanhas dos últimos 30 dias.
   Só lê a conta: não altera campanha, lance nem orçamento. */
var ENDERECO = "${API}/ads";
var CHAVE = "${chave}";

function main() {
  var fuso = AdsApp.currentAccount().getTimeZone();
  var dia = function (n) {
    return Utilities.formatDate(new Date(Date.now() - n * 86400000), fuso, "yyyy-MM-dd");
  };
  var de = dia(29), ate = dia(0);
  var periodo = " WHERE segments.date BETWEEN '" + de + "' AND '" + ate + "' AND metrics.impressions > 0";
  var medidas = "segments.date, campaign.id, metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions";

  function ler(consulta, extra) {
    var saida = [], linhas = AdsApp.search(consulta);
    while (linhas.hasNext()) {
      var l = linhas.next(), m = l.metrics;
      var o = {
        dia: l.segments.date, id: String(l.campaign.id),
        impressoes: Number(m.impressions || 0), cliques: Number(m.clicks || 0),
        custo: Number(m.costMicros || 0) / 1e6, conversoes: Number(m.conversions || 0)
      };
      extra(o, l);
      saida.push(o);
    }
    return saida;
  }

  var campanhas = ler("SELECT campaign.name, campaign.status, " + medidas + " FROM campaign" + periodo,
    function (o, l) { o.nome = l.campaign.name; o.situacao = l.campaign.status; });
  var termos = ler("SELECT search_term_view.search_term, " + medidas + " FROM search_term_view" + periodo,
    function (o, l) { o.termo = l.searchTermView.searchTerm; });

  var r = UrlFetchApp.fetch(ENDERECO, {
    method: "post", contentType: "application/json",
    headers: { Authorization: "Bearer " + CHAVE },
    payload: JSON.stringify({ de: de, ate: ate, campanhas: campanhas, termos: termos })
  });
  Logger.log("Painel atualizado: " + r.getContentText());
}
`;

async function telaIntegracoes() {
  const e = dados.estado, sit = (t) => t ? `<span class="bom">Último dado em ${momento(t)}</span>` : `<span class="atencao">Ainda não recebeu nada</span>`;
  const tela = $("tela");
  tela.innerHTML = `<p class="ajuda">Carregando...</p>`;
  let k;
  try { k = demo ? { vendas: "demonstracao", ads: "demonstracao" } : await api("chaves"); }
  catch (er) { tela.innerHTML = ""; $("erro").textContent = er.message; return; }
  if (rota() !== "integracoes") return;
  const url = (p) => `${API}/venda/${p}?k=${k.vendas}`;
  const campo = (id, v) => `<div class="chave"><input id="${id}" readonly value="${esc(v)}" aria-label="Endereço"><button class="secundario" data-copiar="${id}">Copiar</button></div>`;
  tela.innerHTML = `
    <section class="cartao item"><div class="nome"><h2>Suas páginas</h2>${sit(e.visita)}</div><p class="ajuda">Visitas e cliques de saída chegam sozinhos.</p>
      <label class="marcar"><input type="checkbox" id="ignorar"${guarda.ler("painel_ignorar") === "1" ? " checked" : ""}> Não contar as minhas visitas neste aparelho</label></section>
    <section class="cartao item"><div class="nome"><h2>Google Ads</h2>${sit(e.ads)}</div>
      <ol class="passos"><li>No computador, abra o Google Ads e vá em Ferramentas, Ações em massa, Scripts.</li><li>Clique no botão de mais, apague o que aparecer e cole o código abaixo.</li><li>Clique em Autorizar e depois em Executar.</li><li>De volta à lista de scripts, mude a frequência para "A cada hora".</li></ol>
      <textarea id="codigo" rows="7" readonly aria-label="Código do script">${esc(scriptAds(k.ads))}</textarea><div><button class="principal" data-copiar="codigo">Copiar código</button></div></section>
    <section class="cartao item"><div class="nome"><h2>Braip</h2>${sit(e.braip)}</div>
      <ol class="passos"><li>Na Braip, abra Ferramentas, Postback, Configurações e clique em Nova configuração.</li><li>Cole o endereço abaixo como URL de retorno e deixe o método em POST.</li><li>Marque todos os produtos e todos os eventos, e salve.</li></ol>${campo("url-braip", url("braip"))}</section>
    <section class="cartao item"><div class="nome"><h2>Hotmart</h2>${sit(e.hotmart)}</div>
      <ol class="passos"><li>Na Hotmart, abra Ferramentas e procure Webhook.</li><li>Crie uma configuração com o endereço abaixo, versão 2.0.0 e todos os eventos de compra.</li><li>Se a sua conta de afiliado não mostrar o Webhook, lance as vendas à mão em Vendas.</li></ol>${campo("url-hotmart", url("hotmart"))}</section>
    <section class="cartao item"><h2>Demonstração</h2><p class="ajuda">Mostra o painel cheio de números inventados, só para conhecer. Nada é salvo.</p><div><button class="secundario" id="ver-demo">${demo ? "Voltar aos números reais" : "Ver demonstração"}</button></div></section>`;
  $("ignorar").onchange = (ev) => guarda.por("painel_ignorar", ev.target.checked ? "1" : "0");
  $("ver-demo").onclick = () => trocarDemo(!demo);
  tela.querySelectorAll("[data-copiar]").forEach((b) => b.onclick = async () => {
    const c = $(b.dataset.copiar), antes = b.textContent;
    try { await navigator.clipboard.writeText(c.value); b.textContent = "Copiado"; } catch { c.select(); b.textContent = "Selecionado, copie"; }
    setTimeout(() => b.textContent = antes, 2000);
  });
}

/* ---------- demonstração ---------- */
function dadosDemo(de, ate) {
  let s = 7; const ac = () => (s = s * 16807 % 2147483647) / 2147483647;
  const produtos = [["produto-a", "Produto A", "Braip", "1"], ["produto-b", "Produto B", "Hotmart", "2"]].map(([slug, nome, plataforma, id]) => ({ slug, nome, plataforma, apelidos: [], campanhas: [id], ativo: true }));
  const visitas = [], custos = [], vendas = [], termos = [];
  let d = de, id = 1;
  for (let n = 0; d <= ate && n < 400; n++, d = somaDias(d, 1)) for (const [i, p] of produtos.entries()) {
    const cl = Math.round(6 + ac() * 10), vis = Math.round(cl * .9), sai = Math.round(vis * (.3 + ac() * .3));
    custos.push({ dia: d, campanha_id: p.campanhas[0], campanha: p.nome + " - Pesquisa - Marca", situacao: i ? "PAUSED" : "ENABLED", impressoes: cl * 8, cliques: cl, custo: cl * (1.200 + ac()), conversoes: 0 });
    visitas.push({ dia: d, produto: p.slug, visitas: vis + 2, visitas_ads: vis, cliques: sai, celular: vis });
    if (!i && ac() > .55) vendas.push({ id: id++, plataforma: p.plataforma, dia: d, hora: "14:20", produto: p.slug, status: ac() > .25 ? "aprovada" : "pendente", valor: 297, comissao: 89.9, moeda: "BRL", do_anuncio: true });
  }
  produtos.forEach((p) => ["comprar", "preço", "funciona"].forEach((t, i) => termos.push({ campanha_id: p.campanhas[0], termo: p.nome.toLowerCase() + " " + t, impressoes: 90 - i * 20, cliques: 14 - i * 4, custo: 25 - i * 7, conversoes: 0 })));
  const agora = new Date().toISOString();
  return { visitas, vendas: vendas.reverse(), custos, termos, produtos, estado: { ads: agora, visita: agora, braip: agora, hotmart: agora } };
}
function trocarDemo(v) {
  demo = v; filtro.produto = filtro.campanha = "";
  $("faixa-demo").hidden = !v;
  if (v && rota() === "integracoes") location.hash = "resumo";
  carregar();
}

/* ---------- navegação e entrada ---------- */
const TELAS = { resumo: telaResumo, campanhas: telaCampanhas, termos: telaTermos, vendas: telaVendas, produtos: () => telaProdutos(), integracoes: telaIntegracoes };
const rota = () => TELAS[location.hash.slice(1)] ? location.hash.slice(1) : "resumo";
function desenhar() {
  const r = rota();
  $("titulo").textContent = TITULOS[r];
  $("filtros").hidden = r === "produtos" || r === "integracoes";
  document.querySelectorAll("nav a").forEach((a) => a.hash === "#" + r ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
  if (dados) TELAS[r]();
}
function menu(abrir) { $("menu").classList.toggle("aberto", abrir); $("fundo-menu").hidden = !abrir; }
function pedirSenha(msg = "") {
  guarda.por("painel_senha", null); senha = null; dados = null; demo = false; pedido++;
  $("app").hidden = true; $("entrar").hidden = false; $("tela").innerHTML = ""; $("erro-entrar").textContent = msg; $("senha").value = "";
}
function abrir() { $("entrar").hidden = true; $("app").hidden = false; $("faixa-demo").hidden = true; desenhar(); carregar(); }

$("itens-menu").innerHTML = MENU.map(([g, l]) => `<h3>${g}</h3>` + l.map(([id, nome, ic]) => `<a href="#${id}">${icone(ic)}${nome}</a>`).join("")).join("");
document.querySelector(".logo").innerHTML = icone(I.barras);
$("abrir-menu").innerHTML = icone(I.menu); $("fechar-menu").innerHTML = icone(I.x); $("atualizar").innerHTML = icone(I.atualizar);
$("abrir-menu").onclick = () => { menu(true); $("fechar-menu").focus(); };
$("fechar-menu").onclick = $("fundo-menu").onclick = () => menu(false);
$("itens-menu").onclick = (e) => { if (e.target.closest("a")) menu(false); };
document.addEventListener("keydown", (e) => { if (e.key === "Escape") menu(false); });
$("periodos").innerHTML = PERIODOS.map(([v, t]) => `<button data-p="${v}" aria-pressed="${v === filtro.periodo}">${t}</button>`).join("");
$("periodos").onclick = (e) => {
  const p = e.target.dataset.p; if (!p) return;
  if (p === "livre" && !filtro.de) { [filtro.de, filtro.ate] = intervalo(); $("de").value = filtro.de; $("ate").value = filtro.ate; }
  filtro.periodo = p; $("datas").hidden = p !== "livre";
  $("periodos").querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.p === p));
  carregar();
};
$("de").onchange = $("ate").onchange = () => { filtro.de = $("de").value; filtro.ate = $("ate").value; carregar(); };
$("f-produto").onchange = (e) => { filtro.produto = e.target.value; filtro.campanha = ""; preencherFiltros(); desenhar(); };
$("f-campanha").onchange = (e) => { filtro.campanha = e.target.value; desenhar(); };
$("atualizar").onclick = carregar;
$("sair-demo").onclick = () => trocarDemo(false);
$("sair").onclick = () => pedirSenha();
window.addEventListener("hashchange", () => { $("erro").textContent = ""; desenhar(); scrollTo(0, 0); });
$("entrar").onsubmit = async (ev) => {
  ev.preventDefault();
  const s = $("senha").value.trim(), bt = ev.target.querySelector("button"), hoje = hojeBR();
  bt.disabled = true; $("erro-entrar").textContent = "";
  try {
    await api("resumo", { de: hoje, ate: hoje }, s);
    senha = s; guarda.por("painel_senha", s);
    if (guarda.ler("painel_ignorar") === null) guarda.por("painel_ignorar", "1");
    abrir();
  } catch (e) { $("erro-entrar").textContent = e.message; } finally { bt.disabled = false; }
};
senha ? abrir() : pedirSenha();
})();

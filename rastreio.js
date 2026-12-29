/* Mede visitas e cliques de saída das páginas.
   Não guarda IP, nome ou e-mail e não atrasa o clique: se falhar, a página segue normal.
   Uso: <script src="/rastreio.js" data-produto="revera" defer></script>
   Abrir a página com #nao-contar no fim do endereço deixa de contar este aparelho; #contar volta a contar. */
(function () {
  var tag = document.currentScript;
  var produto = tag && tag.getAttribute("data-produto");
  if (!produto || navigator.webdriver) return;
  var ENDERECO = "https://olvvrkhrxkbwnfgbgesc.supabase.co/functions/v1/rastreio/evento";
  try {
    if (location.hash === "#nao-contar" || location.hash === "#contar") {
      var ignorar = location.hash === "#nao-contar";
      localStorage.setItem("painel_ignorar", ignorar ? "1" : "0");
      alert(ignorar ? "Pronto. As visitas deste aparelho não serão contadas." : "Pronto. As visitas deste aparelho voltam a ser contadas.");
    }
    if (localStorage.getItem("painel_ignorar") === "1") return;
  } catch (e) {}

  function novoId() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    var b = crypto.getRandomValues(new Uint8Array(16));
    b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
    var h = Array.prototype.map.call(b, function (x) { return ("0" + x.toString(16)).slice(-2); }).join("");
    return h.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
  }

  var qs = new URLSearchParams(location.search);
  var clique = qs.get("gclid") || qs.get("gbraid") || qs.get("wbraid") || "";
  var guardada = null, chave = "painel_visita_" + produto;
  try { guardada = JSON.parse(sessionStorage.getItem(chave)); } catch (e) {}
  /* Recarregar a página não conta outra visita; chegar por um novo clique no anúncio conta. */
  var nova = !guardada || (clique && clique !== guardada.clique);
  var visita = nova ? { id: novoId(), clique: clique } : guardada;
  if (nova) try { sessionStorage.setItem(chave, JSON.stringify(visita)); } catch (e) {}

  function enviar(tipo) {
    var dados = { id: visita.id, tipo: tipo, produto: produto, celular: matchMedia("(max-width: 820px)").matches };
    ["gclid", "gbraid", "wbraid", "utm_source", "utm_campaign", "utm_term"].forEach(function (k) {
      if (qs.get(k)) dados[k] = qs.get(k);
    });
    var texto = JSON.stringify(dados);
    try {
      if (navigator.sendBeacon && navigator.sendBeacon(ENDERECO, new Blob([texto], { type: "text/plain" }))) return;
      fetch(ENDERECO, { method: "POST", body: texto, keepalive: true, mode: "no-cors" }).catch(function () {});
    } catch (e) {}
  }

  if (nova) enviar("visita");
  function aoClicar(e) {
    if (e.type === "auxclick" && e.button !== 1) return;
    var a = e.target.closest && e.target.closest('a[rel~="sponsored"]');
    if (a) enviar("clique");
  }
  document.addEventListener("click", aoClicar, true);
  document.addEventListener("auxclick", aoClicar, true);
})();

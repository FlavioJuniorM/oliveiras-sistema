/* Preços ao vivo: lê os preços do sistema da loja e atualiza os cartões.
   Se o sistema não responder, ficam os preços que já estão na página. */
(function () {
  var CODIGOS = {"Acém": "000000000020","Acém com osso": "000000000021","Alcatra": "000000000038","Asa de frango": "000000000007","Bacon": "000000000070","Barriga suína": "000000000056","Bife especial": "000000000031","Bisteca copa lombo": "000000000053","Bisteca lombo": "000000000052","Carne de sol": "000000000087","Carne seca": "000000000086","Chuleta": "000000000044","Chuletinha": "000000000029","Contrafilé": "000000000037","Coração de frango": "000000000013","Costela gaúcha": "000000000033","Costela ponta de agulha": "000000000032","Costela salgada": "000000000082","Costelinha congelada": "000000000055","Costelinha fresca": "000000000054","Coxa": "000000000005","Coxa com sobrecoxa": "000000000004","Coxinha da asa": "000000000009","Coxão duro": "000000000041","Coxão mole": "000000000040","Cupim": "000000000026","Filé mignon": "000000000036","Fraldinha": "000000000030","Frango inteiro resfriado": "000000000001","Fígado bovino": "000000000078","Galinha": "000000000011","Joelho suíno": "000000000058","Lagarto": "000000000042","Linguiça Toscana Aurora": "000000000065","Linguiça Toscana Sadia": "000000000066","Linguiça apimentada": "000000000067","Linguiça calabresa Aurora": "000000000071","Linguiça calabresa Sadia": "000000000072","Lombinho": "000000000060","Maminha": "000000000039","Miolo de acém": "000000000022","Mocotó": "000000000075","Moela": "000000000012","Moída 1": "000000000045","Moída 2": "000000000034","Músculo": "000000000027","Orelha salgada": "000000000083","Osso buco": "000000000028","Paleta bovina": "000000000023","Paleta suína": "000000000051","Patinho": "000000000043","Peito de frango com osso": "000000000002","Peito de frango sem osso": "000000000003","Peixinho": "000000000025","Pernil": "000000000050","Picadão": "000000000024","Picanha": "000000000035","Pé de frango": "000000000014","Pé salgado": "000000000081","Pé suíno": "000000000059","Rabo bovino": "000000000077","Salsicha Aurora": "000000000073","Salsicha Sadia": "000000000074","Sobrecoxa": "000000000006","Toucinho": "000000000057","Tulipa": "000000000008"};

  function formatar(valor) {
    var n = Number(valor);
    if (!isFinite(n) || n <= 0) return null;
    return n.toFixed(2).replace(".", ",");
  }

  function aplicar(precoPorCodigo) {
    var botoes = document.querySelectorAll("button.add-to-cart[data-name]");
    var trocados = 0;
    for (var i = 0; i < botoes.length; i++) {
      var botao = botoes[i];
      var codigo = CODIGOS[botao.getAttribute("data-name")];
      if (!codigo || !(codigo in precoPorCodigo)) continue;
      var texto = formatar(precoPorCodigo[codigo]);
      if (!texto) continue;
      botao.setAttribute("data-price", texto);
      var caixa = botao.parentElement;
      var preco = caixa && caixa.querySelector(".price");
      if (preco && preco.firstChild && preco.firstChild.nodeType === 3) {
        preco.firstChild.nodeValue = "R$ " + texto;
      }
      trocados++;
    }
    document.documentElement.setAttribute("data-precos", "sistema:" + trocados);
  }

  function carregar() {
    if (!window.fetch) return;
    var controle = window.AbortController ? new AbortController() : null;
    var tempo = setTimeout(function () { if (controle) controle.abort(); }, 8000);
    fetch("/api/precos", { cache: "no-store", signal: controle ? controle.signal : undefined })
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then(function (lista) {
        clearTimeout(tempo);
        if (!Array.isArray(lista)) return;
        var mapa = {};
        for (var i = 0; i < lista.length; i++) {
          var p = lista[i];
          if (p && p.codigo && p.preco != null && (!p.status || p.status === "ATIVO")) mapa[p.codigo] = p.preco;
        }
        aplicar(mapa);
      })
      .catch(function () {
        clearTimeout(tempo);
        document.documentElement.setAttribute("data-precos", "reserva");
      });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", carregar);
  else carregar();
})();

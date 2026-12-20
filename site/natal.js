/* ==========================================================================
   NATAL: enfeites temporários do site (luzinhas, gorro, trenó e neve).
   Só acrescenta elementos decorativos por cima do site: não muda layout,
   textos, preços nem imagens, e nenhum enfeite recebe cliques.
   Liga sozinho de 1º de dezembro a 6 de janeiro (Dia de Reis).
   Para tirar de vez: apague a linha <script src="natal.js" defer></script>
   do index.html (e, se quiser, os arquivos natal.js e natal.css).
   ========================================================================== */
(function () {
  "use strict";

  var hoje = new Date();
  var mes = hoje.getMonth();
  var dia = hoje.getDate();
  var temporada = mes === 11 || (mes === 0 && dia <= 6);
  if (!temporada && !/[?&]natal=1/.test(location.search)) return;

  var css = document.createElement("link");
  css.rel = "stylesheet";
  css.href = "natal.css";
  document.head.appendChild(css);

  var SVG = "http://www.w3.org/2000/svg";
  var menosMovimento = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function iniciar() {
    luzinhas();
    gorro();
    camadas();
  }

  /* ---------- Luzinhas no cabeçalho ---------- */
  function luzinhas() {
    var header = document.querySelector(".site-header");
    if (!header) return;
    var box = document.createElement("div");
    box.className = "natal-luzes";
    box.setAttribute("aria-hidden", "true");
    header.appendChild(box);

    var ultimaLargura = 0;
    function desenhar() {
      var w = header.clientWidth;
      if (!w || w === ultimaLargura) return;
      ultimaLargura = w;
      var p = w < 600 ? 34 : 44; // distância entre lâmpadas
      var n = Math.ceil(w / p) + 1;
      var d = "M0,3";
      var lampadas = "";
      for (var k = 0; k < n; k++) {
        var x0 = k * p;
        d += " Q" + (x0 + p / 2) + ",15 " + (x0 + p) + ",3";
        var cx = x0 + p / 2;
        var atraso = ((k * 0.53) % 2.4).toFixed(2);
        lampadas +=
          '<rect class="natal-bocal" x="' + (cx - 2.2) + '" y="7" width="4.4" height="4" rx="1"/>' +
          '<ellipse class="natal-lampada c' + (k % 5) + '" cx="' + cx + '" cy="15.5" rx="3.6" ry="5.4" style="animation-delay:-' + atraso + 's"/>';
      }
      box.innerHTML =
        '<svg xmlns="' + SVG + '" viewBox="0 0 ' + w + ' 26" preserveAspectRatio="none" focusable="false">' +
        '<path class="natal-fio" d="' + d + '"/>' + lampadas + "</svg>";
    }
    desenhar();
    window.addEventListener("resize", desenhar);
  }

  /* ---------- Gorro de Papai Noel no logo ---------- */
  function gorro() {
    var marca = document.querySelector(".site-header .brand");
    if (!marca) return;
    marca.classList.add("natal-com-gorro");
    var span = document.createElement("span");
    span.className = "natal-gorro";
    span.setAttribute("aria-hidden", "true");
    span.innerHTML =
      '<svg xmlns="' + SVG + '" viewBox="0 0 30 26" width="30" height="26" focusable="false">' +
      '<path d="M4 21 C6 11 12 4 22 3 C25 6 24 10 22 13 L25 21 Z" fill="#d61f2c"/>' +
      '<path d="M14 7 C17 6 20 6 22 8" stroke="#a5121d" stroke-width="1.2" fill="none" opacity=".6"/>' +
      '<circle cx="23" cy="4" r="3.3" fill="#fff"/>' +
      '<rect x="1.5" y="18.5" width="26" height="6.5" rx="3.2" fill="#fff"/>' +
      "</svg>";
    marca.appendChild(span);
  }

  /* ---------- Neve e trenó nas faixas escuras do topo ---------- */
  var TRENO =
    '<svg xmlns="' + SVG + '" viewBox="0 0 240 70" focusable="false">' +
    // rédeas
    '<path d="M30 33 L66 33 M82 33 L118 33 M134 34 L156 30" stroke="#e8c372" stroke-width="1.6" fill="none"/>' +
    // rena 1 (nariz vermelho)
    rena(10, true) +
    // rena 2
    rena(62, false) +
    // saco de presentes
    '<circle cx="196" cy="27" r="10" fill="#7b4a2a"/><path d="M190 18 Q196 14 202 18" stroke="#5c3519" stroke-width="2" fill="none"/>' +
    // Papai Noel
    '<ellipse cx="170" cy="35" rx="12" ry="13" fill="#d61f2c"/>' +
    '<path d="M158 31 L150 31" stroke="#d61f2c" stroke-width="5" stroke-linecap="round"/>' +
    '<circle cx="148.5" cy="31" r="2.6" fill="#2a1a12"/>' +
    '<circle cx="166" cy="17" r="6.5" fill="#f2c7a2"/>' +
    '<path d="M159 18 Q160 30 166.5 31 Q173 30 173.5 18 Q166 22 159 18 Z" fill="#fff"/>' +
    '<path d="M159 13 Q165 0 178 6 L172 12 Z" fill="#d61f2c"/>' +
    '<circle cx="178.5" cy="6" r="2.8" fill="#fff"/>' +
    '<rect x="157.5" y="10.5" width="17" height="4.5" rx="2.2" fill="#fff"/>' +
    // trenó
    '<path d="M136 37 L198 37 Q210 37 208 24 L214 22 Q220 50 192 53 L146 53 Q132 53 136 37 Z" fill="#c8102e"/>' +
    '<path d="M140 44 L204 44" stroke="#e8c372" stroke-width="1.6"/>' +
    '<path d="M150 53 L150 61 M188 53 L188 61" stroke="#e8c372" stroke-width="2"/>' +
    '<path d="M132 61 L204 61 Q216 61 215 51" stroke="#e8c372" stroke-width="2.6" fill="none" stroke-linecap="round"/>' +
    "</svg>";

  function rena(x, nariz) {
    var c = "#9a6a3f";
    return (
      '<g>' +
      '<path d="M' + (x + 12) + ' 35 L' + (x + 4) + ' 47 M' + (x + 16) + ' 36 L' + (x + 13) + ' 49 M' + (x + 30) + ' 36 L' + (x + 36) + ' 47 M' + (x + 34) + ' 35 L' + (x + 42) + ' 44" stroke="' + c + '" stroke-width="2.4" stroke-linecap="round"/>' +
      '<ellipse cx="' + (x + 23) + '" cy="32" rx="14" ry="7" fill="' + c + '"/>' +
      '<path d="M' + (x + 12) + ' 30 L' + (x + 6) + ' 22" stroke="' + c + '" stroke-width="5" stroke-linecap="round"/>' +
      '<ellipse cx="' + (x + 4) + '" cy="20.5" rx="6" ry="4.2" fill="' + c + '"/>' +
      '<path d="M' + (x + 6) + ' 17 L' + (x + 5) + ' 9 M' + (x + 5.5) + ' 12 L' + (x + 1) + ' 9 M' + (x + 8) + ' 17 L' + (x + 11) + ' 9 M' + (x + 10) + ' 12 L' + (x + 14) + ' 10" stroke="#e8c372" stroke-width="1.5" stroke-linecap="round" fill="none"/>' +
      '<path d="M' + (x + 37) + ' 29 L' + (x + 41) + ' 26" stroke="' + c + '" stroke-width="2.4" stroke-linecap="round"/>' +
      (nariz ? '<circle cx="' + (x - 1.5) + '" cy="21" r="2.3" fill="#ff3b30"/>' : '<circle cx="' + (x - 1.5) + '" cy="21" r="1.6" fill="#3a2414"/>') +
      "</g>"
    );
  }

  var telas = [];

  function camadas() {
    var secoes = document.querySelectorAll(".home-hero, .page-intro");
    for (var i = 0; i < secoes.length; i++) {
      var secao = secoes[i];
      var camada = document.createElement("div");
      camada.className = "natal-camada";
      camada.setAttribute("aria-hidden", "true");
      var canvas = document.createElement("canvas");
      canvas.className = "natal-neve";
      camada.appendChild(canvas);
      if (secao.classList.contains("home-hero")) {
        var treno = document.createElement("div");
        treno.className = "natal-treno";
        treno.innerHTML = TRENO;
        camada.appendChild(treno);
        posicionarTreno(secao, camada, treno);
        (function (s, c, t) {
          window.addEventListener("resize", function () { posicionarTreno(s, c, t); });
          window.addEventListener("load", function () { posicionarTreno(s, c, t); });
          window.addEventListener("hashchange", function () { setTimeout(function () { posicionarTreno(s, c, t); }, 60); });
        })(secao, camada, treno);
      }
      secao.appendChild(camada);
      telas.push({ secao: secao, canvas: canvas, ctx: canvas.getContext("2d"), flocos: [], w: 0, h: 0 });
    }
    if (!menosMovimento && telas.length) requestAnimationFrame(nevar);
  }

  // O trenó voa na faixa vazia entre o cabeçalho e o primeiro texto/foto.
  function posicionarTreno(secao, camada, treno) {
    var topo = secao.getBoundingClientRect().top;
    if (!secao.offsetWidth) return;
    var limite = Infinity;
    var primeiro = secao.querySelector(".home-hero-copy > *");
    var foto = secao.querySelector(".hero-visual");
    if (primeiro) limite = Math.min(limite, primeiro.getBoundingClientRect().top);
    if (foto) limite = Math.min(limite, foto.getBoundingClientRect().top);
    var faixa = limite - topo;
    if (!isFinite(faixa) || faixa < 34) { treno.style.display = "none"; return; }
    treno.style.display = "";
    var h = Math.max(26, Math.min(56, faixa - 22));
    camada.style.setProperty("--natal-treno-h", h + "px");
    camada.style.setProperty("--natal-treno-top", Math.round((faixa - h) / 2 + 4) + "px");
    camada.style.setProperty("--natal-largura", secao.offsetWidth + "px");
  }

  function novoFloco(t, emQualquerAltura) {
    return {
      x: Math.random() * t.w,
      y: emQualquerAltura ? Math.random() * t.h : -6,
      r: 0.9 + Math.random() * 1.9,
      v: 0.25 + Math.random() * 0.55,
      oscila: Math.random() * Math.PI * 2,
      a: 0.35 + Math.random() * 0.5
    };
  }

  var ultimo = 0;
  function nevar(agora) {
    var dt = ultimo ? Math.min(50, agora - ultimo) / 16.7 : 1;
    ultimo = agora;
    var alturaJanela = window.innerHeight;
    for (var i = 0; i < telas.length; i++) {
      var t = telas[i];
      var w = t.secao.offsetWidth, h = t.secao.offsetHeight;
      if (!w || !h) continue; // página escondida
      var r = t.secao.getBoundingClientRect();
      if (r.bottom < 0 || r.top > alturaJanela) continue; // fora da tela
      if (w !== t.w || h !== t.h) {
        var dpr = Math.min(window.devicePixelRatio || 1, 2);
        t.canvas.width = Math.round(w * dpr);
        t.canvas.height = Math.round(h * dpr);
        t.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        t.w = w; t.h = h;
        var qtd = Math.max(18, Math.min(70, Math.round((w * h) / 16000)));
        t.flocos = [];
        for (var k = 0; k < qtd; k++) t.flocos.push(novoFloco(t, true));
      }
      var ctx = t.ctx;
      ctx.clearRect(0, 0, w, h);
      for (var j = 0; j < t.flocos.length; j++) {
        var f = t.flocos[j];
        f.oscila += 0.02 * dt;
        f.y += f.v * dt;
        f.x += Math.sin(f.oscila) * 0.3 * dt;
        if (f.y > h + 6) t.flocos[j] = f = novoFloco(t, false);
        ctx.beginPath();
        ctx.fillStyle = "rgba(255,255,255," + f.a + ")";
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    requestAnimationFrame(nevar);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar);
  else iniciar();
})();

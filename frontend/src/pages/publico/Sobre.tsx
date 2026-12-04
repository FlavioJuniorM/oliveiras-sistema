import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { feriadosDoAno } from "../../lib/diasUteis";
import { api } from "../../lib/api";
import { CamadaNatal, natalAtivo } from "./Natal";

/**
 * Tela "Sobre" para o monitor dos clientes: relógio, horários, WhatsApp, Instagram e site, com QR Codes.
 * Abre sem login (dá para deixar em tela cheia no segundo monitor). Dados confirmados pelo dono.
 */
const LOJA = {
  whatsapp: "(11) 99425-7471",
  whatsappLink: "https://wa.me/5511994257471",
  instagram: "@carnesoliveiras",
  instagramLink: "https://www.instagram.com/carnesoliveiras/",
  site: "https://claude.ai/artifact/3XNTMJSShpPZX44kJsTJ1Q",
  endereco: "Rua Ametista, 22 – Jd. Mutinga, Osasco (SP)",
  pagamento: "Débito, crédito e Pix",
  entrega: "Entregamos em Osasco, Barueri, Carapicuíba e arredores. Pedido mínimo R$\u00a0150 + taxa de entrega (a partir de R$\u00a06).",
};

const DIAS = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];

/** Domingo e feriado: 9h às 13h. Segunda a sábado: 9h às 18h. */
function horarioDoDia(agora: Date) {
  const iso = `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, "0")}-${String(agora.getDate()).padStart(2, "0")}`;
  const feriado = feriadosDoAno(agora.getFullYear()).get(iso);
  // Carnaval e 31/12 são só sem banco; a loja abre normal
  const ehFeriado = !!feriado && !feriado.startsWith("Carnaval") && !feriado.startsWith("Último dia");
  const curto = agora.getDay() === 0 || ehFeriado;
  return { abre: 9, fecha: curto ? 13 : 18, feriado: ehFeriado ? feriado : null };
}

function QR({ texto, rotulo, detalhe }: { texto: string; rotulo: string; detalhe: string }) {
  const [svg, setSvg] = useState("");
  useEffect(() => {
    QRCode.toString(texto, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#111111", light: "#ffffff" } }).then(setSvg);
  }, [texto]);
  return (
    <div className="flex flex-col items-center rounded-2xl bg-white p-4 text-center text-ink shadow-xl">
      <div className="aspect-square w-full max-w-[220px] [&>svg]:h-full [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: svg }} />
      <p className="mt-3 font-display text-2xl uppercase leading-none xl:text-3xl">{rotulo}</p>
      <p className="mt-1 text-sm text-muted xl:text-base">{detalhe}</p>
    </div>
  );
}

// ───────────── Vitrine dos cortes (fotos do site, preços do sistema) ─────────────

const CORTES = [
  { nome: "Picanha", produto: "PICANHA", foto: "/cortes/picanha.webp", dica: "A estrela do churrasco" },
  { nome: "Costela gaúcha", produto: "COSTELA GAUCHA", foto: "/cortes/costela-gaucha.webp", dica: "O Rei da Costela" },
  { nome: "Fraldinha", produto: "FRALDINHA", foto: "/cortes/fraldinha.webp", dica: "Macia e suculenta" },
  { nome: "Contrafilé", produto: "CONTRA FILE", foto: "/cortes/contrafile.webp", dica: "Bife e churrasco" },
  { nome: "Filé mignon", produto: "FILE MIGNON", foto: "/cortes/file-mignon.webp", dica: "O mais macio" },
  { nome: "Alcatra", produto: "ALCATRA", foto: "/cortes/alcatra.webp", dica: "Versátil no dia a dia" },
  { nome: "Maminha", produto: "MAMINHA", foto: "/cortes/maminha.webp", dica: "Ótima na brasa" },
  { nome: "Cupim", produto: "CUPIM", foto: "/cortes/cupim.webp", dica: "Assado lento" },
  { nome: "Patinho", produto: "PATINHO", foto: "/cortes/patinho.webp", dica: "Magro, para o dia a dia" },
];
const POR_TELA = 4;

// Slide de Natal (só no período do tema): preço puxado do sistema pelo nome do produto
type Corte = { nome: string; produto: string | string[]; foto: string; dica: string };
const CEIA: Corte[] = [
  { nome: "Pernil", produto: "PERNIL", foto: "/cortes/pernil.webp", dica: "O clássico da ceia" },
  { nome: "Lombo suíno", produto: ["LOMBO SUINO", "LOMBO"], foto: "/cortes/lombo-suino.webp", dica: "Assado e suculento" },
  { nome: "Picanha", produto: "PICANHA", foto: "/cortes/picanha.webp", dica: "Para a família toda" },
  { nome: "Frango inteiro", produto: ["FRANGO INTEIRO RESFRIADO", "FRANGO INTEIRO"], foto: "/cortes/frango-inteiro.webp", dica: "Para assar no forno" },
  { nome: "Fraldinha", produto: "FRALDINHA", foto: "/cortes/fraldinha.webp", dica: "Assada, fica perfeita" },
];

/** Telas da vitrine: grupos de 4 cortes da casa + "Cortes para a ceia" no Natal */
function telasDaVitrine(natal: boolean): { titulo: string; itens: Corte[] }[] {
  const telas = Array.from({ length: Math.ceil(CORTES.length / POR_TELA) }, (_, t) => ({
    titulo: "Cortes da casa",
    itens: Array.from({ length: POR_TELA }, (_, i) => CORTES[(t * POR_TELA + i) % CORTES.length]) as Corte[],
  }));
  return natal ? [...telas, { titulo: "Cortes para a ceia", itens: CEIA }] : telas;
}
const TEMPO_PRINCIPAL = 20_000;
const TEMPO_CORTES = 12_000;

const moeda = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

function TelaCortes({ titulo, lista, precos }: { titulo: string; lista: Corte[]; precos: Map<string, { preco: number; unidade: string }> }) {
  const cinco = lista.length > 4;
  const precoDe = (c: Corte) => (Array.isArray(c.produto) ? c.produto : [c.produto]).map((n) => precos.get(n)).find(Boolean);
  return (
    <div className="flex min-h-screen flex-col bg-[#0b0b0b] p-6 text-white lg:p-10">
      <div className="flex items-end justify-between gap-6">
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.35em] text-white/50 lg:text-base">Casa de Carnes Oliveiras</p>
          <p className={`font-display text-5xl uppercase leading-none lg:text-7xl ${titulo.includes("ceia") ? "text-gold" : ""}`}>{titulo}</p>
        </div>
        <img src="/logo-oliveiras.png" alt="" className="h-20 w-20 rounded-full bg-white object-contain p-1 lg:h-28 lg:w-28" />
      </div>
      <div className={`mt-6 grid flex-1 grid-cols-1 gap-6 sm:grid-cols-2 lg:mt-10 ${cinco ? "xl:grid-cols-5 xl:gap-5" : "xl:grid-cols-4"}`}>
        {lista.map((c, i) => {
          const p = precoDe(c);
          return (
            <div key={`${c.produto}-${i}`} className="flex flex-col overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-b from-[#1a1a1a] to-[#0d0d0d] shadow-2xl">
              {/* Foto sobre a bancada de madeira */}
              <div className="flex flex-1 flex-col justify-center pt-6">
                <div className="relative z-10 mx-5 aspect-[4/3] overflow-hidden xl:aspect-square rounded-2xl shadow-[0_24px_40px_-12px_rgba(0,0,0,0.9)]">
                  <img src={c.foto} alt={c.nome} className="h-full w-full object-cover" />
                </div>
                <div aria-hidden className="relative -mt-8 h-16 bg-[linear-gradient(180deg,#7a4a24_0%,#5c3519_45%,#3d2310_100%)] shadow-inner">
                  <div className="absolute inset-0 opacity-30 [background-image:repeating-linear-gradient(90deg,transparent_0,transparent_38px,rgba(0,0,0,0.35)_39px,transparent_41px)]" />
                </div>
              </div>
              <div className="px-5 pb-6 pt-4">
                <p className={`whitespace-nowrap font-display uppercase leading-none ${cinco ? "text-4xl" : "text-4xl lg:text-[2.75rem]"}`}>{c.nome}</p>
                <p className="mt-1 text-base text-white/60 lg:text-lg">{c.dica}</p>
                <p className={`mt-3 font-display text-4xl text-gold ${cinco ? "" : "lg:text-5xl"}`}>
                  {p ? <>{moeda(p.preco)}<span className="ml-1 text-xl text-white/60 lg:text-2xl">/{p.unidade}</span></> : <span className="text-2xl text-white/60">Consulte no balcão</span>}
                </p>
              </div>
            </div>
          );
        })}
      </div>
      <p className="mt-6 text-center text-lg text-white/60">Peça pelo WhatsApp <strong className="text-white">{LOJA.whatsapp}</strong> · Preços por quilo, sujeitos a alteração</p>
    </div>
  );
}

/** Tela do monitor: alterna a tela principal (relógio e contatos) com a vitrine dos cortes. ?fixa=1 mostra só a principal. */
export function Sobre() {
  const [agora, setAgora] = useState(new Date());
  const [tela, setTela] = useState(0); // 0 = principal; 1..N = cortes
  const [precos, setPrecos] = useState<Map<string, { preco: number; unidade: string }>>(new Map());
  const fixa = new URLSearchParams(window.location.search).get("fixa") === "1";
  const natal = natalAtivo(agora);
  const vitrine = telasDaVitrine(natal);
  const TOTAL = vitrine.length + 1; // principal + vitrine

  useEffect(() => {
    const id = window.setInterval(() => setAgora(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);
  useEffect(() => { document.title = "Casa de Carnes Oliveiras"; }, []);

  // Preços do sistema (atualiza a cada 10 minutos)
  useEffect(() => {
    const carregar = () => api<{ nome: string; preco: string | number; unidadeMedida: string; status: string }[]>("/publico/catalogo")
      .then((lista) => setPrecos(new Map(lista.filter((p) => p.status === "ATIVO").map((p) => [p.nome.toUpperCase(), { preco: Number(p.preco), unidade: p.unidadeMedida || "kg" }]))))
      .catch(() => undefined);
    carregar();
    const id = window.setInterval(carregar, 10 * 60_000);
    return () => window.clearInterval(id);
  }, []);

  // Troca de tela
  useEffect(() => {
    if (fixa) return;
    const id = window.setTimeout(() => setTela((t) => (t + 1) % TOTAL), tela === 0 ? TEMPO_PRINCIPAL : TEMPO_CORTES);
    return () => window.clearTimeout(id);
  }, [tela, fixa, TOTAL]);
  // Setas do teclado para passar na mão
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") setTela((t) => (t + 1) % TOTAL);
      if (e.key === "ArrowLeft") setTela((t) => (t + TOTAL - 1) % TOTAL);
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [TOTAL]);

  return (
    <div className="relative">
      <div key={tela} className="animate-[aparecer_0.8s_ease-out]">
        {tela === 0 || !vitrine[tela - 1] ? <TelaPrincipal agora={agora} /> : <TelaCortes titulo={vitrine[tela - 1].titulo} lista={vitrine[tela - 1].itens} precos={precos} />}
      </div>
      {!fixa && (
        <div className="pointer-events-none fixed bottom-3 left-1/2 flex -translate-x-1/2 gap-2">
          {Array.from({ length: TOTAL }, (_, i) => <span key={i} className={`h-2 rounded-full transition-all ${i === tela ? "w-8 bg-white" : "w-2 bg-white/35"}`} />)}
        </div>
      )}
      {natal && <CamadaNatal />}
      <style>{`@keyframes aparecer { from { opacity: 0 } to { opacity: 1 } }`}</style>
    </div>
  );
}

function TelaPrincipal({ agora }: { agora: Date }) {
  const { abre, fecha, feriado } = horarioDoDia(agora);
  const hora = agora.getHours() + agora.getMinutes() / 60;
  const aberto = hora >= abre && hora < fecha;
  const hh = String(agora.getHours()).padStart(2, "0");
  const mm = String(agora.getMinutes()).padStart(2, "0");
  const dataTexto = `${DIAS[agora.getDay()]}, ${agora.toLocaleDateString("pt-BR", { day: "numeric", month: "long" })}`;

  return (
    <div className="min-h-screen bg-[radial-gradient(ellipse_at_top_left,#5a0a16_0%,#2a0509_55%,#111111_100%)] text-white">
      <div className="mx-auto flex min-h-screen max-w-[1800px] flex-col gap-6 p-6 lg:p-10">
        {/* Topo: marca + relógio */}
        <div className="grid grid-cols-1 items-center gap-6 lg:grid-cols-[1.1fr_1fr]">
          <div className="flex items-center gap-5 lg:gap-7">
            <img src="/logo-oliveiras.png" alt="Logo Casa de Carnes Oliveiras" className="h-28 w-28 shrink-0 rounded-full bg-white object-contain p-1 shadow-2xl lg:h-40 lg:w-40 xl:h-48 xl:w-48" />
            <div>
              <p className="text-sm font-semibold uppercase tracking-[0.35em] text-white/60 lg:text-base">Casa de Carnes</p>
              <p className="font-display text-6xl uppercase leading-none lg:text-7xl xl:text-8xl">Oliveiras</p>
              <p className="mt-2 font-display text-2xl uppercase tracking-wide text-gold lg:text-3xl">O Rei da Costela · Desde 1994</p>
            </div>
          </div>
          <div className="text-left lg:text-right">
            <p className="font-display text-[5.5rem] leading-none tabular-nums lg:text-[8rem] xl:text-[10rem]">{hh}<span className="animate-pulse">:</span>{mm}</p>
            <p className="text-xl text-white/80 lg:text-2xl">{dataTexto.charAt(0).toUpperCase() + dataTexto.slice(1)}</p>
            <p className={`mt-3 inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-lg font-semibold lg:text-xl ${aberto ? "bg-success text-white" : "bg-white/15 text-white"}`}>
              <span className={`h-3 w-3 rounded-full ${aberto ? "bg-white" : "bg-white/50"}`} />
              {aberto ? `Aberto agora · até ${fecha}h` : hora < abre ? `Abrimos hoje às ${abre}h` : "Fechado agora"}
            </p>
          </div>
        </div>

        {/* Meio: horários e contatos */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.1fr_1fr]">
          <div className="rounded-3xl border border-white/10 bg-white/[0.06] p-6 lg:p-8">
            <p className="font-display text-3xl uppercase text-gold lg:text-4xl">Horário de funcionamento</p>
            <div className="mt-4 divide-y divide-white/10 text-2xl lg:text-3xl">
              <p className={`flex justify-between gap-4 py-3 ${fecha === 18 ? "font-semibold" : "text-white/75"}`}><span>Segunda a sábado</span><span className="tabular-nums">9h às 18h</span></p>
              <p className={`flex justify-between gap-4 py-3 ${fecha === 13 ? "font-semibold" : "text-white/75"}`}><span>Domingos e feriados</span><span className="tabular-nums">9h às 13h</span></p>
            </div>
            {feriado && <p className="mt-2 text-lg text-white/70">Hoje é feriado ({feriado}): abrimos das 9h às 13h.</p>}
            <p className="mt-5 text-lg text-white/80 lg:text-xl">{LOJA.endereco}</p>
            <p className="mt-1 text-lg text-white/80 lg:text-xl">Pagamento: {LOJA.pagamento}</p>
          </div>
          <div className="flex flex-col justify-between gap-4 rounded-3xl border border-white/10 bg-white/[0.06] p-6 lg:p-8">
            <div>
              <p className="font-display text-3xl uppercase text-gold lg:text-4xl">Peça pelo WhatsApp</p>
              <p className="mt-2 font-display text-5xl tracking-wide tabular-nums lg:text-6xl">{LOJA.whatsapp}</p>
              <p className="mt-3 text-lg text-white/80 lg:text-xl">{LOJA.entrega}</p>
              <p className="mt-1 text-lg text-white/80 lg:text-xl">Seu pedido chega no kit em potinhos, fácil de guardar.</p>
            </div>
            <p className="text-2xl lg:text-3xl">Siga no Instagram: <strong>{LOJA.instagram}</strong></p>
          </div>
        </div>

        {/* QR Codes */}
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-3">
          <QR texto={LOJA.whatsappLink} rotulo="WhatsApp" detalhe="Aponte a câmera e faça seu pedido" />
          <QR texto={LOJA.instagramLink} rotulo="Instagram" detalhe={`Siga ${LOJA.instagram}`} />
          <QR texto={LOJA.site} rotulo="Nosso site" detalhe="Veja os cortes e monte seu pedido" />
        </div>

        <p className="mt-auto text-center text-base text-white/50">{natalAtivo(agora) ? "Feliz Natal e um próspero Ano Novo! · " : ""}Mais que carne, é tradição!</p>
      </div>
    </div>
  );
}

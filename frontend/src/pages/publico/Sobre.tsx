import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { feriadosDoAno } from "../../lib/diasUteis";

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

export function Sobre() {
  const [agora, setAgora] = useState(new Date());
  useEffect(() => {
    const id = window.setInterval(() => setAgora(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);
  useEffect(() => { document.title = "Casa de Carnes Oliveiras"; }, []);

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

        <p className="mt-auto text-center text-base text-white/50">Mais que carne, é tradição!</p>
      </div>
    </div>
  );
}

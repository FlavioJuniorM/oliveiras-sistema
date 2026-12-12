import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, ErroApi } from "../lib/api";
import { dataLocalISO, formatarDataCalendario, formatarMoeda } from "../lib/formatadores";
import { linkCobranca } from "../lib/whatsapp";

interface Boleto { id: string; fornecedor: string; descricao: string; categoria: string; valor: number; vencimento: string; vencimentoOriginal: string | null }
interface DadosHoje {
  data: string;
  entradas: { vendas: number; comandas: number; recebido: number; recebidoPorFora: number; porForma: { forma: string; valor: number }[] };
  comandasAbertas: { id: string; numero: string; total: number; status: string; pagamento: string; criadoEm: string; entrega: string; cliente: string; dataAgendada?: string | null; atrasada?: boolean }[];
  boletos: { vencidos: Boleto[]; hoje: Boleto[]; proximoDiaUtil: Boleto[]; dataProximoDiaUtil: string; totais: { vencidos: number; hoje: number; proximoDiaUtil: number } };
  salarios: { sabado: string; aPagar: number; itens: { id: string; funcionarioId: string | null; nome: string; valor: number; bruto: number; pago: boolean; todoDescontado: boolean }[] };
  receber: { total: number; vencidas: { pedidoId: string; numero: string; cliente: string; telefone: string | null; saldo: number; vencimento: string; diasAtraso: number }[] };
}

const FORMAS: Record<string, string> = { DINHEIRO: "Dinheiro", PIX: "Pix", CARTAO_DEBITO: "Débito", CARTAO_CREDITO: "Crédito", TRANSFERENCIA: "Transferência", BOLETO: "Boleto", OUTROS: "Outros" };
const STATUS_COMANDA: Record<string, [string, string]> = {
  RECEBIDO: ["Recebida", "bg-background text-muted"],
  EM_PREPARO: ["Em preparo", "bg-gold/25 text-ink"],
  EXPEDICAO: ["Pronta", "bg-primary/10 text-primary"],
  PRONTO: ["Pronta", "bg-primary/10 text-primary"],
  AGUARDANDO_RETIRADA: ["Aguardando retirada", "bg-primary/10 text-primary"],
  EM_ENTREGA: ["Em rota", "bg-success/10 text-success"],
};
const DIAS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

function dataPorExtenso(iso: string) {
  const d = new Date(`${iso.slice(0, 10)}T12:00:00Z`);
  return `${DIAS[d.getUTCDay()]}, ${d.toLocaleDateString("pt-BR", { day: "numeric", month: "long", timeZone: "UTC" })}`;
}
const diaCurto = (iso: string) => { const d = new Date(`${iso.slice(0, 10)}T12:00:00Z`); return `${DIAS[d.getUTCDay()].slice(0, 3)} ${formatarDataCalendario(iso).slice(0, 5)}`; };

export function PainelHoje() {
  const [dados, setDados] = useState<DadosHoje | null>(null);
  const [erro, setErro] = useState("");

  useEffect(() => {
    api<DadosHoje>("/dashboard/hoje").then(setDados).catch((e) => setErro(e instanceof ErroApi ? e.message : "Não foi possível carregar o dia."));
  }, []);

  if (erro) return <p role="alert" className="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">{erro}</p>;
  if (!dados) return <p className="text-muted">Carregando o dia...</p>;

  const { entradas, boletos, salarios, receber, comandasAbertas } = dados;
  const boletosUrgentes = boletos.totais.vencidos + boletos.totais.hoje;
  const qtdUrgentes = boletos.vencidos.length + boletos.hoje.length;
  const salariosAbertos = salarios.itens.filter((s) => !s.pago && !s.todoDescontado);
  const comandasAtrasadas = comandasAbertas.filter((c) => c.atrasada).length;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="font-display text-3xl uppercase leading-tight text-ink first-letter:uppercase">{dataPorExtenso(dados.data)}</p>
        </div>
        <div className="hidden flex-wrap gap-2 sm:flex">
          <Link to="/pedidos/novo" className="inline-flex h-11 items-center rounded-lg bg-primary px-4 text-sm font-semibold text-white hover:bg-primary/90">+ Nova comanda</Link>
          <Link to="/financeiro/contas-a-receber" className="inline-flex h-11 items-center rounded-lg border border-border bg-white px-4 text-sm font-semibold text-ink hover:bg-background">Receber</Link>
          <Link to="/financeiro/contas-a-pagar" className="inline-flex h-11 items-center rounded-lg border border-border bg-white px-4 text-sm font-semibold text-ink hover:bg-background">Pagar</Link>
          <Link to="/financeiro/caixa" className="inline-flex h-11 items-center rounded-lg border border-border bg-white px-4 text-sm font-semibold text-ink hover:bg-background">Fechar caixa</Link>
        </div>
      </div>

      {/* Os 4 números do dia */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Link to="/financeiro/caixa" className="rounded-card border border-success/30 bg-success/[0.06] p-4 transition hover:shadow-card">
          <p className="text-xs font-semibold text-muted">Entrou hoje</p>
          <p className="font-display text-2xl text-success sm:text-3xl">{formatarMoeda(entradas.recebido)}</p>
          <p className="mt-1 text-[11px] text-muted">{entradas.porForma.length ? entradas.porForma.slice(0, 3).map((f) => `${FORMAS[f.forma] ?? f.forma} ${formatarMoeda(f.valor)}`).join(" · ") : "Nenhum recebimento ainda"}</p>
        </Link>
        <Link to="/pedidos" className="rounded-card border border-border bg-surface p-4 transition hover:shadow-card">
          <p className="text-xs font-semibold text-muted">Vendas hoje</p>
          <p className="font-display text-2xl text-ink sm:text-3xl">{formatarMoeda(entradas.vendas)}</p>
          <p className="mt-1 text-[11px] text-muted">{entradas.comandas} comanda(s) · {comandasAbertas.length} em aberto{comandasAtrasadas ? <span className="font-semibold text-danger"> · {comandasAtrasadas} atrasada(s)</span> : null}</p>
        </Link>
        <Link to="/financeiro/contas-a-pagar" className={`rounded-card border p-4 transition hover:shadow-card ${qtdUrgentes ? "border-danger/40 bg-danger/[0.05]" : "border-border bg-surface"}`}>
          <p className="text-xs font-semibold text-muted">Boletos para pagar hoje</p>
          <p className={`font-display text-2xl sm:text-3xl ${qtdUrgentes ? "text-danger" : "text-ink"}`}>{formatarMoeda(boletosUrgentes)}</p>
          <p className="mt-1 text-[11px] text-muted">{qtdUrgentes ? `${qtdUrgentes} boleto(s)${boletos.vencidos.length ? `, ${boletos.vencidos.length} vencido(s)` : ""}` : "Nada vence hoje"}</p>
        </Link>
        <Link to="/financeiro/funcionarios" className={`rounded-card border p-4 transition hover:shadow-card ${salarios.aPagar > 0 ? "border-gold/50 bg-gold/[0.08]" : "border-border bg-surface"}`}>
          <p className="text-xs font-semibold text-muted">Salários do {diaCurto(salarios.sabado)}</p>
          <p className="font-display text-2xl text-ink sm:text-3xl">{formatarMoeda(salarios.aPagar)}</p>
          <p className="mt-1 text-[11px] text-muted">{salariosAbertos.length ? `${salariosAbertos.length} funcionário(s) a pagar` : salarios.itens.length ? "Tudo pago" : "Sem salários"}</p>
        </Link>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Boletos */}
        <Secao titulo="Boletos" acao={<Link to="/financeiro/contas-a-pagar" className="text-sm font-semibold text-primary">Contas a Pagar →</Link>}>
          {boletos.vencidos.length + boletos.hoje.length + boletos.proximoDiaUtil.length === 0 && <Vazio>Nenhum boleto vencido, para hoje ou para o próximo dia útil.</Vazio>}
          <GrupoBoletos titulo="Vencidos" cor="text-danger" lista={boletos.vencidos} total={boletos.totais.vencidos} />
          <GrupoBoletos titulo="Vencem hoje" cor="text-gold-texto" lista={boletos.hoje} total={boletos.totais.hoje} />
          <GrupoBoletos titulo={`Próximo dia útil (${diaCurto(boletos.dataProximoDiaUtil)})`} cor="text-ink" lista={boletos.proximoDiaUtil} total={boletos.totais.proximoDiaUtil} />
        </Secao>

        {/* Clientes com conta vencida */}
        <Secao titulo="Clientes com conta vencida" acao={<Link to="/financeiro/contas-a-receber" className="text-sm font-semibold text-primary">Contas a Receber →</Link>}>
          {receber.vencidas.length === 0 ? <Vazio>Nenhuma conta a receber vencida.</Vazio> : <>
            <p className="mb-1 text-sm text-muted">Total vencido: <strong className="text-danger">{formatarMoeda(receber.total)}</strong></p>
            <ul className="divide-y divide-border">
              {receber.vencidas.slice(0, 8).map((c) => (
                <li key={c.pedidoId} className="flex items-center gap-3 py-2.5">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-ink">{c.cliente}</p>
                    <p className="text-xs text-muted">{c.numero} · {c.diasAtraso === 0 ? "vence hoje" : <span className="font-semibold text-danger">{c.diasAtraso} dia(s) de atraso</span>}</p>
                  </div>
                  <strong className="whitespace-nowrap text-ink">{formatarMoeda(c.saldo)}</strong>
                  <a href={linkCobranca({ telefone: c.telefone, cliente: c.cliente, numero: c.numero, saldo: c.saldo, vencimento: c.vencimento })} target="_blank" rel="noopener noreferrer" className="inline-flex h-9 shrink-0 items-center rounded-lg bg-[#1f8f4e] px-3 text-xs font-semibold text-white hover:bg-[#187a42]">Cobrar</a>
                </li>
              ))}
            </ul>
            {receber.vencidas.length > 8 && <p className="pt-2 text-xs text-muted">+ {receber.vencidas.length - 8} conta(s) em Contas a Receber</p>}
          </>}
        </Secao>

        {/* Comandas em aberto */}
        <Secao titulo={`Comandas em aberto (${comandasAbertas.length})`} acao={<Link to="/pedidos" className="text-sm font-semibold text-primary">Pedidos →</Link>}>
          {comandasAbertas.length === 0 ? <Vazio>Nenhuma comanda em aberto.</Vazio> : (
            <ul className="divide-y divide-border">
              {comandasAbertas.slice(0, 10).map((c) => {
                const [rotulo, cor] = STATUS_COMANDA[c.status] ?? [c.status, "bg-background text-muted"];
                return (
                  <li key={c.id} className="flex items-center gap-3 py-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold text-ink">{c.numero} · {c.cliente}</p>
                      <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs">{c.atrasada && <span className="rounded-full bg-danger/10 px-2 py-0.5 font-bold text-danger">Atrasada · {c.dataAgendada ? `era para ${diaCurto(c.dataAgendada)}` : `desde ${diaCurto(dataLocalISO(new Date(c.criadoEm)))}`}</span>}<span className={`rounded-full px-2 py-0.5 font-semibold ${cor}`}>{rotulo}</span><span className="text-muted">{c.entrega === "ENTREGA" ? "Entrega" : "Retirada"}</span></p>
                    </div>
                    <strong className="whitespace-nowrap text-ink">{formatarMoeda(c.total)}</strong>
                  </li>
                );
              })}
            </ul>
          )}
        </Secao>

        {/* Salários */}
        <Secao titulo={`Salários do ${diaCurto(salarios.sabado)}`} acao={<Link to="/financeiro/funcionarios" className="text-sm font-semibold text-primary">Funcionários →</Link>}>
          {salarios.itens.length === 0 ? <Vazio>Nenhum salário para este sábado.</Vazio> : (
            <ul className="divide-y divide-border">
              {salarios.itens.map((s) => (
                <li key={s.id} className="flex items-center gap-3 py-2.5">
                  <p className="min-w-0 flex-1 truncate font-semibold text-ink">{s.nome}</p>
                  {s.todoDescontado ? <span className="rounded-full bg-gold/25 px-2 py-0.5 text-xs font-semibold text-ink">Todo descontado</span>
                    : s.pago ? <span className="rounded-full bg-success/10 px-2 py-0.5 text-xs font-semibold text-success">Pago</span>
                    : <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">A pagar</span>}
                  <strong className="w-24 whitespace-nowrap text-right text-ink">{formatarMoeda(s.valor)}</strong>
                </li>
              ))}
            </ul>
          )}
        </Secao>
      </div>
    </div>
  );
}

function Secao({ titulo, acao, children }: { titulo: string; acao?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="rounded-card border border-border bg-surface p-4 shadow-card sm:p-5">
      <div className="mb-2 flex items-baseline justify-between gap-3 border-b border-border pb-2">
        <h2 className="font-display text-xl uppercase text-ink">{titulo}</h2>
        {acao}
      </div>
      {children}
    </section>
  );
}

function Vazio({ children }: { children: React.ReactNode }) {
  return <p className="py-4 text-center text-sm text-muted">{children}</p>;
}

function GrupoBoletos({ titulo, cor, lista, total }: { titulo: string; cor: string; lista: Boleto[]; total: number }) {
  if (lista.length === 0) return null;
  return (
    <div className="mt-2">
      <p className={`flex justify-between text-xs font-bold uppercase tracking-wide ${cor}`}><span>{titulo}</span><span>{formatarMoeda(total)}</span></p>
      <ul className="divide-y divide-border">
        {lista.slice(0, 5).map((b) => (
          <li key={b.id} className="flex items-center gap-3 py-2">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-ink">{b.fornecedor}</p>
              <p className="truncate text-xs text-muted">{b.descricao} · venc. {formatarDataCalendario(b.vencimento).slice(0, 5)}{b.vencimentoOriginal ? ` (boleto ${formatarDataCalendario(b.vencimentoOriginal).slice(0, 5)})` : ""}</p>
            </div>
            <strong className="whitespace-nowrap text-sm text-ink">{formatarMoeda(b.valor)}</strong>
          </li>
        ))}
      </ul>
      {lista.length > 5 && <Link to="/financeiro/contas-a-pagar" className="block py-1 text-xs font-semibold text-primary">+ {lista.length - 5} boleto(s) — ver todos</Link>}
    </div>
  );
}

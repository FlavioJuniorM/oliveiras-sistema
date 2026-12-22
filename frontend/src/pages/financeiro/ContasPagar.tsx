import { Janela } from "../../components/ui/Janela";
import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { AvisoDuplicidade, podeConfirmarDuplicado, useDuplicidade } from "../../components/ui/Duplicidade";
import { api, ErroApi } from "../../lib/api";
import { dataLocalISO, formatarData, formatarDataCalendario, formatarMoeda } from "../../lib/formatadores";
import { Card } from "../../components/ui/Card";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { CampoFornecedor } from "../../components/fornecedores/fornecedores";
import { BotaoAnexar, CampoArquivo, ListaAnexos, enviarAnexo, type Anexo } from "../../components/anexos/Anexos";
import { avisoDiaUtil, motivoNaoUtil } from "../../lib/diasUteis";
import { IconeCaminhao, IconeCalendario, IconeLapis, IconeLista, IconeLixeira, IconeSetaDir, IconeSetaEsq } from "../../components/ui/Icones";

interface ContaPagar {
  id: string;
  funcionarioId?: string | null;
  codigoBarras?: string | null;
  funcionario?: { id: string; nome: string; chavePix: string | null; registrado: boolean } | null;
  salarioBruto?: string | number | null;
  descontos?: { id: string; tipo: string; data: string; valor: string | number; descricao: string | null }[];
  anexos?: Anexo[];
  grupoBoleto?: string | null;
  fornecedor: string;
  descricao: string;
  categoria: string;
  valor: string | number;
  valorPago: string | number;
  saldo: string | number;
  percentualPago: number;
  dataLancamento: string;
  vencimento: string;
  dataPagamento?: string | null;
  formaPagamento?: string | null;
  status: string;
  observacoes?: string | null;
  recorrente?: boolean;
  serieRecorrente?: string | null;
  vencimentoOriginal?: string | null; // data do boleto, quando caía em fim de semana/feriado
  juros?: string | number;
  diasAtraso?: number;
}

const CATEGORIAS = ["Fornecedores", "Energia", "Água", "Aluguel", "Funcionários", "Impostos", "Manutenção", "Outros"];
const FORMAS_PAGAMENTO = ["Dinheiro", "Pix", "Débito", "Crédito", "Transferência", "Boleto", "Outros"];

function hojeISO() { return dataLocalISO(); }
/** Pagamento registrado para um dia que ainda não chegou: ainda não saiu do caixa. */
function pagamentoAgendado(conta: { status: string; dataPagamento?: string | null; valorPago?: string | number | null }) {
  return (conta.status === "PAGO" || conta.status === "PARCIAL") && !!conta.dataPagamento && Number(conta.valorPago || 0) > 0 && dataLocalISO(new Date(conta.dataPagamento)) > hojeISO();
}
function statusVisivel(conta: { status: string; dataPagamento?: string | null; valorPago?: string | number | null }) {
  return pagamentoAgendado(conta) ? "AGENDADO" : conta.status;
}

/** "28/11 (sábado)" — data que veio no boleto, quando o vencimento foi para o próximo dia útil. */
function textoBoletoOriginal(conta: ContaPagar) {
  if (!conta.vencimentoOriginal) return null;
  const motivo = motivoNaoUtil(new Date(conta.vencimentoOriginal)) ?? "";
  return `${formatarDataCalendario(conta.vencimentoOriginal)}${motivo ? ` (${motivo === "Sábado" || motivo === "Domingo" ? motivo.toLowerCase() : motivo})` : ""}`;
}

function textoAtraso(dias?: number) { return dias ? `${dias} dia${dias > 1 ? "s" : ""} de atraso` : ""; }

/** Dias entre o vencimento (já no dia útil) e a data do pagamento escolhida no formulário */
function diasEntre(vencimento: string, pagamento: string) {
  return Math.round((Date.parse(`${pagamento}T00:00:00Z`) - Date.parse(`${vencimento.slice(0, 10)}T00:00:00Z`)) / 86_400_000);
}

function SeloRecorrente() { return <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">Recorrente · todo mês</span>; }
function SeloAtraso({ conta }: { conta: ContaPagar }) {
  if (!conta.diasAtraso) return null;
  return <span className="rounded-full bg-gold/25 px-2 py-0.5 text-xs font-semibold text-ink">Pago com {textoAtraso(conta.diasAtraso)}</span>;
}

function digitosDe(texto: string) { return texto.replace(/\D/g, "") || undefined; }

/** Mesma regra do servidor: metade para cada data; o centavo que sobrar fica no 1º boleto. */
function dividirEmDuas(total: number): [number, number] {
  const centavos = Math.round(total * 100);
  const segunda = Math.floor(centavos / 2);
  return [(centavos - segunda) / 100, segunda / 100];
}

export type { ContaPagar };

export function ContasPagar() {
  const [contas, setContas] = useState<ContaPagar[]>([]);
  const [mostrarFormulario, setMostrarFormulario] = useState(false);
  const [filtroStatus, setFiltroStatus] = useState("TODOS");
  const [filtroCategoria, setFiltroCategoria] = useState("TODAS");
  const [busca, setBusca] = useState("");
  const [contaPagamento, setContaPagamento] = useState<ContaPagar | null>(null);
  const [contaEdicao, setContaEdicao] = useState<ContaPagar | null>(null);
  const [contaExclusao, setContaExclusao] = useState<ContaPagar | null>(null);
  const [visao, setVisao] = useState<"fornecedores" | "lista" | "calendario" | "atrasados">("fornecedores");
  const [contaJuros, setContaJuros] = useState<ContaPagar | null>(null);
  const [contaDesfazer, setContaDesfazer] = useState<ContaPagar | null>(null);
  const [erro, setErro] = useState("");

  async function carregar() {
    try { setContas(await api<ContaPagar[]>("/contas-pagar")); setErro(""); }
    catch (e) { setErro(e instanceof ErroApi ? e.message : "Não foi possível carregar as contas."); }
  }

  useEffect(() => { carregar(); }, []);

  const visiveis = useMemo(() => contas.filter((conta) => {
    const texto = `${conta.fornecedor} ${conta.descricao} ${conta.categoria}`.toLowerCase();
    return (filtroStatus === "TODOS" || conta.status === filtroStatus || (filtroStatus === "PAGO_ATRASO" && (conta.diasAtraso ?? 0) > 0))
      && (filtroCategoria === "TODAS" || conta.categoria === filtroCategoria)
      && texto.includes(busca.toLowerCase());
  }), [busca, contas, filtroCategoria, filtroStatus]);

  const resumo = useMemo(() => ({
    total: visiveis.reduce((soma, conta) => soma + Number(conta.valor), 0),
    pago: visiveis.reduce((soma, conta) => soma + Number(conta.valorPago || 0), 0),
    aberto: visiveis.reduce((soma, conta) => soma + Number(conta.saldo ?? Number(conta.valor) - Number(conta.valorPago || 0)), 0),
    vencidas: visiveis.filter((conta) => conta.status === "VENCIDO").length,
    juros: visiveis.reduce((soma, conta) => soma + Number(conta.juros || 0), 0),
  }), [visiveis]);

  function atualizarConta(atualizada: ContaPagar) {
    setContas((atuais) => atuais.map((conta) => conta.id === atualizada.id ? { ...conta, ...atualizada } : conta));
    setContaPagamento(null);
    setContaEdicao(null);
    // Status "vencido" é calculado no servidor: recarrega para manter tudo certo
    carregar();
  }

  // Calendário usa a busca e a categoria, mas mostra todos os status (menos cancelada)
  const doCalendario = useMemo(() => contas.filter((conta) => {
    const texto = `${conta.fornecedor} ${conta.descricao} ${conta.categoria}`.toLowerCase();
    return conta.status !== "CANCELADO"
      && (filtroCategoria === "TODAS" || conta.categoria === filtroCategoria)
      && texto.includes(busca.toLowerCase());
  }), [busca, contas, filtroCategoria]);

  const acoes = {
    onPagar: (conta: ContaPagar) => setContaPagamento(conta),
    onAlterar: (conta: ContaPagar) => setContaEdicao(conta),
    onExcluir: (conta: ContaPagar) => setContaExclusao(conta),
    onJuros: (conta: ContaPagar) => setContaJuros(conta),
    onDesfazer: (conta: ContaPagar) => setContaDesfazer(conta),
  };

  return <div className="flex flex-col gap-5">
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <p className="text-muted text-sm">Controle financeiro · {visao === "lista" ? `${visiveis.length} lançamento(s) visível(is)` : visao === "fornecedores" ? "toque no fornecedor para ver os boletos dele" : visao === "atrasados" ? "boletos pagos depois do vencimento e os juros cobrados" : "contas por dia de vencimento (dias úteis)"}</p>
      <div className="flex flex-col gap-2 sm:flex-row">
        <div role="tablist" aria-label="Forma de ver as contas" className="grid grid-cols-2 rounded-xl border border-border bg-white p-1 sm:grid-cols-4">
          <button type="button" role="tab" aria-selected={visao === "fornecedores"} onClick={() => setVisao("fornecedores")} className={`flex h-12 items-center justify-center gap-2 rounded-lg px-3 text-sm font-semibold [&_svg]:shrink-0 ${visao === "fornecedores" ? "bg-ink text-white" : "text-ink hover:bg-background"}`}><IconeCaminhao tamanho={18} />Fornecedores</button>
          <button type="button" role="tab" aria-selected={visao === "lista"} onClick={() => setVisao("lista")} className={`flex h-12 items-center justify-center gap-2 rounded-lg px-3 text-sm font-semibold [&_svg]:shrink-0 ${visao === "lista" ? "bg-ink text-white" : "text-ink hover:bg-background"}`}><IconeLista tamanho={18} />Todas</button>
          <button type="button" role="tab" aria-selected={visao === "calendario"} onClick={() => setVisao("calendario")} className={`flex h-12 items-center justify-center gap-2 rounded-lg px-3 text-sm font-semibold [&_svg]:shrink-0 ${visao === "calendario" ? "bg-ink text-white" : "text-ink hover:bg-background"}`}><IconeCalendario tamanho={18} />Calendário</button>
          <button type="button" role="tab" aria-selected={visao === "atrasados"} onClick={() => setVisao("atrasados")} className={`flex h-12 items-center justify-center gap-2 rounded-lg px-3 text-sm font-semibold [&_svg]:shrink-0 ${visao === "atrasados" ? "bg-ink text-white" : "text-ink hover:bg-background"}`}>Pagos com atraso</button>
        </div>
        <Button tamanho="grande" onClick={() => setMostrarFormulario(true)}>Nova conta a pagar</Button>
      </div>
    </div>
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-5"><Resumo titulo="Total lançado" valor={formatarMoeda(resumo.total)} /><Resumo titulo="Já pago" valor={formatarMoeda(resumo.pago)} /><Resumo titulo="Saldo em aberto" valor={formatarMoeda(resumo.aberto)} /><Resumo titulo="Vencidas" valor={String(resumo.vencidas)} alerta={resumo.vencidas > 0} /><div className="col-span-2 lg:col-span-1"><Resumo titulo="Juros / multas pagos" valor={formatarMoeda(resumo.juros)} alerta={resumo.juros > 0} /></div></div>
    {mostrarFormulario && <FormularioContaPagar onCancelar={() => setMostrarFormulario(false)} onCriado={() => { setMostrarFormulario(false); carregar(); }} />}
    <Card><div className={`grid grid-cols-1 gap-3 ${visao === "lista" ? "md:grid-cols-[1fr_190px_190px]" : "md:grid-cols-[1fr_190px]"}`}><Input placeholder="Buscar fornecedor, descrição ou categoria..." value={busca} onChange={(e) => setBusca(e.target.value)} /><select aria-label="Filtrar por status" value={filtroStatus} onChange={(e) => setFiltroStatus(e.target.value)} className={`h-11 rounded-lg border border-border bg-white px-3.5 text-sm ${visao === "lista" ? "" : "hidden"}`}><option value="TODOS">Todos os status</option><option value="PENDENTE">Pendentes</option><option value="PARCIAL">Parciais</option><option value="VENCIDO">Vencidas</option><option value="PAGO">Pagas</option><option value="PAGO_ATRASO">Pagas com atraso</option><option value="CANCELADO">Canceladas</option></select><select value={filtroCategoria} onChange={(e) => setFiltroCategoria(e.target.value)} className="h-11 rounded-lg border border-border bg-white px-3.5 text-sm"><option value="TODAS">Todas as categorias</option>{CATEGORIAS.map((categoria) => <option key={categoria} value={categoria}>{categoria}</option>)}</select></div></Card>
    {erro && <p className="rounded-lg bg-danger/10 px-4 py-3 text-sm text-danger">{erro}</p>}
    {visao === "calendario" && <CalendarioContas contas={doCalendario} {...acoes} />}
    {visao === "fornecedores" && <ListaPorFornecedor contas={doCalendario} {...acoes} onMudou={carregar} />}
    {visao === "atrasados" && <PagosComAtraso contas={doCalendario} onJuros={acoes.onJuros} />}
    {visao === "lista" && <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">{visiveis.map((conta) => <CartaoConta key={conta.id} conta={conta} onPagar={() => acoes.onPagar(conta)} onAlterar={() => acoes.onAlterar(conta)} onExcluir={() => acoes.onExcluir(conta)} onJuros={() => acoes.onJuros(conta)} onDesfazer={() => acoes.onDesfazer(conta)} onMudou={carregar} />)}</div>}
    {visao === "lista" && visiveis.length === 0 && <Card className="text-center py-12"><p className="font-display text-2xl uppercase text-ink">Nenhuma conta encontrada</p><p className="text-muted text-sm mt-2">Ajuste os filtros ou lance uma nova conta.</p></Card>}
    {contaPagamento && <ModalPagamento conta={contaPagamento} onFechar={() => setContaPagamento(null)} onAtualizado={atualizarConta} />}
    {contaEdicao && <ModalAlterarConta conta={contaEdicao} todas={contas} onFechar={() => setContaEdicao(null)} onAtualizado={atualizarConta} />}
    {contaDesfazer && <ModalDesfazerPagamento conta={contaDesfazer} onFechar={() => setContaDesfazer(null)} onFeito={() => { setContaDesfazer(null); carregar(); }} />}
    {contaJuros && <ModalJuros conta={contaJuros} onFechar={() => setContaJuros(null)} onSalvo={() => { setContaJuros(null); carregar(); }} />}
    {contaExclusao && <ModalExcluirConta conta={contaExclusao} onFechar={() => setContaExclusao(null)} onExcluido={() => { setContas((atuais) => atuais.filter((c) => c.id !== contaExclusao.id)); setContaExclusao(null); carregar(); }} />}
  </div>;
}

function Resumo({ titulo, valor, alerta = false }: { titulo: string; valor: string; alerta?: boolean }) { return <Card className={alerta ? "border-danger/30" : ""}><p className="text-xs text-muted">{titulo}</p><p className={`font-display text-2xl mt-1 ${alerta ? "text-danger" : "text-ink"}`}>{valor}</p></Card>; }
function Info({ label, valor }: { label: string; valor: string }) { return <div><p className="text-xs text-muted">{label}</p><p className="font-semibold text-ink mt-1">{valor}</p></div>; }

function CartaoConta({ conta, onPagar, onAlterar, onExcluir, onJuros, onDesfazer, onMudou }: { conta: ContaPagar; onPagar: () => void; onAlterar: () => void; onExcluir: () => void; onJuros: () => void; onDesfazer: () => void; onMudou: () => void }) {
  const original = textoBoletoOriginal(conta); const juros = Number(conta.juros || 0);
  const paga = conta.status === "PAGO"; const cancelada = conta.status === "CANCELADO"; const saldo = conta.saldo ?? Number(conta.valor) - Number(conta.valorPago || 0);
  return <Card className={cancelada ? "opacity-60" : ""}><div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between"><div><div className="flex flex-wrap items-center gap-2"><p className="font-display text-xl uppercase text-ink">{conta.fornecedor}</p><StatusBadge status={statusVisivel(conta)} />{conta.funcionarioId && <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">Salário de sábado</span>}{conta.recorrente && <SeloRecorrente />}<SeloAtraso conta={conta} /></div><p className="text-sm text-ink mt-1">{conta.descricao}</p>{conta.funcionarioId && <DetalheSalario conta={conta} />}<p className="text-xs text-muted mt-1">{conta.categoria}{conta.funcionario?.chavePix && ` · Pix: ${conta.funcionario.chavePix}`}</p>{conta.codigoBarras && <p className="mt-1 break-all font-mono text-[11px] text-muted" title="Código de barras do boleto">▮▯▮ {conta.codigoBarras}</p>}</div><div className="sm:text-right"><p className="text-xs text-muted">Valor da conta</p><p className="font-display text-2xl text-ink">{formatarMoeda(conta.valor)}</p></div></div><div className="mt-4 grid grid-cols-3 gap-3 border-t border-border pt-4 text-sm"><Info label="Lançamento" valor={formatarDataCalendario(conta.dataLancamento)} /><div><p className="text-xs text-muted">Vencimento</p><p className="font-semibold text-ink mt-1">{formatarDataCalendario(conta.vencimento)}</p>{original && <p className="text-[11px] text-muted">boleto: {original}</p>}</div><div><p className="text-xs text-muted">Pagamento</p><p className={`font-semibold mt-1 ${conta.diasAtraso ? "text-danger" : "text-ink"}`}>{conta.dataPagamento ? formatarData(conta.dataPagamento).slice(0, 10) : "—"}</p>{!!conta.diasAtraso && <p className="text-[11px] text-danger">{textoAtraso(conta.diasAtraso)}</p>}</div></div><div className="mt-3 grid grid-cols-3 gap-3 text-sm"><Info label="Pago" valor={formatarMoeda(conta.valorPago || 0)} /><Info label="Saldo" valor={formatarMoeda(saldo)} /><div><p className="text-xs text-muted">Juros / multa</p><p className={`font-semibold mt-1 ${juros > 0 ? "text-danger" : "text-ink"}`}>{formatarMoeda(juros)}</p>{Number(conta.valorPago || 0) > 0 && <button type="button" onClick={onJuros} className="text-[11px] font-semibold text-primary underline-offset-2 hover:underline">{juros > 0 ? "Alterar juros" : "Lançar juros"}</button>}</div></div>{(conta.dataPagamento || conta.formaPagamento || conta.observacoes) && <div className="mt-3 rounded-lg bg-background px-3 py-2 text-xs text-muted">{conta.dataPagamento && `Último pagamento registrado: ${formatarData(conta.dataPagamento).slice(0, 10)}`}{conta.formaPagamento && ` · ${conta.formaPagamento}`}{conta.observacoes && <span className="block mt-1">Obs.: {conta.observacoes}</span>}</div>}<div className="mt-3 flex flex-wrap items-center gap-1.5"><ListaAnexos anexos={conta.anexos ?? []} onExcluido={onMudou} /><BotaoAnexar contaPagarId={conta.id} tipo={conta.funcionarioId ? "RECIBO_ASSINADO" : "COMPROVANTE"} rotulo={conta.funcionarioId ? "Anexar recibo assinado" : "Anexar comprovante"} onEnviado={onMudou} /></div><div className="mt-4 flex flex-wrap gap-2">{!paga && !cancelada && <Button className="w-full sm:w-auto" onClick={onPagar}>{Number(conta.valorPago || 0) > 0 ? "Registrar pagamento restante" : "Registrar pagamento"}</Button>}{!conta.funcionarioId && Number(conta.valorPago || 0) > 0 && <Button variante="secundaria" className="flex-1 sm:flex-none" onClick={onDesfazer}>Desfazer pagamento</Button>}<Button variante="secundaria" className="flex-1 sm:flex-none" onClick={onAlterar}><IconeLapis tamanho={16} />Alterar</Button><Button variante="secundaria" className="flex-1 !text-danger hover:!bg-danger/5 sm:flex-none" onClick={onExcluir}><IconeLixeira tamanho={16} />Excluir</Button></div></Card>;
}

const ROTULO_DESCONTO: Record<string, string> = { ADIANTAMENTO: "Adiantamento", VALE: "Vale", CARNE: "Carne / produtos", OUTRO: "Outro desconto" };

/** Salário de sábado: mostra o salário cheio e por que teve desconto. */
function DetalheSalario({ conta }: { conta: ContaPagar }) {
  const descontos = conta.descontos ?? [];
  if (descontos.length === 0) return null;
  const bruto = Number(conta.salarioBruto ?? conta.valor);
  const total = descontos.reduce((t, d) => t + Number(d.valor), 0);
  return (
    <details className="mt-2 max-w-md rounded-lg border border-danger/20 bg-danger/[0.04] px-3 py-2 text-sm">
      <summary className="cursor-pointer font-semibold text-danger">Por que tem desconto? ({descontos.length} · − {formatarMoeda(total)})</summary>
      <ul className="mt-2 divide-y divide-border">
        <li className="flex justify-between gap-3 py-1.5"><span className="text-ink">Salário cheio</span><strong className="whitespace-nowrap text-ink">{formatarMoeda(bruto)}</strong></li>
        {descontos.map((d) => (
          <li key={d.id} className="flex justify-between gap-3 py-1.5">
            <span className="min-w-0 text-ink">
              {ROTULO_DESCONTO[d.tipo] ?? d.tipo}
              <span className="block text-xs text-muted">Pegou em {formatarDataCalendario(d.data)}{d.descricao ? ` · ${d.descricao}` : ""}</span>
            </span>
            <strong className="whitespace-nowrap text-danger">− {formatarMoeda(Number(d.valor))}</strong>
          </li>
        ))}
        <li className="flex justify-between gap-3 py-1.5"><span className="font-semibold text-ink">A pagar no sábado</span><strong className="whitespace-nowrap text-ink">{formatarMoeda(Number(conta.valor))}</strong></li>
      </ul>
      <p className="mt-1 text-xs text-muted">Os descontos são lançados na aba Funcionários.</p>
    </details>
  );
}

function FormularioContaPagar({ onCancelar, onCriado }: { onCancelar: () => void; onCriado: () => void }) {
  const [fornecedor, setFornecedor] = useState(""); const [descricao, setDescricao] = useState(""); const [categoria, setCategoria] = useState(CATEGORIAS[0]); const [valor, setValor] = useState(""); const [dataLancamento, setDataLancamento] = useState(hojeISO()); const [vencimento, setVencimento] = useState(""); const [dividido, setDividido] = useState(false); const [segundoVencimento, setSegundoVencimento] = useState(""); const [observacoes, setObservacoes] = useState(""); const [erro, setErro] = useState(""); const [enviando, setEnviando] = useState(false);
  const [codigoBarras, setCodigoBarras] = useState(""); const [codigoBarras2, setCodigoBarras2] = useState(""); const [confirmarDuplicado, setConfirmarDuplicado] = useState(false);
  const [recorrente, setRecorrente] = useState(false);
  /** Fornecedor recorrente: já marca "todo mês" e sugere o dia e o valor de costume */
  function escolherFornecedor(f: { categoriaPadrao: string; recorrente?: boolean; diaVencimento?: number | null; valorRecorrente?: string | number | null }) {
    setCategoria(f.categoriaPadrao);
    if (!f.recorrente) return;
    setRecorrente(true); setDividido(false);
    if (f.valorRecorrente && !valor) setValor(String(Number(f.valorRecorrente)));
    if (f.diaVencimento && !vencimento) {
      const hoje = hojeISO(); const [a, m] = [Number(hoje.slice(0, 4)), Number(hoje.slice(5, 7)) - 1];
      const noMes = (ano: number, mes: number) => { const ultimo = new Date(Date.UTC(ano, mes + 1, 0)).getUTCDate(); return new Date(Date.UTC(ano, mes, Math.min(f.diaVencimento!, ultimo))).toISOString().slice(0, 10); };
      const desteMes = noMes(a, m);
      setVencimento(desteMes >= hoje ? desteMes : noMes(a, m + 1));
    }
  }
  const aviso1 = avisoDiaUtil(vencimento); const aviso2 = dividido ? avisoDiaUtil(segundoVencimento) : null;
  const parcelas = dividirEmDuas(Number(valor) || 0);
  // Avisa enquanto digita: mesmo código de barras (bloqueia) ou mesmo fornecedor + valor + vencimento (pede confirmação)
  const duplicidade = useDuplicidade("/contas-pagar/duplicadas", { codigoBarras: digitosDe(codigoBarras), codigoBarras2: dividido ? digitosDe(codigoBarras2) : undefined, ...(dividido ? {} : { fornecedor, valor: Number(valor) || undefined, vencimento }) });
  async function aoEnviar(evento: FormEvent, ignorarAviso = false) { evento.preventDefault(); setErro(""); if (dividido && segundoVencimento <= vencimento) { setErro("A segunda data do boleto precisa ser depois da primeira."); return; } setEnviando(true); try { await api("/contas-pagar", { method: "POST", body: { fornecedor, descricao, categoria, valor: Number(valor), dataLancamento, vencimento, segundoVencimento: dividido ? segundoVencimento : undefined, observacoes: observacoes || undefined, codigoBarras: codigoBarras || null, codigoBarras2: dividido ? codigoBarras2 || null : null, recorrente: !dividido && recorrente, ignorarAviso } }); onCriado(); } catch (e) { setConfirmarDuplicado(podeConfirmarDuplicado(e)); setErro(e instanceof ErroApi ? e.message : "Erro ao lançar conta."); } finally { setEnviando(false); } }
  return <Card><div className="flex items-center justify-between mb-4"><div><p className="font-display text-2xl uppercase text-ink">Novo lançamento</p><p className="text-sm text-muted mt-1">Registre todos os dados para acompanhar o pagamento.</p></div><button type="button" onClick={onCancelar} className="text-2xl text-muted">×</button></div><form onSubmit={aoEnviar} className="grid grid-cols-1 gap-4 sm:grid-cols-2"><CampoFornecedor valor={fornecedor} onMudar={setFornecedor} onEscolher={escolherFornecedor} /><Input label="Descrição" value={descricao} onChange={(e) => setDescricao(e.target.value)} required /><div className="flex flex-col gap-1.5"><label htmlFor="nova-conta-categoria" className="text-sm font-medium text-ink">Tipo de conta (categoria)</label><select id="nova-conta-categoria" value={categoria} onChange={(e) => setCategoria(e.target.value)} className="h-11 rounded-lg border border-border bg-white px-3.5 text-sm">{CATEGORIAS.map((c) => <option key={c}>{c}</option>)}</select></div><Input label="Valor total (R$)" type="number" min="0.01" step="0.01" value={valor} onChange={(e) => setValor(e.target.value)} required /><Input label="Data do lançamento" type="date" value={dataLancamento} onChange={(e) => setDataLancamento(e.target.value)} required /><div><Input label={dividido ? "1ª data de vencimento (do boleto)" : "Data de vencimento (do boleto)"} type="date" value={vencimento} onChange={(e) => setVencimento(e.target.value)} required />{aviso1 && <p className="mt-1 rounded-lg bg-gold/15 px-2.5 py-1.5 text-xs text-ink">{aviso1.texto}</p>}</div>
{!dividido && <label className={`flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border-2 p-3 sm:col-span-2 ${recorrente ? "border-primary/30 bg-primary/[0.04]" : "border-border"}`}><input type="checkbox" checked={recorrente} onChange={(e) => setRecorrente(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-primary" /><span><span className="block text-sm font-semibold text-ink">Conta recorrente (todo mês)</span><span className="block text-xs text-muted">Água, luz, internet/Wi-Fi, aluguel... A conta do mês seguinte é lançada sozinha, no mesmo dia e com o mesmo valor. Quando chegar, é só conferir o valor em Alterar.</span></span></label>}
<div className="sm:col-span-2">{!dividido ? <button type="button" onClick={() => { setDividido(true); setRecorrente(false); }} className="inline-flex min-h-11 items-center gap-2 rounded-lg border-2 border-dashed border-border px-4 text-sm font-semibold text-primary hover:border-primary hover:bg-primary/5">+ Boleto dividido? Adicionar 2ª data</button> : <div className="rounded-xl border-2 border-primary/25 bg-primary/5 p-4"><div className="flex items-start justify-between gap-3"><div><p className="font-semibold text-ink">Boleto dividido em 2</p><p className="text-xs text-muted mt-0.5">O valor total é dividido ao meio entre as duas datas.</p></div><button type="button" onClick={() => { setDividido(false); setSegundoVencimento(""); }} className="min-h-9 shrink-0 rounded-lg px-3 text-sm font-semibold text-muted hover:bg-white hover:text-danger">Remover 2ª data</button></div><div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2"><div><Input label="2ª data de vencimento" type="date" min={vencimento || undefined} value={segundoVencimento} onChange={(e) => setSegundoVencimento(e.target.value)} required />{aviso2 && <p className="mt-1 rounded-lg bg-gold/15 px-2.5 py-1.5 text-xs text-ink">{aviso2.texto}</p>}</div><div className="flex flex-col justify-end gap-1 rounded-lg bg-white px-3.5 py-2.5 text-sm"><p className="flex justify-between gap-2"><span className="text-muted">1º boleto{vencimento && ` · ${formatarDataCalendario(vencimento)}`}</span><strong className="text-ink">{formatarMoeda(parcelas[0])}</strong></p><p className="flex justify-between gap-2"><span className="text-muted">2º boleto{segundoVencimento && ` · ${formatarDataCalendario(segundoVencimento)}`}</span><strong className="text-ink">{formatarMoeda(parcelas[1])}</strong></p></div></div></div>}</div><div className="sm:col-span-2"><Input label={dividido ? "Código de barras do 1º boleto (opcional)" : "Código de barras / linha digitável (opcional)"} inputMode="numeric" placeholder="Digite ou cole os números do boleto" value={codigoBarras} onChange={(e) => setCodigoBarras(e.target.value)} />{dividido && <div className="mt-3"><Input label="Código de barras do 2º boleto (opcional)" inputMode="numeric" placeholder="Números do 2º boleto" value={codigoBarras2} onChange={(e) => setCodigoBarras2(e.target.value)} /></div>}<p className="mt-1 text-xs text-muted">Com o código, o sistema não deixa lançar o mesmo boleto duas vezes e dá para conferir com o papel.</p></div><div className="sm:col-span-2"><AvisoDuplicidade resultado={duplicidade} tipo="esta conta" /></div><div className="sm:col-span-2"><label className="text-sm font-medium text-ink">Observações</label><textarea value={observacoes} onChange={(e) => setObservacoes(e.target.value)} rows={3} placeholder="Nota fiscal, centro de custo, detalhes..." className="mt-1.5 w-full rounded-lg border border-border bg-white px-3.5 py-3 text-sm outline-none focus:border-primary" /></div>{erro && <div className="sm:col-span-2"><p role="alert" className="text-sm text-danger">{erro}</p>{confirmarDuplicado && <Button type="button" variante="secundaria" className="mt-2" disabled={enviando} onClick={(e) => aoEnviar(e as unknown as FormEvent, true)}>É outra conta — lançar mesmo assim</Button>}</div>}<div className="flex gap-2 sm:col-span-2"><Button type="button" variante="secundaria" onClick={onCancelar} className="flex-1">Cancelar</Button><Button type="submit" disabled={enviando || duplicidade.bloqueio.length > 0} className="flex-1">{enviando ? "Salvando..." : dividido ? "Salvar os 2 boletos" : "Salvar lançamento"}</Button></div></form></Card>;
}

function ModalPagamento({ conta, onFechar, onAtualizado }: { conta: ContaPagar; onFechar: () => void; onAtualizado: (conta: ContaPagar) => void }) {
  const saldo = Number(conta.saldo ?? Number(conta.valor) - Number(conta.valorPago || 0)); const [valorPago, setValorPago] = useState(String(saldo)); const [formaPagamento, setFormaPagamento] = useState(FORMAS_PAGAMENTO[1]); const [erro, setErro] = useState(""); const [enviando, setEnviando] = useState(false);
  const [comprovante, setComprovante] = useState<File | null>(null); const [pagoSemArquivo, setPagoSemArquivo] = useState<ContaPagar | null>(null);
  const [dataPagamento, setDataPagamento] = useState(dataLocalISO());
  const [juros, setJuros] = useState("");
  const atraso = conta.funcionarioId ? 0 : Math.max(diasEntre(conta.vencimento, dataPagamento), 0);
  const original = textoBoletoOriginal(conta);
  async function salvar(evento: FormEvent) {
    evento.preventDefault(); setErro(""); setEnviando(true);
    try {
      // Se o pagamento já foi salvo e só o arquivo falhou, tenta enviar só o arquivo de novo
      const atualizada = pagoSemArquivo ?? await api<ContaPagar>(`/contas-pagar/${conta.id}/pagar`, { method: "PATCH", body: { valorPago: Number(valorPago), formaPagamento, dataPagamento, juros: Number(juros) || 0 } });
      if (comprovante) {
        try { await enviarAnexo(conta.id, conta.funcionarioId ? "RECIBO_ASSINADO" : "COMPROVANTE", comprovante); }
        catch (e) { setPagoSemArquivo(atualizada); setErro(`Pagamento registrado, mas o arquivo não foi enviado: ${e instanceof ErroApi ? e.message : "tente de novo"}.`); return; }
      }
      onAtualizado(atualizada);
    } catch (e) { setErro(e instanceof ErroApi ? e.message : "Erro ao registrar pagamento."); } finally { setEnviando(false); }
  }
  return <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/50 sm:items-center sm:px-4"><Card className="max-h-[94vh] w-full max-w-lg overflow-y-auto rounded-b-none sm:rounded-b-card"><div className="flex items-start justify-between"><div><p className="font-display text-2xl uppercase text-ink">Registrar pagamento</p><p className="text-sm text-muted mt-1">{conta.fornecedor} · {conta.descricao}</p></div><button type="button" onClick={onFechar} className="text-2xl text-muted">×</button></div><div className="mt-5 grid grid-cols-2 gap-3 rounded-lg bg-background p-4 sm:grid-cols-4"><Info label="Valor total" valor={formatarMoeda(conta.valor)} /><Info label="Saldo atual" valor={formatarMoeda(saldo)} /><Info label="Lançada em" valor={formatarDataCalendario(conta.dataLancamento)} /><div><p className="text-xs text-muted">Vencimento</p><p className="font-semibold text-ink mt-1">{formatarDataCalendario(conta.vencimento)}</p>{original && <p className="text-[11px] text-muted">boleto: {original}</p>}</div></div><form onSubmit={salvar} className="mt-5 flex flex-col gap-4"><Input label="Valor pago agora (R$)" type="number" min="0.01" max={saldo} step="0.01" value={valorPago} onChange={(e) => setValorPago(e.target.value)} required /><div className="flex flex-col gap-1.5"><label className="text-sm font-medium text-ink">Forma de pagamento</label><select value={formaPagamento} onChange={(e) => setFormaPagamento(e.target.value)} className="h-11 rounded-lg border border-border bg-white px-3.5 text-sm">{FORMAS_PAGAMENTO.map((forma) => <option key={forma}>{forma}</option>)}</select></div><div><Input label="Data do pagamento" type="date" value={dataPagamento} onChange={(e) => setDataPagamento(e.target.value)} required /><p className="mt-1 text-xs text-muted">{dataPagamento > dataLocalISO() ? `Fica agendado: só entra no fechamento do caixa no dia ${formatarDataCalendario(dataPagamento)}.` : dataPagamento < dataLocalISO() ? "Pagamento feito num dia anterior: entra no fechamento desse dia." : "Pago hoje: entra no fechamento de hoje."}</p></div>{atraso > 0 ? <div className="rounded-xl border-2 border-danger/30 bg-danger/[0.05] p-3"><p className="text-sm font-semibold text-danger">Pago com {textoAtraso(atraso)} (venceu {formatarDataCalendario(conta.vencimento)})</p><div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2"><Input label="Juros / multa cobrados (R$)" type="number" inputMode="decimal" min="0" step="0.01" placeholder="0,00" value={juros} onChange={(e) => setJuros(e.target.value)} /><div className="flex flex-col justify-end rounded-lg bg-white px-3 py-2 text-sm"><p className="flex justify-between gap-2"><span className="text-muted">Valor da conta</span><span className="text-ink">{formatarMoeda(Number(valorPago) || 0)}</span></p><p className="flex justify-between gap-2"><span className="text-muted">+ Juros / multa</span><span className="text-danger">{formatarMoeda(Number(juros) || 0)}</span></p><p className="flex justify-between gap-2 border-t border-border pt-1 font-semibold"><span className="text-ink">Total que saiu</span><span className="text-ink">{formatarMoeda((Number(valorPago) || 0) + (Number(juros) || 0))}</span></p></div></div><p className="mt-1 text-xs text-muted">Os juros ficam separados do valor da conta e aparecem em "Pagos com atraso".</p></div> : <details className="text-sm"><summary className="cursor-pointer text-muted">Teve juros ou multa?</summary><div className="mt-2"><Input label="Juros / multa (R$)" type="number" inputMode="decimal" min="0" step="0.01" placeholder="0,00" value={juros} onChange={(e) => setJuros(e.target.value)} /></div></details>}<CampoArquivo arquivo={comprovante} onChange={setComprovante} rotulo={conta.funcionarioId ? "Recibo assinado (opcional)" : "Comprovante do pagamento (opcional)"} dica={conta.funcionarioId ? "Foto do recibo assinado pelo funcionário" : "Foto do comprovante ou PDF do banco"} />{erro && <p className="text-sm text-danger">{erro}</p>}<div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end"><Button type="button" variante="secundaria" onClick={pagoSemArquivo ? () => onAtualizado(pagoSemArquivo) : onFechar}>{pagoSemArquivo ? "Fechar sem o arquivo" : "Cancelar"}</Button><Button type="submit" disabled={enviando}>{enviando ? "Salvando..." : pagoSemArquivo ? "Enviar o arquivo de novo" : "Confirmar pagamento"}</Button></div></form></Card></div>;
}

function ModalBase({ titulo, subtitulo, onFechar, children, largura = "max-w-lg" }: { titulo: string; subtitulo?: string; onFechar: () => void; children: React.ReactNode; largura?: string }) {
  return <Janela titulo={titulo} subtitulo={subtitulo} onFechar={onFechar} largura={largura}>{children}</Janela>;
}

const SUFIXO_BOLETO = / \(boleto [12]\/2\)$/;
const somarDias = (iso: string, dias: number) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + dias); return d.toISOString().slice(0, 10); };

function ModalAlterarConta({ conta, todas, onFechar, onAtualizado }: { conta: ContaPagar; todas: ContaPagar[]; onFechar: () => void; onAtualizado: (conta: ContaPagar) => void }) {
  // Partes do mesmo boleto (quando dividido em 2), em ordem de vencimento
  const partes = useMemo(() => {
    if (!conta.grupoBoleto) return [conta];
    const grupo = todas.filter((c) => c.grupoBoleto === conta.grupoBoleto && c.status !== "CANCELADO");
    return (grupo.length ? grupo : [conta]).sort((a, b) => a.vencimento.localeCompare(b.vencimento) || a.descricao.localeCompare(b.descricao));
  }, [conta, todas]);
  const temPagamento = partes.some((p) => Number(p.valorPago || 0) > 0 || p.status === "PAGO");
  const podeDividir = !conta.funcionarioId && !temPagamento;
  const [p1, p2] = partes;

  const [fornecedor, setFornecedor] = useState(conta.fornecedor);
  const [descricao, setDescricao] = useState(podeDividir ? conta.descricao.replace(SUFIXO_BOLETO, "") : conta.descricao);
  const [categoria, setCategoria] = useState(conta.categoria);
  const [dataLancamento, setDataLancamento] = useState(conta.dataLancamento.slice(0, 10));
  const [observacoes, setObservacoes] = useState(conta.observacoes ?? "");
  const [quantidade, setQuantidade] = useState<1 | 2>(partes.length === 2 ? 2 : 1);
  const totalAtual = partes.reduce((t, p) => t + Number(p.valor), 0);
  const [boletos, setBoletos] = useState(() =>
    partes.length === 2 && podeDividir
      ? [p1, p2].map((p) => ({ vencimento: (p.vencimentoOriginal ?? p.vencimento).slice(0, 10), valor: String(Number(p.valor)), codigoBarras: p.codigoBarras ?? "" }))
      : [{ vencimento: (conta.vencimentoOriginal ?? conta.vencimento).slice(0, 10), valor: String(Number(conta.valor)), codigoBarras: conta.codigoBarras ?? "" }]
  );
  const [confirmarDuplicado, setConfirmarDuplicado] = useState(false);
  const [recorrente, setRecorrente] = useState(!!conta.recorrente);
  const podeRecorrente = !conta.funcionarioId;
  const duplicidade = useDuplicidade("/contas-pagar/duplicadas", { codigoBarras: digitosDe(boletos[0].codigoBarras), fornecedor, valor: Number(boletos[0].valor) || undefined, vencimento: boletos[0].vencimento, ignorarId: conta.id });
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);
  const jaPago = Number(conta.valorPago || 0);

  function mudarBoleto(i: number, campo: "vencimento" | "valor" | "codigoBarras", valor: string) {
    setBoletos((atual) => atual.map((b, j) => (j === i ? { ...b, [campo]: valor } : b)));
  }

  function escolherQuantidade(q: 1 | 2) {
    if (q === quantidade) return;
    setQuantidade(q);
    setBoletos((atual) => {
      const total = atual.reduce((t, b) => t + (Number(b.valor) || 0), 0);
      if (q === 2) {
        const cent = Math.round(total * 100);
        const segunda = Math.floor(cent / 2);
        return [
          { ...atual[0], valor: String((cent - segunda) / 100) },
          { vencimento: somarDias(atual[0].vencimento, 30), valor: String(segunda / 100), codigoBarras: "" },
        ];
      }
      return [{ ...atual[0], valor: String(Math.round(total * 100) / 100) }];
    });
  }

  const totalNovo = boletos.reduce((t, b) => t + (Number(b.valor) || 0), 0);
  const usarBoletos = podeDividir && (quantidade === 2 || partes.length === 2);

  async function salvar(evento: FormEvent, ignorarAviso = false) {
    evento.preventDefault(); setErro(""); setEnviando(true);
    try {
      if (usarBoletos) {
        if (quantidade === 2 && boletos[1].vencimento < boletos[0].vencimento) { setErro("A data do 2º boleto precisa ser depois da do 1º."); return; }
        const r = await api<ContaPagar[]>(`/contas-pagar/${conta.id}/boletos`, {
          method: "PUT",
          body: {
            fornecedor, descricao, categoria, dataLancamento, observacoes: observacoes || null,
            boletos: boletos.slice(0, quantidade).map((b) => ({ vencimento: b.vencimento, valor: Number(b.valor), codigoBarras: b.codigoBarras || null })),
          },
        });
        if (podeRecorrente && quantidade === 1 && recorrente !== !!conta.recorrente) await api(`/contas-pagar/${conta.id}/recorrencia`, { method: "PATCH", body: { ativa: recorrente } });
        onAtualizado(r[0]);
      } else {
        const b = boletos[0];
        const atualizada = await api<ContaPagar>(`/contas-pagar/${conta.id}`, { method: "PUT", body: { fornecedor, descricao, categoria, valor: Number(b.valor), dataLancamento, vencimento: b.vencimento, observacoes: observacoes || null, codigoBarras: b.codigoBarras || null, ignorarAviso } });
        if (podeRecorrente && recorrente !== !!conta.recorrente) await api(`/contas-pagar/${conta.id}/recorrencia`, { method: "PATCH", body: { ativa: recorrente } });
        onAtualizado(atualizada);
      }
    } catch (e) { setConfirmarDuplicado(podeConfirmarDuplicado(e)); setErro(e instanceof ErroApi ? e.message : "Erro ao alterar a conta."); }
    finally { setEnviando(false); }
  }

  const botaoQtd = (q: 1 | 2, rotulo: string) => (
    <button type="button" onClick={() => escolherQuantidade(q)} aria-pressed={quantidade === q} className={`h-11 rounded-lg px-3 text-sm font-semibold ${quantidade === q ? "bg-ink text-white" : "text-ink hover:bg-background"}`}>{rotulo}</button>
  );

  return <ModalBase titulo="Alterar conta" subtitulo={`${conta.fornecedor} · ${conta.descricao}`} onFechar={onFechar} largura="max-w-2xl">
    <form onSubmit={salvar} className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
      <CampoFornecedor valor={fornecedor} onMudar={setFornecedor} onEscolher={(f) => setCategoria(f.categoriaPadrao)} />
      <Input label="Descrição" value={descricao} onChange={(e) => setDescricao(e.target.value)} required />
      <div className="flex flex-col gap-1.5"><label htmlFor="alterar-categoria" className="text-sm font-medium text-ink">Tipo de conta (categoria)</label><select id="alterar-categoria" value={categoria} onChange={(e) => setCategoria(e.target.value)} className="h-11 rounded-lg border border-border bg-white px-3.5 text-sm">{CATEGORIAS.map((c) => <option key={c}>{c}</option>)}</select></div>
      <Input label="Data do lançamento" type="date" value={dataLancamento} onChange={(e) => setDataLancamento(e.target.value)} required />

      <div className="sm:col-span-2 rounded-lg border border-border p-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm font-semibold text-ink">Boleto</p>
          {podeDividir ? (
            <div className="grid grid-cols-2 rounded-lg border border-border bg-white p-1" role="group" aria-label="Quantidade de boletos">
              {botaoQtd(1, "Um boleto")}
              {botaoQtd(2, "Dividido em 2")}
            </div>
          ) : partes.length === 2 ? (
            <p className="text-xs text-muted">Boleto dividido em 2 · uma parte já tem pagamento, então só dá para alterar esta parte.</p>
          ) : null}
        </div>
        <div className="mt-3 flex flex-col gap-3">
          {boletos.slice(0, usarBoletos ? quantidade : 1).map((b, i) => (
            <div key={i} className="grid grid-cols-1 gap-3 rounded-lg bg-background p-3 sm:grid-cols-[1fr_1fr]">
              {usarBoletos && quantidade === 2 && <p className="text-xs font-bold uppercase tracking-wide text-primary sm:col-span-2">{i === 0 ? "1º boleto" : "2º boleto"}</p>}
              <div><Input label={usarBoletos && quantidade === 2 ? `Vencimento do ${i + 1}º boleto` : "Data de vencimento (do boleto)"} type="date" value={b.vencimento} onChange={(e) => mudarBoleto(i, "vencimento", e.target.value)} required />{!conta.funcionarioId && avisoDiaUtil(b.vencimento) && <p className="mt-1 rounded-lg bg-gold/15 px-2.5 py-1.5 text-xs text-ink">{avisoDiaUtil(b.vencimento)!.texto}</p>}</div>
              <Input label="Valor (R$)" type="number" min={!usarBoletos ? Math.max(jaPago, 0.01) : 0.01} step="0.01" value={b.valor} onChange={(e) => mudarBoleto(i, "valor", e.target.value)} required />
              <div className="sm:col-span-2"><Input label="Código de barras / linha digitável (opcional)" inputMode="numeric" value={b.codigoBarras} onChange={(e) => mudarBoleto(i, "codigoBarras", e.target.value)} /></div>
            </div>
          ))}
        </div>
        {usarBoletos && (
          <p className="mt-2 text-xs text-muted">
            Total: <strong className="text-ink">{formatarMoeda(totalNovo)}</strong>
            {Math.abs(totalNovo - totalAtual) > 0.009 && <> · antes era {formatarMoeda(totalAtual)}</>}
            {quantidade === 1 && partes.length === 2 && <> · o 2º boleto será excluído e tudo fica num boleto só</>}
          </p>
        )}
      </div>

      {podeRecorrente && !(usarBoletos && quantidade === 2) && <label className={`flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border-2 p-3 sm:col-span-2 ${recorrente ? "border-primary/30 bg-primary/[0.04]" : "border-border"}`}><input type="checkbox" checked={recorrente} onChange={(e) => setRecorrente(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-primary" /><span><span className="block text-sm font-semibold text-ink">Conta recorrente (todo mês)</span><span className="block text-xs text-muted">{conta.recorrente ? "Desmarque para parar de lançar as próximas contas sozinho. As já lançadas continuam." : "Marque para o sistema lançar sozinho a conta do mês seguinte."}</span></span></label>}
      <div className="sm:col-span-2"><label htmlFor="alterar-obs" className="text-sm font-medium text-ink">Observações</label><textarea id="alterar-obs" value={observacoes} onChange={(e) => setObservacoes(e.target.value)} rows={2} className="mt-1.5 w-full rounded-lg border border-border bg-white px-3.5 py-3 text-sm outline-none focus:border-primary" /></div>
      {jaPago > 0 && <p className="rounded-lg bg-background px-3 py-2 text-xs text-muted sm:col-span-2">Já foi pago {formatarMoeda(jaPago)} desta conta, então o valor não pode ficar menor que isso.</p>}
      {!usarBoletos && <div className="sm:col-span-2"><AvisoDuplicidade resultado={duplicidade} tipo="outra conta" /></div>}
      {erro && <div className="sm:col-span-2"><p role="alert" className="text-sm text-danger">{erro}</p>{confirmarDuplicado && <Button type="button" variante="secundaria" className="mt-2" disabled={enviando} onClick={(e) => salvar(e as unknown as FormEvent, true)}>É outra conta — salvar mesmo assim</Button>}</div>}
      <div className="flex flex-col-reverse gap-2 sm:col-span-2 sm:flex-row sm:justify-end"><Button type="button" variante="secundaria" onClick={onFechar}>Cancelar</Button><Button type="submit" disabled={enviando || (!usarBoletos && duplicidade.bloqueio.length > 0)}>{enviando ? "Salvando..." : "Salvar alterações"}</Button></div>
    </form>
  </ModalBase>;
}

function ModalExcluirConta({ conta, onFechar, onExcluido }: { conta: ContaPagar; onFechar: () => void; onExcluido: () => void }) {
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);
  const jaPago = Number(conta.valorPago || 0);

  async function excluir() {
    setErro(""); setEnviando(true);
    try { await api(`/contas-pagar/${conta.id}`, { method: "DELETE" }); onExcluido(); }
    catch (e) { setErro(e instanceof ErroApi ? e.message : "Erro ao excluir a conta."); setEnviando(false); }
  }

  return <ModalBase titulo="Excluir conta?" onFechar={onFechar}>
    <div className="mt-4 rounded-lg bg-background p-4 text-sm">
      <p className="font-semibold text-ink">{conta.fornecedor}</p>
      <p className="text-muted">{conta.descricao} · {conta.categoria}</p>
      <p className="mt-2 text-ink">{formatarMoeda(conta.valor)} · vence {formatarDataCalendario(conta.vencimento)}</p>
    </div>
    <p className="mt-4 text-sm text-ink">A conta será apagada da lista e do calendário. Não dá para desfazer.</p>
    {conta.recorrente && <p className="mt-2 rounded-lg bg-gold/15 px-3 py-2 text-sm text-ink">É uma conta recorrente. Se for a mais nova da série, o sistema para de lançar as próximas. Para só mudar valor ou data, use Alterar.</p>}
    {jaPago > 0 && <p className="mt-2 rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">Atenção: já foi registrado pagamento de {formatarMoeda(jaPago)} nesta conta. Ele também sai dos totais.</p>}
    {erro && <p role="alert" className="mt-3 text-sm text-danger">{erro}</p>}
    <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end"><Button type="button" variante="secundaria" onClick={onFechar}>Não, manter</Button><Button type="button" variante="perigo" disabled={enviando} onClick={excluir}><IconeLixeira tamanho={16} />{enviando ? "Excluindo..." : "Sim, excluir"}</Button></div>
  </ModalBase>;
}

const DIAS_SEMANA = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];

/** Valor curto para caber na célula do celular: 850 → "850", 1.225,18 → "1,2 mil". */
function moedaCurta(valor: number) {
  if (valor >= 1000) return `${(valor / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mil`;
  return valor.toLocaleString("pt-BR", { maximumFractionDigits: 0 });
}

function saldoDe(conta: ContaPagar) { return Number(conta.saldo ?? Number(conta.valor) - Number(conta.valorPago || 0)); }

function CalendarioContas({ contas, onPagar, onAlterar, onExcluir, onDesfazer }: { contas: ContaPagar[]; onPagar: (c: ContaPagar) => void; onAlterar: (c: ContaPagar) => void; onExcluir: (c: ContaPagar) => void; onDesfazer?: (c: ContaPagar) => void }) {
  const hoje = dataLocalISO();
  const [ano, setAno] = useState(Number(hoje.slice(0, 4)));
  const [mes, setMes] = useState(Number(hoje.slice(5, 7)) - 1);
  const [diaSelecionado, setDiaSelecionado] = useState<string | null>(hoje);

  const chaveMes = `${ano}-${String(mes + 1).padStart(2, "0")}`;

  const porDia = useMemo(() => {
    const mapa = new Map<string, ContaPagar[]>();
    for (const conta of contas) {
      const dia = conta.vencimento.slice(0, 10);
      if (!dia.startsWith(chaveMes)) continue;
      mapa.set(dia, [...(mapa.get(dia) ?? []), conta]);
    }
    return mapa;
  }, [contas, chaveMes]);

  const resumoMes = useMemo(() => {
    let aPagar = 0; let pago = 0; let vencido = 0; let quantidade = 0;
    porDia.forEach((lista) => lista.forEach((conta) => {
      quantidade += 1; pago += Number(conta.valorPago || 0);
      if (conta.status !== "PAGO") { aPagar += saldoDe(conta); if (conta.status === "VENCIDO") vencido += saldoDe(conta); }
    }));
    return { aPagar, pago, vencido, quantidade };
  }, [porDia]);

  const primeiroDiaSemana = new Date(Date.UTC(ano, mes, 1)).getUTCDay();
  const diasNoMes = new Date(Date.UTC(ano, mes + 1, 0)).getUTCDate();
  const celulas: (string | null)[] = [...Array(primeiroDiaSemana).fill(null), ...Array.from({ length: diasNoMes }, (_, i) => `${chaveMes}-${String(i + 1).padStart(2, "0")}`)];
  while (celulas.length % 7 !== 0) celulas.push(null);

  function mudarMes(delta: number) {
    const novo = new Date(Date.UTC(ano, mes + delta, 1));
    setAno(novo.getUTCFullYear()); setMes(novo.getUTCMonth());
    const chave = `${novo.getUTCFullYear()}-${String(novo.getUTCMonth() + 1).padStart(2, "0")}`;
    setDiaSelecionado(hoje.startsWith(chave) ? hoje : null);
  }
  function irParaHoje() { setAno(Number(hoje.slice(0, 4))); setMes(Number(hoje.slice(5, 7)) - 1); setDiaSelecionado(hoje); }

  const detalheRef = useRef<HTMLDivElement>(null);
  function escolherDia(dia: string) {
    setDiaSelecionado(dia);
    // No celular/tablet a lista do dia fica abaixo do calendário: leva até ela
    if (window.innerWidth < 1024) setTimeout(() => detalheRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  }

  const contasDoDia = diaSelecionado ? porDia.get(diaSelecionado) ?? [] : [];

  return <div className="grid grid-cols-1 gap-4 2xl:grid-cols-[1fr_380px]">
    <Card padded={false} className="p-3 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => mudarMes(-1)} aria-label="Mês anterior" className="flex h-11 w-11 items-center justify-center rounded-lg border border-border hover:bg-background"><IconeSetaEsq /></button>
          <h2 className="min-w-[10.5rem] text-center font-display text-2xl uppercase text-ink" aria-live="polite">{MESES[mes]} {ano}</h2>
          <button type="button" onClick={() => mudarMes(1)} aria-label="Próximo mês" className="flex h-11 w-11 items-center justify-center rounded-lg border border-border hover:bg-background"><IconeSetaDir /></button>
        </div>
        {!hoje.startsWith(chaveMes) && <Button variante="secundaria" onClick={irParaHoje}>Voltar para hoje</Button>}
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2 text-center sm:gap-3">
        <div className="rounded-lg bg-primary/[0.07] px-2 py-2.5"><p className="text-[11px] text-muted sm:text-xs">A pagar no mês</p><p className="whitespace-nowrap font-display text-base text-primary sm:text-xl">{formatarMoeda(resumoMes.aPagar)}</p></div>
        <div className="rounded-lg bg-success/[0.08] px-2 py-2.5"><p className="text-[11px] text-muted sm:text-xs">Já pago</p><p className="whitespace-nowrap font-display text-base text-success sm:text-xl">{formatarMoeda(resumoMes.pago)}</p></div>
        <div className="rounded-lg bg-background px-2 py-2.5"><p className="text-[11px] text-muted sm:text-xs">Contas no mês</p><p className="font-display text-base text-ink sm:text-xl">{resumoMes.quantidade}</p></div>
      </div>
      {resumoMes.vencido > 0 && <p className="mt-2 rounded-lg bg-danger/10 px-3 py-2 text-sm font-semibold text-danger">{formatarMoeda(resumoMes.vencido)} deste mês já venceu e não foi pago.</p>}

      <div className="mt-4 grid grid-cols-7 gap-1 sm:gap-1.5">
        {DIAS_SEMANA.map((d) => <div key={d} className="pb-1 text-center text-[11px] font-bold uppercase tracking-wide text-muted sm:text-xs">{d}</div>)}
        {celulas.map((dia, i) => {
          if (!dia) return <div key={`v${i}`} className="min-h-[3.75rem] sm:min-h-[6rem]" />;
          const lista = porDia.get(dia) ?? [];
          const pendentes = lista.filter((c) => c.status !== "PAGO");
          const aPagar = pendentes.reduce((soma, c) => soma + saldoDe(c), 0);
          const temVencida = lista.some((c) => c.status === "VENCIDO");
          const tudoPago = lista.length > 0 && pendentes.length === 0;
          const ehHoje = dia === hoje;
          const selecionado = dia === diaSelecionado;
          const cor = temVencida ? "border-danger bg-danger/[0.13]" : aPagar > 0 ? "border-primary/25 bg-primary/[0.04]" : tudoPago ? "border-success/30 bg-success/[0.05]" : "border-border bg-white";
          return <button key={dia} type="button" onClick={() => escolherDia(dia)} aria-pressed={selecionado} aria-label={`Dia ${Number(dia.slice(8))}: ${lista.length ? `${lista.length} conta(s), ${formatarMoeda(aPagar)} a pagar` : "sem contas"}`}
            className={`flex min-h-[3.75rem] flex-col items-stretch rounded-lg border p-1 text-left transition sm:min-h-[6rem] sm:p-2 ${cor} ${selecionado ? "ring-2 ring-ink ring-offset-1" : "hover:border-ink/40"}`}>
            <span className={`flex h-6 w-6 items-center justify-center self-start rounded-full text-xs font-bold sm:text-sm ${ehHoje ? "bg-primary text-white" : "text-ink"}`}>{Number(dia.slice(8))}</span>
            {aPagar > 0 && <span className={`mt-auto truncate text-[10px] font-bold leading-tight sm:text-xs xl:hidden ${temVencida ? "text-danger" : "text-primary"}`}>{moedaCurta(aPagar)}</span>}
            {aPagar > 0 && <span className={`mt-auto hidden whitespace-nowrap text-sm font-bold xl:block ${temVencida ? "text-danger" : "text-primary"}`}>{formatarMoeda(aPagar)}</span>}
            {tudoPago && <span className="mt-auto truncate text-[10px] font-semibold text-success sm:text-xs">✓ pago</span>}
            {lista.length > 0 && <span className="hidden text-[11px] text-muted sm:block">{lista.length} conta{lista.length > 1 ? "s" : ""}</span>}
          </button>;
        })}
      </div>
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
        <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-primary/30" />A pagar</span>
        <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded border border-danger bg-danger/30" />Vencida</span>
        <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-success/30" />Paga</span>
        <span className="xl:hidden">Valores em reais · toque no dia para ver as contas</span>
      </div>
    </Card>

    <div ref={detalheRef} className="h-fit scroll-mt-4 2xl:sticky 2xl:top-4"><Card>
      {!diaSelecionado ? <p className="py-6 text-center text-sm text-muted">Toque em um dia do calendário para ver as contas.</p> : <>
        <div className="flex items-baseline justify-between gap-2 border-b border-border pb-3">
          <p className="font-display text-xl uppercase text-ink">{new Date(`${diaSelecionado}T12:00:00Z`).toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long", timeZone: "UTC" })}</p>
          {contasDoDia.length > 0 && <p className="whitespace-nowrap font-display text-lg text-primary">{formatarMoeda(contasDoDia.filter((c) => c.status !== "PAGO").reduce((s, c) => s + saldoDe(c), 0))}</p>}
        </div>
        {contasDoDia.length === 0 && <p className="py-6 text-center text-sm text-muted">Nenhuma conta vence neste dia.</p>}
        <ul className="divide-y divide-border">
          {contasDoDia.map((conta) => {
            const paga = conta.status === "PAGO";
            return <li key={conta.id} className="py-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0"><p className="truncate font-semibold text-ink">{conta.fornecedor}</p><p className="truncate text-sm text-muted">{conta.descricao}</p><div className="mt-1 flex flex-wrap items-center gap-1.5"><StatusBadge status={statusVisivel(conta)} />{conta.recorrente && <SeloRecorrente />}<span className="text-xs text-muted">{conta.categoria}</span></div>{conta.vencimentoOriginal && <p className="mt-1 text-xs text-muted">Boleto vence {textoBoletoOriginal(conta)} · pode pagar hoje sem juros</p>}{paga && conta.dataPagamento && <p className="mt-1 text-xs text-muted">{pagamentoAgendado(conta) ? "Agendado para" : "Pago em"} {formatarData(conta.dataPagamento).slice(0, 10)}{pagamentoAgendado(conta) ? " · ainda não entra no caixa" : ""}{conta.diasAtraso ? <span className="font-semibold text-danger"> · {textoAtraso(conta.diasAtraso)}</span> : ""}{Number(conta.juros || 0) > 0 ? <span className="text-danger"> · juros {formatarMoeda(conta.juros!)}</span> : ""}</p>}</div>
                <div className="text-right"><p className="whitespace-nowrap font-bold text-ink">{formatarMoeda(paga ? conta.valor : saldoDe(conta))}</p>{!paga && Number(conta.valorPago || 0) > 0 && <p className="text-xs text-muted">de {formatarMoeda(conta.valor)}</p>}</div>
              </div>
              <div className="mt-2.5 flex gap-2">
                {!paga && <Button className="h-10 flex-1 px-3" onClick={() => onPagar(conta)}>Pagar</Button>}
                {onDesfazer && !conta.funcionarioId && Number(conta.valorPago || 0) > 0 && <Button variante="secundaria" className="h-10 flex-1 px-3" onClick={() => onDesfazer(conta)}>Desfazer pagamento</Button>}
                <Button variante="secundaria" className="h-10 flex-1 px-3" onClick={() => onAlterar(conta)}><IconeLapis tamanho={15} />Alterar</Button>
                <Button variante="secundaria" className="h-10 px-3 !text-danger" aria-label={`Excluir conta de ${conta.fornecedor}`} onClick={() => onExcluir(conta)}><IconeLixeira tamanho={16} /></Button>
              </div>
            </li>;
          })}
        </ul>
      </>}
    </Card></div>
  </div>;
}

// ───────────── Lista por fornecedor ─────────────

export function chaveFornecedor(nome: string) {
  return nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function textoPrazo(vencimento: string, hoje: string) {
  const dias = Math.round((Date.parse(`${vencimento.slice(0, 10)}T00:00:00Z`) - Date.parse(`${hoje}T00:00:00Z`)) / 86_400_000);
  if (dias === 0) return "vence hoje";
  if (dias === 1) return "vence amanhã";
  if (dias > 1) return `vence em ${dias} dias`;
  return dias === -1 ? "venceu ontem" : `venceu há ${-dias} dias`;
}

interface GrupoFornecedor {
  chave: string;
  nome: string;
  categorias: string[];
  vencidas: ContaPagar[];
  aVencer: ContaPagar[];
  pagas: ContaPagar[];
  totalAberto: number;
  totalVencido: number;
  totalPago: number;
  proximo: string | null;
}

export function ListaPorFornecedor({ contas, onPagar, onAlterar, onExcluir, onDesfazer, onMudou, abrirPrimeiro = false }: { contas: ContaPagar[]; onPagar?: (c: ContaPagar) => void; onAlterar?: (c: ContaPagar) => void; onExcluir?: (c: ContaPagar) => void; onDesfazer?: (c: ContaPagar) => void; onMudou?: () => void; onJuros?: (c: ContaPagar) => void; abrirPrimeiro?: boolean }) {
  const hoje = hojeISO();
  const [aberto, setAberto] = useState<string | null>(abrirPrimeiro && contas[0] ? chaveFornecedor(contas[0].fornecedor) : null);
  const [verTodasPagas, setVerTodasPagas] = useState<string | null>(null);

  const grupos = useMemo(() => {
    const mapa = new Map<string, GrupoFornecedor>();
    for (const c of contas) {
      const chave = chaveFornecedor(c.fornecedor);
      const g = mapa.get(chave) ?? { chave, nome: c.fornecedor, categorias: [], vencidas: [], aVencer: [], pagas: [], totalAberto: 0, totalVencido: 0, totalPago: 0, proximo: null };
      if (!g.categorias.includes(c.categoria)) g.categorias.push(c.categoria);
      g.totalPago += Number(c.valorPago || 0);
      if (c.status === "PAGO") {
        g.pagas.push(c);
      } else {
        const saldo = saldoDe(c);
        g.totalAberto += saldo;
        if (c.status === "VENCIDO") {
          g.vencidas.push(c);
          g.totalVencido += saldo;
        } else {
          g.aVencer.push(c);
          const v = c.vencimento.slice(0, 10);
          if (!g.proximo || v < g.proximo) g.proximo = v;
        }
      }
      mapa.set(chave, g);
    }
    const lista = Array.from(mapa.values());
    for (const g of lista) {
      g.vencidas.sort((a, b) => a.vencimento.localeCompare(b.vencimento));
      g.aVencer.sort((a, b) => a.vencimento.localeCompare(b.vencimento));
      g.pagas.sort((a, b) => (b.dataPagamento ?? b.vencimento).localeCompare(a.dataPagamento ?? a.vencimento));
    }
    // Primeiro quem tem conta vencida, depois o vencimento mais próximo, por último quem só tem contas pagas
    return lista.sort((a, b) => {
      if ((b.vencidas.length > 0 ? 1 : 0) !== (a.vencidas.length > 0 ? 1 : 0)) return b.vencidas.length > 0 ? 1 : -1;
      if (a.proximo && b.proximo) return a.proximo.localeCompare(b.proximo);
      if (a.proximo || b.proximo) return a.proximo ? -1 : 1;
      return a.nome.localeCompare(b.nome, "pt-BR");
    });
  }, [contas]);

  if (grupos.length === 0) {
    return <Card className="py-12 text-center"><p className="font-display text-2xl uppercase text-ink">Nenhuma conta encontrada</p><p className="mt-2 text-sm text-muted">Ajuste a busca ou lance uma nova conta.</p></Card>;
  }

  const linhaConta = (c: ContaPagar, tipo: "vencida" | "aVencer" | "paga") => {
    const saldo = saldoDe(c);
    const parcial = Number(c.valorPago || 0) > 0 && c.status !== "PAGO";
    return (
      <li key={c.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-ink">{c.descricao}</p>
          <p className="text-xs text-muted">
            {tipo === "paga"
              ? <>Lançada {formatarDataCalendario(c.dataLancamento)} · venceu {formatarDataCalendario(c.vencimento)}{c.dataPagamento ? ` · pago em ${formatarData(c.dataPagamento).slice(0, 10)}` : ""}{c.formaPagamento ? ` · ${c.formaPagamento}` : ""}{c.diasAtraso ? <strong className="text-danger"> · {textoAtraso(c.diasAtraso)}</strong> : null}{Number(c.juros || 0) > 0 ? <strong className="text-danger"> · juros {formatarMoeda(c.juros!)}</strong> : null}</>
              : <>Vencimento <strong className={tipo === "vencida" ? "text-danger" : "text-ink"}>{formatarDataCalendario(c.vencimento)}</strong> · <span className={tipo === "vencida" ? "font-semibold text-danger" : ""}>{textoPrazo(c.vencimento, hoje)}</span>{parcial && ` · já pago ${formatarMoeda(c.valorPago || 0)}`}{c.vencimentoOriginal && <span className="block">Boleto: {textoBoletoOriginal(c)} → pode pagar até {formatarDataCalendario(c.vencimento)}</span>}</>}
            {c.recorrente && <span className="ml-1 inline-block align-middle"><SeloRecorrente /></span>}
            {c.codigoBarras && <span className="block break-all font-mono text-[11px]">▮▯▮ {c.codigoBarras}</span>}
          </p>
          {c.funcionarioId && <DetalheSalario conta={c} />}
          {onMudou ? (
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <ListaAnexos anexos={c.anexos ?? []} onExcluido={onMudou} />
              <BotaoAnexar contaPagarId={c.id} tipo={c.funcionarioId ? "RECIBO_ASSINADO" : "COMPROVANTE"} rotulo={c.funcionarioId ? "Anexar recibo" : "Anexar comprovante"} onEnviado={onMudou} />
            </div>
          ) : (
            (c.anexos?.length ?? 0) > 0 && <div className="mt-1.5"><ListaAnexos anexos={c.anexos ?? []} /></div>
          )}
        </div>
        <div className="flex shrink-0 items-center justify-between gap-2 sm:justify-end">
          <div className="text-right">
            <p className={`whitespace-nowrap font-display text-lg ${tipo === "vencida" ? "text-danger" : tipo === "paga" ? "text-success" : "text-ink"}`}>{formatarMoeda(tipo === "paga" ? Number(c.valor) : saldo)}</p>
            {parcial && <p className="text-[11px] text-muted">de {formatarMoeda(c.valor)}</p>}
          </div>
          {(onPagar || onAlterar || onExcluir) && <div className="flex items-center gap-1">
            {tipo !== "paga" && onPagar && <Button className="!h-9 !px-3 text-xs" onClick={() => onPagar(c)}>Pagar</Button>}
            {tipo === "paga" && onDesfazer && !c.funcionarioId && <button type="button" onClick={() => onDesfazer(c)} className="h-9 rounded-lg border border-border px-2.5 text-xs font-semibold text-ink hover:bg-background">Desfazer</button>}
            {onAlterar && <button type="button" onClick={() => onAlterar(c)} aria-label={`Alterar ${c.descricao}`} className="flex h-9 w-9 items-center justify-center rounded-lg border border-border text-ink hover:bg-background"><IconeLapis tamanho={15} /></button>}
            {onExcluir && <button type="button" onClick={() => onExcluir(c)} aria-label={`Excluir ${c.descricao}`} className="flex h-9 w-9 items-center justify-center rounded-lg border border-border text-danger hover:bg-danger/5"><IconeLixeira tamanho={15} /></button>}
          </div>}
        </div>
      </li>
    );
  };

  const secao = (titulo: string, cor: string, lista: ContaPagar[], tipo: "vencida" | "aVencer" | "paga", total: number, rodape?: React.ReactNode) =>
    lista.length > 0 && (
      <div className="mt-3">
        <p className={`flex items-center justify-between gap-2 rounded-lg px-3 py-1.5 text-xs font-bold uppercase tracking-wide ${cor}`}>
          <span>{titulo} ({lista.length})</span>
          <span className="whitespace-nowrap">{formatarMoeda(total)}</span>
        </p>
        <ul className="divide-y divide-border px-1">{lista.map((c) => linhaConta(c, tipo))}</ul>
        {rodape}
      </div>
    );

  return (
    <div className="flex flex-col gap-3">
      {grupos.map((g) => {
        const expandido = aberto === g.chave;
        const pagasVisiveis = verTodasPagas === g.chave ? g.pagas : g.pagas.slice(0, 5);
        return (
          <Card key={g.chave} padded={false} className={`overflow-hidden ${g.vencidas.length ? "border-danger/30" : ""}`}>
            <button
              type="button"
              onClick={() => setAberto(expandido ? null : g.chave)}
              aria-expanded={expandido}
              className="flex w-full items-center gap-2.5 px-3 py-4 text-left hover:bg-background/60 sm:gap-3 sm:px-5"
            >
              <span className={`hidden h-11 w-11 shrink-0 items-center justify-center rounded-full font-display text-lg sm:flex ${g.vencidas.length ? "bg-danger/10 text-danger" : g.aVencer.length ? "bg-primary/10 text-primary" : "bg-success/10 text-success"}`} aria-hidden>
                {g.nome.trim().charAt(0).toUpperCase()}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block break-words font-display text-lg uppercase leading-tight text-ink sm:text-xl">{g.nome}</span>
                <span className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-xs">
                  {g.vencidas.length > 0 && <span className="font-semibold text-danger">{g.vencidas.length} vencida(s)</span>}
                  {g.aVencer.length > 0 && <span className="text-ink">{g.aVencer.length} a vencer{g.proximo && ` · próx. ${formatarDataCalendario(g.proximo).slice(0, 5)}`}</span>}
                  {g.pagas.length > 0 && <span className="text-success">{g.pagas.length} paga(s)</span>}
                  <span className="text-muted">{g.categorias.join(", ")}</span>
                </span>
              </span>
              <span className="shrink-0 text-right">
                <span className="block text-[11px] text-muted">{g.totalAberto > 0 ? "Em aberto" : "Tudo pago"}</span>
                <span className={`block whitespace-nowrap font-display text-lg sm:text-xl ${g.vencidas.length ? "text-danger" : g.totalAberto > 0 ? "text-ink" : "text-success"}`}>{formatarMoeda(g.totalAberto > 0 ? g.totalAberto : g.totalPago)}</span>
              </span>
              <span className={`shrink-0 text-muted transition-transform ${expandido ? "rotate-90" : ""}`} aria-hidden><IconeSetaDir tamanho={18} /></span>
            </button>
            {expandido && (
              <div className="border-t border-border bg-white px-3 pb-4 sm:px-5">
                {secao("Vencidas", "bg-danger/10 text-danger", g.vencidas, "vencida", g.totalVencido)}
                {secao("A vencer", "bg-primary/[0.07] text-primary", g.aVencer, "aVencer", g.totalAberto - g.totalVencido)}
                {secao(
                  "Pagas",
                  "bg-success/10 text-success",
                  pagasVisiveis,
                  "paga",
                  g.pagas.reduce((t, c) => t + Number(c.valor), 0),
                  g.pagas.length > 5 && (
                    <button type="button" onClick={() => setVerTodasPagas(verTodasPagas === g.chave ? null : g.chave)} className="mt-1 w-full rounded-lg py-2 text-sm font-semibold text-primary hover:bg-primary/5">
                      {verTodasPagas === g.chave ? "Mostrar menos" : `Ver todas as ${g.pagas.length} pagas`}
                    </button>
                  )
                )}
              </div>
            )}
          </Card>
        );
      })}
    </div>
  );
}


// ───────────── Pagos com atraso e juros ─────────────

const NOMES_MES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

function PagosComAtraso({ contas, onJuros }: { contas: ContaPagar[]; onJuros: (c: ContaPagar) => void }) {
  const atrasadas = useMemo(
    () => contas.filter((c) => (c.diasAtraso ?? 0) > 0 && c.dataPagamento).sort((a, b) => b.dataPagamento!.localeCompare(a.dataPagamento!)),
    [contas]
  );
  const totalJuros = atrasadas.reduce((t, c) => t + Number(c.juros || 0), 0);
  const semJuros = atrasadas.filter((c) => Number(c.juros || 0) === 0).length;
  const mediaDias = atrasadas.length ? Math.round(atrasadas.reduce((t, c) => t + (c.diasAtraso ?? 0), 0) / atrasadas.length) : 0;

  const porMes = useMemo(() => {
    const mapa = new Map<string, ContaPagar[]>();
    for (const c of atrasadas) {
      const chave = formatarData(c.dataPagamento!).slice(3, 10); // "11/2026"
      mapa.set(chave, [...(mapa.get(chave) ?? []), c]);
    }
    return Array.from(mapa.entries());
  }, [atrasadas]);

  const porFornecedor = useMemo(() => {
    const mapa = new Map<string, { nome: string; quantidade: number; juros: number }>();
    for (const c of atrasadas) {
      const chave = chaveFornecedor(c.fornecedor);
      const g = mapa.get(chave) ?? { nome: c.fornecedor, quantidade: 0, juros: 0 };
      g.quantidade += 1; g.juros += Number(c.juros || 0);
      mapa.set(chave, g);
    }
    return Array.from(mapa.values()).sort((a, b) => b.juros - a.juros || b.quantidade - a.quantidade).slice(0, 6);
  }, [atrasadas]);

  if (atrasadas.length === 0) {
    return <Card className="py-12 text-center"><p className="font-display text-2xl uppercase text-ink">Nenhum boleto pago com atraso</p><p className="mt-2 text-sm text-muted">Quando você registrar um pagamento depois do vencimento, ele aparece aqui com os dias de atraso e os juros.</p></Card>;
  }

  return <div className="flex flex-col gap-4">
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Resumo titulo="Boletos pagos com atraso" valor={String(atrasadas.length)} />
      <Resumo titulo="Juros / multas pagos" valor={formatarMoeda(totalJuros)} alerta={totalJuros > 0} />
      <Resumo titulo="Atraso médio" valor={`${mediaDias} dia${mediaDias === 1 ? "" : "s"}`} />
      <Resumo titulo="Sem juros lançados" valor={String(semJuros)} alerta={semJuros > 0} />
    </div>
    {semJuros > 0 && <p className="rounded-lg bg-gold/15 px-3 py-2 text-sm text-ink">{semJuros} boleto(s) pago(s) com atraso ainda estão sem juros lançados. Se o banco cobrou juros ou multa, toque em “Lançar juros” para ter o controle certo.</p>}
    {porFornecedor.length > 1 && <Card>
      <p className="font-semibold text-ink">Onde mais se paga juros</p>
      <ul className="mt-2 divide-y divide-border text-sm">{porFornecedor.map((f) => <li key={f.nome} className="flex justify-between gap-3 py-2"><span className="min-w-0 truncate text-ink">{f.nome} <span className="text-muted">· {f.quantidade} atraso(s)</span></span><strong className="whitespace-nowrap text-danger">{formatarMoeda(f.juros)}</strong></li>)}</ul>
    </Card>}
    {porMes.map(([chave, lista]) => {
      const [mm, aaaa] = chave.split("/");
      const jurosMes = lista.reduce((t, c) => t + Number(c.juros || 0), 0);
      return <Card key={chave}>
        <div className="flex items-baseline justify-between gap-3 border-b border-border pb-2">
          <p className="font-display text-xl uppercase text-ink">Pagos em {NOMES_MES[Number(mm) - 1]} {aaaa}</p>
          <p className="whitespace-nowrap text-sm text-muted">juros <strong className="text-danger">{formatarMoeda(jurosMes)}</strong></p>
        </div>
        <ul className="divide-y divide-border">
          {lista.map((c) => {
            const juros = Number(c.juros || 0); const original = textoBoletoOriginal(c);
            return <li key={c.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="font-semibold text-ink">{c.fornecedor} <span className="font-normal text-muted">· {c.descricao}</span></p>
                <div className="mt-1 grid grid-cols-3 gap-2 text-xs sm:flex sm:flex-wrap sm:gap-x-4">
                  <span><span className="block text-muted sm:inline">Lançada </span><strong className="text-ink">{formatarDataCalendario(c.dataLancamento)}</strong></span>
                  <span><span className="block text-muted sm:inline">Vencimento </span><strong className="text-ink">{formatarDataCalendario(c.vencimento)}</strong>{original && <span className="block text-[11px] text-muted sm:inline"> (boleto {original})</span>}</span>
                  <span><span className="block text-muted sm:inline">Pago em </span><strong className="text-danger">{formatarData(c.dataPagamento!).slice(0, 10)}</strong></span>
                </div>
                <p className="mt-1 text-xs font-semibold text-danger">{textoAtraso(c.diasAtraso)}</p>
              </div>
              <div className="flex shrink-0 items-center justify-between gap-3 sm:justify-end">
                <div className="text-right text-sm">
                  <p className="text-ink">{formatarMoeda(c.valorPago)} <span className="text-xs text-muted">conta</span></p>
                  <p className={juros > 0 ? "font-semibold text-danger" : "text-muted"}>+ {formatarMoeda(juros)} <span className="text-xs font-normal">juros</span></p>
                </div>
                <Button variante="secundaria" className="!h-9 !px-3 text-xs" onClick={() => onJuros(c)}>{juros > 0 ? "Alterar juros" : "Lançar juros"}</Button>
              </div>
            </li>;
          })}
        </ul>
      </Card>;
    })}
  </div>;
}

function ModalJuros({ conta, onFechar, onSalvo }: { conta: ContaPagar; onFechar: () => void; onSalvo: () => void }) {
  const [juros, setJuros] = useState(Number(conta.juros || 0) > 0 ? String(Number(conta.juros)) : "");
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);
  async function salvar(evento: FormEvent) {
    evento.preventDefault(); setErro(""); setEnviando(true);
    try { await api(`/contas-pagar/${conta.id}/juros`, { method: "PATCH", body: { juros: Number(juros) || 0 } }); onSalvo(); }
    catch (e) { setErro(e instanceof ErroApi ? e.message : "Erro ao salvar os juros."); setEnviando(false); }
  }
  return <ModalBase titulo="Juros / multa" subtitulo={`${conta.fornecedor} · ${conta.descricao}`} onFechar={onFechar}>
    <div className="mt-4 grid grid-cols-3 gap-3 rounded-lg bg-background p-3 text-sm">
      <Info label="Vencimento" valor={formatarDataCalendario(conta.vencimento)} />
      <Info label="Pago em" valor={conta.dataPagamento ? formatarData(conta.dataPagamento).slice(0, 10) : "—"} />
      <Info label="Valor pago" valor={formatarMoeda(conta.valorPago)} />
    </div>
    {!!conta.diasAtraso && <p className="mt-3 text-sm font-semibold text-danger">Pago com {textoAtraso(conta.diasAtraso)}.</p>}
    <form onSubmit={salvar} className="mt-4 flex flex-col gap-4">
      <Input label="Juros / multa cobrados (R$)" type="number" inputMode="decimal" min="0" step="0.01" placeholder="0,00" value={juros} onChange={(e) => setJuros(e.target.value)} autoFocus />
      <p className="text-xs text-muted">Total que saiu: <strong className="text-ink">{formatarMoeda(Number(conta.valorPago || 0) + (Number(juros) || 0))}</strong>. Os juros entram nas contas pagas do Fechamento de Caixa e dos Relatórios.</p>
      {erro && <p role="alert" className="text-sm text-danger">{erro}</p>}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end"><Button type="button" variante="secundaria" onClick={onFechar}>Cancelar</Button><Button type="submit" disabled={enviando}>{enviando ? "Salvando..." : "Salvar juros"}</Button></div>
    </form>
  </ModalBase>;
}


// ───────────── Desfazer pagamento (marcado como pago por engano) ─────────────

function ModalDesfazerPagamento({ conta, onFechar, onFeito }: { conta: ContaPagar; onFechar: () => void; onFeito: () => void }) {
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);
  async function confirmar() {
    setErro(""); setEnviando(true);
    try { await api(`/contas-pagar/${conta.id}/desfazer-pagamento`, { method: "PATCH" }); onFeito(); }
    catch (e) { setErro(e instanceof ErroApi ? e.message : "Erro ao desfazer o pagamento."); setEnviando(false); }
  }
  const juros = Number(conta.juros || 0);
  return <ModalBase titulo="Desfazer pagamento" subtitulo={`${conta.fornecedor} · ${conta.descricao}`} onFechar={onFechar}>
    <div className="mt-4 grid grid-cols-3 gap-3 rounded-lg bg-background p-3 text-sm">
      <Info label="Valor pago" valor={formatarMoeda(conta.valorPago || 0)} />
      <Info label="Pago em" valor={conta.dataPagamento ? formatarData(conta.dataPagamento).slice(0, 10) : "—"} />
      <Info label="Vencimento" valor={formatarDataCalendario(conta.vencimento)} />
    </div>
    <p className="mt-4 text-sm text-ink">A conta volta a ficar <strong>em aberto</strong>: sai o valor pago, a data, a forma{juros > 0 ? ` e os juros (${formatarMoeda(juros)})` : ""}. Ela some das contas pagas do mês no Fechamento de Caixa. Comprovantes anexados continuam na conta.</p>
    <p className="mt-2 text-xs text-muted">Use quando marcou como paga por engano. Para mudar a data ou o valor, use Alterar depois.</p>
    {erro && <p role="alert" className="mt-3 text-sm text-danger">{erro}</p>}
    <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
      <Button type="button" variante="secundaria" onClick={onFechar}>Cancelar</Button>
      <Button type="button" variante="perigo" disabled={enviando} onClick={confirmar}>{enviando ? "Desfazendo..." : "Desfazer pagamento"}</Button>
    </div>
  </ModalBase>;
}

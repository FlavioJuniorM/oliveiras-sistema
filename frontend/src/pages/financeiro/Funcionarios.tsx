import { Janela } from "../../components/ui/Janela";
import { FormEvent, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { api, ErroApi } from "../../lib/api";
import { dataLocalISO, formatarDataCalendario, formatarMoeda } from "../../lib/formatadores";
import { Card } from "../../components/ui/Card";
import { Input } from "../../components/ui/Input";
import { Button } from "../../components/ui/Button";
import { IconeDownload, IconeLapis, IconeLixeira, IconeMais } from "../../components/ui/Icones";
import type { FolhaFuncionario, ReciboMes } from "./folhaPdf";
import { BotaoAnexar, CampoArquivo, ListaAnexos, enviarAnexo, enviarArquivoPara, type Anexo } from "../../components/anexos/Anexos";
import { normalizar } from "../../components/fornecedores/fornecedores";
import { ModalExtras } from "./ExtrasFuncionario";

interface Funcionario {
  id: string;
  nome: string;
  funcao: string | null;
  telefone: string | null;
  endereco: string | null;
  cpf: string | null;
  rg: string | null;
  dataNascimento: string | null;
  dataAdmissao: string | null;
  registrado: boolean;
  salario: number;
  chavePix: string | null;
  observacoes: string | null;
  status: "ATIVO" | "INATIVO";
  inicioPagamentos: string;
  proximoPagamento: { id: string; data: string; valor: number } | null;
  ultimoPagamento: { data: string; valor: number } | null;
  atrasados: number;
  valorAtrasado: number;
}

/** Próximo sábado (ou hoje, se for sábado), no formato AAAA-MM-DD. */
function proximoSabado() {
  const d = new Date();
  d.setDate(d.getDate() + ((6 - d.getDay() + 7) % 7));
  return dataLocalISO(d);
}

function ehSabado(dia: string) {
  return new Date(`${dia}T12:00:00Z`).getUTCDay() === 6;
}

function linkWhatsApp(telefone: string) {
  const n = telefone.replace(/\D/g, "");
  if (n.length < 10) return null;
  return `https://wa.me/${n.startsWith("55") ? n : `55${n}`}`;
}

export function Funcionarios() {
  const [funcionarios, setFuncionarios] = useState<Funcionario[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [busca, setBusca] = useState("");
  const [mostrarInativos, setMostrarInativos] = useState(false);
  const [edicao, setEdicao] = useState<{ funcionario?: Funcionario } | null>(null);
  const [exclusao, setExclusao] = useState<Funcionario | null>(null);
  const [aviso, setAviso] = useState("");
  const [descontosDe, setDescontosDe] = useState<Funcionario | null>(null);
  const [folha, setFolha] = useState<{ funcionario?: Funcionario } | null>(null);
  const [historicoDe, setHistoricoDe] = useState<Funcionario | null>(null);
  const [extrasDe, setExtrasDe] = useState<Funcionario | null>(null);

  async function carregar() {
    setCarregando(true);
    try {
      setFuncionarios(await api<Funcionario[]>("/funcionarios"));
    } catch (e) {
      setErro(e instanceof ErroApi ? e.message : "Não foi possível carregar os funcionários.");
    } finally {
      setCarregando(false);
    }
  }

  useEffect(() => {
    carregar();
  }, []);

  const ativos = funcionarios.filter((f) => f.status === "ATIVO");
  const folhaSemanal = ativos.reduce((t, f) => t + f.salario, 0);
  const totalAtrasado = ativos.reduce((t, f) => t + f.valorAtrasado, 0);
  const inativos = funcionarios.length - ativos.length;

  const visiveis = useMemo(() => {
    const termo = normalizar(busca);
    return funcionarios.filter(
      (f) => (mostrarInativos || f.status === "ATIVO") && (!termo || normalizar(`${f.nome} ${f.funcao ?? ""} ${f.telefone ?? ""} ${f.cpf ?? ""}`).includes(termo))
    );
  }, [busca, funcionarios, mostrarInativos]);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <p className="max-w-2xl text-sm text-muted">
          Os salários são pagos <strong className="text-ink">todo sábado</strong>. Cada sábado entra sozinho em{" "}
          <Link to="/financeiro/contas-a-pagar" className="font-semibold text-primary underline-offset-2 hover:underline">Contas a Pagar</Link>, onde você confirma se foi pago.
        </p>
        <div className="flex shrink-0 flex-col gap-2 sm:flex-row">
          <Button variante="secundaria" tamanho="grande" className="whitespace-nowrap" onClick={() => setFolha({})}>
            Folha / recibos
          </Button>
          <Button tamanho="grande" className="whitespace-nowrap" onClick={() => setEdicao({})}>
            <IconeMais tamanho={20} />
            Novo funcionário
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Card><p className="text-sm text-muted">Funcionários ativos</p><p className="mt-1 font-display text-3xl text-ink">{ativos.length}</p></Card>
        <Card><p className="text-sm text-muted">Total a pagar por sábado</p><p className="mt-1 whitespace-nowrap font-display text-3xl text-ink">{formatarMoeda(folhaSemanal)}</p></Card>
        <Card className={totalAtrasado > 0 ? "border-danger/40 bg-danger/[0.04]" : ""}>
          <p className="text-sm text-muted">Sábados atrasados (não confirmados)</p>
          <p className={`mt-1 whitespace-nowrap font-display text-3xl ${totalAtrasado > 0 ? "text-danger" : "text-success"}`}>{totalAtrasado > 0 ? formatarMoeda(totalAtrasado) : "Tudo em dia"}</p>
        </Card>
      </div>

      <Card>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="flex-1"><Input aria-label="Buscar funcionário" placeholder="Buscar por nome, função, telefone ou CPF..." value={busca} onChange={(e) => setBusca(e.target.value)} /></div>
          {inativos > 0 && (
            <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-ink">
              <input type="checkbox" checked={mostrarInativos} onChange={(e) => setMostrarInativos(e.target.checked)} className="h-5 w-5 accent-primary" />
              Mostrar desligados ({inativos})
            </label>
          )}
        </div>
      </Card>

      {aviso && <p role="status" className="rounded-lg bg-success/10 px-4 py-3 text-sm font-semibold text-success">{aviso}</p>}
      {erro && <p role="alert" className="rounded-lg bg-danger/10 px-4 py-3 text-sm text-danger">{erro}</p>}
      {carregando && <Card><p className="text-sm text-muted">Carregando...</p></Card>}
      {!carregando && visiveis.length === 0 && (
        <Card className="py-10 text-center">
          <p className="font-semibold text-ink">{busca ? "Nenhum funcionário encontrado." : "Nenhum funcionário cadastrado ainda."}</p>
          <p className="mt-1 text-sm text-muted">Cadastre a equipe para os salários de sábado aparecerem em Contas a Pagar.</p>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 2xl:grid-cols-3">
        {visiveis.map((f) => {
          const whatsapp = f.telefone ? linkWhatsApp(f.telefone) : null;
          const inativo = f.status === "INATIVO";
          return (
            <Card key={f.id} className={`flex flex-col ${inativo ? "opacity-70" : ""}`}>
              <div className="flex items-start justify-between gap-3">
                <button type="button" onClick={() => setHistoricoDe(f)} className="flex min-w-0 items-center gap-3 text-left" title="Ver histórico de pagamentos">
                  <span aria-hidden className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-ink font-display text-xl text-white">{iniciais(f.nome)}</span>
                  <span className="min-w-0">
                    <span className="block break-words font-display text-xl uppercase leading-tight text-ink hover:text-primary">{f.nome}</span>
                    <span className="block text-sm text-muted">{f.funcao || "Função não informada"}</span>
                  </span>
                </button>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${f.registrado ? "bg-success/10 text-success" : "bg-gold/15 text-gold-texto"}`}>{f.registrado ? "Registrado" : "Sem registro"}</span>
                  {inativo && <span className="rounded-full bg-background px-2.5 py-1 text-xs font-semibold text-muted">Desligado</span>}
                </div>
              </div>

              <div className="mt-4 flex items-baseline justify-between rounded-lg bg-background px-3 py-2.5">
                <span className="text-sm text-muted">Salário por sábado</span>
                <span className="font-display text-2xl text-ink">{formatarMoeda(f.salario)}</span>
              </div>

              {!inativo && (
                <div className="mt-2 grid grid-cols-1 gap-1 text-sm">
                  {f.proximoPagamento && <p className="text-ink">Próximo pagamento: <strong>sáb {formatarDataCalendario(f.proximoPagamento.data).slice(0, 5)}</strong> · {formatarMoeda(f.proximoPagamento.valor)}</p>}
                  {f.atrasados > 0 && <p className="font-semibold text-danger">{f.atrasados} sábado(s) sem confirmar pagamento · {formatarMoeda(f.valorAtrasado)}</p>}
                  {f.ultimoPagamento && <p className="text-muted">Último pago: sáb {formatarDataCalendario(f.ultimoPagamento.data).slice(0, 5)}</p>}
                </div>
              )}

              <dl className="mt-3 grid grid-cols-1 gap-1.5 border-t border-border pt-3 text-sm">
                {f.telefone && <div className="flex gap-2"><dt className="w-24 shrink-0 text-muted">Telefone</dt><dd>{whatsapp ? <a href={whatsapp} target="_blank" rel="noreferrer" className="font-semibold text-success hover:underline">{f.telefone}</a> : f.telefone}</dd></div>}
                {f.endereco && <div className="flex gap-2"><dt className="w-24 shrink-0 text-muted">Endereço</dt><dd className="min-w-0 break-words text-ink">{f.endereco}</dd></div>}
                {f.chavePix && <div className="flex gap-2"><dt className="w-24 shrink-0 text-muted">Chave Pix</dt><dd className="min-w-0 break-all text-ink">{f.chavePix}</dd></div>}
                {f.cpf && <div className="flex gap-2"><dt className="w-24 shrink-0 text-muted">CPF</dt><dd className="text-ink">{f.cpf}</dd></div>}
                {f.dataAdmissao && <div className="flex gap-2"><dt className="w-24 shrink-0 text-muted">Admissão</dt><dd className="text-ink">{formatarDataCalendario(f.dataAdmissao)}</dd></div>}
              </dl>

              {!inativo && (
                <div className="mt-auto grid grid-cols-2 gap-2 pt-4">
                  <Button onClick={() => setHistoricoDe(f)}>Pagamentos</Button>
                  <Button variante="secundaria" onClick={() => setDescontosDe(f)}>Descontos</Button>
                  <Button variante="secundaria" className="col-span-2" onClick={() => setExtrasDe(f)}><IconeMais tamanho={16} />Extras, 13º e férias</Button>
                  <Button variante="secundaria" className="col-span-2" onClick={() => setFolha({ funcionario: f })}><IconeDownload tamanho={16} />Folha / recibo para assinar</Button>
                </div>
              )}
              <div className={`flex gap-2 ${inativo ? "mt-auto pt-4" : "pt-2"}`}>
                <Button variante="secundaria" className="flex-1" onClick={() => setEdicao({ funcionario: f })}><IconeLapis tamanho={16} />Alterar</Button>
                {!inativo && <Button variante="secundaria" className="flex-1 !text-danger hover:!bg-danger/5" aria-label={`Excluir ${f.nome}`} onClick={() => setExclusao(f)}><IconeLixeira tamanho={16} />Excluir</Button>}
              </div>
            </Card>
          );
        })}
      </div>

      {edicao && (
        <ModalFuncionario
          funcionario={edicao.funcionario}
          onFechar={() => setEdicao(null)}
          onSalvo={(nome) => { setEdicao(null); setAviso(`${nome} salvo. Os sábados já estão em Contas a Pagar.`); carregar(); }}
        />
      )}
      {descontosDe && <ModalDescontos funcionario={descontosDe} onFechar={() => setDescontosDe(null)} onMudou={carregar} />}
      {extrasDe && <ModalExtras funcionario={extrasDe} onFechar={() => setExtrasDe(null)} />}
      {historicoDe && <ModalHistorico funcionario={historicoDe} onFechar={() => setHistoricoDe(null)} onFolha={() => { setFolha({ funcionario: historicoDe }); setHistoricoDe(null); }} />}
      {folha && <ModalFolha funcionario={folha.funcionario} onFechar={() => setFolha(null)} />}
      {exclusao && (
        <ModalExcluir
          funcionario={exclusao}
          onFechar={() => setExclusao(null)}
          onExcluido={(mensagem) => { setExclusao(null); setAviso(mensagem); carregar(); }}
        />
      )}
    </div>
  );
}

function Modal({ titulo, onFechar, children }: { titulo: string; onFechar: () => void; children: React.ReactNode }) {
  return <Janela titulo={titulo} onFechar={onFechar} largura="max-w-2xl">{children}</Janela>;
}

function ModalFuncionario({ funcionario, onFechar, onSalvo }: { funcionario?: Funcionario; onFechar: () => void; onSalvo: (nome: string) => void }) {
  const f = funcionario;
  const dia = (v?: string | null) => (v ? v.slice(0, 10) : "");
  const [dados, setDados] = useState({
    nome: f?.nome ?? "",
    funcao: f?.funcao ?? "",
    telefone: f?.telefone ?? "",
    endereco: f?.endereco ?? "",
    cpf: f?.cpf ?? "",
    rg: f?.rg ?? "",
    dataNascimento: dia(f?.dataNascimento),
    dataAdmissao: dia(f?.dataAdmissao),
    salario: f ? String(f.salario) : "",
    chavePix: f?.chavePix ?? "",
    observacoes: f?.observacoes ?? "",
    inicioPagamentos: dia(f?.inicioPagamentos) || proximoSabado(),
  });
  const [registrado, setRegistrado] = useState(f?.registrado ?? false);
  const [ativo, setAtivo] = useState(f ? f.status === "ATIVO" : true);
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const campo = (nome: keyof typeof dados) => ({ value: dados[nome], onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setDados((d) => ({ ...d, [nome]: e.target.value })) });
  const salarioNumero = Number(dados.salario.replace(",", ".")) || 0;
  const mudouSalario = f && salarioNumero > 0 && salarioNumero !== f.salario;

  async function salvar(evento: FormEvent) {
    evento.preventDefault();
    setErro("");
    if (salarioNumero <= 0) return setErro("Informe o valor pago no sábado.");
    if (!ehSabado(dados.inicioPagamentos)) return setErro("O primeiro pagamento precisa cair num sábado.");
    setSalvando(true);
    const corpo = {
      ...dados,
      salario: salarioNumero,
      registrado,
      dataNascimento: dados.dataNascimento || null,
      dataAdmissao: dados.dataAdmissao || null,
      ...(f ? { status: ativo ? "ATIVO" : "INATIVO" } : {}),
    };
    try {
      await api(f ? `/funcionarios/${f.id}` : "/funcionarios", { method: f ? "PUT" : "POST", body: corpo });
      onSalvo(dados.nome.trim());
    } catch (e) {
      setErro(e instanceof ErroApi ? e.message : "Não foi possível salvar o funcionário.");
    } finally {
      setSalvando(false);
    }
  }

  const opcao = (ligado: boolean) => `min-h-11 rounded-lg border-2 px-3 text-sm font-semibold transition ${ligado ? "border-primary bg-primary/[0.07] text-primary" : "border-border bg-white text-ink hover:border-primary/50"}`;

  return (
    <Modal titulo={f ? "Alterar funcionário" : "Novo funcionário"} onFechar={onFechar}>
      <form onSubmit={salvar} className="mt-4 flex flex-col gap-5">
        <section className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Input label="Nome completo" required autoFocus={!f} {...campo("nome")} />
          <Input label="Função" placeholder="Ex.: açougueiro, caixa, entregador" {...campo("funcao")} />
          <Input label="Telefone / WhatsApp" type="tel" inputMode="tel" placeholder="(00) 00000-0000" {...campo("telefone")} />
          <Input label="Data de admissão" type="date" {...campo("dataAdmissao")} />
          <div className="sm:col-span-2"><Input label="Endereço (onde mora)" placeholder="Rua, número, bairro, cidade" {...campo("endereco")} /></div>
          <Input label="CPF" inputMode="numeric" {...campo("cpf")} />
          <Input label="RG" {...campo("rg")} />
          <Input label="Data de nascimento" type="date" {...campo("dataNascimento")} />
          <Input label="Chave Pix (para pagar)" {...campo("chavePix")} />
        </section>

        <fieldset>
          <legend className="text-sm font-medium text-ink">Está registrado (carteira assinada)?</legend>
          <div className="mt-1.5 grid grid-cols-2 gap-2">
            <button type="button" aria-pressed={registrado} onClick={() => setRegistrado(true)} className={opcao(registrado)}>Sim, registrado</button>
            <button type="button" aria-pressed={!registrado} onClick={() => setRegistrado(false)} className={opcao(!registrado)}>Não, sem registro</button>
          </div>
        </fieldset>

        <section className="rounded-xl border-2 border-primary/20 bg-primary/[0.04] p-4">
          <p className="font-semibold text-ink">Pagamento — todo sábado</p>
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input label="Valor pago em cada sábado (R$)" type="number" inputMode="decimal" min="0.01" step="0.01" required {...campo("salario")} />
            <Input label="Primeiro sábado a pagar" type="date" required {...campo("inicioPagamentos")} />
          </div>
          {dados.inicioPagamentos && !ehSabado(dados.inicioPagamentos) && <p className="mt-2 text-xs font-semibold text-danger">Essa data não é sábado.</p>}
          <p className="mt-2 text-xs text-muted">
            A partir desse sábado, todo sábado entra em Contas a Pagar com o valor de {formatarMoeda(salarioNumero)}.
            {mudouSalario && " O novo valor vale para os próximos sábados ainda não pagos."}
          </p>
        </section>

        {f && (
          <fieldset>
            <legend className="text-sm font-medium text-ink">Situação</legend>
            <div className="mt-1.5 grid grid-cols-2 gap-2">
              <button type="button" aria-pressed={ativo} onClick={() => setAtivo(true)} className={opcao(ativo)}>Trabalhando</button>
              <button type="button" aria-pressed={!ativo} onClick={() => setAtivo(false)} className={opcao(!ativo)}>Desligado</button>
            </div>
            {!ativo && f.status === "ATIVO" && <p className="mt-1.5 text-xs text-muted">Os próximos sábados ainda não pagos saem de Contas a Pagar.</p>}
          </fieldset>
        )}

        <div className="flex flex-col gap-1.5">
          <label htmlFor="obs-funcionario" className="text-sm font-medium text-ink">Observações (opcional)</label>
          <textarea id="obs-funcionario" rows={2} {...campo("observacoes")} className="w-full rounded-lg border border-border bg-white px-3.5 py-3 text-sm outline-none focus:border-primary" placeholder="Ex.: folga às quartas, vale-transporte..." />
        </div>

        {erro && <p role="alert" className="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">{erro}</p>}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variante="secundaria" onClick={onFechar}>Cancelar</Button>
          <Button type="submit" tamanho="grande" disabled={salvando}>{salvando ? "Salvando..." : f ? "Salvar alterações" : "Cadastrar funcionário"}</Button>
        </div>
      </form>
    </Modal>
  );
}

function ModalExcluir({ funcionario, onFechar, onExcluido }: { funcionario: Funcionario; onFechar: () => void; onExcluido: (mensagem: string) => void }) {
  const [erro, setErro] = useState("");
  const [excluindo, setExcluindo] = useState(false);

  async function excluir() {
    setErro("");
    setExcluindo(true);
    try {
      const r = await api<{ excluido: boolean; desativado: boolean }>(`/funcionarios/${funcionario.id}`, { method: "DELETE" });
      onExcluido(r.desativado ? `${funcionario.nome} foi desligado. Os salários já pagos continuam no histórico.` : `${funcionario.nome} foi excluído.`);
    } catch (e) {
      setErro(e instanceof ErroApi ? e.message : "Não foi possível excluir.");
      setExcluindo(false);
    }
  }

  return (
    <Modal titulo="Excluir funcionário?" onFechar={onFechar}>
      <div className="mt-4 rounded-lg bg-background p-4 text-sm">
        <p className="font-semibold text-ink">{funcionario.nome}</p>
        <p className="text-muted">{funcionario.funcao || "Sem função"} · {formatarMoeda(funcionario.salario)} por sábado</p>
      </div>
      <p className="mt-4 text-sm text-ink">Os próximos sábados ainda não pagos saem de Contas a Pagar. Se ele já recebeu algum salário pelo sistema, fica como “Desligado” para não perder o histórico.</p>
      {funcionario.atrasados > 0 && <p className="mt-2 rounded-lg bg-gold/15 px-3 py-2 text-sm text-ink">Atenção: há {funcionario.atrasados} sábado(s) já vencido(s) sem confirmar pagamento. Eles continuam em Contas a Pagar.</p>}
      {erro && <p role="alert" className="mt-3 text-sm text-danger">{erro}</p>}
      <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variante="secundaria" onClick={onFechar}>Não, manter</Button>
        <Button variante="perigo" disabled={excluindo} onClick={excluir}><IconeLixeira tamanho={16} />{excluindo ? "Excluindo..." : "Sim, excluir"}</Button>
      </div>
    </Modal>
  );
}

// ───────────── Descontos (adiantamento, vale, carne...) ─────────────

interface Desconto {
  id: string;
  grupoId: string;
  tipo: "ADIANTAMENTO" | "VALE" | "CARNE" | "OUTRO";
  rotulo: string;
  data: string;
  valor: number;
  descricao: string | null;
  sabado: string | null;
  sabadoPago: boolean;
  vemDe?: { sabado: string; total: number } | null; // pendente da semana anterior
  continuaEm?: { sabado: string; valor: number }[]; // o restante vai para estes sábados
}

const TIPOS_DESCONTO: { id: Desconto["tipo"]; rotulo: string; exemplo: string }[] = [
  { id: "ADIANTAMENTO", rotulo: "Adiantamento", exemplo: "Ex.: adiantamento em dinheiro" },
  { id: "VALE", rotulo: "Vale", exemplo: "Ex.: vale para o mercado" },
  { id: "CARNE", rotulo: "Carne / produtos", exemplo: "Ex.: 2 kg de picanha" },
  { id: "OUTRO", rotulo: "Outro", exemplo: "Ex.: quebra de material" },
];

/** Quantos sábados para trás ainda dá para lançar desconto (o backend usa a mesma regra). */
const SABADOS_ANTERIORES_EDITAVEIS = 3;

/** Sábado de N semanas atrás, contando a partir do sábado desta semana. */
function sabadoAnterior(semanas: number) {
  const d = new Date(`${proximoSabado()}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 7 * semanas);
  return d.toISOString().slice(0, 10);
}

/** Sábados que dá para escolher: os três anteriores e o desta semana, do mais antigo para o mais novo. */
function sabadosParaDescontar() {
  const lista: string[] = [];
  for (let n = SABADOS_ANTERIORES_EDITAVEIS; n >= 1; n--) lista.push(sabadoAnterior(n));
  lista.push(proximoSabado());
  return lista;
}

/** Sábado da semana em que pegou; semanas mais antigas caem no sábado mais antigo que ainda dá para mexer. */
function sabadoDoDesconto(dia: string) {
  const d = new Date(`${dia}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + ((6 - d.getUTCDay() + 7) % 7));
  const doDia = d.toISOString().slice(0, 10);
  const limite = sabadoAnterior(SABADOS_ANTERIORES_EDITAVEIS);
  return doDia > limite ? doDia : limite;
}

function rotuloSemana(sabado: string) {
  if (sabado === proximoSabado()) return "esta semana";
  if (sabado === sabadoAnterior(1)) return "semana que fechou";
  if (sabado === sabadoAnterior(2)) return "semana retrasada";
  return "3 semanas atrás";
}

const sabadoCurto = (iso: string) => `sáb ${formatarDataCalendario(iso).slice(0, 5)}`;

// ───────────── Visual compartilhado: cabeçalho do funcionário ─────────────

function iniciais(nome: string) {
  const partes = nome.trim().split(/\s+/);
  return ((partes[0]?.[0] ?? "") + (partes.length > 1 ? partes[partes.length - 1][0] : "")).toUpperCase();
}

function PainelFuncionario({ funcionario, rotulo, onFechar, children, largo = false }: { funcionario: Funcionario; rotulo: string; onFechar: () => void; children: React.ReactNode; largo?: boolean }) {
  useEffect(() => {
    const fechar = (e: KeyboardEvent) => { if (e.key === "Escape") onFechar(); };
    window.addEventListener("keydown", fechar);
    return () => window.removeEventListener("keydown", fechar);
  }, [onFechar]);
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/50 sm:items-center sm:px-4" onClick={onFechar}>
      <div role="dialog" aria-modal="true" aria-label={`${rotulo} — ${funcionario.nome}`} className={`max-h-[94vh] w-full ${largo ? "max-w-4xl" : "max-w-2xl"} overflow-y-auto rounded-t-card bg-surface shadow-2xl sm:rounded-card`} onClick={(e) => e.stopPropagation()}>
        <div className="sticky top-0 z-10 flex items-center gap-3 bg-ink px-5 py-4 text-white sm:px-6">
          <span aria-hidden className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-primary font-display text-xl">{iniciais(funcionario.nome)}</span>
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-semibold uppercase tracking-widest text-white/60">{rotulo}</p>
            <p className="truncate font-display text-2xl uppercase leading-tight">{funcionario.nome}</p>
            <p className="truncate text-xs text-white/70">{funcionario.funcao || "Função não informada"} · {formatarMoeda(funcionario.salario)} por sábado · {funcionario.registrado ? "registrado" : "sem registro"}</p>
          </div>
          <button type="button" onClick={onFechar} aria-label="Fechar" className="h-10 w-10 shrink-0 rounded-lg text-2xl text-white/70 hover:bg-white/10">×</button>
        </div>
        <div className="p-5 sm:p-6">{children}</div>
      </div>
    </div>
  );
}

const CORES_TIPO: Record<Desconto["tipo"], string> = {
  ADIANTAMENTO: "bg-primary/10 text-primary",
  VALE: "bg-gold/25 text-ink",
  CARNE: "bg-danger/10 text-danger",
  OUTRO: "bg-background text-muted",
};
const DICA_TIPO: Record<Desconto["tipo"], string> = {
  ADIANTAMENTO: "dinheiro antes do sábado",
  VALE: "vale ou compra",
  CARNE: "levou da loja",
  OUTRO: "quebra, falta...",
};

function ModalDescontos({ funcionario, onFechar, onMudou }: { funcionario: Funcionario; onFechar: () => void; onMudou: () => void }) {
  const [descontos, setDescontos] = useState<Desconto[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [tipo, setTipo] = useState<Desconto["tipo"]>("VALE");
  const [data, setData] = useState(dataLocalISO());
  const [valor, setValor] = useState("");
  const [descricao, setDescricao] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [excluindo, setExcluindo] = useState<string | null>(null);
  const [verPagos, setVerPagos] = useState(false);

  async function carregar() {
    try {
      setDescontos(await api<Desconto[]>(`/funcionarios/${funcionario.id}/descontos`));
    } catch (e) {
      setErro(e instanceof ErroApi ? e.message : "Não foi possível carregar os descontos.");
    } finally {
      setCarregando(false);
    }
  }
  useEffect(() => {
    carregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [funcionario.id]);

  const valorNumero = Number(valor.replace(/\./g, "").replace(",", ".")) || 0;
  const [sabadoEscolhido, setSabadoEscolhido] = useState<string | null>(null);
  const sabadoAlvo = sabadoEscolhido ?? (data ? sabadoDoDesconto(data) : "");
  const opcoesSabado = sabadosParaDescontar();
  const jaNoSabado = descontos.filter((d) => !d.sabadoPago && d.sabado?.slice(0, 10) === sabadoAlvo).reduce((t, d) => t + d.valor, 0);
  const sobra = funcionario.salario - jaNoSabado - valorNumero;
  const passaDoSalario = sobra < 0;

  async function salvar(e: FormEvent) {
    e.preventDefault();
    setErro("");
    setAviso("");
    if (valorNumero <= 0) return setErro("Informe o valor.");
    setSalvando(true);
    try {
      const r = await api<{ partes: { sabado: string; valor: number }[] }>(`/funcionarios/${funcionario.id}/descontos`, {
        method: "POST",
        body: { tipo, data, valor: valorNumero, descricao: descricao.trim() || null, sabado: sabadoAlvo || null },
      });
      setAviso(`Lançado! ${r.partes.map((p) => `${formatarMoeda(p.valor)} no ${sabadoCurto(p.sabado)}`).join(" e ")}. Já aparece em Contas a Pagar.`);
      setValor("");
      setDescricao("");
      await carregar();
      onMudou();
    } catch (e) {
      setErro(e instanceof ErroApi ? e.message : "Não foi possível lançar o desconto.");
    } finally {
      setSalvando(false);
    }
  }

  async function excluir(d: Desconto, total: number) {
    if (!window.confirm(`Excluir ${d.rotulo.toLowerCase()} de ${formatarMoeda(total)}? O salário do sábado volta ao valor certo.`)) return;
    setErro("");
    setAviso("");
    setExcluindo(d.id);
    try {
      await api(`/funcionarios/descontos/${d.id}`, { method: "DELETE" });
      setAviso("Desconto excluído. O salário do sábado voltou ao valor certo.");
      await carregar();
      onMudou();
    } catch (e) {
      setErro(e instanceof ErroApi ? e.message : "Não foi possível excluir.");
    } finally {
      setExcluindo(null);
    }
  }

  // Agrupa as partes do mesmo desconto (quando passou do salário e foi para o sábado seguinte)
  const grupos = useMemo(() => {
    const mapa = new Map<string, Desconto[]>();
    for (const d of descontos) mapa.set(d.grupoId, [...(mapa.get(d.grupoId) ?? []), d]);
    return Array.from(mapa.values());
  }, [descontos]);
  // Em aberto enquanto alguma parte ainda não foi descontada (ex.: passou do salário e foi para o sábado seguinte)
  const abertos = grupos.filter((g) => g.some((p) => !p.sabadoPago));
  const pagos = grupos.filter((g) => g.every((p) => p.sabadoPago));
  const pendentes = descontos.filter((d) => !d.sabadoPago).reduce((t, d) => t + d.valor, 0);

  const linha = (partes: Desconto[]) => {
    const d = partes[0];
    const total = partes.reduce((t, p) => t + p.valor, 0);
    const pago = partes.every((p) => p.sabadoPago);
    return (
      <li key={d.grupoId} className="flex items-center gap-3 px-3 py-3">
        <span className={`shrink-0 rounded-lg px-2 py-1 text-[11px] font-bold uppercase ${CORES_TIPO[d.tipo]}`}>{d.rotulo}</span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm text-ink">{d.descricao || <span className="text-muted">Sem descrição</span>}</p>
          <p className="text-xs text-muted">
            Pegou {formatarDataCalendario(d.data).slice(0, 5)} · {pago ? "descontado" : "desconta"} no{" "}
            {partes.map((p) => (p.sabado ? `${sabadoCurto(p.sabado)}${partes.length > 1 ? ` (${formatarMoeda(p.valor)})` : ""}` : "sábado excluído")).join(" e ")}
          </p>
        </div>
        <strong className={`shrink-0 whitespace-nowrap ${pago ? "text-muted" : "text-danger"}`}>− {formatarMoeda(total)}</strong>
        {!pago && (
          <button type="button" onClick={() => excluir(d, total)} disabled={excluindo === d.id} aria-label={`Excluir ${d.rotulo} de ${formatarMoeda(total)}`} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-danger hover:bg-danger/5 disabled:opacity-40">
            <IconeLixeira tamanho={16} />
          </button>
        )}
      </li>
    );
  };

  return (
    <PainelFuncionario funcionario={funcionario} rotulo="Descontos" onFechar={onFechar} largo>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_280px]">
        <form onSubmit={salvar} className="flex flex-col gap-5">
          <section>
            <p className="text-sm font-semibold text-ink"><span className="mr-2 inline-flex h-6 w-6 items-center justify-center rounded-full bg-ink text-xs text-white">1</span>O que ele pegou?</p>
            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {TIPOS_DESCONTO.map((t) => (
                <button key={t.id} type="button" onClick={() => setTipo(t.id)} aria-pressed={tipo === t.id}
                  className={`min-h-16 rounded-xl border-2 px-2 py-2 text-left transition ${tipo === t.id ? "border-primary bg-primary/[0.06]" : "border-border bg-white hover:border-ink/30"}`}>
                  <span className={`block text-sm font-semibold ${tipo === t.id ? "text-primary" : "text-ink"}`}>{t.rotulo}</span>
                  <span className="block text-[11px] text-muted">{DICA_TIPO[t.id]}</span>
                </button>
              ))}
            </div>
          </section>

          <section>
            <p className="text-sm font-semibold text-ink"><span className="mr-2 inline-flex h-6 w-6 items-center justify-center rounded-full bg-ink text-xs text-white">2</span>Quanto e quando?</p>
            <div className="mt-2 grid grid-cols-2 gap-3">
              <div>
                <Input label="Valor (R$)" inputMode="decimal" placeholder="0,00" value={valor} onChange={(e) => setValor(e.target.value.replace(/[^\d,.]/g, ""))} required />
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {[20, 50, 100, 200].map((v) => <button key={v} type="button" onClick={() => setValor(String(v))} className="h-8 rounded-full border border-border px-2.5 text-xs font-semibold text-ink hover:bg-background">R$ {v}</button>)}
                </div>
              </div>
              <Input label="Dia em que pegou" type="date" value={data} max={dataLocalISO()} onChange={(e) => { setData(e.target.value); setSabadoEscolhido(null); }} required />
            </div>
            <div className="mt-3"><Input label="Descrição (opcional)" placeholder={TIPOS_DESCONTO.find((t) => t.id === tipo)?.exemplo} value={descricao} maxLength={300} onChange={(e) => setDescricao(e.target.value)} /></div>
          </section>

          <section>
            <p className="text-sm font-semibold text-ink"><span className="mr-2 inline-flex h-6 w-6 items-center justify-center rounded-full bg-ink text-xs text-white">3</span>Descontar no salário de</p>
            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {opcoesSabado.map((s) => (
                <button key={s} type="button" onClick={() => setSabadoEscolhido(s)} aria-pressed={sabadoAlvo === s}
                  className={`min-h-14 rounded-xl border-2 px-3 py-2 text-left ${sabadoAlvo === s ? "border-primary bg-primary/[0.06]" : "border-border bg-white hover:border-ink/30"}`}>
                  <span className={`block text-sm font-semibold ${sabadoAlvo === s ? "text-primary" : "text-ink"}`}>{sabadoCurto(s)}</span>
                  <span className="block text-[11px] text-muted">{rotuloSemana(s)}</span>
                </button>
              ))}
            </div>
            {sabadoAlvo && sabadoAlvo < proximoSabado() && <p className="mt-1.5 text-xs text-muted">Se esse sábado já estiver pago, o desconto vai para o próximo sábado em aberto.</p>}
          </section>

          {erro && <p role="alert" className="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">{erro}</p>}
          {aviso && <p role="status" className="rounded-lg bg-success/10 px-3 py-2 text-sm font-semibold text-success">{aviso}</p>}
          {valorNumero > 0 && (
            <p className="rounded-lg bg-background px-3 py-2 text-sm text-ink lg:hidden">
              {sabadoAlvo ? sabadoCurto(sabadoAlvo) : "Sábado"}: {formatarMoeda(funcionario.salario)}{jaNoSabado > 0 ? ` − ${formatarMoeda(jaNoSabado)}` : ""} − {formatarMoeda(valorNumero)} = <strong className={passaDoSalario ? "text-danger" : "text-success"}>vai receber {formatarMoeda(Math.max(sobra, 0))}</strong>
              {passaDoSalario && <span className="block text-xs text-gold-texto">Passou do salário: {formatarMoeda(-sobra)} vai para o sábado seguinte.</span>}
            </p>
          )}
          <Button type="submit" tamanho="grande" disabled={salvando}><IconeMais tamanho={18} />{salvando ? "Lançando..." : valorNumero > 0 ? `Lançar desconto de ${formatarMoeda(valorNumero)}` : "Lançar desconto"}</Button>
        </form>

        {/* Prévia do sábado: como fica o salário */}
        <aside className="hidden h-fit rounded-xl border-2 border-dashed border-border bg-background/60 p-4 lg:sticky lg:top-24 lg:block">
          <p className="text-[11px] font-bold uppercase tracking-widest text-muted">Como fica o {sabadoAlvo ? sabadoCurto(sabadoAlvo) : "sábado"}</p>
          <ul className="mt-3 flex flex-col gap-1.5 text-sm">
            <li className="flex justify-between gap-2"><span className="text-ink">Salário</span><span className="text-ink">{formatarMoeda(funcionario.salario)}</span></li>
            {jaNoSabado > 0 && <li className="flex justify-between gap-2"><span className="text-muted">Já lançados</span><span className="text-danger">− {formatarMoeda(jaNoSabado)}</span></li>}
            <li className="flex justify-between gap-2"><span className="text-muted">Este desconto</span><span className="text-danger">− {formatarMoeda(valorNumero)}</span></li>
          </ul>
          <div className="mt-3 border-t-2 border-dashed border-border pt-3">
            <p className="text-xs text-muted">Vai receber</p>
            <p className={`font-display text-3xl ${passaDoSalario ? "text-danger" : "text-success"}`}>{formatarMoeda(Math.max(sobra, 0))}</p>
            {passaDoSalario && <p className="mt-1 text-xs text-gold-texto">Passou do salário: {formatarMoeda(-sobra)} vai para o sábado seguinte.</p>}
          </div>
          {pendentes > 0 && <p className="mt-3 rounded-lg bg-white px-3 py-2 text-xs text-ink">Total ainda a descontar: <strong className="text-danger">{formatarMoeda(pendentes)}</strong></p>}
        </aside>
      </div>

      <section className="mt-6">
        <div className="flex items-baseline justify-between gap-3">
          <p className="font-display text-xl uppercase text-ink">A descontar</p>
          {pendentes > 0 && <p className="text-sm font-semibold text-danger">− {formatarMoeda(pendentes)}</p>}
        </div>
        {carregando ? <p className="mt-2 text-sm text-muted">Carregando...</p>
          : abertos.length === 0 ? <p className="mt-2 rounded-lg bg-background px-3 py-4 text-center text-sm text-muted">Nada a descontar nos próximos sábados.</p>
          : <ul className="mt-2 divide-y divide-border rounded-xl border border-border">{abertos.map(linha)}</ul>}
        {pagos.length > 0 && (
          <div className="mt-4">
            <button type="button" onClick={() => setVerPagos(!verPagos)} aria-expanded={verPagos} className="flex min-h-10 items-center gap-2 text-sm font-semibold text-muted hover:text-ink">
              <span className={`transition-transform ${verPagos ? "rotate-90" : ""}`} aria-hidden>›</span>
              Já descontados em sábados pagos ({pagos.length})
            </button>
            {verPagos && <ul className="mt-1 divide-y divide-border rounded-xl border border-border bg-background/40">{pagos.map(linha)}</ul>}
          </div>
        )}
      </section>
    </PainelFuncionario>
  );
}

// ───────────── Folha de pagamento (recibo para assinar) ─────────────

/** Sábados para escolher: o desta semana e os 12 anteriores (a semana vira no domingo). */
function sabadosParaEscolher() {
  const base = new Date(`${proximoSabado()}T12:00:00Z`);
  const lista: string[] = [];
  for (let i = -12; i <= 0; i++) {
    const d = new Date(base);
    d.setUTCDate(d.getUTCDate() + i * 7);
    lista.push(d.toISOString().slice(0, 10));
  }
  return lista.reverse();
}

/** Meses para escolher: o atual e os 12 anteriores (AAAA-MM). */
function mesesParaEscolher() {
  const hoje = dataLocalISO();
  const ano = Number(hoje.slice(0, 4));
  const mes = Number(hoje.slice(5, 7));
  const lista: string[] = [];
  for (let i = 0; i <= 12; i++) {
    const d = new Date(Date.UTC(ano, mes - 1 - i, 1));
    lista.push(d.toISOString().slice(0, 7));
  }
  return lista;
}

const NOMES_MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const rotuloMes = (mes: string) => `${NOMES_MESES[Number(mes.slice(5, 7)) - 1]} ${mes.slice(0, 4)}`;

type SituacaoMes = "FECHADO" | "PENDENTE_RECIBO" | "PRONTO" | "ABERTO" | "REABERTO";

/** Etiqueta da situação do mês: [texto, classes]. ABERTO não tem etiqueta. */
const ETIQUETA_MES: Record<SituacaoMes, [string, string] | null> = {
  FECHADO: ["Mês fechado", "bg-success/10 text-success"],
  PRONTO: ["Pronto para fechar", "bg-primary/10 text-primary"],
  PENDENTE_RECIBO: ["Falta recibo do mês", "bg-gold/15 text-gold-texto"],
  REABERTO: ["Destravado", "bg-danger/10 text-danger"],
  ABERTO: null,
};

interface ReciboMesApi extends ReciboMes {
  situacao: SituacaoMes;
  status: "ABERTO" | "FECHADO" | "REABERTO";
}

function ModalFolha({ funcionario, onFechar }: { funcionario?: Funcionario; onFechar: () => void }) {
  const sabados = useMemo(sabadosParaEscolher, []);
  const meses = useMemo(mesesParaEscolher, []);
  const [periodo, setPeriodo] = useState<"semana" | "mes">("semana");
  const [sabado, setSabado] = useState(proximoSabado());
  const [mes, setMes] = useState(dataLocalISO().slice(0, 7));
  const [folhas, setFolhas] = useState<FolhaFuncionario[] | null>(null);
  const [mensais, setMensais] = useState<ReciboMesApi[] | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [gerando, setGerando] = useState(false);
  const [erro, setErro] = useState("");

  useEffect(() => {
    let cancelado = false;
    setCarregando(true);
    setErro("");
    const filtro = funcionario ? `&funcionarioId=${funcionario.id}` : "";
    const busca =
      periodo === "semana"
        ? api<FolhaFuncionario[]>(`/funcionarios/folha?sabado=${sabado}${filtro}`).then((r) => !cancelado && setFolhas(r))
        : api<ReciboMesApi[]>(`/funcionarios/mes?mes=${mes}${filtro}`).then((r) => !cancelado && setMensais(r));
    busca
      .catch((e) => !cancelado && setErro(e instanceof ErroApi ? e.message : "Não foi possível montar a folha."))
      .finally(() => !cancelado && setCarregando(false));
    return () => {
      cancelado = true;
    };
  }, [periodo, sabado, mes, funcionario]);

  const linhas = periodo === "semana" ? folhas : mensais;

  async function baixar() {
    if (!linhas?.length) return;
    setGerando(true);
    try {
      const pdf = await import("./folhaPdf");
      if (periodo === "semana") await pdf.gerarPdfFolha(folhas ?? []);
      else await pdf.gerarPdfReciboMensal(mensais ?? []);
    } catch (e) {
      console.error(e);
      setErro("Não foi possível gerar o PDF.");
    } finally {
      setGerando(false);
    }
  }

  const totais =
    periodo === "semana"
      ? (folhas ?? []).reduce((t, f) => ({ bruto: t.bruto + f.salarioBruto, desc: t.desc + f.totalDescontos, liq: t.liq + f.liquido }), { bruto: 0, desc: 0, liq: 0 })
      : (mensais ?? []).reduce((t, f) => ({ bruto: t.bruto + f.totalBruto, desc: t.desc + f.totalDescontos, liq: t.liq + f.totalLiquido }), { bruto: 0, desc: 0, liq: 0 });
  const opcao = (ligado: boolean) => `min-h-10 rounded-lg px-3 text-sm font-semibold ${ligado ? "bg-ink text-white" : "text-ink hover:bg-background"}`;

  return (
    <Modal titulo={funcionario ? `Folha de pagamento — ${funcionario.nome}` : "Folha de pagamento"} onFechar={onFechar}>
      <div role="tablist" aria-label="Recibo por semana ou por mês" className="mt-3 grid grid-cols-2 gap-1 rounded-xl border border-border bg-white p-1">
        <button type="button" role="tab" aria-selected={periodo === "semana"} onClick={() => setPeriodo("semana")} className={opcao(periodo === "semana")}>Semanal</button>
        <button type="button" role="tab" aria-selected={periodo === "mes"} onClick={() => setPeriodo("mes")} className={opcao(periodo === "mes")}>Mensal</button>
      </div>
      <p className="mt-2 text-sm text-muted">
        {periodo === "semana"
          ? "Recibo de um sábado com salário, descontos e valor líquido para o funcionário conferir e assinar. Sai em 2 vias (empresa e funcionário)."
          : "Recibo do mês com todas as semanas, descontos e o total líquido, para o funcionário assinar uma vez só. Depois de assinado, anexe a foto no histórico de pagamentos para validar e fechar o mês."}
      </p>
      {periodo === "semana" ? (
        <label className="mt-4 flex flex-col gap-1.5 text-sm font-medium text-ink">
          Sábado do pagamento
          <select value={sabado} onChange={(e) => setSabado(e.target.value)} className="h-11 rounded-lg border border-border bg-white px-3 text-sm focus:border-primary focus:outline-none">
            {sabados.map((s) => (
              <option key={s} value={s}>
                {formatarDataCalendario(s)}{s === proximoSabado() ? " (este sábado)" : s < proximoSabado() ? " (já passou)" : ""}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <label className="mt-4 flex flex-col gap-1.5 text-sm font-medium text-ink">
          Mês
          <select value={mes} onChange={(e) => setMes(e.target.value)} className="h-11 rounded-lg border border-border bg-white px-3 text-sm focus:border-primary focus:outline-none">
            {meses.map((m) => (
              <option key={m} value={m}>{rotuloMes(m)}{m === dataLocalISO().slice(0, 7) ? " (este mês)" : ""}</option>
            ))}
          </select>
        </label>
      )}

      {erro && <p role="alert" className="mt-3 rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">{erro}</p>}
      {carregando && <p className="mt-4 text-sm text-muted">Carregando...</p>}
      {!carregando && linhas && linhas.length === 0 && <p className="mt-4 rounded-lg bg-background px-3 py-4 text-center text-sm text-muted">{periodo === "semana" ? "Nenhum salário lançado nesse sábado." : "Nenhum salário lançado nesse mês."}</p>}
      {!carregando && linhas && linhas.length > 0 && (
        <div className="mt-4 overflow-x-auto rounded-lg border border-border">
          <table className="w-full min-w-[460px] text-sm">
            <thead>
              <tr className="bg-background text-left text-xs uppercase tracking-wide text-muted">
                <th className="px-3 py-2 font-medium">Funcionário</th>
                <th className="px-3 py-2 text-right font-medium">Salário</th>
                <th className="px-3 py-2 text-right font-medium">Descontos</th>
                <th className="px-3 py-2 text-right font-medium">{periodo === "semana" ? "A receber" : "Líquido do mês"}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {periodo === "semana" &&
                (folhas ?? []).map((f) => (
                  <tr key={f.contaId}>
                    <td className="px-3 py-2">
                      <span className="font-semibold text-ink">{f.funcionario.nome}</span>
                      {f.descontos.length > 0 && <span className="block text-xs text-muted">{f.descontos.map((d) => `${d.rotulo} ${formatarMoeda(d.valor)}`).join(" · ")}</span>}
                      {f.status === "PAGO" && f.valorPago > 0 && <span className="block text-xs font-semibold text-success">Pago</span>}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-right">{formatarMoeda(f.salarioBruto)}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-right text-danger">{f.totalDescontos > 0 ? `− ${formatarMoeda(f.totalDescontos)}` : "—"}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-right font-bold text-ink">{formatarMoeda(f.liquido)}</td>
                  </tr>
                ))}
              {periodo === "mes" &&
                (mensais ?? []).map((r) => {
                  const etiqueta = ETIQUETA_MES[r.situacao];
                  const aPagar = r.semanas.filter((s) => s.status !== "PAGO" && !s.todoDescontado && s.liquido > 0).length;
                  return (
                    <tr key={r.funcionario.id}>
                      <td className="px-3 py-2">
                        <span className="font-semibold text-ink">{r.funcionario.nome}</span>
                        <span className="block text-xs text-muted">{r.semanas.length} semana(s){aPagar ? ` · ${aPagar} a pagar` : ""}</span>
                        {etiqueta && <span className={`mt-0.5 inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold ${etiqueta[1]}`}>{etiqueta[0]}</span>}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-right">{formatarMoeda(r.totalBruto)}</td>
                      <td className="whitespace-nowrap px-3 py-2 text-right text-danger">{r.totalDescontos > 0 ? `− ${formatarMoeda(r.totalDescontos)}` : "—"}</td>
                      <td className="whitespace-nowrap px-3 py-2 text-right font-bold text-ink">{formatarMoeda(r.totalLiquido)}</td>
                    </tr>
                  );
                })}
            </tbody>
            {linhas.length > 1 && (
              <tfoot>
                <tr className="bg-background font-semibold">
                  <td className="px-3 py-2">Total</td>
                  <td className="whitespace-nowrap px-3 py-2 text-right">{formatarMoeda(totais.bruto)}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-right text-danger">− {formatarMoeda(totais.desc)}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-right">{formatarMoeda(totais.liq)}</td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      )}
      <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variante="secundaria" onClick={onFechar}>Fechar</Button>
        <Button tamanho="grande" disabled={!linhas?.length || gerando || carregando} onClick={baixar}>
          <IconeDownload tamanho={18} />
          {gerando ? "Gerando PDF..." : linhas && linhas.length > 1 ? `Baixar PDF (${linhas.length} recibos)` : periodo === "semana" ? "Baixar PDF para assinar" : "Baixar recibo do mês"}
        </Button>
      </div>
    </Modal>
  );
}

// ───────────── Histórico de pagamentos do funcionário ─────────────

interface PagamentoHistorico {
  contaId: string;
  sabado: string;
  salarioBruto: number;
  totalDescontos: number;
  liquido: number;
  valorPago: number;
  status: string;
  todoDescontado?: boolean; // os descontos levaram o salário todo: nada a pagar
  dataPagamento: string | null;
  formaPagamento: string | null;
  descontos: Desconto[];
  anexos: Anexo[];
  editavel: boolean;
  mes: string;
  mesFechado: boolean;
}

interface MesHistorico {
  mes: string;
  status: "ABERTO" | "FECHADO" | "REABERTO";
  situacao: SituacaoMes;
  tudoPago: boolean;
  reciboValido: boolean;
  totalLiquido: number;
  temSemanaAntiga: boolean;
  fechadoEm: string | null;
  totalFechado: number | null;
  reabertoEm: string | null;
  motivoReabertura: string | null;
  recibos: { id: string; nome: string; tipoMime: string; tamanho: number; criadoEm: string; totalNoEnvio: number; valeParaOTotal: boolean }[];
}

interface Historico {
  funcionario: { id: string; nome: string; funcao: string | null; salario: number; registrado: boolean };
  resumo: { totalRecebido: number; totalDescontado: number; semanasPagas: number; semRecibo: number };
  pagamentos: PagamentoHistorico[];
  meses: MesHistorico[];
}

const MESES_CURTOS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

function ModalHistorico({ funcionario, onFechar, onFolha }: { funcionario: Funcionario; onFechar: () => void; onFolha: () => void }) {
  const [dados, setDados] = useState<Historico | null>(null);
  const [erro, setErro] = useState("");
  const [filtro, setFiltro] = useState<"todos" | "pagos" | "abertos" | "semRecibo">("todos");
  const [aberto, setAberto] = useState<string | null>(null);
  const [baixando, setBaixando] = useState<string | null>(null);
  const [primeiraCarga, setPrimeiraCarga] = useState(true);

  async function carregar() {
    try {
      const h = await api<Historico>(`/funcionarios/${funcionario.id}/historico`);
      setDados(h);
      // Na primeira vez já abre a semana que precisa de atenção (a pagar mais antiga que ainda dá para mexer)
      if (primeiraCarga) {
        const alvo = [...h.pagamentos].filter((p) => p.status !== "PAGO" && p.editavel).sort((a, b) => a.sabado.localeCompare(b.sabado))[0];
        if (alvo) { setAberto(alvo.contaId); setMesesAbertos(new Set([dataLocalISO().slice(0, 7), alvo.sabado.slice(0, 7)])); }
        setPrimeiraCarga(false);
      }
    } catch (e) {
      setErro(e instanceof ErroApi ? e.message : "Não foi possível carregar o histórico.");
    }
  }
  useEffect(() => {
    carregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [funcionario.id]);

  async function baixarRecibo(sabado: string) {
    setBaixando(sabado);
    try {
      const folhas = await api<FolhaFuncionario[]>(`/funcionarios/folha?sabado=${sabado.slice(0, 10)}&funcionarioId=${funcionario.id}`);
      const { gerarPdfFolha } = await import("./folhaPdf");
      await gerarPdfFolha(folhas);
    } catch (e) {
      setErro(e instanceof ErroApi ? e.message : "Não foi possível gerar o recibo.");
    } finally {
      setBaixando(null);
    }
  }

  const infoMes = useMemo(() => new Map((dados?.meses ?? []).map((m) => [m.mes, m])), [dados]);
  // Recibo da semana assinado, ou recibo do mês assinado anexado
  const temRecibo = (p: PagamentoHistorico) => p.anexos.some((a) => a.tipo === "RECIBO_ASSINADO") || (infoMes.get(p.mes)?.recibos.length ?? 0) > 0;
  const [mesesAbertos, setMesesAbertos] = useState<Set<string>>(new Set([dataLocalISO().slice(0, 7)]));
  const alternarMes = (chave: string) =>
    setMesesAbertos((atual) => {
      const novo = new Set(atual);
      if (novo.has(chave)) novo.delete(chave);
      else novo.add(chave);
      return novo;
    });
  const todos = dados?.pagamentos ?? [];
  const filtrar = (f: typeof filtro) => todos.filter((p) =>
    f === "pagos" ? p.status === "PAGO" : f === "abertos" ? p.status !== "PAGO" : f === "semRecibo" ? p.status === "PAGO" && !p.todoDescontado && !temRecibo(p) : true
  );
  const lista = filtrar(filtro);
  const aPagarTotal = todos.filter((p) => p.status !== "PAGO").reduce((t, p) => t + Math.max(p.liquido - p.valorPago, 0), 0);
  // Mês a mês (pelo sábado do pagamento), do mais recente para o mais antigo
  const meses = useMemo(() => {
    const NOMES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
    const mapa = new Map<string, { chave: string; rotulo: string; semanas: PagamentoHistorico[]; pago: number; aPagar: number; descontos: number }>();
    for (const p of lista) {
      const chave = p.sabado.slice(0, 7);
      const m = mapa.get(chave) ?? { chave, rotulo: `${NOMES[Number(chave.slice(5, 7)) - 1]} ${chave.slice(0, 4)}`, semanas: [], pago: 0, aPagar: 0, descontos: 0 };
      m.semanas.push(p);
      if (p.status === "PAGO") m.pago += p.valorPago;
      else m.aPagar += p.liquido - p.valorPago;
      m.descontos += p.totalDescontos;
      mapa.set(chave, m);
    }
    return Array.from(mapa.values()).sort((a, b) => b.chave.localeCompare(a.chave));
  }, [lista]);
  const STATUS: Record<string, [string, string, string]> = {
    PAGO: ["Pago", "bg-success/10 text-success", "bg-success"],
    VENCIDO: ["Não confirmado", "bg-danger/10 text-danger", "bg-danger"],
    PARCIAL: ["Pago em parte", "bg-gold/15 text-gold-texto", "bg-gold"],
    PENDENTE: ["A pagar", "bg-primary/10 text-primary", "bg-primary"],
  };

  const tiles = dados ? [
    { rotulo: "Total recebido", valor: formatarMoeda(dados.resumo.totalRecebido), cor: "text-success", fundo: "bg-success/[0.07]", acao: () => setFiltro("pagos") },
    { rotulo: "A pagar", valor: formatarMoeda(aPagarTotal), cor: aPagarTotal > 0 ? "text-primary" : "text-ink", fundo: aPagarTotal > 0 ? "bg-primary/[0.06]" : "bg-background", acao: () => setFiltro("abertos") },
    { rotulo: "Total descontado", valor: formatarMoeda(dados.resumo.totalDescontado), cor: "text-danger", fundo: "bg-danger/[0.05]", acao: undefined },
    { rotulo: "Sem recibo assinado", valor: dados.resumo.semRecibo ? `${dados.resumo.semRecibo} semana(s)` : "Nenhuma", cor: dados.resumo.semRecibo ? "text-gold-texto" : "text-success", fundo: dados.resumo.semRecibo ? "bg-gold/15" : "bg-background", acao: () => setFiltro("semRecibo") },
  ] : [];

  return (
    <PainelFuncionario funcionario={funcionario} rotulo="Pagamentos" onFechar={onFechar}>
      {dados && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {tiles.map((t) => {
            const Tag = t.acao ? "button" : "div";
            return (
              <Tag key={t.rotulo} {...(t.acao ? { type: "button" as const, onClick: t.acao } : {})} className={`rounded-xl px-3 py-2.5 text-left ${t.fundo} ${t.acao ? "transition hover:ring-2 hover:ring-ink/10" : ""}`}>
                <p className="text-[11px] text-muted">{t.rotulo}</p>
                <p className={`whitespace-nowrap font-display text-lg ${t.cor}`}>{t.valor}</p>
              </Tag>
            );
          })}
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <div role="tablist" aria-label="Filtrar semanas" className="grid w-full grid-cols-4 gap-1 rounded-xl border border-border bg-white p-1 sm:flex sm:w-auto">
          {([["todos", "Todos"], ["pagos", "Pagos"], ["abertos", "A pagar"], ["semRecibo", "Sem recibo"]] as const).map(([id, rotulo]) => (
            <button key={id} type="button" role="tab" aria-selected={filtro === id} onClick={() => setFiltro(id)} className={`min-h-9 rounded-lg px-1.5 text-xs font-semibold leading-tight sm:px-3 sm:text-sm ${filtro === id ? "bg-ink text-white" : "text-ink hover:bg-background"}`}>
              {rotulo} <span className={`text-xs ${filtro === id ? "text-white/70" : "text-muted"}`}>{dados ? filtrar(id).length : ""}</span>
            </button>
          ))}
        </div>
        <button type="button" onClick={onFolha} className="ml-auto inline-flex h-10 items-center gap-1.5 rounded-lg border border-border px-3 text-sm font-semibold text-ink hover:bg-background"><IconeDownload tamanho={16} />Folha da semana</button>
      </div>

      {erro && <p role="alert" className="mt-3 rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">{erro}</p>}
      {!dados && !erro && <p className="mt-4 text-sm text-muted">Carregando...</p>}
      {dados && lista.length === 0 && <p className="mt-4 rounded-lg bg-background px-3 py-6 text-center text-sm text-muted">Nenhuma semana neste filtro.</p>}

      {meses.map((m) => {
        const mesAberto = mesesAbertos.has(m.chave);
        return (
          <section key={m.chave} className="mt-4">
            <button type="button" onClick={() => alternarMes(m.chave)} aria-expanded={mesAberto} className="flex w-full items-center gap-3 rounded-lg px-1 py-2 text-left hover:bg-background">
              <span className="min-w-0 flex-1">
                <span className="block font-display text-xl uppercase text-ink">{m.rotulo}</span>
                <span className="mt-0.5 flex flex-wrap gap-1.5 text-[11px] font-semibold">
                  <span className="rounded-full bg-background px-2 py-0.5 text-muted">{m.semanas.length} semana(s)</span>
                  {m.pago > 0 && <span className="rounded-full bg-success/10 px-2 py-0.5 text-success">recebeu {formatarMoeda(m.pago)}</span>}
                  {m.aPagar > 0 && <span className="rounded-full bg-primary/10 px-2 py-0.5 text-primary">a pagar {formatarMoeda(m.aPagar)}</span>}
                  {m.descontos > 0 && <span className="rounded-full bg-danger/10 px-2 py-0.5 text-danger">descontos {formatarMoeda(m.descontos)}</span>}
                  {(() => {
                    const e = infoMes.get(m.chave) ? ETIQUETA_MES[infoMes.get(m.chave)!.situacao] : null;
                    return e ? <span className={`rounded-full px-2 py-0.5 ${e[1]}`}>{e[0]}</span> : null;
                  })()}
                </span>
              </span>
              <span className={`shrink-0 text-xl text-muted transition-transform ${mesAberto ? "rotate-90" : ""}`} aria-hidden>›</span>
            </button>
            {mesAberto && infoMes.get(m.chave) && (
              <PainelMes info={infoMes.get(m.chave)!} funcionario={funcionario} onMudou={carregar} />
            )}
            {mesAberto && (
              <ul className="mt-1 flex flex-col gap-2">
                {m.semanas.map((p) => {
                  const [rotuloStatus, corStatus, barra] = p.todoDescontado ? ["Todo descontado", "bg-gold/25 text-ink", "bg-gold"] : STATUS[p.status] ?? [p.status, "bg-background text-muted", "bg-border"];
                  const pendenteAnterior = p.descontos.filter((d) => d.vemDe).reduce((t, d) => t + d.valor, 0);
                  const passouAdiante = p.descontos.flatMap((d) => d.continuaEm ?? []);
                  const expandido = aberto === p.contaId;
                  const [, mes, dia] = p.sabado.slice(0, 10).split("-");
                  const pct = p.salarioBruto > 0 ? Math.max(Math.min((p.liquido / p.salarioBruto) * 100, 100), 0) : 100;
                  return (
                    <li key={p.contaId} className={`overflow-hidden rounded-xl border transition ${expandido ? "border-ink/30 shadow-card" : "border-border"}`}>
                      <button type="button" onClick={() => setAberto(expandido ? null : p.contaId)} aria-expanded={expandido} className="flex w-full items-center gap-3 px-3 py-3 text-left hover:bg-background/60">
                        <span className="flex w-12 shrink-0 flex-col items-center rounded-lg bg-background py-1.5 leading-none">
                          <span className="text-[10px] font-semibold uppercase text-muted">sáb</span>
                          <span className="font-display text-2xl text-ink">{dia}</span>
                          <span className="text-[10px] uppercase text-muted">{MESES_CURTOS[Number(mes) - 1]}</span>
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="flex flex-wrap items-center gap-1.5 text-xs">
                            <span className={`rounded-full px-2 py-0.5 font-semibold ${corStatus}`}>{rotuloStatus}</span>
                            {pendenteAnterior > 0 && <span className="rounded-full bg-danger/10 px-2 py-0.5 font-semibold text-danger">pendente da semana anterior</span>}
                            {passouAdiante.length > 0 && <span className="rounded-full bg-gold/25 px-2 py-0.5 font-semibold text-ink">{formatarMoeda(passouAdiante.reduce((t, c) => t + c.valor, 0))} para o sáb {formatarDataCalendario(passouAdiante[0].sabado).slice(0, 5)}</span>}
                            {p.status === "PAGO" && !p.todoDescontado && (temRecibo(p) ? <span className="rounded-full bg-success/10 px-2 py-0.5 font-semibold text-success">recibo assinado</span> : <span className="rounded-full bg-gold/15 px-2 py-0.5 font-semibold text-gold-texto">sem recibo</span>)}
                          </p>
                          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-danger/15" title="Salário que sobra depois dos descontos">
                            <div className={`h-full rounded-full ${barra}`} style={{ width: `${pct}%` }} />
                          </div>
                          <p className="mt-1 text-[11px] text-muted">{p.totalDescontos > 0 ? `${formatarMoeda(p.salarioBruto)} − ${formatarMoeda(p.totalDescontos)} de descontos` : `Salário cheio, sem descontos`}</p>
                        </div>
                        <div className="shrink-0 text-right">
                          <p className="whitespace-nowrap font-display text-xl text-ink">{formatarMoeda(p.todoDescontado ? 0 : p.status === "PAGO" ? p.valorPago || p.liquido : p.liquido)}</p>
                          <p className="text-[11px] text-muted">{p.todoDescontado ? "nada a receber" : p.status === "PAGO" ? "recebeu" : "vai receber"}</p>
                        </div>
                        <span className={`shrink-0 text-xl text-muted transition-transform ${expandido ? "rotate-90" : ""}`} aria-hidden>›</span>
                      </button>
                      {expandido && (
                        <div className="border-t border-border bg-background/40 px-3 pb-4 pt-3 text-sm">
                          {/* Recibo da semana */}
                          <div className="rounded-xl border-2 border-dashed border-border bg-white px-4 py-3">
                            <p className="text-[11px] font-bold uppercase tracking-widest text-muted">Recibo do sábado {formatarDataCalendario(p.sabado)}</p>
                            <ul className="mt-2 flex flex-col gap-1.5">
                              <li className="flex justify-between gap-3"><span className="text-ink">Salário da semana</span><span className="whitespace-nowrap text-ink">{formatarMoeda(p.salarioBruto)}</span></li>
                              {p.descontos.map((d) => (
                                <li key={d.id} className="flex justify-between gap-3">
                                  <span className="min-w-0">
                                    {d.vemDe && <span className="mb-0.5 block text-[10px] font-bold uppercase tracking-wide text-danger">Pendente da semana anterior (sáb {formatarDataCalendario(d.vemDe.sabado).slice(0, 5)})</span>}
                                    <span className={`mr-1.5 rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${CORES_TIPO[d.tipo]}`}>{d.rotulo}</span><span className="text-xs text-muted">{formatarDataCalendario(d.data).slice(0, 5)}{d.descricao ? ` · ${d.descricao}` : ""}{d.vemDe ? ` · total ${formatarMoeda(d.vemDe.total)}` : ""}</span>
                                    {!!d.continuaEm?.length && <span className="mt-0.5 block text-[11px] text-gold-texto">Passou do salário: {formatarMoeda(d.continuaEm.reduce((t, c) => t + c.valor, 0))} vai para o sáb {formatarDataCalendario(d.continuaEm[0].sabado).slice(0, 5)}</span>}
                                  </span>
                                  <span className="whitespace-nowrap text-danger">− {formatarMoeda(d.valor)}</span>
                                </li>
                              ))}
                            </ul>
                            <div className="mt-2 flex items-baseline justify-between gap-3 border-t-2 border-dashed border-border pt-2">
                              <span className="font-semibold text-ink">Valor líquido</span>
                              <strong className="font-display text-2xl text-ink">{formatarMoeda(p.liquido)}</strong>
                            </div>
                            {p.todoDescontado && <p className="mt-1 text-xs font-semibold text-ink">Os descontos levaram o salário todo: não há nada a pagar nesta semana.</p>}
                            {p.dataPagamento && !p.todoDescontado && <p className="mt-1 text-xs text-success">Pago em {formatarDataCalendario(p.dataPagamento.slice(0, 10))}{p.formaPagamento ? ` · ${p.formaPagamento}` : ""}</p>}
                          </div>
                          <div className="mt-3 flex flex-wrap items-center gap-2">
                            <button type="button" onClick={() => baixarRecibo(p.sabado)} disabled={baixando === p.sabado} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-white px-3 text-xs font-semibold text-ink hover:bg-background disabled:opacity-50">
                              <IconeDownload tamanho={14} />{baixando === p.sabado ? "Gerando..." : "Recibo para assinar (PDF)"}
                            </button>
                            {!p.mesFechado && <BotaoAnexar contaPagarId={p.contaId} tipo="RECIBO_ASSINADO" rotulo="Anexar recibo assinado" onEnviado={carregar} />}
                            <ListaAnexos anexos={p.anexos} onExcluido={p.mesFechado ? undefined : carregar} />
                          </div>
                          {p.mesFechado ? (
                            <p className="mt-3 rounded-lg bg-success/[0.07] px-3 py-2 text-xs text-ink">Mês fechado e travado. Para mexer nesta semana, destrave o mês lá em cima.</p>
                          ) : p.todoDescontado ? (
                            <p className="mt-3 rounded-lg bg-gold/15 px-3 py-2 text-xs text-ink">Semana sem pagamento: o salário foi todo para os descontos. Se algum desconto foi lançado errado, exclua em “Descontos” que o salário volta.</p>
                          ) : p.editavel ? (
                            <AcertoSemana pagamento={p} funcionario={funcionario} onMudou={carregar} />
                          ) : (
                            <p className="mt-3 text-xs text-muted">Semana travada: só dá para alterar a semana atual e as três anteriores. Para lançar algo que ficou para trás, destrave o mês lá em cima. Ainda dá para anexar recibos.</p>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        );
      })}
    </PainelFuncionario>
  );
}

// ───────────── Fechamento do mês (recibo mensal, fechar e destravar) ─────────────

function PainelMes({ info, funcionario, onMudou }: { info: MesHistorico; funcionario: Funcionario; onMudou: () => void }) {
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [anexando, setAnexando] = useState(false);
  const [trabalhando, setTrabalhando] = useState<"" | "pdf" | "enviar" | "fechar" | "destravar">("");
  const [erro, setErro] = useState("");
  const fechado = info.status === "FECHADO";
  const nome = rotuloMes(info.mes).toLowerCase();

  async function executar(tipo: typeof trabalhando, acao: () => Promise<unknown>) {
    setTrabalhando(tipo);
    setErro("");
    try {
      await acao();
      onMudou();
    } catch (e) {
      setErro(e instanceof ErroApi ? e.message : "Não foi possível concluir.");
    } finally {
      setTrabalhando("");
    }
  }

  const baixarPdf = () =>
    executar("pdf", async () => {
      const recibos = await api<ReciboMes[]>(`/funcionarios/mes?mes=${info.mes}&funcionarioId=${funcionario.id}`);
      const { gerarPdfReciboMensal } = await import("./folhaPdf");
      await gerarPdfReciboMensal(recibos);
    });
  const enviar = () =>
    arquivo &&
    executar("enviar", async () => {
      await enviarArquivoPara(`/funcionarios/${funcionario.id}/meses/${info.mes}/recibo`, arquivo);
      setArquivo(null);
      setAnexando(false);
    });
  const fechar = () => {
    if (!window.confirm(`Fechar o mês de ${nome} de ${funcionario.nome}? As semanas do mês ficam travadas até alguém destravar.`)) return;
    executar("fechar", () => api(`/funcionarios/${funcionario.id}/meses/${info.mes}/fechar`, { method: "POST" }));
  };
  const destravar = () => {
    const motivo = window.prompt(`Destravar o mês de ${nome} de ${funcionario.nome} para corrigir. Qual o motivo? (opcional)`, "");
    if (motivo === null) return;
    executar("destravar", () => api(`/funcionarios/${funcionario.id}/meses/${info.mes}/destravar`, { method: "POST", body: { motivo: motivo.trim() || null } }));
  };

  const recibos: Anexo[] = info.recibos.map((r) => ({
    id: r.id,
    tipo: "RECIBO_ASSINADO",
    nome: r.nome,
    tipoMime: r.tipoMime,
    tamanho: r.tamanho,
    criadoEm: r.criadoEm,
    url: `/funcionarios/recibos-mensais/${r.id}`,
    rotulo: r.valeParaOTotal ? "Recibo do mês" : "Recibo do mês (total antigo)",
  }));
  const reciboAntigo = info.recibos.length > 0 && !info.reciboValido;

  const mensagem = fechado
    ? `Mês fechado${info.fechadoEm ? ` em ${new Date(info.fechadoEm).toLocaleDateString("pt-BR")}` : ""}, com total de ${formatarMoeda(info.totalFechado ?? info.totalLiquido)}. Está travado e salvo; para corrigir algo, destrave o mês.`
    : info.situacao === "PRONTO"
      ? "Tudo pago e o recibo do mês assinado já está anexado. Pode fechar o mês."
      : info.situacao === "PENDENTE_RECIBO"
        ? reciboAntigo
          ? "Tudo pago, mas o total do mês mudou depois do recibo anexado. Gere o recibo de novo, colete a assinatura e anexe a foto para fechar."
          : "Tudo pago. Falta anexar a foto do recibo do mês assinado para validar e fechar."
        : info.status === "REABERTO"
          ? `Mês destravado${info.reabertoEm ? ` em ${new Date(info.reabertoEm).toLocaleDateString("pt-BR")}` : ""}${info.motivoReabertura ? ` (${info.motivoReabertura})` : ""}. Depois de corrigir e pagar tudo, anexe o recibo do mês assinado e feche de novo.`
          : info.tudoPago
            ? "Tudo pago."
            : "Ainda tem semana a pagar neste mês. Depois de pagar tudo, gere o recibo do mês, colete a assinatura, anexe a foto e feche.";
  const podeDestravar = fechado || (info.temSemanaAntiga && info.status !== "REABERTO");

  return (
    <div className={`mt-1 rounded-xl border-2 px-3 py-3 text-sm sm:px-4 ${fechado ? "border-success/30 bg-success/[0.04]" : info.situacao === "PENDENTE_RECIBO" ? "border-gold/40 bg-gold/[0.06]" : "border-border bg-white"}`}>
      <p className="text-[11px] font-bold uppercase tracking-widest text-muted">Fechamento de {nome}</p>
      <p className="mt-1 text-ink">{mensagem}</p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button type="button" onClick={baixarPdf} disabled={!!trabalhando} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-white px-3 text-xs font-semibold text-ink hover:bg-background disabled:opacity-50">
          <IconeDownload tamanho={14} />{trabalhando === "pdf" ? "Gerando..." : "Recibo do mês para assinar (PDF)"}
        </button>
        {!fechado && !anexando && (
          <button type="button" onClick={() => setAnexando(true)} className="inline-flex items-center gap-1 rounded-full border border-dashed border-primary/50 px-2.5 py-1 text-xs font-semibold text-primary hover:bg-primary/5">
            Anexar recibo do mês assinado
          </button>
        )}
        <ListaAnexos anexos={recibos} onExcluido={fechado ? undefined : () => onMudou()} />
      </div>
      {anexando && !fechado && (
        <div className="mt-2 rounded-lg border border-border bg-background p-3">
          <CampoArquivo arquivo={arquivo} onChange={setArquivo} rotulo="Recibo do mês assinado" dica="Foto do recibo do mês assinado pelo funcionário" />
          <div className="mt-2 flex justify-end gap-2">
            <button type="button" onClick={() => { setAnexando(false); setArquivo(null); }} className="h-10 rounded-lg px-3 text-sm font-semibold text-muted hover:bg-white">Cancelar</button>
            <button type="button" onClick={enviar} disabled={!arquivo || !!trabalhando} className="h-10 rounded-lg bg-primary px-4 text-sm font-semibold text-white disabled:opacity-50">{trabalhando === "enviar" ? "Enviando..." : "Salvar recibo"}</button>
          </div>
        </div>
      )}
      {(info.situacao === "PRONTO" || podeDestravar) && (
        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
          {info.situacao === "PRONTO" && (
            <Button onClick={fechar} disabled={!!trabalhando}>{trabalhando === "fechar" ? "Fechando..." : `Fechar ${nome}`}</Button>
          )}
          {podeDestravar && (
            <button type="button" onClick={destravar} disabled={!!trabalhando} className="h-11 rounded-lg border border-border bg-white px-4 text-sm font-semibold text-ink hover:bg-background disabled:opacity-50">
              {trabalhando === "destravar" ? "Destravando..." : "Destravar mês para corrigir"}
            </button>
          )}
        </div>
      )}
      {erro && <p role="alert" className="mt-2 text-sm text-danger">{erro}</p>}
    </div>
  );
}

// ───────────── Acertos de uma semana (atual ou a passada) ─────────────

const FORMAS_SALARIO = ["Pix", "Dinheiro", "Transferência", "Cartão de débito"];

function AcertoSemana({ pagamento: p, funcionario, onMudou }: { pagamento: PagamentoHistorico; funcionario: Funcionario; onMudou: () => void }) {
  const pago = p.status === "PAGO" && p.valorPago > 0;
  const [modo, setModo] = useState<"pagar" | "salario" | "desconto">("pagar");
  const sabadoIso = p.sabado.slice(0, 10);
  const [forma, setForma] = useState(FORMAS_SALARIO[0]);
  const [diaPago, setDiaPago] = useState(sabadoIso <= dataLocalISO() ? sabadoIso : dataLocalISO());
  const [recibo, setRecibo] = useState<File | null>(null);
  const [salario, setSalario] = useState(String(p.salarioBruto).replace(".", ","));
  const [tipo, setTipo] = useState<Desconto["tipo"]>("VALE");
  const [valorDesconto, setValorDesconto] = useState("");
  const [diaDesconto, setDiaDesconto] = useState(sabadoIso <= dataLocalISO() ? sabadoIso : dataLocalISO());
  const [descricao, setDescricao] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const numero = (t: string) => Number(t.replace(/\./g, "").replace(",", ".")) || 0;

  async function executar(acao: () => Promise<unknown>) {
    setSalvando(true);
    setErro("");
    try {
      await acao();
      setRecibo(null);
      setValorDesconto("");
      setDescricao("");
      onMudou();
    } catch (e) {
      setErro(e instanceof ErroApi ? e.message : "Não foi possível salvar.");
    } finally {
      setSalvando(false);
    }
  }

  const pagar = () =>
    executar(async () => {
      await api(`/funcionarios/pagamentos/${p.contaId}/pagar`, { method: "POST", body: { formaPagamento: forma, dataPagamento: diaPago } });
      if (recibo) await enviarAnexo(p.contaId, "RECIBO_ASSINADO", recibo);
    });
  const desfazer = () => {
    if (!window.confirm(`Desfazer o pagamento do sábado ${formatarDataCalendario(p.sabado)}? Ele volta a ficar "a pagar".`)) return;
    executar(() => api(`/funcionarios/pagamentos/${p.contaId}/desfazer`, { method: "POST" }));
  };
  const salvarSalario = () => executar(() => api(`/funcionarios/pagamentos/${p.contaId}`, { method: "PATCH", body: { salarioBruto: numero(salario) } }));
  const lancarDesconto = () => {
    if (numero(valorDesconto) <= 0) return setErro("Informe o valor do desconto.");
    executar(() =>
      api(`/funcionarios/${funcionario.id}/descontos`, {
        method: "POST",
        body: { tipo, data: diaDesconto, valor: numero(valorDesconto), descricao: descricao.trim() || null, sabado: sabadoIso },
      })
    );
  };

  if (pago) {
    return (
      <div className="mt-3 flex flex-col gap-2 rounded-xl border border-success/30 bg-success/[0.05] p-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-ink"><strong className="text-success">Pago.</strong> Se foi marcado errado, dá para desfazer.</p>
        <button type="button" onClick={desfazer} disabled={salvando} className="h-10 rounded-lg border border-border bg-white px-3 text-sm font-semibold text-ink hover:bg-background">Desfazer — não recebeu</button>
        {erro && <p role="alert" className="text-sm text-danger">{erro}</p>}
      </div>
    );
  }

  const abas: [typeof modo, string][] = [["pagar", "Marcar que recebeu"], ["desconto", "Lançar desconto"], ["salario", "Mudar salário da semana"]];

  return (
    <div className="mt-3 overflow-hidden rounded-xl border-2 border-border bg-white">
      <div role="tablist" aria-label="Acertos desta semana" className="grid grid-cols-3 border-b border-border">
        {abas.map(([id, nome]) => (
          <button key={id} type="button" role="tab" aria-selected={modo === id} onClick={() => setModo(id)} className={`min-h-12 px-1 text-xs font-semibold leading-tight sm:text-sm ${modo === id ? "bg-primary/[0.06] text-primary shadow-[inset_0_-3px_0] shadow-primary" : "text-muted hover:bg-background"}`}>{nome}</button>
        ))}
      </div>
      <div className="p-3 sm:p-4">
        {modo === "pagar" && (
          <div className="flex flex-col gap-3">
            <p className="text-sm text-ink">Recebeu <strong>{formatarMoeda(p.liquido)}</strong> do sábado {formatarDataCalendario(p.sabado)}?</p>
            <div className="grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-1.5 text-sm font-medium text-ink">
                Forma
                <select value={forma} onChange={(e) => setForma(e.target.value)} className="h-11 rounded-lg border border-border bg-white px-3 text-sm">
                  {FORMAS_SALARIO.map((f) => <option key={f}>{f}</option>)}
                </select>
              </label>
              <Input label="Dia em que recebeu" type="date" value={diaPago} max={dataLocalISO()} onChange={(e) => setDiaPago(e.target.value)} />
            </div>
            <CampoArquivo arquivo={recibo} onChange={setRecibo} rotulo="Recibo assinado (opcional)" dica="Foto do recibo assinado pelo funcionário" />
            <Button onClick={pagar} disabled={salvando || !diaPago}>{salvando ? "Salvando..." : `Confirmar pagamento de ${formatarMoeda(p.liquido)}`}</Button>
          </div>
        )}
        {modo === "desconto" && (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {TIPOS_DESCONTO.map((t) => (
                <button key={t.id} type="button" onClick={() => setTipo(t.id)} aria-pressed={tipo === t.id} className={`min-h-11 rounded-lg border-2 px-2 text-sm font-semibold ${tipo === t.id ? "border-primary bg-primary/[0.06] text-primary" : "border-border text-ink hover:border-ink/30"}`}>{t.rotulo}</button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Input label="Valor (R$)" inputMode="decimal" placeholder="0,00" value={valorDesconto} onChange={(e) => setValorDesconto(e.target.value.replace(/[^\d,.]/g, ""))} />
              <Input label="Dia em que pegou" type="date" value={diaDesconto} max={dataLocalISO()} onChange={(e) => setDiaDesconto(e.target.value)} />
            </div>
            <Input label="Descrição (opcional)" placeholder={TIPOS_DESCONTO.find((t) => t.id === tipo)?.exemplo} value={descricao} maxLength={300} onChange={(e) => setDescricao(e.target.value)} />
            {numero(valorDesconto) > 0 && <p className="text-xs text-muted">Líquido do sábado: {formatarMoeda(p.liquido)} → <strong className="text-ink">{formatarMoeda(Math.max(p.liquido - numero(valorDesconto), 0))}</strong></p>}
            <Button onClick={lancarDesconto} disabled={salvando}>{salvando ? "Lançando..." : `Descontar no sábado ${formatarDataCalendario(p.sabado).slice(0, 5)}`}</Button>
          </div>
        )}
        {modo === "salario" && (
          <div className="flex flex-col gap-3">
            <Input label="Salário cheio desta semana (R$)" inputMode="decimal" value={salario} onChange={(e) => setSalario(e.target.value.replace(/[^\d,.]/g, ""))} />
            <p className="text-xs text-muted">Só muda este sábado (ex.: trabalhou menos dias ou fez hora extra). Os descontos continuam sendo abatidos e os próximos sábados não mudam.</p>
            <Button onClick={salvarSalario} disabled={salvando || numero(salario) < 0}>{salvando ? "Salvando..." : `Salvar ${formatarMoeda(numero(salario))}`}</Button>
          </div>
        )}
        {erro && <p role="alert" className="mt-2 rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">{erro}</p>}
      </div>
    </div>
  );
}

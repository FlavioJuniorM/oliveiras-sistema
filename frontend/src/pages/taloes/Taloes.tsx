import { useEffect, useMemo, useRef, useState } from "react";
import { api, ErroApi } from "../../lib/api";
import { Card } from "../../components/ui/Card";
import { Button } from "../../components/ui/Button";
import { IconeLixeira, IconeMais } from "../../components/ui/Icones";
import { dataLocalISO, formatarMoeda } from "../../lib/formatadores";
import type { Cliente, Pedido, Produto } from "../../types";

/**
 * Talão digital: o mesmo talão de papel das entregas para bares e restaurantes.
 * Escolhe o cliente cadastrado, a data é a de hoje, cada linha tem QUANT., DESCRIÇÃO,
 * VR. UNIT. e TOTAL. Ao finalizar, o talão fica salvo e cai em Contas a Receber.
 * Na volta da entrega, o acerto marca quem pagou tudo, parte ou não pagou.
 */

interface LinhaTalao {
  id: string;
  quantidade: string; // como foi digitado ("1,250")
  descricao: string; // nome da carne (ou código)
  valorUnitario: string; // "49,99"
}

interface Rascunho {
  cliente: Cliente | null;
  linhas: LinhaTalao[];
  observacao: string;
}

const CHAVE_RASCUNHO = "oliveiras_talao_digital_rascunho";
const LINHAS_INICIAIS = 10;

const novoId = () => Math.random().toString(36).slice(2, 10);
const linhaVazia = (): LinhaTalao => ({ id: novoId(), quantidade: "", descricao: "", valorUnitario: "" });
const rascunhoVazio = (): Rascunho => ({ cliente: null, linhas: Array.from({ length: LINHAS_INICIAIS }, linhaVazia), observacao: "" });

/** "1.250,5" / "1,250" / "49.99" → número. Vazio → null; inválido → NaN. */
function lerNumero(texto: string): number | null {
  let t = texto.trim().replace(/\s/g, "").replace(/^R\$/i, "");
  if (!t) return null;
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? n : NaN;
}
const arred2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const fmt2 = (n: number) => n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtQtd = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 3 });
const paraTexto2 = (n: number) => n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: false });
const dataBR = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");
const nomeCliente = (c?: Cliente | null) => (c ? c.nomeFantasia || c.nome : "");

function lerRascunho(): Rascunho {
  try {
    const bruto = localStorage.getItem(CHAVE_RASCUNHO);
    if (!bruto) return rascunhoVazio();
    const r = JSON.parse(bruto) as Rascunho;
    return r && Array.isArray(r.linhas) && r.linhas.length ? r : rascunhoVazio();
  } catch {
    return rascunhoVazio();
  }
}

const FORMAS = [
  { valor: "DINHEIRO", rotulo: "Dinheiro" },
  { valor: "PIX", rotulo: "Pix" },
  { valor: "CARTAO_DEBITO", rotulo: "Cartão de débito" },
  { valor: "CARTAO_CREDITO", rotulo: "Cartão de crédito" },
  { valor: "TRANSFERENCIA", rotulo: "Transferência" },
  { valor: "BOLETO", rotulo: "Boleto" },
  { valor: "OUTROS", rotulo: "Outros" },
] as const;

export function Taloes() {
  const [rascunho, setRascunho] = useState<Rascunho>(lerRascunho);
  const [produtos, setProdutos] = useState<Produto[]>([]);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [dia, setDia] = useState(dataLocalISO());
  const [taloes, setTaloes] = useState<Pedido[]>([]);
  const [carregandoLista, setCarregandoLista] = useState(true);
  const [erroLista, setErroLista] = useState("");

  useEffect(() => {
    localStorage.setItem(CHAVE_RASCUNHO, JSON.stringify(rascunho));
  }, [rascunho]);

  useEffect(() => {
    api<Produto[]>("/produtos")
      .then((lista) => setProdutos(lista.filter((p) => p.status === "ATIVO")))
      .catch(() => setErro("Não foi possível carregar as carnes. Atualize a página."));
  }, []);

  async function carregarTaloes(data = dia) {
    setCarregandoLista(true);
    try {
      setTaloes(await api<Pedido[]>(`/taloes?data=${data}`));
      setErroLista("");
    } catch (e) {
      setErroLista(e instanceof ErroApi ? e.message : "Não foi possível carregar os talões.");
    } finally {
      setCarregandoLista(false);
    }
  }

  useEffect(() => {
    carregarTaloes(dia);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dia]);

  // Descrição → carne do cadastro (pelo nome ou pelo código da balança)
  const produtoPorTexto = useMemo(() => {
    const mapa = new Map<string, Produto>();
    for (const p of produtos) {
      mapa.set(p.nome.trim().toUpperCase(), p);
      mapa.set(String(p.codigo).trim().toUpperCase(), p);
    }
    return mapa;
  }, [produtos]);
  const acharProduto = (texto: string) => produtoPorTexto.get(texto.trim().toUpperCase());

  const linhasCalculadas = rascunho.linhas.map((linha) => {
    const qtd = lerNumero(linha.quantidade);
    const vr = lerNumero(linha.valorUnitario);
    const produto = acharProduto(linha.descricao);
    const vazia = !linha.quantidade.trim() && !linha.descricao.trim() && !linha.valorUnitario.trim();
    const total = qtd !== null && vr !== null && !Number.isNaN(qtd) && !Number.isNaN(vr) ? arred2(qtd * vr) : null;
    return { linha, qtd, vr, produto, vazia, total };
  });
  const preenchidas = linhasCalculadas.filter((l) => !l.vazia);
  const totalGeral = arred2(preenchidas.reduce((s, l) => s + (l.total ?? 0), 0));

  function alterarLinha(id: string, campo: keyof LinhaTalao, valor: string) {
    setRascunho((r) => ({
      ...r,
      linhas: r.linhas.map((linha) => {
        if (linha.id !== id) return linha;
        const nova = { ...linha, [campo]: valor };
        if (campo === "descricao") {
          const produto = acharProduto(valor);
          const anterior = acharProduto(linha.descricao);
          if (produto) {
            nova.descricao = produto.nome;
            // Puxa o preço do cadastro se estava vazio ou era o preço da carne anterior
            const vrAtual = lerNumero(linha.valorUnitario);
            if (!linha.valorUnitario.trim() || (anterior && vrAtual === Number(anterior.preco))) nova.valorUnitario = paraTexto2(Number(produto.preco));
          }
        }
        return nova;
      }),
    }));
  }

  function adicionarLinhas(qtd = 5) {
    setRascunho((r) => ({ ...r, linhas: [...r.linhas, ...Array.from({ length: qtd }, linhaVazia)] }));
  }
  function removerLinha(id: string) {
    setRascunho((r) => {
      const restantes = r.linhas.filter((l) => l.id !== id);
      return { ...r, linhas: restantes.length ? restantes : [linhaVazia()] };
    });
  }
  function limpar() {
    if (preenchidas.length > 0 && !window.confirm("Limpar o talão? O que foi digitado será apagado.")) return;
    setRascunho(rascunhoVazio());
    setErro("");
    setAviso("");
  }

  /** Enter avança: quantidade → descrição → valor → próxima linha. */
  function aoTeclar(evento: React.KeyboardEvent<HTMLInputElement>, indice: number, campo: "q" | "d" | "v") {
    if (evento.key !== "Enter") return;
    evento.preventDefault();
    const linha = rascunho.linhas[indice];
    if (campo === "q") document.getElementById(`d-${linha.id}`)?.focus();
    else if (campo === "d") document.getElementById(`v-${linha.id}`)?.focus();
    else {
      const proxima = rascunho.linhas[indice + 1];
      if (proxima) document.getElementById(`q-${proxima.id}`)?.focus();
      else {
        adicionarLinhas(5);
        window.setTimeout(() => {
          const campos = document.querySelectorAll<HTMLInputElement>("[data-campo-qtd]");
          campos[indice + 1]?.focus();
        }, 40);
      }
    }
  }

  function validar(): string | null {
    if (!rascunho.cliente) return "Escolha o cliente.";
    if (preenchidas.length === 0) return "Preencha pelo menos uma linha.";
    for (const [i, l] of linhasCalculadas.entries()) {
      if (l.vazia) continue;
      const n = i + 1;
      if (l.qtd === null || Number.isNaN(l.qtd) || l.qtd <= 0) return `Linha ${n}: falta a quantidade (peso).`;
      if (!l.produto) return `Linha ${n}: escolha a carne da lista (nome ou código).`;
      if (l.vr === null || Number.isNaN(l.vr)) return `Linha ${n}: falta o valor unitário.`;
    }
    if (totalGeral <= 0) return "O total do talão está zerado.";
    return null;
  }

  async function finalizar(imprimirDepois: boolean) {
    setErro("");
    setAviso("");
    const problema = validar();
    if (problema) {
      setErro(problema);
      return;
    }
    // Abre a janela já no clique, para o navegador não bloquear a impressão
    const janela = imprimirDepois ? window.open("about:blank", "_blank") : null;
    if (janela) janela.document.write('<p style="font-family:sans-serif;padding:16px">Salvando o talão...</p>');
    setSalvando(true);
    try {
      const talao = await api<Pedido>("/taloes", {
        method: "POST",
        body: {
          clienteId: rascunho.cliente!.id,
          observacao: rascunho.observacao.trim() || null,
          itens: preenchidas.map((l) => ({ produtoId: l.produto!.id, quantidade: l.qtd!, valorUnitario: l.vr! })),
        },
      });
      if (janela) escreverImpressao(janela, talao);
      else if (imprimirDepois) setErro("O navegador bloqueou a janela de impressão. Use \"Imprimir\" na lista abaixo.");
      setAviso(`Talão nº ${talao.numero} salvo para ${nomeCliente(talao.cliente)} (${formatarMoeda(Number(talao.total))}) e lançado em Contas a Receber.`);
      setRascunho(rascunhoVazio());
      if (dia === dataLocalISO()) carregarTaloes(dia);
      else setDia(dataLocalISO());
    } catch (e) {
      janela?.close();
      setErro(e instanceof ErroApi ? e.message : "Não foi possível salvar o talão.");
    } finally {
      setSalvando(false);
    }
  }

  function imprimirSalvo(talao: Pedido) {
    const janela = window.open("about:blank", "_blank");
    if (!janela) {
      setErroLista("O navegador bloqueou a janela de impressão. Permita pop-ups para este site.");
      return;
    }
    escreverImpressao(janela, talao);
  }

  const resumoDia = taloes.reduce(
    (r, t) => {
      const total = Number(t.total);
      const cancelada = t.contaReceber?.status === "CANCELADO";
      const saldo = cancelada ? 0 : Number(t.contaReceber?.saldo ?? 0);
      r.total += total;
      r.falta += saldo;
      r.recebido += (t.pagamentos ?? []).reduce((s, p) => s + Number(p.valor), 0);
      return r;
    },
    { total: 0, recebido: 0, falta: 0 }
  );

  const campo = "h-11 w-full rounded-md border bg-white px-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20";

  return (
    <div className="flex flex-col gap-6">
      {/* ===== Novo talão, no desenho do talão de papel ===== */}
      <Card padded={false} className="overflow-hidden">
        <div className="border-b-2 border-ink px-4 py-3 text-center">
          <p className="font-display text-2xl font-bold tracking-wide text-ink sm:text-3xl">CASA DE CARNES OLIVEIRA'S</p>
          <p className="text-xs font-semibold uppercase tracking-wide text-muted sm:text-sm">Entregas p/ bares, restaurante e lanchonetes</p>
        </div>

        <div className="grid gap-3 border-b border-border p-4 sm:grid-cols-[1fr_10rem]">
          <SeletorCliente cliente={rascunho.cliente} onEscolher={(c) => setRascunho((r) => ({ ...r, cliente: c }))} />
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium text-ink">Data</span>
            <span className="flex h-11 items-center rounded-lg border border-border bg-background px-3 text-sm font-semibold text-ink">{dataBR(dataLocalISO())}</span>
          </div>
        </div>

        <datalist id="carnes-talao">
          {produtos.map((p) => (
            <option key={p.id} value={p.nome}>{`Cód. ${p.codigo} · ${formatarMoeda(Number(p.preco))}`}</option>
          ))}
        </datalist>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[34rem] border-collapse text-sm">
            <thead>
              <tr className="border-b-2 border-ink text-left text-xs font-bold uppercase tracking-wide text-ink">
                <th className="w-[7.5rem] border-r border-border px-2 py-2">Quant.</th>
                <th className="border-r border-border px-2 py-2">Descrição</th>
                <th className="w-[7.5rem] border-r border-border px-2 py-2">Vr. unit.</th>
                <th className="w-[7.5rem] px-2 py-2 text-right">Total</th>
                <th className="w-10" />
              </tr>
            </thead>
            <tbody>
              {linhasCalculadas.map(({ linha, qtd, vr, produto, vazia, total }, indice) => {
                const descricaoInvalida = !vazia && linha.descricao.trim() !== "" && !produto;
                return (
                  <tr key={linha.id} className="border-b border-border">
                    <td className="border-r border-border p-1">
                      <input
                        id={`q-${linha.id}`}
                        data-campo-qtd
                        inputMode="decimal"
                        value={linha.quantidade}
                        onChange={(e) => alterarLinha(linha.id, "quantidade", e.target.value.replace(/[^\d,.]/g, ""))}
                        onKeyDown={(e) => aoTeclar(e, indice, "q")}
                        aria-label={`Quantidade da linha ${indice + 1}`}
                        className={`${campo} font-semibold ${Number.isNaN(qtd) ? "border-danger" : "border-transparent hover:border-border focus:border-primary"}`}
                      />
                    </td>
                    <td className="border-r border-border p-1">
                      <input
                        id={`d-${linha.id}`}
                        list="carnes-talao"
                        value={linha.descricao}
                        onChange={(e) => alterarLinha(linha.id, "descricao", e.target.value)}
                        onKeyDown={(e) => aoTeclar(e, indice, "d")}
                        aria-label={`Descrição da linha ${indice + 1}`}
                        placeholder={indice === 0 ? "Nome ou código da carne" : ""}
                        className={`${campo} uppercase ${descricaoInvalida ? "border-danger" : "border-transparent hover:border-border focus:border-primary"}`}
                      />
                      {descricaoInvalida && <p className="px-1 pt-0.5 text-[11px] font-semibold text-danger">Escolha uma carne da lista</p>}
                    </td>
                    <td className="border-r border-border p-1">
                      <input
                        id={`v-${linha.id}`}
                        inputMode="decimal"
                        value={linha.valorUnitario}
                        onChange={(e) => alterarLinha(linha.id, "valorUnitario", e.target.value.replace(/[^\d,.]/g, ""))}
                        onKeyDown={(e) => aoTeclar(e, indice, "v")}
                        aria-label={`Valor unitário da linha ${indice + 1}`}
                        className={`${campo} font-semibold ${Number.isNaN(vr) ? "border-danger" : "border-transparent hover:border-border focus:border-primary"}`}
                      />
                    </td>
                    <td className="px-2 py-1 text-right font-bold text-ink">{total === null ? "" : fmt2(total)}</td>
                    <td className="p-1">
                      {!vazia && (
                        <button
                          type="button"
                          onClick={() => removerLinha(linha.id)}
                          aria-label={`Apagar linha ${indice + 1}`}
                          className="flex h-9 w-9 items-center justify-center rounded-md text-muted hover:bg-danger/10 hover:text-danger"
                        >
                          <IconeLixeira tamanho={16} />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="flex flex-col gap-3 border-t-2 border-ink p-4 sm:flex-row sm:items-center sm:justify-between">
          <Button variante="secundaria" onClick={() => adicionarLinhas(5)}>
            <IconeMais tamanho={18} />
            Mais linhas
          </Button>
          <p className="text-right">
            <span className="mr-3 text-sm font-bold uppercase text-muted">Total R$</span>
            <span className="font-display text-3xl tracking-wide text-ink">{fmt2(totalGeral)}</span>
          </p>
        </div>

        <div className="flex flex-col gap-3 border-t border-border p-4">
          <label className="flex flex-col gap-1.5 text-sm font-medium text-ink">
            Observação (opcional, sai no talão)
            <input
              value={rascunho.observacao}
              onChange={(e) => setRascunho((r) => ({ ...r, observacao: e.target.value }))}
              maxLength={300}
              className="h-11 rounded-lg border border-border bg-white px-3.5 text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
            />
          </label>
          {erro && <p className="rounded-lg bg-danger/10 px-3 py-2 text-sm font-semibold text-danger">{erro}</p>}
          {aviso && <p className="rounded-lg bg-success/10 px-3 py-2 text-sm font-semibold text-success">{aviso}</p>}
          <div className="flex flex-wrap gap-2">
            <Button tamanho="grande" onClick={() => finalizar(true)} disabled={salvando}>
              {salvando ? "Salvando..." : "Finalizar e imprimir"}
            </Button>
            <Button tamanho="grande" variante="secundaria" onClick={() => finalizar(false)} disabled={salvando}>
              Finalizar sem imprimir
            </Button>
            <Button tamanho="grande" variante="fantasma" onClick={limpar} disabled={salvando}>
              Limpar
            </Button>
          </div>
          <p className="text-xs text-muted">Ao finalizar, o talão fica salvo no sistema e o valor entra em Contas a Receber no nome do cliente.</p>
        </div>
      </Card>

      {/* ===== Talões do dia e acerto da entrega ===== */}
      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="font-display text-xl uppercase tracking-wide text-ink">Talões do dia</h2>
            <p className="text-sm text-muted">Na volta da entrega, marque quem pagou tudo, quem pagou parte e quem não pagou.</p>
          </div>
          <label className="flex items-center gap-2 text-sm font-medium text-ink">
            Dia
            <input
              type="date"
              value={dia}
              max={dataLocalISO()}
              onChange={(e) => e.target.value && setDia(e.target.value)}
              className="h-11 rounded-lg border border-border bg-white px-3 text-sm focus:border-primary focus:outline-none"
            />
          </label>
        </div>

        {taloes.length > 0 && (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Resumo rotulo="Talões" valor={String(taloes.length)} />
            <Resumo rotulo="Total entregue" valor={formatarMoeda(arred2(resumoDia.total))} />
            <Resumo rotulo="Recebido" valor={formatarMoeda(arred2(resumoDia.recebido))} tom="ok" />
            <Resumo rotulo="Falta receber" valor={formatarMoeda(arred2(resumoDia.falta))} tom={resumoDia.falta > 0.009 ? "alerta" : undefined} />
          </div>
        )}

        {erroLista && <p className="rounded-lg bg-danger/10 px-3 py-2 text-sm font-semibold text-danger">{erroLista}</p>}
        {carregandoLista ? (
          <Card><p className="text-sm text-muted">Carregando...</p></Card>
        ) : taloes.length === 0 ? (
          <Card><p className="text-sm text-muted">Nenhum talão lançado em {dataBR(dia)}.</p></Card>
        ) : (
          <ul className="flex flex-col gap-2">
            {taloes.map((t) => (
              <ItemTalao key={t.id} talao={t} onImprimir={() => imprimirSalvo(t)} onAtualizado={(novo) => setTaloes((lista) => lista.map((x) => (x.id === novo.id ? novo : x)))} />
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function Resumo({ rotulo, valor, tom }: { rotulo: string; valor: string; tom?: "ok" | "alerta" }) {
  return (
    <div className="rounded-card border border-border bg-surface p-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted">{rotulo}</p>
      <p className={`text-lg font-bold ${tom === "ok" ? "text-success" : tom === "alerta" ? "text-primary" : "text-ink"}`}>{valor}</p>
    </div>
  );
}

/** Busca o cliente cadastrado pelo nome, documento ou telefone. */
function SeletorCliente({ cliente, onEscolher }: { cliente: Cliente | null; onEscolher: (c: Cliente | null) => void }) {
  const [texto, setTexto] = useState("");
  const [opcoes, setOpcoes] = useState<Cliente[]>([]);
  const [aberto, setAberto] = useState(false);
  const [buscando, setBuscando] = useState(false);
  const pedido = useRef(0);

  useEffect(() => {
    if (cliente || !aberto) return;
    const id = ++pedido.current;
    setBuscando(true);
    const t = window.setTimeout(() => {
      api<Cliente[]>(`/clientes?busca=${encodeURIComponent(texto.trim())}`)
        .then((lista) => { if (id === pedido.current) setOpcoes(lista); })
        .catch(() => { if (id === pedido.current) setOpcoes([]); })
        .finally(() => { if (id === pedido.current) setBuscando(false); });
    }, 250);
    return () => window.clearTimeout(t);
  }, [texto, aberto, cliente]);

  if (cliente) {
    return (
      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium text-ink">Cliente</span>
        <div className="flex min-h-11 items-center justify-between gap-2 rounded-lg border border-primary/40 bg-primary/5 px-3 py-1.5">
          <div className="min-w-0">
            <p className="truncate font-semibold uppercase text-ink">{nomeCliente(cliente)}</p>
            {(cliente.endereco || cliente.telefone) && <p className="truncate text-xs text-muted">{[cliente.endereco, cliente.telefone].filter(Boolean).join(" · ")}</p>}
          </div>
          <button type="button" onClick={() => onEscolher(null)} className="shrink-0 text-sm font-semibold text-primary">Trocar</button>
        </div>
      </div>
    );
  }

  return (
    <div className="relative flex flex-col gap-1.5">
      <label htmlFor="cliente-talao" className="text-sm font-medium text-ink">Cliente</label>
      <input
        id="cliente-talao"
        value={texto}
        onChange={(e) => { setTexto(e.target.value); setAberto(true); }}
        onFocus={() => setAberto(true)}
        onBlur={() => window.setTimeout(() => setAberto(false), 200)}
        placeholder="Digite o nome do cliente"
        autoComplete="off"
        className="h-11 rounded-lg border border-border bg-white px-3.5 text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
      />
      {aberto && (
        <ul className="absolute left-0 right-0 top-full z-20 mt-1 max-h-72 overflow-y-auto rounded-lg border border-border bg-white shadow-lg">
          {buscando && opcoes.length === 0 ? (
            <li className="px-3 py-2.5 text-sm text-muted">Buscando...</li>
          ) : opcoes.length === 0 ? (
            <li className="px-3 py-2.5 text-sm text-muted">Nenhum cliente encontrado. Cadastre na aba Clientes.</li>
          ) : (
            opcoes.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => { onEscolher(c); setTexto(""); setAberto(false); }}
                  className="w-full px-3 py-2.5 text-left hover:bg-background"
                >
                  <span className="block font-semibold uppercase text-ink">{nomeCliente(c)}</span>
                  {c.nomeFantasia && c.nomeFantasia !== c.nome && <span className="block text-xs text-muted">{c.nome}</span>}
                </button>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}

function situacaoTalao(t: Pedido): { rotulo: string; classe: string } {
  const saldo = Number(t.contaReceber?.saldo ?? 0);
  const total = Number(t.total);
  if (t.contaReceber?.status === "CANCELADO") return { rotulo: "Cobrança cancelada", classe: "bg-background text-muted" };
  if (saldo <= 0.009) return { rotulo: "Pago", classe: "bg-success/10 text-success" };
  if (saldo < total - 0.009) return { rotulo: `Pagou parte · falta ${formatarMoeda(saldo)}`, classe: "bg-gold/20 text-gold-texto" };
  if (t.statusOperacao === "ENTREGUE") return { rotulo: "Não pagou", classe: "bg-danger/10 text-danger" };
  return { rotulo: "Saiu para entrega", classe: "bg-primary/10 text-primary" };
}

function ItemTalao({ talao, onImprimir, onAtualizado }: { talao: Pedido; onImprimir: () => void; onAtualizado: (t: Pedido) => void }) {
  const [acertando, setAcertando] = useState(false);
  const [modo, setModo] = useState<"tudo" | "parte" | null>(null);
  const [forma, setForma] = useState<string>("DINHEIRO");
  const [valor, setValor] = useState("");
  const [dataRecebimento, setDataRecebimento] = useState(dataLocalISO());
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");
  const saldo = Number(talao.contaReceber?.saldo ?? 0);
  const situacao = situacaoTalao(talao);
  const podeAcertar = talao.contaReceber?.status !== "CANCELADO" && (saldo > 0.009 || talao.statusOperacao !== "ENTREGUE");
  const pagamentos = (talao.pagamentos ?? []).filter((p) => Number(p.valor) > 0);

  async function enviar(situacaoAcerto: "PAGOU_TUDO" | "PAGOU_PARTE" | "NAO_PAGOU") {
    setErro("");
    const corpo: Record<string, unknown> = { situacao: situacaoAcerto };
    if (situacaoAcerto !== "NAO_PAGOU") {
      corpo.forma = forma;
      corpo.dataRecebimento = dataRecebimento;
      if (situacaoAcerto === "PAGOU_PARTE") {
        const n = lerNumero(valor);
        if (n === null || Number.isNaN(n) || n <= 0) { setErro("Informe quanto o cliente pagou."); return; }
        if (n >= saldo - 0.009) { setErro(`Esse valor quita o talão. Use "Pagou tudo".`); return; }
        corpo.valor = arred2(n);
      }
    }
    setEnviando(true);
    try {
      onAtualizado(await api<Pedido>(`/taloes/${talao.id}/acerto`, { method: "POST", body: corpo }));
      setAcertando(false);
      setModo(null);
      setValor("");
    } catch (e) {
      setErro(e instanceof ErroApi ? e.message : "Não foi possível registrar o acerto.");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <li className="rounded-card border border-border bg-surface p-4 shadow-card">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="truncate font-display text-lg uppercase text-ink">{talao.nomeCliente || nomeCliente(talao.cliente)}</p>
          <p className="text-xs text-muted">Talão nº {talao.numero} · {talao.itens.length} {talao.itens.length === 1 ? "item" : "itens"}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${situacao.classe}`}>{situacao.rotulo}</span>
          <span className="text-lg font-bold text-ink">{formatarMoeda(Number(talao.total))}</span>
        </div>
      </div>
      {pagamentos.length > 0 && (
        <p className="mt-1 text-xs text-muted">
          Recebido: {pagamentos.map((p) => `${formatarMoeda(Number(p.valor))} (${FORMAS.find((f) => f.valor === p.forma)?.rotulo ?? p.forma}, ${new Date(p.criadoEm).toLocaleDateString("pt-BR")})`).join(" + ")}
        </p>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <Button variante="secundaria" onClick={onImprimir}>Imprimir</Button>
        {podeAcertar && !acertando && <Button onClick={() => setAcertando(true)}>Acerto da entrega</Button>}
      </div>

      {acertando && (
        <div className="mt-3 flex flex-col gap-3 rounded-lg border border-border bg-background p-3">
          <p className="text-sm font-semibold text-ink">Falta receber: {formatarMoeda(saldo)}</p>
          <div className="flex flex-wrap gap-2">
            <Button variante={modo === "tudo" ? "primaria" : "secundaria"} onClick={() => setModo("tudo")} disabled={enviando || saldo <= 0.009}>Pagou tudo</Button>
            <Button variante={modo === "parte" ? "primaria" : "secundaria"} onClick={() => setModo("parte")} disabled={enviando || saldo <= 0.009}>Pagou parte</Button>
            <Button variante="secundaria" onClick={() => enviar("NAO_PAGOU")} disabled={enviando || talao.statusOperacao === "ENTREGUE"}>Não pagou</Button>
            <Button variante="fantasma" onClick={() => { setAcertando(false); setModo(null); setErro(""); }} disabled={enviando}>Fechar</Button>
          </div>
          {modo && (
            <div className="flex flex-wrap items-end gap-2">
              {modo === "parte" && (
                <label className="flex flex-col gap-1 text-sm font-medium text-ink">
                  Quanto pagou (R$)
                  <input inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value.replace(/[^\d,.]/g, ""))} className="h-11 w-32 rounded-lg border border-border bg-white px-3 text-sm font-semibold focus:border-primary focus:outline-none" />
                </label>
              )}
              <label className="flex flex-col gap-1 text-sm font-medium text-ink">
                Como pagou
                <select value={forma} onChange={(e) => setForma(e.target.value)} className="h-11 rounded-lg border border-border bg-white px-3 text-sm focus:border-primary focus:outline-none">
                  {FORMAS.map((f) => <option key={f.valor} value={f.valor}>{f.rotulo}</option>)}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-sm font-medium text-ink">
                Dia do pagamento
                <input type="date" value={dataRecebimento} max={dataLocalISO()} onChange={(e) => setDataRecebimento(e.target.value)} className="h-11 rounded-lg border border-border bg-white px-3 text-sm focus:border-primary focus:outline-none" />
              </label>
              <Button onClick={() => enviar(modo === "tudo" ? "PAGOU_TUDO" : "PAGOU_PARTE")} disabled={enviando}>
                {enviando ? "Salvando..." : modo === "tudo" ? `Confirmar ${formatarMoeda(saldo)}` : "Confirmar"}
              </Button>
            </div>
          )}
          {erro && <p className="text-sm font-semibold text-danger">{erro}</p>}
        </div>
      )}
    </li>
  );
}

const escapar = (texto: string) => texto.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);

/** Impressão no mesmo desenho do talão de papel (folha A4). */
function escreverImpressao(janela: Window, talao: Pedido) {
  const linhas = talao.itens.map((item) => {
    const qtd = Number(item.pesoReal ?? item.pesoOuQtd);
    return `<tr><td class="q">${fmtQtd(qtd)}</td><td class="d">${escapar(item.produto?.nome ?? "")}</td><td class="v">${fmt2(Number(item.precoUnitario))}</td><td class="v">${fmt2(Number(item.subtotal))}</td></tr>`;
  });
  for (let i = linhas.length; i < 20; i++) linhas.push('<tr><td class="q">&nbsp;</td><td class="d"></td><td class="v"></td><td class="v"></td></tr>');
  const cliente = escapar(talao.nomeCliente || nomeCliente(talao.cliente));
  const data = new Date(talao.criadoEm).toLocaleDateString("pt-BR");
  const obs = talao.observacoesCliente ? `<p class="obs"><b>Obs.:</b> ${escapar(talao.observacoesCliente)}</p>` : "";

  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Talão ${escapar(talao.numero)} - ${cliente}</title><style>
    @page { size: A4; margin: 12mm; }
    * { box-sizing: border-box; }
    body { font-family: Arial, Helvetica, sans-serif; color: #111; margin: 0; }
    .talao { max-width: 180mm; margin: 0 auto; }
    .cab { border: 1.5px solid #222; border-radius: 10px; padding: 8px 12px 6px; text-align: center; }
    .cab h1 { margin: 0; font-family: Impact, "Arial Black", Arial, sans-serif; font-size: 30px; letter-spacing: 1px; color: #fff; -webkit-text-stroke: 1.4px #111; text-shadow: 2px 2px 0 #111; border-bottom: 2px solid #111; padding-bottom: 4px; }
    .cab .sub { margin: 5px 0 2px; font-size: 15px; letter-spacing: .5px; }
    .cab .tel { margin: 2px 0; font-size: 12px; font-weight: bold; }
    .cab .end { margin: 2px 0 0; font-size: 13px; }
    .num { text-align: right; font-size: 12px; margin: 4px 4px 0; color: #444; }
    table { width: 100%; border-collapse: separate; border-spacing: 0; border: 1.5px solid #222; border-radius: 10px; margin-top: 4px; overflow: hidden; }
    th { font-size: 13px; padding: 6px 4px; border-bottom: 1.5px solid #222; border-right: 1px solid #222; }
    td { font-size: 14px; padding: 5px 6px; height: 27px; border-bottom: 1px solid #444; border-right: 1px solid #222; }
    th:last-child, td:last-child { border-right: none; }
    td.q { width: 13%; text-align: center; } td.v { width: 15%; text-align: right; white-space: nowrap; } td.v:last-child { width: 19%; }
    td.d { text-transform: uppercase; }
    tfoot td { border-bottom: none; border-top: 1.5px solid #222; height: 40px; font-size: 15px; }
    tfoot .dt { text-align: left; } tfoot .rot { text-align: right; font-weight: bold; } tfoot .tot { text-align: right; font-weight: bold; font-size: 18px; }
    .obs { font-size: 13px; margin: 8px 4px 0; }
  </style></head><body><div class="talao">
    <div class="cab">
      <h1>CASA DE CARNES OLIVEIRA'S</h1>
      <p class="sub">ENTREGAS P/ BARES, RESTAURANTE E LANCHONETES</p>
      <p class="tel">Flávio - Cel.: 94700-8416 | Michel - Cel.: 94751-1128 | Léo - Cel.: 9.7790-5252</p>
      <p class="end">RUA ÁGUA MARINHA, 185 - JD. MUTINGA - OSASCO - SP</p>
    </div>
    <p class="num">Nº ${escapar(talao.numero)}</p>
    <table>
      <thead><tr><th>QUANT.</th><th>DESCRIÇÃO</th><th>VR. UNIT.</th><th>TOTAL</th></tr></thead>
      <tbody>${linhas.join("")}</tbody>
      <tfoot><tr><td colspan="2" class="dt">${data}&nbsp;&nbsp;&nbsp;<b>${cliente}</b></td><td class="rot">TOTAL R$</td><td class="tot">${fmt2(Number(talao.total))}</td></tr></tfoot>
    </table>
    ${obs}
  </div>
  <script>window.onload = () => setTimeout(() => window.print(), 300);<\/script>
  </body></html>`;
  janela.document.open();
  janela.document.write(html);
  janela.document.close();
}

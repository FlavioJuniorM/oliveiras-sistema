import { useEffect, useMemo, useState } from "react";
import { api } from "../../lib/api";
import { Card } from "../../components/ui/Card";
import { Button } from "../../components/ui/Button";
import { IconeLixeira, IconeMais } from "../../components/ui/Icones";
import { dataLocalISO, formatarMoeda } from "../../lib/formatadores";
import type { Produto } from "../../types";

/**
 * Talões: calculadora digital de peso × preço. Os itens são digitados e o resultado
 * pode ser impresso em folha A4 ou na térmica 58 mm.
 * Fica tudo no próprio navegador (rascunho e últimos talões), sem mexer no caixa.
 */

export interface LinhaTalao {
  id: string;
  descricao: string;
  peso: string; // como foi digitado ("1,250")
  preco: string; // R$ por kg ("49,99")
}

export interface Talao {
  id: string;
  nome: string;
  data: string; // AAAA-MM-DD
  observacao: string;
  linhas: LinhaTalao[];
  salvoEm?: string;
}

const CHAVE_RASCUNHO = "oliveiras_talao_rascunho";
const CHAVE_HISTORICO = "oliveiras_taloes_historico";
const MAX_HISTORICO = 30;

const novoId = () => Math.random().toString(36).slice(2, 10);
const linhaVazia = (): LinhaTalao => ({ id: novoId(), descricao: "", peso: "", preco: "" });
const talaoVazio = (): Talao => ({ id: novoId(), nome: "", data: dataLocalISO(), observacao: "", linhas: [linhaVazia(), linhaVazia(), linhaVazia()] });

/** "1.250,5" / "1,250" / "49.99" → número. Vazio → null; inválido → NaN. */
export function lerNumero(texto: string): number | null {
  let t = texto.trim().replace(/\s/g, "").replace(/^R\$/i, "");
  if (!t) return null;
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? n : NaN;
}

const arred2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** Total da linha (peso × preço, arredondado ao centavo). null se faltar algo. */
export function totalLinha(linha: LinhaTalao): number | null {
  const peso = lerNumero(linha.peso);
  const preco = lerNumero(linha.preco);
  if (peso === null || preco === null || Number.isNaN(peso) || Number.isNaN(preco)) return null;
  return arred2(peso * preco);
}

export function resumo(talao: Talao) {
  let total = 0;
  let peso = 0;
  let itens = 0;
  for (const linha of talao.linhas) {
    const valor = totalLinha(linha);
    if (valor === null) continue;
    total += valor;
    peso += lerNumero(linha.peso) ?? 0;
    itens += 1;
  }
  return { total: arred2(total), peso: Math.round(peso * 1000) / 1000, itens };
}

const fmtPeso = (n: number) => n.toLocaleString("pt-BR", { minimumFractionDigits: 3, maximumFractionDigits: 3 });
const fmtNumero = (n: number) => n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const numeroParaTexto = (n: number | null | undefined, casas: number) =>
  n === null || n === undefined || !Number.isFinite(n) ? "" : n.toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas, useGrouping: false });

function lerJson<T>(chave: string, padrao: T): T {
  try {
    const bruto = localStorage.getItem(chave);
    return bruto ? (JSON.parse(bruto) as T) : padrao;
  } catch {
    return padrao;
  }
}

export function Taloes() {
  const [talao, setTalao] = useState<Talao>(() => lerJson<Talao | null>(CHAVE_RASCUNHO, null) ?? talaoVazio());
  const [historico, setHistorico] = useState<Talao[]>(() => lerJson<Talao[]>(CHAVE_HISTORICO, []));
  const [produtos, setProdutos] = useState<Produto[]>([]);
  const [erro, setErro] = useState("");
  const [mostrarHistorico, setMostrarHistorico] = useState(false);

  // Rascunho salvo a cada mudança: fechar a aba ou trocar de tela não perde o talão
  useEffect(() => {
    localStorage.setItem(CHAVE_RASCUNHO, JSON.stringify(talao));
  }, [talao]);

  useEffect(() => {
    api<Produto[]>("/produtos")
      .then((lista) => setProdutos(lista.filter((p) => p.status === "ATIVO")))
      .catch(() => undefined); // a lista só ajuda a preencher o preço; sem ela, digita-se
  }, []);

  const precoPorNome = useMemo(() => {
    const mapa = new Map<string, number>();
    for (const p of produtos) mapa.set(p.nome.trim().toUpperCase(), Number(p.preco));
    return mapa;
  }, [produtos]);

  const totais = resumo(talao);

  function alterarLinha(id: string, campo: keyof LinhaTalao, valor: string) {
    setTalao((atual) => ({
      ...atual,
      linhas: atual.linhas.map((linha) => {
        if (linha.id !== id) return linha;
        const nova = { ...linha, [campo]: valor };
        // Escolheu uma carne da lista com o preço vazio: puxa o preço do sistema
        if (campo === "descricao" && !linha.preco.trim()) {
          const preco = precoPorNome.get(valor.trim().toUpperCase());
          if (preco !== undefined) nova.preco = numeroParaTexto(preco, 2);
        }
        return nova;
      }),
    }));
  }

  function adicionarLinha(focar = true) {
    const linha = linhaVazia();
    setTalao((atual) => ({ ...atual, linhas: [...atual.linhas, linha] }));
    if (focar) window.setTimeout(() => document.getElementById(`peso-${linha.id}`)?.focus(), 30);
  }

  function removerLinha(id: string) {
    setTalao((atual) => {
      const restantes = atual.linhas.filter((l) => l.id !== id);
      return { ...atual, linhas: restantes.length ? restantes : [linhaVazia()] };
    });
  }

  /** Enter no preço da última linha cria outra linha, como numa calculadora. */
  function aoTeclarPreco(evento: React.KeyboardEvent<HTMLInputElement>, indice: number) {
    if (evento.key !== "Enter") return;
    evento.preventDefault();
    const proxima = talao.linhas[indice + 1];
    if (proxima) document.getElementById(`peso-${proxima.id}`)?.focus();
    else adicionarLinha();
  }

  function guardarNoHistorico(atual: Talao) {
    if (resumo(atual).itens === 0) return;
    const salvo: Talao = { ...atual, linhas: atual.linhas.filter((l) => totalLinha(l) !== null || l.descricao.trim()), salvoEm: new Date().toISOString() };
    setHistorico((lista) => {
      const nova = [salvo, ...lista.filter((t) => t.id !== salvo.id)].slice(0, MAX_HISTORICO);
      localStorage.setItem(CHAVE_HISTORICO, JSON.stringify(nova));
      return nova;
    });
  }

  function novoTalao() {
    if (totais.itens > 0 && !window.confirm("Começar um talão novo? O atual fica guardado em \"Últimos talões\".")) return;
    guardarNoHistorico(talao);
    setTalao(talaoVazio());
    setErro("");
  }

  function abrirDoHistorico(t: Talao) {
    guardarNoHistorico(talao);
    setTalao({ ...t, linhas: t.linhas.length ? t.linhas : [linhaVazia()] });
    setMostrarHistorico(false);
  }

  function apagarDoHistorico(id: string) {
    setHistorico((lista) => {
      const nova = lista.filter((t) => t.id !== id);
      localStorage.setItem(CHAVE_HISTORICO, JSON.stringify(nova));
      return nova;
    });
  }

  function imprimir(formato: "a4" | "termica") {
    setErro("");
    if (totais.itens === 0) {
      setErro("Preencha pelo menos um item com peso e preço para imprimir.");
      return;
    }
    const janela = window.open("about:blank", "_blank");
    if (!janela) {
      setErro("O navegador bloqueou a janela de impressão. Permita pop-ups para este site.");
      return;
    }
    guardarNoHistorico(talao);
    janela.document.open();
    janela.document.write(htmlImpressao(talao, formato));
    janela.document.close();
  }

  return (
    <div className="flex flex-col gap-5">
      <p className="text-sm text-muted">
        Digite o peso e o preço do quilo de cada item. O total sai na hora e dá para imprimir a folha.
      </p>

      {erro && <p className="rounded-lg bg-danger/10 px-3 py-2 text-sm font-semibold text-danger">{erro}</p>}

      {/* Cabeçalho do talão */}
      <Card className="grid gap-3 sm:grid-cols-[1fr_11rem]">
        <label className="flex flex-col gap-1.5 text-sm font-medium text-ink">
          Nome (cliente, fornecedor ou referência)
          <input
            value={talao.nome}
            onChange={(e) => setTalao((t) => ({ ...t, nome: e.target.value }))}
            placeholder="Opcional"
            className="h-11 rounded-lg border border-border bg-white px-3.5 text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
          />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-medium text-ink">
          Data
          <input
            type="date"
            value={talao.data}
            onChange={(e) => setTalao((t) => ({ ...t, data: e.target.value }))}
            className="h-11 rounded-lg border border-border bg-white px-3 text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
          />
        </label>
      </Card>

      {/* Itens */}
      <Card padded={false} className="overflow-hidden">
        <datalist id="carnes-talao">
          {produtos.map((p) => (
            <option key={p.id} value={p.nome} />
          ))}
        </datalist>
        <div className="hidden grid-cols-[1fr_8rem_8rem_8.5rem_2.75rem] gap-2 border-b border-border bg-background px-4 py-2 text-xs font-bold uppercase tracking-wide text-muted md:grid">
          <span>Item</span>
          <span>Peso (kg)</span>
          <span>R$ / kg</span>
          <span className="text-right">Total</span>
          <span />
        </div>
        <ul className="divide-y divide-border">
          {talao.linhas.map((linha, indice) => {
            const valor = totalLinha(linha);
            const pesoInvalido = Number.isNaN(lerNumero(linha.peso));
            const precoInvalido = Number.isNaN(lerNumero(linha.preco));
            const campo = "h-11 w-full rounded-lg border bg-white px-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20";
            return (
              <li key={linha.id} className="grid grid-cols-2 gap-2 px-4 py-3 md:grid-cols-[1fr_8rem_8rem_8.5rem_2.75rem] md:items-center">
                <div className="col-span-2 flex items-center gap-2 md:col-span-1">
                  <span className="w-6 shrink-0 text-right text-xs font-semibold text-muted">{indice + 1}</span>
                  <input
                    list="carnes-talao"
                    value={linha.descricao}
                    onChange={(e) => alterarLinha(linha.id, "descricao", e.target.value)}
                    placeholder="Carne ou item (opcional)"
                    aria-label={`Item ${indice + 1}`}
                    className={`${campo} border-border focus:border-primary`}
                  />
                </div>
                <input
                  id={`peso-${linha.id}`}
                  inputMode="decimal"
                  value={linha.peso}
                  onChange={(e) => alterarLinha(linha.id, "peso", e.target.value.replace(/[^\d,.]/g, ""))}
                  placeholder="Peso kg"
                  aria-label={`Peso do item ${indice + 1} em kg`}
                  className={`${campo} font-semibold ${pesoInvalido ? "border-danger" : "border-border focus:border-primary"}`}
                />
                <input
                  inputMode="decimal"
                  value={linha.preco}
                  onChange={(e) => alterarLinha(linha.id, "preco", e.target.value.replace(/[^\d,.]/g, ""))}
                  onKeyDown={(e) => aoTeclarPreco(e, indice)}
                  placeholder="R$ / kg"
                  aria-label={`Preço do quilo do item ${indice + 1}`}
                  className={`${campo} font-semibold ${precoInvalido ? "border-danger" : "border-border focus:border-primary"}`}
                />
                <p className="flex items-center text-base font-bold text-ink md:justify-end">
                  {valor === null ? <span className="text-muted">—</span> : formatarMoeda(valor)}
                </p>
                <button
                  type="button"
                  onClick={() => removerLinha(linha.id)}
                  aria-label={`Apagar item ${indice + 1}`}
                  className="flex h-11 w-11 items-center justify-center justify-self-end rounded-lg text-muted hover:bg-danger/10 hover:text-danger"
                >
                  <IconeLixeira tamanho={18} />
                </button>
              </li>
            );
          })}
        </ul>
        <div className="border-t border-border px-4 py-3">
          <Button variante="secundaria" onClick={() => adicionarLinha()}>
            <IconeMais tamanho={18} />
            Adicionar item
          </Button>
        </div>
      </Card>

      <label className="flex flex-col gap-1.5 text-sm font-medium text-ink">
        Observação (sai na folha)
        <textarea
          value={talao.observacao}
          onChange={(e) => setTalao((t) => ({ ...t, observacao: e.target.value }))}
          rows={2}
          placeholder="Opcional"
          className="rounded-lg border border-border bg-white px-3.5 py-2.5 text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
        />
      </label>

      {/* Total e ações */}
      <Card className="flex flex-col gap-4 bg-ink text-white sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm text-white/70">
            {totais.itens} {totais.itens === 1 ? "item" : "itens"} · {fmtPeso(totais.peso)} kg
          </p>
          <p className="font-display text-4xl tracking-wide">{formatarMoeda(totais.total)}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button tamanho="grande" onClick={() => imprimir("a4")}>Imprimir folha</Button>
          <Button tamanho="grande" variante="secundaria" onClick={() => imprimir("termica")}>Imprimir na térmica</Button>
          <Button tamanho="grande" variante="fantasma" className="text-white hover:bg-white/10" onClick={novoTalao}>Novo talão</Button>
        </div>
      </Card>

      {/* Histórico local */}
      <Card>
        <button type="button" onClick={() => setMostrarHistorico((v) => !v)} className="flex w-full items-center justify-between text-left">
          <span className="font-semibold text-ink">Últimos talões ({historico.length})</span>
          <span className="text-sm font-semibold text-primary">{mostrarHistorico ? "Esconder" : "Mostrar"}</span>
        </button>
        {mostrarHistorico && (
          <>
            <p className="mt-1 text-xs text-muted">Ficam guardados neste aparelho (os últimos {MAX_HISTORICO}), ao imprimir ou começar um talão novo.</p>
            {historico.length === 0 ? (
              <p className="mt-3 text-sm text-muted">Nenhum talão guardado ainda.</p>
            ) : (
              <ul className="mt-3 divide-y divide-border">
                {historico.map((t) => {
                  const r = resumo(t);
                  return (
                    <li key={t.id} className="flex items-center justify-between gap-3 py-2.5">
                      <button type="button" onClick={() => abrirDoHistorico(t)} className="min-w-0 flex-1 text-left">
                        <p className="truncate font-semibold text-ink">{t.nome || "Sem nome"}</p>
                        <p className="text-xs text-muted">
                          {t.data.split("-").reverse().join("/")} · {r.itens} {r.itens === 1 ? "item" : "itens"} · {formatarMoeda(r.total)}
                        </p>
                      </button>
                      <button
                        type="button"
                        onClick={() => apagarDoHistorico(t.id)}
                        aria-label="Apagar talão do histórico"
                        className="flex h-10 w-10 items-center justify-center rounded-lg text-muted hover:bg-danger/10 hover:text-danger"
                      >
                        <IconeLixeira tamanho={17} />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        )}
      </Card>
    </div>
  );
}

const escapar = (texto: string) => texto.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);

/** Folha impressa: A4 (com logo e tabela) ou cupom da térmica 58 mm. */
export function htmlImpressao(talao: Talao, formato: "a4" | "termica") {
  const linhas = talao.linhas.filter((l) => totalLinha(l) !== null);
  const r = resumo(talao);
  const data = talao.data ? talao.data.split("-").reverse().join("/") : "";
  const logo = `${window.location.origin}/logo-oliveiras.png`;
  const nome = escapar(talao.nome.trim());
  const obs = escapar(talao.observacao.trim()).replace(/\n/g, "<br>");

  if (formato === "termica") {
    const itens = linhas
      .map((l, i) => {
        const peso = lerNumero(l.peso) ?? 0;
        const preco = lerNumero(l.preco) ?? 0;
        return `<div class="item"><div>${i + 1}. ${escapar(l.descricao.trim() || "Item")}</div><div class="linha"><span>${fmtPeso(peso)} kg x ${fmtNumero(preco)}</span><b>${fmtNumero(totalLinha(l) ?? 0)}</b></div></div>`;
      })
      .join("");
    return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Talão</title><style>
      @page { size: 58mm auto; margin: 2mm; }
      body { font-family: Arial, sans-serif; font-size: 12px; width: 54mm; margin: 0; color: #000; }
      h1 { font-size: 14px; text-align: center; margin: 2px 0; }
      .centro { text-align: center; } .linha { display: flex; justify-content: space-between; gap: 4px; }
      .item { padding: 3px 0; border-bottom: 1px dashed #000; } .total { font-size: 16px; margin-top: 6px; }
      img { display: block; margin: 0 auto; width: 22mm; }
    </style></head><body>
      <img src="${logo}" alt="">
      <h1>CASA DE CARNES OLIVEIRAS</h1>
      <p class="centro">TALÃO · ${data}</p>
      ${nome ? `<p><b>${nome}</b></p>` : ""}
      ${itens}
      <div class="linha"><span>Peso total</span><span>${fmtPeso(r.peso)} kg</span></div>
      <div class="linha total"><b>TOTAL</b><b>R$ ${fmtNumero(r.total)}</b></div>
      ${obs ? `<p>${obs}</p>` : ""}
      <script>window.onload = () => setTimeout(() => window.print(), 300);<\/script>
    </body></html>`;
  }

  const corpo = linhas
    .map((l, i) => {
      const peso = lerNumero(l.peso) ?? 0;
      const preco = lerNumero(l.preco) ?? 0;
      return `<tr><td class="n">${i + 1}</td><td>${escapar(l.descricao.trim() || "—")}</td><td class="d">${fmtPeso(peso)}</td><td class="d">${fmtNumero(preco)}</td><td class="d"><b>${fmtNumero(totalLinha(l) ?? 0)}</b></td></tr>`;
    })
    .join("");
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Talão ${data}</title><style>
    @page { size: A4; margin: 14mm; }
    body { font-family: Arial, Helvetica, sans-serif; color: #111; font-size: 13px; margin: 0; }
    header { display: flex; align-items: center; gap: 14px; border-bottom: 3px solid #C8102E; padding-bottom: 10px; }
    header img { width: 64px; height: 64px; border-radius: 50%; object-fit: cover; }
    header h1 { margin: 0; font-size: 20px; letter-spacing: 1px; } header p { margin: 2px 0 0; color: #555; }
    .info { display: flex; justify-content: space-between; margin: 14px 0; font-size: 14px; }
    table { width: 100%; border-collapse: collapse; }
    th { background: #C8102E; color: #fff; text-align: left; padding: 7px 8px; font-size: 12px; text-transform: uppercase; }
    td { padding: 7px 8px; border-bottom: 1px solid #ddd; } tr:nth-child(even) td { background: #fafafa; }
    .d { text-align: right; white-space: nowrap; } th.d { text-align: right; } .n { width: 28px; color: #777; }
    .totais { margin-top: 14px; display: flex; justify-content: flex-end; }
    .totais table { width: auto; min-width: 280px; } .totais td { border: none; padding: 4px 8px; font-size: 14px; }
    .totais tr.final td { font-size: 22px; font-weight: bold; border-top: 2px solid #111; padding-top: 8px; background: none; }
    .obs { margin-top: 18px; padding: 10px; border: 1px solid #ddd; border-radius: 6px; }
    footer { margin-top: 28px; color: #888; font-size: 11px; text-align: center; }
  </style></head><body>
    <header>
      <img src="${logo}" alt="">
      <div><h1>CASA DE CARNES OLIVEIRAS</h1><p>Talão · cálculo de peso × preço</p></div>
    </header>
    <div class="info"><span>${nome ? `<b>${nome}</b>` : ""}</span><span>Data: <b>${data}</b></span></div>
    <table>
      <thead><tr><th class="n">#</th><th>Item</th><th class="d">Peso (kg)</th><th class="d">R$ / kg</th><th class="d">Total (R$)</th></tr></thead>
      <tbody>${corpo}</tbody>
    </table>
    <div class="totais"><table>
      <tr><td>Itens</td><td class="d">${r.itens}</td></tr>
      <tr><td>Peso total</td><td class="d">${fmtPeso(r.peso)} kg</td></tr>
      <tr class="final"><td>TOTAL</td><td class="d">R$ ${fmtNumero(r.total)}</td></tr>
    </table></div>
    ${obs ? `<div class="obs"><b>Observação:</b> ${obs}</div>` : ""}
    <footer>Impresso em ${new Date().toLocaleString("pt-BR")}</footer>
    <script>window.onload = () => setTimeout(() => window.print(), 300);<\/script>
  </body></html>`;
}

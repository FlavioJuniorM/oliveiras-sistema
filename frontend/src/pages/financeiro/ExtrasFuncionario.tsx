import { FormEvent, useEffect, useState } from "react";
import { Janela } from "../../components/ui/Janela";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { IconeLixeira } from "../../components/ui/Icones";
import { api, ErroApi } from "../../lib/api";
import { dataLocalISO, formatarDataCalendario, formatarMoeda } from "../../lib/formatadores";

type TipoExtra = "CAIXINHA" | "BONUS" | "HORA_EXTRA" | "DECIMO_TERCEIRO" | "FERIAS" | "RESCISAO" | "OUTRO";

const TIPOS: { id: TipoExtra; rotulo: string }[] = [
  { id: "CAIXINHA", rotulo: "Caixinha" },
  { id: "BONUS", rotulo: "Bônus" },
  { id: "HORA_EXTRA", rotulo: "Hora extra" },
  { id: "DECIMO_TERCEIRO", rotulo: "13º salário" },
  { id: "FERIAS", rotulo: "Férias" },
  { id: "RESCISAO", rotulo: "Rescisão / acerto" },
  { id: "OUTRO", rotulo: "Outro" },
];
const FORMAS = ["Pix", "Dinheiro", "Transferência", "Cartão de débito"];

interface Extra {
  id: string;
  tipo: TipoExtra;
  rotulo: string;
  descricao: string;
  valor: number;
  data: string;
  pago: boolean;
  formaPagamento: string | null;
}

interface Direitos {
  admissao: string;
  admissaoInformada: boolean;
  feriasEmDiaAte: string | null;
  salarioSemanal: number;
  salarioMensal: number;
  decimoTerceiro: { ano: number; meses: number; valor: number; jaLancado: number; falta: number; primeiraParcela: number };
  ferias: { periodoDe: string; meses: number; proporcional: number; umTerco: number; total: number; cheia: number; vencidas: { de: string; ate: string; valor: number }[] };
}

const numero = (v: string) => Number(v.replace(/\./g, "").replace(",", ".")) || 0;
const campo = (n: number) => n.toFixed(2).replace(".", ",");

export function ModalExtras({ funcionario, onFechar }: { funcionario: { id: string; nome: string }; onFechar: () => void }) {
  const [extras, setExtras] = useState<Extra[] | null>(null);
  const [direitos, setDireitos] = useState<Direitos | null>(null);
  const [tipo, setTipo] = useState<TipoExtra>("CAIXINHA");
  const [valor, setValor] = useState("");
  const [data, setData] = useState(dataLocalISO());
  const [descricao, setDescricao] = useState("");
  const [pago, setPago] = useState(true);
  const [forma, setForma] = useState(FORMAS[0]);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [excluindo, setExcluindo] = useState<string | null>(null);
  const [marcandoFerias, setMarcandoFerias] = useState(false);

  async function marcarFeriasTiradas() {
    setMarcandoFerias(true);
    setErro("");
    try {
      await api(`/funcionarios/${funcionario.id}/ferias-em-dia`, { method: "POST", body: { ate: dataLocalISO() } });
      setAviso("Férias marcadas como tiradas até hoje.");
      await carregar();
    } catch (err) {
      setErro(err instanceof ErroApi ? err.message : "Não foi possível marcar as férias.");
    } finally {
      setMarcandoFerias(false);
    }
  }

  async function carregar() {
    try {
      const [e, d] = await Promise.all([
        api<Extra[]>(`/funcionarios/${funcionario.id}/extras`),
        api<Direitos>(`/funcionarios/${funcionario.id}/direitos`),
      ]);
      setExtras(e);
      setDireitos(d);
    } catch (err) {
      setErro(err instanceof ErroApi ? err.message : "Não foi possível carregar.");
    }
  }
  useEffect(() => { carregar(); }, [funcionario.id]); // eslint-disable-line react-hooks/exhaustive-deps

  function preencher(t: TipoExtra, v: number, texto: string) {
    setTipo(t);
    setValor(campo(v));
    setDescricao(texto);
    setAviso("");
    document.getElementById("form-extra")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function salvar(e: FormEvent) {
    e.preventDefault();
    const v = numero(valor);
    if (v <= 0) return setErro("Informe o valor.");
    setSalvando(true);
    setErro("");
    try {
      await api(`/funcionarios/${funcionario.id}/extras`, {
        method: "POST",
        body: { tipo, valor: v, data, descricao: descricao.trim() || null, pago, formaPagamento: pago ? forma : null },
      });
      setAviso(`${TIPOS.find((t) => t.id === tipo)?.rotulo} de ${formatarMoeda(v)} lançado${pago ? " como pago" : " em Contas a Pagar"}.`);
      setValor("");
      setDescricao("");
      await carregar();
    } catch (err) {
      setErro(err instanceof ErroApi ? err.message : "Não foi possível lançar.");
    } finally {
      setSalvando(false);
    }
  }

  async function excluir(x: Extra) {
    if (excluindo !== x.id) return setExcluindo(x.id);
    try {
      await api(`/funcionarios/extras/${x.id}`, { method: "DELETE" });
      setExcluindo(null);
      await carregar();
    } catch (err) {
      setErro(err instanceof ErroApi ? err.message : "Não foi possível excluir.");
    }
  }

  const totalAno = (extras ?? []).filter((x) => x.data.slice(0, 4) === dataLocalISO().slice(0, 4)).reduce((t, x) => t + x.valor, 0);
  const d13 = direitos?.decimoTerceiro;
  const fer = direitos?.ferias;

  return (
    <Janela titulo="Extras, 13º e férias" subtitulo={funcionario.nome} onFechar={onFechar} largura="max-w-2xl">
      <div className="p-4 sm:p-5">
        {direitos && (
          <section>
            <h3 className="font-display text-xl uppercase text-ink">Cálculo de 13º e férias</h3>
            <p className="mt-1 text-sm text-muted">
              Salário de {formatarMoeda(direitos.salarioSemanal)} por semana ≈ <strong className="text-ink">{formatarMoeda(direitos.salarioMensal)} por mês</strong> (× 52 semanas ÷ 12).
              {" "}Admissão: {formatarDataCalendario(direitos.admissao)}{!direitos.admissaoInformada && " (sem data de admissão no cadastro: usei o início dos pagamentos)"}.
            </p>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {d13 && (
                <div className="rounded-xl border border-border bg-white p-4">
                  <p className="text-xs font-semibold uppercase text-muted">13º de {d13.ano}</p>
                  <p className="font-display text-3xl text-ink">{formatarMoeda(d13.valor)}</p>
                  <p className="text-sm text-muted">{d13.meses}/12 avos</p>
                  {d13.jaLancado > 0 && <p className="mt-1 text-sm text-success">Já lançado: {formatarMoeda(d13.jaLancado)}</p>}
                  <p className="mt-1 text-sm text-ink">Falta pagar: <strong>{formatarMoeda(d13.falta)}</strong></p>
                  {d13.falta > 0 && (
                    <div className="mt-3 grid grid-cols-2 gap-2">
                      {d13.jaLancado === 0 && <Button variante="secundaria" onClick={() => preencher("DECIMO_TERCEIRO", d13.primeiraParcela, `1ª parcela ${d13.ano}`)}>1ª parcela</Button>}
                      <Button variante="secundaria" className={d13.jaLancado === 0 ? "" : "col-span-2"} onClick={() => preencher("DECIMO_TERCEIRO", d13.falta, d13.jaLancado > 0 ? `2ª parcela ${d13.ano}` : `13º ${d13.ano}`)}>{d13.jaLancado > 0 ? "Lançar o que falta" : "Valor inteiro"}</Button>
                    </div>
                  )}
                </div>
              )}
              {fer && (
                <div className="rounded-xl border border-border bg-white p-4">
                  <p className="text-xs font-semibold uppercase text-muted">Férias proporcionais</p>
                  <p className="font-display text-3xl text-ink">{formatarMoeda(fer.total)}</p>
                  <p className="text-sm text-muted">{fer.meses}/12 avos desde {formatarDataCalendario(fer.periodoDe)}</p>
                  <p className="mt-1 text-sm text-ink">{formatarMoeda(fer.proporcional)} + 1/3 de {formatarMoeda(fer.umTerco)}</p>
                  <p className="text-sm text-muted">Férias cheias (12 meses): {formatarMoeda(fer.cheia)}</p>
                  {direitos.feriasEmDiaAte && fer.vencidas.length === 0 && <p className="mt-1 rounded-lg bg-success/10 px-2 py-1 text-sm text-success">Férias tiradas em dia (até {formatarDataCalendario(direitos.feriasEmDiaAte)})</p>}
                  {fer.vencidas.length > 0 && (
                    <p className="mt-1 rounded-lg bg-gold/15 px-2 py-1 text-sm text-gold-texto">
                      {fer.vencidas.length} período(s) de férias sem lançamento: {fer.vencidas.map((v) => `${formatarDataCalendario(v.de).slice(0, 5)}/${v.de.slice(2, 4)} a ${formatarDataCalendario(v.ate).slice(0, 5)}/${v.ate.slice(2, 4)}`).join(", ")}
                    </p>
                  )}
                  {fer.vencidas.length > 0 && <button type="button" onClick={marcarFeriasTiradas} disabled={marcandoFerias} className="mt-2 text-sm font-semibold text-primary hover:underline">{marcandoFerias ? "Salvando..." : "Já tirou essas férias (marcar como em dia)"}</button>}
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <Button variante="secundaria" onClick={() => preencher("FERIAS", fer.cheia, "Férias (30 dias) + 1/3")}>Férias cheias</Button>
                    <Button variante="secundaria" onClick={() => preencher("FERIAS", fer.total, `Férias proporcionais (${fer.meses}/12) + 1/3`)}>Proporcional</Button>
                  </div>
                </div>
              )}
            </div>
            <p className="mt-2 text-xs text-muted">Valores brutos de referência. Não descontam INSS, IRRF nem calculam FGTS. Para funcionário registrado, confirme com o contador antes de pagar.</p>
          </section>
        )}

        <form id="form-extra" onSubmit={salvar} className="mt-6 rounded-xl border-2 border-primary/20 bg-primary/[0.04] p-4">
          <h3 className="font-display text-xl uppercase text-ink">Lançar pagamento extra</h3>
          <p className="text-sm text-muted">Fica fora do salário do sábado. Entra em Contas a Pagar (Funcionários), no caixa e nos relatórios.</p>
          <div className="mt-3 flex flex-wrap gap-1.5" role="radiogroup" aria-label="Tipo">
            {TIPOS.map((t) => (
              <button key={t.id} type="button" role="radio" aria-checked={tipo === t.id} onClick={() => setTipo(t.id)} className={`min-h-9 rounded-full border px-3 text-sm font-semibold ${tipo === t.id ? "border-ink bg-ink text-white" : "border-border bg-white text-ink hover:bg-background"}`}>{t.rotulo}</button>
            ))}
          </div>
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input label="Valor (R$)" inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} placeholder="0,00" />
            <Input label="Data" type="date" value={data} onChange={(e) => setData(e.target.value)} />
            <div className="sm:col-span-2"><Input label="Observação (opcional)" value={descricao} onChange={(e) => setDescricao(e.target.value)} placeholder="Ex.: caixinha do fim de semana" maxLength={200} /></div>
          </div>
          <label className="mt-3 flex items-center gap-2 text-sm font-semibold text-ink">
            <input type="checkbox" className="h-5 w-5" checked={pago} onChange={(e) => setPago(e.target.checked)} />
            Já foi pago neste dia
          </label>
          {pago && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {FORMAS.map((f) => (
                <button key={f} type="button" onClick={() => setForma(f)} className={`min-h-9 rounded-lg border px-3 text-sm ${forma === f ? "border-ink bg-ink text-white" : "border-border bg-white text-ink"}`}>{f}</button>
              ))}
            </div>
          )}
          {erro && <p role="alert" className="mt-3 rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">{erro}</p>}
          {aviso && <p className="mt-3 rounded-lg bg-success/10 px-3 py-2 text-sm text-success">{aviso}</p>}
          <Button type="submit" className="mt-4 w-full" disabled={salvando}>{salvando ? "Lançando..." : "Lançar"}</Button>
        </form>

        <section className="mt-6">
          <div className="flex items-baseline justify-between">
            <h3 className="font-display text-xl uppercase text-ink">Extras lançados</h3>
            {totalAno > 0 && <span className="text-sm text-muted">No ano: <strong className="text-ink">{formatarMoeda(totalAno)}</strong></span>}
          </div>
          {!extras && !erro && <p className="mt-2 text-sm text-muted">Carregando...</p>}
          {extras && extras.length === 0 && <p className="mt-2 rounded-lg bg-background px-3 py-5 text-center text-sm text-muted">Nenhum pagamento extra ainda.</p>}
          <ul className="mt-2 divide-y divide-border rounded-xl border border-border bg-white">
            {(extras ?? []).map((x) => (
              <li key={x.id} className="flex items-center gap-3 px-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-ink">{x.descricao}</p>
                  <p className="text-sm text-muted">{formatarDataCalendario(x.data)} · {x.pago ? `Pago${x.formaPagamento ? ` (${x.formaPagamento})` : ""}` : "A pagar"}</p>
                </div>
                <span className="whitespace-nowrap font-display text-lg text-ink">{formatarMoeda(x.valor)}</span>
                <button type="button" onClick={() => excluir(x)} onBlur={() => setExcluindo(null)} aria-label={`Excluir ${x.descricao}`} className={`flex h-9 shrink-0 items-center justify-center rounded-lg px-2 text-sm font-semibold ${excluindo === x.id ? "bg-danger text-white" : "text-danger hover:bg-danger/5"}`}>
                  {excluindo === x.id ? "Confirmar" : <IconeLixeira tamanho={16} />}
                </button>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </Janela>
  );
}

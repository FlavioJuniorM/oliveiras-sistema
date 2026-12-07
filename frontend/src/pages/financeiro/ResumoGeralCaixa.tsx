import { useEffect, useState } from "react";
import { api, ErroApi } from "../../lib/api";
import { formatarDataCalendario, formatarMoeda } from "../../lib/formatadores";
import { Card } from "../../components/ui/Card";

interface MesGeral { mes: string; dinheiro: number; pix: number; cartoes: number; ceasa: number; delivery: number; sangrias: number; contasPagas: number; entradas: number; saidas: number; liquido: number }
interface Geral {
  desde: string | null;
  ate: string;
  totais: { dinheiro: number; pix: number; cartoes: number; ceasa: number; delivery: number; entradas: number; sangrias: number; contasPagas: number; salarios: number; juros: number; saidas: number; liquido: number };
  meses: MesGeral[];
}

const MESES = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
const nomeMes = (chave: string) => `${MESES[Number(chave.slice(5, 7)) - 1]}/${chave.slice(0, 4)}`;

/** Geral da empresa: tudo somado desde o primeiro lançamento no sistema até hoje (não é mês a mês). */
export function ResumoGeralCaixa() {
  const [dados, setDados] = useState<Geral | null>(null);
  const [erro, setErro] = useState("");

  useEffect(() => {
    api<Geral>("/caixa/geral").then(setDados).catch((e) => setErro(e instanceof ErroApi ? e.message : "Não foi possível carregar o geral da empresa."));
  }, []);

  return (
    <section aria-labelledby="titulo-geral" className="mt-4 flex flex-col gap-4 border-t-2 border-dashed border-border pt-6">
      <div>
        <h2 id="titulo-geral" className="font-display text-2xl uppercase text-ink sm:text-3xl">Geral da empresa</h2>
        <p className="mt-1 text-sm text-muted">
          Tudo somado desde que o sistema começou a ser usado{dados?.desde ? ` (${formatarDataCalendario(dados.desde)})` : ""} até hoje: caixa da loja + delivery, menos sangrias e contas pagas.
        </p>
      </div>
      {erro && <p role="alert" className="rounded-lg bg-danger/10 px-4 py-3 text-sm text-danger">{erro}</p>}
      {!dados && !erro && <p className="text-sm text-muted">Carregando...</p>}
      {dados && (
        <>
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
            <Card className="border-success/30">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted">Todas as entradas</p>
              <p className="font-display text-3xl text-success">{formatarMoeda(dados.totais.entradas)}</p>
              <ul className="mt-2 space-y-1 text-sm">
                {([["Dinheiro", dados.totais.dinheiro], ["Pix", dados.totais.pix], ["Cartões", dados.totais.cartoes], ["CEASA", dados.totais.ceasa], ["Delivery (comandas)", dados.totais.delivery]] as [string, number][]).map(([r, v]) => (
                  <li key={r} className="flex justify-between gap-3"><span className="text-muted">{r}</span><span className="whitespace-nowrap text-ink">{formatarMoeda(v)}</span></li>
                ))}
              </ul>
            </Card>
            <Card className="border-danger/30">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted">Todas as saídas</p>
              <p className="font-display text-3xl text-danger">− {formatarMoeda(dados.totais.saidas)}</p>
              <ul className="mt-2 space-y-1 text-sm">
                <li className="flex justify-between gap-3"><span className="text-muted">Sangrias (dia a dia + gerais)</span><span className="whitespace-nowrap text-ink">{formatarMoeda(dados.totais.sangrias)}</span></li>
                <li className="flex justify-between gap-3"><span className="text-muted">Contas pagas</span><span className="whitespace-nowrap text-ink">{formatarMoeda(dados.totais.contasPagas)}</span></li>
                {dados.totais.salarios > 0 && <li className="flex justify-between gap-3 pl-3 text-xs"><span className="text-muted">das quais salários</span><span className="whitespace-nowrap text-muted">{formatarMoeda(dados.totais.salarios)}</span></li>}
                {dados.totais.juros > 0 && <li className="flex justify-between gap-3 pl-3 text-xs"><span className="text-muted">das quais juros/multas</span><span className="whitespace-nowrap text-muted">{formatarMoeda(dados.totais.juros)}</span></li>}
              </ul>
            </Card>
            <div className="rounded-card bg-ink p-5 text-white shadow-card">
              <p className="text-xs font-semibold uppercase tracking-wide text-white/60">Líquido acumulado</p>
              <p className={`font-display text-4xl ${dados.totais.liquido < 0 ? "text-red-300" : ""}`}>{formatarMoeda(dados.totais.liquido)}</p>
              <p className="mt-2 text-sm text-white/70">Entradas − saídas de todos os meses juntos.</p>
            </div>
          </div>

          <Card padded={false} className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="bg-background text-xs uppercase tracking-wide text-muted">
                <tr><th className="px-4 py-2.5 text-left">Mês</th><th className="px-4 py-2.5 text-right">Entradas</th><th className="px-4 py-2.5 text-right">Sangrias</th><th className="px-4 py-2.5 text-right">Contas pagas</th><th className="px-4 py-2.5 text-right">Líquido</th></tr>
              </thead>
              <tbody className="divide-y divide-border">
                {[...dados.meses].reverse().map((m) => (
                  <tr key={m.mes}>
                    <td className="px-4 py-2.5 font-semibold text-ink">{nomeMes(m.mes)}</td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-right text-success">{formatarMoeda(m.entradas)}</td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-right text-danger">{m.sangrias ? `− ${formatarMoeda(m.sangrias)}` : "—"}</td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-right text-danger">{m.contasPagas ? `− ${formatarMoeda(m.contasPagas)}` : "—"}</td>
                    <td className={`whitespace-nowrap px-4 py-2.5 text-right font-semibold ${m.liquido < 0 ? "text-danger" : "text-ink"}`}>{formatarMoeda(m.liquido)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-background font-semibold">
                <tr>
                  <td className="px-4 py-2.5 text-ink">Total geral</td>
                  <td className="whitespace-nowrap px-4 py-2.5 text-right text-success">{formatarMoeda(dados.totais.entradas)}</td>
                  <td className="whitespace-nowrap px-4 py-2.5 text-right text-danger">− {formatarMoeda(dados.totais.sangrias)}</td>
                  <td className="whitespace-nowrap px-4 py-2.5 text-right text-danger">− {formatarMoeda(dados.totais.contasPagas)}</td>
                  <td className="whitespace-nowrap px-4 py-2.5 text-right text-ink">{formatarMoeda(dados.totais.liquido)}</td>
                </tr>
              </tfoot>
            </table>
          </Card>
        </>
      )}
    </section>
  );
}

import { prisma } from "../../config/database";
import { registrarLog } from "../../shared/registrarLog";
import { dataNaLoja, formatarDataCalendario, hojeCalendario } from "../../shared/datas";
import { ErroFuncionario } from "./funcionarios.service";

/**
 * Pagamentos extras do funcionário, fora do salário do sábado: caixinha, bônus, hora extra, 13º, férias...
 * Cada um vira uma conta em Contas a Pagar (categoria Funcionários), então entra no caixa e nos relatórios.
 */
export const TIPOS_EXTRA = {
  CAIXINHA: "Caixinha",
  BONUS: "Bônus / gratificação",
  HORA_EXTRA: "Hora extra",
  DECIMO_TERCEIRO: "13º salário",
  FERIAS: "Férias",
  RESCISAO: "Rescisão / acerto",
  OUTRO: "Outro",
} as const;
export type TipoExtra = keyof typeof TIPOS_EXTRA;

const r2 = (n: number) => Math.round(n * 100) / 100;

export interface NovoExtra {
  tipo: TipoExtra;
  valor: number;
  data: string; // dia do pagamento (AAAA-MM-DD)
  descricao?: string | null;
  pago: boolean;
  formaPagamento?: string | null;
}

export async function lancarExtra(funcionarioId: string, dados: NovoExtra, usuarioId: string) {
  const f = await prisma.funcionario.findUnique({ where: { id: funcionarioId } });
  if (!f) throw new ErroFuncionario("Funcionário não encontrado.");
  const dia = new Date(`${dados.data}T00:00:00Z`);
  const rotulo = TIPOS_EXTRA[dados.tipo];
  const conta = await prisma.contaPagar.create({
    data: {
      fornecedor: f.nome,
      descricao: `${rotulo}${dados.descricao ? ` — ${dados.descricao}` : ""}`,
      categoria: "Funcionários",
      valor: dados.valor,
      dataLancamento: hojeCalendario(),
      vencimento: dia,
      status: dados.pago ? "PAGO" : "PENDENTE",
      valorPago: dados.pago ? dados.valor : 0,
      dataPagamento: dados.pago ? new Date(`${dados.data}T15:00:00Z`) : null,
      formaPagamento: dados.pago ? dados.formaPagamento || "Pix" : null,
      funcionarioExtraId: f.id,
      tipoExtra: dados.tipo,
    },
  });
  await registrarLog({
    usuarioId,
    acao: "CRIOU_CONTA_PAGAR",
    entidade: "conta_pagar",
    entidadeId: conta.id,
    detalhes: `Lançou ${rotulo.toLowerCase()} para ${f.nome}: R$ ${dados.valor.toFixed(2)} em ${formatarDataCalendario(dia)}${dados.pago ? ` (já pago, ${dados.formaPagamento || "Pix"})` : " (a pagar)"}${dados.descricao ? ` — ${dados.descricao}` : ""}`,
  });
  return conta;
}

export async function listarExtras(funcionarioId: string) {
  const contas = await prisma.contaPagar.findMany({
    where: { funcionarioExtraId: funcionarioId, status: { not: "CANCELADO" } },
    orderBy: { vencimento: "desc" },
  });
  return contas.map((c) => ({
    id: c.id,
    tipo: (c.tipoExtra ?? "OUTRO") as TipoExtra,
    rotulo: TIPOS_EXTRA[(c.tipoExtra ?? "OUTRO") as TipoExtra] ?? "Outro",
    descricao: c.descricao,
    valor: Number(c.valor),
    data: c.vencimento,
    pago: c.status === "PAGO",
    valorPago: Number(c.valorPago),
    dataPagamento: c.dataPagamento,
    formaPagamento: c.formaPagamento,
  }));
}

export async function excluirExtra(contaId: string, usuarioId: string) {
  const conta = await prisma.contaPagar.findUnique({ where: { id: contaId } });
  if (!conta || !conta.funcionarioExtraId) throw new ErroFuncionario("Pagamento extra não encontrado.");
  await prisma.contaPagar.delete({ where: { id: contaId } });
  await registrarLog({
    usuarioId,
    acao: "EXCLUIU_CONTA_PAGAR",
    entidade: "conta_pagar",
    entidadeId: contaId,
    detalhes: `Excluiu ${conta.descricao} de ${conta.fornecedor}: R$ ${Number(conta.valor).toFixed(2)}${conta.status === "PAGO" ? " (estava pago)" : ""}`,
  });
}

// ───────────── 13º e férias proporcionais (valores de referência) ─────────────

const SEMANAS_POR_MES = 52 / 12; // ≈ 4,33

/** Meses "trabalhados" entre duas datas: conta o mês em que trabalhou 15 dias ou mais (regra do 13º/férias). */
function avos(inicio: Date, fim: Date) {
  if (fim < inicio) return 0;
  let meses = 0;
  let cursor = new Date(Date.UTC(inicio.getUTCFullYear(), inicio.getUTCMonth(), 1));
  while (cursor <= fim) {
    const ultimo = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, 0));
    const de = inicio > cursor ? inicio : cursor;
    const ate = fim < ultimo ? fim : ultimo;
    const dias = Math.round((ate.getTime() - de.getTime()) / 86_400_000) + 1;
    if (dias >= 15) meses += 1;
    cursor = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, 1));
  }
  return Math.min(meses, 12);
}

/**
 * Cálculo de referência (bruto, sem INSS/IRRF/FGTS):
 * - salário mensal = salário do sábado × 52 ÷ 12
 * - 13º do ano = salário mensal ÷ 12 × meses trabalhados no ano − 13º já lançado no ano
 * - férias do período atual = salário mensal ÷ 12 × meses do período aquisitivo, + 1/3
 * - férias vencidas = período de 12 meses completo sem férias lançadas depois dele
 */
export async function calcularDireitos(funcionarioId: string) {
  const f = await prisma.funcionario.findUnique({ where: { id: funcionarioId } });
  if (!f) throw new ErroFuncionario("Funcionário não encontrado.");
  const hoje = hojeCalendario();
  const admissao = f.dataAdmissao ?? f.inicioPagamentos;
  const semanal = Number(f.salario);
  const mensal = r2(semanal * SEMANAS_POR_MES);

  const extras = await prisma.contaPagar.findMany({
    where: { funcionarioExtraId: f.id, status: { not: "CANCELADO" }, tipoExtra: { in: ["DECIMO_TERCEIRO", "FERIAS"] } },
    select: { tipoExtra: true, valor: true, vencimento: true },
  });

  // 13º: do começo do ano (ou da admissão) até 20/12 do ano, ou hoje se já passou
  const ano = hoje.getUTCFullYear();
  const inicioAno = new Date(Date.UTC(ano, 0, 1));
  const fimAno = new Date(Date.UTC(ano, 11, 31));
  const meses13 = avos(admissao > inicioAno ? admissao : inicioAno, fimAno);
  const valor13 = r2((mensal / 12) * meses13);
  const pago13 = r2(extras.filter((e) => e.tipoExtra === "DECIMO_TERCEIRO" && e.vencimento.getUTCFullYear() === ano).reduce((t, e) => t + Number(e.valor), 0));

  // Férias: período aquisitivo atual (a cada aniversário da admissão)
  const anos = Math.max(0, Math.floor((hoje.getTime() - admissao.getTime()) / (365.25 * 86_400_000)));
  const inicioPeriodo = new Date(Date.UTC(admissao.getUTCFullYear() + anos, admissao.getUTCMonth(), admissao.getUTCDate()));
  const mesesFerias = avos(inicioPeriodo, hoje);
  const feriasProporcional = r2((mensal / 12) * mesesFerias);
  const umTerco = r2(feriasProporcional / 3);
  // Períodos completos (12 meses) sem férias lançadas depois do fim deles
  const vencidas: { de: string; ate: string; valor: number }[] = [];
  for (let k = 0; k < anos; k++) {
    const de = new Date(Date.UTC(admissao.getUTCFullYear() + k, admissao.getUTCMonth(), admissao.getUTCDate()));
    const ate = new Date(Date.UTC(admissao.getUTCFullYear() + k + 1, admissao.getUTCMonth(), admissao.getUTCDate() - 1));
    const limite = new Date(Date.UTC(admissao.getUTCFullYear() + k + 2, admissao.getUTCMonth(), admissao.getUTCDate()));
    const emDia = !!f.feriasEmDiaAte && ate < f.feriasEmDiaAte;
    const tirou = emDia || extras.some((e) => e.tipoExtra === "FERIAS" && e.vencimento > ate && e.vencimento < limite);
    if (!tirou) vencidas.push({ de: dataNaLoja(new Date(de.getTime() + 12 * 3600_000)), ate: dataNaLoja(new Date(ate.getTime() + 12 * 3600_000)), valor: r2(mensal + mensal / 3) });
  }

  return {
    funcionario: { id: f.id, nome: f.nome, registrado: f.registrado },
    admissao: admissao.toISOString().slice(0, 10),
    admissaoInformada: !!f.dataAdmissao,
    feriasEmDiaAte: f.feriasEmDiaAte ? f.feriasEmDiaAte.toISOString().slice(0, 10) : null,
    salarioSemanal: semanal,
    salarioMensal: mensal,
    decimoTerceiro: { ano, meses: meses13, valor: valor13, jaLancado: pago13, falta: r2(Math.max(valor13 - pago13, 0)), primeiraParcela: r2(valor13 / 2) },
    ferias: {
      periodoDe: inicioPeriodo.toISOString().slice(0, 10),
      meses: mesesFerias,
      proporcional: feriasProporcional,
      umTerco,
      total: r2(feriasProporcional + umTerco),
      cheia: r2(mensal + mensal / 3),
      vencidas,
    },
  };
}

/** Marca que o funcionário já tirou as férias até a data (os períodos que terminaram antes saem dos pendentes). */
export async function marcarFeriasEmDia(funcionarioId: string, ate: string, usuarioId: string) {
  const f = await prisma.funcionario.findUnique({ where: { id: funcionarioId } });
  if (!f) throw new ErroFuncionario("Funcionário não encontrado.");
  const dia = new Date(`${ate}T00:00:00Z`);
  await prisma.funcionario.update({ where: { id: funcionarioId }, data: { feriasEmDiaAte: dia } });
  await registrarLog({ usuarioId, acao: "ALTEROU_FUNCIONARIO", entidade: "funcionario", entidadeId: funcionarioId, detalhes: `Marcou as férias de ${f.nome} como tiradas até ${formatarDataCalendario(dia)}` });
}

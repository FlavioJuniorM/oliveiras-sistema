import { randomUUID } from "node:crypto";
import { prisma } from "../../config/database";
import { registrarLog } from "../../shared/registrarLog";
import { formatarDataCalendario, hojeCalendario } from "../../shared/datas";
import { ErroFuncionario, gerarSalariosDeSabado, recalcularSalarioDoSabado, sabadoAPartirDe } from "./funcionarios.service";
import { garantirMesAberto, mesDaData, mesesFechados, mesesReabertos, statusDoMes } from "./travaMes";

export type TipoDesconto = "ADIANTAMENTO" | "VALE" | "CARNE" | "OUTRO";

export const ROTULO_DESCONTO: Record<TipoDesconto, string> = {
  ADIANTAMENTO: "Adiantamento",
  VALE: "Vale",
  CARNE: "Carne / produtos",
  OUTRO: "Outro desconto",
};

const DIA_MS = 24 * 60 * 60 * 1000;
const centavos = (n: number) => Math.round(n * 100);
const reais = (c: number) => c / 100;
const dm = (d: Date) => formatarDataCalendario(d).slice(0, 5);

/** Salário de sábado que ainda pode receber desconto: não pago e sem pagamento parcial. */
const contaAberta = { status: { in: ["PENDENTE" as const, "VENCIDO" as const] }, valorPago: 0 };

/** Quantos sábados para trás ainda dá para mexer (lançar desconto e acertar a semana). */
export const SABADOS_ANTERIORES_EDITAVEIS = 3;

/**
 * Sábados que ainda dá para mexer: os três sábados anteriores e daqui para frente.
 * (A semana vira no domingo; os sábados anteriores continuam editáveis para acertos.)
 */
export function primeiroSabadoEditavel() {
  return new Date(sabadoAPartirDe(hojeCalendario()).getTime() - SABADOS_ANTERIORES_EDITAVEIS * 7 * DIA_MS);
}

async function contaDaSemanaEditavel(contaId: string) {
  const conta = await prisma.contaPagar.findUnique({ where: { id: contaId }, include: { funcionario: true } });
  if (!conta || !conta.funcionarioId || !conta.funcionario) throw new ErroFuncionario("Pagamento não encontrado.");
  await garantirMesAberto(conta.funcionarioId, conta.vencimento);
  if (conta.vencimento < primeiroSabadoEditavel() && (await statusDoMes(conta.funcionarioId, mesDaData(conta.vencimento))) !== "REABERTO") {
    throw new ErroFuncionario("Só dá para alterar a semana atual e as três anteriores. Para uma semana mais antiga, destrave o mês no histórico de pagamentos.");
  }
  return conta as typeof conta & { funcionario: NonNullable<typeof conta.funcionario> };
}

export interface NovoDesconto {
  tipo: TipoDesconto;
  data: Date;
  valor: number;
  descricao?: string | null;
  /** Sábado escolhido para descontar (uma das três semanas anteriores ou a atual). Sem ele, o sistema escolhe. */
  sabado?: Date | null;
}

/**
 * Lança o desconto no próximo sábado que ainda não passou e não foi pago.
 * Se o valor passar do salário daquele sábado, o resto vai para o(s) sábado(s) seguinte(s).
 */
export async function lancarDesconto(funcionarioId: string, dados: NovoDesconto, usuarioId: string) {
  const funcionario = await prisma.funcionario.findUnique({ where: { id: funcionarioId } });
  if (!funcionario) throw new ErroFuncionario("Funcionário não encontrado.");
  if (funcionario.status !== "ATIVO") throw new ErroFuncionario("Este funcionário está desligado. Reative-o para lançar descontos.");

  const hoje = hojeCalendario();
  if (dados.data.getTime() > hoje.getTime() + 7 * DIA_MS) throw new ErroFuncionario("A data do desconto não pode ser tão no futuro.");

  await gerarSalariosDeSabado();

  // Sábado a partir do dia em que pegou, mas nunca um sábado que já passou
  // Sábado da semana em que pegou, mas nunca antes do primeiro sábado editável (semanas mais antigas já fecharam).
  // Se aquele sábado já foi pago, vai para o próximo em aberto.
  const inicioDesconto = sabadoAPartirDe(dados.data);
  const limite = primeiroSabadoEditavel();
  let primeiroSabado = inicioDesconto > limite ? inicioDesconto : limite;
  if (dados.sabado) {
    if (dados.sabado.getUTCDay() !== 6) throw new ErroFuncionario("Escolha um sábado.");
    if (dados.sabado < limite && (await statusDoMes(funcionarioId, mesDaData(dados.sabado))) !== "REABERTO") {
      throw new ErroFuncionario("Só dá para descontar nas três semanas anteriores ou nas próximas. Para uma semana mais antiga, destrave o mês no histórico de pagamentos.");
    }
    await garantirMesAberto(funcionarioId, dados.sabado);
    primeiroSabado = dados.sabado;
  }

  const grupoId = randomUUID();
  const partes: { sabado: Date; valor: number }[] = [];

  await prisma.$transaction(async (tx) => {
    const fechados = await mesesFechados(funcionarioId, tx);
    const reabertos = await mesesReabertos(funcionarioId, tx);
    // Só semanas que ainda dá para mexer: fora de mês fechado e dentro dos três sábados (ou num mês destravado)
    const contas = (
      await tx.contaPagar.findMany({
        where: { funcionarioId, vencimento: { gte: primeiroSabado }, ...contaAberta },
        orderBy: { vencimento: "asc" },
      })
    ).filter((c) => !fechados.has(mesDaData(c.vencimento)) && (c.vencimento >= limite || reabertos.has(mesDaData(c.vencimento))));
    let restante = centavos(dados.valor);
    for (const conta of contas) {
      if (restante <= 0) break;
      const disponivel = centavos(Number(conta.valor));
      if (disponivel <= 0) continue;
      const parte = Math.min(disponivel, restante);
      partes.push({ sabado: conta.vencimento, valor: reais(parte) });
      await tx.descontoFuncionario.create({
        data: {
          funcionarioId,
          contaPagarId: conta.id,
          grupoId,
          tipo: dados.tipo,
          data: dados.data,
          valor: reais(parte),
          descricao: dados.descricao ?? null,
          criadoPorId: usuarioId,
        },
      });
      await recalcularSalarioDoSabado(tx, conta.id);
      restante -= parte;
    }
    if (restante > 0) {
      throw new ErroFuncionario(
        partes.length === 0
          ? "Não há salário de sábado em aberto para descontar. Confira em Contas a Pagar."
          : `O desconto passa dos salários dos próximos ${partes.length} sábado(s). Lance um valor menor.`
      );
    }
  });

  await registrarLog({
    usuarioId,
    acao: "LANCOU_DESCONTO_FUNCIONARIO",
    entidade: "funcionario",
    entidadeId: funcionarioId,
    detalhes: `${ROTULO_DESCONTO[dados.tipo]} de R$ ${dados.valor.toFixed(2)} para ${funcionario.nome} (pegou em ${formatarDataCalendario(dados.data)}) — descontado em ${partes.map((p) => `sáb ${dm(p.sabado)} R$ ${p.valor.toFixed(2)}`).join(", ")}${dados.descricao ? ` — ${dados.descricao}` : ""}`,
  });

  return { grupoId, partes };
}

/** Exclui o desconto (todas as partes). Só se os sábados dele ainda não foram pagos. */
export async function excluirDesconto(descontoId: string, usuarioId: string) {
  const desconto = await prisma.descontoFuncionario.findUnique({ where: { id: descontoId }, include: { funcionario: true } });
  if (!desconto) throw new ErroFuncionario("Desconto não encontrado.");
  const partes = await prisma.descontoFuncionario.findMany({ where: { grupoId: desconto.grupoId }, include: { contaPagar: true } });
  const jaPago = partes.some((p) => p.contaPagar && (p.contaPagar.status === "PAGO" || Number(p.contaPagar.valorPago) > 0) && Number(p.contaPagar.valor) > 0);
  if (jaPago) throw new ErroFuncionario("Este desconto já entrou num sábado pago. Para corrigir, ajuste o pagamento em Contas a Pagar.");
  for (const p of partes) if (p.contaPagar) await garantirMesAberto(desconto.funcionarioId, p.contaPagar.vencimento);

  const contas = [...new Set(partes.map((p) => p.contaPagarId).filter((id): id is string => !!id))];
  await prisma.$transaction(async (tx) => {
    await tx.descontoFuncionario.deleteMany({ where: { grupoId: desconto.grupoId } });
    for (const id of contas) {
      // Volta a ficar "a pagar" se o desconto tinha zerado o salário
      await tx.contaPagar.updateMany({ where: { id, status: "PAGO", valorPago: 0 }, data: { status: "PENDENTE", observacoes: null } });
      await recalcularSalarioDoSabado(tx, id);
    }
  });

  const total = partes.reduce((t, p) => t + Number(p.valor), 0);
  await registrarLog({
    usuarioId,
    acao: "EXCLUIU_DESCONTO_FUNCIONARIO",
    entidade: "funcionario",
    entidadeId: desconto.funcionarioId,
    detalhes: `Excluiu ${ROTULO_DESCONTO[desconto.tipo]} de R$ ${total.toFixed(2)} de ${desconto.funcionario.nome} (pegou em ${formatarDataCalendario(desconto.data)})`,
  });
}

export function formatarDesconto(d: { id: string; grupoId: string; tipo: TipoDesconto; data: Date; valor: unknown; descricao: string | null; contaPagar?: { id: string; vencimento: Date; status: string; valorPago: unknown } | null }) {
  return {
    id: d.id,
    grupoId: d.grupoId,
    tipo: d.tipo,
    rotulo: ROTULO_DESCONTO[d.tipo],
    data: d.data,
    valor: Number(d.valor),
    descricao: d.descricao,
    sabado: d.contaPagar?.vencimento ?? null,
    sabadoPago: d.contaPagar ? d.contaPagar.status === "PAGO" || Number(d.contaPagar.valorPago) > 0 : false,
  };
}

type DescontoFormatado = ReturnType<typeof formatarDesconto>;

/**
 * Quando o desconto passou do salário, ele foi dividido entre sábados seguidos.
 * Marca cada parte: "pendente da semana anterior" (vem de um sábado antes) e "continua no sábado X".
 */
async function marcarPendencias<T extends DescontoFormatado & { sabado: Date | null }>(descontos: T[]) {
  const grupos = [...new Set(descontos.map((d) => d.grupoId))];
  if (grupos.length === 0) return descontos.map((d) => ({ ...d, vemDe: null, continuaEm: [] as { sabado: Date; valor: number }[] }));
  const todas = await prisma.descontoFuncionario.findMany({
    where: { grupoId: { in: grupos } },
    select: { grupoId: true, valor: true, contaPagar: { select: { vencimento: true } } },
  });
  const porGrupo = new Map<string, { sabado: Date; valor: number }[]>();
  for (const t of todas) {
    if (!t.contaPagar) continue;
    porGrupo.set(t.grupoId, [...(porGrupo.get(t.grupoId) ?? []), { sabado: t.contaPagar.vencimento, valor: Number(t.valor) }]);
  }
  return descontos.map((d) => {
    const partes = (porGrupo.get(d.grupoId) ?? []).sort((a, b) => a.sabado.getTime() - b.sabado.getTime());
    const meu = d.sabado?.getTime() ?? 0;
    const antes = partes.filter((p) => p.sabado.getTime() < meu);
    const depois = partes.filter((p) => p.sabado.getTime() > meu);
    return {
      ...d,
      // Parte que sobrou de um sábado anterior (o salário daquela semana não deu)
      vemDe: antes.length ? { sabado: antes[0].sabado, total: Math.round(partes.reduce((t, p) => t + p.valor, 0) * 100) / 100 } : null,
      // O restante deste desconto vai ser descontado nesses sábados
      continuaEm: depois,
    };
  });
}

/** Descontos do funcionário (mais recentes primeiro). */
export async function listarDescontos(funcionarioId: string) {
  const descontos = await prisma.descontoFuncionario.findMany({
    where: { funcionarioId },
    orderBy: [{ data: "desc" }, { criadoEm: "desc" }],
    take: 200,
    include: { contaPagar: { select: { id: true, vencimento: true, status: true, valorPago: true } } },
  });
  return descontos.map(formatarDesconto);
}

/**
 * Folha de pagamento de um sábado: salário cheio, descontos e valor a receber de cada funcionário.
 * Sem funcionarioId: todos que têm salário naquele sábado.
 */
export async function folhaDoSabado(sabado: Date, funcionarioId?: string) {
  if (sabado.getUTCDay() !== 6) throw new ErroFuncionario("Escolha um sábado.");
  await gerarSalariosDeSabado();
  const contas = await prisma.contaPagar.findMany({
    where: { vencimento: sabado, funcionarioId: funcionarioId ?? { not: null }, status: { not: "CANCELADO" } },
    include: {
      funcionario: true,
      descontos: { orderBy: [{ data: "asc" }, { criadoEm: "asc" }] },
    },
    orderBy: { fornecedor: "asc" },
  });
  const inicioSemana = new Date(sabado.getTime() - 6 * DIA_MS);
  const folhas = contas
    .filter((c) => c.funcionario)
    .map((c) => {
      const f = c.funcionario!;
      const bruto = Number(c.salarioBruto ?? c.valor);
      const descontos = c.descontos.map((d) => ({ ...formatarDesconto(d), sabado: c.vencimento as Date | null }));
      const totalDescontos = descontos.reduce((t, d) => t + d.valor, 0);
      return {
        contaId: c.id,
        sabado: c.vencimento,
        inicioSemana,
        funcionario: {
          id: f.id,
          nome: f.nome,
          funcao: f.funcao,
          cpf: f.cpf,
          rg: f.rg,
          registrado: f.registrado,
          dataAdmissao: f.dataAdmissao,
          chavePix: f.chavePix,
        },
        salarioBruto: bruto,
        descontos,
        totalDescontos: Math.round(totalDescontos * 100) / 100,
        liquido: Number(c.valor),
        status: c.status,
        valorPago: Number(c.valorPago),
        dataPagamento: c.dataPagamento,
        formaPagamento: c.formaPagamento,
        // Descontos levaram o salário todo: não há nada a pagar (não é "pago")
        todoDescontado: Number(c.valor) === 0 && Number(c.valorPago) === 0 && bruto > 0,
      };
    });
  const pendencias = await marcarPendencias(folhas.flatMap((f) => f.descontos));
  const porId = new Map(pendencias.map((d) => [d.id, d]));
  return folhas.map((f) => ({ ...f, descontos: f.descontos.map((d) => porId.get(d.id) ?? { ...d, vemDe: null, continuaEm: [] }) }));
}

/** Histórico de pagamentos (todos os sábados) do funcionário, com descontos e recibos anexados. */
export async function historicoDoFuncionario(funcionarioId: string) {
  await gerarSalariosDeSabado();
  const funcionario = await prisma.funcionario.findUnique({ where: { id: funcionarioId } });
  if (!funcionario) throw new ErroFuncionario("Funcionário não encontrado.");
  // Só semanas que já passaram e a semana atual: a semana vira no domingo
  // (o sábado é o dia do pagamento; no domingo já conta a semana seguinte)
  const sabadoAtual = sabadoAPartirDe(hojeCalendario());
  const contas = await prisma.contaPagar.findMany({
    where: { funcionarioId, status: { not: "CANCELADO" }, vencimento: { lte: sabadoAtual } },
    orderBy: { vencimento: "desc" },
    include: {
      descontos: { orderBy: [{ data: "asc" }, { criadoEm: "asc" }] },
      anexos: { orderBy: { criadoEm: "asc" }, select: { id: true, tipo: true, nome: true, tipoMime: true, tamanho: true, criadoEm: true } },
    },
  });
  const hoje = hojeCalendario();
  const limiteEdicao = primeiroSabadoEditavel();
  // Fechamentos do mês (recibo mensal, fechado / destravado)
  const fechamentos = await prisma.fechamentoMes.findMany({
    where: { funcionarioId },
    orderBy: { mes: "desc" },
    include: { anexos: { orderBy: { criadoEm: "asc" }, select: { id: true, nome: true, tipoMime: true, tamanho: true, criadoEm: true, totalNoEnvio: true } } },
  });
  const fechamentoPorMes = new Map(fechamentos.map((f) => [f.mes, f]));
  const pagamentos = contas.map((c) => {
    const pago = c.status === "PAGO";
    return {
      contaId: c.id,
      sabado: c.vencimento,
      salarioBruto: Number(c.salarioBruto ?? c.valor),
      totalDescontos: c.descontos.reduce((t, d) => t + Number(d.valor), 0),
      liquido: Number(c.valor),
      valorPago: Number(c.valorPago),
      status: pago ? "PAGO" : c.vencimento < hoje ? "VENCIDO" : c.status,
      todoDescontado: Number(c.valor) === 0 && Number(c.valorPago) === 0 && Number(c.salarioBruto ?? 0) > 0,
      dataPagamento: c.dataPagamento,
      formaPagamento: c.formaPagamento,
      descontos: c.descontos.map((d) => ({ ...formatarDesconto(d), sabado: c.vencimento as Date | null })),
      anexos: c.anexos,
      mes: mesDaData(c.vencimento),
      mesFechado: fechamentoPorMes.get(mesDaData(c.vencimento))?.status === "FECHADO",
      editavel:
        fechamentoPorMes.get(mesDaData(c.vencimento))?.status !== "FECHADO" &&
        (c.vencimento >= limiteEdicao || fechamentoPorMes.get(mesDaData(c.vencimento))?.status === "REABERTO"),
    };
  });
  const pendencias = await marcarPendencias(pagamentos.flatMap((p) => p.descontos));
  const porId = new Map(pendencias.map((d) => [d.id, d]));
  for (const p of pagamentos) (p as { descontos: unknown[] }).descontos = p.descontos.map((d) => porId.get(d.id) ?? { ...d, vemDe: null, continuaEm: [] });
  const pagos = pagamentos.filter((p) => p.status === "PAGO");
  // Semana coberta pelo recibo do mês (assinado e anexado) não conta como "sem recibo"
  const mesComRecibo = (mes: string) => (fechamentoPorMes.get(mes)?.anexos.length ?? 0) > 0;
  return {
    funcionario: { id: funcionario.id, nome: funcionario.nome, funcao: funcionario.funcao, salario: Number(funcionario.salario), registrado: funcionario.registrado },
    resumo: {
      totalRecebido: pagos.reduce((t, p) => t + p.valorPago, 0),
      totalDescontado: pagos.reduce((t, p) => t + p.totalDescontos, 0),
      semanasPagas: pagos.length,
      semRecibo: pagos.filter((p) => !p.todoDescontado && !p.anexos.some((a) => a.tipo === "RECIBO_ASSINADO") && !mesComRecibo(p.mes)).length,
    },
    pagamentos,
    meses: resumirMeses(pagamentos, fechamentoPorMes, limiteEdicao, sabadoAtual),
  };
}

// ───────────── Acertos da semana (semana atual e a passada) ─────────────

/** Muda o salário cheio daquela semana (ex.: trabalhou só alguns dias, ganhou extra). */
export async function alterarSalarioDaSemana(contaId: string, salarioBruto: number, usuarioId: string) {
  const conta = await contaDaSemanaEditavel(contaId);
  if (conta.status === "PAGO" && Number(conta.valorPago) > 0) {
    throw new ErroFuncionario("Esta semana já está paga. Desfaça o pagamento antes de alterar o valor.");
  }
  const anterior = Number(conta.salarioBruto ?? conta.valor);
  await prisma.$transaction(async (tx) => {
    await tx.contaPagar.update({ where: { id: contaId }, data: { salarioBruto, status: "PENDENTE", observacoes: null } });
    await recalcularSalarioDoSabado(tx, contaId);
  });
  await registrarLog({
    usuarioId,
    acao: "ALTEROU_SALARIO_SEMANA",
    entidade: "funcionario",
    entidadeId: conta.funcionarioId!,
    detalhes: `Salário de ${conta.funcionario.nome} no sábado ${formatarDataCalendario(conta.vencimento)}: R$ ${anterior.toFixed(2)} → R$ ${salarioBruto.toFixed(2)}`,
  });
}

/** Marca que o funcionário recebeu o valor da semana. */
export async function marcarSemanaComoPaga(contaId: string, formaPagamento: string, dataPagamento: Date, usuarioId: string) {
  const conta = await contaDaSemanaEditavel(contaId);
  const valor = Number(conta.valor);
  await prisma.contaPagar.update({
    where: { id: contaId },
    data: { status: "PAGO", valorPago: valor, dataPagamento, formaPagamento },
  });
  await registrarLog({
    usuarioId,
    acao: "PAGOU_CONTA_PAGAR",
    entidade: "conta_pagar",
    entidadeId: contaId,
    detalhes: `Salário de ${conta.funcionario.nome} do sábado ${formatarDataCalendario(conta.vencimento)} marcado como recebido: R$ ${valor.toFixed(2)} (${formaPagamento}) em ${formatarDataCalendario(dataPagamento)}`,
  });
}

/** Desfaz o pagamento (ele ainda não recebeu). */
export async function desfazerPagamentoDaSemana(contaId: string, usuarioId: string) {
  const conta = await contaDaSemanaEditavel(contaId);
  await prisma.$transaction(async (tx) => {
    await tx.contaPagar.update({
      where: { id: contaId },
      data: { status: "PENDENTE", valorPago: 0, dataPagamento: null, formaPagamento: null, observacoes: null },
    });
    await recalcularSalarioDoSabado(tx, contaId);
  });
  await registrarLog({
    usuarioId,
    acao: "DESFEZ_PAGAMENTO_SALARIO",
    entidade: "conta_pagar",
    entidadeId: contaId,
    detalhes: `Desfez o pagamento do salário de ${conta.funcionario.nome} do sábado ${formatarDataCalendario(conta.vencimento)} (tinha R$ ${Number(conta.valorPago).toFixed(2)})`,
  });
}

// ───────────── Situação de cada mês (fechamento mensal) ─────────────

type FechamentoComAnexos = {
  mes: string;
  status: "ABERTO" | "FECHADO" | "REABERTO";
  totalLiquido: unknown;
  fechadoEm: Date | null;
  reabertoEm: Date | null;
  motivoReabertura: string | null;
  anexos: { id: string; nome: string; tipoMime: string; tamanho: number; criadoEm: Date; totalNoEnvio: unknown }[];
};

/** Semana já resolvida: paga ou com o salário todo descontado. */
export const semanaQuitada = (p: { status: string; todoDescontado: boolean; liquido: number }) => p.status === "PAGO" || p.todoDescontado || p.liquido === 0;

/**
 * Situação de cada mês:
 * FECHADO (travado) · PENDENTE_RECIBO (tudo pago, falta o recibo do mês assinado) ·
 * PRONTO (tudo pago e com recibo: falta só fechar) · ABERTO (tem semana a pagar) · REABERTO (destravado).
 */
export function resumirMeses(
  pagamentos: { mes: string; sabado: Date; status: string; todoDescontado: boolean; liquido: number }[],
  fechamentoPorMes: Map<string, FechamentoComAnexos>,
  limiteEdicao: Date,
  sabadoAtual: Date
) {
  const meses = [...new Set(pagamentos.map((p) => p.mes))].sort().reverse();
  return meses.map((mes) => {
    const semanas = pagamentos.filter((p) => p.mes === mes);
    const f = fechamentoPorMes.get(mes);
    const totalLiquido = Math.round(semanas.reduce((t, p) => t + p.liquido, 0) * 100) / 100;
    // Mês que ainda tem sábado pela frente não está todo pago
    const tudoPago = ultimoSabadoDoMes(mes) <= sabadoAtual && semanas.every(semanaQuitada);
    const reciboValido = (f?.anexos ?? []).some((a) => Math.abs(Number(a.totalNoEnvio) - totalLiquido) < 0.005);
    const status = f?.status ?? "ABERTO";
    const situacao =
      status === "FECHADO" ? "FECHADO" : !tudoPago ? (status === "REABERTO" ? "REABERTO" : "ABERTO") : reciboValido ? "PRONTO" : "PENDENTE_RECIBO";
    return {
      mes,
      status,
      situacao,
      tudoPago,
      reciboValido,
      totalLiquido,
      // Tem semana mais antiga que os três sábados: só dá para mexer destravando
      temSemanaAntiga: semanas.some((p) => p.sabado < limiteEdicao),
      fechadoEm: f?.fechadoEm ?? null,
      totalFechado: f?.totalLiquido != null ? Number(f.totalLiquido) : null,
      reabertoEm: f?.reabertoEm ?? null,
      motivoReabertura: f?.motivoReabertura ?? null,
      recibos: (f?.anexos ?? []).map((a) => ({ ...a, totalNoEnvio: Number(a.totalNoEnvio), valeParaOTotal: Math.abs(Number(a.totalNoEnvio) - totalLiquido) < 0.005 })),
    };
  });
}

/** Último sábado do mês (AAAA-MM), data de calendário UTC. */
export function ultimoSabadoDoMes(mes: string) {
  const ultimoDia = new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)), 0));
  return new Date(ultimoDia.getTime() - ((ultimoDia.getUTCDay() + 1) % 7) * DIA_MS);
}

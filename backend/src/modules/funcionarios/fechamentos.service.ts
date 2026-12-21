import { prisma } from "../../config/database";
import { registrarLog } from "../../shared/registrarLog";
import { formatarDataCalendario, hojeCalendario } from "../../shared/datas";
import { ErroFuncionario, gerarSalariosDeSabado, sabadoAPartirDe } from "./funcionarios.service";
import { formatarDesconto, primeiroSabadoEditavel, semanaQuitada, ultimoSabadoDoMes } from "./descontos.service";
import { nomeDoMes } from "./travaMes";

/**
 * Fechamento mensal dos pagamentos de cada funcionário.
 * - Recibo do mês: todas as semanas do mês (pelo sábado do pagamento) num recibo só, para assinar.
 * - O mês fica pendente até alguém anexar a foto do recibo do mês assinado.
 * - Fechar: todas as semanas pagas + recibo assinado com o total atual. Fechado = travado.
 * - Destravar: libera o mês (inclusive semanas mais antigas que os três sábados) para corrigir.
 */

const DIA_MS = 24 * 60 * 60 * 1000;

export function validarMes(mes: string) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) throw new ErroFuncionario("Mês inválido.");
  return mes;
}

function limitesDoMes(mes: string) {
  const inicio = new Date(`${mes}-01T00:00:00Z`);
  const fim = new Date(Date.UTC(inicio.getUTCFullYear(), inicio.getUTCMonth() + 1, 0));
  return { inicio, fim };
}

/** Semanas (salários de sábado) do mês, com descontos. */
async function contasDoMes(mes: string, funcionarioId?: string) {
  const { inicio, fim } = limitesDoMes(mes);
  return prisma.contaPagar.findMany({
    where: { funcionarioId: funcionarioId ?? { not: null }, vencimento: { gte: inicio, lte: fim }, status: { not: "CANCELADO" } },
    include: { funcionario: true, descontos: { orderBy: [{ data: "asc" }, { criadoEm: "asc" }] } },
    orderBy: [{ fornecedor: "asc" }, { vencimento: "asc" }],
  });
}

type ContaDoMes = Awaited<ReturnType<typeof contasDoMes>>[number];

function semana(c: ContaDoMes) {
  const bruto = Number(c.salarioBruto ?? c.valor);
  const liquido = Number(c.valor);
  const todoDescontado = liquido === 0 && Number(c.valorPago) === 0 && bruto > 0;
  return {
    contaId: c.id,
    sabado: c.vencimento,
    inicioSemana: new Date(c.vencimento.getTime() - 6 * DIA_MS),
    salarioBruto: bruto,
    descontos: c.descontos.map((d) => formatarDesconto(d)),
    totalDescontos: Math.round(c.descontos.reduce((t, d) => t + Number(d.valor), 0) * 100) / 100,
    liquido,
    status: c.status as string,
    valorPago: Number(c.valorPago),
    dataPagamento: c.dataPagamento,
    formaPagamento: c.formaPagamento,
    todoDescontado,
  };
}

const arred = (n: number) => Math.round(n * 100) / 100;

/**
 * Recibo do mês de cada funcionário (ou de um só): semanas, totais e situação do fechamento.
 */
export async function reciboDoMes(mes: string, funcionarioId?: string) {
  validarMes(mes);
  await gerarSalariosDeSabado();
  const contas = await contasDoMes(mes, funcionarioId);
  const porFuncionario = new Map<string, ContaDoMes[]>();
  for (const c of contas) if (c.funcionario) porFuncionario.set(c.funcionarioId!, [...(porFuncionario.get(c.funcionarioId!) ?? []), c]);

  const ids = [...porFuncionario.keys()];
  const fechamentos = await prisma.fechamentoMes.findMany({
    where: { mes, funcionarioId: { in: ids } },
    include: { anexos: { orderBy: { criadoEm: "asc" }, select: { id: true, nome: true, tipoMime: true, tamanho: true, criadoEm: true, totalNoEnvio: true } } },
  });
  const fechamentoDe = new Map(fechamentos.map((f) => [f.funcionarioId, f]));
  const sabadoAtual = sabadoAPartirDe(hojeCalendario());
  const mesTerminou = ultimoSabadoDoMes(mes) <= sabadoAtual;

  return ids.map((id) => {
    const lista = porFuncionario.get(id)!;
    const f = lista[0].funcionario!;
    const semanas = lista.map(semana);
    const totalBruto = arred(semanas.reduce((t, s) => t + s.salarioBruto, 0));
    const totalDescontos = arred(semanas.reduce((t, s) => t + s.totalDescontos, 0));
    const totalLiquido = arred(semanas.reduce((t, s) => t + s.liquido, 0));
    const totalPago = arred(semanas.reduce((t, s) => t + (s.status === "PAGO" ? s.valorPago : 0), 0));
    const fech = fechamentoDe.get(id);
    const tudoPago = mesTerminou && semanas.every(semanaQuitada);
    const recibos = (fech?.anexos ?? []).map((a) => ({ ...a, totalNoEnvio: Number(a.totalNoEnvio), valeParaOTotal: Math.abs(Number(a.totalNoEnvio) - totalLiquido) < 0.005 }));
    const reciboValido = recibos.some((r) => r.valeParaOTotal);
    const status = fech?.status ?? "ABERTO";
    return {
      mes,
      funcionario: { id: f.id, nome: f.nome, funcao: f.funcao, cpf: f.cpf, rg: f.rg, registrado: f.registrado, dataAdmissao: f.dataAdmissao, chavePix: f.chavePix },
      semanas,
      totalBruto,
      totalDescontos,
      totalLiquido,
      totalPago,
      tudoPago,
      status,
      situacao: status === "FECHADO" ? "FECHADO" : !tudoPago ? (status === "REABERTO" ? "REABERTO" : "ABERTO") : reciboValido ? "PRONTO" : "PENDENTE_RECIBO",
      reciboValido,
      recibos,
      fechadoEm: fech?.fechadoEm ?? null,
      reabertoEm: fech?.reabertoEm ?? null,
      motivoReabertura: fech?.motivoReabertura ?? null,
    };
  });
}

async function funcionarioOuErro(funcionarioId: string) {
  const f = await prisma.funcionario.findUnique({ where: { id: funcionarioId } });
  if (!f) throw new ErroFuncionario("Funcionário não encontrado.");
  return f;
}

async function resumoDoMes(funcionarioId: string, mes: string) {
  const [r] = await reciboDoMes(mes, funcionarioId);
  if (!r) throw new ErroFuncionario(`Não há salário lançado em ${nomeDoMes(mes)} para este funcionário.`);
  return r;
}

/** Guarda a foto (ou PDF) do recibo do mês assinado. O mês não pode estar fechado. */
export async function anexarReciboMensal(
  funcionarioId: string,
  mes: string,
  arquivo: { dados: Buffer; nome: string; tipoMime: string },
  usuarioId: string
) {
  validarMes(mes);
  const funcionario = await funcionarioOuErro(funcionarioId);
  const resumo = await resumoDoMes(funcionarioId, mes);
  if (resumo.status === "FECHADO") throw new ErroFuncionario(`O mês de ${nomeDoMes(mes)} está fechado. Destrave o mês para trocar o recibo.`);

  const fechamento = await prisma.fechamentoMes.upsert({
    where: { funcionarioId_mes: { funcionarioId, mes } },
    create: { funcionarioId, mes, status: "ABERTO" },
    update: {},
  });
  const anexo = await prisma.anexoFechamento.create({
    data: {
      fechamentoId: fechamento.id,
      nome: arquivo.nome,
      tipoMime: arquivo.tipoMime,
      tamanho: arquivo.dados.length,
      dados: arquivo.dados,
      totalNoEnvio: resumo.totalLiquido,
      criadoPorId: usuarioId,
    },
    select: { id: true, nome: true, tipoMime: true, tamanho: true, criadoEm: true, totalNoEnvio: true },
  });
  await registrarLog({
    usuarioId,
    acao: "ANEXOU_RECIBO_MENSAL",
    entidade: "funcionario",
    entidadeId: funcionarioId,
    detalhes: `Anexou o recibo do mês de ${nomeDoMes(mes)} assinado por ${funcionario.nome} (${arquivo.nome}) — total do mês R$ ${resumo.totalLiquido.toFixed(2)}`,
  });
  return { ...anexo, totalNoEnvio: Number(anexo.totalNoEnvio) };
}

export async function arquivoReciboMensal(anexoId: string) {
  return prisma.anexoFechamento.findUnique({ where: { id: anexoId } });
}

/** Exclui um recibo do mês anexado (só com o mês aberto ou destravado). */
export async function excluirReciboMensal(anexoId: string, usuarioId: string) {
  const anexo = await prisma.anexoFechamento.findUnique({
    where: { id: anexoId },
    select: { id: true, nome: true, fechamento: { select: { mes: true, status: true, funcionarioId: true, funcionario: { select: { nome: true } } } } },
  });
  if (!anexo) throw new ErroFuncionario("Arquivo não encontrado.");
  if (anexo.fechamento.status === "FECHADO") throw new ErroFuncionario(`O mês de ${nomeDoMes(anexo.fechamento.mes)} está fechado. Destrave o mês para excluir o recibo.`);
  await prisma.anexoFechamento.delete({ where: { id: anexo.id } });
  await registrarLog({
    usuarioId,
    acao: "EXCLUIU_RECIBO_MENSAL",
    entidade: "funcionario",
    entidadeId: anexo.fechamento.funcionarioId,
    detalhes: `Excluiu o recibo do mês de ${nomeDoMes(anexo.fechamento.mes)} de ${anexo.fechamento.funcionario.nome} (${anexo.nome})`,
  });
}

/** Fecha (trava) o mês: todas as semanas pagas e o recibo do mês assinado anexado com o total atual. */
export async function fecharMes(funcionarioId: string, mes: string, usuarioId: string) {
  validarMes(mes);
  const funcionario = await funcionarioOuErro(funcionarioId);
  const resumo = await resumoDoMes(funcionarioId, mes);
  if (resumo.status === "FECHADO") throw new ErroFuncionario(`O mês de ${nomeDoMes(mes)} já está fechado.`);
  if (!resumo.tudoPago) {
    const abertas = resumo.semanas.filter((s) => !semanaQuitada(s)).map((s) => formatarDataCalendario(s.sabado).slice(0, 5));
    throw new ErroFuncionario(
      abertas.length
        ? `Ainda falta pagar: sábado ${abertas.join(", ")}. Marque como pago antes de fechar o mês.`
        : `O mês de ${nomeDoMes(mes)} ainda tem sábado pela frente. Feche depois do último pagamento do mês.`
    );
  }
  if (!resumo.reciboValido) {
    throw new ErroFuncionario(
      resumo.recibos.length
        ? "O recibo anexado é de antes da última alteração (o total do mês mudou). Gere o recibo do mês de novo, colete a assinatura e anexe a foto."
        : "Anexe a foto do recibo do mês assinado antes de fechar."
    );
  }
  await prisma.fechamentoMes.update({
    where: { funcionarioId_mes: { funcionarioId, mes } },
    data: { status: "FECHADO", totalLiquido: resumo.totalLiquido, fechadoEm: new Date(), fechadoPorId: usuarioId },
  });
  await registrarLog({
    usuarioId,
    acao: "FECHOU_MES_FUNCIONARIO",
    entidade: "funcionario",
    entidadeId: funcionarioId,
    detalhes: `Fechou o mês de ${nomeDoMes(mes)} de ${funcionario.nome}: ${resumo.semanas.length} semana(s), total R$ ${resumo.totalLiquido.toFixed(2)}`,
  });
}

/**
 * Destrava o mês para lançar algo que ficou para trás ou corrigir um erro.
 * Vale para mês fechado e também para mês com semanas mais antigas que os três sábados.
 */
export async function destravarMes(funcionarioId: string, mes: string, motivo: string | null, usuarioId: string) {
  validarMes(mes);
  const funcionario = await funcionarioOuErro(funcionarioId);
  const resumo = await resumoDoMes(funcionarioId, mes);
  const temSemanaAntiga = resumo.semanas.some((s) => s.sabado < primeiroSabadoEditavel());
  if (resumo.status === "REABERTO") throw new ErroFuncionario(`O mês de ${nomeDoMes(mes)} já está destravado.`);
  if (resumo.status !== "FECHADO" && !temSemanaAntiga) throw new ErroFuncionario(`O mês de ${nomeDoMes(mes)} já está liberado para alterar.`);

  await prisma.fechamentoMes.upsert({
    where: { funcionarioId_mes: { funcionarioId, mes } },
    create: { funcionarioId, mes, status: "REABERTO", reabertoEm: new Date(), reabertoPorId: usuarioId, motivoReabertura: motivo },
    update: { status: "REABERTO", reabertoEm: new Date(), reabertoPorId: usuarioId, motivoReabertura: motivo },
  });
  await registrarLog({
    usuarioId,
    acao: "DESTRAVOU_MES_FUNCIONARIO",
    entidade: "funcionario",
    entidadeId: funcionarioId,
    detalhes: `Destravou o mês de ${nomeDoMes(mes)} de ${funcionario.nome}${resumo.status === "FECHADO" ? ` (estava fechado com total R$ ${resumo.totalLiquido.toFixed(2)})` : ""}${motivo ? ` — motivo: ${motivo}` : ""}`,
  });
}

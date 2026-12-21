import type { Prisma } from "@prisma/client";
import { prisma } from "../../config/database";

/**
 * Trava dos meses de pagamento dos funcionários.
 * O mês de uma semana é o mês do sábado do pagamento (igual ao histórico).
 * Mês FECHADO: nada daquele mês muda (descontos, salário, pagamento, recibos) até alguém destravar.
 * Mês REABERTO: libera também as semanas mais antigas que os três sábados de sempre.
 */

export class ErroMesFechado extends Error {}

type Cliente = Prisma.TransactionClient | typeof prisma;

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

/** "2026-12" a partir de uma data de calendário (UTC). */
export const mesDaData = (d: Date) => d.toISOString().slice(0, 7);

/** "dezembro/2026" */
export const nomeDoMes = (mes: string) => `${MESES[Number(mes.slice(5, 7)) - 1]}/${mes.slice(0, 4)}`;

/** Situação gravada do mês daquele funcionário (null = nunca foi fechado nem destravado). */
export async function statusDoMes(funcionarioId: string, mes: string, cliente: Cliente = prisma) {
  const f = await cliente.fechamentoMes.findUnique({ where: { funcionarioId_mes: { funcionarioId, mes } }, select: { status: true } });
  return f?.status ?? null;
}

/** Meses (AAAA-MM) fechados do funcionário. */
export async function mesesFechados(funcionarioId: string, cliente: Cliente = prisma) {
  const lista = await cliente.fechamentoMes.findMany({ where: { funcionarioId, status: "FECHADO" }, select: { mes: true } });
  return new Set(lista.map((f) => f.mes));
}

/** Meses (AAAA-MM) destravados do funcionário. */
export async function mesesReabertos(funcionarioId: string, cliente: Cliente = prisma) {
  const lista = await cliente.fechamentoMes.findMany({ where: { funcionarioId, status: "REABERTO" }, select: { mes: true } });
  return new Set(lista.map((f) => f.mes));
}

/** Barra a alteração se a semana (sábado) cai num mês fechado daquele funcionário. */
export async function garantirMesAberto(funcionarioId: string | null | undefined, sabado: Date, cliente: Cliente = prisma) {
  if (!funcionarioId) return;
  const mes = mesDaData(sabado);
  if ((await statusDoMes(funcionarioId, mes, cliente)) === "FECHADO") {
    throw new ErroMesFechado(`O mês de ${nomeDoMes(mes)} deste funcionário está fechado. Destrave o mês no histórico de pagamentos para alterar.`);
  }
}

/** Mesma trava para uma conta a pagar: só vale para salário de sábado. */
export async function garantirContaDeMesAberto(conta: { funcionarioId: string | null; vencimento: Date }, cliente: Cliente = prisma) {
  await garantirMesAberto(conta.funcionarioId, conta.vencimento, cliente);
}

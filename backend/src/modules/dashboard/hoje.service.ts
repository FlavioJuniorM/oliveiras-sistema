import { prisma } from "../../config/database";
import { dataNaLoja, hojeCalendario, inicioDoDiaNaLoja } from "../../shared/datas";
import { proximoDiaUtil } from "../../shared/diasUteis";
import { comandaAtrasada } from "./atraso";
import { gerarSalariosDeSabado, sabadoAPartirDe } from "../funcionarios/funcionarios.service";

const DIA = 86_400_000;
const r2 = (n: number) => Math.round(n * 100) / 100;

const ABERTAS = ["RECEBIDO", "EM_PREPARO", "PRONTO", "AGUARDANDO_RETIRADA", "EM_ENTREGA", "EXPEDICAO"] as const;

/**
 * Painel "Hoje": o que o dono precisa ver ao abrir o sistema.
 * Entradas do dia, comandas em aberto, boletos de hoje e do próximo dia útil (e vencidos),
 * salários do sábado e clientes com conta vencida.
 */
export async function painelDeHoje() {
  await gerarSalariosDeSabado();
  const inicio = inicioDoDiaNaLoja();
  const hoje = hojeCalendario();
  const proximoUtil = proximoDiaUtil(new Date(hoje.getTime() + DIA));
  const sabado = sabadoAPartirDe(hoje);

  const [pagamentos, pedidosHoje, abertas, boletos, salarios, receber] = await Promise.all([
    prisma.pagamento.findMany({
      where: { criadoEm: { gte: inicio }, pedido: { statusPagamento: { not: "CANCELADO" } } },
      select: { valor: true, forma: true, foraDoCaixa: true },
    }),
    prisma.pedido.findMany({
      where: { criadoEm: { gte: inicio }, statusPagamento: { not: "CANCELADO" } },
      select: { total: true },
    }),
    prisma.pedido.findMany({
      where: {
        statusPagamento: { not: "CANCELADO" },
        statusOperacao: { in: [...ABERTAS] },
        // Últimos 3 dias + encomendas cuja data já passou (atrasadas, mesmo anotadas há mais tempo)
        OR: [{ criadoEm: { gte: new Date(inicio.getTime() - 3 * DIA) } }, { dataAgendada: { lt: hoje } }],
      },
      orderBy: { criadoEm: "asc" },
      take: 40,
      select: {
        id: true, numero: true, total: true, statusOperacao: true, statusPagamento: true, criadoEm: true, nomeCliente: true, tipoEntrega: true, dataAgendada: true,
        cliente: { select: { nome: true, nomeFantasia: true } },
      },
    }),
    prisma.contaPagar.findMany({
      where: { funcionarioId: null, status: { in: ["PENDENTE", "PARCIAL", "VENCIDO"] }, vencimento: { lte: proximoUtil } },
      orderBy: { vencimento: "asc" },
      select: { id: true, fornecedor: true, descricao: true, valor: true, valorPago: true, vencimento: true, vencimentoOriginal: true, categoria: true },
    }),
    prisma.contaPagar.findMany({
      where: { funcionarioId: { not: null }, vencimento: sabado, status: { not: "CANCELADO" } },
      orderBy: { fornecedor: "asc" },
      select: { id: true, fornecedor: true, valor: true, valorPago: true, status: true, salarioBruto: true, funcionarioId: true },
    }),
    prisma.contaReceber.findMany({
      where: { status: { in: ["PENDENTE", "PARCIAL", "VENCIDO"] }, saldo: { gt: 0 }, vencimento: { lte: hoje }, pedido: { statusPagamento: { not: "CANCELADO" } } },
      orderBy: { vencimento: "asc" },
      select: {
        saldo: true, vencimento: true,
        pedido: { select: { id: true, numero: true, nomeCliente: true, telefoneCliente: true, cliente: { select: { nome: true, nomeFantasia: true, telefone: true, whatsapp: true } } } },
      },
    }),
  ]);

  const porForma = new Map<string, number>();
  for (const p of pagamentos.filter((p) => !p.foraDoCaixa)) porForma.set(p.forma, (porForma.get(p.forma) ?? 0) + Number(p.valor));

  const saldoBoleto = (b: (typeof boletos)[number]) => r2(Number(b.valor) - Number(b.valorPago));
  const linhaBoleto = (b: (typeof boletos)[number]) => ({
    id: b.id, fornecedor: b.fornecedor, descricao: b.descricao, categoria: b.categoria,
    valor: saldoBoleto(b), vencimento: b.vencimento, vencimentoOriginal: b.vencimentoOriginal,
  });
  const vencidos = boletos.filter((b) => b.vencimento < hoje).map(linhaBoleto);
  const deHoje = boletos.filter((b) => b.vencimento.getTime() === hoje.getTime()).map(linhaBoleto);
  const proximos = boletos.filter((b) => b.vencimento > hoje).map(linhaBoleto);
  const soma = (l: { valor: number }[]) => r2(l.reduce((t, x) => t + x.valor, 0));

  const salariosAPagar = salarios.map((s) => {
    const todoDescontado = Number(s.valor) === 0 && Number(s.valorPago) === 0;
    return {
      id: s.id, funcionarioId: s.funcionarioId, nome: s.fornecedor, valor: Number(s.valor), bruto: Number(s.salarioBruto ?? s.valor),
      pago: s.status === "PAGO" && !todoDescontado, todoDescontado,
    };
  });

  const clientesVencidos = receber.map((c) => ({
    pedidoId: c.pedido.id,
    numero: c.pedido.numero,
    cliente: c.pedido.cliente?.nomeFantasia || c.pedido.cliente?.nome || c.pedido.nomeCliente || "Consumidor final",
    telefone: c.pedido.cliente?.whatsapp || c.pedido.cliente?.telefone || c.pedido.telefoneCliente || null,
    saldo: Number(c.saldo),
    vencimento: c.vencimento,
    diasAtraso: Math.round((hoje.getTime() - c.vencimento.getTime()) / DIA),
  }));

  return {
    data: dataNaLoja(new Date()),
    entradas: {
      vendas: r2(pedidosHoje.reduce((t, p) => t + Number(p.total), 0)),
      comandas: pedidosHoje.length,
      recebido: r2(pagamentos.filter((p) => !p.foraDoCaixa).reduce((t, p) => t + Number(p.valor), 0)),
      recebidoPorFora: r2(pagamentos.filter((p) => p.foraDoCaixa).reduce((t, p) => t + Number(p.valor), 0)),
      porForma: [...porForma.entries()].map(([forma, valor]) => ({ forma, valor: r2(valor) })).sort((a, b) => b.valor - a.valor),
    },
    comandasAbertas: abertas.map((p) => ({
      id: p.id, numero: p.numero, total: Number(p.total), status: p.statusOperacao, pagamento: p.statusPagamento, criadoEm: p.criadoEm,
      entrega: p.tipoEntrega, cliente: p.cliente?.nomeFantasia || p.cliente?.nome || p.nomeCliente || "Balcão",
      dataAgendada: p.dataAgendada ? p.dataAgendada.toISOString().slice(0, 10) : null,
      atrasada: comandaAtrasada(p, inicio, hoje),
    })),
    boletos: {
      vencidos, hoje: deHoje, proximoDiaUtil: proximos, dataProximoDiaUtil: proximoUtil,
      totais: { vencidos: soma(vencidos), hoje: soma(deHoje), proximoDiaUtil: soma(proximos) },
    },
    salarios: {
      sabado,
      itens: salariosAPagar,
      aPagar: r2(salariosAPagar.filter((s) => !s.pago && !s.todoDescontado).reduce((t, s) => t + s.valor, 0)),
    },
    receber: { vencidas: clientesVencidos, total: r2(clientesVencidos.reduce((t, c) => t + c.saldo, 0)) },
  };
}

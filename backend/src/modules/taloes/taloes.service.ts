import { randomBytes } from "node:crypto";
import { prisma } from "../../config/database";
import { registrarLog } from "../../shared/registrarLog";
import { dataNaLoja, periodoNaLoja } from "../../shared/datas";
import { gerarNumeroPedido } from "../pedidos/numeroPedido";
import { ErroPedido, registrarPagamento } from "../pedidos/pedidos.service";
import { unidadePadraoProduto } from "../pedidos/regras";

/**
 * Talão digital: substitui o talão de papel das entregas para bares e restaurantes.
 *
 * Cada talão vira um pedido já fechado (quantidade, descrição, valor unitário e total
 * escritos na hora) e cai direto em Contas a Receber. Depois da entrega, o acerto
 * diz quem pagou tudo, quem pagou parte e quem não pagou.
 */

export interface ItemTalaoInput {
  produtoId: string;
  quantidade: number;
  valorUnitario: number;
}

const arred2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

const INCLUDE_TALAO = {
  cliente: true,
  usuario: { select: { nome: true } },
  itens: { include: { produto: true } },
  pagamentos: { orderBy: { criadoEm: "asc" as const } },
  contaReceber: true,
  statusHistorico: { where: { status: "ENTREGUE" as const }, orderBy: { criadoEm: "desc" as const }, take: 1 },
};

export async function criarTalao(input: { clienteId: string; itens: ItemTalaoInput[]; observacao?: string | null }, usuarioId: string) {
  if (input.itens.length === 0) throw new ErroPedido("O talão precisa de ao menos um item.");

  const cliente = await prisma.cliente.findUnique({ where: { id: input.clienteId } });
  if (!cliente) throw new ErroPedido("Cliente não encontrado. Escolha um cliente da lista.");

  const ids = [...new Set(input.itens.map((i) => i.produtoId))];
  const produtos = await prisma.produto.findMany({ where: { id: { in: ids } } });
  if (produtos.length !== ids.length) throw new ErroPedido("Uma das carnes do talão não foi encontrada no cadastro.");

  const itens = input.itens.map((item) => {
    const produto = produtos.find((p) => p.id === item.produtoId)!;
    if (!(item.quantidade > 0)) throw new ErroPedido(`Quantidade inválida em "${produto.nome}".`);
    if (!(item.valorUnitario >= 0)) throw new ErroPedido(`Valor unitário inválido em "${produto.nome}".`);
    const unidade = unidadePadraoProduto(produto.unidadeMedida);
    return {
      produto,
      quantidade: Number(item.quantidade.toFixed(3)),
      valorUnitario: arred2(item.valorUnitario),
      // No talão a conta é a de papel: quantidade × valor unitário
      total: arred2(item.quantidade * item.valorUnitario),
      unidade: unidade === "g" ? ("kg" as const) : unidade,
    };
  });

  const total = arred2(itens.reduce((soma, i) => soma + i.total, 0));
  if (total <= 0) throw new ErroPedido("O total do talão precisa ser maior que zero.");

  // Vencimento: no dia, ou no prazo combinado com o cliente (cadastro)
  const hoje = dataNaLoja();
  const vencimento = new Date(`${hoje}T00:00:00Z`);
  if (cliente.prazoPadraoDias && cliente.prazoPadraoDias > 0) vencimento.setUTCDate(vencimento.getUTCDate() + cliente.prazoPadraoDias);

  const observacao = input.observacao?.trim().slice(0, 300) || null;

  const pedido = await prisma.$transaction(async (tx) => {
    const numero = await gerarNumeroPedido(tx);
    const criado = await tx.pedido.create({
      data: {
        numero,
        talao: true,
        tokenAcompanhamento: randomBytes(16).toString("hex"),
        clienteId: cliente.id,
        usuarioId,
        canal: "INTERNO",
        tipoEntrega: "DELIVERY",
        momentoPagamento: "NA_ENTREGA",
        nomeCliente: cliente.nomeFantasia || cliente.nome,
        telefoneCliente: cliente.whatsapp || cliente.telefone,
        enderecoEntrega: cliente.endereco,
        observacoesCliente: observacao,
        subtotal: total,
        desconto: 0,
        total,
        statusPagamento: "PENDENTE",
        statusOperacao: "PRONTO",
        vencimento,
        itens: {
          create: itens.map((i) => ({
            produtoId: i.produto.id,
            pesoOuQtd: i.quantidade,
            pesoReal: i.quantidade,
            unidadePedido: i.unidade,
            statusPreparo: "CORTADO",
            precoUnitario: i.valorUnitario,
            subtotal: i.total,
          })),
        },
        contaReceber: {
          create: { clienteId: cliente.id, valorOriginal: total, saldo: total, vencimento, status: "PENDENTE" },
        },
      },
    });
    await tx.pedidoStatusHistorico.create({ data: { pedidoId: criado.id, status: "PRONTO", observacao: "Talão digital — saiu para entrega" } });
    return criado;
  });

  await registrarLog({
    usuarioId,
    acao: "CRIOU_TALAO",
    entidade: "pedido",
    entidadeId: pedido.id,
    detalhes: `Talão ${pedido.numero} para ${cliente.nomeFantasia || cliente.nome}: ${itens.length} item(ns), R$ ${total.toFixed(2)} lançado em Contas a Receber`,
  });

  return obterTalao(pedido.id);
}

export async function obterTalao(id: string) {
  const pedido = await prisma.pedido.findUnique({ where: { id }, include: INCLUDE_TALAO });
  if (!pedido || !pedido.talao) throw new ErroPedido("Talão não encontrado.");
  return pedido;
}

/** Talões de um dia (pelo dia em que foram lançados). */
export async function listarTaloes(data?: string) {
  const dia = data && /^\d{4}-\d{2}-\d{2}$/.test(data) ? data : dataNaLoja();
  const { inicio, fim } = periodoNaLoja(dia, dia);
  return prisma.pedido.findMany({
    where: { talao: true, statusPagamento: { not: "CANCELADO" }, criadoEm: { gte: inicio, lte: fim } },
    include: INCLUDE_TALAO,
    orderBy: { criadoEm: "asc" },
  });
}

export type SituacaoAcerto = "PAGOU_TUDO" | "PAGOU_PARTE" | "NAO_PAGOU";

/**
 * Acerto da volta da entrega.
 * - PAGOU_TUDO: dá baixa no saldo inteiro
 * - PAGOU_PARTE: dá baixa no valor recebido; o resto continua em Contas a Receber
 * - NAO_PAGOU: só marca como entregue; o saldo continua em Contas a Receber
 * O dinheiro entra no fechamento do caixa no dia do recebimento (igual a Contas a Receber).
 */
export async function acertarTalao(
  id: string,
  input: { situacao: SituacaoAcerto; valor?: number; forma?: "DINHEIRO" | "PIX" | "CARTAO_DEBITO" | "CARTAO_CREDITO" | "TRANSFERENCIA" | "BOLETO" | "OUTROS"; dataRecebimento?: string },
  usuarioId: string
) {
  const talao = await obterTalao(id);
  if (talao.statusPagamento === "CANCELADO") throw new ErroPedido("Este talão foi cancelado.");
  const saldo = Number(talao.contaReceber?.saldo ?? 0);

  if (input.situacao !== "NAO_PAGOU") {
    if (saldo <= 0.009) throw new ErroPedido("Este talão já está pago.");
    if (!input.forma) throw new ErroPedido("Escolha como o cliente pagou.");
    const valor = input.situacao === "PAGOU_TUDO" ? saldo : arred2(input.valor ?? 0);
    if (!(valor > 0)) throw new ErroPedido("Informe quanto o cliente pagou.");
    if (valor > saldo + 0.009) throw new ErroPedido(`O valor é maior que o que falta (R$ ${saldo.toFixed(2).replace(".", ",")}). Use "Pagou tudo".`);
    await registrarPagamento(id, { forma: input.forma, valor, dataRecebimento: input.dataRecebimento, observacao: "Acerto do talão" }, usuarioId);
  }

  if (talao.statusOperacao !== "ENTREGUE") {
    await prisma.$transaction([
      prisma.pedido.update({ where: { id }, data: { statusOperacao: "ENTREGUE" } }),
      prisma.pedidoStatusHistorico.create({
        data: { pedidoId: id, status: "ENTREGUE", observacao: input.situacao === "NAO_PAGOU" ? "Talão entregue — cliente não pagou" : "Talão entregue" },
      }),
    ]);
  }

  if (input.situacao === "NAO_PAGOU") {
    await registrarLog({ usuarioId, acao: "ACERTO_TALAO", entidade: "pedido", entidadeId: id, detalhes: `Talão ${talao.numero}: entregue, cliente não pagou (fica em Contas a Receber)` });
  }

  return obterTalao(id);
}

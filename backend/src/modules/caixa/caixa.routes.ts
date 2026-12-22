import { Router } from "express";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../../config/database";
import { autenticar } from "../../middlewares/autenticacao";
import { somentePapel } from "../../middlewares/permissoes";
import { registrarLog } from "../../shared/registrarLog";
import { dataNaLoja, fimDeHojeNaLoja, formatarDataCalendario, hojeCalendario, menorInstante, periodoNaLoja } from "../../shared/datas";

/**
 * Totais do caixa lançados à mão (copiados do sistema de caixa da loja).
 * Um lançamento por dia, com dinheiro, Pix e cartões.
 */
export const caixaRouter = Router();
caixaRouter.use(autenticar, somentePapel("ADMINISTRATIVO"));

const dataDia = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data no formato AAAA-MM-DD.");
const valor = z.number().min(0, "Os valores não podem ser negativos.").max(10_000_000);

const lancamentoSchema = z
  .object({
    data: dataDia,
    dinheiro: valor,
    pix: valor,
    cartoes: valor,
    ceasa: valor.default(0),
    gastos: valor.default(0),
    gastosDescricao: z.string().max(500).nullable().optional(),
    observacoes: z.string().max(500).nullable().optional(),
  })
  .refine((d) => d.dinheiro + d.pix + d.cartoes + d.ceasa + d.gastos > 0, { message: "Informe pelo menos um valor." });

/** "2026-11-05" → data de calendário (meia-noite UTC), como fica guardada na coluna DATE. */
function paraData(dia: string) {
  return new Date(`${dia}T00:00:00Z`);
}

function formatar(l: {
  id: string;
  data: Date;
  dinheiro: Prisma.Decimal;
  pix: Prisma.Decimal;
  cartoes: Prisma.Decimal;
  ceasa: Prisma.Decimal;
  gastos: Prisma.Decimal;
  gastosDescricao: string | null;
  observacoes: string | null;
  atualizadoEm: Date;
}) {
  const dinheiro = Number(l.dinheiro);
  const pix = Number(l.pix);
  const cartoes = Number(l.cartoes);
  const ceasa = Number(l.ceasa);
  return {
    id: l.id,
    data: l.data.toISOString().slice(0, 10),
    dinheiro,
    pix,
    cartoes,
    ceasa,
    // total = entradas lançadas à mão (sem descontar os gastos)
    total: Number((dinheiro + pix + cartoes + ceasa).toFixed(2)),
    gastos: Number(l.gastos),
    gastosDescricao: l.gastosDescricao,
    observacoes: l.observacoes,
    atualizadoEm: l.atualizadoEm,
  };
}

function resumo(l: ReturnType<typeof formatar>) {
  return `dinheiro R$ ${l.dinheiro.toFixed(2)}, Pix R$ ${l.pix.toFixed(2)}, cartões R$ ${l.cartoes.toFixed(2)}, CEASA R$ ${l.ceasa.toFixed(2)}, gastos R$ ${l.gastos.toFixed(2)}`;
}

// GET /caixa/lancamentos?mes=2026-11
caixaRouter.get("/lancamentos", async (req, res) => {
  const mes = String(req.query.mes ?? "");
  if (!/^\d{4}-\d{2}$/.test(mes)) return res.status(400).json({ erro: "Informe o mês no formato AAAA-MM." });
  const [ano, numeroMes] = mes.split("-").map(Number);
  const lancamentos = await prisma.lancamentoCaixa.findMany({
    where: { data: { gte: new Date(Date.UTC(ano, numeroMes - 1, 1)), lt: new Date(Date.UTC(ano, numeroMes, 1)) } },
    orderBy: { data: "asc" },
  });
  return res.json(lancamentos.map(formatar));
});

/**
 * GET /caixa/pedidos-entregues?mes=2026-11
 * Comandas do sistema (pedidos delivery / balcão) entregues e concluídas, por dia da entrega.
 * Somam junto com os lançamentos do caixa para dar o total geral do dia.
 */
caixaRouter.get("/pedidos-entregues", async (req, res) => {
  const mes = String(req.query.mes ?? "");
  if (!/^\d{4}-\d{2}$/.test(mes)) return res.status(400).json({ erro: "Informe o mês no formato AAAA-MM." });
  const [ano, numeroMes] = mes.split("-").map(Number);
  const ultimoDia = new Date(Date.UTC(ano, numeroMes, 0)).getUTCDate();
  const { inicio, fim } = periodoNaLoja(`${mes}-01`, `${mes}-${String(ultimoDia).padStart(2, "0")}`);

  const entregas = await prisma.pedidoStatusHistorico.findMany({
    where: {
      status: "ENTREGUE",
      criadoEm: { gte: inicio, lte: fim },
      pedido: { statusOperacao: "ENTREGUE", statusPagamento: { not: "CANCELADO" } },
    },
    include: {
      pedido: {
        select: {
          id: true,
          numero: true,
          total: true,
          tipoEntrega: true,
          canal: true,
          nomeCliente: true,
          cliente: { select: { nome: true, nomeFantasia: true } },
        },
      },
    },
    orderBy: { criadoEm: "asc" },
  });

  // Se uma comanda foi marcada como entregue mais de uma vez, vale a última
  const ultimaEntrega = new Map<string, (typeof entregas)[number]>();
  for (const entrega of entregas) ultimaEntrega.set(entrega.pedidoId, entrega);

  const porDia = new Map<string, { data: string; quantidade: number; total: number; pedidos: unknown[] }>();
  for (const entrega of ultimaEntrega.values()) {
    const dia = dataNaLoja(entrega.criadoEm);
    const atual = porDia.get(dia) ?? { data: dia, quantidade: 0, total: 0, pedidos: [] };
    const total = Number(entrega.pedido.total);
    atual.quantidade += 1;
    atual.total = Number((atual.total + total).toFixed(2));
    atual.pedidos.push({
      id: entrega.pedido.id,
      numero: entrega.pedido.numero,
      cliente: entrega.pedido.cliente?.nomeFantasia || entrega.pedido.cliente?.nome || entrega.pedido.nomeCliente || "Consumidor final",
      tipoEntrega: entrega.pedido.tipoEntrega,
      total,
      entregueEm: entrega.criadoEm,
    });
    porDia.set(dia, atual);
  }

  return res.json([...porDia.values()].sort((a, b) => a.data.localeCompare(b.data)));
});

caixaRouter.post("/lancamentos", async (req, res) => {
  const validacao = lancamentoSchema.safeParse(req.body);
  if (!validacao.success) return res.status(400).json({ erro: validacao.error.issues[0].message });
  const { data, ...valores } = validacao.data;
  if (paraData(data) > hojeCalendario()) return res.status(400).json({ erro: "Não dá para lançar o caixa de um dia que ainda não chegou." });

  try {
    const criado = formatar(
      await prisma.lancamentoCaixa.create({ data: { data: paraData(data), ...valores, observacoes: valores.observacoes || null, gastosDescricao: valores.gastosDescricao || null } })
    );
    await registrarLog({
      usuarioId: req.usuario!.id,
      acao: "LANCOU_CAIXA",
      entidade: "lancamento_caixa",
      entidadeId: criado.id,
      detalhes: `Lançou o caixa de ${formatarDataCalendario(paraData(data))}: ${resumo(criado)}`,
    });
    return res.status(201).json(criado);
  } catch (erro) {
    if ((erro as { code?: string })?.code === "P2002") {
      return res.status(409).json({ erro: `O dia ${formatarDataCalendario(paraData(data))} já tem lançamento. Use "Alterar" para corrigir os valores.` });
    }
    console.error(erro);
    return res.status(500).json({ erro: "Erro interno ao lançar o caixa." });
  }
});

caixaRouter.put("/lancamentos/:id", async (req, res) => {
  const validacao = lancamentoSchema.safeParse(req.body);
  if (!validacao.success) return res.status(400).json({ erro: validacao.error.issues[0].message });
  const { data, ...valores } = validacao.data;
  if (paraData(data) > hojeCalendario()) return res.status(400).json({ erro: "Não dá para lançar o caixa de um dia que ainda não chegou." });

  const atual = await prisma.lancamentoCaixa.findUnique({ where: { id: req.params.id } });
  if (!atual) return res.status(404).json({ erro: "Lançamento não encontrado." });

  try {
    const alterado = formatar(
      await prisma.lancamentoCaixa.update({
        where: { id: atual.id },
        data: { data: paraData(data), ...valores, observacoes: valores.observacoes || null, gastosDescricao: valores.gastosDescricao || null },
      })
    );
    await registrarLog({
      usuarioId: req.usuario!.id,
      acao: "ALTEROU_CAIXA",
      entidade: "lancamento_caixa",
      entidadeId: atual.id,
      detalhes: `Alterou o caixa de ${formatarDataCalendario(atual.data)} — antes: ${resumo(formatar(atual))}; agora (${formatarDataCalendario(paraData(data))}): ${resumo(alterado)}`,
    });
    return res.json(alterado);
  } catch (erro) {
    if ((erro as { code?: string })?.code === "P2002") {
      return res.status(409).json({ erro: `O dia ${formatarDataCalendario(paraData(data))} já tem outro lançamento.` });
    }
    console.error(erro);
    return res.status(500).json({ erro: "Erro interno ao alterar o caixa." });
  }
});

caixaRouter.delete("/lancamentos/:id", async (req, res) => {
  const atual = await prisma.lancamentoCaixa.findUnique({ where: { id: req.params.id } });
  if (!atual) return res.status(404).json({ erro: "Lançamento não encontrado." });
  await prisma.lancamentoCaixa.delete({ where: { id: atual.id } });
  await registrarLog({
    usuarioId: req.usuario!.id,
    acao: "EXCLUIU_CAIXA",
    entidade: "lancamento_caixa",
    entidadeId: atual.id,
    detalhes: `Excluiu o caixa de ${formatarDataCalendario(atual.data)}: ${resumo(formatar(atual))}`,
  });
  return res.status(204).end();
});

/**
 * GET /caixa/contas-pagas?mes=2026-11
 * Contas a pagar pagas no mês (pelo dia do pagamento), para o saldo líquido do caixa.
 */
caixaRouter.get("/contas-pagas", async (req, res) => {
  const mes = String(req.query.mes ?? "");
  if (!/^\d{4}-\d{2}$/.test(mes)) return res.status(400).json({ erro: "Informe o mês no formato AAAA-MM." });
  const [ano, numeroMes] = mes.split("-").map(Number);
  const ultimoDia = new Date(Date.UTC(ano, numeroMes, 0)).getUTCDate();
  const { inicio, fim } = periodoNaLoja(`${mes}-01`, `${mes}-${String(ultimoDia).padStart(2, "0")}`);
  // Pagamento com data futura é agendado: só entra no caixa no dia em que for pago
  const fimHoje = fimDeHojeNaLoja();
  const [contas, agendadas] = await Promise.all([
    prisma.contaPagar.findMany({
      where: { dataPagamento: { gte: inicio, lte: menorInstante(fim, fimHoje) }, status: { in: ["PAGO", "PARCIAL"] }, valorPago: { gt: 0 } },
      select: { valorPago: true, funcionarioId: true, funcionarioExtraId: true, juros: true },
    }),
    prisma.contaPagar.findMany({
      where: { dataPagamento: { gt: fimHoje, gte: inicio, lte: fim }, status: { in: ["PAGO", "PARCIAL"] }, valorPago: { gt: 0 } },
      select: { valorPago: true, juros: true },
    }),
  ]);
  const totalAgendado = agendadas.reduce((t, c) => t + Number(c.valorPago) + Number(c.juros), 0);
  // Juros/multa de boleto pago atrasado também saíram do caixa
  const juros = contas.reduce((t, c) => t + Number(c.juros), 0);
  const total = contas.reduce((t, c) => t + Number(c.valorPago), 0) + juros;
  const semanas = contas.filter((c) => c.funcionarioId);
  const extras = contas.filter((c) => c.funcionarioExtraId);
  const salariosSemanais = semanas.reduce((t, c) => t + Number(c.valorPago), 0);
  const valorExtras = extras.reduce((t, c) => t + Number(c.valorPago), 0);
  const salarios = salariosSemanais + valorExtras;
  return res.json({
    salariosSemanais: Math.round(salariosSemanais * 100) / 100,
    semanasPagas: semanas.length,
    extras: Math.round(valorExtras * 100) / 100,
    quantidadeExtras: extras.length,
    total: Math.round(total * 100) / 100,
    quantidade: contas.length,
    salarios: Math.round(salarios * 100) / 100,
    juros: Math.round(juros * 100) / 100,
    // Agendadas para depois de hoje neste mês: ainda não saíram, não estão no total
    agendadas: { total: Math.round(totalAgendado * 100) / 100, quantidade: agendadas.length },
  });
});

// ───────────── Sangria geral do mês ─────────────

const mesValido = z.string().regex(/^\d{4}-\d{2}$/, "Informe o mês no formato AAAA-MM.");

// GET /caixa/sangrias-mes?mes=2026-12
caixaRouter.get("/sangrias-mes", async (req, res) => {
  const validacao = mesValido.safeParse(String(req.query.mes ?? ""));
  if (!validacao.success) return res.status(400).json({ erro: validacao.error.issues[0].message });
  const lista = await prisma.sangriaMensal.findMany({ where: { mes: validacao.data }, orderBy: { criadoEm: "asc" } });
  return res.json(lista.map((s) => ({ id: s.id, mes: s.mes, valor: Number(s.valor), descricao: s.descricao, criadoEm: s.criadoEm })));
});

// POST /caixa/sangrias-mes { mes, valor, descricao }
caixaRouter.post("/sangrias-mes", async (req, res) => {
  const validacao = z.object({
    mes: mesValido,
    valor: z.number().positive("Informe o valor da sangria.").max(10_000_000),
    descricao: z.string().max(300).nullable().optional(),
  }).safeParse(req.body);
  if (!validacao.success) return res.status(400).json({ erro: validacao.error.issues[0].message });
  const { mes, valor: v, descricao } = validacao.data;
  const criada = await prisma.sangriaMensal.create({ data: { mes, valor: v, descricao: descricao?.trim() || null } });
  await registrarLog({
    usuarioId: req.usuario!.id,
    acao: "LANCOU_CAIXA",
    entidade: "sangria_mensal",
    entidadeId: criada.id,
    detalhes: `Lançou sangria geral de ${mes.slice(5)}/${mes.slice(0, 4)}: R$ ${v.toFixed(2)}${descricao ? ` — ${descricao.trim()}` : ""}`,
  });
  return res.status(201).json({ id: criada.id, mes, valor: v, descricao: criada.descricao, criadoEm: criada.criadoEm });
});

// DELETE /caixa/sangrias-mes/:id
caixaRouter.delete("/sangrias-mes/:id", async (req, res) => {
  const sangria = await prisma.sangriaMensal.findUnique({ where: { id: req.params.id } });
  if (!sangria) return res.status(404).json({ erro: "Sangria não encontrada." });
  await prisma.sangriaMensal.delete({ where: { id: sangria.id } });
  await registrarLog({
    usuarioId: req.usuario!.id,
    acao: "EXCLUIU_CAIXA",
    entidade: "sangria_mensal",
    entidadeId: sangria.id,
    detalhes: `Excluiu a sangria geral de ${sangria.mes.slice(5)}/${sangria.mes.slice(0, 4)}: R$ ${Number(sangria.valor).toFixed(2)}`,
  });
  return res.status(204).end();
});

// ───────────── Geral da empresa: tudo desde o início do sistema ─────────────

/**
 * GET /caixa/geral
 * Soma de tudo desde o primeiro lançamento: entradas (caixa da loja + delivery entregue),
 * saídas (sangrias do dia, sangrias gerais e contas pagas com juros) e o líquido, com o resumo mês a mês.
 */
caixaRouter.get("/geral", async (_req, res) => {
  const [lancamentos, sangrias, entregas, contas] = await Promise.all([
    prisma.lancamentoCaixa.findMany({ select: { data: true, dinheiro: true, pix: true, cartoes: true, ceasa: true, gastos: true } }),
    prisma.sangriaMensal.findMany({ select: { mes: true, valor: true } }),
    prisma.pedidoStatusHistorico.findMany({
      where: { status: "ENTREGUE", pedido: { statusOperacao: "ENTREGUE", statusPagamento: { not: "CANCELADO" } } },
      select: { pedidoId: true, criadoEm: true, pedido: { select: { total: true } } },
      orderBy: { criadoEm: "asc" },
    }),
    prisma.contaPagar.findMany({
      // Só o que já foi pago até hoje (pagamento agendado para depois não saiu do caixa)
      where: { dataPagamento: { not: null, lte: fimDeHojeNaLoja() }, status: { in: ["PAGO", "PARCIAL"] }, valorPago: { gt: 0 } },
      select: { dataPagamento: true, valorPago: true, juros: true, funcionarioId: true, funcionarioExtraId: true },
    }),
  ]);

  type Mes = { mes: string; dinheiro: number; pix: number; cartoes: number; ceasa: number; delivery: number; sangrias: number; contasPagas: number };
  const meses = new Map<string, Mes>();
  const mesDe = (chave: string) => {
    const m = meses.get(chave) ?? { mes: chave, dinheiro: 0, pix: 0, cartoes: 0, ceasa: 0, delivery: 0, sangrias: 0, contasPagas: 0 };
    meses.set(chave, m);
    return m;
  };
  let primeiroDia: string | null = null;
  const marcar = (dia: string) => { if (!primeiroDia || dia < primeiroDia) primeiroDia = dia; };

  for (const l of lancamentos) {
    const dia = l.data.toISOString().slice(0, 10);
    marcar(dia);
    const m = mesDe(dia.slice(0, 7));
    m.dinheiro += Number(l.dinheiro); m.pix += Number(l.pix); m.cartoes += Number(l.cartoes); m.ceasa += Number(l.ceasa); m.sangrias += Number(l.gastos);
  }
  for (const s of sangrias) mesDe(s.mes).sangrias += Number(s.valor);
  // Comanda marcada como entregue mais de uma vez: vale a última
  const ultima = new Map<string, (typeof entregas)[number]>();
  for (const e of entregas) ultima.set(e.pedidoId, e);
  for (const e of ultima.values()) {
    const dia = dataNaLoja(e.criadoEm);
    marcar(dia);
    mesDe(dia.slice(0, 7)).delivery += Number(e.pedido.total);
  }
  let salarios = 0;
  let juros = 0;
  for (const c of contas) {
    const dia = dataNaLoja(c.dataPagamento!);
    const valorConta = Number(c.valorPago) + Number(c.juros);
    mesDe(dia.slice(0, 7)).contasPagas += valorConta;
    juros += Number(c.juros);
    if (c.funcionarioId || c.funcionarioExtraId) salarios += Number(c.valorPago);
  }

  const r2 = (n: number) => Math.round(n * 100) / 100;
  const lista = [...meses.values()].sort((a, b) => a.mes.localeCompare(b.mes)).map((m) => {
    const entradas = m.dinheiro + m.pix + m.cartoes + m.ceasa + m.delivery;
    const saidas = m.sangrias + m.contasPagas;
    return {
      mes: m.mes, dinheiro: r2(m.dinheiro), pix: r2(m.pix), cartoes: r2(m.cartoes), ceasa: r2(m.ceasa), delivery: r2(m.delivery),
      sangrias: r2(m.sangrias), contasPagas: r2(m.contasPagas), entradas: r2(entradas), saidas: r2(saidas), liquido: r2(entradas - saidas),
    };
  });
  const soma = (k: keyof (typeof lista)[number]) => r2(lista.reduce((t, m) => t + (m[k] as number), 0));
  return res.json({
    desde: primeiroDia,
    ate: dataNaLoja(new Date()),
    totais: {
      dinheiro: soma("dinheiro"), pix: soma("pix"), cartoes: soma("cartoes"), ceasa: soma("ceasa"), delivery: soma("delivery"),
      entradas: soma("entradas"), sangrias: soma("sangrias"), contasPagas: soma("contasPagas"), salarios: r2(salarios), juros: r2(juros),
      saidas: soma("saidas"), liquido: soma("liquido"),
    },
    meses: lista,
  });
});

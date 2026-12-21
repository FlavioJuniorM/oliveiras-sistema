import express, { Router } from "express";
import { z } from "zod";
import { autenticar } from "../../middlewares/autenticacao";
import { somentePapel } from "../../middlewares/permissoes";
import {
  alterarFuncionario,
  criarFuncionario,
  ErroFuncionario,
  excluirFuncionario,
  listarFuncionarios,
} from "./funcionarios.service";
import {
  alterarSalarioDaSemana,
  desfazerPagamentoDaSemana,
  excluirDesconto,
  folhaDoSabado,
  historicoDoFuncionario,
  lancarDesconto,
  listarDescontos,
  marcarSemanaComoPaga,
} from "./descontos.service";
import { anexarReciboMensal, arquivoReciboMensal, destravarMes, excluirReciboMensal, fecharMes, reciboDoMes, validarMes } from "./fechamentos.service";
import { ErroMesFechado } from "./travaMes";
import { TAMANHO_MAXIMO, TIPOS_ACEITOS, tipoPeloConteudo } from "../anexos/anexos.routes";
import { calcularDireitos, excluirExtra, lancarExtra, listarExtras, marcarFeriasEmDia, TIPOS_EXTRA, TipoExtra } from "./extras.service";

export const funcionariosRouter = Router();
funcionariosRouter.use(autenticar, somentePapel("ADMINISTRATIVO"));

const texto = z.string().max(300).nullable().optional().transform((v) => (v && v.trim() ? v.trim() : null));
const data = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .nullable()
  .optional()
  .transform((v) => (v ? new Date(`${v}T00:00:00Z`) : null));

const funcionarioSchema = z.object({
  nome: z.string().trim().min(2, "Informe o nome do funcionário."),
  funcao: texto,
  telefone: texto,
  endereco: texto,
  cpf: texto,
  rg: texto,
  dataNascimento: data,
  dataAdmissao: data,
  registrado: z.boolean(),
  salario: z.number().positive("Informe o valor pago no sábado."),
  chavePix: texto,
  observacoes: z.string().max(1000).nullable().optional().transform((v) => (v && v.trim() ? v.trim() : null)),
  inicioPagamentos: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Informe o primeiro sábado de pagamento.")
    .transform((v) => new Date(`${v}T00:00:00Z`)),
});

funcionariosRouter.get("/", async (_req, res) => {
  try {
    return res.json(await listarFuncionarios());
  } catch (erro) {
    console.error(erro);
    return res.status(500).json({ erro: "Erro interno ao listar funcionários." });
  }
});

funcionariosRouter.post("/", async (req, res) => {
  const validacao = funcionarioSchema.safeParse(req.body);
  if (!validacao.success) return res.status(400).json({ erro: validacao.error.issues[0].message });
  try {
    return res.status(201).json(await criarFuncionario(validacao.data, req.usuario!.id));
  } catch (erro) {
    console.error(erro);
    return res.status(500).json({ erro: "Erro interno ao cadastrar o funcionário." });
  }
});

funcionariosRouter.put("/:id", async (req, res) => {
  const validacao = funcionarioSchema.extend({ status: z.enum(["ATIVO", "INATIVO"]) }).safeParse(req.body);
  if (!validacao.success) return res.status(400).json({ erro: validacao.error.issues[0].message });
  try {
    return res.json(await alterarFuncionario(req.params.id, validacao.data, req.usuario!.id));
  } catch (erro) {
    if (erro instanceof ErroFuncionario) return res.status(404).json({ erro: erro.message });
    console.error(erro);
    return res.status(500).json({ erro: "Erro interno ao salvar o funcionário." });
  }
});

funcionariosRouter.delete("/:id", async (req, res) => {
  try {
    return res.json(await excluirFuncionario(req.params.id, req.usuario!.id));
  } catch (erro) {
    if (erro instanceof ErroFuncionario) return res.status(404).json({ erro: erro.message });
    console.error(erro);
    return res.status(500).json({ erro: "Erro interno ao salvar o funcionário." });
  }
});

// ───────────── Descontos (adiantamento, vale, carne...) e folha de pagamento ─────────────

const descontoSchema = z.object({
  tipo: z.enum(["ADIANTAMENTO", "VALE", "CARNE", "OUTRO"]),
  data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe o dia em que pegou.").transform((v) => new Date(`${v}T00:00:00Z`)),
  valor: z.number().positive("Informe o valor do desconto.").max(100000),
  descricao: z.string().max(300).nullable().optional().transform((v) => (v && v.trim() ? v.trim() : null)),
  sabado: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional().transform((v) => (v ? new Date(`${v}T00:00:00Z`) : null)),
});

function tratarErro(res: import("express").Response, erro: unknown, mensagem: string) {
  if (erro instanceof ErroFuncionario || erro instanceof ErroMesFechado) return res.status(400).json({ erro: erro.message });
  console.error(erro);
  return res.status(500).json({ erro: mensagem });
}

// GET /funcionarios/folha?sabado=2026-11-21[&funcionarioId=...]
funcionariosRouter.get("/folha", async (req, res) => {
  const sabado = String(req.query.sabado ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(sabado)) return res.status(400).json({ erro: "Informe o sábado." });
  try {
    const funcionarioId = typeof req.query.funcionarioId === "string" && req.query.funcionarioId ? req.query.funcionarioId : undefined;
    return res.json(await folhaDoSabado(new Date(`${sabado}T00:00:00Z`), funcionarioId));
  } catch (erro) {
    return tratarErro(res, erro, "Erro interno ao montar a folha de pagamento.");
  }
});

// ───────────── Recibo do mês e fechamento mensal ─────────────

// GET /funcionarios/mes?mes=2026-12[&funcionarioId=...]
funcionariosRouter.get("/mes", async (req, res) => {
  try {
    const mes = validarMes(String(req.query.mes ?? ""));
    const funcionarioId = typeof req.query.funcionarioId === "string" && req.query.funcionarioId ? req.query.funcionarioId : undefined;
    return res.json(await reciboDoMes(mes, funcionarioId));
  } catch (erro) {
    return tratarErro(res, erro, "Erro interno ao montar o recibo do mês.");
  }
});

// Foto (ou PDF) do recibo do mês assinado — corpo = o arquivo
funcionariosRouter.post(
  "/:id/meses/:mes/recibo",
  express.raw({ type: () => true, limit: TAMANHO_MAXIMO }),
  async (req, res) => {
    const corpo = req.body as Buffer;
    if (!Buffer.isBuffer(corpo) || corpo.length === 0) return res.status(400).json({ erro: "Escolha um arquivo." });
    const tipoMime = tipoPeloConteudo(corpo);
    if (!tipoMime || !TIPOS_ACEITOS.includes(tipoMime)) return res.status(400).json({ erro: "Envie uma foto (JPG, PNG) ou um PDF." });
    let nome = "recibo-do-mes";
    try {
      nome = decodeURIComponent(String(req.header("x-nome-arquivo") ?? nome));
    } catch {
      // nome inválido: usa o padrão
    }
    nome = nome.replace(/[\\/\r\n]/g, "_").slice(0, 120) || "recibo-do-mes";
    try {
      return res.status(201).json(await anexarReciboMensal(req.params.id, req.params.mes, { dados: corpo, nome, tipoMime }, req.usuario!.id));
    } catch (erro) {
      return tratarErro(res, erro, "Erro interno ao salvar o recibo do mês.");
    }
  }
);

funcionariosRouter.get("/recibos-mensais/:anexoId", async (req, res) => {
  try {
    const anexo = await arquivoReciboMensal(req.params.anexoId);
    if (!anexo) return res.status(404).json({ erro: "Arquivo não encontrado." });
    res.setHeader("Content-Type", anexo.tipoMime);
    res.setHeader("Content-Disposition", `inline; filename*=UTF-8''${encodeURIComponent(anexo.nome)}`);
    res.setHeader("Cache-Control", "private, max-age=3600");
    return res.send(Buffer.from(anexo.dados));
  } catch (erro) {
    return tratarErro(res, erro, "Erro interno ao abrir o arquivo.");
  }
});

funcionariosRouter.delete("/recibos-mensais/:anexoId", async (req, res) => {
  try {
    await excluirReciboMensal(req.params.anexoId, req.usuario!.id);
    return res.status(204).end();
  } catch (erro) {
    return tratarErro(res, erro, "Erro interno ao excluir o recibo.");
  }
});

funcionariosRouter.post("/:id/meses/:mes/fechar", async (req, res) => {
  try {
    await fecharMes(req.params.id, req.params.mes, req.usuario!.id);
    return res.json({ ok: true });
  } catch (erro) {
    return tratarErro(res, erro, "Erro interno ao fechar o mês.");
  }
});

funcionariosRouter.post("/:id/meses/:mes/destravar", async (req, res) => {
  const v = z.object({ motivo: z.string().max(300).nullable().optional() }).safeParse(req.body ?? {});
  if (!v.success) return res.status(400).json({ erro: "Motivo muito longo." });
  try {
    await destravarMes(req.params.id, req.params.mes, v.data.motivo?.trim() || null, req.usuario!.id);
    return res.json({ ok: true });
  } catch (erro) {
    return tratarErro(res, erro, "Erro interno ao destravar o mês.");
  }
});

funcionariosRouter.get("/:id/descontos", async (req, res) => {
  try {
    return res.json(await listarDescontos(req.params.id));
  } catch (erro) {
    return tratarErro(res, erro, "Erro interno ao listar os descontos.");
  }
});

funcionariosRouter.post("/:id/descontos", async (req, res) => {
  const validacao = descontoSchema.safeParse(req.body);
  if (!validacao.success) return res.status(400).json({ erro: validacao.error.issues[0].message });
  try {
    return res.status(201).json(await lancarDesconto(req.params.id, validacao.data, req.usuario!.id));
  } catch (erro) {
    return tratarErro(res, erro, "Erro interno ao lançar o desconto.");
  }
});

funcionariosRouter.delete("/descontos/:descontoId", async (req, res) => {
  try {
    await excluirDesconto(req.params.descontoId, req.usuario!.id);
    return res.status(204).end();
  } catch (erro) {
    return tratarErro(res, erro, "Erro interno ao excluir o desconto.");
  }
});

funcionariosRouter.get("/:id/historico", async (req, res) => {
  try {
    return res.json(await historicoDoFuncionario(req.params.id));
  } catch (erro) {
    return tratarErro(res, erro, "Erro interno ao carregar o histórico.");
  }
});

// ───────────── Acertos da semana (semana atual e a passada) ─────────────

funcionariosRouter.patch("/pagamentos/:contaId", async (req, res) => {
  const v = z.object({ salarioBruto: z.number().min(0).max(1_000_000) }).safeParse(req.body);
  if (!v.success) return res.status(400).json({ erro: "Informe o salário da semana." });
  try {
    await alterarSalarioDaSemana(req.params.contaId, v.data.salarioBruto, req.usuario!.id);
    return res.json({ ok: true });
  } catch (erro) {
    return tratarErro(res, erro, "Erro interno ao alterar o salário da semana.");
  }
});

funcionariosRouter.post("/pagamentos/:contaId/pagar", async (req, res) => {
  const v = z
    .object({
      formaPagamento: z.string().min(1).max(40),
      dataPagamento: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    })
    .safeParse(req.body);
  if (!v.success) return res.status(400).json({ erro: "Informe a forma e o dia do pagamento." });
  try {
    // meio-dia de Brasília, para a data não “voltar” um dia
    await marcarSemanaComoPaga(req.params.contaId, v.data.formaPagamento, new Date(`${v.data.dataPagamento}T15:00:00Z`), req.usuario!.id);
    return res.json({ ok: true });
  } catch (erro) {
    return tratarErro(res, erro, "Erro interno ao marcar o pagamento.");
  }
});

funcionariosRouter.post("/pagamentos/:contaId/desfazer", async (req, res) => {
  try {
    await desfazerPagamentoDaSemana(req.params.contaId, req.usuario!.id);
    return res.json({ ok: true });
  } catch (erro) {
    return tratarErro(res, erro, "Erro interno ao desfazer o pagamento.");
  }
});

// ───────────── Pagamentos extras (caixinha, bônus, 13º, férias...) ─────────────

const extraSchema = z.object({
  tipo: z.enum(Object.keys(TIPOS_EXTRA) as [TipoExtra, ...TipoExtra[]]),
  valor: z.number().positive("Informe o valor.").max(1_000_000),
  data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data."),
  descricao: texto,
  pago: z.boolean().default(true),
  formaPagamento: z.string().max(40).nullable().optional(),
});

funcionariosRouter.get("/:id/extras", async (req, res) => {
  try { return res.json(await listarExtras(req.params.id)); }
  catch (erro) { return tratarErro(res, erro, "Erro ao listar os pagamentos extras."); }
});

funcionariosRouter.post("/:id/extras", async (req, res) => {
  const validacao = extraSchema.safeParse(req.body);
  if (!validacao.success) return res.status(400).json({ erro: validacao.error.issues[0].message });
  try { return res.status(201).json(await lancarExtra(req.params.id, validacao.data, req.usuario!.id)); }
  catch (erro) { return tratarErro(res, erro, "Erro ao lançar o pagamento extra."); }
});

funcionariosRouter.delete("/extras/:contaId", async (req, res) => {
  try { await excluirExtra(req.params.contaId, req.usuario!.id); return res.status(204).end(); }
  catch (erro) { return tratarErro(res, erro, "Erro ao excluir o pagamento extra."); }
});

funcionariosRouter.get("/:id/direitos", async (req, res) => {
  try { return res.json(await calcularDireitos(req.params.id)); }
  catch (erro) { return tratarErro(res, erro, "Erro ao calcular 13º e férias."); }
});

funcionariosRouter.post("/:id/ferias-em-dia", async (req, res) => {
  const ate = String(req.body?.ate ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ate)) return res.status(400).json({ erro: "Informe a data." });
  try { await marcarFeriasEmDia(req.params.id, ate, req.usuario!.id); return res.status(204).end(); }
  catch (erro) { return tratarErro(res, erro, "Erro ao marcar as férias."); }
});

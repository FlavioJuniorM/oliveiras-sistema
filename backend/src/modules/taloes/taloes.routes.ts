import { Router, type Response } from "express";
import { z } from "zod";
import { autenticar } from "../../middlewares/autenticacao";
import { somentePapel } from "../../middlewares/permissoes";
import { ErroPedido } from "../pedidos/pedidos.service";
import { acertarTalao, criarTalao, listarTaloes, obterTalao } from "./taloes.service";

/** Talão digital das entregas (só administrativo). */
export const taloesRouter = Router();
taloesRouter.use(autenticar, somentePapel("ADMINISTRATIVO"));

const tratarErro = (res: Response, erro: unknown, padrao: string) => {
  if (erro instanceof ErroPedido) return res.status(400).json({ erro: erro.message });
  console.error(erro);
  return res.status(500).json({ erro: padrao });
};

const talaoSchema = z.object({
  clienteId: z.string({ required_error: "Escolha o cliente." }).uuid("Escolha o cliente da lista."),
  itens: z
    .array(
      z.object({
        produtoId: z.string().uuid("Escolha a carne da lista em todas as linhas."),
        quantidade: z.number().positive("Quantidade precisa ser maior que zero.").max(100_000),
        valorUnitario: z.number().nonnegative("Valor unitário inválido.").max(1_000_000),
      })
    )
    .min(1, "O talão precisa de ao menos um item.")
    .max(60, "Máximo de 60 itens por talão."),
  observacao: z.string().max(300).nullable().optional(),
});

taloesRouter.get("/", async (req, res) => {
  try { return res.json(await listarTaloes(typeof req.query.data === "string" ? req.query.data : undefined)); }
  catch (erro) { return tratarErro(res, erro, "Erro interno ao listar os talões."); }
});

taloesRouter.get("/:id", async (req, res) => {
  try { return res.json(await obterTalao(req.params.id)); }
  catch (erro) { return tratarErro(res, erro, "Erro interno ao abrir o talão."); }
});

taloesRouter.post("/", async (req, res) => {
  const validacao = talaoSchema.safeParse(req.body);
  if (!validacao.success) return res.status(400).json({ erro: validacao.error.issues[0].message });
  try { return res.status(201).json(await criarTalao(validacao.data, req.usuario!.id)); }
  catch (erro) { return tratarErro(res, erro, "Erro interno ao salvar o talão."); }
});

const acertoSchema = z.object({
  situacao: z.enum(["PAGOU_TUDO", "PAGOU_PARTE", "NAO_PAGOU"]),
  valor: z.number().positive().max(10_000_000).optional(),
  forma: z.enum(["DINHEIRO", "PIX", "CARTAO_DEBITO", "CARTAO_CREDITO", "TRANSFERENCIA", "BOLETO", "OUTROS"]).optional(),
  dataRecebimento: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data do recebimento inválida.").optional(),
});

taloesRouter.post("/:id/acerto", async (req, res) => {
  const validacao = acertoSchema.safeParse(req.body);
  if (!validacao.success) return res.status(400).json({ erro: validacao.error.issues[0].message });
  try { return res.json(await acertarTalao(req.params.id, validacao.data, req.usuario!.id)); }
  catch (erro) { return tratarErro(res, erro, "Erro interno ao registrar o acerto."); }
});

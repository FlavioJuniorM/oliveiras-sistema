import { Router } from "express";
import { autenticar } from "../../middlewares/autenticacao";
import { somentePapel } from "../../middlewares/permissoes";
import { obterDashboard } from "./dashboard.service";
import { painelDeHoje } from "./hoje.service";

export const dashboardRouter = Router();

// Dashboard é uma visão administrativa completa (seção 3) — restrito a ADMINISTRATIVO
dashboardRouter.get("/", autenticar, somentePapel("ADMINISTRATIVO"), async (_req, res) => {
  const dados = await obterDashboard();
  return res.json(dados);
});

// Painel "Hoje": o essencial do dia numa tela só
dashboardRouter.get("/hoje", autenticar, somentePapel("ADMINISTRATIVO"), async (_req, res) => {
  try {
    return res.json(await painelDeHoje());
  } catch (erro) {
    console.error(erro);
    return res.status(500).json({ erro: "Não foi possível montar o painel de hoje." });
  }
});

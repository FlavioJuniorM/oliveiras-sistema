import { formatarDataCalendario, formatarMoeda } from "./formatadores";
import { pixCopiaECola } from "./pix";

/** Número para o link do WhatsApp: só dígitos, com 55 na frente. Vazio se não der para usar. */
export function numeroWhatsapp(telefone?: string | null) {
  const d = (telefone ?? "").replace(/\D/g, "");
  if (d.length === 10 || d.length === 11) return `55${d}`;
  if ((d.length === 12 || d.length === 13) && d.startsWith("55")) return d;
  return "";
}

/**
 * Link do WhatsApp com a cobrança pronta: comanda, valor em aberto, vencimento e o Pix copia e cola
 * já com o valor. Sem telefone, abre o WhatsApp para escolher o contato.
 */
export function linkCobranca(dados: { telefone?: string | null; cliente: string; numero: string; saldo: number; vencimento: string }) {
  const nome = dados.cliente.split(" ")[0];
  const venceu = dados.vencimento.slice(0, 10) < new Date().toISOString().slice(0, 10);
  const texto =
    `Olá, ${nome}! Aqui é da Casa de Carnes Oliveiras.\n\n` +
    `Passando para lembrar da comanda ${dados.numero}: ficou ${formatarMoeda(dados.saldo)} em aberto, ` +
    `${venceu ? "com vencimento em" : "que vence em"} ${formatarDataCalendario(dados.vencimento)}.\n\n` +
    `Para pagar por Pix, é só copiar o código abaixo no app do banco (o valor já vem preenchido):\n\n` +
    `${pixCopiaECola(dados.saldo)}\n\n` +
    `Se já pagou, pode desconsiderar e nos mandar o comprovante. Obrigado!`;
  const numero = numeroWhatsapp(dados.telefone);
  return numero ? `https://wa.me/${numero}?text=${encodeURIComponent(texto)}` : `https://wa.me/?text=${encodeURIComponent(texto)}`;
}

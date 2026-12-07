/**
 * PDF do "Lançamento do caixa da loja" de um mês (A4 em pé), para imprimir.
 * Resumo do mês (dinheiro, Pix, cartões, CEASA, delivery, sangrias, contas pagas, entradas, saídas, líquido)
 * e a tabela dia a dia. Carregado só quando a pessoa toca em "Imprimir mês".
 */
import { jsPDF } from "jspdf";
import { autoTable } from "jspdf-autotable";

export interface DadosCaixaMes {
  titulo: string; // "Dezembro 2026"
  dias: { data: string; dinheiro: number; pix: number; cartoes: number; ceasa: number; delivery: number; sangrias: number }[];
  sangriasGerais: { valor: number; descricao: string | null }[];
  contasPagas: { total: number; quantidade: number; salarios: number; juros: number };
}

type RGB = [number, number, number];
const VINHO: RGB = [139, 13, 31];
const VERDE: RGB = [25, 135, 84];
const VERMELHO: RGB = [200, 16, 46];
const TINTA: RGB = [17, 17, 17];
const CINZA: RGB = [107, 107, 107];
const LINHA: RGB = [229, 229, 229];
const FUNDO: RGB = [246, 245, 242];
const M = 12;
const LARGURA = 210;
const UTIL = LARGURA - M * 2;

const moeda = (v: number) => `R$ ${v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const limpar = (t: string) => t.replace(/[−–]/g, "-").replace(/[^\x20-\x7E -ÿ—•×÷…“”‘’]/g, "");
const DIAS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const diaBR = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)} ${DIAS[new Date(`${iso}T12:00:00Z`).getUTCDay()]}`;

export async function gerarPdfCaixaMes(d: DadosCaixaMes) {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const soma = (k: keyof DadosCaixaMes["dias"][number]) => d.dias.reduce((t, x) => t + (x[k] as number), 0);
  const dinheiro = soma("dinheiro"), pix = soma("pix"), cartoes = soma("cartoes"), ceasa = soma("ceasa"), delivery = soma("delivery");
  const sangriasDia = soma("sangrias");
  const sangriasGerais = d.sangriasGerais.reduce((t, s) => t + s.valor, 0);
  const entradas = dinheiro + pix + cartoes + ceasa + delivery;
  const saidas = sangriasDia + sangriasGerais + d.contasPagas.total;
  const liquido = entradas - saidas;

  // Cabeçalho
  doc.setFillColor(...VINHO);
  doc.rect(0, 0, LARGURA, 24, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(15);
  doc.text(limpar("CASA DE CARNES OLIVEIRAS"), M, 10.5);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.text(limpar(`Lançamentos do caixa da loja — ${d.titulo}`), M, 17.5);
  doc.setFontSize(8);
  doc.text(limpar(`Impresso em ${new Date().toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}`), LARGURA - M, 17.5, { align: "right" });

  // Resumo em 3 colunas: entradas | saídas | líquido
  let y = 31;
  const col = (UTIL - 8) / 3;
  const bloco = (x: number, titulo: string, linhas: [string, number][], total: number, corTotal: RGB) => {
    doc.setDrawColor(...LINHA);
    doc.setFillColor(...FUNDO);
    doc.roundedRect(x, y, col, 58, 2, 2, "FD");
    doc.setTextColor(...CINZA);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.text(limpar(titulo.toUpperCase()), x + 4, y + 6);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    linhas.forEach(([rotulo, valor], i) => {
      const ly = y + 13 + i * 6.2;
      doc.setTextColor(...TINTA);
      doc.text(limpar(rotulo), x + 4, ly);
      doc.text(limpar(moeda(valor)), x + col - 4, ly, { align: "right" });
    });
    doc.setDrawColor(...LINHA);
    doc.line(x + 4, y + 47, x + col - 4, y + 47);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(...corTotal);
    doc.text(limpar(moeda(total)), x + col - 4, y + 54, { align: "right" });
    doc.setFontSize(8);
    doc.setTextColor(...CINZA);
    doc.text("TOTAL", x + 4, y + 54);
  };
  bloco(M, "Entradas", [["Dinheiro", dinheiro], ["Pix", pix], ["Cartões", cartoes], ["CEASA", ceasa], ["Delivery (comandas)", delivery]], entradas, VERDE);
  bloco(M + col + 4, "Saídas", [["Sangrias do dia a dia", sangriasDia], ["Sangria geral do mês", sangriasGerais], [`Contas pagas (${d.contasPagas.quantidade})`, d.contasPagas.total]], saidas, VERMELHO);
  // Líquido em destaque
  const xl = M + (col + 4) * 2;
  doc.setFillColor(...TINTA);
  doc.roundedRect(xl, y, col, 58, 2, 2, "F");
  doc.setTextColor(200, 200, 200);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.text(limpar("VALOR LÍQUIDO DO MÊS"), xl + 4, y + 6);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.text(limpar("entradas - saídas"), xl + 4, y + 11);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(17);
  doc.setTextColor(liquido < 0 ? 255 : 255, liquido < 0 ? 140 : 255, liquido < 0 ? 140 : 255);
  doc.text(limpar(moeda(liquido)), xl + col / 2, y + 32, { align: "center" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(200, 200, 200);
  const extras = [
    d.contasPagas.salarios > 0 ? `Salários nas contas pagas: ${moeda(d.contasPagas.salarios)}` : "",
    d.contasPagas.juros > 0 ? `Juros/multas: ${moeda(d.contasPagas.juros)}` : "",
  ].filter(Boolean);
  extras.forEach((t, i) => doc.text(limpar(t), xl + col / 2, y + 44 + i * 4.5, { align: "center" }));
  y += 66;

  if (d.sangriasGerais.length) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(...CINZA);
    const texto = `Sangria geral do mês: ${d.sangriasGerais.map((s) => `${moeda(s.valor)}${s.descricao ? ` (${s.descricao})` : ""}`).join(" + ")}`;
    const linhas = doc.splitTextToSize(limpar(texto), UTIL);
    doc.text(linhas, M, y);
    y += linhas.length * 3.6 + 2;
  }

  // Tabela dia a dia
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(...TINTA);
  doc.text("DIA A DIA", M, y + 2);
  y += 4;
  const linhasTabela = d.dias.map((x) => {
    const ent = x.dinheiro + x.pix + x.cartoes + x.ceasa + x.delivery;
    return [diaBR(x.data), moeda(x.dinheiro), moeda(x.pix), moeda(x.cartoes), moeda(x.ceasa), moeda(x.delivery), moeda(ent), x.sangrias ? `- ${moeda(x.sangrias)}` : "-", moeda(ent - x.sangrias)];
  });
  autoTable(doc, {
    startY: y,
    head: [["Dia", "Dinheiro", "Pix", "Cartões", "CEASA", "Delivery", "Entradas", "Sangrias", "Saldo do dia"].map(limpar)],
    body: linhasTabela.map((l) => l.map(limpar)),
    foot: [[
      "Total", moeda(dinheiro), moeda(pix), moeda(cartoes), moeda(ceasa), moeda(delivery), moeda(entradas),
      sangriasDia ? `- ${moeda(sangriasDia)}` : "-", moeda(entradas - sangriasDia),
    ].map(limpar)],
    margin: { left: M, right: M, bottom: 14 },
    theme: "plain",
    styles: { font: "helvetica", fontSize: 7.4, cellPadding: { top: 1.3, bottom: 1.3, left: 1.2, right: 1.2 }, textColor: TINTA, lineColor: LINHA, lineWidth: { bottom: 0.15 }, halign: "right" },
    headStyles: { fontStyle: "bold", fontSize: 7, textColor: CINZA, fillColor: FUNDO, lineWidth: 0 },
    footStyles: { fontStyle: "bold", fillColor: FUNDO, textColor: TINTA },
    columnStyles: { 0: { halign: "left", cellWidth: 19 }, 6: { fontStyle: "bold" }, 7: { textColor: VERMELHO }, 8: { fontStyle: "bold" } },
    didParseCell: (c) => { if (c.column.index === 0) c.cell.styles.halign = "left"; },
  });
  let fimY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 5;
  if (fimY > 280) { doc.addPage(); fimY = 16; }
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(...CINZA);
  const obs = `A tabela mostra só os dias com movimento. Contas pagas (${moeda(d.contasPagas.total)}) e a sangria geral (${moeda(sangriasGerais)}) entram nas saídas do mês, não em um dia específico.`;
  doc.text(doc.splitTextToSize(limpar(obs), UTIL), M, fimY);

  // Rodapé com páginas
  const total = doc.getNumberOfPages();
  for (let i = 1; i <= total; i++) {
    doc.setPage(i);
    doc.setFontSize(7);
    doc.setTextColor(...CINZA);
    doc.text(`${i}/${total}`, LARGURA - M, 292, { align: "right" });
  }
  doc.save(`caixa-${d.titulo.toLowerCase().replace(/\s+/g, "-")}.pdf`);
}

/**
 * Pix "copia e cola" (BR Code estático, padrão do Banco Central) da chave CNPJ da loja.
 * Com valor: o app do banco já abre com o valor preenchido.
 */
export const CHAVE_PIX = "30433998000189"; // CNPJ 30.433.998/0001-89
export const NOME_PIX = "CASA DE CARNES OLIVEIRAS"; // até 25 letras, sem acento
export const CIDADE_PIX = "OSASCO";

function campo(id: string, valor: string) {
  return `${id}${String(valor.length).padStart(2, "0")}${valor}`;
}

function crc16(texto: string) {
  let crc = 0xffff;
  for (let i = 0; i < texto.length; i++) {
    crc ^= texto.charCodeAt(i) << 8;
    for (let b = 0; b < 8; b++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

export function pixCopiaECola(valor?: number) {
  const conta = campo("00", "BR.GOV.BCB.PIX") + campo("01", CHAVE_PIX);
  const corpo =
    campo("00", "01") +
    campo("26", conta) +
    campo("52", "0000") +
    campo("53", "986") +
    (valor && valor > 0 ? campo("54", valor.toFixed(2)) : "") +
    campo("58", "BR") +
    campo("59", NOME_PIX) +
    campo("60", CIDADE_PIX) +
    campo("62", campo("05", "***")) +
    "6304";
  return corpo + crc16(corpo);
}

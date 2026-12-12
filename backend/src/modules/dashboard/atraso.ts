/**
 * Comanda em aberto que já passou do dia dela:
 * - encomenda (dataAgendada) com data anterior a hoje;
 * - comanda sem data marcada, anotada antes de hoje.
 */
export function comandaAtrasada(p: { dataAgendada: Date | null; criadoEm: Date }, inicioDoDia: Date, hoje: Date) {
  return p.dataAgendada ? p.dataAgendada.getTime() < hoje.getTime() : p.criadoEm.getTime() < inicioDoDia.getTime();
}

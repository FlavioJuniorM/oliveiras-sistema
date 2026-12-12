import assert from "node:assert/strict";
import test from "node:test";
import { comandaAtrasada } from "../src/modules/dashboard/atraso";
import { hojeCalendario, inicioDoDiaNaLoja } from "../src/shared/datas";

// Sábado 12/12/2026, 11h em Brasília
const agora = new Date("2026-12-12T14:00:00Z");
const hoje = hojeCalendario(agora);
const inicio = inicioDoDiaNaLoja(agora);

test("encomenda de ontem ainda aberta está atrasada", () => {
  assert.equal(comandaAtrasada({ dataAgendada: new Date("2026-12-11T00:00:00Z"), criadoEm: new Date("2026-12-09T15:00:00Z") }, inicio, hoje), true);
});

test("encomenda para hoje ou para depois não está atrasada", () => {
  assert.equal(comandaAtrasada({ dataAgendada: new Date("2026-12-12T00:00:00Z"), criadoEm: new Date("2026-12-09T15:00:00Z") }, inicio, hoje), false);
  assert.equal(comandaAtrasada({ dataAgendada: new Date("2026-12-18T00:00:00Z"), criadoEm: new Date("2026-12-11T15:00:00Z") }, inicio, hoje), false);
});

test("comanda sem data marcada atrasa quando foi anotada antes de hoje (horário de Brasília)", () => {
  // 11/12 23h em Brasília = 12/12 02h UTC: ainda é dia 11 na loja
  assert.equal(comandaAtrasada({ dataAgendada: null, criadoEm: new Date("2026-12-12T02:00:00Z") }, inicio, hoje), true);
  // 12/12 00h30 em Brasília: já é hoje
  assert.equal(comandaAtrasada({ dataAgendada: null, criadoEm: new Date("2026-12-12T03:30:00Z") }, inicio, hoje), false);
});

-- Preços pedidos pelo dono em 02/12/2026. Só atualiza o preço de 2 produtos.
UPDATE "produtos" SET "preco" = 39.99 WHERE "codigo" = '000000000024' AND "nome" = 'PICADAO';       -- era 44,98
UPDATE "produtos" SET "preco" = 44.99 WHERE "codigo" = '000000000031' AND "nome" = 'BIFE ESPECIAL'; -- era 39,99

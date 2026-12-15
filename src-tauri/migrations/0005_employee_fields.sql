-- Kima RH — novos campos da ficha de funcionário.
-- SQLite guarda as colunas básicas; os restantes campos vivem no snapshot JSON.
-- `location` deixa de ser usada (mantida na tabela por compatibilidade).

ALTER TABLE employees ADD COLUMN allowance REAL;
ALTER TABLE employees ADD COLUMN bonus REAL;

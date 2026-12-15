-- Kima RH — subsídios extras com nome livre (ex.: Transporte) na ficha.
-- Guardados como JSON: [{"id":"...","label":"Transporte","amount":150000}]

ALTER TABLE employees ADD COLUMN extra_allowances TEXT;

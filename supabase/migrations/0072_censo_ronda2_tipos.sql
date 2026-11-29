-- Ronda 2 del censo (docs/decisiones/2026-11-29-ronda-nocturna.md): tipos nuevos, en su propio
-- archivo porque un valor agregado con ALTER TYPE ... ADD VALUE no se puede usar en la misma
-- transacción, y 0073–0075 ya lo usan. Corre limpio encima de datos existentes (solo agrega).
--
-- registro_invalido: la estancia sale del censo SIN egreso clínico: un ingreso anulado en sus
-- primeros minutos o un retiro "por error" del jefe. No es alta, defunción, traslado ni alta
-- voluntaria, y ninguna estadística lo cuenta (estancias.invalidada_*, 0073).
alter type public.tipo_egreso add value if not exists 'registro_invalido';

create type public.invalidacion_estancia as enum ('anulado', 'error');
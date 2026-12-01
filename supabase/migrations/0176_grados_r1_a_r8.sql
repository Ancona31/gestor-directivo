-- Grados de residencia R1 a R8 (decisión del dueño, 30 nov): ortopedia llega a R4, pero otras
-- especialidades tienen R5–R8. Solo se amplía el check de residentes.grado (0171); lo que ya
-- estaba guardado sigue siendo válido. Idempotente.
alter table public.residentes drop constraint if exists residentes_grado_check;
alter table public.residentes
  add constraint residentes_grado_check
  check (grado in ('R1', 'R2', 'R3', 'R4', 'R5', 'R6', 'R7', 'R8'));

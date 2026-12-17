-- El complemento diagnóstico es obligatorio al ingresar (decisión de Ángel, 17-dic).
--
-- Hasta hoy la regla solo se cuidaba en TypeScript (src/lib/datos/censo/ingreso-completo.ts):
-- app.fn_ingresar_paciente aceptaba el ingreso con solo el código CIE-10. Desde aquí la base lo
-- rechaza para cualquier llamador, con la misma medida que app.fn_corregir_diagnostico (0101) y que
-- `complementoValido` de src/lib/dominio/censo/diagnostico.ts: de 3 a 300 letras, sin contar
-- espacios de más. El código CIE-10 sigue pudiendo quedar para después.
--
-- La comprobación va después de la repetición por clave de idempotencia: reintentar un ingreso ya
-- hecho sigue contestando lo mismo. No toca estancias existentes (las de antes sin complemento
-- conservan su pendiente «Escribir complemento diagnóstico»).
--
-- El complemento se guarda como se mide, sin espacios de más (igual que fn_corregir_diagnostico):
-- así un texto que cabe en 300 letras nunca choca con el tope de la columna.
--
-- La función se reescribe sobre su definición vigente (como en 0558) para no copiar su cuerpo.
do $$
declare
  f regprocedure;
  def text;
  viejo constant text := $v$  if v_cie10 is null and length(trim(coalesce(p_diagnostico_texto, ''))) = 0 then
    raise exception 'Falta el diagnóstico' using errcode = '22023';
  end if;$v$;
  nuevo constant text := $v$  if length(regexp_replace(trim(coalesce(p_diagnostico_texto, '')), '\s+', ' ', 'g')) < 3 then
    raise exception 'Falta el complemento diagnóstico' using errcode = '22023';
  end if;
  if length(regexp_replace(trim(coalesce(p_diagnostico_texto, '')), '\s+', ' ', 'g')) > 300 then
    raise exception 'El complemento diagnóstico es muy largo (máximo 300 caracteres)' using errcode = '22023';
  end if;$v$;
  guarda_viejo constant text := $v$nullif(trim(p_diagnostico_texto), '')$v$;
  guarda_nuevo constant text := $v$nullif(regexp_replace(trim(p_diagnostico_texto), '\s+', ' ', 'g'), '')$v$;
begin
  select p.oid::regprocedure into strict f
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'app' and p.proname = 'fn_ingresar_paciente';
  def := pg_get_functiondef(f);
  if position(viejo in def) = 0 then
    raise exception 'app.fn_ingresar_paciente cambió: revisa la comprobación del diagnóstico';
  end if;
  if position(guarda_viejo in def) = 0 then
    raise exception 'app.fn_ingresar_paciente cambió: revisa cómo guarda el complemento';
  end if;
  execute replace(replace(def, viejo, nuevo), guarda_viejo, guarda_nuevo);
end $$;

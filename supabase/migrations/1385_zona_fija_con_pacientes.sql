-- 1385 · Base: la hora de un hospital ya no se cambia cuando tiene un paciente o una cirugía.
-- Origen: docs/propuestas/fase-2-hospitales-y-hora.md §7 (Ángel, 26-dic-2026).
--
-- El hospital nace con su hora y solo se corrige mientras esté vacío, en todos sus servicios. Después lo impide la base,
-- también a la clave de servicio. Los demás datos de la unidad, y la misma zona, se guardan como siempre.
--
-- Qué cuenta, aunque esté egresado, cancelado o anulado, porque ya tiene fechas puestas con esa hora:
--   · pacientes: de aquí cuelgan la estancia y la cirugía del servicio, que no existen sin su paciente;
--   · las cirugías que no pasan por ahí: las de otros servicios del hospital, las pendientes de programar en la colegiada
--     y las suspendidas que se anotan a mano.
--
-- A la vez: guardar cualquiera de esos renglones ya aparta la unidad (for key share, por su llave a unidades) y así se
-- queda hasta que termina. Cambiar la zona no choca con eso; por eso aquí se pide «for update», que espera a los que están
-- entrando y hace esperar a los que lleguen, y hasta entonces se busca. Los ingresos no cargan con ningún candado nuevo.
--
-- Varias unidades: cada una se revisa sola; los pacientes de otra no cuentan.

create function app.unidad_zona_fija() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  -- Con una foto fija de la base no se vería al paciente que se acaba de guardar.
  if current_setting('transaction_isolation') not in ('read committed', 'read uncommitted') then
    raise exception 'La hora del hospital se cambia en una transacción normal (read committed)'
      using errcode = '25001', hint = 'zona_fija';
  end if;
  perform from public.unidades u where u.id = old.id for update;
  if exists (select from public.pacientes x where x.unidad_id = old.id)
     or exists (select from public.cirugias_otros_servicios x where x.unidad_id = old.id)
     or exists (select from public.colegiada_pendientes x where x.unidad_id = old.id)
     or exists (select from public.colegiada_suspendidas_mano x where x.unidad_id = old.id) then
    raise exception 'La hora del hospital ya no se puede cambiar: ya tiene pacientes o cirugías registrados'
      using errcode = '23514', table = 'unidades', constraint = 'unidades_zona_fija', hint = 'zona_fija';
  end if;
  return new;
end $$;
revoke all on function app.unidad_zona_fija() from public, anon, authenticated, service_role;

-- Después de zona_de_mexico (van en orden alfabético): una zona que no existe se rechaza sin buscar pacientes.
create trigger zona_fija before update on public.unidades
  for each row when (old.zona_horaria is distinct from new.zona_horaria)
  execute function app.unidad_zona_fija();

comment on column public.unidades.zona_horaria is
  'Zona IANA de la unidad, una de app.es_zona_de_mexico. No se cambia si la unidad ya tiene pacientes o cirugías (1385). El valor por omisión es provisional: se quita en la fase 6, cuando se elija al dar de alta la unidad.';

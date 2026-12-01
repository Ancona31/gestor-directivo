-- «Egresos de hoy» en el censo (decisión del dueño, 1 dic, cierre de Piso 3):
--
--   Un filtro del censo que lista los egresos del día natural (00:00–24:00 en la zona de la unidad
--   del servicio): cama que tenía, paciente, NSS, diagnóstico, tipo de egreso, hora REAL del egreso
--   (0215), la marca «registrado después» y quién lo registró. Solo lectura. Excluye el registro
--   inválido. El conteo «Egresos» del pie del censo sale de esta misma lista. El impreso no cambia
--   (sigue con la bitácora de las 07:00 de app.censo_del_dia).
--
-- 1. estancias.egreso_registrado_por (nueva): quién registró el egreso. La pone SOLO el disparador
--    de 0215 (app.estancia_egreso_sello), con la persona de la sesión cuando es del mismo servicio
--    (la computadora del piso sin nombre, la siembra o una tarea programada la dejan nula). El
--    cliente no la manda ni la puede escribir (no hay grant de update en esa columna). Deshacer el
--    egreso la borra con la hora. Los egresos anteriores a esta migración no la tienen (no se
--    inventa).
-- 2. app.egresos_de_hoy() y app.egresos_de_la_guardia(): lecturas aparte (no tocan app.censo_fila
--    ni app.censo_del_dia). El servicio sale de la sesión en su primera línea; la zona, de la unidad
--    del servicio (app.zona_horaria_servicio), nunca escrita. Traen también, marcados
--    ('salio_antes'), los egresos REGISTRADOS en el periodo con hora real anterior (auditoría de
--    cierre de Piso, hallazgo 7): un egreso registrado tarde nunca queda invisible.

-- ── 1. Quién registró el egreso ────────────────────────────────────────────────
alter table public.estancias add column if not exists egreso_registrado_por uuid;
alter table public.estancias drop constraint if exists estancias_egreso_registrado_por_fk;
alter table public.estancias add constraint estancias_egreso_registrado_por_fk
  foreign key (egreso_registrado_por, servicio_id) references public.personal (id, servicio_id);
comment on column public.estancias.egreso_registrado_por is
  'Quién registró el egreso (lo pone el disparador estancia_egreso_sello con la persona de la sesión; nula sin nombre).';

-- Igual que 0215, más quién lo registró (solo si la persona es del servicio de la estancia).
create or replace function app.estancia_egreso_sello() returns trigger
language plpgsql as $$
begin
  if new.egreso_en is null then
    new.egreso_capturado_en := null;
    new.egreso_registrado_por := null;
  elsif tg_op = 'INSERT' or old.egreso_en is null then
    new.egreso_capturado_en := greatest(now(), new.egreso_en);
    new.egreso_registrado_por := (select p.id from public.personal p
                                   where p.id = app.personal_actual() and p.servicio_id = new.servicio_id);
  else
    new.egreso_capturado_en := old.egreso_capturado_en;
    new.egreso_registrado_por := old.egreso_registrado_por;
  end if;
  return new;
end $$;
revoke all on function app.estancia_egreso_sello() from public, anon, authenticated, service_role;


-- ── 2. Las listas ──────────────────────────────────────────────────────────────
-- Auditoría de cierre de Piso, hallazgo 7: un egreso registrado tarde con hora real de un día
-- anterior (p. ej. a las 09:09 con hora 06:09 de ayer) no debe quedar invisible. La lista de un
-- periodo trae los egresos cuya hora REAL cae en él y, marcados aparte ('salio_antes'), los que se
-- REGISTRARON en él con hora real anterior. Interna: la llaman las dos de abajo.
create index if not exists estancias_egreso_captura
  on public.estancias (servicio_id, egreso_capturado_en) where egreso_capturado_en is not null;

create or replace function app.egresos_entre(p_servicio uuid, p_desde timestamptz, p_hasta timestamptz)
returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'estancia_id', e.id,
           'cama', e.cama,
           'cama_ajena', e.cama_ajena,
           'nombre', pa.nombre_completo,
           'nss', pa.nss,
           'nss_completo', app.nss_completo(pa.nss),
           'agregado', pa.agregado,
           'diagnostico', jsonb_build_object(
             'cie10', e.diagnostico_cie10, 'texto', e.diagnostico_texto, 'lado', e.lado,
             'descripcion', (select d.descripcion from public.cat_diagnosticos d
                              where d.cie10 = e.diagnostico_cie10)),
           'egreso_tipo', e.egreso_tipo,
           'egreso_medio', e.egreso_medio,
           'egreso_destino', e.egreso_destino,
           'egreso_en', e.egreso_en,
           'egreso_capturado_en', e.egreso_capturado_en,
           'registrado_despues', e.egreso_registrado_despues,
           'salio_antes', e.egreso_en < p_desde,
           'registrado_por', case when e.egreso_registrado_por is not null then
             jsonb_build_object('id', e.egreso_registrado_por,
                                'nombre', (select m.nombre_completo from public.personal m
                                            where m.id = e.egreso_registrado_por
                                              and m.servicio_id = p_servicio)) end)
         order by e.egreso_en, e.id), '[]'::jsonb)
    from public.estancias e
    join public.pacientes pa on pa.id = e.paciente_id
   where e.servicio_id = p_servicio
     and e.invalidada_en is null
     and e.egreso_tipo is distinct from 'registro_invalido'
     and ((e.egreso_en >= p_desde and e.egreso_en < p_hasta)
          or (e.egreso_en < p_desde
              and e.egreso_capturado_en >= p_desde and e.egreso_capturado_en < p_hasta))
$$;
revoke all on function app.egresos_entre(uuid, timestamptz, timestamptz) from public, anon, authenticated, service_role;

-- «Egresos de hoy» del censo: el día natural en la zona de la unidad del servicio.
create or replace function app.egresos_de_hoy() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_zona text;
  v_dia date;
  v_desde timestamptz;
  v_hasta timestamptz;
begin
  if v_servicio is null or not (app.es_jefe() or app.ambito() in ('personal', 'quirofano')) then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  v_zona := coalesce(app.zona_horaria_servicio(v_servicio), 'UTC');
  v_dia := (now() at time zone v_zona)::date;
  v_desde := v_dia::timestamp at time zone v_zona;
  v_hasta := (v_dia + 1)::timestamp at time zone v_zona;
  return jsonb_build_object('dia', v_dia, 'desde', v_desde, 'hasta', v_hasta, 'generado_en', now(),
                            'egresos', app.egresos_entre(v_servicio, v_desde, v_hasta));
end $$;
revoke all on function app.egresos_de_hoy() from public, anon, authenticated, service_role;
grant execute on function app.egresos_de_hoy() to authenticated;

-- Egresos de la guardia, para la entrega: el periodo de la guardia (app.guardia_desde, 24 h).
create or replace function app.egresos_de_la_guardia() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_desde timestamptz;
begin
  if v_servicio is null or not (app.es_jefe() or app.ambito() in ('personal', 'quirofano')) then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  v_desde := app.guardia_desde();
  return jsonb_build_object('dia', app.dia_de_guardia(now()), 'desde', v_desde,
                            'hasta', v_desde + interval '24 hours', 'generado_en', now(),
                            'egresos', app.egresos_entre(v_servicio, v_desde, v_desde + interval '24 hours'));
end $$;
revoke all on function app.egresos_de_la_guardia() from public, anon, authenticated, service_role;
grant execute on function app.egresos_de_la_guardia() to authenticated;

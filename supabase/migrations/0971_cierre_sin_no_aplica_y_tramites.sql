-- 0971 · «Cerrar la cirugía» no se quita desde Piso, y el otro servicio y el traslado se cumplen con su
-- trámite (p2, decisiones del Dr. Ángel tras 0970).
--
-- 1. «Cerrar la cirugía del …» (Quirófano, 0941/0953: tipo 'otro', regla_clave 'cierre_<cirugía>',
--    datos.cirugia_id) ya no se da por «No aplica» ni se anula: su única salida es cerrar, suspender o
--    cancelar la cirugía en Quirófano (app.quirofano_cumplir_pendiente_cierre, sin cambios). Se cierran
--    las dos puertas de Piso que lo permitían: app.fn_decidir_pendiente con 'no_aplica' (y con ella
--    app.fn_cancelar_pendiente) y app.fn_anular_pendiente (el jefe anulaba lo que nace solo). La pantalla
--    deja de ofrecerlo (app.puede_no_aplica_de y app.puede_anular_pendiente_de).
--    Asignarlo sigue igual (app.fn_asignar_pendiente nunca lo impidió): el jefe o el médico de base se lo
--    dan a un residente, y cualquiera del servicio abre el cierre.
-- 2. «A cargo de otro servicio» y «Traslado a otra unidad» dejan de darse por hechos con un toque
--    (app.pendiente_se_cierra_haciendo, 0970): el primero se cumple con la actualización de hoy («Ya
--    puede irse», app.fn_actualizacion_diaria) o «Regresa a Ortopedia» (app.fn_regresa_ortopedia),
--    las dos con escritura directa; el segundo,
--    al egresar por traslado o al cancelar el envío (app.fn_envio_tercer_nivel con p_enviar = false,
--    escritura directa). Su «No aplica» y su anulación ya estaban cerrados (0141, 0640): no cambian.
--
-- Varias unidades: sin tablas nuevas. Las funciones parchadas ya toman el servicio de la sesión en su
-- primera línea y buscan el pendiente por él; las reglas nuevas solo leen la fila ya tomada.

-- ── 1. ¿Es el «Cerrar la cirugía» de Quirófano? ──────────────────────────────────
create function app.pendiente_es_cierre_de_cirugia(p public.pendientes) returns boolean
language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  select p.tipo = 'otro' and coalesce(p.regla_clave like 'cierre\_%', false) and coalesce(p.datos ? 'cirugia_id', false)
$$;
revoke all on function app.pendiente_es_cierre_de_cirugia(public.pendientes) from public, anon, authenticated, service_role;
-- La usan app.puede_no_aplica_de y app.puede_anular_pendiente_de, que corren como quien lee.
grant execute on function app.pendiente_es_cierre_de_cirugia(public.pendientes) to authenticated;
comment on function app.pendiente_es_cierre_de_cirugia(public.pendientes) is
  'p2 (0971): el pendiente «Cerrar la cirugía» que deja Quirófano; solo se cumple cerrando, suspendiendo o cancelando la cirugía.';

-- ── 2. Lo que se cumple haciendo: más el otro servicio y el traslado ─────────────
create or replace function app.pendiente_se_cierra_haciendo(p public.pendientes) returns text
language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  select case
    when app.pendiente_es_cierre_de_cirugia(p)
      then 'Esta cirugía se cierra desde Quirófano: abre su cierre'
    when p.tipo = 'programar_cirugia' then 'Se cumple al programar la cirugía'
    when p.tipo = 'preguntar_cirugia' then 'Se cumple al contestar si va a requerir cirugía'
    when p.tipo = 'anotar_cama' then 'Se cumple al anotar la cama'
    when p.tipo in ('preguntar_alergias', 'preguntar_cronicas', 'preguntar_anticoagulante')
      then 'Se cumple al contestar la pregunta'
    when p.tipo in ('codigo_cie10', 'complemento_diagnostico') then 'Se cumple al corregir el diagnóstico'
    when p.tipo = 'a_cargo_otro_servicio'
      then 'Se cumple con la actualización de hoy o con «Regresa a Ortopedia»'
    when p.tipo = 'envio_tercer_nivel'
      then 'Se cumple al egresar por traslado o al cancelar el envío'
  end
$$;
revoke all on function app.pendiente_se_cierra_haciendo(public.pendientes) from public, anon, authenticated, service_role;
comment on function app.pendiente_se_cierra_haciendo(public.pendientes) is
  'p1 (0970, 0971): por qué un pendiente no se da por hecho con un toque (se cumple en su pantalla o con su trámite); null si se palomea.';

-- ── 3. fn_decidir_pendiente: «No aplica» rechazado en el cierre de la cirugía ────
do $$
declare
  d text := pg_get_functiondef('app.fn_decidir_pendiente(uuid, public.decision_pendiente, text)'::regprocedure);
  viejo text := $v$  if p.estado = 'abierto' and p_decision = 'no_aplica' then$v$;
  nuevo text := $v$  -- 0971: el cierre de la cirugía solo sale de Quirófano (cerrar, suspender o cancelar).
  if p.estado = 'abierto' and p_decision = 'no_aplica' and app.pendiente_es_cierre_de_cirugia(p) then
    raise exception 'Esta cirugía no se marca «No aplica»: ciérrala, suspéndela o cancélala en Quirófano'
      using errcode = 'P0001', hint = 'se_cierra_haciendo';
  end if;
  if p.estado = 'abierto' and p_decision = 'no_aplica' then$v$;
begin
  if position(viejo in d) = 0 or position(viejo in substr(d, position(viejo in d) + 1)) > 0 then
    raise exception '0971: app.fn_decidir_pendiente cambió; revisa el parche';
  end if;
  execute replace(d, viejo, nuevo);
end $$;

-- ── 4. fn_anular_pendiente: tampoco se anula (ni el jefe) ────────────────────────
do $$
declare
  d text := pg_get_functiondef('app.fn_anular_pendiente(uuid, text, text)'::regprocedure);
  viejo text := $v$    raise exception 'Ese pendiente se cierra con su propia operación' using errcode = '22023';
  end if;$v$;
  nuevo text := $v$    raise exception 'Ese pendiente se cierra con su propia operación' using errcode = '22023';
  end if;
  -- 0971: el cierre de la cirugía solo sale de Quirófano (cerrar, suspender o cancelar).
  if app.pendiente_es_cierre_de_cirugia(p) then
    raise exception 'Esta cirugía no se anula: ciérrala, suspéndela o cancélala en Quirófano'
      using errcode = 'P0001', hint = 'se_cierra_haciendo';
  end if;$v$;
begin
  if position(viejo in d) = 0 or position(viejo in substr(d, position(viejo in d) + 1)) > 0 then
    raise exception '0971: app.fn_anular_pendiente cambió; revisa el parche';
  end if;
  execute replace(d, viejo, nuevo);
end $$;

-- ── 5. La pantalla deja de ofrecerlo ─────────────────────────────────────────────
create or replace function app.puede_no_aplica_de(x public.pendientes, e public.estancias, p_es_jefe boolean,
                                                  p_personal uuid, p_completa boolean) returns boolean
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select x.estado = 'abierto' and p_completa
     and x.tipo not in ('programar_cirugia', 'a_cargo_otro_servicio', 'envio_tercer_nivel')
     and not (x.tipo = 'vpa' and app.vpa_exigida(e))
     and not app.pendiente_es_cierre_de_cirugia(x)
     and (p_es_jefe or app.pendiente_no_aplica_libre(x)
          or (x.creado_por is not null and x.creado_por = p_personal)
          or now() < x.nacio_en + interval '10 minutes')
$$;
comment on function app.puede_no_aplica_de(public.pendientes, public.estancias, boolean, uuid, boolean) is
  'Para la pantalla (0640, 0643, 0971): «No aplica» de cualquiera con motivo en lo que nace solo. La VPA que el protocolo exige no se ofrece (se cierra capturándola), ni «Cerrar la cirugía» (sale de Quirófano).';

create or replace function app.puede_anular_pendiente_de(x public.pendientes, p_es_jefe boolean, p_personal uuid)
returns boolean
language sql stable as $$
  select x.estado = 'abierto'
     and x.tipo not in ('a_cargo_otro_servicio', 'envio_tercer_nivel')
     and not app.pendiente_es_cierre_de_cirugia(x)
     and (p_es_jefe
          or (not app.pendiente_nace_solo(x) and x.nacio_de is null
              and x.creado_por is not null and x.creado_por = p_personal
              and now() < x.creado_en + interval '10 minutes'))
$$;

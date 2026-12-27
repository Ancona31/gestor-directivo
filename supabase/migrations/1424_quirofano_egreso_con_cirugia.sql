-- 1424 · Egresar a un paciente con cirugía programada (maqueta aprobada por Ángel; docs/especificacion/quirofano.md).
-- «Está bien que cuente esa como suspendida, pero el espacio del quirófano se tiene que liberar para poder usarlo otra vez.»
--
-- Tres piezas internas que llama la función de egreso de Piso dentro de su mismo guardado (todo o nada):
--  · app.egreso_cirugias(estancia): qué cirugías se quitarían, para la alerta.
--  · app.egreso_quitar_cirugias(estancia, motivo, detalle): después de poner egreso_en. Libera sala y hora al momento (también
--    hoy y con la programación ya liberada) y deja la cirugía suspendida con «Egresó: …»; por defunción, cancelada con su causa
--    oficial. No sale en «Suspendidas» ni se ofrece reprogramarla. Si su hora ya pasó sin cierre, se rechaza: pudo operarse.
--  · app.egreso_regresar_cirugias(estancia): al deshacer el egreso, al final. Vuelve a su lugar solo si sigue libre; si no,
--    queda por programar y dice por qué. Nunca encima de otra, ni de lo que otra persona ya le cambió.
-- La que ya estaba suspendida de antes no se cuenta otra vez: conserva su registro, sale de «Suspendidas» con el egreso y
-- regresa a ella al deshacerlo. Se contesta aparte («ya_suspendidas») y, como no tenía lugar, no avisa al jefe;
-- su pedido vivo también se aparta y se regresa.
-- El jefe y su suplente reciben un aviso en la bandeja de siempre, que se pone al día si el lugar se ocupa y se retira al
-- deshacer. En el enlace público del día sale «ya no va» sin esperar otra versión, y sin decir por qué. Del pedido de material
-- se encargan las piezas de Material, que se llaman aquí.
--
-- Candados: internamiento → paciente (si lo toma Piso) → turno (app.quirofano_candados) → cirugía y programación. Cerrar, suspender, mover, quitar la
-- fecha, programar y autorizar tomaban el internamiento al final y se trababan con el egreso: ahora lo toman primero.
--
-- Varias unidades: servicio y unidad salen de la sesión y se filtran en cada búsqueda.

-- ── Motivos del egreso: aparte de las causas oficiales (app.causas_de no cambia) ─────────────────
create function app.causas_de_egreso() returns table (clave text, texto text)
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  values ('egreso_no_quiere', 'Egresó: ya no se quiere operar'), ('egreso_alta_voluntaria', 'Egresó: alta voluntaria'),
         ('egreso_no_necesita', 'Egresó: ya no necesita cirugía'), ('egreso_traslado', 'Egresó: traslado a otra unidad'),
         ('egreso_cambio_servicio', 'Egresó: pasa a otro servicio'), ('egreso_otra', 'Egresó: otra causa')
$$;
revoke all on function app.causas_de_egreso() from public, anon;
grant execute on function app.causas_de_egreso() to authenticated, service_role;  -- como app.causas_oficiales: la usan las dos de abajo

create or replace function app.causa_texto(p_causa text) returns text
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select coalesce((select c.texto from app.causas_oficiales() c where c.clave = p_causa),
                  (select c.texto from app.causas_de_egreso() c where c.clave = p_causa))
$$;

create or replace function app.causa_con_grupo(p_causa text) returns text
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select coalesce((
    select case when c.grupo is null then c.texto
                else (case c.grupo when 'material' then 'Material' when 'paciente' then 'Paciente'
                                   when 'valoracion' then 'Valoración' when 'recursos' then 'Recursos del hospital'
                                   else 'Fuerza mayor' end)
                     || ' · ' || lower(left(c.texto, 1)) || substr(c.texto, 2) end
      from app.causas_oficiales() c where c.clave = p_causa),
    (select c.texto from app.causas_de_egreso() c where c.clave = p_causa))
$$;

-- El internamiento cuyo egreso la quitó: con él se deshace, y no espera reprogramarse.
alter table public.cirugia_suspensiones
  add column egreso_estancia_id uuid,
  add column salida_estancia_id uuid,  -- ya estaba suspendida: el egreso con el que dejó de esperar
  add constraint cirugia_suspensiones_egreso_estancia_id_servicio_id_fkey
    foreign key (egreso_estancia_id, servicio_id) references public.estancias (id, servicio_id),
  add constraint cirugia_suspensiones_salida_estancia_id_servicio_id_fkey
    foreign key (salida_estancia_id, servicio_id) references public.estancias (id, servicio_id),
  add constraint cirugia_suspensiones_un_egreso check (num_nonnulls(egreso_estancia_id, salida_estancia_id) <= 1),
  drop constraint cirugia_suspensiones_check,
  add constraint cirugia_suspensiones_check check (
    case when causa = 'defuncion' or egreso_estancia_id is null then causa = any (app.causas_de(tipo))
         else tipo = 'suspendida' and causa in ('egreso_no_quiere', 'egreso_alta_voluntaria', 'egreso_no_necesita',
                                                'egreso_traslado', 'egreso_cambio_servicio', 'egreso_otra') end);
create index cirugia_suspensiones_egreso on public.cirugia_suspensiones (egreso_estancia_id)
  where egreso_estancia_id is not null and anulada_en is null;
create index cirugia_suspensiones_salida on public.cirugia_suspensiones (salida_estancia_id) where salida_estancia_id is not null;

-- ── El internamiento, antes que el turno ─────────────────────────────────────────────────────────
-- La colegiada y su mesa son de todo el hospital: ahí se compara con los servicios de esa unidad, no con el de la sesión.
create function app.servicios_del_hospital(p_unidad uuid) returns uuid[]
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select array(select s.id from public.servicios s where s.unidad_id = p_unidad)
$$;
revoke all on function app.servicios_del_hospital(uuid) from public, anon, authenticated, service_role;

create function app.apartar_internamiento(p_unidad uuid, p_tipo text, p_id uuid) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicios uuid[] := app.servicios_del_hospital(p_unidad);
  v_cirugia uuid := case when p_tipo = 'cirugia' then p_id end;
  v_estancia uuid := case when p_tipo = 'estancia' then p_id end;
begin
  if p_tipo = 'programacion' then
    select p.cirugia_id into v_cirugia from public.programaciones_quirofano p
     where p.id = p_id and p.unidad_id = p_unidad and p.servicio_id = any (v_servicios);
  end if;
  if v_cirugia is not null then
    select c.estancia_id into v_estancia from public.cirugias c
     where c.id = v_cirugia and c.unidad_id = p_unidad and c.servicio_id = any (v_servicios);
  end if;
  perform from public.estancias e
    where e.id = v_estancia and e.unidad_id = p_unidad and e.servicio_id = any (v_servicios) for update;
end $$;
revoke all on function app.apartar_internamiento(uuid, text, uuid) from public, anon, authenticated, service_role;

-- ── En el enlace público del día, la que quitó un egreso «ya no va» ──────────────────────────────
-- Sobre la copia liberada, que no cambia. La procedencia, la que se liberó: la de ahora diría que ya no está internado.
create function app.oficial_quitadas_por_egreso(p_unidad uuid, p_liberadas jsonb, p_filas jsonb) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(case when s.id is null then x
           else x || jsonb_build_object('marca', '{"tipo": "quitada"}'::jsonb, 'procedencia', (
                  select y -> 'procedencia' from jsonb_array_elements(p_liberadas) y where y ->> 'clave' = x ->> 'clave' limit 1)) end
         order by n), '[]'::jsonb)
    from jsonb_array_elements(p_filas) with ordinality t (x, n)
    left join public.cirugia_suspensiones s
      on s.unidad_id = p_unidad and s.servicio_id = any (app.servicios_del_hospital(p_unidad)) and s.programacion_id = (x ->> 'programacionId')::uuid and s.egreso_estancia_id is not null
     and s.anulada_en is null
$$;

-- Cuándo dejó de esperar fecha porque su paciente egresó; nulo si sigue esperando, ya se resolvió o se anuló.
create function app.suspension_salio_en(s public.cirugia_suspensiones) returns timestamptz
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select e.egreso_en from public.estancias e
   where e.id = coalesce(s.egreso_estancia_id, s.salida_estancia_id) and e.servicio_id = s.servicio_id
     and s.resuelta_en is null and s.anulada_en is null
$$;
revoke all on function app.suspension_salio_en(public.cirugia_suspensiones) from public, anon, authenticated, service_role;

-- Un renglón más en la versión vigente de cada una; lo demás queda igual.
do $$
declare
  x record;
  def text;
begin
  for x in select * from (values
    -- 1. El internamiento primero (cirugia_para_cerrar: cerrar y suspender).
    ('app.cirugia_para_cerrar(uuid, uuid)', $a$begin
  select * into c$a$, $d$begin
  perform app.apartar_internamiento(app.unidad_id(), 'cirugia', p_cirugia);  -- 1424
  select * into c$d$),
    ('app.ms_tomar(jsonb, uuid, integer)', $a$begin
  select * into p$a$, $d$begin
  perform app.apartar_internamiento((c ->> 'unidad')::uuid, 'programacion', p_programacion);  -- 1424
  select * into p$d$),
    ('app.mesa_tomar(jsonb, uuid, integer)', $a$begin
  select * into p$a$, $d$begin
  perform app.apartar_internamiento((c ->> 'unidad')::uuid, 'programacion', p_programacion);  -- 1424
  select * into p$d$),
    ('app.fn_ms_programar(text, uuid, uuid, date, public.turno_quirurgico, smallint, boolean, integer, uuid, jsonb, text, boolean, boolean, jsonb, uuid)',
     $a$  perform app.mesa_bloquear_turno(p_sala, p_fecha);$a$,
     $d$  perform app.apartar_internamiento(v_unidad, r ->> 'tipo', (r ->> 'id')::uuid);  -- 1424
  perform app.mesa_bloquear_turno(p_sala, p_fecha);$d$),
    ('app.fn_mesa_autorizar(uuid, boolean, text)', $a$  select * into s from public.colegiada_solicitudes_cambio x$a$,
     $d$  perform app.apartar_internamiento(v_unidad, 'programacion', (  -- 1424
    select x.programacion_id from public.colegiada_solicitudes_cambio x where x.id = p_solicitud and x.unidad_id = v_unidad
       and x.servicio_id = any (app.servicios_del_hospital(v_unidad))));
  select * into s from public.colegiada_solicitudes_cambio x$d$),
    ('app.fn_reprogramar(uuid, uuid, timestamptz, integer, boolean, uuid)', $a$  select * into c from public.cirugias x$a$,
     $d$  perform app.apartar_internamiento(app.unidad_id(), 'cirugia', p_cirugia);  -- 1424
  select * into c from public.cirugias x$d$),
    ('app.fn_ms_reprogramar(uuid, uuid, date, public.turno_quirurgico, smallint, boolean, integer, uuid, boolean, boolean)',
     $a$  select * into x from public.cirugias y$a$, $d$  perform app.apartar_internamiento(v_unidad, 'cirugia', p_cirugia);  -- 1424
  select * into x from public.cirugias y$d$),
    -- 2. La suspendida de quien ya egresó no espera reprogramarse.
    ('app.cola_suspendidas()', $a$and s.resuelta_en is null and s.anulada_en is null and c.estado = 'suspendida'$a$,
     $d$and s.resuelta_en is null and s.anulada_en is null and c.estado = 'suspendida'
       and coalesce(s.egreso_estancia_id, s.salida_estancia_id) is null  -- 1424$d$),
    ('app.tablero_servicio(date, date)', $a$'reprogramable', x.tipo = 'suspendida' and x.resuelta_en is null$a$,
     $d$'reprogramable', x.tipo = 'suspendida' and x.resuelta_en is null
                                                  and coalesce(x.egreso_estancia_id, x.salida_estancia_id) is null$d$),
    ('app.colegiada_acta_datos(uuid)', $a$when x.resuelta_en is not null then 'Reprogramada' else$a$,
     $d$when x.resuelta_en is not null then 'Reprogramada'
                                    when coalesce(x.egreso_estancia_id, x.salida_estancia_id) is not null then 'Ya no se reprograma' else$d$),
    -- 3. La solicitud de consulta externa de quien ya egresó deja de esperar fecha.
    ('app.solicitudes_servicio_detalle(date, date, uuid[], boolean)', $a$        select s.tipo, s.causa, s.que_falta, s.registrada_en from$a$,
     $d$        select s.tipo, s.causa, s.que_falta, s.registrada_en, app.suspension_salio_en(s) as salio_en from$d$),
    ('app.solicitudes_servicio_detalle(date, date, uuid[], boolean)', $a$su.registrada_en as s_en,$a$,
     $d$su.registrada_en as s_en,
           case when cx.estado = 'suspendida' then su.salio_en end as s_salio,$d$),
    ('app.solicitudes_servicio_detalle(date, date, uuid[], boolean)', $a$             when b.estado_cirugia = 'cancelada' then 'cancelada'$a$,
     $d$             when b.estado_cirugia = 'cancelada' or b.s_salio is not null then 'cancelada'$d$),
    ('app.solicitudes_servicio_detalle(date, date, uuid[], boolean)', $a$             when b.estado_cirugia = 'cancelada' then 'quirofano'$a$,
     $d$             when b.estado_cirugia = 'cancelada' or b.s_salio is not null then 'quirofano'$d$),
    ('app.solicitudes_servicio_detalle(date, date, uuid[], boolean)',
     $a$when b.estado_cirugia = 'cancelada' and b.s_tipo = 'cancelada' then app.fecha_local(b.s_en, v_zona)$a$,
     $d$when b.s_salio is not null then app.fecha_local(b.s_salio, v_zona)
                when b.estado_cirugia = 'cancelada' and b.s_tipo = 'cancelada' then app.fecha_local(b.s_en, v_zona)$d$),
    ('app.solicitudes_servicio_detalle(date, date, uuid[], boolean)',
     $a$'en', s.registrada_en, 'tipo', s.tipo, 'texto', app.causa_con_grupo(s.causa),$a$,
     $d$'en', s.registrada_en, 'tipo', s.tipo, 'texto', app.causa_con_grupo(s.causa)
                       || case when s.salida_estancia_id is not null then '. Dejó de esperar fecha: el paciente egresó' else '' end,$d$),
    ('app.mis_solicitudes()', $a$cx.estado, se.enviada_el,$a$,
     $d$case when cx.estado = 'suspendida' and exists (  -- 1424
                       select from public.cirugia_suspensiones s
                        where s.cirugia_id = cx.id and s.servicio_id = v_servicio and s.anulada_en is null and s.resuelta_en is null
                          and coalesce(s.egreso_estancia_id, s.salida_estancia_id) is not null)
                     then 'cancelada' else cx.estado end as estado, se.enviada_el,$d$),
    ('app.cierre_de_cirugia(uuid)', $a$'resuelta', s.resuelta_en is not null,$a$,
     $d$'resuelta', s.resuelta_en is not null, 'salio_en', app.suspension_salio_en(s),$d$),
    ('app.solicitudes_servicio_cierres(boolean)', $a$cx.estado not in ('realizada', 'cancelada'),$a$,
     $d$cx.estado not in ('realizada', 'cancelada') and eg.id is null,$d$),
    ('app.solicitudes_servicio_cierres(boolean)', $a$           when cx.estado = 'cancelada' then$a$,
     $d$           when eg.id is not null then app.fecha_local(app.suspension_salio_en(eg), v_zona)
           when cx.estado = 'cancelada' then$d$),
    ('app.solicitudes_servicio_cierres(boolean)', $a$cx.servicio_id = v_servicio and cx.unidad_id = v_unidad
   where$a$, $d$cx.servicio_id = v_servicio and cx.unidad_id = v_unidad
    -- 1424: su paciente ya egresó (una abierta por cirugía: cirugia_suspensiones_abierta).
    left join public.cirugia_suspensiones eg
      on eg.cirugia_id = cx.id and eg.servicio_id = v_servicio and eg.unidad_id = v_unidad and coalesce(eg.egreso_estancia_id, eg.salida_estancia_id) is not null
     and eg.anulada_en is null and eg.resuelta_en is null and cx.estado = 'suspendida'
   where$d$),
    -- 4. Una programación liberada solo revive al deshacer el egreso que la quitó.
    ('app.programacion_fija()', $a$  if old.liberada_en is not null then$a$,
     $d$  if old.liberada_en is not null
     and not (new.liberada_en is null and coalesce(current_setting('app.programacion_regresa', true), '') = old.id::text) then$d$),
    -- Volver igual que estaba no es un cambio de la programación, salvo que el día se publicara mientras faltaba.
    ('app.programacion_tras_publicar()', $a$  if exists (select from public.publicaciones_dia d$a$,
     $d$  if tg_op = 'UPDATE' and old.liberada_en is not null and new.liberada_en is null
     and (new.sala_id, new.fecha, new.inicio, new.fin) is not distinct from (old.sala_id, old.fecha, old.inicio, old.fin)
     and not exists (select from public.publicaciones_dia d where d.servicio_id = new.servicio_id and d.fecha = new.fecha
                       and d.publicada_en > old.liberada_en) then  -- 1424
    return new;
  end if;
  if exists (select from public.publicaciones_dia d$d$),
    -- 5. El enlace público del día.
    ('app.programacion_del_dia(bytea, text)', $a$app.oficial_al_dia(e.unidad_id, l.fecha, l.contenido -> 'filas', null)$a$,
     $d$app.oficial_quitadas_por_egreso(e.unidad_id, l.contenido -> 'filas',
                              app.oficial_al_dia(e.unidad_id, l.fecha, l.contenido -> 'filas', null))$d$),
    ('app.programacion_enlace_huella(uuid, uuid, date[], date)', $a$order by l.fecha), '')$a$,
     $d$order by l.fecha), '')
         -- 1424: la página abierta se relee cuando un egreso quita o regresa una.
         || coalesce((select ':' || md5(string_agg(s.id::text, ',' order by s.id)) from public.cirugia_suspensiones s
                        join public.programaciones_quirofano p
                          on p.id = s.programacion_id and p.servicio_id = s.servicio_id and p.unidad_id = s.unidad_id
                       where p.unidad_id = p_unidad and p.servicio_id = any (app.servicios_del_hospital(p_unidad))
                         and p.fecha in (select w.fecha from app.programacion_enlace_vigentes(p_unidad, p_dias, p_hoy) w)
                         and s.egreso_estancia_id is not null and s.anulada_en is null), '')$d$)
  ) v (f, antes, despues)
  loop
    def := pg_get_functiondef(x.f::regprocedure);
    if (length(def) - length(replace(def, x.antes, ''))) / length(x.antes) <> 1 then
      raise exception '% cambió: revisa 1424', x.f;
    end if;
    execute replace(def, x.antes, x.despues);
  end loop;
end $$;

-- Pedir material desde la cirugía iba al revés: se trababa con cerrarla (concurrencia_material.sh) y con el egreso. Se busca
-- por nombre: su firma es de Material y puede cambiar antes que esta migración.
do $$
declare
  f oid[] := array(select p.oid from pg_proc p where p.pronamespace = 'app'::regnamespace and p.proname = 'fn_pedir_material');
  antes constant text := '  perform 1 from public.cirugias x where x.id = p_cirugia';
  def text;
begin
  if cardinality(f) <> 1 then
    raise exception 'app.fn_pedir_material: se esperaba una y hay %; revisa 1424', cardinality(f);
  end if;
  def := pg_get_functiondef(f[1]);
  if (length(def) - length(replace(def, antes, ''))) / length(antes) <> 1 then
    raise exception 'app.fn_pedir_material cambió: ya no aparta la cirugía como antes; revisa 1424';
  end if;
  execute replace(def, antes, E'  perform app.apartar_internamiento(v_unidad, ''cirugia'', p_cirugia);  -- 1424\n' || antes);
end $$;

-- ── Lo común de las tres piezas ──────────────────────────────────────────────────────────────────
-- Una cirugía para enseñarla: qué es y su lugar.
create function app.egreso_cirugia_json(c public.cirugias, p public.programaciones_quirofano) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object(
    'cirugia_id', c.id,
    'que', coalesce(nullif(app.quirofano_nombre_cie9(c.procedimiento_planeado_texto, c.procedimiento_planeado_cie9), ''),
                    nullif(app.diagnostico_de_cirugia(c.diagnostico_texto, c.diagnostico_cie10), ''), 'Cirugía'),
    'sala', (select s.nombre from public.salas s where s.id = p.sala_id and s.unidad_id = c.unidad_id
                and s.servicio_id = any (app.servicios_del_hospital(c.unidad_id))),
    'fecha', p.fecha, 'turno', p.turno,
    'hora', to_char(p.inicio at time zone app.zona_horaria_unidad(c.unidad_id), 'HH24:MI'))
$$;

-- Su hora ya pasó y nadie la cerró: pudo operarse. Sin lugar, solo la urgencia que entró y sigue abierta.
create function app.egreso_por_cerrar(c public.cirugias, p public.programaciones_quirofano) returns boolean
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select case when p.id is not null then p.inicio <= now() else c.estado = 'programada' end
$$;

-- El pedido de material de esa cirugía (y no otro del mismo paciente).
create function app.egreso_material(c public.cirugias) returns public.solicitudes_material
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select m from public.solicitudes_material m
   where m.cirugia_id = c.id and m.servicio_id = c.servicio_id and m.unidad_id = c.unidad_id and m.anulada_en is null
$$;

-- ── El aviso al jefe ─────────────────────────────────────────────────────────────────────────────
-- Qué se quitó, por qué y si su lugar sigue libre, como está ahora. Solo las que tenían lugar: sin ninguna, no hay aviso.
create function app.egreso_aviso_texto(p_estancia uuid, p_servicio uuid, out titulo text, out cuerpo text)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  n integer;
  v_tipo text;
  v_paciente text;
  v_unidad uuid := (select x.unidad_id from public.servicios x where x.id = p_servicio);
  v_servicios uuid[] := app.servicios_del_hospital(v_unidad);
begin
  select count(*), min(s.tipo), min(pa.nombre_completo),
         string_agg(concat_ws('. ', j ->> 'que',
           case when s.causa = 'egreso_otra' then 'Egresó: ' || s.detalle else app.causa_texto(s.causa) end,
           case when p.inicio <= now() then 'Tenía ' || l.texto
                when exists (select from public.programaciones_quirofano x
                              where x.unidad_id = p.unidad_id and x.servicio_id = any (v_servicios) and x.sala_id = p.sala_id
                                and x.liberada_en is null and case when p.espacio is null or x.espacio is null
                                         then tstzrange(x.inicio, x.fin, '[)') && tstzrange(p.inicio, p.fin, '[)')
                                         else x.fecha = p.fecha and x.turno = p.turno
                                              and (x.espacio = p.espacio or x.turno_completo or p.turno_completo) end)
                  then 'Su lugar ya se ocupó: ' || l.texto
                else 'Quedó libre: ' || l.texto end) || '.', ' ' order by p.inicio, s.id)
    into n, v_tipo, v_paciente, cuerpo
    from public.cirugia_suspensiones s
    join public.estancias e on e.id = s.egreso_estancia_id and e.servicio_id = s.servicio_id
    join public.pacientes pa on pa.id = e.paciente_id and pa.unidad_id = s.unidad_id and pa.servicio_id = any (v_servicios)
    join public.cirugias c on c.id = s.cirugia_id and c.servicio_id = s.servicio_id
    join public.programaciones_quirofano p on p.id = s.programacion_id and p.servicio_id = s.servicio_id
    cross join lateral app.egreso_cirugia_json(c, p) j
    cross join lateral (select app.mesa_lugar_texto(p.unidad_id, p.sala_id, p.fecha, p.turno) || ', ' || (j ->> 'hora')) l (texto)
   where s.egreso_estancia_id = p_estancia and s.servicio_id = p_servicio and s.anulada_en is null and s.resuelta_en is null;
  titulo := left(case when n > 1 then n || ' cirugías ' || v_tipo || 's: ' else 'Cirugía ' || v_tipo || ': ' end || v_paciente, 200);
  cuerpo := left(cuerpo, 2000);
end $$;

-- Si alguien ocupa (o deja) ese lugar, el aviso que el jefe no ha leído deja de decir lo contrario.
create function app.egreso_aviso_al_dia() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  update public.notificaciones n
     set cuerpo = z.cuerpo
    from (select distinct s.egreso_estancia_id as estancia, s.servicio_id
            from public.programaciones_quirofano p
            join public.cirugia_suspensiones s on s.programacion_id = p.id and s.servicio_id = p.servicio_id
           where p.unidad_id = new.unidad_id and p.servicio_id = any (app.servicios_del_hospital(new.unidad_id)) and p.id <> new.id and p.liberada_en is not null
             and ((p.sala_id, p.fecha) = (new.sala_id, new.fecha)
                  or tg_op = 'UPDATE' and (p.sala_id, p.fecha) = (old.sala_id, old.fecha))
             and s.egreso_estancia_id is not null and s.anulada_en is null and s.resuelta_en is null) y
    cross join lateral app.egreso_aviso_texto(y.estancia, y.servicio_id) z
   where n.unidad_id = new.unidad_id and n.servicio_id = y.servicio_id and n.tipo = 'cirugia_egreso' and n.recurso_id = y.estancia
     and n.clave_dedupe like 'cirugia_egreso:%' and n.leida_en is null and n.resuelta_en is null and n.cuerpo is distinct from z.cuerpo;
  return null;
end $$;
create trigger egreso_aviso_nueva after insert on public.programaciones_quirofano
  for each row execute function app.egreso_aviso_al_dia();
create trigger egreso_aviso_cambio after update on public.programaciones_quirofano
  for each row when ((new.sala_id, new.fecha, new.turno, new.espacio, new.inicio, new.fin, new.liberada_en)
                     is distinct from (old.sala_id, old.fecha, old.turno, old.espacio, old.inicio, old.fin, old.liberada_en))
  execute function app.egreso_aviso_al_dia();

-- ── 1. Leer ──────────────────────────────────────────────────────────────────────────────────────
create function app.egreso_cirugias(p_estancia uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_unidad uuid := app.unidad_id();
  v_lista jsonb;
begin
  if not exists (select from public.estancias e where e.id = p_estancia and e.servicio_id = v_servicio and e.unidad_id = v_unidad) then
    raise exception 'Paciente no encontrado en el censo' using errcode = 'P0002';
  end if;
  select coalesce(jsonb_agg(app.egreso_cirugia_json(c, p) || jsonb_build_object(
           'es_hoy', coalesce(p.fecha = app.hoy_de_la_unidad(v_unidad), false),
           -- Ya salió en la programación oficial (las urgencias no van en ella).
           'oficial', c.origen <> 'urgencia' and exists (select from public.mesa_liberaciones l
                                                          where l.unidad_id = v_unidad and l.servicio_id = any (app.servicios_del_hospital(v_unidad))
                                                            and l.fecha = p.fecha),
           'por_cerrar', app.egreso_por_cerrar(c, p), 'urgencia', c.origen = 'urgencia', 'estado', p.estado,
           'colegiada', p.id is not null and app.sala_propia_de(v_unidad, p.sala_id) is distinct from p.servicio_hospital_id,
           'material', case when m.id is not null then jsonb_build_object('que', m.nombre, 'confirmado', m.estado = 'confirmado') end)
           order by p.inicio nulls last, c.id), '[]')
    into v_lista
    from public.cirugias c
    left join public.programaciones_quirofano p
      on p.cirugia_id = c.id and p.servicio_id = v_servicio and p.unidad_id = v_unidad and p.liberada_en is null
    cross join lateral app.egreso_material(c) m
   where c.estancia_id = p_estancia and c.servicio_id = v_servicio and c.unidad_id = v_unidad and app.cirugia_abierta(c);
  return jsonb_build_object('cirugias', v_lista, 'por_cerrar', v_lista @> '[{"por_cerrar": true}]');
end $$;

-- Las que ya estaban suspendidas y salieron con ese egreso, para contestarlas. p_material: {cirugia: qué pasó con su pedido}.
create function app.egreso_ya_suspendidas(p_estancia uuid, p_servicio uuid, p_resultado text, p_material jsonb) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('cirugia_id', c.id, 'que', app.egreso_cirugia_json(c, null) -> 'que',
                              'motivo', app.causa_con_grupo(s.causa),
                              'resultado', case when c.estado = 'suspendida' then p_resultado else 'sin_cambio' end,
                              'material', p_material -> c.id::text)
                            order by s.registrada_en, c.id), '[]')
    from public.cirugia_suspensiones s
    join public.cirugias c on c.id = s.cirugia_id and c.servicio_id = p_servicio
   where s.salida_estancia_id = p_estancia and s.servicio_id = p_servicio and s.resuelta_en is null and s.anulada_en is null
$$;

-- ── 2. Quitar ────────────────────────────────────────────────────────────────────────────────────
create function app.egreso_quitar_cirugias(p_estancia uuid, p_motivo text, p_detalle text default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_unidad uuid := app.unidad_id();
  v_servicios uuid[] := app.servicios_del_hospital(v_unidad);
  v_quien uuid := app.personal_actual();
  v_tipo text := case when p_motivo = 'defuncion' then 'cancelada' else 'suspendida' end;
  v_causa text := case when p_motivo = 'defuncion' then 'defuncion' else 'egreso_' || p_motivo end;
  v_detalle text := nullif(btrim(coalesce(p_detalle, '')), '');
  e public.estancias;
  c public.cirugias;
  p public.programaciones_quirofano;
  m public.solicitudes_material;
  sol public.colegiada_solicitudes_cambio;
  v_apartado uuid;
  v_antes jsonb;
  v_abiertas uuid[];
  v_por_cerrar jsonb;
  v_primera uuid;
  v_susp uuid;
  v_quitadas jsonb := '[]';
  v_ya jsonb;
  v_pedidos jsonb := '{}';
  v_salieron boolean := false;
  t record;
begin
  if v_causa <> 'defuncion' and not exists (select from app.causas_de_egreso() x where x.clave = v_causa) then
    raise exception 'Elige el motivo del egreso' using errcode = '22023', hint = 'motivo';
  end if;
  if p_motivo = 'otra' and v_detalle is null or length(v_detalle) > 300 then
    raise exception 'Escribe la causa (hasta 300 letras)' using errcode = '22023', hint = 'detalle';
  end if;
  select * into e from public.estancias x
   where x.id = p_estancia and x.servicio_id = v_servicio and x.unidad_id = v_unidad for update;
  if e.id is null then
    raise exception 'Paciente no encontrado en el censo' using errcode = 'P0002';
  end if;
  if e.egreso_en is null or e.invalidada_en is not null then
    raise exception 'El paciente todavía no egresa' using errcode = 'P0001', hint = 'sin_egreso';
  end if;

  perform app.quirofano_candados(array(
    select x.sala_id || '/' || x.fecha from public.programaciones_quirofano x
      join public.cirugias y on y.id = x.cirugia_id and y.servicio_id = x.servicio_id
     where y.estancia_id = e.id and y.servicio_id = v_servicio and x.unidad_id = v_unidad and x.liberada_en is null));
  perform from public.cirugias x where x.estancia_id = e.id and x.servicio_id = v_servicio order by x.id for update;
  v_abiertas := array(select x.id from public.cirugias x
                       where x.estancia_id = e.id and x.servicio_id = v_servicio and x.unidad_id = v_unidad and app.cirugia_abierta(x)
                       order by x.id);
  if v_causa is null and cardinality(v_abiertas) > 0 then
    raise exception 'Elige el motivo del egreso' using errcode = '22023', hint = 'motivo';
  end if;
  -- Las que ya estaban suspendidas: su registro no cambia; solo dejan de esperar fecha, y su pedido vivo también se aparta.
  for c in select y.* from public.cirugias y
             join public.cirugia_suspensiones x on x.cirugia_id = y.id and x.servicio_id = v_servicio and x.tipo = 'suspendida'
              and x.resuelta_en is null and x.anulada_en is null and x.egreso_estancia_id is null and x.salida_estancia_id is null
            where y.estancia_id = e.id and y.servicio_id = v_servicio and y.unidad_id = v_unidad and y.estado = 'suspendida'
            order by y.id loop
    m := app.egreso_material(c);
    if m.id is not null then
      v_apartado := app.material_al_quitar_cirugia(c.id);
      v_pedidos := v_pedidos || jsonb_build_object(c.id::text, jsonb_build_object('que', m.nombre, 'cancelado', v_apartado is not null));
    end if;
    update public.cirugia_suspensiones x set salida_estancia_id = e.id
     where x.cirugia_id = c.id and x.servicio_id = v_servicio and x.tipo = 'suspendida' and x.resuelta_en is null and x.anulada_en is null;
    v_salieron := true;
  end loop;
  if v_salieron then
    perform app.quirofano_enviar(v_unidad, null, null, null);  -- «Suspendidas», en vivo
  end if;
  v_ya := app.egreso_ya_suspendidas(e.id, v_servicio, 'fuera', v_pedidos);
  if cardinality(v_abiertas) = 0 then
    -- Repetido: lo mismo que ya quitó este egreso.
    select coalesce(jsonb_agg(app.egreso_cirugia_json(x, y) || jsonb_build_object('tipo', s.tipo, 'motivo', app.causa_texto(s.causa),
                                'material', null) order by y.inicio, x.id), '[]') into v_quitadas
      from public.cirugia_suspensiones s
      join public.cirugias x on x.id = s.cirugia_id and x.servicio_id = v_servicio
      left join public.programaciones_quirofano y on y.id = s.programacion_id and y.servicio_id = v_servicio
     where s.egreso_estancia_id = e.id and s.servicio_id = v_servicio and s.unidad_id = v_unidad
       and s.anulada_en is null and s.resuelta_en is null;
    return jsonb_build_object('quitadas', v_quitadas, 'repetido', v_quitadas <> '[]', 'ya_suspendidas', v_ya);
  end if;
  select jsonb_agg(app.egreso_cirugia_json(x, app.programacion_viva_de(x)) order by x.id) into v_por_cerrar
    from public.cirugias x where x.id = any (v_abiertas) and x.servicio_id = v_servicio and app.egreso_por_cerrar(x, app.programacion_viva_de(x));
  if v_por_cerrar is not null then
    raise exception 'Su cirugía ya pasó de hora y no se ha cerrado: ciérrala antes de egresarlo'
      using errcode = 'P0001', hint = 'cirugia_por_cerrar', detail = jsonb_build_object('cirugias', v_por_cerrar)::text;
  end if;

  for c in select * from public.cirugias x where x.id = any (v_abiertas) and x.servicio_id = v_servicio order by x.id loop
    p := app.programacion_viva_de(c);
    v_antes := app.programacion_foto(p);
    m := app.egreso_material(c);
    -- Material aparta su pedido antes de que la cirugía pierda la fecha.
    v_apartado := app.material_al_quitar_cirugia(c.id);
    if p.id is not null then
      select * into p from public.programaciones_quirofano x where x.id = p.id and x.servicio_id = v_servicio for update;
      -- Lo que esperaba autorización en la mesa se cierra; el lugar viejo que tuviera apartado también se suelta.
      select * into sol from public.colegiada_solicitudes_cambio x
       where x.unidad_id = v_unidad and x.servicio_id = any (v_servicios) and x.programacion_id = p.id and x.estado = 'pendiente' for update;
      update public.mesa_bloqueos set liberado_en = now()
       where unidad_id = v_unidad and servicio_id = any (v_servicios) and programacion_id = p.id and liberado_en is null;
      update public.colegiada_solicitudes_cambio
         set estado = 'rechazada', rechazo = 'otro', rechazo_texto = 'La cirugía se suspendió', resuelta_por = v_quien, resuelta_en = now()
       where id = sol.id and unidad_id = v_unidad and servicio_id = any (v_servicios);
      update public.programaciones_quirofano
         set liberada_en = now(), liberada_motivo = v_tipo::public.fin_programacion,
             autorizacion = case when sol.tipo = 'liberar' then sol.propuesta ->> 'autorizacion_antes' else autorizacion end
       where id = p.id and servicio_id = v_servicio returning * into p;
      insert into public.programacion_cambios (unidad_id, servicio_id, programacion_id, tipo, antes, motivo, lote, por)
      values (v_unidad, v_servicio, p.id, v_tipo, v_antes, app.causa_texto(v_causa), gen_random_uuid(), v_quien);
    end if;
    update public.cirugias
       set estado = v_tipo::public.estado_cirugia, programacion_actual_id = null,
           veces_suspendida = veces_suspendida + (v_tipo = 'suspendida')::integer
     where id = c.id and servicio_id = v_servicio returning * into c;
    insert into public.cirugia_suspensiones (unidad_id, servicio_id, cirugia_id, programacion_id, tipo, grupo, causa, detalle,
                                             registrada_por, via, egreso_estancia_id)
    values (v_unidad, v_servicio, c.id, p.id, v_tipo, null, v_causa, v_detalle, v_quien, 'mano', e.id)
    returning id into v_susp;
    v_primera := coalesce(v_primera, v_susp);
    v_quitadas := v_quitadas || (app.egreso_cirugia_json(c, p) || jsonb_build_object(
      'tipo', v_tipo, 'motivo', app.causa_texto(v_causa), 'material', case when m.id is not null then
        jsonb_build_object('que', m.nombre, 'cancelado', v_apartado is not null) end));
  end loop;

  update public.notificaciones set resuelta_en = now()  -- lo que dijera de un egreso anterior ya deshecho
   where servicio_id = v_servicio and unidad_id = v_unidad and tipo = 'cirugia_egreso' and recurso_id = e.id and resuelta_en is null;
  select * into t from app.egreso_aviso_texto(e.id, v_servicio);
  if t.titulo is not null then
    perform app.fn_notificar(v_servicio, 'cirugia_egreso', 'info', t.titulo, 'cirugia_egreso:' || v_primera, t.cuerpo, null,
                             'estancia', e.id);
  end if;
  return jsonb_build_object('quitadas', v_quitadas, 'repetido', false, 'ya_suspendidas', v_ya);
end $$;

-- Mientras siga egresado, la que quitó o sacó de «Suspendidas» su egreso no vuelve a la cola ni toma fecha por ningún camino
-- (Mi servicio, la mesa, la colegiada o los de antes). La única vuelta es deshacer el egreso, que primero cierra ese registro.
create function app.egreso_no_se_reprograma() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if exists (select from public.cirugia_suspensiones s
              where s.cirugia_id = new.id and s.servicio_id = new.servicio_id and s.unidad_id = new.unidad_id
                and coalesce(s.egreso_estancia_id, s.salida_estancia_id) is not null and s.resuelta_en is null and s.anulada_en is null) then
    raise exception 'El paciente ya egresó: esta cirugía no se programa. Si el egreso fue un error, primero deshazlo en Piso'
      using errcode = 'P0001', hint = 'paciente_egresado';
  end if;
  return new;
end $$;
create trigger egreso_no_se_reprograma before update of estado on public.cirugias
  for each row when (old.estado in ('suspendida', 'cancelada') and new.estado in ('en_cola', 'programada'))
  execute function app.egreso_no_se_reprograma();

-- ── 3. Regresar ──────────────────────────────────────────────────────────────────────────────────
-- La pone otra vez en su lugar; si no se puede, contesta por qué y no cambia nada. Con su turno ya apartado.
create function app.egreso_volver_al_lugar(p public.programaciones_quirofano, p_quien uuid) returns text
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  ab jsonb;
  v_servicios uuid[] := app.servicios_del_hospital(p.unidad_id);
  k public.mesa_prestamos;
  dst jsonb;
  v_libre boolean;
  v_ini timestamptz := p.inicio;
  v_fin timestamptz := p.fin;
  v_pista text;
begin
  if p.id is null then
    return 'sin_lugar';
  elsif p.inicio <= now() then
    return 'ya_paso';
  elsif p.autorizacion = 'por_autorizar' then
    return 'sin_autorizar';
  elsif not exists (select from public.salas s where s.id = p.sala_id and s.unidad_id = p.unidad_id and s.servicio_id = any (v_servicios) and s.quitada_en is null) then
    return 'cerrado';
  end if;
  v_libre := app.quirofano_libre(p.sala_id, p.inicio, p.fin, null);
  if not v_libre and (p.hora_fija or p.espacio is null) then
    return 'ocupado';
  end if;
  if p.espacio is not null then
    ab := app.mesa_turno_abierto(p.unidad_id, p.sala_id, p.fecha, p.turno);
    k := app.ms_prestamo_en(p.unidad_id, p.sala_id, p.fecha, p.turno, p.espacio);
    if not coalesce((ab ->> 'abierto')::boolean, false) then
      return 'cerrado';
    elsif ab ->> 'propia' = p.servicio_hospital_id::text then
      if k.id is not null then
        return 'ocupado';  -- su servicio ya prestó ese espacio
      end if;
    elsif k.id is null and app.mesa_no_permitido(ab, p.servicio_hospital_id, p.espacio, true) is not null
          and not exists (select from public.mesa_prestamos x
                           where x.unidad_id = p.unidad_id and x.servicio_id = any (v_servicios) and x.sala_id = p.sala_id and x.fecha = p.fecha and x.turno = p.turno
                             and x.espacio = p.espacio and x.heredado and x.recuperado_en = p.liberada_en) then
      return 'cerrado';
    end if;
  end if;
  begin
    perform app.mesa_diferir();
    if p.espacio is not null then
      if k.id is null then
        -- Lo heredado (quirofano-mi-servicio.md §5) regresó a su dueño al quitarla: se le vuelve a prestar igual.
        insert into public.mesa_prestamos (unidad_id, servicio_id, servicio_hospital_id, sala_id, fecha, turno, espacio,
                                           turno_completo, prestado_por, heredado)
        select x.unidad_id, x.servicio_id, x.servicio_hospital_id, x.sala_id, x.fecha, x.turno, x.espacio, x.turno_completo,
               x.prestado_por, true
          from public.mesa_prestamos x
         where x.unidad_id = p.unidad_id and x.servicio_id = any (v_servicios) and x.sala_id = p.sala_id and x.fecha = p.fecha and x.turno = p.turno
           and x.espacio = p.espacio and x.heredado and x.recuperado_en = p.liberada_en;
      end if;
      k := app.ms_tomar_prestamo(p.unidad_id, p.sala_id, p.fecha, p.turno, p.espacio);
      dst := app.mesa_revisar_destino(p.unidad_id, p.sala_id, p.fecha, p.turno, p.espacio, p.turno_completo, p.duracion_min, null,
                                      true, p.forzada or p.hora_fija);
      if not v_libre then
        v_ini := app.instante_en_unidad(p.unidad_id, p.fecha, (dst ->> 'inicio_min')::integer);
        v_fin := app.instante_en_unidad(p.unidad_id, p.fecha, (dst ->> 'fin_min')::integer);
      end if;
    end if;
    perform set_config('app.programacion_regresa', p.id::text, true);
    update public.programaciones_quirofano set liberada_en = null, liberada_motivo = null, inicio = v_ini, fin = v_fin
     where id = p.id and unidad_id = p.unidad_id and servicio_id = p.servicio_id;
    perform set_config('app.programacion_regresa', '', true);
    if k.id is not null then
      update public.mesa_prestamos set tomado_programacion_id = p.id where id = k.id and unidad_id = p.unidad_id and servicio_id = any (v_servicios);
    end if;
    if not v_libre then
      -- Su espacio sigue vacío, pero las demás del turno se recorrieron: se acomodan otra vez detrás de ella.
      perform from public.programaciones_quirofano x
        where x.unidad_id = p.unidad_id and x.servicio_id = any (v_servicios) and x.sala_id = p.sala_id and x.fecha = p.fecha and x.turno = p.turno
          and x.liberada_en is null for no key update nowait;
      perform app.mesa_recalcular(p.unidad_id, p.sala_id, p.fecha, p.turno, p_quien);
    end if;
    perform app.mesa_terminar();
    return null;
  exception
    when lock_not_available then
      raise exception 'Alguien está acomodando ese turno; vuelve a intentarlo' using errcode = 'PT409', hint = 'conflicto_version';
    when raise_exception or unique_violation then
      get stacked diagnostics v_pista = pg_exception_hint;
      return case when v_pista not in ('no_cabe', 'confirmar_forzar')
                   and exists (select from public.programaciones_quirofano x
                                where x.unidad_id = p.unidad_id and x.servicio_id = any (v_servicios) and x.sala_id = p.sala_id and x.liberada_en is null
                                  and (x.fecha = p.fecha and x.turno = p.turno
                                         and (x.espacio = p.espacio or x.turno_completo or p.turno_completo)
                                       or tstzrange(x.inicio, x.fin, '[)') && tstzrange(p.inicio, p.fin, '[)')))
                  then 'ocupado' else 'no_cabe' end;
  end;
end $$;

create function app.egreso_regresar_cirugias(p_estancia uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_unidad uuid := app.unidad_id();
  v_quien uuid := app.personal_actual();
  e public.estancias;
  s public.cirugia_suspensiones;
  c public.cirugias;
  p public.programaciones_quirofano;
  m public.solicitudes_material;
  v_material text;
  k public.programacion_cambios;
  v_motivo text;
  v_resultado text;
  v_texto text;
  v_lista jsonb := '[]';
  v_ya jsonb;
  v_pedidos jsonb := '{}';
  v_regresan uuid[];
  v_primera uuid;
  v_leido boolean;
begin
  select * into e from public.estancias x
   where x.id = p_estancia and x.servicio_id = v_servicio and x.unidad_id = v_unidad for update;
  if e.id is null then
    raise exception 'Paciente no encontrado en el censo' using errcode = 'P0002';
  end if;
  if e.egreso_en is not null or e.invalidada_en is not null then
    raise exception 'El paciente sigue egresado' using errcode = 'P0001', hint = 'sigue_egresado';
  end if;
  perform app.quirofano_candados(array(
    select x.sala_id || '/' || x.fecha from public.cirugia_suspensiones y
      join public.programaciones_quirofano x on x.id = y.programacion_id and x.servicio_id = y.servicio_id
     where y.egreso_estancia_id = e.id and y.servicio_id = v_servicio and y.unidad_id = v_unidad
       and y.anulada_en is null and y.resuelta_en is null));

  for s in select * from public.cirugia_suspensiones x
            where x.egreso_estancia_id = e.id and x.servicio_id = v_servicio and x.unidad_id = v_unidad
              and x.anulada_en is null and x.resuelta_en is null
            order by x.registrada_en, x.cirugia_id loop
    v_primera := coalesce(v_primera, s.id);
    m := null;
    k := null;
    v_material := null;
    select * into c from public.cirugias x where x.id = s.cirugia_id and x.servicio_id = v_servicio for update;
    select * into p from public.programaciones_quirofano x where x.id = s.programacion_id and x.servicio_id = v_servicio for update;
    if c.estado::text <> s.tipo or c.estancia_id is distinct from e.id then
      v_resultado := 'sin_cambio';
      v_motivo := 'otra_persona';
    else
      select * into k from public.programacion_cambios x
       where x.programacion_id = p.id and x.servicio_id = v_servicio and x.tipo = s.tipo order by x.orden desc limit 1;
      v_motivo := app.egreso_volver_al_lugar(p, v_quien);
      v_resultado := case when v_motivo is null then 'en_su_lugar' else 'por_programar' end;
      update public.cirugia_suspensiones set anulada_en = now(), anulada_motivo = 'Se deshizo el egreso'
       where id = s.id and servicio_id = v_servicio;
      update public.cirugias
         set estado = case when v_motivo is null then 'programada' else 'en_cola' end::public.estado_cirugia,
             programacion_actual_id = case when v_motivo is null then p.id end,
             veces_suspendida = greatest(0, veces_suspendida - (s.tipo = 'suspendida')::integer)
       where id = c.id and servicio_id = v_servicio returning * into c;
      if v_motivo is null then
        select * into p from public.programaciones_quirofano x where x.id = p.id and x.servicio_id = v_servicio;
        insert into public.programacion_cambios (unidad_id, servicio_id, programacion_id, tipo, despues, lote, deshace_lote, por)
        values (v_unidad, v_servicio, p.id, 'deshecha', app.programacion_foto(p), gen_random_uuid(), k.lote, v_quien);
        perform app.preparar_cirugia_interna(c.id, p.fecha);
      else
        perform app.soltar_programado(e.id);
      end if;
      v_material := app.material_al_regresar_cirugia(c.id);
      m := app.egreso_material(c);
    end if;
    v_texto := case v_motivo
      when 'ocupado' then 'Su lugar ya se ocupó'
      when 'no_cabe' then 'Ya no cabe en ese turno'
      when 'cerrado' then 'Ese lugar ya no está abierto para el servicio'
      when 'ya_paso' then 'Su hora ya pasó'
      when 'sin_autorizar' then 'Su lugar todavía no estaba autorizado'
      when 'sin_lugar' then 'No tenía fecha'
      when 'otra_persona' then 'Otra persona ya la cambió: se quedó como está'
      else 'Regresó a su lugar' end || case when v_resultado = 'por_programar' then ': quedó por programar' else '' end;
    v_lista := v_lista || (app.egreso_cirugia_json(c, p) || jsonb_build_object(
      'resultado', v_resultado, 'motivo', v_motivo, 'texto', v_texto, 'material', case when v_material is not null then
        jsonb_build_object('que', m.nombre, 'resultado', v_material) end));
  end loop;
  -- Las que ya estaban suspendidas vuelven a «Suspendidas» como estaban; las que alguien ya cambió, no se tocan.
  perform from public.cirugias x where x.estancia_id = e.id and x.servicio_id = v_servicio order by x.id for update;
  v_regresan := array(
    select y.id from public.cirugias y
      join public.cirugia_suspensiones x on x.cirugia_id = y.id and x.servicio_id = v_servicio and x.salida_estancia_id = e.id
       and x.resuelta_en is null and x.anulada_en is null
     where y.estancia_id = e.id and y.servicio_id = v_servicio and y.unidad_id = v_unidad and y.estado = 'suspendida' order by y.id);
  for c in select * from public.cirugias x where x.id = any (v_regresan) and x.servicio_id = v_servicio order by x.id loop
    v_material := app.material_al_regresar_cirugia(c.id);
    if v_material is not null then
      m := app.egreso_material(c);
      v_pedidos := v_pedidos || jsonb_build_object(c.id::text, jsonb_build_object('que', m.nombre, 'resultado', v_material));
    end if;
  end loop;
  v_ya := app.egreso_ya_suspendidas(e.id, v_servicio, 'en_suspendidas', v_pedidos);
  update public.cirugia_suspensiones x set salida_estancia_id = null
   where x.salida_estancia_id = e.id and x.servicio_id = v_servicio and x.cirugia_id = any (v_regresan)
     and x.resuelta_en is null and x.anulada_en is null;
  if found then
    perform app.quirofano_enviar(v_unidad, null, null, null);
  end if;
  if v_primera is null then
    return jsonb_build_object('cirugias', v_lista, 'ya_suspendidas', v_ya);
  end if;

  -- El aviso ya no es cierto: se retira. Se dice en qué quedó si el jefe ya lo había leído o si le toca darle fecha.
  update public.notificaciones set resuelta_en = now()
   where servicio_id = v_servicio and unidad_id = v_unidad and tipo = 'cirugia_egreso' and recurso_id = e.id
     and resuelta_en is null
  returning leida_en is not null into v_leido;
  -- Sin aviso previo (ninguna tenía lugar), v_leido es nulo y no se avisa.
  if v_leido or v_leido is not null and v_lista @> '[{"resultado": "por_programar"}]' then
    perform app.fn_notificar(v_servicio, 'cirugia_egreso', 'info',
      left('Egreso deshecho: ' || (select x.nombre_completo from public.pacientes x where x.id = e.paciente_id and x.unidad_id = v_unidad
                                      and x.servicio_id = any (app.servicios_del_hospital(v_unidad))), 200),
      'cirugia_egreso_deshecho:' || v_primera,
      left((select string_agg((x ->> 'que') || '. ' || (x ->> 'texto') || '.', ' ' order by n)
              from jsonb_array_elements(v_lista) with ordinality z (x, n) where x ->> 'fecha' is not null), 2000),
      null, 'estancia', e.id);
  end if;
  return jsonb_build_object('cirugias', v_lista, 'ya_suspendidas', v_ya);
end $$;

revoke all on function app.oficial_quitadas_por_egreso(uuid, jsonb, jsonb),
  app.egreso_cirugia_json(public.cirugias, public.programaciones_quirofano),
  app.egreso_por_cerrar(public.cirugias, public.programaciones_quirofano), app.egreso_material(public.cirugias),
  app.egreso_ya_suspendidas(uuid, uuid, text, jsonb), app.egreso_aviso_texto(uuid, uuid), app.egreso_aviso_al_dia(), app.egreso_no_se_reprograma(), app.egreso_cirugias(uuid), app.egreso_quitar_cirugias(uuid, text, text),
  app.egreso_volver_al_lugar(public.programaciones_quirofano, uuid), app.egreso_regresar_cirugias(uuid)
  from public, anon, authenticated, service_role;

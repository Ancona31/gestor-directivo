-- 0602 · Decisiones del piso (entrevista con Ángel del 6 dic; docs/especificacion/origen/entrevista-6-dic.md).
--
-- 1. Candado de prioritario al egreso (corrige 0593). Ángel: «Alta voluntaria también debe permitir,
--    así como defunción, y en caso de traslado a otra unidad también; las dos situaciones no son cosas
--    que podamos decidir nosotros directamente […] de todos modos el pendiente no se completó».
--    Con un prioritario del jefe abierto, app.fn_egresar_censo bloquea SOLO el alta y el cambio de
--    servicio. Defunción, alta voluntaria y traslado a otra unidad salen: su prioritario se cierra como
--    la defunción (pendiente cancelado, tomas sueltas, «no se pudo» atendido), con la nota de su tipo:
--    «Al egreso: no se completó (alta voluntaria)» / «(traslado a otra unidad)». El jefe lo ve en
--    «Mis prioritarios · hoy». Los demás pendientes se deciden como siempre.
--    Deshacer ese egreso reabre lo que cerró (0215) y ahora la prioridad vuelve con su pendiente
--    (como «Devolver al censo», 0593).
--
-- 2. Pendientes que se repiten al deshacer un egreso (0599). Ángel: «las series que se terminaron
--    solas vuelven solas, sin contar omisiones del tiempo fuera». app.fn_deshacer_egreso devuelve a
--    su estado de antes (activa o pausada) las series que terminaron CON ESE egreso (motivo egreso,
--    al capturarlo); las que alguien terminó a mano, o que cumplieron sus vueltas o su fecha, no.
--    Corren desde el deshacer (vigente_desde = ahora): el tiempo fuera no cuenta como omisión. Si el
--    periodo de su última vuelta sigue en curso, esa vuelta vuelve a estar vigente con su pendiente
--    reabierto (en cadena, como lo demás del egreso); si ya pasó, queda «terminada» y nace la del
--    periodo de ahora. Queda constancia en pendiente_serie_cambios («reanudar», motivo
--    egreso_deshecho). La fila de la serie solo puede volver de «terminada» así: motivo egreso y el
--    paciente otra vez en el censo (app.pendiente_serie_fija).
--
-- 3. Reporte del piso (0596): app.reporte_del_piso_en
--    · «altas» cuenta solo el alta; las altas voluntarias van aparte (altas_voluntarias);
--    · trae las series vivas de los pacientes en el censo con sus omisiones (estancia, omisiones,
--      seguidas): el conteo con camas del papel (las camas las pone la app con el censo, como todo
--      el reporte). Sin nombres ni textos de pendientes.
--    «Hoy» y «ayer» ya eran días de guardia 07–07 del servicio (app.dia_de_guardia_de).
--
-- 4. Marca «visto» del aviso de asignados (0595). Ángel: «marca visto discreta con la hora, para quien
--    asignó». Sin tabla nueva: public.pendiente_asignaciones.vista_en (una vez, nunca se borra). La
--    pone app.fn_asignados_vistos(pendientes) cuando el residente tiene el aviso en pantalla (la franja
--    abierta o el banner de lo nuevo): solo sus propias asignaciones vigentes, en el servicio de la
--    sesión. app.mis_asignados la trae (para no volver a marcar) y app.asignaciones_de_pendientes
--    trae por_mi, vista_en y vista_hora (HH:MI en la zona de la unidad del servicio) para quien asignó.
--
-- Reglas de varias unidades: toda función toma el servicio de la sesión en su primera línea (o de la
-- estancia ya tomada con él); los ids que llegan se buscan dentro de ese servicio; horas con la zona
-- de la unidad del servicio; sin tablas nuevas.

-- ── 1. Candado de prioritario al egreso ────────────────────────────────────────
do $$
declare
  def text := pg_get_functiondef(
    'app.fn_egresar_censo(uuid, public.tipo_egreso, public.medio_egreso, text, text, jsonb, text, timestamptz)'::regprocedure);
  nueva text := def;
  cambios text[][] := array[
    array[$v$  if v_prio is not null and p_tipo <> 'defuncion' then$v$,
          $v$  -- 0602 · Bloquea alta y cambio de servicio; defunción, alta voluntaria y traslado salen (Ángel, 6 dic).
  if v_prio is not null and p_tipo not in ('defuncion', 'alta_voluntaria', 'traslado') then$v$],
    array[$v$    n := n + app.cerrar_prioritarios_al_salir(e, 'Al egreso: ya no aplica (defunción)');$v$,
          $v$    n := n + app.cerrar_prioritarios_al_salir(e, case p_tipo
      when 'alta_voluntaria' then 'Al egreso: no se completó (alta voluntaria)'
      when 'traslado' then 'Al egreso: no se completó (traslado a otra unidad)'
      else 'Al egreso: ya no aplica (defunción)' end);$v$]];
  i integer;
begin
  for i in 1 .. array_length(cambios, 1) loop
    if position(cambios[i][1] in nueva) = 0 then
      raise exception 'app.fn_egresar_censo cambió: revisa «%»', cambios[i][1];
    end if;
    nueva := replace(nueva, cambios[i][1], cambios[i][2]);
  end loop;
  execute nueva;
end $$;

-- Deshacer el egreso reabre lo que cerró (datos.reabre = egreso_deshecho): la prioridad del jefe
-- sigue a la fila reabierta, como con «Deshacer» y «Devolver al censo».
do $$
declare
  def text := pg_get_functiondef('app.prioridad_sigue_al_reabierto()'::regprocedure);
  nueva text;
begin
  nueva := replace(def, $v$new.datos ->> 'reabre' = 'ingreso_restituido'$v$,
                   $v$new.datos ->> 'reabre' in ('ingreso_restituido', 'egreso_deshecho')$v$);
  if nueva = def then
    raise exception 'app.prioridad_sigue_al_reabierto cambió: revisa qué reabre';
  end if;
  execute nueva;
end $$;

-- ── 2. Series que vuelven al deshacer el egreso ────────────────────────────────
-- La serie solo cambia de estado, frecuencia (con su ancla y desde cuándo corre) y su término. De
-- «terminada» solo vuelve la que terminó por el egreso, cuando el paciente regresó al censo.
create or replace function app.pendiente_serie_fija() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  libres text[] := array['estado', 'frecuencia', 'ancla', 'vigente_desde', 'terminada_en', 'terminada_por',
                         'terminada_motivo', 'version', 'actualizado_en'];
begin
  if (to_jsonb(new) - libres) is distinct from (to_jsonb(old) - libres) then
    raise exception 'Una serie no se edita: se pausa, se reanuda, cambia de frecuencia o termina'
      using errcode = 'P0001';
  end if;
  if old.estado = 'terminada' then
    if not (old.terminada_motivo = 'egreso' and new.estado in ('activa', 'pausada')
            and exists (select from public.estancias e
                         where e.id = old.estancia_id and e.servicio_id = old.servicio_id
                           and e.egreso_en is null and e.invalidada_en is null)) then
      raise exception 'La serie ya terminó' using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;
revoke all on function app.pendiente_serie_fija() from public, anon, authenticated, service_role;

-- Las series que terminó el egreso que se deshace (capturado en p_captura) vuelven como estaban.
-- Llamada desde app.fn_deshacer_egreso con la estancia ya tomada (y del servicio de la sesión).
create or replace function app.series_vuelven_al_deshacer(e public.estancias, p_captura timestamptz)
returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_yo uuid := app.personal_actual();
  s public.pendiente_series;
  ult public.pendiente_serie_vueltas;
  p public.pendientes;
  nuevo public.pendientes;
  v_estado text;
  n integer := 0;
begin
  for s in select * from public.pendiente_series x
            where x.estancia_id = e.id and x.servicio_id = e.servicio_id and x.estado = 'terminada'
              and x.terminada_motivo = 'egreso' and x.terminada_en >= p_captura - interval '1 minute'
            order by x.creada_en, x.id
              for update loop
    -- Como estaba antes de terminar (la constancia de «terminar» guarda el estado de antes).
    select coalesce(c.antes ->> 'estado', 'activa') into v_estado
      from public.pendiente_serie_cambios c
     where c.servicio_id = e.servicio_id and c.serie_id = s.id and c.accion = 'terminar'
     order by c.en desc, c.id desc limit 1;
    v_estado := case when v_estado = 'pausada' then 'pausada' else 'activa' end;
    -- Ya hay otra serie viva igual (se pidió de nuevo mientras tanto): esta no vuelve.
    if exists (select from public.pendiente_series o
                where o.servicio_id = e.servicio_id and o.estancia_id = e.id and o.estado <> 'terminada'
                  and o.tipo = s.tipo
                  and coalesce(lower(trim(o.descripcion)), '') = coalesce(lower(trim(s.descripcion)), '')) then
      continue;
    end if;
    update public.pendiente_series
       set estado = v_estado, terminada_en = null, terminada_por = null, terminada_motivo = null,
           -- Corre desde ahora: el tiempo fuera no cuenta como omisión (en pausa no corre).
           vigente_desde = case when v_estado = 'activa' then now() else vigente_desde end
     where id = s.id and servicio_id = e.servicio_id;
    insert into public.pendiente_serie_cambios
      (unidad_id, servicio_id, estancia_id, serie_id, accion, antes, despues, por)
    values (s.unidad_id, s.servicio_id, s.estancia_id, s.id, 'reanudar',
            jsonb_build_object('estado', 'terminada', 'frecuencia', s.frecuencia),
            jsonb_build_object('estado', v_estado, 'frecuencia', s.frecuencia, 'motivo', 'egreso_deshecho'), v_yo);
    -- Su última vuelta, cerrada por ese egreso y con el periodo en curso: vuelve a estar vigente con
    -- su pendiente reabierto en cadena (la de un periodo ya pasado se queda como está).
    select * into ult from public.pendiente_serie_vueltas x
     where x.servicio_id = e.servicio_id and x.serie_id = s.id
     order by x.periodo_desde desc limit 1;
    if v_estado = 'activa' and ult.id is not null and ult.resultado is not null and ult.pendiente_id is not null
       and ult.periodo_hasta > now() then
      select * into p from public.pendientes x
       where x.id = ult.pendiente_id and x.servicio_id = e.servicio_id and x.estado <> 'abierto'
         and x.cierre_nota like 'Al egreso:%' and x.cerrado_en >= p_captura - interval '1 minute';
      if p.id is not null then
        insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, descripcion, origen, anterior_id,
                                       datos, creado_por, del_jefe)
        values (p.unidad_id, p.servicio_id, p.estancia_id, p.tipo, p.descripcion, 'cadena', p.id,
                p.datos || jsonb_build_object('reabre', 'egreso_deshecho'), v_yo, p.del_jefe)
        on conflict do nothing
        returning * into nuevo;
        if nuevo.id is not null then
          update public.pendiente_serie_vueltas
             set pendiente_id = nuevo.id, resultado = null, motivo = null, cerrada_en = null
           where id = ult.id and servicio_id = e.servicio_id and resultado is not null;
        end if;
      end if;
    end if;
    if v_estado = 'activa' then
      perform app.serie_poner_al_dia(s.id, e.servicio_id, now());
    end if;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function app.series_vuelven_al_deshacer(public.estancias, timestamptz)
  from public, anon, authenticated, service_role;

-- app.fn_deshacer_egreso (0215): las series vuelven antes de reabrir lo demás; el pendiente de una
-- vuelta no se reabre suelto (lo hace su serie, solo si su periodo sigue en curso).
do $$
declare
  def text := pg_get_functiondef('app.fn_deshacer_egreso(uuid, text)'::regprocedure);
  nueva text := def;
  cambios text[][] := array[
    array[$v$  -- Lo que cerró ese egreso vuelve abierto, con su nacimiento (reapertura, 0141). Se cerró al$v$,
          $v$  -- 0602 · Las series que terminaron solas con este egreso vuelven como estaban (Ángel, 6 dic).
  perform app.series_vuelven_al_deshacer(v_e, v_captura);

  -- Lo que cerró ese egreso vuelve abierto, con su nacimiento (reapertura, 0141). Se cerró al$v$],
    array[$v$     and not exists (select from public.pendientes s where s.anterior_id = x.id and s.tipo = x.tipo)$v$,
          $v$     and not exists (select from public.pendientes s where s.anterior_id = x.id and s.tipo = x.tipo)
     and not exists (select from public.pendiente_serie_vueltas v
                      where v.servicio_id = v_servicio and v.pendiente_id = x.id)$v$]];
  i integer;
begin
  for i in 1 .. array_length(cambios, 1) loop
    if position(cambios[i][1] in nueva) = 0 then
      raise exception 'app.fn_deshacer_egreso cambió: revisa «%»', cambios[i][1];
    end if;
    nueva := replace(nueva, cambios[i][1], cambios[i][2]);
  end loop;
  execute nueva;
end $$;

-- ── 3. Reporte del piso ────────────────────────────────────────────────────────
do $$
declare
  def text := pg_get_functiondef('app.reporte_del_piso_en(timestamptz)'::regprocedure);
  nueva text := def;
  cambios text[][] := array[
    -- Las altas voluntarias, aparte de las altas (Ángel, 6 dic).
    array[$v$x.egreso_tipo in ('alta', 'alta_voluntaria'))$v$, $v$x.egreso_tipo = 'alta')$v$],
    -- Las omisiones de los pendientes que se repiten, por estancia (las camas las pone el censo).
    array[$v$    'firma', jsonb_build_object($v$,
          $v$    'series', coalesce((
      select jsonb_agg(jsonb_build_object('estancia_id', s.estancia_id,
                                          'omisiones', (r.j ->> 'omisiones')::integer,
                                          'seguidas', (r.j ->> 'racha')::integer)
                       order by s.estancia_id, s.creada_en, s.id)
        from public.pendiente_series s
        join public.estancias e on e.id = s.estancia_id and e.servicio_id = v_servicio
                               and e.egreso_en is null and e.invalidada_en is null
        cross join lateral (select app.serie_resumen(s) as j) r
       where s.servicio_id = v_servicio and s.estado <> 'terminada'), '[]'::jsonb),
    'firma', jsonb_build_object($v$]];
  i integer;
begin
  for i in 1 .. array_length(cambios, 1) loop
    if position(cambios[i][1] in nueva) = 0 then
      raise exception 'app.reporte_del_piso_en cambió: revisa «%»', cambios[i][1];
    end if;
    nueva := replace(nueva, cambios[i][1], cambios[i][2]);
  end loop;
  execute nueva;
end $$;
comment on function app.reporte_del_piso_en(timestamptz) is
  'Reporte del piso a un instante (0596; 0602: altas voluntarias aparte y omisiones de las series): solo para pruebas y para app.reporte_del_piso(); nadie de la app elige la hora.';

-- ── 4. Marca «visto» del aviso de asignados ────────────────────────────────────
alter table public.pendiente_asignaciones add column vista_en timestamptz;
comment on column public.pendiente_asignaciones.vista_en is
  'Cuándo el residente tuvo el aviso de esta asignación en pantalla (0602). Se pone una vez; quien asignó ve «visto 14:32».';

-- Fila fija: solo se retira (una vez) y se marca vista (una vez).
create or replace function app.pendiente_asignacion_fija() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  if (new.unidad_id, new.servicio_id, new.pendiente_id, new.estancia_id, new.asignada_a, new.asignada_por,
      new.origen, new.asignada_en, new.clave_idempotencia, new.creado_en)
     is distinct from
     (old.unidad_id, old.servicio_id, old.pendiente_id, old.estancia_id, old.asignada_a, old.asignada_por,
      old.origen, old.asignada_en, old.clave_idempotencia, old.creado_en)
     or old.retirada_en is not null
     or (old.vista_en is not null and new.vista_en is distinct from old.vista_en) then
    raise exception 'Una asignación solo se retira; para otra persona se crea otra' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function app.pendiente_asignacion_fija() from public, anon, authenticated, service_role;

-- El residente tuvo en pantalla el aviso de estos pendientes: marca sus asignaciones vigentes (las
-- suyas, en el servicio de la sesión) que no estaban vistas. Idempotente; devuelve cuántas marcó.
create or replace function app.fn_asignados_vistos(p_pendientes uuid[]) returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_yo uuid;
  n integer;
begin
  if v_servicio is null or coalesce(app.ambito(), '') not in ('jefe', 'personal') then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  v_yo := app.personal_actual();
  if v_yo is null or p_pendientes is null or cardinality(p_pendientes) = 0 then
    return 0;
  end if;
  if cardinality(p_pendientes) > 200 then
    raise exception 'Demasiados pendientes de una vez' using errcode = '22023';
  end if;
  update public.pendiente_asignaciones a
     set vista_en = now()
   where a.servicio_id = v_servicio and a.asignada_a = v_yo and a.retirada_en is null and a.vista_en is null
     and a.pendiente_id = any (p_pendientes);
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function app.fn_asignados_vistos(uuid[]) from public, anon, service_role;
grant execute on function app.fn_asignados_vistos(uuid[]) to authenticated;
comment on function app.fn_asignados_vistos(uuid[]) is
  'Marca «visto» las asignaciones vigentes de quien mira para esos pendientes (0602). Servicio y persona de la sesión.';

-- Lo asignado a quien mira (0595), ahora con vista_en (la pantalla no vuelve a marcar lo ya visto).
create or replace function app.mis_asignados() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_yo uuid;
begin
  if v_servicio is null or coalesce(app.ambito(), '') not in ('jefe', 'personal') then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  v_yo := app.personal_actual();
  if v_yo is null then
    return '[]'::jsonb;
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'pendiente_id', x.id, 'estancia_id', e.id,
             'tipo', x.tipo, 'descripcion', x.descripcion, 'datos', x.datos,
             'paciente', pa.nombre_completo, 'cama', e.cama,
             -- Sin cama: dónde espera (URG, REC u otro), como el censo.
             'espera', case when e.cama is null then (
                select jsonb_build_object('lugar', w.lugar, 'detalle', w.detalle)
                  from public.esperas_de_cama w
                 where w.estancia_id = e.id and w.servicio_id = v_servicio and w.hasta is null) end,
             'asignada_en', a.asignada_en,
             'vista_en', a.vista_en,
             'por', jsonb_build_object('id', m.id, 'nombre', m.nombre_completo,
                                       'jefe', a.origen = 'jefe'),
             'prioritario', exists (select from public.pendiente_prioridades r
                                     where r.servicio_id = v_servicio and r.pendiente_id = x.id
                                       and r.retirada_en is null))
           order by a.asignada_en desc, a.id)
      from public.pendiente_asignaciones a
      join public.pendientes x on x.id = a.pendiente_id and x.servicio_id = v_servicio
                              and x.estado = 'abierto'
      join public.estancias e on e.id = a.estancia_id and e.servicio_id = v_servicio
                             and e.egreso_en is null and e.invalidada_en is null
      join public.pacientes pa on pa.id = e.paciente_id
      join public.personal m on m.id = a.asignada_por and m.servicio_id = v_servicio
     where a.servicio_id = v_servicio and a.asignada_a = v_yo and a.retirada_en is null), '[]'::jsonb);
end $$;
revoke all on function app.mis_asignados() from public, anon, service_role;
grant execute on function app.mis_asignados() to authenticated;

-- A quién se asignó cada pendiente abierto (0352), con lo que ve quien lo asignó: si el residente
-- ya tuvo el aviso en pantalla y a qué hora de la unidad.
do $$
declare
  def text := pg_get_functiondef('app.asignaciones_de_pendientes()'::regprocedure);
  ancla text := $v$'para_mi', v_yo is not null and a.asignada_a = v_yo)$v$;
begin
  if position(ancla in def) = 0 then
    raise exception 'app.asignaciones_de_pendientes cambió: revisa qué devuelve';
  end if;
  execute replace(def, ancla, $v$'para_mi', v_yo is not null and a.asignada_a = v_yo,
             'por_mi', v_yo is not null and a.asignada_por = v_yo,
             'vista_en', a.vista_en,
             'vista_hora', to_char(a.vista_en at time zone
                                     coalesce(app.zona_horaria_servicio(v_servicio), app.zona_horaria_de_fabrica()),
                                   'HH24:MI'))$v$);
end $$;

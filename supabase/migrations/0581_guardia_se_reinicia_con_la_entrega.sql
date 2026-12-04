-- 0581 · «Cómo va la guardia» se reinicia con la ENTREGA, no a las 07:00 (Ángel, 4 dic; docs/
-- especificacion/origen/recien-ingresado-y-guardia.md, punto C). Sobre 0219–0330.
--
--   «El widget de cómo va la guardia no se reinicie hasta que se complete la entrega de guardia. Si
--    los residentes no completan su entrega, el cuadrito seguirá mostrando la guardia pasada y tiene
--    que aparecer una nota roja que diga "No se ha entregado guardia, entregar guardia para
--    actualizar".» · «La guardia B no tiene la culpa de que la A no haya entregado.»
--
-- 1. Hasta cuándo: la entrega se sigue cerrando de las 05:00 a la hora de corte que elige el jefe
--    (0219), pero la de FÁBRICA pasa de 09:00 a «Todo el relevo» (19:00): la nota dice «entregar
--    guardia para actualizar», así que la guardia atrasada tiene que poder entregar. De las 07:00 a
--    la hora de corte, sin entrega, la guardia está ATRASADA: el cuadro muestra la guardia pasada
--    con la nota roja para todos. A la hora de corte (a más tardar las 19:00, cuando el relevo pasa
--    a la guardia siguiente) se cierra SOLA como «no entregada» (sin fila: se calcula al leer, 0222)
--    y el cuadro pasa a la guardia que va, con lo acumulado desde sus 07:00: la guardia B no carga
--    con la A y entrega a la C con normalidad. Nunca hay dos guardias atrasadas: el relevo de ahora
--    es uno (0185). El jefe que elija una hora más temprana (08:00…12:00) la sigue teniendo.
-- 2. El jefe la da por entregada con un toque: app.fn_dar_por_entregada(clave). Queda registrado
--    que la cerró él y no la guardia: entregas_guardia.cierre = 'jefe' (las de la guardia, 'guardia').
--    La regla de los residentes no cambia (app.fn_entregar_guardia y la restricción
--    entregas_guardia_cierra_la_guardia de 0187 siguen igual); solo el jefe (o su suplente vigente,
--    app.es_jefe) cierra así, de las 07:00 del corte a la hora de corte. En la cuenta del mes
--    (0222) una guardia que cerró el jefe cuenta como no entregada por la guardia.
-- 3. Servicio sin residentes (o sin guardias): no se reclama a nadie ni hay nota roja; el jefe cierra
--    la guardia a mano con el mismo toque (también sin guardias configuradas) y queda registrado.
-- 4. app.estado_entrega agrega: corte_en (las 07:00 del relevo), atrasada (pasó el corte y no se ha
--    entregado), con_residentes (corre el flujo completo) y puedo_dar_por_entregada (el jefe).
--    entrega_guardia_json agrega «cierre».
--
-- El servicio y la persona salen SIEMPRE de la sesión. Idempotente.

-- ── 1. Tabla ───────────────────────────────────────────────────────────────────
alter table public.entregas_guardia
  add column if not exists cierre text not null default 'guardia';
do $$
begin
  if not exists (select from pg_constraint where conname = 'entregas_guardia_cierre') then
    alter table public.entregas_guardia add constraint entregas_guardia_cierre
      check (cierre in ('guardia', 'jefe'));
  end if;
  -- A quién se entregó: a una guardia (0185) o a una persona (antes); la que cierra el jefe en un
  -- servicio sin guardias no tiene ni una ni otra.
  alter table public.entregas_guardia drop constraint if exists entregas_guardia_a_quien;
  alter table public.entregas_guardia add constraint entregas_guardia_a_quien
    check (recibe_id is not null or (guardia_entrega_id is not null and guardia_recibe_id is not null)
           or cierre = 'jefe');
end $$;
comment on column public.entregas_guardia.cierre is
  '''guardia'': la cerró la guardia (fn_entregar_guardia). ''jefe'': el jefe la dio por entregada (fn_dar_por_entregada, 0581).';
call auditoria.activar('public.entregas_guardia');

-- ── 2. La hora de corte de fábrica: todo el relevo ─────────────────────────────
create or replace function app.hora_corte_entrega(p_servicio uuid) returns time
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(
    (select case when c.banderas #>> '{censo,entrega_hora_corte}' ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
                  and (c.banderas #>> '{censo,entrega_hora_corte}')::time between time '07:15' and time '19:00'
                 then (c.banderas #>> '{censo,entrega_hora_corte}')::time end
       from public.configuracion_servicio c
      where c.servicio_id = p_servicio),
    time '19:00')
$$;
do $$
declare
  def text := pg_get_functiondef('app.censo_valores_de_fabrica()'::regprocedure);
  nueva text;
begin
  if position($v$'entrega_hora_corte', '19:00'$v$ in def) > 0 then
    return;
  end if;
  nueva := replace(def, $v$'entrega_hora_corte', '09:00'$v$, $v$'entrega_hora_corte', '19:00'$v$);
  if nueva = def then
    raise exception 'app.censo_valores_de_fabrica cambió: revisa la hora de corte de fábrica';
  end if;
  execute nueva;
end $$;

-- ── 3. ¿Corre el flujo completo? ────────────────────────────────────────────────
-- Guardias en el relevo y alguien en ellas (la que entrega su día o la que recibe el del corte). Sin
-- eso, no se reclama a nadie: el jefe la cierra a mano.
create or replace function app.relevo_con_residentes(p_servicio uuid, p_corte date, p_entrega uuid, p_recibe uuid)
returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select p_entrega is not null and p_recibe is not null and exists (
    select from public.personal p
     where p.servicio_id = p_servicio and p.tipo = 'residente' and p.activo
       and (app.es_de_la_guardia(p_servicio, p.id, p_entrega, p_corte - 1)
            or app.es_de_la_guardia(p_servicio, p.id, p_recibe, p_corte)))
$$;
revoke all on function app.relevo_con_residentes(uuid, date, uuid, uuid) from public, anon, authenticated, service_role;

-- Si la cerró el jefe, el mensaje lo dice. Sobre la definición vigente.
do $$
declare
  def text := pg_get_functiondef('app.fn_entregar_guardia(uuid, integer, jsonb, uuid, uuid)'::regprocedure);
  nueva text;
begin
  if position('dio por entregada' in def) > 0 then
    return;
  end if;
  nueva := replace(def, $v$raise exception 'Ya se entregó a las %', to_char(v_previa.entregada_en$v$,
                   $v$raise exception '% a las %', case when v_previa.cierre = 'jefe' then 'El jefe la dio por entregada' else 'Ya se entregó' end, to_char(v_previa.entregada_en$v$);
  if nueva = def then
    raise exception 'app.fn_entregar_guardia cambió: revisa el mensaje de ya entregada';
  end if;
  execute nueva;
end $$;

-- ── 4. La entrega como JSON: quién la cerró ────────────────────────────────────
create or replace function app.entrega_guardia_json(e public.entregas_guardia) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object(
    'id', e.id,
    'entregada_en', e.entregada_en,
    'pacientes', e.pacientes,
    'relevo', e.relevo,
    'periodo', case when e.relevo is not null then jsonb_build_object(
                 'desde', app.inicio_guardia_del_relevo(e.servicio_id, e.relevo),
                 'hasta', app.inicio_guardia_del_relevo(e.servicio_id, e.relevo + 1)) end,
    'guardia_entrega', (select jsonb_build_object('id', g.id, 'nombre', g.nombre)
                          from public.guardias g
                         where g.id = e.guardia_entrega_id and g.servicio_id = e.servicio_id),
    'guardia_recibe', (select jsonb_build_object('id', g.id, 'nombre', g.nombre)
                         from public.guardias g
                        where g.id = e.guardia_recibe_id and g.servicio_id = e.servicio_id),
    'cierre_fuera_del_relevo', e.cierre_fuera_del_relevo,
    'cerro_quien_recibe', e.cerro_quien_recibe,
    'cierre', e.cierre,
    'recibida', (select jsonb_build_object('por', jsonb_build_object('id', p.id, 'nombre', p.nombre_completo),
                                           'en', a.recibido_en, 'automatico', a.automatico)
                   from public.acuses_entrega a
                   join public.personal p on p.id = a.recibio_por and p.servicio_id = a.servicio_id
                  where a.entrega_id = e.id and a.servicio_id = e.servicio_id),
    'vigilar', (select count(*) from public.entrega_vigilar v
                 where v.servicio_id = e.servicio_id and v.relevo = e.relevo
                   and (cardinality(v.etiquetas) > 0 or v.texto is not null)))
$$;
revoke all on function app.entrega_guardia_json(public.entregas_guardia)
  from public, anon, authenticated, service_role;

-- ── 5. El jefe la da por entregada ─────────────────────────────────────────────
create or replace function app.fn_dar_por_entregada(p_clave_idempotencia uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_yo uuid := app.personal_actual();
  v_ahora timestamptz := now();
  v_zona text;
  v_relevo record;
  v_previa public.entregas_guardia;
  r public.entregas_guardia;
begin
  if p_clave_idempotencia is null then
    raise exception 'Falta la clave' using errcode = '22023';
  end if;
  -- Doble toque o reintento: la misma.
  select * into r from public.entregas_guardia
   where servicio_id = v_servicio and clave_idempotencia = p_clave_idempotencia;
  if r.id is not null then
    return app.entrega_guardia_json(r);
  end if;
  if not app.es_jefe() then
    raise exception 'Solo el jefe da por entregada la guardia; la entrega la cierra la guardia'
      using errcode = '42501', hint = 'solo_jefe';
  end if;
  v_zona := coalesce(app.zona_horaria_servicio(v_servicio), 'UTC');
  select * into v_relevo from app.relevo_de_entrega(v_servicio, v_ahora);
  v_previa := app.entrega_del_relevo(v_servicio, v_relevo.corte);
  if v_previa.id is not null then
    raise exception '% a las %',
      case when v_previa.cierre = 'jefe' then 'Ya la diste por entregada' else 'Ya se entregó' end,
      to_char(v_previa.entregada_en at time zone v_zona, 'HH24:MI')
      using errcode = 'P0001', hint = 'ya_entregada';
  end if;
  -- Hasta que la guardia termina (07:00 del corte) es de la guardia que va; pasada la hora de corte
  -- ya se cerró sola como no entregada.
  if v_ahora < app.inicio_de_guardia(v_servicio, v_relevo.corte) then
    raise exception 'La guardia todavía no termina: se da por entregada desde las 07:00'
      using errcode = 'P0001', hint = 'antes_de_hora';
  end if;
  if v_ahora > app.limite_entrega(v_servicio, v_relevo.corte) then
    raise exception 'Pasó la hora de corte (%): queda como no entregada',
      to_char(app.limite_entrega(v_servicio, v_relevo.corte) at time zone v_zona, 'HH24:MI')
      using errcode = 'P0001', hint = 'fuera_de_hora';
  end if;
  begin
    insert into public.entregas_guardia (unidad_id, servicio_id, clave_idempotencia, guardia_desde, entrega_por,
                                         entrega_sesion, recibe_id, pacientes, secciones, entregada_en,
                                         cierre_fuera_del_relevo, relevo, cerro_quien_recibe, cierre)
    select s.unidad_id, s.id, p_clave_idempotencia, app.inicio_guardia_del_relevo(v_servicio, v_relevo.corte),
           v_yo, auth.uid(), null,
           (select count(*) from public.estancias e
             where e.servicio_id = v_servicio and e.egreso_en is null and e.invalidada_en is null),
           '{}'::jsonb, v_ahora, false, v_relevo.corte, false, 'jefe'
      from public.servicios s where s.id = v_servicio
    returning * into r;
  exception when unique_violation then
    select * into r from public.entregas_guardia
     where servicio_id = v_servicio and clave_idempotencia = p_clave_idempotencia;
    if r.id is null then
      v_previa := app.entrega_del_relevo(v_servicio, v_relevo.corte);
      raise exception 'Ya se entregó a las %', to_char(v_previa.entregada_en at time zone v_zona, 'HH24:MI')
        using errcode = 'P0001', hint = 'ya_entregada';
    end if;
  end;
  return app.entrega_guardia_json(r);
end $$;
revoke all on function app.fn_dar_por_entregada(uuid) from public, anon, service_role;
grant execute on function app.fn_dar_por_entregada(uuid) to authenticated;

-- ── 6. Estado de la entrega de ahora ───────────────────────────────────────────
create or replace function app.estado_entrega() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_ahora timestamptz := now();
  v_relevo record;
  v_yo uuid;
  v_inicio timestamptz;
  v_limite timestamptz;
  v_corte_en timestamptz;
  v_cierra text;
  v_puedo boolean;
  v_recibir boolean := false;
  v_atrasada boolean;
  r public.entregas_guardia;
begin
  if v_servicio is null or not (app.es_jefe() or app.ambito() in ('personal', 'quirofano')) then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  v_yo := app.personal_actual();
  select * into v_relevo from app.relevo_de_entrega(v_servicio, v_ahora);
  r := app.entrega_del_relevo(v_servicio, v_relevo.corte);
  v_inicio := app.inicio_entrega(v_servicio, v_relevo.corte);
  v_limite := app.limite_entrega(v_servicio, v_relevo.corte);
  v_corte_en := app.inicio_de_guardia(v_servicio, v_relevo.corte);
  v_atrasada := r.id is null and v_ahora >= v_corte_en and v_ahora <= v_limite;
  v_cierra := case when v_relevo.entrega is not null
                   then app.guardia_que_cierra(v_servicio, v_relevo.entrega, v_relevo.corte) end;
  -- La misma regla que exige app.fn_entregar_guardia.
  v_puedo := r.id is null and v_ahora >= v_inicio and v_ahora <= v_limite
             and v_relevo.recibe is not null and v_relevo.entrega is not null
             and (app.es_de_la_guardia(v_servicio, v_yo, v_relevo.entrega, v_relevo.corte - 1)
                  or (v_cierra = 'recibe'
                      and app.es_de_la_guardia(v_servicio, v_yo, v_relevo.recibe, v_relevo.corte)));
  -- La misma regla que exige app.fn_acusar_entrega.
  if r.id is not null and r.relevo = v_relevo.corte
     and not exists (select from public.acuses_entrega a
                      where a.entrega_id = r.id and a.servicio_id = v_servicio) then
    v_recibir := app.es_de_la_guardia(v_servicio, v_yo, r.guardia_recibe_id, r.relevo);
  end if;
  return jsonb_build_object(
    'corte', v_relevo.corte,
    'entrega', (select jsonb_build_object('id', g.id, 'nombre', g.nombre) from public.guardias g
                 where g.id = v_relevo.entrega and g.servicio_id = v_servicio),
    'recibe', (select jsonb_build_object('id', g.id, 'nombre', g.nombre) from public.guardias g
                where g.id = v_relevo.recibe and g.servicio_id = v_servicio),
    'inicio', v_inicio,
    'limite', v_limite,
    'corte_en', v_corte_en,
    'antes_de_hora', r.id is null and v_ahora < v_inicio,
    'vencida', r.id is null and v_ahora > v_limite,
    'atrasada', v_atrasada,
    'con_residentes', app.relevo_con_residentes(v_servicio, v_relevo.corte, v_relevo.entrega, v_relevo.recibe),
    'cierra', v_cierra,
    'puedo_cerrar', coalesce(v_puedo, false),
    'puedo_recibir', coalesce(v_recibir, false),
    'puedo_dar_por_entregada', v_atrasada and app.es_jefe(),
    'cerrada', case when r.id is not null then app.entrega_guardia_json(r) end);
end $$;
revoke all on function app.estado_entrega() from public, anon, service_role;
grant execute on function app.estado_entrega() to authenticated;

-- ── 7. La cuenta del mes: la que cerró el jefe tampoco la entregó la guardia ───
create or replace function app.entregas_no_hechas(p_servicio uuid, p_desde date, p_hasta date)
returns table (guardia_id uuid, nombre text, no_hechas integer)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_ancla date;
  v_primera date;
  v_inicio date;
  v_dia date;
  v_entrega uuid;
  v_recibe uuid;
  v_le_toca uuid;
  v_hecha public.entregas_guardia;
  v_cuenta jsonb := '{}'::jsonb;
begin
  select min(coalesce(r.ancla, r.desde)) into v_ancla
    from public.guardia_rotaciones r
   where r.servicio_id = p_servicio and r.anulado_en is null;
  select min(coalesce(e.relevo, app.dia_de_guardia(e.entregada_en + interval '12 hours'))) into v_primera
    from public.entregas_guardia e
   where e.servicio_id = p_servicio;
  if v_ancla is null or v_primera is null or p_desde is null or p_hasta is null then
    return;
  end if;
  v_inicio := greatest(p_desde, v_ancla, v_primera);
  v_dia := v_inicio;
  while v_dia <= p_hasta loop
    v_hecha := app.entrega_del_relevo(p_servicio, v_dia);
    -- Sin entrega al cerrarse el relevo (se cerró sola), o la cerró el jefe.
    if (v_hecha.id is null and now() > app.limite_entrega(p_servicio, v_dia))
       or v_hecha.cierre = 'jefe' then
      select g.guardia_id into v_entrega from app.guardia_del_dia(p_servicio, v_dia - 1) g;
      select g.guardia_id into v_recibe from app.guardia_del_dia(p_servicio, v_dia) g;
      if v_entrega is not null and v_recibe is not null then
        v_le_toca := case app.guardia_que_cierra(p_servicio, v_entrega, v_dia)
                       when 'recibe' then v_recibe else v_entrega end;
        v_cuenta := jsonb_set(v_cuenta, array[v_le_toca::text],
                              to_jsonb(coalesce((v_cuenta ->> v_le_toca::text)::integer, 0) + 1));
      end if;
    end if;
    v_entrega := null;
    v_recibe := null;
    v_dia := v_dia + 1;
  end loop;
  return query
    select g.id, g.nombre, (c.value #>> '{}')::integer
      from jsonb_each(v_cuenta) c
      join public.guardias g on g.id = c.key::uuid and g.servicio_id = p_servicio
     order by g.nombre, g.id;
end $$;
revoke all on function app.entregas_no_hechas(uuid, date, date) from public, anon, authenticated, service_role;

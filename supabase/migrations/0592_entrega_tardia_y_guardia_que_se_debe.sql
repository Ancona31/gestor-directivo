-- 0592 · Entrega tardía y la guardia que se debe (Ángel, 5 dic; docs/especificacion/origen/
-- recien-ingresado-y-guardia.md, punto C2). Corrige 0581, que ya está aplicada: no se edita.
--
--   «Si los residentes de una guardia no entregan, permanezca en rojo en todas las aplicaciones de
--    todos los usuarios: la guardia no ha entregado. Para que todo el día se esté viendo que la
--    guardia no entregó. Para que lo vea el jefe. Pero eso no quiere decir que los pendientes de la
--    guardia B no estén en background: ellos siguen avanzando. Cuando por fin los de la guardia A
--    se dignen a entregar, entonces aparece la pantalla de la guardia B.»
--   Y: cuando a la guardia B le toca entregar, la de A se cierra sola como no entregada y B entrega
--   a C; el jefe la puede dar por entregada con un toque.
--
-- Relevo del corte D: la guardia del día D-1 (A) entrega a la del día D (B) a las 07:00 de D.
--
-- 1. La hora de corte vuelve a la de fábrica de siempre (09:00, opciones 07:15–19:00) y ahora solo
--    dice «a tiempo»: lo que se entrega después es «entregada tarde» (entregas_guardia.tarde) y
--    sigue contando como entrega no hecha (0222), aparte como tardía, con su hora real.
-- 2. La guardia que se DEBE: el relevo del día de guardia de ahora (07:00 a 07:00, zona de la
--    unidad) mientras no tenga entrega. A la debe desde las 07:00 de D hasta las 07:00 de D+1 y en
--    todo ese tramo puede entregar (app.fin_de_la_entrega), el jefe darla por entregada
--    (fn_dar_por_entregada) o pedir que la entreguen (fn_pedir_entrega). A las 07:00 de D+1 queda
--    «no entregada» (sin fila: se calcula al leer, como en 0222) y la que se debe pasa a ser la de
--    B. Nunca dos atrasadas: el día de guardia de ahora es uno.
-- 3. Qué relevo ve cada quien (app.relevo_para): el que se debe, para todos; salvo que desde las
--    05:00 de D+1 quien puede cerrar el de D+1 (B) y no el de D prepara y entrega el suyo: A no le
--    bloquea. Sin deuda, el de siempre (app.relevo_de_entrega, que cambia a las 19:00), salvo que A
--    haya entregado después de las 19:00: su entrega se sigue viendo (y se acusa) hasta las 05:00.
-- 4. app.estado_entrega agrega `hasta` (fin del tramo), `tarde` y `debe` (la guardia que se debe:
--    lo que pinta la nota roja y congela el cuadro para todos). El trigger que llena las guardias
--    respeta el relevo que trae la fila (una entrega tardía después de las 19:00 es del relevo que se
--    debe, no del siguiente).
-- 5. app.entregas_no_hechas agrega `tardias` (cuántas de las no hechas se entregaron tarde).
--
-- El servicio y la persona salen SIEMPRE de la sesión. Idempotente.

-- ── 1. La hora de corte de fábrica vuelve a las 09:00 ──────────────────────────
create or replace function app.hora_corte_entrega(p_servicio uuid) returns time
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(
    (select case when c.banderas #>> '{censo,entrega_hora_corte}' ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
                  and (c.banderas #>> '{censo,entrega_hora_corte}')::time between time '07:15' and time '19:00'
                 then (c.banderas #>> '{censo,entrega_hora_corte}')::time end
       from public.configuracion_servicio c
      where c.servicio_id = p_servicio),
    time '09:00')
$$;
comment on function app.hora_corte_entrega(uuid) is
  'Hasta qué hora del día del corte la entrega es «a tiempo» (0219; de fábrica 09:00, 0592). Después todavía se entrega, como tardía, hasta las 07:00 siguientes.';
do $$
declare
  def text := pg_get_functiondef('app.censo_valores_de_fabrica()'::regprocedure);
  nueva text;
begin
  if position($v$'entrega_hora_corte', '09:00'$v$ in def) > 0 then
    return;
  end if;
  nueva := replace(def, $v$'entrega_hora_corte', '19:00'$v$, $v$'entrega_hora_corte', '09:00'$v$);
  if nueva = def then
    raise exception 'app.censo_valores_de_fabrica cambió: revisa la hora de corte de fábrica';
  end if;
  execute nueva;
end $$;

-- ── 2. Entregada tarde ─────────────────────────────────────────────────────────
alter table public.entregas_guardia
  add column if not exists tarde boolean not null default false;
comment on column public.entregas_guardia.tarde is
  'La guardia la entregó después de la hora de corte (0592): cuenta como entrega no hecha, aparte como tardía.';
call auditoria.activar('public.entregas_guardia');

-- ── 3. El tramo de la entrega y la guardia que se debe ─────────────────────────
-- Fin del tramo del relevo del corte D: las 07:00 de D+1, cuando le toca entregar a la siguiente.
create or replace function app.fin_de_la_entrega(p_servicio uuid, p_corte date) returns timestamptz
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select app.inicio_de_guardia(p_servicio, p_corte + 1)
$$;
revoke all on function app.fin_de_la_entrega(uuid, date) from public, anon, authenticated, service_role;

-- ¿Puede esta persona cerrar el relevo del corte D? La misma regla de app.fn_entregar_guardia: de la
-- guardia que entrega (su día, D-1) o, si nadie de ella estuvo, de la que recibe (D).
create or replace function app.puede_cerrar_relevo(p_servicio uuid, p_persona uuid, p_corte date)
returns boolean
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_entrega uuid;
  v_recibe uuid;
begin
  if p_servicio is null or p_persona is null or p_corte is null then
    return false;
  end if;
  select g.guardia_id into v_entrega from app.guardia_del_dia(p_servicio, p_corte - 1) g;
  select g.guardia_id into v_recibe from app.guardia_del_dia(p_servicio, p_corte) g;
  if v_entrega is null or v_recibe is null then
    return false;
  end if;
  return app.es_de_la_guardia(p_servicio, p_persona, v_entrega, p_corte - 1)
      or (app.guardia_que_cierra(p_servicio, v_entrega, p_corte) = 'recibe'
          and app.es_de_la_guardia(p_servicio, p_persona, v_recibe, p_corte));
end $$;
revoke all on function app.puede_cerrar_relevo(uuid, uuid, date) from public, anon, authenticated, service_role;

-- El relevo que se debe en un instante: el del día de guardia de ese instante (su corte ya pasó)
-- mientras no tenga entrega. null si ya se entregó (o el jefe la dio por entregada). Como en 0581,
-- vale para todo servicio: sin residentes, la cierra el jefe a mano.
create or replace function app.relevo_que_se_debe(p_servicio uuid, p_instante timestamptz) returns date
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select d.dia
    from (select app.dia_de_guardia_de(p_servicio, p_instante) as dia) d
   where p_servicio is not null
     and (app.entrega_del_relevo(p_servicio, d.dia)).id is null
$$;
revoke all on function app.relevo_que_se_debe(uuid, timestamptz) from public, anon, authenticated, service_role;

-- Desde cuándo la guardia que recibió el relevo `p_dia` ya entrega el suyo (el del día siguiente)
-- aunque la anterior todavía deba: las 05:00 del día siguiente (la misma hora que
-- app.inicio_entrega). Aparte, para que las pruebas que corren «a cualquier hora» la puedan fijar
-- dentro de su transacción, como hacen con app.inicio_entrega; 583 prueba la de verdad.
create or replace function app.abre_el_relevo_siguiente(p_servicio uuid, p_dia date) returns timestamptz
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select app.inicio_de_guardia(p_servicio, p_dia + 1) - interval '2 hours'
$$;
revoke all on function app.abre_el_relevo_siguiente(uuid, date) from public, anon, authenticated, service_role;

-- El relevo que ve (y cierra) esta persona en este instante. Ver el encabezado, punto 3.
create or replace function app.relevo_para(p_servicio uuid, p_persona uuid, p_instante timestamptz)
returns table(corte date, entrega uuid, recibe uuid)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_dia date := app.dia_de_guardia_de(p_servicio, p_instante);
  -- Las 05:00 del día siguiente (la misma hora que app.inicio_entrega del relevo siguiente).
  v_cinco timestamptz := app.abre_el_relevo_siguiente(p_servicio, v_dia);
  v_corte date;
  v_hecha public.entregas_guardia;
begin
  if p_servicio is null then
    return;
  end if;
  v_hecha := app.entrega_del_relevo(p_servicio, v_dia);
  if app.relevo_que_se_debe(p_servicio, p_instante) is not null then
    -- Se debe. Desde las 05:00 siguientes, la guardia que recibió prepara y entrega la suya.
    v_corte := v_dia;
    if p_instante >= v_cinco
       and app.puede_cerrar_relevo(p_servicio, p_persona, v_dia + 1)
       and not app.puede_cerrar_relevo(p_servicio, p_persona, v_dia) then
      v_corte := v_dia + 1;
    end if;
  elsif v_hecha.id is not null
        and v_hecha.entregada_en >= app.inicio_de_guardia(p_servicio, v_dia) + interval '12 hours'
        and p_instante < v_cinco then
    -- Se entregó tarde, pasadas las 19:00: se sigue viendo (y se acusa) hasta las 05:00.
    v_corte := v_dia;
  else
    select x.corte into v_corte from app.relevo_de_entrega(p_servicio, p_instante) x;
  end if;
  return query
    select v_corte,
           (select g.guardia_id from app.guardia_del_dia(p_servicio, v_corte - 1) g),
           (select g.guardia_id from app.guardia_del_dia(p_servicio, v_corte) g);
end $$;
revoke all on function app.relevo_para(uuid, uuid, timestamptz) from public, anon, authenticated, service_role;

-- ── 4. El trigger respeta el relevo que trae la fila ───────────────────────────
-- Solo lo traen las funciones de la base (no hay política de insert); aun así, solo se acepta el del
-- día de guardia de la entrega o el siguiente (el que se cierra desde las 05:00).
create or replace function app.entrega_con_guardias() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v record;
  v_dia date;
begin
  v_dia := app.dia_de_guardia_de(new.servicio_id, coalesce(new.entregada_en, now()));
  if new.relevo is not null and new.relevo in (v_dia, v_dia + 1) then
    new.guardia_entrega_id := (select g.guardia_id from app.guardia_del_dia(new.servicio_id, new.relevo - 1) g);
    new.guardia_recibe_id := (select g.guardia_id from app.guardia_del_dia(new.servicio_id, new.relevo) g);
    return new;
  end if;
  select * into v from app.relevo_de_entrega(new.servicio_id, coalesce(new.entregada_en, now()));
  new.guardia_entrega_id := v.entrega;
  new.guardia_recibe_id := v.recibe;
  new.relevo := v.corte;
  return new;
end $$;

-- ── 5. La entrega de los residentes: hasta las 07:00 siguientes ────────────────
create or replace function app.fn_entregar_guardia(p_clave_idempotencia uuid, p_pacientes integer default 0,
                                                   p_secciones jsonb default '{}'::jsonb,
                                                   p_entrega uuid default null, p_recibe uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_yo uuid := app.personal_actual();
  v_ahora timestamptz := now();
  v_zona text;
  v_relevo record;
  v_nombre text;
  v_nombre_recibe text;
  v_de_entrega boolean;
  v_recibe_cierra boolean := false;
  v_tarde boolean;
  v_previa public.entregas_guardia;
  r public.entregas_guardia;
begin
  if p_clave_idempotencia is null then
    raise exception 'Falta la clave de la entrega' using errcode = '22023';
  end if;
  -- Doble toque o reintento: la misma entrega.
  select * into r from public.entregas_guardia
   where servicio_id = v_servicio and clave_idempotencia = p_clave_idempotencia;
  if r.id is not null then
    return app.entrega_guardia_json(r);
  end if;
  -- Solo residentes (ni el jefe, ni los médicos de base, ni la computadora del piso sin nombre).
  if v_yo is null or not exists (
       select from public.personal p
        where p.id = v_yo and p.servicio_id = v_servicio and p.tipo = 'residente' and p.activo) then
    raise exception 'La entrega la cierran los residentes de la guardia'
      using errcode = '42501', hint = 'solo_residentes';
  end if;
  if jsonb_typeof(coalesce(p_secciones, '{}'::jsonb)) <> 'object' then
    raise exception 'Secciones inválidas' using errcode = '22023';
  end if;
  -- El relevo de quien cierra: el que se debe o, desde las 05:00, el suyo (0592).
  select * into v_relevo from app.relevo_para(v_servicio, v_yo, v_ahora);
  if v_relevo.entrega is null or v_relevo.recibe is null then
    raise exception 'Faltan las guardias del servicio: el jefe las configura en Configuración › Guardias'
      using errcode = 'P0001', hint = 'sin_guardias';
  end if;
  select g.nombre into v_nombre from public.guardias g
   where g.id = v_relevo.entrega and g.servicio_id = v_servicio;
  select g.nombre into v_nombre_recibe from public.guardias g
   where g.id = v_relevo.recibe and g.servicio_id = v_servicio;
  if (p_entrega is not null and p_entrega is distinct from v_relevo.entrega)
     or (p_recibe is not null and p_recibe is distinct from v_relevo.recibe) then
    raise exception 'Cambió el relevo: ahora entrega la Guardia % a la Guardia %', v_nombre, v_nombre_recibe
      using errcode = 'P0001', hint = 'relevo_cambio';
  end if;
  -- Quién: la guardia que entrega (pertenencia vigente al cerrar, 0187); si nadie de ella estuvo
  -- presente, también la que recibe (y queda anotado).
  v_de_entrega := app.es_de_la_guardia(v_servicio, v_yo, v_relevo.entrega, v_relevo.corte - 1);
  if not v_de_entrega then
    if app.guardia_que_cierra(v_servicio, v_relevo.entrega, v_relevo.corte) = 'recibe'
       and app.es_de_la_guardia(v_servicio, v_yo, v_relevo.recibe, v_relevo.corte) then
      v_recibe_cierra := true;
    elsif app.guardia_que_cierra(v_servicio, v_relevo.entrega, v_relevo.corte) = 'recibe' then
      raise exception 'Nadie de la Guardia % estuvo: la cierra la Guardia %', v_nombre, v_nombre_recibe
        using errcode = '42501', hint = 'otra_guardia';
    else
      raise exception 'La entrega la cierra la Guardia %', v_nombre
        using errcode = '42501', hint = 'otra_guardia';
    end if;
  end if;
  v_zona := coalesce(app.zona_horaria_servicio(v_servicio), 'UTC');
  -- Una sola por relevo.
  v_previa := app.entrega_del_relevo(v_servicio, v_relevo.corte);
  if v_previa.id is not null then
    raise exception '% a las %', case when v_previa.cierre = 'jefe' then 'El jefe la dio por entregada' else 'Ya se entregó' end, to_char(v_previa.entregada_en at time zone v_zona, 'HH24:MI')
      using errcode = 'P0001', hint = 'ya_entregada';
  end if;
  -- Horario (0330): desde las 05:00 del día del relevo…
  if v_ahora < app.inicio_entrega(v_servicio, v_relevo.corte) then
    raise exception 'La entrega se cierra desde las 05:00; todavía no es hora'
      using errcode = 'P0001', hint = 'antes_de_hora';
  end if;
  -- …hasta las 07:00 siguientes, cuando le toca a la guardia siguiente (0592). Pasada la hora de
  -- corte todavía se entrega, como tardía.
  if v_ahora >= app.fin_de_la_entrega(v_servicio, v_relevo.corte) then
    raise exception 'Ya le toca entregar a la guardia siguiente: esta queda como no entregada'
      using errcode = 'P0001', hint = 'fuera_de_hora';
  end if;
  v_tarde := v_ahora > app.limite_entrega(v_servicio, v_relevo.corte);
  begin
    insert into public.entregas_guardia (unidad_id, servicio_id, clave_idempotencia, guardia_desde, entrega_por,
                                         entrega_sesion, recibe_id, pacientes, secciones, entregada_en,
                                         cierre_fuera_del_relevo, relevo, cerro_quien_recibe, tarde)
    select s.unidad_id, s.id, p_clave_idempotencia, app.inicio_guardia_del_relevo(v_servicio, v_relevo.corte), v_yo, auth.uid(), null,
           greatest(coalesce(p_pacientes, 0), 0), coalesce(p_secciones, '{}'::jsonb), v_ahora, false,
           v_relevo.corte, v_recibe_cierra, v_tarde
      from public.servicios s where s.id = v_servicio
    returning * into r;
  exception when unique_violation then
    select * into r from public.entregas_guardia
     where servicio_id = v_servicio and clave_idempotencia = p_clave_idempotencia;
    if r.id is null then
      v_previa := app.entrega_del_relevo(v_servicio, v_relevo.corte);
      raise exception '% a las %', case when v_previa.cierre = 'jefe' then 'El jefe la dio por entregada' else 'Ya se entregó' end, to_char(v_previa.entregada_en at time zone v_zona, 'HH24:MI')
        using errcode = 'P0001', hint = 'ya_entregada';
    end if;
    return app.entrega_guardia_json(r);
  end;
  -- La cerró la guardia que recibe: su cierre es el acuse.
  if v_recibe_cierra then
    insert into public.acuses_entrega (unidad_id, servicio_id, entrega_id, recibio_por, recibido_en, automatico)
    values (r.unidad_id, r.servicio_id, r.id, v_yo, r.entregada_en, true)
    on conflict (servicio_id, entrega_id) do nothing;
  end if;
  return app.entrega_guardia_json(r);
end $$;
revoke all on function app.fn_entregar_guardia(uuid, integer, jsonb, uuid, uuid) from public, anon, service_role;
grant execute on function app.fn_entregar_guardia(uuid, integer, jsonb, uuid, uuid) to authenticated;

-- ── 6. El acuse: también la del día de guardia de ahora (una tardía se acusa hasta las 07:00) ──
create or replace function app.fn_acusar_entrega(p_entrega uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_yo uuid := app.personal_actual();
  v_corte date;
  v_nombre text;
  r public.entregas_guardia;
begin
  if v_yo is null or not exists (
       select from public.personal p
        where p.id = v_yo and p.servicio_id = v_servicio and p.tipo = 'residente' and p.activo) then
    raise exception 'El acuse lo da un residente de la guardia que recibe'
      using errcode = '42501', hint = 'solo_residentes';
  end if;
  select * into r from public.entregas_guardia e
   where e.id = p_entrega and e.servicio_id = v_servicio;
  if r.id is null then
    raise exception 'Entrega no encontrada' using errcode = 'P0002';
  end if;
  -- Solo la guardia que recibe (pertenencia en su día de guardia: el del corte).
  if r.relevo is null or not app.es_de_la_guardia(v_servicio, v_yo, r.guardia_recibe_id, r.relevo) then
    select g.nombre into v_nombre from public.guardias g
     where g.id = r.guardia_recibe_id and g.servicio_id = v_servicio;
    raise exception 'El acuse lo da la Guardia %', coalesce(v_nombre, 'que recibe')
      using errcode = '42501', hint = 'otra_guardia';
  end if;
  -- Ya tiene acuse: el mismo (doble toque, o alguien más de la guardia ya lo dio).
  if exists (select from public.acuses_entrega a where a.entrega_id = r.id and a.servicio_id = v_servicio) then
    return app.entrega_guardia_json(r);
  end if;
  -- Mientras el relevo es el de ahora: el que corre (19:00 a 19:00) o el del día de guardia.
  select x.corte into v_corte from app.relevo_de_entrega(v_servicio, now()) x;
  if r.relevo is distinct from v_corte
     and r.relevo is distinct from app.dia_de_guardia_de(v_servicio, now()) then
    raise exception 'Esa entrega es de un relevo anterior: ya no se acusa'
      using errcode = 'P0001', hint = 'otro_relevo';
  end if;
  insert into public.acuses_entrega (unidad_id, servicio_id, entrega_id, recibio_por)
  values (r.unidad_id, v_servicio, r.id, v_yo)
  on conflict (servicio_id, entrega_id) do nothing;
  return app.entrega_guardia_json(r);
end $$;
revoke all on function app.fn_acusar_entrega(uuid) from public, anon, service_role;
grant execute on function app.fn_acusar_entrega(uuid) to authenticated;

-- ── 7. Estado de la entrega: el tramo, la tardía y la que se debe ──────────────
create or replace function app.estado_entrega() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_ahora timestamptz := now();
  v_relevo record;
  v_yo uuid;
  v_inicio timestamptz;
  v_limite timestamptz;
  v_hasta timestamptz;
  v_corte_en timestamptz;
  v_cierra text;
  v_puedo boolean;
  v_recibir boolean := false;
  v_debe date;
  v_debe_entrega uuid;
  v_debe_recibe uuid;
  r public.entregas_guardia;
begin
  if v_servicio is null or not (app.es_jefe() or app.ambito() in ('personal', 'quirofano')) then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  v_yo := app.personal_actual();
  select * into v_relevo from app.relevo_para(v_servicio, v_yo, v_ahora);
  r := app.entrega_del_relevo(v_servicio, v_relevo.corte);
  v_inicio := app.inicio_entrega(v_servicio, v_relevo.corte);
  v_limite := app.limite_entrega(v_servicio, v_relevo.corte);
  v_hasta := app.fin_de_la_entrega(v_servicio, v_relevo.corte);
  v_corte_en := app.inicio_de_guardia(v_servicio, v_relevo.corte);
  v_cierra := case when v_relevo.entrega is not null
                   then app.guardia_que_cierra(v_servicio, v_relevo.entrega, v_relevo.corte) end;
  -- La misma regla que exige app.fn_entregar_guardia.
  v_puedo := r.id is null and v_ahora >= v_inicio and v_ahora < v_hasta
             and v_relevo.recibe is not null and v_relevo.entrega is not null
             and app.puede_cerrar_relevo(v_servicio, v_yo, v_relevo.corte);
  -- La misma regla que exige app.fn_acusar_entrega.
  if r.id is not null
     and not exists (select from public.acuses_entrega a
                      where a.entrega_id = r.id and a.servicio_id = v_servicio) then
    v_recibir := app.es_de_la_guardia(v_servicio, v_yo, r.guardia_recibe_id, r.relevo);
  end if;
  -- La guardia que se debe: la que pinta la nota roja y congela el cuadro, para todos.
  v_debe := app.relevo_que_se_debe(v_servicio, v_ahora);
  if v_debe is not null then
    select g.guardia_id into v_debe_entrega from app.guardia_del_dia(v_servicio, v_debe - 1) g;
    select g.guardia_id into v_debe_recibe from app.guardia_del_dia(v_servicio, v_debe) g;
  end if;
  return jsonb_build_object(
    'corte', v_relevo.corte,
    'entrega', (select jsonb_build_object('id', g.id, 'nombre', g.nombre) from public.guardias g
                 where g.id = v_relevo.entrega and g.servicio_id = v_servicio),
    'recibe', (select jsonb_build_object('id', g.id, 'nombre', g.nombre) from public.guardias g
                where g.id = v_relevo.recibe and g.servicio_id = v_servicio),
    'inicio', v_inicio,
    'limite', v_limite,
    'hasta', v_hasta,
    'corte_en', v_corte_en,
    'antes_de_hora', r.id is null and v_ahora < v_inicio,
    'tarde', r.id is null and v_ahora > v_limite and v_ahora < v_hasta,
    'vencida', r.id is null and v_ahora >= v_hasta,
    'atrasada', v_debe is not null,
    'debe', case when v_debe is not null then jsonb_build_object(
              'corte', v_debe,
              'entrega', (select jsonb_build_object('id', g.id, 'nombre', g.nombre) from public.guardias g
                           where g.id = v_debe_entrega and g.servicio_id = v_servicio),
              'recibe', (select jsonb_build_object('id', g.id, 'nombre', g.nombre) from public.guardias g
                          where g.id = v_debe_recibe and g.servicio_id = v_servicio),
              'desde', app.inicio_de_guardia(v_servicio, v_debe),
              'hasta', app.fin_de_la_entrega(v_servicio, v_debe),
              'limite', app.limite_entrega(v_servicio, v_debe),
              'tarde', v_ahora > app.limite_entrega(v_servicio, v_debe),
              'con_residentes', app.relevo_con_residentes(v_servicio, v_debe, v_debe_entrega, v_debe_recibe),
              'es_la_mia', v_relevo.corte = v_debe) end,
    'con_residentes', app.relevo_con_residentes(v_servicio, v_relevo.corte, v_relevo.entrega, v_relevo.recibe),
    'cierra', v_cierra,
    'puedo_cerrar', coalesce(v_puedo, false),
    'puedo_recibir', coalesce(v_recibir, false),
    'puedo_dar_por_entregada', v_debe is not null and app.es_jefe(),
    'cerrada', case when r.id is not null then app.entrega_guardia_json(r) end);
end $$;
revoke all on function app.estado_entrega() from public, anon, service_role;
grant execute on function app.estado_entrega() to authenticated;

-- ── 8. Lo que se prepara para la entrega: el relevo de quien mira ──────────────
create or replace function app.periodo_de_la_entrega()
returns table(corte date, desde timestamptz, hasta timestamptz)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_corte date;
begin
  if v_servicio is null then
    return query select null::date, app.guardia_desde(), app.guardia_desde() + interval '24 hours';
    return;
  end if;
  select r.corte into v_corte from app.relevo_para(v_servicio, app.personal_actual(), now()) r;
  return query select v_corte,
                      app.inicio_de_guardia(v_servicio, v_corte - 1),
                      app.inicio_de_guardia(v_servicio, v_corte);
end $$;

create or replace function app.vigilar_del_relevo() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_corte date;
begin
  if v_servicio is null or coalesce(app.ambito(), '') not in ('jefe', 'personal') then
    return '{}'::jsonb;
  end if;
  select x.corte into v_corte from app.relevo_para(v_servicio, app.personal_actual(), now()) x;
  return coalesce((
    select jsonb_object_agg(v.estancia_id::text, jsonb_build_object(
             'etiquetas', to_jsonb(v.etiquetas), 'texto', v.texto,
             'por', (select p.nombre_completo from public.personal p
                      where p.id = v.escrito_por and p.servicio_id = v.servicio_id),
             'en', v.actualizado_en))
      from public.entrega_vigilar v
     where v.servicio_id = v_servicio and v.relevo = v_corte
       and (cardinality(v.etiquetas) > 0 or v.texto is not null)), '{}'::jsonb);
end $$;

-- app.guardia_en: sin instante (ahora), los equipos del relevo son los del relevo de quien mira
-- (fn_entregar_guardia compara contra ellos). Con un instante dado, el relevo de las 07:00 más
-- cercano, como siempre: la deuda es de ahora, no de otro instante.
do $$
declare
  def text := pg_get_functiondef('app.guardia_en(timestamptz)'::regprocedure);
  nueva text;
  viejo constant text := $v$v_corte date := ((v_t at time zone v_zona) + interval '5 hours')::date;$v$;
  nuevo constant text := $v$v_corte date := case when instante is null
                             then (select r.corte from app.relevo_para(v_servicio, app.personal_actual(), v_t) r)
                             else ((v_t at time zone v_zona) + interval '5 hours')::date end;$v$;
begin
  if position('app.relevo_para(' in def) > 0 then
    return;
  end if;
  nueva := replace(def, viejo, nuevo);
  if nueva = def then
    raise exception 'app.guardia_en cambió: revisa el corte del relevo';
  end if;
  execute nueva;
end $$;

-- ── 9. El jefe: darla por entregada y pedirla, todo el tramo ───────────────────
create or replace function app.fn_dar_por_entregada(p_clave_idempotencia uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_yo uuid := app.personal_actual();
  v_ahora timestamptz := now();
  v_zona text;
  v_corte date;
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
  -- La que se debe: la del día de guardia de ahora, desde sus 07:00 hasta las 07:00 siguientes.
  v_corte := app.dia_de_guardia_de(v_servicio, v_ahora);
  v_previa := app.entrega_del_relevo(v_servicio, v_corte);
  if v_previa.id is not null then
    raise exception '% a las %',
      case when v_previa.cierre = 'jefe' then 'Ya la diste por entregada' else 'Ya se entregó' end,
      to_char(v_previa.entregada_en at time zone v_zona, 'HH24:MI')
      using errcode = 'P0001', hint = 'ya_entregada';
  end if;
  begin
    insert into public.entregas_guardia (unidad_id, servicio_id, clave_idempotencia, guardia_desde, entrega_por,
                                         entrega_sesion, recibe_id, pacientes, secciones, entregada_en,
                                         cierre_fuera_del_relevo, relevo, cerro_quien_recibe, cierre)
    select s.unidad_id, s.id, p_clave_idempotencia, app.inicio_guardia_del_relevo(v_servicio, v_corte),
           v_yo, auth.uid(), null,
           (select count(*) from public.estancias e
             where e.servicio_id = v_servicio and e.egreso_en is null and e.invalidada_en is null),
           '{}'::jsonb, v_ahora, false, v_corte, false, 'jefe'
      from public.servicios s where s.id = v_servicio
    returning * into r;
  exception when unique_violation then
    select * into r from public.entregas_guardia
     where servicio_id = v_servicio and clave_idempotencia = p_clave_idempotencia;
    if r.id is null then
      v_previa := app.entrega_del_relevo(v_servicio, v_corte);
      raise exception 'Ya se entregó a las %', to_char(v_previa.entregada_en at time zone v_zona, 'HH24:MI')
        using errcode = 'P0001', hint = 'ya_entregada';
    end if;
  end;
  return app.entrega_guardia_json(r);
end $$;
revoke all on function app.fn_dar_por_entregada(uuid) from public, anon, service_role;
grant execute on function app.fn_dar_por_entregada(uuid) to authenticated;

create or replace function app.fn_pedir_entrega(p_nota text, p_clave_idempotencia uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_jefe_prioritarios();
  v_yo uuid := app.personal_actual();
  v_nota text := nullif(btrim(coalesce(p_nota, '')), '');
  v_corte date;
  v_entrega uuid;
  v_recibe uuid;
  r public.entregas_pedidas;
begin
  if p_clave_idempotencia is null then
    raise exception 'Falta la clave' using errcode = '22023';
  end if;
  select * into r from public.entregas_pedidas
   where servicio_id = v_servicio and clave_idempotencia = p_clave_idempotencia;
  if r.id is not null then
    return jsonb_build_object('id', r.id, 'relevo', r.relevo, 'nota', r.nota, 'pedida_en', r.pedida_en);
  end if;
  v_nota := coalesce(v_nota, 'Entregar la guardia · la pidió el jefe');
  if char_length(v_nota) > 140 then
    raise exception 'La nota va de 1 a 140 caracteres' using errcode = '22023';
  end if;
  if v_yo is null then
    raise exception 'El jefe no tiene ficha de personal en el servicio' using errcode = '42501';
  end if;
  -- La que se debe (0592): todo el tramo, de las 07:00 a las 07:00 siguientes.
  v_corte := app.relevo_que_se_debe(v_servicio, now());
  if v_corte is null then
    raise exception 'La guardia ya se entregó' using errcode = 'P0001', hint = 'ya_entregada';
  end if;
  select g.guardia_id into v_entrega from app.guardia_del_dia(v_servicio, v_corte - 1) g;
  select g.guardia_id into v_recibe from app.guardia_del_dia(v_servicio, v_corte) g;
  if not app.relevo_con_residentes(v_servicio, v_corte, v_entrega, v_recibe) then
    raise exception 'Sin residentes en la guardia: dala por entregada' using errcode = 'P0001',
      hint = 'sin_residentes';
  end if;
  select * into r from public.entregas_pedidas where servicio_id = v_servicio and relevo = v_corte;
  if r.id is null then
    begin
      insert into public.entregas_pedidas (unidad_id, servicio_id, relevo, nota, pedida_por, clave_idempotencia)
      select s.unidad_id, s.id, v_corte, v_nota, v_yo, p_clave_idempotencia
        from public.servicios s where s.id = v_servicio
      returning * into r;
    exception when unique_violation then
      select * into r from public.entregas_pedidas where servicio_id = v_servicio and relevo = v_corte;
    end;
  end if;
  return jsonb_build_object('id', r.id, 'relevo', r.relevo, 'nota', r.nota, 'pedida_en', r.pedida_en);
end $$;
revoke all on function app.fn_pedir_entrega(text, uuid) from public, anon, service_role;
grant execute on function app.fn_pedir_entrega(text, uuid) to authenticated;

-- Lo que ve la guardia: la petición del relevo que se debe, mientras se deba.
create or replace function app.entrega_pedida_en(p_servicio uuid, p_ahora timestamptz) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_corte date;
  r public.entregas_pedidas;
begin
  if p_servicio is null then
    return null;
  end if;
  v_corte := app.relevo_que_se_debe(p_servicio, p_ahora);
  if v_corte is null then
    return null;
  end if;
  select * into r from public.entregas_pedidas where servicio_id = p_servicio and relevo = v_corte;
  if r.id is null then
    return null;
  end if;
  return jsonb_build_object(
    'id', r.id, 'relevo', r.relevo, 'nota', r.nota, 'pedida_en', r.pedida_en,
    'pedida_por', (select jsonb_build_object('id', p.id, 'nombre', p.nombre_completo) from public.personal p
                    where p.id = r.pedida_por and p.servicio_id = p_servicio),
    'entrega', (select jsonb_build_object('id', g.id, 'nombre', g.nombre)
                  from app.guardia_del_dia(p_servicio, v_corte - 1) d
                  join public.guardias g on g.id = d.guardia_id and g.servicio_id = p_servicio));
end $$;
revoke all on function app.entrega_pedida_en(uuid, timestamptz) from public, anon, authenticated, service_role;

-- ── 10. La cuenta de entregas no hechas, con las tardías ───────────────────────
-- No hecha: sin entrega al terminar su tramo (07:00 siguientes, 0592), la dio por entregada el jefe
-- o se entregó tarde (pasada la hora de corte). `tardias`: cuántas de esas se entregaron tarde.
drop function if exists app.entregas_no_hechas(uuid, date, date);
create function app.entregas_no_hechas(p_servicio uuid, p_desde date, p_hasta date)
returns table(guardia_id uuid, nombre text, no_hechas integer, tardias integer)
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
  v_tardias jsonb := '{}'::jsonb;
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
    -- Pasada la hora de corte sin entrega (atrasada o ya no entregada), la cerró el jefe o se
    -- entregó tarde. La falta se anota desde la hora de corte, como siempre (0222).
    if (v_hecha.id is null and now() > app.limite_entrega(p_servicio, v_dia))
       or v_hecha.cierre = 'jefe' or v_hecha.tarde then
      select g.guardia_id into v_entrega from app.guardia_del_dia(p_servicio, v_dia - 1) g;
      select g.guardia_id into v_recibe from app.guardia_del_dia(p_servicio, v_dia) g;
      if v_entrega is not null and v_recibe is not null then
        v_le_toca := case app.guardia_que_cierra(p_servicio, v_entrega, v_dia)
                       when 'recibe' then v_recibe else v_entrega end;
        v_cuenta := jsonb_set(v_cuenta, array[v_le_toca::text],
                              to_jsonb(coalesce((v_cuenta ->> v_le_toca::text)::integer, 0) + 1));
        if v_hecha.tarde then
          v_tardias := jsonb_set(v_tardias, array[v_le_toca::text],
                                 to_jsonb(coalesce((v_tardias ->> v_le_toca::text)::integer, 0) + 1));
        end if;
      end if;
    end if;
    v_entrega := null;
    v_recibe := null;
    v_dia := v_dia + 1;
  end loop;
  return query
    select g.id, g.nombre, (c.value #>> '{}')::integer,
           coalesce((v_tardias ->> c.key)::integer, 0)
      from jsonb_each(v_cuenta) c
      join public.guardias g on g.id = c.key::uuid and g.servicio_id = p_servicio
     order by g.nombre, g.id;
end $$;
revoke all on function app.entregas_no_hechas(uuid, date, date) from public, anon, authenticated, service_role;

create or replace function app.entregas_no_hechas_mes() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_zona text;
  v_hoy date;
  v_mes date;
begin
  if v_servicio is null or not app.es_jefe() then
    raise exception 'Solo el jefe ve la cuenta de entregas no hechas' using errcode = '42501';
  end if;
  v_zona := coalesce(app.zona_horaria_servicio(v_servicio), 'UTC');
  v_hoy := (now() at time zone v_zona)::date;
  v_mes := date_trunc('month', v_hoy)::date;
  return (
    with x as (select * from app.entregas_no_hechas(v_servicio, v_mes, v_hoy))
    select jsonb_build_object(
             'mes', to_char(v_mes, 'YYYY-MM'),
             'desde', v_mes,
             'hasta', v_hoy,
             'guardias', coalesce(jsonb_agg(jsonb_build_object('id', x.guardia_id, 'nombre', x.nombre,
                                                               'no_hechas', x.no_hechas,
                                                               'tardias', x.tardias)
                                            order by x.nombre, x.guardia_id), '[]'::jsonb),
             'total', coalesce(sum(x.no_hechas), 0),
             'tardias', coalesce(sum(x.tardias), 0))
      from x);
end $$;
revoke all on function app.entregas_no_hechas_mes() from public, anon, authenticated, service_role;
grant execute on function app.entregas_no_hechas_mes() to authenticated;

-- ── 11. La entrega, con su marca de tardía ─────────────────────────────────────
do $$
declare
  def text := pg_get_functiondef('app.entrega_guardia_json(public.entregas_guardia)'::regprocedure);
  nueva text;
begin
  if position($v$'tarde', e.tarde$v$ in def) > 0 then
    return;
  end if;
  nueva := replace(def, $v$'cierre', e.cierre,$v$, $v$'cierre', e.cierre,
    'tarde', e.tarde,$v$);
  if nueva = def then
    raise exception 'app.entrega_guardia_json cambió: revisa dónde agregar «tarde»';
  end if;
  execute nueva;
end $$;

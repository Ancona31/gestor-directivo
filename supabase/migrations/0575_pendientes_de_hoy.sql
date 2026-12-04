-- 0575 · Pendientes de hoy: la hoja del jefe en Argus (docs/especificacion/origen/pendientes-de-hoy.md).
--
-- Ángel (4 dic): el jefe anota en su bitácora impresa los pendientes que salen en el pase y, al final
-- del día o al otro día, con esa misma hoja palomea lo que se hizo y lo que no; también la trae a lo
-- largo del día con las labores de piso. Aquí solo se LEE lo que ya existe: ninguna tabla nueva,
-- ningún estado nuevo, ningún cierre nuevo.
--
-- 1. app.pendientes_de_hoy(): una sola lectura por servicio con
--    · lo que se PIDIÓ hoy: cada pendiente agregado a mano (origen 'manual') en el día de guardia de
--      hoy de la unidad (corte de las 07:00 en su zona, el mismo día del pase de visita y de «visto
--      hoy»: app.fecha_local(instante − 7 h, zona de la unidad)), hecho o no;
--    · lo que se pidió AYER (día de guardia anterior) y sigue abierto («Quedó de ayer»).
--    De cada pedido: quién lo pidió y cuándo; su renglón VIGENTE (si «Deshacer» lo reabrió, el
--    renglón encadenado por anterior_id del mismo tipo, 0070/0141), con su estado, quién lo cerró,
--    cuándo y su nota; y su primer tiempo si es de solicitud (impresa o entregada, folio, quién,
--    desde cuándo: 0401). Más los pacientes de esos pedidos (cama o lugar de espera, tratante, si ya
--    egresó). Sin N+1: dos recorridos indexados por servicio.
-- 2. app.pendientes_de_hoy_en(p_ahora): la misma lectura con la hora fija, solo para las pruebas (no
--    se concede a la app: nadie de la app elige qué hora es).
-- 3. Índices: los pedidos a mano por servicio y hora de creación, y las reaperturas por anterior_id.
--
-- Reglas del repo: el servicio sale de la sesión en la primera línea y filtra cada búsqueda; nada
-- llega del cliente; sin zona fija (la de la unidad del servicio); sin escrituras ni delete.

-- ── 1. Índices ─────────────────────────────────────────────────────────────────
create index if not exists pendientes_pedidos_a_mano
  on public.pendientes (servicio_id, creado_en) where origen = 'manual';
create index if not exists pendientes_anterior
  on public.pendientes (anterior_id) where anterior_id is not null;

-- ── 2. Lectura ─────────────────────────────────────────────────────────────────
create function app.pendientes_de_hoy_en(p_ahora timestamptz) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_zona text;
  v_hoy date;
  v_desde timestamptz;
  v_hasta timestamptz;
  v_resultado jsonb;
begin
  if v_servicio is null or coalesce(app.ambito(), '') not in ('jefe', 'personal') then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  v_zona := app.zona_horaria_servicio(v_servicio);
  v_hoy := app.fecha_local(p_ahora - interval '7 hours', v_zona);
  -- Ventana holgada para el índice (ayer y hoy, más un margen por los cambios de horario); el día
  -- exacto lo decide la misma expresión que el pase de visita.
  v_desde := ((v_hoy - 1)::timestamp + interval '7 hours') at time zone v_zona - interval '3 hours';
  v_hasta := ((v_hoy + 1)::timestamp + interval '7 hours') at time zone v_zona + interval '3 hours';

  with recursive
  pedidos as materialized (
    select x.id, x.estancia_id, x.tipo, x.creado_en, x.creado_por, x.del_jefe,
           app.fecha_local(x.creado_en - interval '7 hours', v_zona) as dia
      from public.pendientes x
      join public.estancias e on e.id = x.estancia_id and e.servicio_id = v_servicio
                             and e.invalidada_en is null
     where x.servicio_id = v_servicio and x.origen = 'manual'
       and x.creado_en >= v_desde and x.creado_en < v_hasta
       and x.creado_en <= p_ahora
       and app.fecha_local(x.creado_en - interval '7 hours', v_zona) in (v_hoy - 1, v_hoy)
  ),
  -- «Deshacer» no reabre el cerrado: abre otro renglón encadenado (mismo tipo). El vigente es el último.
  cadena (pedido_id, id, tipo, paso) as (
    select p.id, p.id, p.tipo, 0 from pedidos p
    union all
    select c.pedido_id, x.id, x.tipo, c.paso + 1
      from cadena c
      join public.pendientes x on x.anterior_id = c.id and x.tipo = c.tipo and x.servicio_id = v_servicio
     where c.paso < 20
  ),
  vigentes as materialized (
    select distinct on (c.pedido_id) c.pedido_id, c.paso, x.*
      from cadena c join public.pendientes x on x.id = c.id and x.servicio_id = v_servicio
     order by c.pedido_id, c.paso desc
  ),
  -- Hoy: todo lo pedido. Ayer: solo lo que sigue abierto.
  lista as materialized (
    select p.id as pedido_id, p.estancia_id, p.creado_en as pedido_en, p.creado_por as pedido_por,
           p.del_jefe, p.dia, v.id, v.tipo, v.descripcion, v.estado, v.cierre_decision, v.cerrado_en,
           v.cerrado_por, v.cierre_nota, v.paso
      from pedidos p join vigentes v on v.pedido_id = p.id
     where p.dia = v_hoy or v.estado = 'abierto'
  ),
  personas as (
    select m.id, m.nombre_completo, m.tipo::text as tipo, re.grado
      from public.personal m
      left join public.residentes re on re.personal_id = m.id and re.servicio_id = v_servicio
     where m.servicio_id = v_servicio
       and m.id in (select l.pedido_por from lista l union select l.cerrado_por from lista l
                    union select s.registrada_por from public.pendiente_solicitudes s
                     where s.servicio_id = v_servicio and s.deshecha_en is null
                       and s.pendiente_id in (select l.id from lista l))
  )
  select jsonb_build_object(
    'fecha', v_hoy,
    'generado_en', p_ahora,
    'zona', v_zona,
    'yo', app.personal_actual(),
    'servicio', (select jsonb_build_object('id', s.id, 'nombre', s.nombre)
                   from public.servicios s where s.id = v_servicio),
    'pacientes', coalesce((
      select jsonb_agg(jsonb_build_object(
               'estancia_id', e.id, 'nombre', pa.nombre_completo, 'cama', e.cama,
               'espera', (select jsonb_build_object('lugar', w.lugar, 'detalle', w.detalle)
                            from public.esperas_de_cama w
                           where w.estancia_id = e.id and w.servicio_id = v_servicio and w.hasta is null),
               'tratante_id', e.medico_tratante_id, 'grave', e.grave,
               'egresado', e.egreso_en is not null)
             order by e.cama nulls last, e.ingreso_en)
        from public.estancias e
        join public.pacientes pa on pa.id = e.paciente_id
       where e.servicio_id = v_servicio and e.id in (select l.estancia_id from lista l)), '[]'::jsonb),
    'pedidos', coalesce((
      select jsonb_agg(jsonb_build_object(
               'pedido_id', l.pedido_id, 'id', l.id, 'estancia_id', l.estancia_id,
               'dia', l.dia, 'tipo', l.tipo, 'descripcion', l.descripcion,
               'pedido_en', l.pedido_en, 'del_jefe', l.del_jefe,
               'pedido_por', (select jsonb_build_object('id', q.id, 'nombre', q.nombre_completo,
                                                       'tipo', q.tipo, 'grado', q.grado)
                                from personas q where q.id = l.pedido_por),
               'estado', l.estado, 'decision', l.cierre_decision, 'cerrado_en', l.cerrado_en,
               'cerrado_por', (select jsonb_build_object('id', q.id, 'nombre', q.nombre_completo,
                                                        'tipo', q.tipo, 'grado', q.grado)
                                 from personas q where q.id = l.cerrado_por),
               'nota', l.cierre_nota, 'reabierto', l.paso > 0,
               'solicitud', (select jsonb_build_object(
                                      'modo', s.modo, 'folio', s.folio, 'desde', s.desde,
                                      'por', (select jsonb_build_object('id', q.id, 'nombre', q.nombre_completo,
                                                                        'tipo', q.tipo, 'grado', q.grado)
                                                from personas q where q.id = s.registrada_por))
                               from public.pendiente_solicitudes s
                              where s.servicio_id = v_servicio and s.pendiente_id = l.id
                                and s.deshecha_en is null))
             order by l.pedido_en, l.pedido_id)
        from lista l), '[]'::jsonb)
  ) into v_resultado;
  return v_resultado;
end $$;
revoke all on function app.pendientes_de_hoy_en(timestamptz) from public, anon, authenticated, service_role;
comment on function app.pendientes_de_hoy_en(timestamptz) is
  'Pendientes de hoy (0575) con la hora fija: solo para las pruebas.';

create function app.pendientes_de_hoy() returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select app.pendientes_de_hoy_en(now())
$$;
revoke all on function app.pendientes_de_hoy() from public, anon, service_role;
grant execute on function app.pendientes_de_hoy() to authenticated;
comment on function app.pendientes_de_hoy() is
  'Lo pedido hoy (día de guardia de la unidad) y lo de ayer que sigue abierto, con quién lo pidió, su estado vigente y su primer tiempo (0575).';

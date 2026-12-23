-- 1136 · Quirófano: el nombre de la cirugía es SIEMPRE el oficial (decisión de Ángel, 18-dic-2026).
--
-- «El código CIE-9 es lo mismo para todo; lo único diferente es el complemento.» De cada cirugía se
-- guarda el CÓDIGO y el COMPLEMENTO (1134); lo que se muestra es código + complemento o, sin
-- complemento, código + el nombre OFICIAL del catálogo CIE (CIE-9-MC para el procedimiento, CIE-10
-- para el diagnóstico). La lista de procedimientos del servicio (cat_procedimientos) es solo una
-- ayuda para ENCONTRAR el código por su nombre común («ATR» → 81.54): nunca es el nombre que se
-- muestra, se imprime ni se cuenta.
--
-- 1. Una sola regla para todas las lecturas de Quirófano:
--      procedimiento: app.quirofano_nombre_cie9(complemento, código) — complemento no vacío; si no,
--                     cat_cie9 por código. No mira cat_procedimientos ni la sesión: da lo mismo en
--                     el servicio dueño, en la colegiada y en el enlace público.
--      diagnóstico:   app.diagnostico_de_cirugia (1133), que ya era complemento → cat_diagnosticos.
--    El nombre oficial por código sale de dos funciones comunes, neutras (Piso puede usarlas):
--    app.nombre_oficial_cie9(código) y app.nombre_oficial_cie10(código).
--    Se recrean desde su última definición vigente, cambiando solo ese texto (mismas llaves, tipos,
--    security, search_path y permisos): cola_externa, urgencia_json, cierre_de_cirugia,
--    cola_suspendidas, sin_cierre_registrado, solicitudes_del_servicio (procedimiento_catalogo es el
--    nombre oficial), cola_piso, quirofano_cirugia_vista, colegiada_cirugia_vista, panel_colegiada,
--    colegiada_acta_datos y cirugia_ligable_json (el paso de Quirófano a Piso). app.mis_solicitudes
--    además devuelve los códigos (diagnostico_cie10, procedimiento_cie9) para que «Mis solicitudes»
--    pinte código + texto: cambia su forma, así que va con drop + create y sus mismos permisos.
--    Las de Piso (1133, app.procedimiento_de_cirugia y las que la usan) no se tocan.
--
-- 2. Normalización: ninguna cirugía con un procedimiento de la lista del servicio y sin su código.
--    a) Disparador app.codigo_desde_la_lista (antes de complemento_aparte, por orden alfabético):
--       si llega procedimiento_*_id sin procedimiento_*_cie9, toma el CIE-9 de esa entrada de la
--       lista (del mismo servicio). Vale para toda escritura, venga de donde venga.
--    b) Limpieza de datos: las cirugías que ya tienen id sin código lo reciben de su entrada.
--       Idempotente (solo las filas que cambian) y sin borrar nada. Las entradas de la lista sin
--       código CIE-9 (o con uno que no está en cat_cie9, por la llave de 0884) se quedan como están:
--       no hay de dónde sacar el código.
--
-- 3. El complemento es obligatorio al capturar (al final de este archivo).

-- ── Nombre oficial por código (comunes: Quirófano y, si quiere, Piso) ────────────────────────
-- Security invoker y stable; los catálogos CIE son globales (sin servicio). authenticated las
-- ejecuta para que las lecturas de Piso (security invoker) puedan usarlas.
create or replace function app.nombre_oficial_cie9(p_cie9 text)
returns text
language sql
stable
set search_path = pg_catalog, public, pg_temp
as $$
  select x.descripcion from public.cat_cie9 x where x.codigo = p_cie9
$$;

comment on function app.nombre_oficial_cie9(text) is
  'Nombre oficial CIE-9-MC de un código de procedimiento (null si no existe). Nunca el de la lista '
  'de procedimientos del servicio.';

create or replace function app.nombre_oficial_cie10(p_cie10 text)
returns text
language sql
stable
set search_path = pg_catalog, public, pg_temp
as $$
  select d.descripcion from public.cat_diagnosticos d where d.cie10 = p_cie10
$$;

comment on function app.nombre_oficial_cie10(text) is
  'Nombre oficial CIE-10 de un código de diagnóstico (null si no existe).';

revoke all on function app.nombre_oficial_cie9(text) from public, anon;
revoke all on function app.nombre_oficial_cie10(text) from public, anon;
grant execute on function app.nombre_oficial_cie9(text) to authenticated;
grant execute on function app.nombre_oficial_cie10(text) to authenticated;

-- ── Regla única del nombre del procedimiento en Quirófano ───────────────────────────────────
create or replace function app.quirofano_nombre_cie9(p_texto text, p_cie9 text)
returns text
language sql
stable
set search_path = pg_catalog, public, pg_temp
as $$
  select coalesce(nullif(btrim(p_texto), ''), app.nombre_oficial_cie9(p_cie9))
$$;

comment on function app.quirofano_nombre_cie9(text, text) is
  'Texto a mostrar del procedimiento de una cirugía en Quirófano: el complemento si no está vacío; '
  'si no, el nombre oficial CIE-9-MC por código. Nunca el de la lista de procedimientos del servicio.';

-- Solo la llaman las lecturas security definer de Quirófano (como su dueño).
revoke all on function app.quirofano_nombre_cie9(text, text)
  from public, anon, authenticated, service_role;

-- ── Normalización: el código CIE-9 desde la entrada de la lista del servicio ─────────────────
create or replace function app.codigo_desde_la_lista() returns trigger
language plpgsql
set search_path = pg_catalog, public, pg_temp
as $$
begin
  if new.procedimiento_planeado_id is not null and new.procedimiento_planeado_cie9 is null then
    new.procedimiento_planeado_cie9 := (select p.cie9mc from public.cat_procedimientos p
                                          join public.cat_cie9 x on x.codigo = p.cie9mc
                                         where p.id = new.procedimiento_planeado_id
                                           and p.servicio_id = new.servicio_id);
  end if;
  if new.procedimiento_realizado_id is not null and new.procedimiento_realizado_cie9 is null then
    new.procedimiento_realizado_cie9 := (select p.cie9mc from public.cat_procedimientos p
                                          join public.cat_cie9 x on x.codigo = p.cie9mc
                                         where p.id = new.procedimiento_realizado_id
                                           and p.servicio_id = new.servicio_id);
  end if;
  return new;
end $$;
revoke all on function app.codigo_desde_la_lista() from public, anon, authenticated, service_role;

comment on function app.codigo_desde_la_lista() is
  'Disparador de cirugias: un procedimiento elegido de la lista del servicio (id) sin código CIE-9 '
  'recibe el código de esa entrada. La lista solo sirve para encontrar el código (1136).';

create trigger codigo_desde_la_lista
  before insert or update of procedimiento_planeado_id, procedimiento_planeado_cie9,
                             procedimiento_realizado_id, procedimiento_realizado_cie9
  on public.cirugias for each row execute function app.codigo_desde_la_lista();

-- Datos existentes. El update dispara el disparador de arriba y complemento_aparte (que vacía un
-- complemento igual al nombre del código), como cualquier escritura.
update public.cirugias c
   set procedimiento_planeado_cie9 = p.cie9mc
  from public.cat_procedimientos p
  join public.cat_cie9 x on x.codigo = p.cie9mc
 where c.procedimiento_planeado_cie9 is null and c.procedimiento_planeado_id = p.id
   and p.servicio_id = c.servicio_id;

update public.cirugias c
   set procedimiento_realizado_cie9 = p.cie9mc
  from public.cat_procedimientos p
  join public.cat_cie9 x on x.codigo = p.cie9mc
 where c.procedimiento_realizado_cie9 is null and c.procedimiento_realizado_id = p.id
   and p.servicio_id = c.servicio_id;

-- ── app.cola_externa ──
CREATE OR REPLACE FUNCTION app.cola_externa()
 RETURNS TABLE(id uuid, solicitud_id uuid, version integer, paciente_id uuid, paciente text, edad integer, nss text, agregado text, diagnostico text, diagnostico_cie10 text, procedimiento text, procedimiento_cie9 text, procedimiento_id uuid, mandada_por_id uuid, mandada_por text, enviada_el date, enviada_en timestamp with time zone, prioritaria boolean, ruta text, incapacidad_tipo text, incapacidad_inicio date, dias_incapacidad integer, prolongada boolean, laboratorios_fecha date, vpo_fecha date, vpa_fecha date, vence_punto text, vence_el date, vence_en_dias integer, vigencia text, archivos integer, requiere_material boolean, material_nombre text, material_estado estado_material, sangre_paquetes smallint, sangre_tipo text, espera_dias_habiles integer, espera_semaforo text, orden_sugerido integer, posicion numeric)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
#variable_conflict use_column
declare
  v_servicio uuid := app.servicio_id();
  v_unidad uuid := app.unidad_id();
  v_hoy date;
  c record;
begin
  if v_servicio is null or coalesce(app.ambito(), '') not in ('jefe', 'personal') then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  v_hoy := app.hoy_de_la_unidad(v_unidad);
  select * into c from app.config_externa(v_servicio);
  return query
  with base as (
    select cx.id, se.id as solicitud_id, cx.version, pa.id as paciente_id, pa.nombre_completo as paciente,
           se.edad::integer as edad, pa.nss, pa.agregado,
           coalesce(app.diagnostico_de_cirugia(cx.diagnostico_texto, cx.diagnostico_cie10), '') as diagnostico,
           cx.diagnostico_cie10,
           coalesce(app.quirofano_nombre_cie9(cx.procedimiento_planeado_texto, cx.procedimiento_planeado_cie9), '') as procedimiento,
           cx.procedimiento_planeado_cie9 as procedimiento_cie9,
           cx.procedimiento_planeado_id as procedimiento_id,
           se.declarado_por as mandada_por_id, pe.nombre_completo as mandada_por,
           se.enviada_el, se.declarado_en as enviada_en, cx.prioridad_solicitada as prioritaria,
           case cx.modalidad when 'ambulatoria' then 'ambulatoria' else 'con_ingreso' end as ruta,
           case inc.tipo when 'riesgo_trabajo' then 'RT' when 'enfermedad_general' then 'EG' end as incapacidad_tipo,
           inc.inicio as incapacidad_inicio,
           case when inc.inicio is not null then app.dias_de_incapacidad(inc.inicio, v_hoy) end as dias_incapacidad,
           se.labs_fecha, se.vpo_fecha, se.vpa_fecha,
           app.vence_protocolo(se.labs_fecha, c.laboratorios) as vence_labs,
           app.vence_protocolo(se.vpo_fecha, c.vpo) as vence_vpo,
           app.vence_protocolo(se.vpa_fecha, c.vpa) as vence_vpa,
           (select count(*)::integer from public.archivos a
             where a.servicio_id = v_servicio and a.recurso_id = se.id
               and a.recurso_tipo in ('solicitud_externa_laboratorios', 'solicitud_externa_vpo', 'solicitud_externa_vpa')
               and a.subido_en is not null and a.anulado_en is null) as archivos,
           cx.requiere_material, sm.nombre as material_nombre, sm.estado as material_estado,
           cx.sangre_paquetes, cx.sangre_tipo,
           app.dias_habiles_entre_unidad(v_unidad, se.enviada_el, v_hoy) as espera
      from public.cirugias cx
      join public.solicitudes_externa se on se.cirugia_id = cx.id and se.servicio_id = v_servicio
      join public.pacientes pa on pa.id = cx.paciente_id and pa.unidad_id = v_unidad
      left join public.personal pe on pe.id = se.declarado_por and pe.servicio_id = v_servicio
      left join lateral (
        select i.tipo, i.inicio from public.incapacidades i
         where i.cirugia_id = cx.id and i.servicio_id = v_servicio and i.cerrada_en is null
         order by i.creado_en desc limit 1) inc on true
      left join public.solicitudes_material sm
        on sm.cirugia_id = cx.id and sm.servicio_id = v_servicio and sm.anulada_en is null
     where cx.servicio_id = v_servicio and cx.origen = 'externa' and cx.estado = 'en_cola'
  ), calc as (
    select b.*,
           b.dias_incapacidad is not null and b.dias_incapacidad > c.prolongada as prolongada,
           -- El que vence primero; empate: el orden del protocolo (laboratorios, vpo, vpa).
           case when b.vence_labs <= b.vence_vpo and b.vence_labs <= b.vence_vpa then 'laboratorios'
                when b.vence_vpo <= b.vence_vpa then 'vpo' else 'vpa' end as vence_punto,
           least(b.vence_labs, b.vence_vpo, b.vence_vpa) as vence_el
      from base b
  )
  select k.id, k.solicitud_id, k.version, k.paciente_id, k.paciente, k.edad, k.nss, k.agregado,
         k.diagnostico, k.diagnostico_cie10, k.procedimiento, k.procedimiento_cie9, k.procedimiento_id,
         k.mandada_por_id, k.mandada_por, k.enviada_el, k.enviada_en, k.prioritaria, k.ruta,
         k.incapacidad_tipo, k.incapacidad_inicio, k.dias_incapacidad, k.prolongada,
         k.labs_fecha, k.vpo_fecha, k.vpa_fecha, k.vence_punto, k.vence_el, k.vence_el - v_hoy,
         app.estado_vigencia(k.vence_el, v_hoy), k.archivos, k.requiere_material, k.material_nombre,
         k.material_estado, k.sangre_paquetes, k.sangre_tipo, k.espera,
         app.semaforo_espera(k.espera, c.espera),
         (row_number() over (order by
            case when k.incapacidad_tipo = 'RT' or k.prolongada then 0
                 when k.incapacidad_tipo = 'EG' then 1 else 2 end,
            k.prioritaria desc, k.espera desc, k.id))::integer,
         (select o.posicion from public.cola_orden o
           where o.servicio_id = v_servicio and o.unidad_id = v_unidad and o.cola = 'externa'
             and o.cirugia_id = k.id and o.anulado_en is null)
    from calc k
   order by 39;
end $function$;

-- ── app.mis_solicitudes: ahora devuelve también los códigos (drop + create) ──
drop function app.mis_solicitudes();
CREATE FUNCTION app.mis_solicitudes()
 RETURNS TABLE(solicitud_id uuid, cirugia_id uuid, paciente text, edad integer, nss text, agregado text, diagnostico text, diagnostico_cie10 text, procedimiento text, procedimiento_cie9 text, estado estado_cirugia, enviada_el date, espera_dias_habiles integer, incapacidad_tipo text, incapacidad_inicio date, prolongada boolean, prioritaria boolean, ruta text, programada jsonb, archivos integer, suspension jsonb, retiro jsonb)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
#variable_conflict use_column
declare
  v_servicio uuid := app.servicio_id();
  v_unidad uuid := app.unidad_id();
  v_yo uuid := app.personal_actual();
  v_hoy date;
  c record;
  r record;
  v_prog jsonb;
begin
  if v_servicio is null or coalesce(app.ambito(), '') not in ('jefe', 'personal') then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  v_hoy := app.hoy_de_la_unidad(v_unidad);
  select * into c from app.config_externa(v_servicio);
  for r in
    select se.id as solicitud_id, cx.id as cirugia_id, pa.nombre_completo as paciente, se.edad::integer as edad,
           pa.nss, pa.agregado, coalesce(app.diagnostico_de_cirugia(cx.diagnostico_texto, cx.diagnostico_cie10), '') as diagnostico,
           cx.diagnostico_cie10,
           coalesce(app.quirofano_nombre_cie9(cx.procedimiento_planeado_texto, cx.procedimiento_planeado_cie9), '') as procedimiento,
           cx.procedimiento_planeado_cie9 as procedimiento_cie9, cx.estado, se.enviada_el,
           case inc.tipo when 'riesgo_trabajo' then 'RT' when 'enfermedad_general' then 'EG' end as incapacidad_tipo,
           inc.inicio as incapacidad_inicio, cx.prioridad_solicitada as prioritaria,
           case cx.modalidad when 'ambulatoria' then 'ambulatoria' else 'con_ingreso' end as ruta,
           (select count(*)::integer from public.archivos a
             where a.servicio_id = v_servicio and a.recurso_id = se.id
               and a.recurso_tipo in ('solicitud_externa_laboratorios', 'solicitud_externa_vpo', 'solicitud_externa_vpa')
               and a.subido_en is not null and a.anulado_en is null) as archivos,
           -- 0954: el retiro lógico (QX, 0891).
           case when se.retirada_en is not null then jsonb_build_object(
             'en', se.retirada_en, 'motivo', se.retiro_motivo, 'por_mi', se.retirada_por = se.declarado_por)
           end as retiro
      from public.solicitudes_externa se
      join public.cirugias cx on cx.id = se.cirugia_id and cx.servicio_id = v_servicio
      join public.pacientes pa on pa.id = cx.paciente_id and pa.unidad_id = v_unidad
      left join lateral (
        select i.tipo, i.inicio from public.incapacidades i
         where i.cirugia_id = cx.id and i.servicio_id = v_servicio and i.cerrada_en is null
         order by i.creado_en desc limit 1) inc on true
     where se.servicio_id = v_servicio and se.declarado_por = v_yo
     order by se.declarado_en desc
     limit 200
  loop
    v_prog := null;
    -- La programación viva de la cirugía (una sola por cirugía: programaciones_cirugia_viva).
    select jsonb_build_object('fecha', p.fecha, 'turno', p.turno, 'inicio', p.inicio, 'estado', p.estado)
      into v_prog
      from public.programaciones_quirofano p
     where p.cirugia_id = r.cirugia_id and p.servicio_id = v_servicio and p.unidad_id = v_unidad
       and p.liberada_en is null;
    solicitud_id := r.solicitud_id;
    cirugia_id := r.cirugia_id;
    paciente := r.paciente;
    edad := r.edad;
    nss := r.nss;
    agregado := r.agregado;
    diagnostico := r.diagnostico;
    diagnostico_cie10 := r.diagnostico_cie10;
    procedimiento := r.procedimiento;
    procedimiento_cie9 := r.procedimiento_cie9;
    estado := r.estado;
    enviada_el := r.enviada_el;
    espera_dias_habiles := case when r.estado = 'en_cola'
                                then app.dias_habiles_entre_unidad(v_unidad, r.enviada_el, v_hoy) end;
    incapacidad_tipo := r.incapacidad_tipo;
    incapacidad_inicio := r.incapacidad_inicio;
    prolongada := r.incapacidad_inicio is not null
                  and app.dias_de_incapacidad(r.incapacidad_inicio, v_hoy) > c.prolongada;
    prioritaria := r.prioritaria;
    ruta := r.ruta;
    programada := v_prog;
    archivos := r.archivos;
    -- 0942: la causa de la suspensión o cancelación (la última que no se anuló).
    suspension := case when r.estado in ('suspendida', 'cancelada') then (
      select jsonb_build_object('tipo', s.tipo, 'causa', s.causa, 'causa_texto', app.causa_con_grupo(s.causa),
                                'que_falta', s.que_falta, 'en', s.registrada_en)
        from public.cirugia_suspensiones s
       where s.cirugia_id = r.cirugia_id and s.servicio_id = v_servicio and s.anulada_en is null
       order by s.registrada_en desc limit 1) end;
    retiro := r.retiro;
    return next;
  end loop;
end $function$;
revoke all on function app.mis_solicitudes() from public, anon;
grant execute on function app.mis_solicitudes() to authenticated;

-- ── app.urgencia_json ──
CREATE OR REPLACE FUNCTION app.urgencia_json(u cirugia_urgencias)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
  select jsonb_build_object(
    'id', u.id, 'cirugia_id', c.id, 'folio', u.folio_texto, 'estado', c.estado,
    'motivo', u.motivo, 'motivo_texto', app.motivo_urgencia_en_llano(u.motivo, u.motivo_texto),
    'entrada_en', u.entrada_en, 'guardia', u.guardia, 'guardia_texto', app.guardia_en_llano(u.guardia),
    'solicitada_en', u.solicitada_en, 'cerrada_en', c.cerrada_en,
    'paciente', jsonb_build_object(
      'id', p.id, 'nombre', p.nombre_completo, 'nss', p.nss, 'agregado', p.agregado,
      'provisional', p.provisional, 'edad', u.edad, 'sexo', p.sexo, 'tipo_sangre', p.tipo_sangre,
      'estancia_id', e.id, 'cama', e.cama),
    'diagnostico', jsonb_build_object('cie10', c.diagnostico_cie10, 'texto', app.diagnostico_de_cirugia(c.diagnostico_texto, c.diagnostico_cie10),
                                     'complemento', nullif(btrim(c.diagnostico_texto), ''), 'catalogo', app.diagnostico_de_cirugia(null, c.diagnostico_cie10)),
    'procedimiento', jsonb_build_object('cie9', c.procedimiento_planeado_cie9, 'texto', app.quirofano_nombre_cie9(c.procedimiento_planeado_texto, c.procedimiento_planeado_cie9),
                                     'complemento', nullif(btrim(c.procedimiento_planeado_texto), ''), 'catalogo', app.quirofano_nombre_cie9(null, c.procedimiento_planeado_cie9)),
    'cirujano', case when cj.id is not null then jsonb_build_object(
      'id', cj.id, 'nombre', cj.nombre_completo,
      'matricula', coalesce((select mb.matricula from public.medicos_base mb where mb.personal_id = cj.id),
                            (select r.matricula from public.residentes r where r.personal_id = cj.id))) end,
    'solicito', jsonb_build_object(
      'id', sp.id, 'nombre', sp.nombre_completo, 'tipo', sp.tipo,
      'matricula', coalesce((select mb.matricula from public.medicos_base mb where mb.personal_id = sp.id),
                            (select r.matricula from public.residentes r where r.personal_id = sp.id)),
      'grado', (select r.grado from public.residentes r where r.personal_id = sp.id)),
    'sangre', case when c.sangre_paquetes is not null then
      jsonb_build_object('paquetes', c.sangre_paquetes, 'tipo', c.sangre_tipo) end,
    'material', (select jsonb_build_object('nombre', m.nombre, 'estado', m.estado)
                   from public.solicitudes_material m
                  where m.cirugia_id = c.id and m.servicio_id = c.servicio_id and m.anulada_en is null))
    from public.cirugias c
    join public.pacientes p on p.id = c.paciente_id and p.unidad_id = c.unidad_id
    left join public.estancias e on e.id = c.estancia_id and e.servicio_id = c.servicio_id
    left join public.personal cj on cj.id = c.cirujano_id and cj.servicio_id = c.servicio_id
    join public.personal sp on sp.id = u.solicitada_por and sp.servicio_id = u.servicio_id
   where c.id = u.cirugia_id and c.servicio_id = u.servicio_id
$function$;

-- ── app.cierre_de_cirugia ──
CREATE OR REPLACE FUNCTION app.cierre_de_cirugia(p_cirugia uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.quirofano_exigir_servicio();
  v_unidad uuid := app.unidad_id();
  c public.cirugias;
  p public.programaciones_quirofano;
  e public.estancias;
  pa public.pacientes;
  m public.solicitudes_material;
  s public.cirugia_suspensiones;
  v_hoy date := app.hoy_de_la_unidad(v_unidad);
  v_tope timestamptz;
begin
  select * into c from public.cirugias x
   where x.id = p_cirugia and x.servicio_id = v_servicio and x.unidad_id = v_unidad;
  if c.id is null then
    raise exception 'Cirugía no encontrada' using errcode = 'P0002';
  end if;
  p := app.programacion_viva_de(c);
  if p.id is null and c.estado in ('suspendida', 'cancelada') then
    select x.* into p from public.programaciones_quirofano x
     where x.cirugia_id = c.id and x.servicio_id = v_servicio
     order by x.liberada_en desc nulls first, x.inicio desc limit 1;
  end if;
  select * into e from public.estancias x where x.id = c.estancia_id and x.servicio_id = v_servicio;
  select * into pa from public.pacientes x where x.id = c.paciente_id;
  select * into m from public.solicitudes_material x
   where x.servicio_id = v_servicio and x.cirugia_id = c.id and x.anulada_en is null;
  select * into s from public.cirugia_suspensiones x
   where x.servicio_id = v_servicio and x.cirugia_id = c.id and x.anulada_en is null
   order by x.registrada_en desc limit 1;
  v_tope := app.cirugia_tope_cierre(c);
  return jsonb_build_object(
    'cirugia_id', c.id, 'version', c.version, 'estado', c.estado,
    'origen', case when c.estancia_id is not null and c.origen <> 'urgencia' then 'piso' else c.origen::text end,
    'zona', app.zona_horaria_unidad(v_unidad), 'hoy', v_hoy, 'ahora', now(),
    'paciente', pa.nombre_completo,
    'edad', app.quirofano_edad(pa.id, coalesce(p.fecha, v_hoy), e.edad_al_ingreso),
    'cama', e.cama,
    -- 0964: internado (estancia viva): el cierre pregunta «¿Cómo sale?».
    'internado', e.id is not null and e.egreso_en is null and e.invalidada_en is null,
    'sala', (select x.nombre from public.salas x where x.id = p.sala_id),
    'fecha', p.fecha, 'inicio', p.inicio, 'fin', p.fin,
    'diagnostico', coalesce(app.diagnostico_de_cirugia(c.diagnostico_texto, c.diagnostico_cie10), ''),
    'diagnostico_cie10', coalesce(c.diagnostico_cie10, ''),
    'procedimiento', coalesce(app.quirofano_nombre_cie9(c.procedimiento_planeado_texto, c.procedimiento_planeado_cie9), ''),
    'procedimiento_cie9', coalesce(c.procedimiento_planeado_cie9, ''),
    'cirujano_id', c.cirujano_id,
    'cirujanos', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'nombre', x.nombre_completo)
                                            order by (x.tipo = 'jefe') desc, x.nombre_completo), '[]')
                    from public.personal x
                   where x.servicio_id = v_servicio and x.activo and x.tipo in ('jefe', 'medico_base')),
    -- Precarga de «cirugía mayor»: la marca del médico o la regla de Piso (procedimiento o diagnóstico).
    'mayor', app.cirugia_hb_control(c),
    -- Lo que se pidió (hasta la etapa 5 es un solo renglón con el nombre del sistema).
    'material', case when m.id is not null then jsonb_build_array(jsonb_build_object(
                  'clave', null, 'descripcion', m.nombre, 'cantidad', 1, 'estado', m.estado)) else '[]'::jsonb end,
    -- Se cierra o se registra hoy o después de su día; suspender o cancelar, cuando sea.
    'cerrable', app.cirugia_abierta(c) and (p.id is null or p.fecha <= v_hoy),
    'suspendible', app.cirugia_abierta(c),
    'sin_cierre', app.cirugia_abierta(c) and v_tope is not null and v_tope < now(),
    'tope', v_tope,
    'cierre', case when c.estado = 'realizada' then jsonb_build_object(
                'fue_la_planeada', c.fue_la_planeada,
                'procedimiento_realizado', app.quirofano_nombre_cie9(c.procedimiento_realizado_texto, c.procedimiento_realizado_cie9),
                'procedimiento_realizado_cie9', c.procedimiento_realizado_cie9,
                'complicaciones', c.complicaciones, 'complicaciones_texto', c.complicaciones_texto,
                'sangrado_ml', c.sangrado_ml, 'entrada', c.entrada_quirofano, 'salida', c.salida_quirofano,
                'herida', c.herida, 'mayor', c.mayor_medico, 'via', c.cerrada_via, 'tardio', coalesce(c.cierre_tardio, false),
                'en', c.cerrada_en,
                'por', (select x.nombre_completo from public.personal x where x.id = c.cerrada_por),
                -- 0964: cómo salió (la última salida del operado de esta cirugía, de Piso o del cierre).
                'sale', (select jsonb_build_object('salida', so.salida, 'motivo', so.motivo)
                             from public.salidas_operado so
                            where so.cirugia_id = c.id and so.servicio_id = v_servicio
                            order by so.secuencia desc limit 1),
                'material', (select coalesce(jsonb_agg(jsonb_build_object('clave', u.clave, 'descripcion', u.descripcion,
                                                                          'cantidad', u.cantidad) order by u.creado_en, u.id), '[]')
                               from public.cirugia_material_usado u
                              where u.servicio_id = v_servicio and u.cirugia_id = c.id and u.anulado_en is null)) end,
    'suspension', case when s.id is not null then jsonb_build_object(
                    'id', s.id, 'tipo', s.tipo, 'grupo', s.grupo, 'causa', s.causa,
                    'causa_texto', app.causa_con_grupo(s.causa), 'detalle', s.detalle, 'que_falta', s.que_falta,
                    'en', s.registrada_en, 'via', s.via, 'resuelta', s.resuelta_en is not null,
                    'por', (select x.nombre_completo from public.personal x where x.id = s.registrada_por)) end);
end $function$;

-- ── app.cola_suspendidas ──
CREATE OR REPLACE FUNCTION app.cola_suspendidas()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.quirofano_exigir_servicio();
  v_unidad uuid := app.unidad_id();
  v_zona text := app.zona_horaria_unidad(v_unidad);
  r record;
  e public.estancias;
  j jsonb;
  m public.solicitudes_material;
  v_motivo text;
  out jsonb := '[]'::jsonb;
begin
  for r in
    select s.id as suspension_id, s.causa, s.grupo, s.detalle, s.que_falta, s.registrada_en,
           (select x.nombre_completo from public.personal x where x.id = s.registrada_por) as por,
           c.*, pq.sala_id as antes_sala, pq.inicio as antes_inicio, pq.duracion_min as antes_duracion,
           pa.nombre_completo as paciente_nombre, pa.nss as paciente_nss, pa.agregado as paciente_agregado,
           pa.tipo_sangre as paciente_tipo_sangre
      from public.cirugia_suspensiones s
      join public.cirugias c on c.id = s.cirugia_id and c.servicio_id = v_servicio
      join public.pacientes pa on pa.id = c.paciente_id
      left join public.programaciones_quirofano pq on pq.id = s.programacion_id and pq.servicio_id = v_servicio
     where s.servicio_id = v_servicio and s.unidad_id = v_unidad and s.tipo = 'suspendida'
       and s.resuelta_en is null and s.anulada_en is null and c.estado = 'suspendida'
     order by s.registrada_en, s.id
  loop
    e := null;
    v_motivo := null;
    if r.estancia_id is not null then
      select * into e from public.estancias x
       where x.id = r.estancia_id and x.servicio_id = v_servicio;
      if e.egreso_en is not null or e.invalidada_en is not null then
        v_motivo := 'Ya salió del censo';
      else
        j := app.protocolo_juicio(e, app.semaforo_prequirurgico(e));
        if e.estado <> 'listo_para_programar' or not coalesce((j ->> 'listo')::boolean, false) then
          v_motivo := coalesce('Todavía no está listo para programar: '
                               || (select string_agg(x ->> 'texto', '; ') from jsonb_array_elements(j -> 'motivos') x),
                               'Todavía no está listo para programar');
        end if;
      end if;
    end if;
    select * into m from public.solicitudes_material x
     where x.servicio_id = v_servicio and x.cirugia_id = r.id and x.anulada_en is null;
    out := out || jsonb_build_object(
      'cirugia_id', r.id, 'suspension_id', r.suspension_id, 'version', r.version,
      'origen', case when r.estancia_id is not null then 'piso' else 'externa' end,
      'estancia_id', r.estancia_id,
      'paciente', r.paciente_nombre, 'nss', r.paciente_nss, 'agregado', r.paciente_agregado,
      'edad', app.quirofano_edad(r.paciente_id, app.hoy_de_la_unidad(v_unidad), e.edad_al_ingreso),
      'cama', e.cama, 'dias_estancia', case when e.id is not null then app.dias_estancia(e) end,
      'diagnostico', coalesce(app.diagnostico_de_cirugia(r.diagnostico_texto, r.diagnostico_cie10), ''),
      'diagnostico_cie10', coalesce(r.diagnostico_cie10, ''),
      'procedimiento', coalesce(app.quirofano_nombre_cie9(r.procedimiento_planeado_texto, r.procedimiento_planeado_cie9), ''),
      'procedimiento_cie9', coalesce(r.procedimiento_planeado_cie9, ''),
      'cirujano', coalesce((select x.nombre_completo from public.personal x where x.id = r.cirujano_id), ''),
      'material', case when m.id is not null then jsonb_build_object('nombre', m.nombre, 'estado', m.estado) end,
      'sangre', case when r.sangre_paquetes is not null
                     then jsonb_build_object('paquetes', r.sangre_paquetes, 'tipo', r.sangre_tipo) end,
      'tipo_sangre', r.paciente_tipo_sangre,
      'duracion_min', r.antes_duracion,
      'suspension', jsonb_build_object(
        'fecha', app.fecha_local(r.registrada_en, v_zona),
        'lugar', case when r.antes_inicio is not null then
                   coalesce((select x.nombre from public.salas x where x.id = r.antes_sala), '') || ' · '
                   || app.fecha_dia_mes(app.fecha_local(r.antes_inicio, v_zona)) || ' · '
                   || to_char(r.antes_inicio at time zone v_zona, 'HH24:MI') else '' end,
        'grupo', r.grupo, 'causa', r.causa, 'causa_texto', app.causa_con_grupo(r.causa),
        'inherente', app.causa_inherente(r.causa),
        'detalle', r.detalle, 'que_falta', r.que_falta, 'por', r.por,
        'reprogramable', v_motivo is null, 'motivo', v_motivo));
  end loop;
  return out;
end $function$;

-- ── app.sin_cierre_registrado ──
CREATE OR REPLACE FUNCTION app.sin_cierre_registrado()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.quirofano_exigir_servicio();
  v_unidad uuid := app.unidad_id();
begin
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
             'cirugia_id', c.id, 'origen', c.origen, 'paciente', pa.nombre_completo,
             'procedimiento', coalesce(app.quirofano_nombre_cie9(c.procedimiento_planeado_texto, c.procedimiento_planeado_cie9), ''),
             'sala', (select x.nombre from public.salas x where x.id = p.sala_id),
             -- 0953: la urgencia, con su entrada, su guardia y su folio (Q3C).
             'fecha', coalesce(p.fecha, u.guardia), 'inicio', coalesce(p.inicio, u.entrada_en, c.solicitada_en),
             'fin', p.fin, 'guardia', u.guardia, 'folio', u.folio_texto,
             'tope', app.cirugia_tope_cierre(c))
             order by app.cirugia_tope_cierre(c), c.id), '[]')
      from public.cirugias c
      join public.pacientes pa on pa.id = c.paciente_id
      left join public.programaciones_quirofano p
        on p.cirugia_id = c.id and p.servicio_id = c.servicio_id and p.liberada_en is null
      left join public.cirugia_urgencias u
        on u.cirugia_id = c.id and u.servicio_id = c.servicio_id and u.unidad_id = c.unidad_id
     where c.servicio_id = v_servicio and c.unidad_id = v_unidad
       and app.cirugia_abierta(c)
       and app.cirugia_tope_cierre(c) < now());
end $function$;

-- ── app.solicitudes_del_servicio ──
CREATE OR REPLACE FUNCTION app.solicitudes_del_servicio(p_desde date DEFAULT NULL::date, p_hasta date DEFAULT NULL::date)
 RETURNS TABLE(solicitud_id uuid, cirugia_id uuid, version integer, paciente_id uuid, paciente text, edad integer, nss text, agregado text, estado text, estado_cirugia estado_cirugia, cerrada_por text, motivo text, que_falta text, medico_id uuid, medico text, mia boolean, cirujano_id uuid, cirujano text, enviada_el date, enviada_en timestamp with time zone, programada_el date, fecha_cirugia date, turno text, inicio timestamp with time zone, programacion_estado text, sala text, operada_el date, suspendida_el date, cerrada_el date, espera_dias_habiles integer, espera_corre boolean, espera_semaforo text, incapacidad_tipo text, incapacidad_inicio date, dias_incapacidad integer, prolongada boolean, diagnostico_cie10 text, diagnostico text, diagnostico_catalogo text, diagnostico_grupo text, diagnostico_grupo_texto text, procedimiento_cie9 text, procedimiento text, procedimiento_catalogo text, prioritaria boolean, ruta text, laboratorios_fecha date, vpo_fecha date, vpa_fecha date, laboratorios_vence date, vpo_vence date, vpa_vence date, archivos integer, requiere_material boolean, material_nombre text, material_estado estado_material, sangre_paquetes smallint, sangre_tipo text, veces_suspendida integer, historial jsonb)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
#variable_conflict use_column
declare
  v_servicio uuid := app.servicio_id();
  v_unidad uuid := app.unidad_id();
  v_yo uuid := app.personal_actual();
  v_zona text;
  v_hoy date;
  c record;
begin
  if v_servicio is null or v_unidad is null or coalesce(app.ambito(), '') <> 'jefe'
     or not coalesce(app.es_jefe(), false) then
    raise exception 'Solo la jefatura y su suplente ven el concentrado' using errcode = '42501';
  end if;
  if p_desde is not null and p_hasta is not null and p_hasta < p_desde then
    raise exception 'Rango de fechas no válido' using errcode = '22023';
  end if;
  v_zona := app.zona_horaria_unidad(v_unidad);
  v_hoy := app.hoy_de_la_unidad(v_unidad);
  select * into c from app.config_externa(v_servicio);
  return query
  with base as (
    select se.id as solicitud_id, cx.id as cirugia_id, cx.version, pa.id as paciente_id,
           pa.nombre_completo as paciente, se.edad::integer as edad, pa.nss, pa.agregado,
           cx.estado as estado_cirugia, se.declarado_por as medico_id, pm.nombre_completo as medico,
           se.declarado_por = v_yo as mia, cx.cirujano_id, pc.nombre_completo as cirujano,
           se.enviada_el, se.declarado_en as enviada_en, se.retirada_en, se.retirada_por, se.retiro_motivo,
           cx.diagnostico_cie10, cx.diagnostico_texto, cx.procedimiento_planeado_cie9, cx.procedimiento_planeado_id,
           cx.procedimiento_planeado_texto, cx.prioridad_solicitada as prioritaria,
           case cx.modalidad when 'ambulatoria' then 'ambulatoria' else 'con_ingreso' end as ruta,
           se.labs_fecha, se.vpo_fecha, se.vpa_fecha, cx.requiere_material, cx.sangre_paquetes,
           cx.sangre_tipo, cx.veces_suspendida::integer as veces_suspendida,
           cx.entrada_quirofano, cx.cerrada_en,
           -- La programación viva (una por cirugía); la operada la conserva.
           p.fecha as p_fecha, p.turno::text as p_turno, p.inicio as p_inicio, p.estado::text as p_estado,
           p.programada_en as p_en, (select s.nombre from public.salas s where s.id = p.sala_id
                                                                     and s.unidad_id = v_unidad) as p_sala,
           -- La suspensión o cancelación vigente (la última que no se anuló).
           su.tipo as s_tipo, su.causa as s_causa, su.que_falta as s_falta, su.registrada_en as s_en,
           inc.tipo as i_tipo, inc.inicio as i_inicio, inc.cerrada_en as i_cerrada,
           m.nombre as m_nombre, m.estado as m_estado,
           (select count(*)::integer from public.archivos a
             where a.servicio_id = v_servicio and a.recurso_id = se.id
               and a.recurso_tipo in ('solicitud_externa_laboratorios', 'solicitud_externa_vpo', 'solicitud_externa_vpa')
               and a.subido_en is not null and a.anulado_en is null) as archivos
      from public.solicitudes_externa se
      join public.cirugias cx on cx.id = se.cirugia_id and cx.servicio_id = v_servicio and cx.unidad_id = v_unidad
      join public.pacientes pa on pa.id = cx.paciente_id and pa.unidad_id = v_unidad
      left join public.personal pm on pm.id = se.declarado_por and pm.servicio_id = v_servicio
      left join public.personal pc on pc.id = cx.cirujano_id and pc.servicio_id = v_servicio
      left join public.programaciones_quirofano p
        on p.cirugia_id = cx.id and p.servicio_id = v_servicio and p.unidad_id = v_unidad and p.liberada_en is null
      left join lateral (
        select s.tipo, s.causa, s.que_falta, s.registrada_en from public.cirugia_suspensiones s
         where s.cirugia_id = cx.id and s.servicio_id = v_servicio and s.unidad_id = v_unidad
           and s.anulada_en is null
         order by s.registrada_en desc limit 1) su on true
      left join lateral (
        -- La incapacidad de la solicitud, abierta o ya cerrada (retirar la cierra): la estadística
        -- la quiere aunque la solicitud se haya cerrado.
        select i.tipo, i.inicio, i.cerrada_en from public.incapacidades i
         where i.cirugia_id = cx.id and i.servicio_id = v_servicio
         order by (i.cerrada_en is null) desc, i.creado_en desc limit 1) inc on true
      left join lateral (
        select x.nombre, x.estado from public.solicitudes_material x
         where x.cirugia_id = cx.id and x.servicio_id = v_servicio and x.unidad_id = v_unidad
         order by (x.anulada_en is null) desc, x.creado_en desc limit 1) m on true
     where se.servicio_id = v_servicio and se.unidad_id = v_unidad
       and (p_desde is null or se.enviada_el >= p_desde)
       and (p_hasta is null or se.enviada_el <= p_hasta)
  ), derivado as (
    select b.*,
           case
             when b.retirada_en is not null then
               case when b.retirada_por = b.medico_id then 'retirada' else 'cancelada' end
             when b.estado_cirugia = 'realizada' then 'operada'
             when b.estado_cirugia = 'cancelada' then 'cancelada'
             when b.estado_cirugia = 'suspendida' then 'suspendida'
             when b.estado_cirugia = 'programada' or b.p_fecha is not null then 'programada'
             else 'en_cola'
           end as est,
           case
             when b.retirada_en is not null then
               case when b.retirada_por = b.medico_id then 'medico' else 'jefatura' end
             when b.estado_cirugia = 'cancelada' then 'quirofano'
           end as por,
           case when b.estado_cirugia = 'realizada'
                then coalesce(app.fecha_local(b.entrada_quirofano, v_zona), b.p_fecha,
                              app.fecha_local(b.cerrada_en, v_zona)) end as operada,
           case when b.retirada_en is not null then app.fecha_local(b.retirada_en, v_zona)
                when b.estado_cirugia = 'cancelada' and b.s_tipo = 'cancelada' then app.fecha_local(b.s_en, v_zona)
           end as cerrada
      from base b
  ), calc as (
    select e.*,
           case when e.est in ('programada', 'operada') and e.p_en is not null
                then app.fecha_local(e.p_en, v_zona) end as programada,
           -- Hasta cuándo corre la espera: hoy sin fecha; el día en que se le dio la fecha; el cierre.
           case when e.est in ('en_cola', 'suspendida') then v_hoy
                when e.est in ('programada', 'operada')
                  then coalesce(app.fecha_local(e.p_en, v_zona), e.operada, v_hoy)
                else coalesce(e.cerrada, v_hoy) end as espera_hasta,
           -- Hasta cuándo cuenta la incapacidad: su cierre, la cirugía o el cierre de la solicitud.
           case when e.i_inicio is not null then
             least(coalesce(app.fecha_local(e.i_cerrada, v_zona), v_hoy), coalesce(e.operada, e.cerrada, v_hoy))
           end as inc_hasta
      from derivado e
  )
  select k.solicitud_id, k.cirugia_id, k.version, k.paciente_id, k.paciente, k.edad, k.nss, k.agregado,
         k.est, k.estado_cirugia, k.por,
         case when k.retirada_en is not null then k.retiro_motivo
              when k.est in ('suspendida', 'cancelada') and k.s_causa is not null then app.causa_con_grupo(k.s_causa)
         end,
         case when k.est = 'suspendida' then k.s_falta end,
         k.medico_id, coalesce(k.medico, ''), coalesce(k.mia, false), k.cirujano_id, k.cirujano,
         k.enviada_el, k.enviada_en, k.programada,
         case when k.est in ('programada', 'operada') then k.p_fecha end,
         case when k.est in ('programada', 'operada') then k.p_turno end,
         case when k.est in ('programada', 'operada') then k.p_inicio end,
         case when k.est in ('programada', 'operada') then k.p_estado end,
         case when k.est in ('programada', 'operada') then k.p_sala end,
         k.operada,
         case when k.est = 'suspendida' then app.fecha_local(k.s_en, v_zona) end,
         k.cerrada,
         app.dias_habiles_entre_unidad(v_unidad, k.enviada_el, greatest(k.espera_hasta, k.enviada_el)),
         k.est in ('en_cola', 'suspendida'),
         case when k.est in ('en_cola', 'suspendida') then
           app.semaforo_espera(app.dias_habiles_entre_unidad(v_unidad, k.enviada_el, v_hoy), c.espera) end,
         case k.i_tipo when 'riesgo_trabajo' then 'RT' when 'enfermedad_general' then 'EG' end,
         k.i_inicio,
         case when k.i_inicio is not null then app.dias_de_incapacidad(k.i_inicio, k.inc_hasta) end,
         k.i_inicio is not null and app.dias_de_incapacidad(k.i_inicio, k.inc_hasta) > c.prolongada,
         coalesce(k.diagnostico_cie10, ''), coalesce(k.diagnostico_texto, ''),
         coalesce(app.diagnostico_de_cirugia(null, k.diagnostico_cie10), ''),
         coalesce(left(k.diagnostico_cie10, 3), ''),
         coalesce((select d.descripcion from public.cat_diagnosticos d where d.cie10 = left(k.diagnostico_cie10, 3)), ''),
         coalesce(k.procedimiento_planeado_cie9, ''), coalesce(k.procedimiento_planeado_texto, ''),
         coalesce(app.quirofano_nombre_cie9(null, k.procedimiento_planeado_cie9), ''),
         k.prioritaria, k.ruta,
         k.labs_fecha, k.vpo_fecha, k.vpa_fecha,
         app.vence_protocolo(k.labs_fecha, c.laboratorios),
         app.vence_protocolo(k.vpo_fecha, c.vpo),
         app.vence_protocolo(k.vpa_fecha, c.vpa),
         k.archivos, k.requiere_material, k.m_nombre, k.m_estado, k.sangre_paquetes, k.sangre_tipo,
         k.veces_suspendida,
         (select coalesce(jsonb_agg(h.x order by h.en, h.orden), '[]'::jsonb) from (
            select k.enviada_en as en, 0 as orden, jsonb_build_object(
                     'en', k.enviada_en, 'tipo', 'solicitada', 'texto', null, 'por', k.medico) as x
            union all
            select pq.programada_en, 1, jsonb_build_object(
                     'en', pq.programada_en, 'tipo', 'programada', 'texto', null,
                     'fecha', pq.fecha, 'turno', pq.turno, 'inicio', pq.inicio,
                     'por', (select x.nombre_completo from public.personal x where x.id = pq.programada_por))
              from public.programaciones_quirofano pq
             where pq.cirugia_id = k.cirugia_id and pq.servicio_id = v_servicio and pq.unidad_id = v_unidad
            union all
            select pq.liberada_en, 2, jsonb_build_object(
                     'en', pq.liberada_en, 'tipo', 'desprogramada', 'texto', null, 'por', null)
              from public.programaciones_quirofano pq
             where pq.cirugia_id = k.cirugia_id and pq.servicio_id = v_servicio and pq.unidad_id = v_unidad
               and pq.liberada_motivo = 'desprogramada'
            union all
            select s.registrada_en, 3, jsonb_build_object(
                     'en', s.registrada_en, 'tipo', s.tipo, 'texto', app.causa_con_grupo(s.causa),
                     'por', (select x.nombre_completo from public.personal x where x.id = s.registrada_por))
              from public.cirugia_suspensiones s
             where s.cirugia_id = k.cirugia_id and s.servicio_id = v_servicio and s.unidad_id = v_unidad
               and s.anulada_en is null
            union all
            select coalesce(k.entrada_quirofano, k.cerrada_en), 4, jsonb_build_object(
                     'en', coalesce(k.entrada_quirofano, k.cerrada_en), 'tipo', 'operada', 'texto', null,
                     'por', k.cirujano)
             where k.estado_cirugia = 'realizada' and coalesce(k.entrada_quirofano, k.cerrada_en) is not null
            union all
            select k.retirada_en, 5, jsonb_build_object(
                     'en', k.retirada_en, 'tipo', case when k.retirada_por = k.medico_id then 'retirada' else 'quitada' end,
                     'texto', k.retiro_motivo,
                     'por', (select x.nombre_completo from public.personal x where x.id = k.retirada_por))
             where k.retirada_en is not null
          ) h)
    from calc k
   order by k.enviada_el desc, k.enviada_en desc, k.solicitud_id;
end $function$;

-- ── app.cola_piso ──
CREATE OR REPLACE FUNCTION app.cola_piso()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.quirofano_exigir_servicio();
  e public.estancias;
  j jsonb;
  m jsonb;
  c public.cirugias;
  pa public.pacientes;
  v_det jsonb;
  v_meta public.metas_tiempo;
  v_sin jsonb;
  out jsonb := '[]'::jsonb;
begin
  for e in select * from public.estancias x
            where x.servicio_id = v_servicio and x.egreso_en is null and x.invalidada_en is null
              and x.requiere_protocolo and x.estado in ('recien_ingresado', 'listo_para_programar')
              and not exists (select from public.cirugias c2 where c2.estancia_id = x.id and c2.servicio_id = v_servicio
                                                               and c2.estado = 'programada')
              and not exists (select from public.cirugia_suspensiones s2
                               join public.cirugias c3 on c3.id = s2.cirugia_id and c3.servicio_id = v_servicio
                              where s2.servicio_id = v_servicio and c3.estancia_id = x.id and s2.tipo = 'suspendida'
                                and s2.resuelta_en is null and s2.anulada_en is null and c3.estado = 'suspendida')
            order by x.ingreso_en, x.id loop
    j := app.protocolo_juicio(e, app.semaforo_prequirurgico(e));
    v_det := null;
    if e.estado = 'listo_para_programar' and coalesce((j ->> 'listo')::boolean, false) then
      m := app.material_de_estancia(e);
      if (m ->> 'requiere')::boolean and not (m ->> 'solicitado')::boolean then
        v_det := jsonb_build_object('titulo', 'Falta pedir el material',
                                    'detalle', 'Pide el material en su ficha (vale de material) para poder programarlo.',
                                    'por_material', true);
      end if;
    elsif jsonb_array_length(coalesce(j -> 'motivos', '[]')) > 0
          and not exists (select from jsonb_array_elements(j -> 'motivos') x where x ->> 'clave' <> 'detencion') then
      m := app.material_de_estancia(e);
      v_det := jsonb_build_object('titulo', 'Detenido',
                                  'detalle', (select string_agg(x ->> 'texto', '; ') from jsonb_array_elements(j -> 'motivos') x),
                                  'por_material', false);
    else
      continue;
    end if;
    select * into c from public.cirugias x
     where x.estancia_id = e.id and x.servicio_id = v_servicio and x.estado = 'en_cola'
     order by x.creado_en, x.id limit 1;
    select * into pa from public.pacientes x where x.id = e.paciente_id;
    v_meta := app.meta_tiempo_para(v_servicio, e.diagnostico_cie10);
    v_sin := j -> 'sin_protocolo_completo';
    out := out || jsonb_build_object(
      'estancia_id', e.id, 'cirugia_id', c.id, 'version', e.version,
      'paciente', pa.nombre_completo, 'nss', pa.nss, 'agregado', pa.agregado,
      'edad', app.quirofano_edad(pa.id, app.hoy_de_la_unidad(e.unidad_id), e.edad_al_ingreso),
      'cama', e.cama, 'dias_estancia', app.dias_estancia(e), 'ingreso_en', e.ingreso_en,
      'reloj', case when v_meta.id is not null then jsonb_build_object(
                 'nombre', v_meta.nombre, 'horas', round((extract(epoch from now() - e.ingreso_en) / 3600)::numeric, 1),
                 'horas_amarillo', v_meta.horas_amarillo, 'horas_rojo', v_meta.horas_rojo) end,
      'diagnostico', coalesce(nullif(btrim(e.diagnostico_texto), ''),
                              (select d.descripcion from public.cat_diagnosticos d where d.cie10 = e.diagnostico_cie10), ''),
      'diagnostico_cie10', coalesce(e.diagnostico_cie10, ''),
      'procedimiento', coalesce(app.quirofano_nombre_cie9(c.procedimiento_planeado_texto, c.procedimiento_planeado_cie9),
                                nullif(btrim(e.tratamiento_requerido), ''), ''),
      'procedimiento_cie9', coalesce(c.procedimiento_planeado_cie9, ''),
      'tratante_id', e.medico_tratante_id,
      'tratante', (select x.nombre_completo from public.personal x where x.id = e.medico_tratante_id and x.servicio_id = v_servicio),
      'material', case when (m ->> 'requiere')::boolean then m end,
      -- 0980: la respuesta de Piso (true Sí, false No, null sin contestar) para la hoja de programar.
      'material_respuesta', coalesce(m -> 'respuesta', 'null'::jsonb),
      'sangre', case when c.sangre_paquetes is not null
                     then jsonb_build_object('paquetes', c.sangre_paquetes, 'tipo', c.sangre_tipo) end,
      'tipo_sangre', pa.tipo_sangre,
      'avisos', coalesce((select jsonb_agg(x ->> 'texto') from jsonb_array_elements(j -> 'avisos') x), '[]'),
      'sin_protocolo', case when v_sin is not null then jsonb_build_object(
                         'motivo', v_sin ->> 'motivo_texto', 'quien', v_sin ->> 'por', 'cuando', v_sin -> 'en',
                         'falta', coalesce((select jsonb_agg(x ->> 'texto') from jsonb_array_elements(v_sin -> 'faltan') x), '[]'))
                       end,
      'detenido', v_det,
      'labs_alterados', case when j ? 'labs_alterados' then
                          coalesce((select jsonb_agg(x ->> 'texto') from jsonb_array_elements(j -> 'labs_alterados' -> 'valores') x), '[]'::jsonb)
                        end,
      'posicion', (select o.posicion from public.cola_orden o
                    where o.servicio_id = v_servicio and o.estancia_id = e.id and o.anulado_en is null));
    m := null;
  end loop;
  return out;
end $function$;

-- ── app.quirofano_cirugia_vista ──
CREATE OR REPLACE FUNCTION app.quirofano_cirugia_vista(p programaciones_quirofano, p_propio uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  c public.cirugias;
  e public.estancias;
  pa public.pacientes;
  s public.salas;
  m public.solicitudes_material;
  u record;
  v_dueno public.turno_quirurgico;
  v_propia boolean;
  -- 0965: la incapacidad (RT/EG) y si es prolongada.
  inc record;
  v_prolongada integer;
begin
  select * into c from public.cirugias where id = p.cirugia_id;
  select * into e from public.estancias where id = c.estancia_id;
  select * into pa from public.pacientes where id = c.paciente_id;
  select * into s from public.salas where id = p.sala_id;
  select * into m from public.solicitudes_material x
   where x.servicio_id = p.servicio_id and x.cirugia_id = c.id and x.anulada_en is null;
  select * into u from app.quirofano_ubicar(p.unidad_id, p.inicio);
  v_dueno := app.quirofano_turno_dueno(p.unidad_id, u.turno, u.minuto);
  v_propia := exists (select from app.tramos_de_la_unidad(p.unidad_id, p.fecha, p.fecha, p.sala_id) t
                       where t.turno = v_dueno and t.asignacion = 'servicio' and t.servicio_hospital_id = p_propio);
  -- 0965: como la cola externa (0904): la abierta ligada a la cirugía; si no hay, la abierta del
  -- paciente en el servicio sin cirugía (la de Piso).
  select i.tipo, i.inicio into inc from public.incapacidades i
   where i.servicio_id = p.servicio_id and i.cerrada_en is null
     and (i.cirugia_id = c.id or (i.cirugia_id is null and i.paciente_id = c.paciente_id))
   order by (i.cirugia_id is not null) desc, i.creado_en desc
   limit 1;
  if inc.inicio is not null then
    select x.prolongada into v_prolongada from app.config_externa(p.servicio_id) x;
  end if;
  return jsonb_build_object(
    'id', p.id, 'cirugia_id', c.id, 'version', p.version, 'sala_id', p.sala_id, 'sala', s.nombre,
    'sala_propia', v_propia, 'fecha', p.fecha, 'turno', p.turno, 'inicio', p.inicio, 'fin', p.fin,
    -- Minuto dentro de su día quirúrgico (el de madrugada del nocturno, ≥ 1440).
    'inicio_min', (extract(epoch from (p.inicio at time zone app.zona_horaria_unidad(p.unidad_id)) - p.fecha::timestamp) / 60)::integer,
    'duracion_min', p.duracion_min,
    'estado', case when c.estado = 'realizada' then 'realizada' else p.estado::text end,
    'origen', case when c.estancia_id is not null then 'piso' else c.origen::text end,
    'estancia_id', c.estancia_id,
    'paciente', pa.nombre_completo, 'nss', pa.nss, 'agregado', pa.agregado,
    'edad', app.quirofano_edad(pa.id, p.fecha, e.edad_al_ingreso),
    'diagnostico', coalesce(app.diagnostico_de_cirugia(c.diagnostico_texto, c.diagnostico_cie10), ''),
    'diagnostico_cie10', coalesce(c.diagnostico_cie10, ''),
    'procedimiento', coalesce(app.quirofano_nombre_cie9(c.procedimiento_planeado_texto, c.procedimiento_planeado_cie9), ''),
    'procedimiento_cie9', coalesce(c.procedimiento_planeado_cie9, ''),
    'cirujano_id', c.cirujano_id,
    'cirujano', coalesce((select x.nombre_completo from public.personal x where x.id = c.cirujano_id), ''),
    'cama', e.cama, 'dias_estancia', case when e.id is not null then app.dias_estancia(e) end,
    'mandada_por', case when c.estancia_id is null
                        then (select x.nombre_completo from public.personal x where x.id = c.solicitante_id) end,
    'material', case when m.id is not null then jsonb_build_object(
                  'nombre', m.nombre, 'estado', m.estado,
                  'detalle', case when m.estado = 'confirmado' then 'Confirmado el ' || to_char(m.confirmada_en at time zone app.zona_horaria_unidad(p.unidad_id), 'DD/MM HH24:MI')
                                  else 'Solicitado el ' || to_char(m.solicitada_en at time zone app.zona_horaria_unidad(p.unidad_id), 'DD/MM HH24:MI') end) end,
    'sangre', case when c.sangre_paquetes is not null
                   then jsonb_build_object('paquetes', c.sangre_paquetes, 'tipo', c.sangre_tipo) end,
    'notas', c.notas,
    -- 0965: RT / EG y prolongada (más de los días configurados desde su inicio, hoy de la unidad).
    'incapacidad_tipo', case inc.tipo when 'riesgo_trabajo' then 'RT' when 'enfermedad_general' then 'EG' end,
    'incapacidad_inicio', inc.inicio,
    'prolongada', inc.inicio is not null
                  and app.dias_de_incapacidad(inc.inicio, app.hoy_de_la_unidad(p.unidad_id)) > v_prolongada,
    'nombre', app.nombre_de_programacion(p) ->> 'texto',
    -- El último cambio del servicio (para «Deshacer» del aviso).
    'ultimo_lote', (select x.lote from public.programacion_cambios x
                     where x.programacion_id = p.id and x.servicio_id = p.servicio_id
                     order by x.orden desc limit 1))
    -- E4B (0989): lo de la colegiada que el servicio ve en su renglón «En sala colegiada».
    || jsonb_build_object(
      -- Propuesta que la junta ya autorizó (sala que no es del servicio, con su ciclo cerrado).
      'autorizada', p.estado = 'programada' and not v_propia and c.estancia_id is null and p.ciclo_id is not null
                    and exists (select from public.colegiada_ciclos k
                                 where k.id = p.ciclo_id and k.unidad_id = p.unidad_id and k.cerrada_en is not null),
      -- El último movimiento que hizo alguien que no es del servicio (el moderador en la junta).
      'cambio_colegiada', (select jsonb_build_object(
                                    'de', app.fecha_dia_mes((x.antes ->> 'fecha')::date) || ' ' ||
                                          to_char((x.antes ->> 'inicio')::timestamptz at time zone app.zona_horaria_unidad(p.unidad_id), 'HH24:MI'),
                                    'a', app.fecha_dia_mes((x.despues ->> 'fecha')::date) || ' ' ||
                                         to_char((x.despues ->> 'inicio')::timestamptz at time zone app.zona_horaria_unidad(p.unidad_id), 'HH24:MI'),
                                    'quien', (select y.nombre_completo from public.personal y where y.id = x.por),
                                    'cuando', x.en, 'posterior', x.tras_cierre_colegiada)
                             from public.programacion_cambios x
                            where x.programacion_id = p.id and x.servicio_id = p.servicio_id
                              and x.tipo in ('movida', 'intercambiada', 'recorrida') and x.antes is not null
                              and x.despues is not null
                              and not exists (select from public.personal y where y.id = x.por and y.servicio_id = p.servicio_id)
                            order by x.orden desc limit 1),
      -- Sus compromisos pendientes de la colegiada.
      'compromisos', coalesce((select jsonb_agg(jsonb_build_object(
                                 'texto', k.texto, 'para_fecha', k.para_fecha,
                                 'responsable', coalesce((select y.nombre_completo from public.personal y where y.id = k.responsable_personal_id),
                                                         (select h.nombre from public.servicios_hospital h where h.id = k.responsable_servicio_hospital_id)))
                                 order by k.para_fecha, k.creado_en)
                                 from public.colegiada_compromisos k
                                where k.unidad_id = p.unidad_id and k.programacion_id = p.id and k.anulado_en is null
                                  and k.estado = 'pendiente'), '[]'::jsonb),
      -- Piso 0960: el programado con laboratorios alterados lleva su letrero rojo (los textos).
      'labs_alterados', app.colegiada_labs_de(c, e))
    -- 1134: código, complemento y nombre del catálogo por separado (para estadística y edición).
    || jsonb_build_object(
      'diagnostico_complemento', nullif(btrim(c.diagnostico_texto), ''),
      'diagnostico_catalogo', app.diagnostico_de_cirugia(null, c.diagnostico_cie10),
      'procedimiento_complemento', nullif(btrim(c.procedimiento_planeado_texto), ''),
      'procedimiento_catalogo', app.quirofano_nombre_cie9(null, c.procedimiento_planeado_cie9));
end $function$;

-- ── app.colegiada_cirugia_vista ──
CREATE OR REPLACE FUNCTION app.colegiada_cirugia_vista(p programaciones_quirofano, p_moderador boolean, p_servicio_hospital uuid, p_servicio_argus uuid, p_personal uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  c public.cirugias;
  e public.estancias;
  pa public.pacientes;
  o public.cirugias_otros_servicios;
  m public.solicitudes_material;
  v_zona text := app.zona_horaria_unidad(p.unidad_id);
  v_tramo text := app.colegiada_tramo_de(p);
  v_piso boolean;
  v_movible boolean;
begin
  if p.cirugia_id is not null then
    select * into c from public.cirugias where id = p.cirugia_id;
    select * into e from public.estancias x where x.id = c.estancia_id and x.egreso_en is null and x.invalidada_en is null;
    select * into pa from public.pacientes where id = c.paciente_id;
    select * into m from public.solicitudes_material x
     where x.servicio_id = p.servicio_id and x.cirugia_id = c.id and x.anulada_en is null;
  else
    select * into o from public.cirugias_otros_servicios where id = p.cirugia_otro_id;
    select * into m from public.solicitudes_material x
     where x.unidad_id = p.unidad_id and x.cirugia_otro_id = o.id and x.anulada_en is null;
  end if;
  v_piso := c.estancia_id is not null;
  v_movible := coalesce(c.estado, 'programada') = 'programada' and p.fecha > app.hoy_de_la_unidad(p.unidad_id)
    and (coalesce(p_moderador, false)
         or (p.servicio_hospital_id = p_servicio_hospital
             and (p.cirugia_id is null or p.servicio_id = p_servicio_argus)
             and (v_tramo = 'propio' or v_piso
                  or coalesce((app.colegiada_regla_carga(p.unidad_id, p.fecha, false) ->> 'puede')::boolean, false))));
  return jsonb_build_object(
    'id', p.id, 'version', p.version, 'sala_id', p.sala_id, 'fecha', p.fecha, 'turno', p.turno,
    'inicio', p.inicio, 'fin', p.fin,
    'inicio_min', (extract(epoch from (p.inicio at time zone v_zona) - p.fecha::timestamp) / 60)::integer,
    'duracion_min', p.duracion_min,
    'estado', case when c.estado = 'realizada' then 'realizada' else p.estado::text end,
    'autorizada', p.estado = 'programada' and v_tramo <> 'propio' and not v_piso and p.ciclo_id is not null
                  and exists (select from public.colegiada_ciclos k
                               where k.id = p.ciclo_id and k.unidad_id = p.unidad_id and k.cerrada_en is not null),
    'tramo', v_tramo,
    'servicio_hospital_id', p.servicio_hospital_id,
    'tipo', case when p.cirugia_id is not null then 'argus' else 'otro' end,
    'paciente', coalesce(pa.nombre_completo, o.paciente_nombre, ''),
    'nss', coalesce(pa.nss, o.nss, ''), 'agregado', coalesce(pa.agregado, o.agregado, ''),
    'edad', case when c.id is not null then app.quirofano_edad(pa.id, p.fecha, e.edad_al_ingreso) else o.edad end,
    'diagnostico', coalesce(app.diagnostico_de_cirugia(coalesce(c.diagnostico_texto, o.diagnostico_texto),
                                                          coalesce(c.diagnostico_cie10, o.diagnostico_cie10)), ''),
    'diagnostico_cie10', coalesce(c.diagnostico_cie10, o.diagnostico_cie10, ''),
    'procedimiento', coalesce(app.quirofano_nombre_cie9(coalesce(c.procedimiento_planeado_texto, o.procedimiento_texto), coalesce(c.procedimiento_planeado_cie9, o.procedimiento_cie9)), ''),
    'procedimiento_cie9', coalesce(c.procedimiento_planeado_cie9, o.procedimiento_cie9, ''),
    'cirujano', coalesce((select x.nombre_completo from public.personal x where x.id = c.cirujano_id), o.cirujano_nombre, ''),
    'material', case when m.id is not null then jsonb_build_object('nombre', m.nombre, 'estado', m.estado)
                     when coalesce(o.requiere_material, c.requiere_material, false)
                       then jsonb_build_object('nombre', coalesce(o.material_texto, 'Material'), 'estado', 'solicitado') end,
    'sangre', case when coalesce(c.sangre_paquetes, o.sangre_paquetes) is not null
                   then jsonb_build_object('paquetes', coalesce(c.sangre_paquetes, o.sangre_paquetes),
                                           'tipo', coalesce(c.sangre_tipo, o.sangre_tipo)) end,
    -- Hospitalizado (Piso): para el aviso del moderador antes de moverlo.
    'hospitalizado', case when e.id is not null then jsonb_build_object('cama', e.cama, 'dias', app.dias_estancia(e)) end,
    -- Piso 0960: letrero rojo de laboratorios alterados (los textos) del programado hospitalizado.
    'labs_alterados', app.colegiada_labs_de(c, e),
    'cambio_posterior', exists (select from public.programacion_cambios x
                                 where x.programacion_id = p.id and x.servicio_id = p.servicio_id and x.tras_cierre_colegiada),
    'compromisos', (select count(*) from public.colegiada_compromisos k
                     where k.unidad_id = p.unidad_id and k.programacion_id = p.id and k.anulado_en is null
                       and k.estado = 'pendiente'),
    'mis_compromisos', p_personal is not null
                       and exists (select from public.colegiada_compromisos k
                                    where k.unidad_id = p.unidad_id and k.programacion_id = p.id and k.anulado_en is null
                                      and k.responsable_personal_id = p_personal),
    'solicitud', (select jsonb_build_object('id', s.id, 'tipo', s.tipo) from public.colegiada_solicitudes_cambio s
                   where s.unidad_id = p.unidad_id and s.programacion_id = p.id and s.estado = 'pendiente'),
    'movible', v_movible)
    -- 1134: código, complemento y nombre del catálogo por separado.
    || jsonb_build_object(
      'diagnostico_complemento', nullif(btrim(coalesce(c.diagnostico_texto, o.diagnostico_texto)), ''),
      'diagnostico_catalogo', app.diagnostico_de_cirugia(null, coalesce(c.diagnostico_cie10, o.diagnostico_cie10)),
      'procedimiento_complemento', nullif(btrim(coalesce(c.procedimiento_planeado_texto, o.procedimiento_texto)), ''),
      'procedimiento_catalogo', app.quirofano_nombre_cie9(null, coalesce(c.procedimiento_planeado_cie9, o.procedimiento_cie9)));
end $function$;

-- ── app.panel_colegiada ──
CREATE OR REPLACE FUNCTION app.panel_colegiada(p_ciclo uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  ses record;
  c public.colegiada_ciclos;
  a public.colegiada_ciclos;
  v_pausada boolean;
begin
  select * into ses from app.colegiada_sesion();
  select * into c from public.colegiada_ciclos x where x.id = p_ciclo and x.unidad_id = ses.unidad;
  if c.id is null then
    raise exception 'Esa colegiada no existe' using errcode = 'P0002';
  end if;
  v_pausada := app.colegiada_pausada(ses.unidad);
  select * into a from public.colegiada_ciclos x
   where x.unidad_id = ses.unidad and x.semana < c.semana
   order by x.semana desc, x.junta_en desc, x.id
   limit 1;
  return jsonb_build_object(
    'ciclo', app.colegiada_ciclo_json(c, v_pausada, now(), ses.moderador, ses.grupo, ses.servicio_hospital),
    'anterior', case when a.id is not null then jsonb_build_object(
                  'id', a.id, 'semana', a.semana, 'desde', lower(a.rango), 'hasta', upper(a.rango) - 1,
                  'junta_en', a.junta_en, 'cerrada', a.cerrada_en is not null) end,
    'directorio', coalesce((select jsonb_agg(jsonb_build_object(
                     'personal_id', d.personal_id, 'nombre', d.nombre, 'cargo', d.cargo,
                     'servicio_hospital_id', d.servicio_hospital_id, 'servicio_nombre', d.servicio_nombre,
                     'grupo', d.grupo, 'moderador', d.moderador,
                     'presente', coalesce((select s.presente from public.colegiada_asistencias s
                                            where s.unidad_id = ses.unidad and s.ciclo_id = c.id
                                              and s.personal_id = d.personal_id), false))
                     order by d.moderador desc, d.nombre)
                     from app.colegiada_directorio(ses.unidad) d), '[]'::jsonb),
    'compromisos', coalesce((select jsonb_agg(app.colegiada_compromiso_json(k) order by k.para_fecha, k.creado_en)
                               from public.colegiada_compromisos k
                              where k.unidad_id = ses.unidad and k.ciclo_id = c.id and k.anulado_en is null), '[]'::jsonb),
    'revision', coalesce((select jsonb_agg(app.colegiada_compromiso_json(k) order by k.para_fecha, k.creado_en)
                            from public.colegiada_compromisos k
                           where a.id is not null and k.unidad_id = ses.unidad and k.ciclo_id = a.id
                             and k.anulado_en is null), '[]'::jsonb),
    'suspendidas', jsonb_build_object(
      -- Las que registraron en la app los servicios de Argus, de la semana que repartió la junta anterior.
      'app', coalesce((select jsonb_agg(jsonb_build_object(
                 'id', x.id, 'servicio_hospital_id', p.servicio_hospital_id, 'fecha', p.fecha,
                 'paciente', pa.nombre_completo,
                 'procedimiento', coalesce(app.quirofano_nombre_cie9(ci.procedimiento_planeado_texto, ci.procedimiento_planeado_cie9), ''),
                 'causa', x.causa, 'detalle', x.detalle, 'reprogramada', x.resuelta_en is not null)
                 order by p.fecha, p.inicio)
                 from public.cirugia_suspensiones x
                 join public.programaciones_quirofano p on p.id = x.programacion_id and p.unidad_id = x.unidad_id
                 join public.cirugias ci on ci.id = x.cirugia_id and ci.servicio_id = x.servicio_id
                 join public.pacientes pa on pa.id = ci.paciente_id
                where x.unidad_id = ses.unidad and x.anulada_en is null and x.tipo = 'suspendida'
                  and p.fecha >= c.semana - 7 and p.fecha < c.semana), '[]'::jsonb),
      'mano', coalesce((select jsonb_agg(jsonb_build_object(
                  'id', x.id, 'servicio_hospital_id', x.servicio_hospital_id, 'paciente', x.paciente_texto,
                  'procedimiento', x.operacion_texto, 'causa', x.causa, 'anotada_en', x.anotada_en)
                  order by x.anotada_en)
                  from public.colegiada_suspendidas_mano x
                 where x.unidad_id = ses.unidad and x.ciclo_id = c.id and x.anulada_en is null), '[]'::jsonb)),
    'solicitudes', coalesce((select jsonb_agg(jsonb_build_object(
                       'id', s.id, 'version', s.version, 'tipo', s.tipo, 'estado', s.estado, 'motivo', s.motivo,
                       'rechazo', s.rechazo, 'rechazo_texto', s.rechazo_texto, 'solicitada_en', s.solicitada_en,
                       'resuelta_en', s.resuelta_en, 'servicio_hospital_id', s.servicio_hospital_id,
                       'solicitante', (select x.nombre_completo from public.personal x where x.id = s.solicitada_por),
                       'mia', s.solicitada_por = ses.personal_id,
                       'programacion_id', s.programacion_id,
                       'antes', (select app.colegiada_lugar_json(ses.unidad, p.sala_id, p.inicio)
                                         || jsonb_build_object('paciente',
                                              coalesce((select pa.nombre_completo from public.cirugias ci
                                                         join public.pacientes pa on pa.id = ci.paciente_id
                                                        where ci.id = p.cirugia_id),
                                                       (select o.paciente_nombre from public.cirugias_otros_servicios o
                                                         where o.id = p.cirugia_otro_id)),
                                              'duracion_min', p.duracion_min)
                                   from public.programaciones_quirofano p
                                  where p.id = s.programacion_id and p.unidad_id = s.unidad_id),
                       'propuesta', app.colegiada_lugar_json(ses.unidad, (s.propuesta ->> 'sala_id')::uuid,
                                                             (s.propuesta ->> 'inicio')::timestamptz)
                                    || jsonb_build_object(
                                         'paciente', coalesce(s.propuesta -> 'cirugia' ->> 'paciente',
                                                              (select pa.nombre_completo from public.cirugias ci
                                                                 join public.pacientes pa on pa.id = ci.paciente_id
                                                                where ci.id = (s.propuesta ->> 'cirugia_id')::uuid
                                                                  and ci.unidad_id = s.unidad_id)),
                                         'procedimiento', coalesce(nullif(btrim(s.propuesta -> 'cirugia' ->> 'procedimiento'), ''),
                                                          (select x.descripcion from public.cat_cie9 x where x.codigo = s.propuesta -> 'cirugia' ->> 'procedimiento_cie9')),
                                         'duracion_min', coalesce((s.propuesta -> 'cirugia' ->> 'duracion_min')::integer,
                                                                  (s.propuesta ->> 'duracion_min')::integer)))
                       order by (s.estado = 'pendiente') desc, s.solicitada_en)
                       from public.colegiada_solicitudes_cambio s
                      where s.unidad_id = ses.unidad and s.ciclo_id = c.id), '[]'::jsonb),
    'resumen', app.colegiada_resumen_cierre(c));
end $function$;

-- ── app.colegiada_acta_datos ──
CREATE OR REPLACE FUNCTION app.colegiada_acta_datos(p_ciclo uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  c public.colegiada_ciclos;
  a public.colegiada_ciclos;
  v_tablero jsonb;
begin
  select * into c from public.colegiada_ciclos x where x.id = p_ciclo;
  if c.id is null then
    return null;
  end if;
  -- La junta anterior de la unidad (la «sesión pasada» que se revisa).
  select * into a from public.colegiada_ciclos x
   where x.unidad_id = c.unidad_id and x.semana < c.semana
   order by x.semana desc, x.junta_en desc, x.id
   limit 1;

  v_tablero := app.colegiada_tablero_semana(c.unidad_id, lower(c.rango), upper(c.rango) - 1, null);
  v_tablero := jsonb_set(v_tablero, '{cirugias}', (
    select coalesce(jsonb_agg((app.colegiada_cirugia_vista(p, true, null, null, null)
                                 - array['version', 'movible', 'solicitud', 'mis_compromisos'])
                              || app.colegiada_cirugia_json(p)
                              order by p.fecha, s.orden, s.nombre, p.inicio, p.id), '[]')
      from public.programaciones_quirofano p
      join public.salas s on s.id = p.sala_id and s.unidad_id = p.unidad_id
     where p.unidad_id = c.unidad_id and p.liberada_en is null
       and p.fecha >= lower(c.rango) and p.fecha < upper(c.rango)));

  return jsonb_build_object(
    'tablero', v_tablero,
    'asistentes', coalesce((
      select jsonb_agg(jsonb_build_object(
               'nombre', coalesce(d.nombre, x.nombre_completo), 'cargo', d.cargo, 'servicio', d.servicio_nombre)
               order by coalesce(d.moderador, false) desc, coalesce(d.nombre, x.nombre_completo), x.id)
        from public.colegiada_asistencias s
        join public.personal x on x.id = s.personal_id
        left join app.colegiada_directorio(c.unidad_id) d on d.personal_id = s.personal_id
       where s.unidad_id = c.unidad_id and s.ciclo_id = c.id and s.presente), '[]'::jsonb),
    'revision', coalesce((
      select jsonb_agg(jsonb_build_object(
               'texto', j ->> 'texto', 'responsable', j ->> 'responsable', 'para_fecha', j ->> 'para_fecha',
               'cirugia', nullif(concat_ws(' · ', j -> 'programacion' ->> 'paciente', j -> 'programacion' ->> 'sala'), ''),
               'resultado', j ->> 'estado')
               order by j ->> 'para_fecha', k.creado_en, k.id)
        from public.colegiada_compromisos k
        join public.colegiada_ciclos kc on kc.id = k.ciclo_id and kc.unidad_id = k.unidad_id
        cross join lateral app.colegiada_compromiso_json(k) j
       where k.unidad_id = c.unidad_id and k.anulado_en is null and kc.semana < c.semana
         and (k.ciclo_id = a.id or k.revisado_en_ciclo_id = c.id)), '[]'::jsonb),
    'compromisos', coalesce((
      select jsonb_agg(jsonb_build_object(
               'responsable', j ->> 'responsable',
               'servicio', (select h.abreviatura from public.servicios_hospital h
                             where h.id = (j ->> 'servicio_hospital_id')::uuid and h.unidad_id = c.unidad_id),
               'texto', j ->> 'texto', 'para_fecha', j ->> 'para_fecha',
               'cirugia', nullif(concat_ws(' · ', j -> 'programacion' ->> 'paciente', j -> 'programacion' ->> 'sala'), ''))
               order by k.para_fecha, k.creado_en, k.id)
        from public.colegiada_compromisos k
        cross join lateral app.colegiada_compromiso_json(k) j
       where k.unidad_id = c.unidad_id and k.ciclo_id = c.id and k.anulado_en is null), '[]'::jsonb),
    'suspendidas', coalesce((
      select jsonb_agg(z.j order by z.mano, z.fecha, z.orden)
        from (
          -- Las que registraron en la app los servicios de Argus, de la semana que repartió la junta anterior.
          select false as mano, p.fecha, p.inicio as orden, jsonb_build_object(
                   'paciente', pa.nombre_completo,
                   -- 1134: código y complemento (o el nombre del catálogo).
                   'operacion', nullif(concat_ws(' · ', ci.procedimiento_planeado_cie9,
                                                  app.quirofano_nombre_cie9(ci.procedimiento_planeado_texto, ci.procedimiento_planeado_cie9)), ''),
                   'servicio', (select h.abreviatura from public.servicios_hospital h
                                 where h.id = p.servicio_hospital_id and h.unidad_id = c.unidad_id),
                   'fecha', p.fecha,
                   'causa', coalesce(app.causa_texto(x.causa), x.causa),
                   'que_paso', case when x.resuelta_en is not null then 'Reprogramada' else 'Sin reprogramar' end,
                   'a_mano', false) as j
            from public.cirugia_suspensiones x
            join public.programaciones_quirofano p on p.id = x.programacion_id and p.unidad_id = x.unidad_id
            join public.cirugias ci on ci.id = x.cirugia_id and ci.servicio_id = x.servicio_id
            join public.pacientes pa on pa.id = ci.paciente_id
           where x.unidad_id = c.unidad_id and x.anulada_en is null and x.tipo = 'suspendida'
             and p.fecha >= c.semana - 7 and p.fecha < c.semana
          union all
          -- Las de servicios sin la app, anotadas a mano por el moderador en esta junta.
          select true, null::date, x.anotada_en, jsonb_build_object(
                   'paciente', x.paciente_texto, 'operacion', x.operacion_texto,
                   'servicio', (select h.abreviatura from public.servicios_hospital h
                                 where h.id = x.servicio_hospital_id and h.unidad_id = c.unidad_id),
                   'fecha', null, 'causa', x.causa, 'que_paso', null, 'a_mano', true)
            from public.colegiada_suspendidas_mano x
           where x.unidad_id = c.unidad_id and x.ciclo_id = c.id and x.anulada_en is null
        ) z), '[]'::jsonb));
end $function$;

-- ── app.cirugia_ligable_json (el paso de Quirófano a Piso) ──
CREATE OR REPLACE FUNCTION app.cirugia_ligable_json(c cirugias)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
  select jsonb_build_object(
    'cirugia_id', c.id, 'version', c.version, 'origen', c.origen, 'estado', c.estado,
    -- Para qué se liga: «operarse» (caso 2) o «posoperado» (caso 1).
    'para', case when c.estado = 'realizada' then 'posoperado' else 'operarse' end,
    'paciente_id', c.paciente_id,
    -- 1134: «texto» sigue siendo lo que se muestra (lo que Piso ya lee); aparte, el complemento y
    -- el nombre del catálogo.
    'diagnostico', jsonb_build_object('cie10', c.diagnostico_cie10, 'texto', coalesce(nullif(btrim(c.diagnostico_texto), ''), (select d.descripcion from public.cat_diagnosticos d where d.cie10 = c.diagnostico_cie10)),
                                     'complemento', nullif(btrim(c.diagnostico_texto), ''), 'catalogo', (select d.descripcion from public.cat_diagnosticos d where d.cie10 = c.diagnostico_cie10)),
    -- 1136: el nombre oficial CIE-9-MC por código (app.quirofano_nombre_cie9), nunca el de la lista
    -- del servicio.
    'procedimiento', (select jsonb_build_object(
      'cie9', r.cie9, 'texto', coalesce(r.complemento, r.catalogo), 'complemento', r.complemento, 'catalogo', r.catalogo)
      from (select coalesce(c.procedimiento_realizado_cie9, c.procedimiento_planeado_cie9) as cie9,
                   case when c.procedimiento_realizado_cie9 is not null
                        then nullif(btrim(c.procedimiento_realizado_texto), '')
                        else nullif(btrim(coalesce(c.procedimiento_realizado_texto, c.procedimiento_planeado_texto)), '')
                   end as complemento,
                   case when c.procedimiento_realizado_cie9 is not null
                        then app.quirofano_nombre_cie9(null, c.procedimiento_realizado_cie9)
                        else app.quirofano_nombre_cie9(null, c.procedimiento_planeado_cie9)
                   end as catalogo) r),
    'cirujano', (select jsonb_build_object('id', p.id, 'nombre', p.nombre_completo)
                   from public.personal p where p.id = c.cirujano_id and p.servicio_id = c.servicio_id),
    'programada', (select app.nombre_de_programacion(pq) from public.programaciones_quirofano pq
                    where pq.cirugia_id = c.id and pq.servicio_id = c.servicio_id and pq.liberada_en is null
                    order by pq.inicio desc limit 1),
    'cerrada_en', c.cerrada_en,
    'entrada_quirofano', c.entrada_quirofano,
    'salida_quirofano', c.salida_quirofano)
$function$;

comment on function app.solicitudes_del_servicio(date, date) is
  'Concentrado de solicitudes del servicio. Por cirugía: diagnostico_cie10 (código), diagnostico '
  '(complemento del médico, puede ir vacío), diagnostico_catalogo (nombre del catálogo por el código), '
  'diagnostico_grupo/_texto (categoría de tres caracteres); procedimiento_cie9 (código), procedimiento '
  '(complemento), procedimiento_catalogo (nombre oficial CIE-9-MC por el código; nunca el de la lista '
  'del servicio). Ver 1134 y 1136.';

-- ════════════════════════════════════════════════════════════════════════════════════════════
-- 3. El complemento es OBLIGATORIO en Quirófano (decisión de Ángel, 18-dic-2026)
-- ════════════════════════════════════════════════════════════════════════════════════════════
-- «Lo que se ve en la bitácora es literalmente el complemento»: gonartrosis grado 4 derecha, no el
-- nombre del catálogo. El buscador solo sirve para encontrar el código (la estadística). Cada
-- función de Quirófano que CAPTURA un diagnóstico o una operación rechaza, con un mensaje claro,
-- el complemento vacío y el que es solo el nombre oficial de su código (eso no es complemento). Lo
-- que no captura (programar, mover, publicar, cerrar «sí, fue la planeada», programar una pendiente
-- ya anotada) no se bloquea: los datos viejos sin complemento siguen mostrando código + oficial.
--   fn_solicitar_externa, fn_solicitar_urgencia: diagnóstico y operación.
--   fn_cerrar_cirugia: la operación realizada cuando NO fue la planeada.
--   colegiada (formulario corto): fn_cargar_colegiada, fn_anotar_pendiente, fn_editar_pendiente y
--     fn_solicitar_cambio (paciente nuevo) validan con app.colegiada_cirugia_capturada, que es
--     app.colegiada_cirugia_corta + el complemento. fn_programar_pendiente sigue con la corta (no
--     captura: programa lo ya anotado). fn_resolver_cambio (aprobar «agregar» → fn_cargar_colegiada)
--     y fn_solicitar_pendiente (→ fn_solicitar_cambio con la pendiente ya anotada) no capturan:
--     marcan app.complemento_heredado solo durante esa llamada.
-- Se recrean desde su última definición vigente, añadiendo solo la comprobación.

-- La regla de Piso (src/lib/dominio/censo/diagnostico.ts: complementoDeCodigoValido), en la base:
-- 3 a 300 letras y distinto del nombre oficial, comparando sin mayúsculas, acentos ni espacios de
-- sobra. app.complemento_limpio (1134, la del disparador) se iguala a esa comparación para que la
-- red de seguridad no vacíe en silencio lo que esta regla acepta.
create or replace function app.complemento_limpio(p_texto text, p_nombres text[]) returns text
language sql immutable parallel safe
set search_path = pg_catalog, pg_temp
as $$
  select case
           when nullif(btrim(p_texto), '') is null then null
           when exists (select from unnest(p_nombres) n
                         where n is not null
                           and lower(app.sin_acentos(regexp_replace(btrim(n), '\s+', ' ', 'g')))
                             = lower(app.sin_acentos(regexp_replace(btrim(p_texto), '\s+', ' ', 'g'))))
             then null
           else p_texto
         end
$$;

create or replace function app.exigir_complemento(p_texto text, p_catalogo text, p_codigo text,
                                                  p_hint text default null)
returns void
language plpgsql
stable
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_que text := case p_catalogo when 'cie10' then 'del diagnóstico' else 'de la operación' end;
  v_como text := case p_catalogo when 'cie10' then 'lado, grado, nivel o clasificación'
                                 else 'técnica, niveles o lado' end;
  v text := regexp_replace(btrim(coalesce(p_texto, '')), '\s+', ' ', 'g');
begin
  if v = '' then
    raise exception 'Falta el complemento %: escríbelo como lo dices tú (%); es lo que verán todos', v_que, v_como
      using errcode = '22023', hint = coalesce(p_hint, 'complemento');
  end if;
  if length(v) < 3 then
    raise exception 'El complemento % es muy corto: escribe al menos 3 letras (%)', v_que, v_como
      using errcode = '22023', hint = coalesce(p_hint, 'complemento');
  end if;
  if length(v) > 300 then
    raise exception 'El complemento % es muy largo: 300 letras como máximo', v_que
      using errcode = '22023', hint = coalesce(p_hint, 'complemento');
  end if;
  if app.complemento_limpio(v, case p_catalogo
       when 'cie10' then array(select x from public.cat_diagnosticos d, unnest(array[d.descripcion, d.descripcion_oficial]) x
                                where d.cie10 = p_codigo)
       else array[app.nombre_oficial_cie9(p_codigo)] end) is null then
    raise exception 'El complemento % no puede ser solo el nombre del código: escríbelo con tus palabras (%)', v_que, v_como
      using errcode = '22023', hint = coalesce(p_hint, 'complemento');
  end if;
end $$;

comment on function app.exigir_complemento(text, text, text, text) is
  'Rechaza (22023, mensaje en español) el complemento vacío o igual al nombre oficial de su código '
  '(p_catalogo cie10 o cie9). Común: la usan las escrituras de Quirófano (1136) y puede usarla Piso.';

revoke all on function app.exigir_complemento(text, text, text, text) from public, anon;
grant execute on function app.exigir_complemento(text, text, text, text) to authenticated;

create or replace function app.colegiada_cirugia_capturada(p jsonb)
returns jsonb
language plpgsql
stable
set search_path = pg_catalog, public, pg_temp
as $$
declare
  d jsonb := app.colegiada_cirugia_corta(p);
begin
  -- Lo que NO se captura (aprobar una solicitud ya hecha, solicitar con una pendiente ya anotada)
  -- lo marca su función con app.complemento_heredado = 'si' (solo dentro de esa llamada; ningún
  -- cliente puede fijarlo: set_config no está expuesto).
  if coalesce(current_setting('app.complemento_heredado', true), '') <> 'si' then
    perform app.exigir_complemento(d ->> 'diagnostico', 'cie10', d ->> 'diagnostico_cie10', 'diagnostico');
    perform app.exigir_complemento(d ->> 'procedimiento', 'cie9', d ->> 'procedimiento_cie9', 'procedimiento');
  end if;
  return d;
end $$;

comment on function app.colegiada_cirugia_capturada(jsonb) is
  'Formulario corto de la colegiada cuando CAPTURA (cargar, anotar, editar, solicitar con paciente '
  'nuevo): app.colegiada_cirugia_corta + complemento obligatorio (1136).';

revoke all on function app.colegiada_cirugia_capturada(jsonb) from public, anon, authenticated, service_role;

-- El disparador de 1134 compara solo con los nombres OFICIALES: un complemento igual al nombre
-- común de la lista del servicio («Artroplastia total de rodilla») es un complemento de verdad (la
-- lista ya no se muestra en ningún lado). Sigue como red de seguridad; las funciones de arriba
-- rechazan antes.
create or replace function app.complemento_aparte() returns trigger
language plpgsql
set search_path = pg_catalog, public, pg_temp
as $$
begin
  new.diagnostico_texto := app.complemento_limpio(new.diagnostico_texto, array(
    select x from public.cat_diagnosticos d, unnest(array[d.descripcion, d.descripcion_oficial]) x
     where d.cie10 = new.diagnostico_cie10));
  if tg_table_name = 'cirugias' then
    -- Sin funciones auxiliares: corre con el rol de quien escribe (también service_role).
    new.procedimiento_planeado_texto := app.complemento_limpio(new.procedimiento_planeado_texto, array(
      select x.descripcion from public.cat_cie9 x where x.codigo = new.procedimiento_planeado_cie9));
    new.procedimiento_realizado_texto := app.complemento_limpio(new.procedimiento_realizado_texto, array(
      select x.descripcion from public.cat_cie9 x where x.codigo = new.procedimiento_realizado_cie9));
  else
    new.procedimiento_texto := app.complemento_limpio(new.procedimiento_texto, array(
      select x.descripcion from public.cat_cie9 x where x.codigo = new.procedimiento_cie9));
  end if;
  return new;
end $$;

-- ── app.fn_solicitar_externa ──
CREATE OR REPLACE FUNCTION app.fn_solicitar_externa(p_paciente jsonb, p_cirugia jsonb, p_protocolo jsonb, p_incapacidad jsonb, p_material jsonb, p_clave uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.exigir_captura();
  v_unidad uuid := app.unidad_id();
  v_yo uuid;
  v_hoy date;
  v_cfg record;
  v_nss text;
  v_agregado text;
  v_nombre text;
  v_edad integer;
  v_cie10 text;
  v_dx_texto text;
  v_cie9 text;
  v_op_texto text;
  v_proc uuid;
  v_prioritaria boolean;
  v_ruta text;
  v_paquetes integer;
  v_tipo_sangre text;
  v_tiene_inc boolean;
  v_tipo_inc public.tipo_incapacidad;
  v_inicio_inc date;
  v_requiere boolean;
  v_material text;
  v_fechas date[] := array[null, null, null]::date[];
  v_faltas text[] := '{}';
  v_punto record;
  v_ok boolean;
  v_fecha date;
  v_vence date;
  v_paciente uuid;
  v_cirugia uuid;
  v_id uuid;
begin
  if p_clave is null then
    raise exception 'Falta la clave del envío' using errcode = '22023';
  end if;
  v_yo := app.externa_solicitante(v_servicio);
  perform pg_advisory_xact_lock(hashtextextended('fn_solicitar_externa:' || v_servicio || ':' || p_clave, 0));
  select s.id into v_id from public.solicitudes_externa s
   where s.servicio_id = v_servicio and s.clave_idempotencia = p_clave;
  if v_id is not null then
    return v_id;
  end if;

  v_hoy := app.hoy_de_la_unidad(v_unidad);
  select * into v_cfg from app.config_externa(v_servicio);

  -- Paciente: NSS y agregado obligatorios, nombre y edad.
  if nullif(btrim(coalesce(p_paciente ->> 'nss', '')), '') is null then
    raise exception 'Falta el NSS' using errcode = '22023';
  end if;
  v_nss := app.nss_canonico(p_paciente ->> 'nss');
  if v_nss is null then
    raise exception 'El NSS no es válido: 10 dígitos, o 11 con el dígito verificador correcto' using errcode = '22023';
  end if;
  v_agregado := app.normalizar_agregado(p_paciente ->> 'agregado');
  if v_agregado is null then
    raise exception 'Falta el agregado' using errcode = '22023';
  end if;
  if not app.agregado_valido(v_agregado) then
    raise exception 'El agregado no es válido: 8 caracteres, como 1M1985OR' using errcode = '22023';
  end if;
  if app.agregado_anio(v_agregado) > extract(year from v_hoy) then
    raise exception 'El año de nacimiento del agregado no es posible' using errcode = '22023';
  end if;
  v_nombre := regexp_replace(btrim(coalesce(p_paciente ->> 'nombre', '')), '\s+', ' ', 'g');
  if length(v_nombre) < 3 then
    raise exception 'Falta el nombre del paciente' using errcode = '22023';
  end if;
  if length(v_nombre) > 120 then
    raise exception 'El nombre es demasiado largo' using errcode = '22023';
  end if;
  if coalesce(p_paciente ->> 'edad', '') !~ '^[0-9]{1,3}$' or (p_paciente ->> 'edad')::integer > 120 then
    raise exception 'Falta la edad (de 0 a 120 años)' using errcode = '22023';
  end if;
  v_edad := (p_paciente ->> 'edad')::integer;

  -- Diagnóstico (CIE-10) y operación (CIE-9): se elige el código y luego se escribe el texto.
  v_cie10 := app.normalizar_cie10(p_cirugia ->> 'diagnostico_cie10');
  if v_cie10 is null or not exists (select from public.cat_diagnosticos d where d.cie10 = v_cie10) then
    raise exception 'Falta el diagnóstico: búscalo y elígelo del catálogo' using errcode = '22023';
  end if;
  v_dx_texto := nullif(regexp_replace(btrim(coalesce(p_cirugia ->> 'diagnostico_texto', '')), '\s+', ' ', 'g'), '');
  if length(v_dx_texto) > 500 then
    raise exception 'El diagnóstico es demasiado largo (500 letras)' using errcode = '22023';
  end if;
  v_cie9 := app.normalizar_cie9(p_cirugia ->> 'procedimiento_cie9');
  if v_cie9 is null or not exists (select from public.cat_cie9 c where c.codigo = v_cie9) then
    raise exception 'Falta la operación planeada: búscala y elígela del catálogo' using errcode = '22023';
  end if;
  v_op_texto := nullif(regexp_replace(btrim(coalesce(p_cirugia ->> 'procedimiento_texto', '')), '\s+', ' ', 'g'), '');
  if length(v_op_texto) > 300 then
    raise exception 'La operación es demasiado larga (300 letras)' using errcode = '22023';
  end if;
  -- 1136: el complemento es obligatorio (es lo que verán todos en el tablero y en la hoja).
  perform app.exigir_complemento(v_dx_texto, 'cie10', v_cie10, 'diagnostico');
  perform app.exigir_complemento(v_op_texto, 'cie9', v_cie9, 'procedimiento');
  if nullif(p_cirugia ->> 'procedimiento_id', '') is not null then
    -- Solo uno del servicio de la sesión con ese mismo código; si no, se ignora.
    select cp.id into v_proc from public.cat_procedimientos cp
     where cp.id = (case when (p_cirugia ->> 'procedimiento_id') ~ '^[0-9a-fA-F-]{36}$'
                         then (p_cirugia ->> 'procedimiento_id')::uuid end)
       and cp.servicio_id = v_servicio and app.normalizar_cie9(cp.cie9mc) = v_cie9;
  end if;

  if jsonb_typeof(p_cirugia -> 'prioritaria') is distinct from 'boolean' then
    raise exception 'Falta la prioridad: prioritario o puede esperar' using errcode = '22023';
  end if;
  v_prioritaria := (p_cirugia ->> 'prioritaria')::boolean;
  v_ruta := p_cirugia ->> 'ruta';
  if v_ruta is null or v_ruta not in ('ambulatoria', 'con_ingreso') then
    raise exception 'Falta la ruta: ambulatoria o con ingreso' using errcode = '22023';
  end if;
  if nullif(p_cirugia ->> 'sangre_paquetes', '') is not null then
    if (p_cirugia ->> 'sangre_paquetes') !~ '^[0-9]{1,2}$' or (p_cirugia ->> 'sangre_paquetes')::integer not between 1 and 10 then
      raise exception 'Los paquetes de sangre van de 1 a 10' using errcode = '22023';
    end if;
    v_paquetes := (p_cirugia ->> 'sangre_paquetes')::integer;
    v_tipo_sangre := p_cirugia ->> 'sangre_tipo';
    if v_tipo_sangre is null or v_tipo_sangre not in ('O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'sin_tipificar') then
      raise exception 'Falta el tipo de sangre (si no se sabe, «Sin tipificar»)' using errcode = '22023';
    end if;
  end if;

  -- Material: sí o no; si sí, qué (el pedido completo con sistemas llega en la etapa 5).
  if jsonb_typeof(p_material -> 'requiere') is distinct from 'boolean' then
    raise exception 'Falta decir si requiere material de osteosíntesis' using errcode = '22023';
  end if;
  v_requiere := (p_material ->> 'requiere')::boolean;
  if v_requiere then
    v_material := nullif(regexp_replace(btrim(coalesce(p_material ->> 'texto', '')), '\s+', ' ', 'g'), '');
    if v_material is null then
      raise exception 'Falta qué material de osteosíntesis' using errcode = '22023';
    end if;
    if length(v_material) > 200 then
      raise exception 'El material es demasiado largo (200 letras)' using errcode = '22023';
    end if;
  end if;

  -- Incapacidad: sí o no; si sí, tipo y fecha de inicio. «Prolongada» la calcula la app.
  if jsonb_typeof(p_incapacidad -> 'tiene') is distinct from 'boolean' then
    raise exception 'Falta decir si tiene incapacidad' using errcode = '22023';
  end if;
  v_tiene_inc := (p_incapacidad ->> 'tiene')::boolean;
  if v_tiene_inc then
    if coalesce(p_incapacidad ->> 'tipo', '') not in ('riesgo_trabajo', 'enfermedad_general') then
      raise exception 'Falta el tipo de incapacidad: riesgo de trabajo o enfermedad general' using errcode = '22023';
    end if;
    v_tipo_inc := (p_incapacidad ->> 'tipo')::public.tipo_incapacidad;
    if coalesce(p_incapacidad ->> 'inicio', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
      raise exception 'Falta la fecha de inicio de la incapacidad' using errcode = '22023';
    end if;
    begin
      v_inicio_inc := (p_incapacidad ->> 'inicio')::date;
    exception when others then
      raise exception 'La fecha de inicio de la incapacidad no es válida' using errcode = '22023';
    end;
    if v_inicio_inc > v_hoy then
      raise exception 'La fecha de inicio de la incapacidad no puede ser después de hoy' using errcode = '22023';
    end if;
    if v_inicio_inc < date '2000-01-01' then
      raise exception 'La fecha de inicio de la incapacidad no es válida' using errcode = '22023';
    end if;
  end if;

  -- Protocolo: los tres puntos con palomita y fecha, y vigentes hoy. Todo lo que falte, junto.
  for v_punto in
    select * from (values (1, 'laboratorios', 'Laboratorios', v_cfg.laboratorios),
                          (2, 'vpo', 'Valoración preoperatoria', v_cfg.vpo),
                          (3, 'vpa', 'Valoración preanestésica', v_cfg.vpa)) x (n, k, nombre, meses)
     order by n
  loop
    v_ok := coalesce(jsonb_typeof(p_protocolo #> array[v_punto.k, 'ok']) = 'boolean'
                     and (p_protocolo #>> array[v_punto.k, 'ok'])::boolean, false);
    v_fecha := null;
    if coalesce(p_protocolo #>> array[v_punto.k, 'fecha'], '') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
      begin
        v_fecha := (p_protocolo #>> array[v_punto.k, 'fecha'])::date;
      exception when others then
        v_fecha := null;
      end;
    end if;
    if not v_ok and v_fecha is null then
      v_faltas := v_faltas || (v_punto.nombre || ': palomita y fecha');
    elsif not v_ok then
      v_faltas := v_faltas || (v_punto.nombre || ': falta la palomita');
    elsif v_fecha is null then
      v_faltas := v_faltas || (v_punto.nombre || ': falta la fecha');
    elsif v_fecha > v_hoy then
      v_faltas := v_faltas || (v_punto.nombre || ': la fecha no puede ser después de hoy');
    elsif v_fecha < date '2000-01-01' then
      v_faltas := v_faltas || (v_punto.nombre || ': la fecha no es válida');
    else
      v_vence := app.vence_protocolo(v_fecha, v_punto.meses);
      if v_vence <= v_hoy then
        v_faltas := v_faltas || (v_punto.nombre || ': venció el ' || app.fecha_en_llano(v_vence)
                                 || '; hace falta una nueva');
      end if;
    end if;
    v_fechas[v_punto.n] := v_fecha;
  end loop;
  if cardinality(v_faltas) > 0 then
    raise exception 'Todavía no se puede enviar. %', array_to_string(v_faltas, '. ') || '.'
      using errcode = '22023', hint = 'protocolo';
  end if;

  -- Paciente de la unidad por NSS + agregado (nunca de otra unidad); si no existe, se crea.
  insert into public.pacientes as p (unidad_id, servicio_id, nss, agregado, nombre_completo, sexo, provisional)
  values (v_unidad, v_servicio, v_nss, v_agregado, v_nombre, app.agregado_sexo(v_agregado), false)
  on conflict (unidad_id, nss, (coalesce(agregado, '')))
    where nss is not null and fusionado_en_id is null
    do nothing
  returning p.id into v_paciente;
  if v_paciente is null then
    select p.id into v_paciente from public.pacientes p
     where p.unidad_id = v_unidad and p.nss = v_nss and p.agregado = v_agregado and p.fusionado_en_id is null
       for update;
  end if;
  if v_paciente is null then
    raise exception 'No se pudo registrar al paciente' using errcode = 'P0001';
  end if;
  if exists (select from public.estancias e
              where e.paciente_id = v_paciente and e.servicio_id = v_servicio and e.egreso_en is null
                and e.invalidada_en is null) then
    raise exception 'Este paciente está internado en el servicio: su cirugía va por la cola de piso'
      using errcode = 'P0001';
  end if;
  if exists (select from public.cirugias c
              where c.paciente_id = v_paciente and c.servicio_id = v_servicio and c.origen = 'externa'
                and c.estado in ('en_cola', 'programada', 'suspendida')) then
    raise exception 'Este paciente ya está en la cola de consulta externa del servicio' using errcode = 'P0001';
  end if;

  insert into public.cirugias
    (unidad_id, servicio_id, paciente_id, origen, solicitante_id, diagnostico_cie10, diagnostico_texto,
     procedimiento_planeado_id, procedimiento_planeado_cie9, procedimiento_planeado_texto, requiere_material,
     prioridad_solicitada, modalidad, sangre_paquetes, sangre_tipo, estado)
  values
    (v_unidad, v_servicio, v_paciente, 'externa', v_yo, v_cie10, v_dx_texto, v_proc, v_cie9, v_op_texto,
     v_requiere, v_prioritaria,
     case v_ruta when 'ambulatoria' then 'ambulatoria' else 'hospitalizacion' end::public.modalidad_cirugia,
     v_paquetes, v_tipo_sangre, 'en_cola')
  returning id into v_cirugia;

  if v_tiene_inc then
    insert into public.incapacidades (unidad_id, servicio_id, paciente_id, cirugia_id, tipo, inicio, capturada_por)
    values (v_unidad, v_servicio, v_paciente, v_cirugia, v_tipo_inc, v_inicio_inc, v_yo);
  end if;

  if v_requiere then
    insert into public.solicitudes_material (unidad_id, servicio_id, origen, cirugia_id, nombre, estado, solicitada_por)
    values (v_unidad, v_servicio, 'externa', v_cirugia, v_material, 'solicitado', v_yo);
  end if;

  insert into public.solicitudes_externa
    (unidad_id, servicio_id, cirugia_id, edad, labs_fecha, vpo_fecha, vpa_fecha, declarado_por, enviada_el,
     clave_idempotencia)
  values (v_unidad, v_servicio, v_cirugia, v_edad, v_fechas[1], v_fechas[2], v_fechas[3], v_yo, v_hoy, p_clave)
  returning id into v_id;
  return v_id;
end $function$;

-- ── app.fn_solicitar_urgencia ──
CREATE OR REPLACE FUNCTION app.fn_solicitar_urgencia(p_paciente jsonb, p_datos jsonb, p_clave uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.exigir_captura();
  v_unidad uuid := app.unidad_id();
  v_yo uuid;
  v_ahora timestamptz := now();
  v_entrada timestamptz;
  v_guardia date;
  v_dia date;
  v_folio text;
  v_n integer;
  e public.estancias;
  v_paciente uuid;
  v_nombre text;
  v_edad integer;
  v_sexo public.sexo_paciente;
  v_nss text;
  v_agregado text;
  v_cie10 text;
  v_dx_texto text;
  v_cie9 text;
  v_op_texto text;
  v_motivo text;
  v_motivo_texto text;
  v_cirujano uuid;
  v_paquetes integer;
  v_tipo_sangre text;
  v_requiere boolean := false;
  v_material text;
  v_cirugia uuid;
begin
  if p_clave is null then
    raise exception 'Falta la clave del envío' using errcode = '22023';
  end if;
  v_yo := app.urgencia_solicitante(v_servicio);
  perform pg_advisory_xact_lock(hashtextextended('fn_solicitar_urgencia:' || v_servicio || ':' || p_clave, 0));
  select u.cirugia_id into v_cirugia from public.cirugia_urgencias u
   where u.servicio_id = v_servicio and u.clave_idempotencia = p_clave;
  if v_cirugia is not null then
    return v_cirugia;
  end if;
  p_paciente := coalesce(p_paciente, '{}'::jsonb);
  p_datos := coalesce(p_datos, '{}'::jsonb);

  -- Hora de entrada: ahora, o la que se diga (registro tardío de hasta 3 días; nunca futura).
  if nullif(p_datos ->> 'entrada_en', '') is null and nullif(p_datos ->> 'entrada_local', '') is null then
    v_entrada := v_ahora;
  else
    begin
      -- `entrada_local`: hora de pared en la zona de la unidad («2026-12-10T03:40»), como la escribe
      -- la pantalla; `entrada_en`: un instante con zona.
      v_entrada := coalesce((nullif(p_datos ->> 'entrada_en', ''))::timestamptz,
                            (p_datos ->> 'entrada_local')::timestamp at time zone app.zona_horaria_unidad(v_unidad));
    exception when others then
      raise exception 'La hora de entrada no es válida' using errcode = '22023';
    end;
    if v_entrada > v_ahora + interval '5 minutes' then
      raise exception 'La hora de entrada no puede ser después de ahora' using errcode = '22023';
    end if;
    if v_entrada < v_ahora - interval '72 hours' then
      raise exception 'La hora de entrada es de hace más de 3 días' using errcode = '22023';
    end if;
  end if;
  v_guardia := app.guardia_de_la_unidad(v_unidad, v_entrada);

  -- Diagnóstico (CIE-10) y cirugía (CIE-9): se elige el código y se escribe el texto.
  v_cie10 := app.normalizar_cie10(p_datos ->> 'diagnostico_cie10');
  if v_cie10 is null or not exists (select from public.cat_diagnosticos d where d.cie10 = v_cie10) then
    raise exception 'Falta el diagnóstico: búscalo y elígelo del catálogo' using errcode = '22023';
  end if;
  v_dx_texto := nullif(regexp_replace(btrim(coalesce(p_datos ->> 'diagnostico_texto', '')), '\s+', ' ', 'g'), '');
  if length(v_dx_texto) > 500 then
    raise exception 'El diagnóstico es demasiado largo (500 letras)' using errcode = '22023';
  end if;
  v_cie9 := app.normalizar_cie9(p_datos ->> 'procedimiento_cie9');
  if v_cie9 is null or not exists (select from public.cat_cie9 c where c.codigo = v_cie9) then
    raise exception 'Falta la cirugía: búscala y elígela del catálogo' using errcode = '22023';
  end if;
  v_op_texto := nullif(regexp_replace(btrim(coalesce(p_datos ->> 'procedimiento_texto', '')), '\s+', ' ', 'g'), '');
  if length(v_op_texto) > 300 then
    raise exception 'La cirugía es demasiado larga (300 letras)' using errcode = '22023';
  end if;
  -- 1136: el complemento es obligatorio (es lo que verán todos en el tablero y en la hoja).
  perform app.exigir_complemento(v_dx_texto, 'cie10', v_cie10, 'diagnostico');
  perform app.exigir_complemento(v_op_texto, 'cie9', v_cie9, 'procedimiento');

  -- Motivo.
  v_motivo := p_datos ->> 'motivo';
  if v_motivo is null or v_motivo not in ('fractura_expuesta', 'sindrome_compartimental', 'infeccion',
                                          'lesion_vascular', 'luxacion_irreductible', 'otro') then
    raise exception 'Falta el motivo de la urgencia' using errcode = '22023';
  end if;
  if v_motivo = 'otro' then
    v_motivo_texto := nullif(regexp_replace(btrim(coalesce(p_datos ->> 'motivo_texto', '')), '\s+', ' ', 'g'), '');
    if v_motivo_texto is null or length(v_motivo_texto) < 3 then
      raise exception 'Escribe cuál es el motivo de la urgencia' using errcode = '22023';
    end if;
    if length(v_motivo_texto) > 120 then
      raise exception 'El motivo es demasiado largo (120 letras)' using errcode = '22023';
    end if;
  end if;

  -- Cirujano: médico de base o jefe activo del servicio.
  if coalesce(p_datos ->> 'cirujano_id', '') !~ '^[0-9a-fA-F-]{36}$' then
    raise exception 'Falta el cirujano' using errcode = '22023';
  end if;
  select p.id into v_cirujano from public.personal p
   where p.id = (p_datos ->> 'cirujano_id')::uuid and p.servicio_id = v_servicio and p.activo
     and p.tipo in ('jefe', 'medico_base');
  if v_cirujano is null then
    raise exception 'El cirujano debe ser médico activo del servicio' using errcode = '22023';
  end if;

  -- Sangre: 0 a 10 paquetes; con paquetes, el tipo (o «sin tipificar»).
  if nullif(p_datos ->> 'sangre_paquetes', '') is not null then
    if (p_datos ->> 'sangre_paquetes') !~ '^[0-9]{1,2}$' or (p_datos ->> 'sangre_paquetes')::integer > 10 then
      raise exception 'Los paquetes de sangre van de 0 a 10' using errcode = '22023';
    end if;
    v_paquetes := nullif((p_datos ->> 'sangre_paquetes')::integer, 0);
  end if;
  if v_paquetes is not null then
    v_tipo_sangre := p_datos ->> 'sangre_tipo';
    if v_tipo_sangre is null or v_tipo_sangre not in ('O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'sin_tipificar') then
      raise exception 'Falta el tipo de sangre (si no se sabe, «Sin tipificar»)' using errcode = '22023';
    end if;
  end if;

  -- Material: si aplica, qué.
  if jsonb_typeof(p_datos #> '{material,requiere}') = 'boolean' then
    v_requiere := (p_datos #>> '{material,requiere}')::boolean;
  end if;
  if v_requiere then
    v_material := nullif(regexp_replace(btrim(coalesce(p_datos #>> '{material,texto}', '')), '\s+', ' ', 'g'), '');
    if v_material is null then
      raise exception 'Falta qué material de osteosíntesis' using errcode = '22023';
    end if;
    if length(v_material) > 200 then
      raise exception 'El material es demasiado largo (200 letras)' using errcode = '22023';
    end if;
  end if;

  -- Paciente.
  if nullif(p_paciente ->> 'estancia_id', '') is not null then
    -- Del censo del servicio (nunca de otro servicio ni de la vecina).
    if (p_paciente ->> 'estancia_id') !~ '^[0-9a-fA-F-]{36}$' then
      raise exception 'Paciente no encontrado en el censo' using errcode = 'P0002';
    end if;
    select * into e from public.estancias x
     where x.id = (p_paciente ->> 'estancia_id')::uuid and x.servicio_id = v_servicio and x.unidad_id = v_unidad
       and x.egreso_en is null and x.invalidada_en is null
       for update;
    if e.id is null then
      raise exception 'Paciente no encontrado en el censo' using errcode = 'P0002';
    end if;
    v_paciente := e.paciente_id;
    v_edad := e.edad_al_ingreso;
  else
    v_nombre := regexp_replace(btrim(coalesce(p_paciente ->> 'nombre', '')), '\s+', ' ', 'g');
    if length(v_nombre) < 3 then
      raise exception 'Falta el nombre del paciente' using errcode = '22023';
    end if;
    if length(v_nombre) > 120 then
      raise exception 'El nombre es demasiado largo' using errcode = '22023';
    end if;
    if nullif(p_paciente ->> 'edad', '') is not null then
      if (p_paciente ->> 'edad') !~ '^[0-9]{1,3}$' or (p_paciente ->> 'edad')::integer > 120 then
        raise exception 'La edad va de 0 a 120 años' using errcode = '22023';
      end if;
      v_edad := (p_paciente ->> 'edad')::integer;
    end if;
    if nullif(p_paciente ->> 'sexo', '') is not null then
      if p_paciente ->> 'sexo' not in ('F', 'M') then
        raise exception 'El sexo no es válido' using errcode = '22023';
      end if;
      v_sexo := (p_paciente ->> 'sexo')::public.sexo_paciente;
    end if;
    if nullif(btrim(coalesce(p_paciente ->> 'nss', '')), '') is not null then
      v_nss := app.nss_canonico(p_paciente ->> 'nss');
      if v_nss is null then
        raise exception 'El NSS no es válido: 10 dígitos, o 11 con el dígito verificador correcto' using errcode = '22023';
      end if;
      v_agregado := app.normalizar_agregado(p_paciente ->> 'agregado');
      if v_agregado is not null and not app.agregado_valido(v_agregado) then
        raise exception 'El agregado no es válido: 8 caracteres, como 1M1985OR' using errcode = '22023';
      end if;
    elsif nullif(btrim(coalesce(p_paciente ->> 'agregado', '')), '') is not null then
      raise exception 'El agregado requiere NSS' using errcode = '22023';
    end if;

    if v_nss is not null then
      -- Por NSS + agregado, dentro de la unidad (la vecina nunca se encuentra).
      select p.id into v_paciente from public.pacientes p
       where p.unidad_id = v_unidad and p.nss = v_nss and coalesce(p.agregado, '') = coalesce(v_agregado, '')
         and p.fusionado_en_id is null
         for update;
      if v_paciente is null then
        insert into public.pacientes (unidad_id, servicio_id, nss, agregado, nombre_completo, sexo, provisional)
        values (v_unidad, v_servicio, v_nss, v_agregado, v_nombre,
                coalesce(v_sexo, app.agregado_sexo(v_agregado)), v_agregado is null)
        returning id into v_paciente;
      end if;
      -- Si está internado en el servicio, la urgencia es de esa estancia.
      select * into e from public.estancias x
       where x.paciente_id = v_paciente and x.servicio_id = v_servicio and x.egreso_en is null
         and x.invalidada_en is null
         for update;
      if e.id is not null then
        v_edad := coalesce(v_edad, e.edad_al_ingreso);
      end if;
    else
      -- Sin NSS por ahora: paciente provisional (se completa después).
      insert into public.pacientes (unidad_id, servicio_id, nombre_completo, sexo, provisional)
      values (v_unidad, v_servicio, v_nombre, v_sexo, true)
      returning id into v_paciente;
    end if;
  end if;
  if exists (select from public.cirugias c join public.cirugia_urgencias u on u.cirugia_id = c.id
              where c.paciente_id = v_paciente and c.servicio_id = v_servicio and c.estado = 'programada') then
    raise exception 'Este paciente ya tiene una urgencia sin cerrar en el servicio' using errcode = 'P0001';
  end if;

  insert into public.cirugias
    (unidad_id, servicio_id, paciente_id, estancia_id, origen, solicitada_en, solicitante_id, diagnostico_cie10,
     diagnostico_texto, procedimiento_planeado_cie9, procedimiento_planeado_texto, requiere_material,
     prioridad_solicitada, cirujano_id, sangre_paquetes, sangre_tipo, estado)
  values
    (v_unidad, v_servicio, v_paciente, e.id, 'urgencia', v_entrada, v_yo, v_cie10, v_dx_texto, v_cie9, v_op_texto,
     v_requiere, true, v_cirujano, v_paquetes, v_tipo_sangre, 'programada')
  returning id into v_cirugia;

  if v_requiere then
    insert into public.solicitudes_material
      (unidad_id, servicio_id, origen, cirugia_id, estancia_id, nombre, estado, solicitada_por)
    values (v_unidad, v_servicio, 'urgencia', v_cirugia, e.id, v_material, 'solicitado', v_yo);
  end if;

  -- Folio: consecutivo del servicio en el día (de la unidad) en que entró.
  v_dia := app.fecha_local(v_entrada, app.zona_horaria_unidad(v_unidad));
  perform pg_advisory_xact_lock(hashtextextended('folio_urgencia:' || v_servicio || ':' || v_dia, 0));
  select count(*) + 1 into v_n from public.cirugia_urgencias u
   where u.servicio_id = v_servicio and u.folio_texto like 'UR-' || to_char(v_dia, 'YYMMDD') || '-%';
  v_folio := 'UR-' || to_char(v_dia, 'YYMMDD') || '-' || lpad(v_n::text, 2, '0');

  insert into public.cirugia_urgencias
    (unidad_id, servicio_id, cirugia_id, motivo, motivo_texto, edad, entrada_en, guardia, solicitada_por,
     solicitada_en, folio_texto, clave_idempotencia)
  values
    (v_unidad, v_servicio, v_cirugia, v_motivo, v_motivo_texto, v_edad, v_entrada, v_guardia, v_yo,
     v_ahora, v_folio, p_clave);
  return v_cirugia;
end $function$;

-- ── app.fn_cerrar_cirugia (lo realizado, si no fue la planeada) ──
CREATE OR REPLACE FUNCTION app.fn_cerrar_cirugia(p_cirugia uuid, p_datos jsonb, p_via text DEFAULT 'mano'::text, p_clave uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.exigir_captura();
  v_quien uuid := app.personal_actual();
  v_unidad uuid := app.unidad_id();
  c public.cirugias;
  p public.programaciones_quirofano;
  e public.estancias;
  d jsonb := coalesce(p_datos, '{}'::jsonb);
  v_planeada boolean;
  v_cie9 text;
  v_texto text;
  v_comp boolean;
  v_comp_texto text;
  v_sangrado integer;
  v_entrada timestamptz;
  v_salida timestamptz;
  v_cirujano uuid;
  v_mayor boolean;
  v_herida public.tipo_herida;
  v_tope timestamptz;
  v_tardio boolean;
  v_mat jsonb;
  r jsonb;
  n integer := 0;
  v_hb boolean := false;
  v_rx boolean;
  -- 0964: cómo sale el internado.
  v_sale public.salida_operado;
  v_razon text;
  v_razon_texto text;
  v_motivo_salida text;
begin
  if p_clave is not null then
    select * into c from public.cirugias x where x.servicio_id = v_servicio and x.cierre_clave = p_clave;
    if c.id is not null then
      return jsonb_build_object('cirugia_id', c.id, 'estado', c.estado, 'repetido', true,
                                'tardio', coalesce(c.cierre_tardio, false));
    end if;
  end if;
  if p_via is null or p_via not in ('qr', 'mano') then
    raise exception 'Vía de cierre no válida' using errcode = '22023';
  end if;
  if jsonb_typeof(d) <> 'object' then
    raise exception 'Datos del cierre no válidos' using errcode = '22023';
  end if;
  c := app.cirugia_para_cerrar(p_cirugia, v_servicio);
  p := app.programacion_viva_de(c);
  if p.id is not null and p.fecha > app.hoy_de_la_unidad(v_unidad) then
    raise exception 'Todavía no es el día de esta cirugía' using errcode = 'P0001', hint = 'futura';
  end if;

  -- ¿Fue la planeada? Si no, cuál se hizo (buscador CIE-9).
  if jsonb_typeof(d -> 'fue_la_planeada') <> 'boolean' then
    raise exception 'Falta decir si fue la cirugía planeada' using errcode = '22023', hint = 'planeada';
  end if;
  v_planeada := (d ->> 'fue_la_planeada')::boolean;
  if not v_planeada then
    v_cie9 := nullif(btrim(coalesce(d ->> 'procedimiento_cie9', '')), '');
    v_texto := left(nullif(btrim(coalesce(d ->> 'procedimiento_texto', '')), ''), 300);
    if v_cie9 is not null and not exists (select from public.cat_cie9 x where x.codigo = v_cie9) then
      raise exception 'Esa clave CIE-9 no está en el catálogo' using errcode = '22023', hint = 'planeada';
    end if;
    -- 1135: el código es obligatorio (es lo que cuenta en la estadística). 1136: el complemento
    -- también (es lo que se ve).
    if v_cie9 is null then
      raise exception 'Falta buscar la cirugía que se hizo' using errcode = '22023', hint = 'planeada';
    end if;
    perform app.exigir_complemento(v_texto, 'cie9', v_cie9, 'planeada');
  end if;
  -- Complicaciones.
  if jsonb_typeof(d -> 'complicaciones') <> 'boolean' then
    raise exception 'Falta decir si hubo complicaciones' using errcode = '22023', hint = 'complicaciones';
  end if;
  v_comp := (d ->> 'complicaciones')::boolean;
  v_comp_texto := left(nullif(btrim(coalesce(d ->> 'complicaciones_texto', '')), ''), 300);
  if v_comp and v_comp_texto is null then
    raise exception 'Escribe cuál complicación' using errcode = '22023', hint = 'complicaciones';
  end if;
  if not v_comp then
    v_comp_texto := null;
  end if;
  -- Sangrado.
  if jsonb_typeof(d -> 'sangrado_ml') <> 'number' or (d ->> 'sangrado_ml')::numeric <> floor((d ->> 'sangrado_ml')::numeric)
     or (d ->> 'sangrado_ml')::numeric not between 0 and 20000 then
    raise exception 'Falta el sangrado (en mililitros)' using errcode = '22023', hint = 'sangrado';
  end if;
  v_sangrado := (d ->> 'sangrado_ml')::integer;
  -- Horas reales de entrada y salida (nunca se inventan).
  begin
    v_entrada := (d ->> 'entrada')::timestamptz;
    v_salida := (d ->> 'salida')::timestamptz;
  exception when others then
    raise exception 'Revisa las horas de entrada y salida' using errcode = '22023', hint = 'horas';
  end;
  if v_entrada is null or v_salida is null then
    raise exception 'Faltan las horas de entrada y salida' using errcode = '22023', hint = 'horas';
  end if;
  if v_salida <= v_entrada then
    raise exception 'La salida debe ser después de la entrada' using errcode = '22023', hint = 'horas';
  end if;
  if v_salida - v_entrada > interval '16 hours' then
    raise exception 'Revisa las horas: más de 16 horas en quirófano' using errcode = '22023', hint = 'horas';
  end if;
  if v_salida > now() + interval '10 minutes' then
    raise exception 'La salida todavía no llega: revisa la hora' using errcode = '22023', hint = 'horas';
  end if;
  -- Quién operó (del servicio; de fábrica, el programado).
  v_cirujano := coalesce(nullif(d ->> 'cirujano_id', '')::uuid, c.cirujano_id);
  if v_cirujano is not null and not exists (select from public.personal x
                                             where x.id = v_cirujano and x.servicio_id = v_servicio and x.activo) then
    raise exception 'Ese cirujano no es del servicio' using errcode = '22023';
  end if;
  -- Cirugía mayor.
  if jsonb_typeof(d -> 'mayor') <> 'boolean' then
    raise exception 'Falta decir si fue cirugía mayor' using errcode = '22023', hint = 'mayor';
  end if;
  v_mayor := (d ->> 'mayor')::boolean;
  -- Tipo de herida: SIEMPRE lo elige el médico (Ángel, 10-dic: nunca precargado).
  if coalesce(d ->> 'herida', '') not in ('limpia', 'limpia_contaminada', 'contaminada', 'sucia_infectada') then
    raise exception 'Falta elegir el tipo de herida' using errcode = '22023', hint = 'herida';
  end if;
  v_herida := (d ->> 'herida')::public.tipo_herida;
  -- Material usado: con material pedido, al menos un renglón palomeado.
  v_mat := coalesce(d -> 'material', '[]'::jsonb);
  if jsonb_typeof(v_mat) <> 'array' or jsonb_array_length(v_mat) > 60 then
    raise exception 'Revisa el material usado' using errcode = '22023', hint = 'material';
  end if;
  for r in select x from jsonb_array_elements(v_mat) x loop
    if jsonb_typeof(r) <> 'object' or length(btrim(coalesce(r ->> 'descripcion', ''))) not between 1 and 200
       or jsonb_typeof(r -> 'cantidad') <> 'number' or (r ->> 'cantidad')::numeric not between 0.01 and 999
       or length(coalesce(r ->> 'clave', '')) > 40 then
      raise exception 'Revisa el material usado' using errcode = '22023', hint = 'material';
    end if;
  end loop;
  if jsonb_array_length(v_mat) = 0 and exists (select from public.solicitudes_material x
                                                where x.servicio_id = v_servicio and x.cirugia_id = c.id
                                                  and x.anulada_en is null) then
    raise exception 'Falta palomear el material usado' using errcode = '22023', hint = 'material';
  end if;
  -- 0964: el internado (estancia viva del servicio) sale de quirófano con su salida del operado.
  select * into e from public.estancias x
   where x.id = c.estancia_id and x.servicio_id = v_servicio and x.egreso_en is null and x.invalidada_en is null;
  if e.id is not null then
    if coalesce(d ->> 'sale', '') not in ('alta', 'prealta', 'en_evolucion') then
      raise exception 'Falta decir cómo sale: alta, prealta o en evolución' using errcode = '22023', hint = 'sale';
    end if;
    v_sale := (d ->> 'sale')::public.salida_operado;
    if v_sale = 'en_evolucion' then
      v_razon := d ->> 'razon';
      v_razon_texto := left(nullif(btrim(coalesce(d ->> 'razon_texto', '')), ''), 250);
      v_motivo_salida := case v_razon
        -- Los textos que Piso ya guarda (flujo-salidas.ts, MOTIVOS_SALIDA_EVOLUCION).
        when 'complicacion' then 'Complicación posquirúrgica'
                                 || coalesce(': ' || case when v_comp then v_comp_texto end, '')
        when 'se_agravo' then 'Se agravó'
        when 'otro_servicio' then 'A cargo de otro servicio'
        when 'traslado' then 'Espera de traslado a otra unidad'
        when 'peticion_base' then 'Por petición del médico de base: ' || v_razon_texto
      end;
      if v_razon is null or v_razon not in ('complicacion', 'se_agravo', 'otro_servicio', 'traslado', 'peticion_base') then
        raise exception 'Falta decir por qué sigue en evolución' using errcode = '22023', hint = 'razon';
      end if;
      if v_razon = 'peticion_base' and v_razon_texto is null then
        raise exception 'Escribe la razón del médico de base' using errcode = '22023', hint = 'razon';
      end if;
    end if;
  end if;

  v_tope := app.cirugia_tope_cierre(c);
  v_tardio := v_tope is not null and now() > v_tope;
  update public.cirugias
     set estado = 'realizada', cerrada_en = now(), cerrada_por = v_quien, cerrada_via = p_via,
         fue_la_planeada = v_planeada,
         procedimiento_realizado_cie9 = case when v_planeada then procedimiento_planeado_cie9 else v_cie9 end,
         procedimiento_realizado_texto = case when v_planeada then procedimiento_planeado_texto else v_texto end,
         procedimiento_realizado_id = case when v_planeada then procedimiento_planeado_id else null end,
         complicaciones = v_comp, complicaciones_texto = v_comp_texto, sangrado_ml = v_sangrado,
         entrada_quirofano = v_entrada, salida_quirofano = v_salida, cirujano_id = v_cirujano,
         mayor_medico = v_mayor, mayor_marcada_por = v_quien, mayor_marcada_en = now(),
         herida = v_herida, cierre_tardio = v_tardio, cierre_clave = p_clave
   where id = c.id
  returning * into c;
  -- Lo palomeado.
  for r in select x from jsonb_array_elements(v_mat) x loop
    insert into public.cirugia_material_usado (unidad_id, servicio_id, cirugia_id, clave, descripcion, cantidad,
                                               de_solicitud, registrado_por)
    values (c.unidad_id, v_servicio, c.id, nullif(btrim(coalesce(r ->> 'clave', '')), ''), btrim(r ->> 'descripcion'),
            (r ->> 'cantidad')::numeric, coalesce((r ->> 'de_solicitud')::boolean, false), v_quien);
    n := n + 1;
  end loop;
  perform app.consumir_tokens_cierre(c.id, v_servicio);
  perform app.quirofano_cumplir_pendiente_cierre(c, v_quien, 'Cirugía cerrada en Quirófano');

  -- Piso: la Rx de control ya nació (disparador de 0139). La Hb de control, solo si pasa de 100 ml.
  select * into e from public.estancias x
   where x.id = c.estancia_id and x.servicio_id = v_servicio and x.egreso_en is null and x.invalidada_en is null;
  if e.id is not null and v_sangrado > 100 then
    insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, origen, regla_clave, datos)
    values (e.unidad_id, e.servicio_id, e.id, 'hb_posquirurgica', 'regla', 'hbc_' || replace(c.id::text, '-', ''),
            jsonb_build_object('cirugia_id', c.id, 'sangrado_ml', v_sangrado))
    on conflict do nothing;
    v_hb := exists (select from public.pendientes x
                     where x.estancia_id = e.id and x.tipo = 'hb_posquirurgica' and x.estado = 'abierto');
  end if;
  v_rx := e.id is not null and exists (select from public.pendientes x
                                        where x.estancia_id = e.id and x.tipo = 'rx_control'
                                          and x.regla_clave = 'rxc_' || replace(c.id::text, '-', ''));
  -- 0964: la salida del operado, con la función de Piso (cumple su «Marcar salida del operado»).
  if e.id is not null then
    perform app.fn_salida_operado(e.id, v_sale, v_motivo_salida, c.id);
  end if;
  -- El tablero de la unidad se pone al día (la programación viva no cambió).
  if p.id is not null then
    perform app.quirofano_enviar(p.unidad_id, p.sala_id, p.fecha, p.servicio_hospital_id);
  end if;
  return jsonb_build_object('cirugia_id', c.id, 'estado', c.estado, 'repetido', false, 'tardio', v_tardio,
                            'rx_control', v_rx, 'hb_control', v_hb, 'material', n,
                            'cerrada_en', c.cerrada_en, 'sale', v_sale, 'sale_motivo', v_motivo_salida);
end $function$;

-- ── app.fn_cargar_colegiada (captura: complemento obligatorio) ──
CREATE OR REPLACE FUNCTION app.fn_cargar_colegiada(p_cirugia jsonb, p_sala uuid, p_inicio timestamp with time zone, p_motivo text DEFAULT NULL::text, p_clave uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  ses record;
  v_sh uuid;
  d jsonb;
  v_lugar jsonb;
  p public.programaciones_quirofano;
  v_fin timestamptz;
begin
  select * into ses from app.colegiada_sesion();
  perform app.colegiada_exigir(ses.unidad);
  if p_clave is not null then
    select x.* into p from public.programaciones_quirofano x
      join public.cirugias_otros_servicios o on o.id = x.cirugia_otro_id and o.unidad_id = x.unidad_id
     where x.unidad_id = ses.unidad and o.clave_idempotencia = p_clave and o.servicio_id = ses.anfitrion;
    if p.id is not null then
      return jsonb_build_object('programacion_id', p.id, 'cirugia_otro_id', p.cirugia_otro_id, 'repetido', true,
                                'estado', p.estado, 'fecha', p.fecha, 'turno', p.turno, 'version', p.version,
                                'lote', null, 'avisos', '[]'::jsonb);
    end if;
  end if;
  if ses.moderador then
    begin
      v_sh := coalesce((p_cirugia ->> 'servicio_hospital_id')::uuid, ses.servicio_hospital);
    exception when others then
      raise exception 'Elige el servicio que opera' using errcode = '22023', hint = 'servicio';
    end;
  elsif ses.grupo = 'colegiada_medico' and ses.servicio_hospital is not null then
    v_sh := ses.servicio_hospital;
  else
    raise exception 'Solo el moderador y los médicos de la colegiada cargan con el formulario corto'
      using errcode = '42501';
  end if;
  if v_sh is null or not exists (select from public.servicios_hospital h
                                  where h.id = v_sh and h.unidad_id = ses.unidad and h.opera and h.quitado_en is null) then
    raise exception 'Elige el servicio que opera' using errcode = '22023', hint = 'servicio';
  end if;
  d := app.colegiada_cirugia_capturada(p_cirugia);
  v_lugar := app.colegiada_lugar(ses.unidad, p_sala, p_inicio, v_sh, false, ses.moderador, p_motivo);
  p := app.colegiada_crear_corta(ses.unidad, ses.anfitrion, v_sh, d, p_sala, p_inicio, v_lugar, ses.personal_id,
                                 p_motivo, p_clave);
  v_fin := p.fin;
  return jsonb_build_object('programacion_id', p.id, 'cirugia_otro_id', p.cirugia_otro_id, 'repetido', false,
                            'estado', p.estado, 'fecha', p.fecha, 'turno', p.turno, 'version', p.version,
                            'lote', (select c.lote from public.programacion_cambios c
                                      where c.programacion_id = p.id and c.servicio_id = p.servicio_id
                                      order by c.orden desc limit 1),
                            'avisos', app.quirofano_avisos(ses.unidad, p_sala, v_lugar, p_inicio, v_fin, array[p.id])
                                      || (v_lugar -> 'avisos'));
end $function$;

-- ── app.fn_anotar_pendiente (captura: complemento obligatorio) ──
CREATE OR REPLACE FUNCTION app.fn_anotar_pendiente(p_datos jsonb, p_clave uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  q record;
  d jsonb;
  x public.colegiada_pendientes;
begin
  select * into q from app.colegiada_pendientes_quien();
  if p_clave is not null then
    select * into x from public.colegiada_pendientes c
     where c.unidad_id = q.unidad and c.clave_idempotencia = p_clave and c.servicio_hospital_id = q.servicio_hospital;
    if x.id is not null then
      return jsonb_build_object('id', x.id, 'version', x.version, 'repetido', true);
    end if;
  end if;
  d := app.colegiada_cirugia_capturada(p_datos);
  insert into public.colegiada_pendientes (unidad_id, servicio_id, servicio_hospital_id, anotada_por, paciente_nombre,
                                           nss, agregado, edad, diagnostico_cie10, diagnostico_texto,
                                           procedimiento_cie9, procedimiento_texto, cirujano_nombre, duracion_min,
                                           requiere_material, material_texto, sangre_paquetes, sangre_tipo,
                                           clave_idempotencia)
  values (q.unidad, q.anfitrion, q.servicio_hospital, q.personal_id, d ->> 'paciente', d ->> 'nss', d ->> 'agregado',
          (d ->> 'edad')::smallint, d ->> 'diagnostico_cie10', left(d ->> 'diagnostico', 500),
          d ->> 'procedimiento_cie9', left(d ->> 'procedimiento', 300), d ->> 'cirujano', (d ->> 'duracion_min')::integer,
          (d ->> 'material')::boolean, d ->> 'material_texto', (d ->> 'sangre_paquetes')::smallint, d ->> 'sangre_tipo',
          p_clave)
  returning * into x;
  return jsonb_build_object('id', x.id, 'version', x.version, 'repetido', false);
end $function$;

-- ── app.fn_editar_pendiente (captura: complemento obligatorio) ──
CREATE OR REPLACE FUNCTION app.fn_editar_pendiente(p_pendiente uuid, p_datos jsonb, p_version integer DEFAULT NULL::integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  q record;
  d jsonb;
  x public.colegiada_pendientes;
begin
  select * into q from app.colegiada_pendientes_quien();
  x := app.colegiada_pendiente_tomar(q.unidad, q.servicio_hospital, p_pendiente, p_version);
  perform app.colegiada_pendiente_libre(x);
  d := app.colegiada_cirugia_capturada(p_datos);
  update public.colegiada_pendientes
     set paciente_nombre = d ->> 'paciente', nss = d ->> 'nss', agregado = d ->> 'agregado',
         edad = (d ->> 'edad')::smallint, diagnostico_cie10 = d ->> 'diagnostico_cie10',
         diagnostico_texto = left(d ->> 'diagnostico', 500), procedimiento_cie9 = d ->> 'procedimiento_cie9',
         procedimiento_texto = left(d ->> 'procedimiento', 300), cirujano_nombre = d ->> 'cirujano',
         duracion_min = (d ->> 'duracion_min')::integer, requiere_material = (d ->> 'material')::boolean,
         material_texto = d ->> 'material_texto', sangre_paquetes = (d ->> 'sangre_paquetes')::smallint,
         sangre_tipo = d ->> 'sangre_tipo', editada_por = q.personal_id
   where id = x.id and unidad_id = q.unidad
  returning * into x;
  return jsonb_build_object('id', x.id, 'version', x.version);
end $function$;

-- ── app.fn_solicitar_cambio (captura: complemento obligatorio) ──
CREATE OR REPLACE FUNCTION app.fn_solicitar_cambio(p_tipo text, p_programacion uuid, p_propuesta jsonb, p_motivo text, p_clave uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  ses record;
  s public.colegiada_solicitudes_cambio;
  p public.programaciones_quirofano;
  v_regla jsonb;
  v_fecha date;
  v_sala uuid;
  v_inicio timestamptz;
  v_prop jsonb := coalesce(p_propuesta, '{}'::jsonb);
  v_motivo text := nullif(btrim(coalesce(p_motivo, '')), '');
  v_ciclo uuid;
  c public.cirugias;
  v_duracion integer;
  u record;
begin
  select * into ses from app.colegiada_sesion();
  perform app.colegiada_exigir(ses.unidad);
  if ses.moderador then
    raise exception 'Como moderador, haz el cambio directo (con su motivo)' using errcode = 'P0001', hint = 'moderador';
  end if;
  if ses.servicio_hospital is null then
    raise exception 'Solo los servicios que operan piden cambios' using errcode = '42501';
  end if;
  if p_clave is not null then
    select * into s from public.colegiada_solicitudes_cambio x where x.unidad_id = ses.unidad and x.clave_idempotencia = p_clave;
    if s.id is not null then
      return jsonb_build_object('id', s.id, 'version', s.version, 'repetido', true);
    end if;
  end if;
  if p_tipo is null or p_tipo not in ('mover', 'cancelar', 'agregar') then
    raise exception 'Elige qué cambio pides' using errcode = '22023';
  end if;
  if v_motivo is null or length(v_motivo) > 300 then
    raise exception 'Escribe el motivo del cambio' using errcode = '22023', hint = 'motivo';
  end if;
  if jsonb_typeof(v_prop) <> 'object' then
    raise exception 'Revisa los datos del cambio' using errcode = '22023';
  end if;
  if p_tipo in ('mover', 'agregar') then
    begin
      v_sala := (v_prop ->> 'sala_id')::uuid;
      v_inicio := (v_prop ->> 'inicio')::timestamptz;
    exception when others then
      raise exception 'Elige el lugar' using errcode = '22023';
    end;
    if v_sala is null or v_inicio is null
       or not exists (select from public.salas x where x.id = v_sala and x.unidad_id = ses.unidad and x.quitada_en is null) then
      raise exception 'Elige el lugar' using errcode = '22023';
    end if;
    select * into u from app.quirofano_ubicar(ses.unidad, v_inicio);
    if u.fecha <= app.hoy_de_la_unidad(ses.unidad) then
      raise exception 'Elige un lugar de mañana en adelante' using errcode = '22023';
    end if;
  end if;
  if p_tipo in ('mover', 'cancelar') then
    p := app.colegiada_tomar(ses.unidad, p_programacion, null, false, ses.servicio_hospital, ses.servicio_argus);
    if not app.colegiada_tras_cierre(p) then
      raise exception 'Esa cirugía no está en una colegiada cerrada: muévela tú en la carga o pídelo en la junta'
        using errcode = 'P0001', hint = 'fase';
    end if;
    if p.fecha <= app.hoy_de_la_unidad(ses.unidad) then
      raise exception 'Solo se piden cambios de mañana en adelante' using errcode = 'P0001', hint = 'hoy';
    end if;
    v_fecha := p.fecha;
    if p_tipo = 'mover' then
      v_prop := jsonb_build_object('sala_id', v_sala, 'inicio', v_inicio, 'fin', v_inicio + (p.fin - p.inicio));
    else
      v_prop := '{}'::jsonb;
    end if;
  else
    v_fecha := u.fecha;
    if v_prop ? 'cirugia_id' then
      -- Un servicio de Argus: una cirugía de su cola de consulta externa.
      begin
        v_duracion := (v_prop ->> 'duracion_min')::integer;
        select * into c from public.cirugias x
         where x.id = (v_prop ->> 'cirugia_id')::uuid and x.unidad_id = ses.unidad and x.servicio_id = ses.servicio_argus;
      exception when others then
        raise exception 'Revisa los datos del cambio' using errcode = '22023';
      end;
      if c.id is null or c.estado <> 'en_cola' or c.estancia_id is not null then
        raise exception 'Cirugía no encontrada' using errcode = 'P0002';
      end if;
      if v_duracion is null or v_duracion < 10 or v_duracion > 960 then
        raise exception 'Pon la duración de la cirugía (de 10 minutos a 16 horas)' using errcode = '22023', hint = 'duracion';
      end if;
      v_prop := jsonb_build_object('sala_id', v_sala, 'inicio', v_inicio, 'cirugia_id', c.id, 'duracion_min', v_duracion,
                                   'fin', v_inicio + make_interval(mins => v_duracion));
    else
      if ses.servicio_argus is not null then
        raise exception 'Agrega a un paciente de tu cola de consulta externa' using errcode = '22023';
      end if;
      v_prop := jsonb_build_object('sala_id', v_sala, 'inicio', v_inicio,
                                   'cirugia', app.colegiada_cirugia_capturada(v_prop -> 'cirugia'));
      v_prop := v_prop || jsonb_build_object('fin', v_inicio + make_interval(mins => (v_prop -> 'cirugia' ->> 'duracion_min')::integer));
    end if;
  end if;
  -- El ciclo cerrado que reparte esa fecha.
  v_regla := app.colegiada_regla_carga(ses.unidad, v_fecha, false);
  v_ciclo := (v_regla ->> 'ciclo_id')::uuid;
  if v_regla ->> 'fase' <> 'cerrada' or v_ciclo is null then
    raise exception 'Ese día no está en una colegiada cerrada: cárgalo en la carga o pídelo en la junta'
      using errcode = 'P0001', hint = 'fase';
  end if;
  begin
    insert into public.colegiada_solicitudes_cambio (unidad_id, servicio_id, ciclo_id, tipo, programacion_id,
                                                     servicio_hospital_id, propuesta, motivo, solicitada_por,
                                                     clave_idempotencia)
    values (ses.unidad, ses.anfitrion, v_ciclo, p_tipo, p.id, ses.servicio_hospital, v_prop, v_motivo,
            ses.personal_id, p_clave)
    returning * into s;
  exception when unique_violation then
    raise exception 'Esa cirugía ya tiene una solicitud por resolver' using errcode = 'P0001', hint = 'repetida';
  end;
  return jsonb_build_object('id', s.id, 'version', s.version, 'repetido', false);
end $function$;

-- ── app.fn_resolver_cambio (aprobar no captura) ──
CREATE OR REPLACE FUNCTION app.fn_resolver_cambio(p_solicitud uuid, p_aprobar boolean, p_rechazo text DEFAULT NULL::text, p_rechazo_texto text DEFAULT NULL::text, p_version integer DEFAULT NULL::integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  m public.personal := app.exigir_moderador();
  v_unidad uuid := m.unidad_id;
  s public.colegiada_solicitudes_cambio;
  r jsonb;
  p public.programaciones_quirofano;
  v_resultado uuid;
  v_motivo text;
  v_texto text := nullif(btrim(coalesce(p_rechazo_texto, '')), '');
begin
  perform app.colegiada_exigir(v_unidad);
  if p_aprobar is null then
    raise exception 'Elige aprobar o rechazar' using errcode = '22023';
  end if;
  select * into s from public.colegiada_solicitudes_cambio x
   where x.id = p_solicitud and x.unidad_id = v_unidad
     for update;
  if s.id is null then
    raise exception 'Esa solicitud ya no está' using errcode = 'P0002';
  end if;
  if p_version is not null and p_version <> s.version then
    raise exception 'Alguien más resolvió la solicitud' using errcode = '40001', hint = 'conflicto_version';
  end if;
  if s.estado <> 'pendiente' then
    raise exception 'Esa solicitud ya se resolvió' using errcode = 'P0001';
  end if;
  v_motivo := 'Solicitud aprobada: ' || s.motivo;
  if p_aprobar then
    if s.tipo = 'mover' then
      r := app.fn_mover_colegiada(s.programacion_id, (s.propuesta ->> 'sala_id')::uuid,
                                  (s.propuesta ->> 'inicio')::timestamptz, null, v_motivo);
      v_resultado := s.programacion_id;
    elsif s.tipo = 'cancelar' then
      r := app.fn_cancelar_colegiada(s.programacion_id, v_motivo, null);
      v_resultado := null;
    elsif s.propuesta ? 'cirugia_id' then
      p := app.colegiada_programar_cirugia(v_unidad, (s.propuesta ->> 'cirugia_id')::uuid,
                                           (s.propuesta ->> 'sala_id')::uuid, (s.propuesta ->> 'inicio')::timestamptz,
                                           (s.propuesta ->> 'duracion_min')::integer, m.id, v_motivo);
      v_resultado := p.id;
    else
      -- 1136: aprobar no captura: lo propuesto entra como se solicitó (sin exigir el complemento).
      perform set_config('app.complemento_heredado', 'si', true);
      r := app.fn_cargar_colegiada((s.propuesta -> 'cirugia') || jsonb_build_object('servicio_hospital_id', s.servicio_hospital_id),
                                   (s.propuesta ->> 'sala_id')::uuid, (s.propuesta ->> 'inicio')::timestamptz, v_motivo, null);
      perform set_config('app.complemento_heredado', '', true);
      v_resultado := (r ->> 'programacion_id')::uuid;
    end if;
    update public.colegiada_solicitudes_cambio
       set estado = 'aprobada', resuelta_por = m.id, resuelta_en = now(), resultado_programacion_id = v_resultado
     where id = s.id and unidad_id = v_unidad
    returning * into s;
    perform app.colegiada_avisar_solicitante(s, 'El moderador aprobó tu cambio en la colegiada',
      'Quedó hecho y marcado como cambio posterior. Motivo: ' || s.motivo || '.');
  else
    if p_rechazo is null or p_rechazo not in ('sin_hueco', 'afecta_otro_servicio', 'falta_material', 'otro') then
      raise exception 'Elige el motivo del rechazo' using errcode = '22023', hint = 'rechazo';
    end if;
    if length(coalesce(v_texto, '')) > 300 then
      raise exception 'El motivo cabe en 300 letras' using errcode = '22023';
    end if;
    update public.colegiada_solicitudes_cambio
       set estado = 'rechazada', rechazo = p_rechazo, rechazo_texto = v_texto, resuelta_por = m.id, resuelta_en = now()
     where id = s.id and unidad_id = v_unidad
    returning * into s;
    perform app.colegiada_avisar_solicitante(s, 'El moderador rechazó tu cambio en la colegiada',
      case p_rechazo when 'sin_hueco' then 'No hay hueco' when 'afecta_otro_servicio' then 'Afecta a otro servicio'
                     when 'falta_material' then 'Falta material' else 'Otro motivo' end
      || coalesce(': ' || v_texto, '') || '.');
  end if;
  return jsonb_build_object('id', s.id, 'estado', s.estado, 'programacion_id', v_resultado);
end $function$;

-- ── app.fn_solicitar_pendiente (no captura) ──
CREATE OR REPLACE FUNCTION app.fn_solicitar_pendiente(p_pendiente uuid, p_sala uuid, p_inicio timestamp with time zone, p_duracion_min integer, p_motivo text, p_clave uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  q record;
  x public.colegiada_pendientes;
  r jsonb;
begin
  select * into q from app.colegiada_pendientes_quien();
  x := app.colegiada_pendiente_tomar(q.unidad, q.servicio_hospital, p_pendiente, null);
  if p_clave is not null and x.solicitud_id is not null
     and exists (select from public.colegiada_solicitudes_cambio s
                  where s.id = x.solicitud_id and s.unidad_id = q.unidad and s.clave_idempotencia = p_clave) then
    return jsonb_build_object('id', x.solicitud_id, 'pendiente_id', x.id, 'repetido', true);
  end if;
  perform app.colegiada_pendiente_libre(x);
  -- 1136: la pendiente ya está anotada; solicitarla no captura (sin exigir el complemento).
  perform set_config('app.complemento_heredado', 'si', true);
  r := app.fn_solicitar_cambio('agregar', null,
                               jsonb_build_object('sala_id', p_sala, 'inicio', p_inicio,
                                                  'cirugia', app.colegiada_pendiente_corta(x, p_duracion_min)),
                               p_motivo, p_clave);
  perform set_config('app.complemento_heredado', '', true);
  update public.colegiada_pendientes set solicitud_id = (r ->> 'id')::uuid
   where id = x.id and unidad_id = q.unidad;
  return r || jsonb_build_object('pendiente_id', x.id);
end $function$;

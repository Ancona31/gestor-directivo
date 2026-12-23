-- Demo de STAGING: un servicio de ortopedia lleno y caótico con DATOS FICTICIOS, para valorar la
-- plataforma sin capturar pacientes a mano. Se AGREGA al servicio que ya existe (el que instaló el
-- jefe con /instalar): no crea unidades ni servicios, no toca lo que ya había.
--
-- NO es una migración. Lo corre scripts/demo.sh, que lo envuelve en UNA transacción y fija
--   gestor.demo          = local | staging   (quién lo pide; sin esto no corre)
--   gestor.demo_corrida  = 1, 2, …           (número de corrida de supabase/demo/EJECUTAR)
-- En staging lo dispara el workflow «Migraciones a staging» al cambiar supabase/demo/EJECUTAR en
-- develop (después de aplicar migraciones). Nunca corre en las pruebas ni en producción.
--
-- Todo es ficticio: nombres inventados, NSS que empiezan con 99 (formato 99 CC 7 NNNNN, CC = corrida),
-- matrículas 998xxxxx (médicos) y 9981xxxx (residentes). Ningún dato corresponde a una persona real.
-- No siembra fotos ni archivos.
--
-- Cómo actúa (sin abrir privilegios nuevos en la nube):
--   * Como el jefe del servicio, por las MISMAS funciones de la app (app.fn_*): altas de camas,
--     médicos, residentes y guardias, ingresos, laboratorios, valoraciones, pendientes,
--     «Programar», salidas, fuera de la unidad, otro servicio, egresos. Así se cumplen las reglas,
--     los disparadores y la bitácora (navegador «Siembra demo …»).
--   * La cuenta del jefe exige segundo factor (0082): dentro de la transacción se registra una
--     verificación para una sesión inventada que ningún JWT real lleva, y se borra antes de
--     confirmar. Nadie más la ve nunca.
--   * Lo que la app todavía no captura (cirugías programadas y realizadas: el bloque de Quirófano no
--     existe; ausencias, incapacidades) se escribe directo, igual que la semilla local, auditado.
--   * Momentos sin depender de la hora (f1-siembra-sin-hora): cada escenario se escribe relativo a su
--     ingreso («+ 45 min») o a ahora («hace 20 h»), y todo momento pasa por pg_temp.demo_momento, que
--     lo acota a [ingreso, hace un minuto] sin cambiar el orden. Los «ingresados en esta guardia»
--     usan pg_temp.demo_ingreso_guardia: si la guardia empezó hace menos de 4 h, el ingreso puede
--     caer en la guardia anterior (antes, a las 07:02 los pasos de «+ 45 min» quedaban en el futuro).
--   * Fechas en el pasado (ajuste acotado, documentado): las funciones fechan con now(). Después de
--     cada paso, pg_temp.demo_fechar lleva al momento elegido SOLO las columnas de fecha de las filas
--     de ESA estancia que valen now() (lo recién hecho), y atribuye lo hecho a un residente en vez
--     del jefe. Para eso apaga, dentro de la transacción y solo durante ese UPDATE, los disparadores
--     de esas tablas MENOS «auditar»: el ajuste queda en la bitácora y la cadena sigue íntegra. Al
--     confirmar, todos los disparadores están encendidos (DDL transaccional).
--
-- Idempotente: cada paciente tiene clave de idempotencia determinista (md5 de corrida y número);
-- si su ingreso ya existe, no se repite nada de él. Camas, personas y guardias se buscan antes de
-- crearse. Una corrida NUEVA retira primero a los pacientes de la demo de corridas anteriores
-- («retirar por error») y siembra todo otra vez con fechas de hoy.
--
-- Bloques independientes: 0 guardas · 1 contexto y ayudantes · 2 camas · 3 médicos de base ·
-- 4 guardias y residentes · 5 corridas anteriores · 6 pacientes por grupo · 7 pendiente de otra
-- rama (vacío) · 7c prioritarios · 7d pendientes en sus dos tiempos (0401) · 7e pase de visita
-- (0480) · 7f mesa de la colegiada (1150–1180) · 8 cierre.

-- ── 0. Guardas ─────────────────────────────────────────────────────────────────
-- Parámetros de la corrida (variables de psql que pasa scripts/demo.sh; sin ellas, error de sintaxis
-- y no corre nada) y límites de tiempo para no quedarse esperando un candado en staging.
select set_config('gestor.demo', :'demo_entorno', true) as demo_entorno_fijado,
       set_config('gestor.demo_corrida', :'demo_corrida', true) as demo_corrida_fijada,
       set_config('statement_timeout', '180s', true) as demo_tiempo,
       set_config('lock_timeout', '15s', true) as demo_candado,
       set_config('client_min_messages', 'warning', true) as demo_mensajes \gset

do $$
declare
  v_entorno text := coalesce(current_setting('gestor.demo', true), '');
  v_corrida text := coalesce(current_setting('gestor.demo_corrida', true), '');
  v_ajenas integer;
begin
  if v_entorno not in ('local', 'staging') then
    raise exception 'La demo solo corre con scripts/demo.sh (falta gestor.demo=local|staging)' using errcode = '42501';
  end if;
  if v_corrida !~ '^[1-9][0-9]?$' then
    raise exception 'Número de corrida inválido (1 a 99): %', v_corrida using errcode = '22023';
  end if;
  if (select count(*) from public.unidades) <> 1 then
    raise exception 'La demo exige exactamente una unidad (hay %)', (select count(*) from public.unidades)
      using errcode = '42501';
  end if;
  if (select count(*) from public.servicios) <> 1 then
    raise exception 'La demo exige exactamente un servicio (hay %)', (select count(*) from public.servicios)
      using errcode = '42501';
  end if;
  if (select count(*) from public.personal p
       where p.tipo = 'jefe' and p.activo and p.auth_user_id is not null) <> 1 then
    raise exception 'La demo exige exactamente un jefe activo con cuenta' using errcode = '42501';
  end if;
  -- Una base con muchos internamientos que no son de la demo está en uso de verdad: no se toca.
  select count(*) into v_ajenas from public.estancias e join public.pacientes p on p.id = e.paciente_id
   where coalesce(p.nss, '') !~ '^99[0-9]{2}7[0-9]{5}$';
  if v_ajenas > 60 then
    raise exception 'La base tiene % internamientos que no son de la demo: parece en uso real', v_ajenas
      using errcode = '42501';
  end if;
end $$;

-- ── 1. Contexto y ayudantes ────────────────────────────────────────────────────
drop table if exists pg_temp.demo_ctx;
create temp table demo_ctx as
select s.id as servicio, s.unidad_id as unidad, u.zona_horaria as zona, j.id as jefe, j.auth_user_id as usuario,
       current_setting('gestor.demo_corrida')::int as corrida,
       -- Sesión inventada para el segundo factor del jefe (se borra al final, ver arriba).
       md5('demo:sesion:' || now()::text || random()::text)::uuid as sesion
  from public.servicios s
  join public.unidades u on u.id = s.unidad_id
  join public.personal j on j.servicio_id = s.id and j.tipo = 'jefe' and j.activo and j.auth_user_id is not null;

insert into privado.segundo_factor_sesiones (sesion_auth, user_id)
select sesion, usuario from demo_ctx;
select set_config('request.jwt.claim.sub', usuario::text, true) as demo_sub,
       set_config('request.jwt.claims', jsonb_build_object('sub', usuario, 'session_id', sesion)::text, true) as demo_claims,
       set_config('app.navegador', 'Siembra demo (supabase/demo/sembrar.sql) corrida ' || corrida, true) as demo_nav
  from demo_ctx \gset

create or replace function pg_temp.demo_c() returns demo_ctx language sql stable as $$ select * from demo_ctx $$;
-- Id determinista de lo que es de esta corrida (pacientes) y de lo que no cambia entre corridas.
create or replace function pg_temp.demo_clave(que text) returns uuid language sql stable as
$$ select md5('demo:' || (select corrida from demo_ctx) || ':' || que)::uuid $$;
create or replace function pg_temp.demo_fijo(que text) returns uuid language sql immutable as
$$ select md5('demo:fijo:' || que)::uuid $$;
-- Un momento entre dos instantes (fracción 0..1).
create or replace function pg_temp.demo_entre(a timestamptz, b timestamptz, f numeric) returns timestamptz
language sql immutable as $$ select a + (b - a) * f $$;

-- EL acotador de momentos: todo lo que la siembra fecha pasa por aquí. Lleva p_t a [p_desde, hace un
-- minuto]: nunca futuro, nunca antes de p_desde. Es monótona (dos momentos en orden siguen en orden;
-- a lo más se juntan en un borde), así que no desordena la línea de tiempo de un escenario. Con los
-- ingresos de abajo el acote no se activa a ninguna hora (es la red, no el cálculo), salvo en los
-- minutos en que lo pedido aún no llega: «egresó en esta guardia» de 07:00 a 07:06 y «hoy a las
-- 00:02» de 00:00 a 00:03 quedan en «hace un minuto».
create or replace function pg_temp.demo_acotar(p_desde timestamptz, p_t timestamptz) returns timestamptz
language sql stable as $$
  select case when p_t is not null then greatest(p_desde, least(p_t, now() - interval '1 minute')) end
$$;
-- Momento de una estancia: entre su ingreso y hace un minuto. p_toma: fecha de toma de un
-- laboratorio, que sí puede ser anterior al ingreso (traídos de su unidad): solo se acota por arriba
-- (app.censo_validar_toma pone el piso: 30 días antes del ingreso).
create or replace function pg_temp.demo_momento(p_estancia uuid, p_t timestamptz, p_toma boolean default false)
returns timestamptz language sql stable as $$
  select pg_temp.demo_acotar(
           case when p_toma then '-infinity'::timestamptz
                else (select e.ingreso_en from public.estancias e where e.id = p_estancia) end, p_t)
$$;
-- Ingreso «en esta guardia»: la fracción f del tramo que va de la guardia hasta hace 15 minutos. El
-- escenario necesita unas horas entre el ingreso y ahora (laboratorios a los 30–45 min, capturados
-- 40 min después, luego Rx y pendientes); si la guardia empezó hace menos de 4 h (p. ej. a las
-- 07:02), el tramo se abre hacia la guardia anterior: el recién ingresado llegó anoche.
create or replace function pg_temp.demo_ingreso_guardia(f numeric) returns timestamptz language sql stable as $$
  select pg_temp.demo_entre(least(app.guardia_desde(), now() - interval '4 hours 15 minutes'),
                            now() - interval '15 minutes', f)
$$;

-- Lleva al momento p_momento las fechas que valen now() en las filas de la estancia (lo hecho en este
-- paso) y, si se indica, cambia al jefe por p_autor como quien lo hizo. Ver el encabezado.
create or replace function pg_temp.demo_fechar(p_estancia uuid, p_momento timestamptz, p_autor uuid default null)
returns void language plpgsql as $f$
declare
  t text;
  v_jefe uuid := (select jefe from demo_ctx);
  v_fechas text[];
  v_sets text[];
  v_hay boolean;
  v_disp text;
  tablas text[] := array['pendientes', 'programar_eventos', 'programar_detenciones', 'baterias_laboratorio', 'laboratorios',
    'laboratorios_personalizados', 'valoraciones', 'pendiente_actualizaciones', 'salidas_operado',
    'cambios_de_servicio', 'manejos_conjuntos', 'salidas_de_unidad', 'esperas_de_cama', 'cirugia_preparacion', 'estancia_estados',
    'formatos_emitidos', 'pendiente_solicitudes', 'valoracion_vueltas', 'valoracion_pedidos',
    'valoracion_pelotas', 'valoracion_decisiones', 'estancias'];
begin
  p_momento := pg_temp.demo_momento(p_estancia, p_momento);
  if p_momento is null or p_momento > now() then
    raise exception 'demo_fechar: momento inválido %', p_momento;
  end if;
  foreach t in array tablas loop
    select array_agg(quote_ident(c.column_name) order by c.ordinal_position) into v_fechas
      from information_schema.columns c
     where c.table_schema = 'public' and c.table_name = t and c.data_type = 'timestamp with time zone'
       and (t, c.column_name) <> ('estancias', 'prealta_hasta');
    execute format('select exists (select from public.%I where %s = $1 and now() in (%s))', t,
                   case when t = 'estancias' then 'id' else 'estancia_id' end, array_to_string(v_fechas, ', '))
      into v_hay using p_estancia;
    continue when not v_hay;
    v_sets := array(select format('%1$s = case when %1$s = now() then $2 else %1$s end', f) from unnest(v_fechas) f);
    if p_autor is not null then
      v_sets := v_sets || array(
        select format('%1$I = case when %1$I = $3 and now() in (%2$s) then $4 else %1$I end',
                      c.column_name, array_to_string(v_fechas, ', '))
          from information_schema.columns c
         where c.table_schema = 'public' and c.table_name = t and c.data_type = 'uuid'
           and c.column_name like '%\_por');
      if t = 'pendientes' then
        v_sets := v_sets || 'del_jefe = case when creado_en = now() then false else del_jefe end'::text;
      end if;
    end if;
    if t = 'pendiente_actualizaciones' then
      v_sets := v_sets || 'fecha_bitacora = case when creado_en = now() then app.fecha_bitacora($2) else fecha_bitacora end'::text;
    end if;
    for v_disp in select tgname from pg_trigger where tgrelid = ('public.' || t)::regclass and not tgisinternal
                     and tgname <> 'auditar' loop
      execute format('alter table public.%I disable trigger %I', t, v_disp);
    end loop;
    -- Estados: primero se acorta el que terminó ahora y luego se adelanta el que empezó ahora. En
    -- un solo update la exclusión (sin traslape, inmediata por renglón) fallaba según el orden
    -- físico de los renglones: [ayer, ahora) contra [t, …) antes de volverse [ayer, t).
    if t = 'estancia_estados' then
      update public.estancia_estados set hasta = p_momento where estancia_id = p_estancia and hasta = now();
    end if;
    execute format('update public.%I set %s where %s = $1 and now() in (%s)', t, array_to_string(v_sets, ', '),
                   case when t = 'estancias' then 'id' else 'estancia_id' end, array_to_string(v_fechas, ', '))
      using p_estancia, p_momento, v_jefe, p_autor;
    for v_disp in select tgname from pg_trigger where tgrelid = ('public.' || t)::regclass and not tgisinternal
                     and tgname <> 'auditar' loop
      execute format('alter table public.%I enable trigger %I', t, v_disp);
    end loop;
  end loop;
end $f$;

-- Pendiente abierto de un tipo (y texto, si se da) de la estancia.
create or replace function pg_temp.demo_pend(p_estancia uuid, p_tipo public.tipo_pendiente, p_texto text default null)
returns uuid language sql stable as $$
  select id from public.pendientes
   where estancia_id = p_estancia and tipo = p_tipo and estado = 'abierto'
     and (p_texto is null or descripcion = p_texto)
   order by creado_en limit 1
$$;

-- ── 2. Camas 301 a 330 (las que ya existan se reutilizan) ──────────────────────
do $$
begin
  perform app.fn_alta_camas(array(select g::text from generate_series(301, 330) g));
end $$;

-- ── 3. Médicos de base (10, en el rol de tratante) ─────────────────────────────
drop table if exists pg_temp.demo_medicos;
create temp table demo_medicos (n int primary key, nombre text, matricula text, turno public.turno_laboral);
insert into demo_medicos values
  ( 1, 'Dr. Ernesto Baeza Novelo',          '99800001', 'matutino'),
  ( 2, 'Dra. Lucía Cámara Peniche',         '99800002', 'matutino'),
  ( 3, 'Dr. Raúl Medina Escalante',         '99800003', 'matutino'),
  ( 4, 'Dr. Gilberto Sosa Manzanilla',      '99800004', 'matutino'),
  ( 5, 'Dra. Mariana Villanueva Rosado',    '99800005', 'vespertino'),
  ( 6, 'Dr. Jorge Alberto Pacheco Cetina',  '99800006', 'vespertino'),
  ( 7, 'Dr. Iván Cervera Góngora',          '99800007', 'vespertino'),
  ( 8, 'Dra. Patricia Herrera Montejo',     '99800008', 'nocturno'),
  ( 9, 'Dr. Fernando Aguilar Zapata',       '99800009', 'nocturno'),
  (10, 'Dr. Hugo Castillo Rejón',           '99800010', 'jornada_acumulada');

do $$
declare m demo_medicos;
begin
  for m in select * from demo_medicos order by n loop
    if not exists (select from public.medicos_base b where b.servicio_id = (select servicio from demo_ctx)
                                                     and b.matricula = m.matricula) then
      perform app.fn_alta_medico_base(m.nombre, m.matricula, m.turno, true);
    end if;
  end loop;
  -- El Dr. Aguilar está de vacaciones: el rol lo salta (misma tabla que usa Jefatura › Ausencias).
  insert into public.ausentismos (id, unidad_id, servicio_id, personal_id, tipo, desde, hasta, nota)
  select pg_temp.demo_fijo('ausencia:medico9'), c.unidad, c.servicio, b.personal_id, 'vacaciones',
         app.fecha_merida(now()) - 6, app.fecha_merida(now()) + 8, 'Primer periodo vacacional'
    from demo_ctx c join public.medicos_base b on b.servicio_id = c.servicio and b.matricula = '99800009'
  on conflict (id) do nothing;
end $$;

create or replace function pg_temp.demo_medico(n int) returns uuid language sql stable as $$
  select b.personal_id from public.medicos_base b join demo_medicos m on m.matricula = b.matricula
   where m.n = demo_medico.n and b.servicio_id = (select servicio from demo_ctx)
$$;

-- ── 4. Guardias A–D y residentes (5 por guardia) ───────────────────────────────
-- Reutiliza las guardias que ya existan por nombre. Rotación A→B→C→D arrancada hace 13 días de
-- guardia (hoy cubre B, mañana C), salvo que ya haya una vigente con exactamente A–D.
do $$
declare
  v_orden uuid[];
  v_vigente uuid[];
begin
  v_orden := array(select g.id from unnest(array['A', 'B', 'C', 'D']) with ordinality x(nombre, i)
                     join public.guardias g on g.servicio_id = (select servicio from demo_ctx)
                                           and lower(g.nombre) = lower(x.nombre) and g.activa
                    order by x.i);
  if cardinality(v_orden) < 4 then
    v_orden := app.fn_guardias_iniciar(array['A', 'B', 'C', 'D']);
  end if;
  v_vigente := app.orden_vigente((select servicio from demo_ctx));
  if v_vigente is distinct from v_orden
     -- (La fase la da el ancla, 0186: la fila de fn_fijar_rotacion rige desde ayer con su ancla.)
     or (select coalesce(r.ancla, r.desde) from public.guardia_rotaciones r
          where r.servicio_id = (select servicio from demo_ctx) and r.anulado_en is null
            and r.desde <= app.dia_de_guardia(now()) order by r.desde desc limit 1) > app.dia_de_guardia(now()) - 13 then
    perform app.fn_fijar_rotacion(app.dia_de_guardia(now()) - 13, v_orden);
  end if;
end $$;

drop table if exists pg_temp.demo_residentes;
create temp table demo_residentes (
  n int primary key, nombre text, grado text, guardia text, matricula text, rotante_dias int
);
insert into demo_residentes values
  ( 1, 'Daniel Uc Chan',            'R4', 'A', '99810001', null),
  ( 2, 'Andrea Pech Novelo',        'R3', 'A', '99810002', null),
  ( 3, 'Luis Felipe Tun Cauich',    'R2', 'A', '99810003', null),
  ( 4, 'Sofía Dzul Canul',          'R1', 'A', '99810004', null),
  ( 5, 'Marco Antonio Ek Balam',    'R1', 'A', '99810005', null),
  ( 6, 'Valeria Chi Puc',           'R4', 'B', '99810006', null),
  ( 7, 'Ricardo May Couoh',         'R3', 'B', '99810007', null),
  ( 8, 'Karla Itzel Kú Mena',       'R2', 'B', '99810008', 25),   -- rotante de otro hospital
  ( 9, 'Emilio Caamal Yam',         'R1', 'B', '99810009', null),
  (10, 'Paola Interián Can',        'R1', 'B', '99810010', null),
  (11, 'Gerardo Novelo Chablé',     'R4', 'C', '99810011', null),
  (12, 'Fernanda Cocom Tzuc',       'R3', 'C', '99810012', null),  -- de vacaciones
  (13, 'Alonso Ruiz Pool',          'R2', 'C', '99810013', null),
  (14, 'Diana Euán Xool',           'R2', 'C', '99810014', null),
  (15, 'Mauricio Cen Tamayo',       'R1', 'C', '99810015', null),
  (16, 'Natalia Itzá Medina',       'R4', 'D', '99810016', null),
  (17, 'Óscar Puc Chuc',            'R3', 'D', '99810017', null),
  (18, 'Brenda Moo Canché',         'R2', 'D', '99810018', null),
  (19, 'Héctor Batún Kantún',       'R1', 'D', '99810019', 40),   -- rotante
  (20, 'Ximena Ucán Dzib',          'R1', 'D', '99810020', null);

do $$
declare r demo_residentes; v_guardia uuid; v_nuevos uuid[] := '{}'; v_id uuid;
begin
  for r in select * from demo_residentes order by n loop
    continue when exists (select from public.residentes x where x.servicio_id = (select servicio from demo_ctx)
                                                           and x.matricula = r.matricula);
    select g.id into v_guardia from public.guardias g
     where g.servicio_id = (select servicio from demo_ctx) and lower(g.nombre) = lower(r.guardia) and g.activa;
    v_id := app.fn_alta_residente(r.nombre, r.grado, v_guardia, r.matricula, r.rotante_dias is not null,
                                  app.fecha_merida(now()) + r.rotante_dias);
    v_nuevos := v_nuevos || v_id;
  end loop;
  -- La guardia de cada uno rige desde el arranque de la rotación (no solo desde hoy), para que el
  -- calendario y el relevo de ayer los tengan. Ajuste de fecha acotado, auditado.
  if cardinality(v_nuevos) > 0 then
    alter table public.guardia_asignaciones disable trigger antes;
    alter table public.guardia_asignaciones disable trigger tocar;
    update public.guardia_asignaciones set desde = app.dia_de_guardia(now()) - 13
     where residente_id = any (v_nuevos) and anulado_en is null and hasta is null;
    alter table public.guardia_asignaciones enable trigger antes;
    alter table public.guardia_asignaciones enable trigger tocar;
  end if;
  -- Fernanda Cocom (guardia C) de vacaciones: falta en su guardia.
  insert into public.ausentismos (id, unidad_id, servicio_id, personal_id, tipo, desde, hasta, nota)
  select pg_temp.demo_fijo('ausencia:residente12'), c.unidad, c.servicio, x.personal_id, 'vacaciones',
         app.fecha_merida(now()) - 3, app.fecha_merida(now()) + 11, 'Vacaciones de residente'
    from demo_ctx c join public.residentes x on x.servicio_id = c.servicio and x.matricula = '99810012'
  on conflict (id) do nothing;
end $$;

create or replace function pg_temp.demo_residente(n int) returns uuid language sql stable as $$
  select x.personal_id from public.residentes x join demo_residentes r on r.matricula = x.matricula
   where r.n = ((demo_residente.n - 1) % 20) + 1 and x.servicio_id = (select servicio from demo_ctx)
$$;

-- ── 5. Corridas anteriores ─────────────────────────────────────────────────────
-- Si la corrida cambió, los internados de la demo de otras corridas se retiran «por error» (no
-- cuentan en nada) antes de sembrar la nueva. Los de esta corrida se quedan (idempotencia).
do $$
declare v_e uuid;
begin
  for v_e in
    select e.id from public.estancias e join public.pacientes p on p.id = e.paciente_id
     where e.servicio_id = (select servicio from demo_ctx) and e.egreso_en is null
       and p.nss ~ '^99[0-9]{2}7[0-9]{5}$'
       and substr(p.nss, 3, 2)::int <> (select corrida from demo_ctx) % 100
  loop
    -- Sus pendientes en «recabar» regresan a «pedir» antes de retirarlos (0401; como retirar.sql).
    perform app.fn_deshacer_pendiente(s.pendiente_id)
       from public.pendiente_solicitudes s
       join public.pendientes x on x.id = s.pendiente_id and x.estado = 'abierto'
      where s.estancia_id = v_e and s.deshecha_en is null;
    perform app.fn_retirar_por_error(v_e, 'Demo de una corrida anterior (se sembró otra)');
  end loop;
end $$;

-- ── 6. Pacientes ───────────────────────────────────────────────────────────────
-- n · grupo · nombre · sexo · edad · vía · servicio de la cama ajena · cama ajena · horas desde el
-- ingreso (o «guardia»: fracción de lo que va de la guardia, ver demo_ingreso_guardia) · CIE-10 ·
-- lado · complemento · crónicas · alergias (null = sin alergias conocidas) · anticoagulante · grave ·
-- médico tratante (1–10) · residente que lo atiende (1–20) · escenario.
-- grupo: piso (cama 301–330 libre, en orden de prioridad; si no queda cama, no se siembra), prestada
-- (paciente de Ortopedia en cama de otro servicio que se va a operar), otro (a cargo de otro
-- servicio), egresado.
drop table if exists pg_temp.demo_pacientes;
create temp table demo_pacientes (
  n int primary key, grupo text, nombre text, sexo public.sexo_paciente, edad int, via public.via_ingreso,
  servicio_ajeno text, cama_ajena text, horas numeric, guardia_f numeric, cie10 text, lado public.lado_diagnostico,
  complemento text, cronicas text[], alergias text[], anticoagulante text, grave text, tratante int, residente int,
  escenario text
);
insert into demo_pacientes values
-- Recién ingresados en esta guardia (o al final de la anterior si la actual acaba de empezar)
  ( 1, 'piso', 'Jonathan Alberto Canché Poot', 'M', 34, 'urgencias', null, null, null, 0.70, 'S82.8', 'derecho', 'Fractura bimaleolar de tobillo derecho', '{}', null, null, null, 1, 6, 'recien'),
  ( 2, 'piso', 'Rosa María Pech Uc', 'F', 61, 'urgencias', null, null, null, 0.45, 'S52.5', 'izquierdo', 'Fractura de radio distal izquierdo tipo Colles', '{hipertension}', '{}', null, null, 2, 7, 'recien_sin_contestar'),
  ( 3, 'piso', 'Eusebia Chan Dzul', 'F', 84, 'urgencias', null, null, null, 0.15, 'S72.0', 'izquierdo', 'Fractura subcapital de cadera izquierda, Garden IV', '{hipertension}', null, 'Apixabán', null, 1, 8, 'recien_labs_rx'),
  ( 4, 'piso', 'Santiago Herrera Uicab', 'M', 7, 'urgencias', null, null, null, 0.85, 'S42.4', 'izquierdo', 'Fractura supracondílea de húmero izquierdo, Gartland III', '{}', null, null, null, 3, 9, 'recien'),
  ( 5, 'piso', 'Kevin Josué Cauich May', 'M', 27, 'urgencias', null, null, null, 0.30, 'S72.3', 'derecho', 'Politraumatizado: fractura de diáfisis femoral derecha, fractura de ramas púbicas y TCE leve', '{}', null, null, 'Politraumatizado con TCE leve; vigilancia neurológica cada hora', 2, 10, 'politrauma'),
  ( 6, 'piso', 'Manuel Jesús Tzec Ek', 'M', 31, 'urgencias', null, null, 30, null, 'S82.2', 'izquierdo', 'Fractura de diáfisis de tibia izquierda expuesta, Gustilo II', '{}', null, null, null, 4, 6, 'falta_rx'),
  ( 7, 'piso', 'Anselmo Couoh Pech', 'M', 79, 'urgencias', null, null, 21, null, 'S72.1', 'derecho', 'Fractura pertrocantérea de cadera derecha', '{cardiopatia,hipertension}', null, 'Warfarina', null, 1, 7, 'vpo_cardiologia'),
  ( 8, 'piso', 'Ángel Gabriel Ucán Moo', 'M', 24, 'urgencias', null, null, null, 0.60, null, null, 'Fractura de 4.º y 5.º metacarpianos de mano derecha (aplastamiento en el trabajo)', '{}', null, null, null, 5, 8, 'sin_codigo'),
-- Protocolo incompleto en distintos puntos
  ( 9, 'piso', 'Felipe Neri Balam Tun', 'M', 52, 'urgencias', null, null, 50, null, 'S82.2', 'derecho', 'Fractura de diáfisis de tibia derecha, trazo oblicuo', '{diabetes}', null, null, null, 2, 11, 'vpa_infeccion'),
  (10, 'piso', 'Guadalupe Escalante Cetz', 'F', 68, 'urgencias', null, null, 96, null, 'S42.2', 'derecho', 'Fractura de húmero proximal derecho en tres partes', '{hipertension,tiroides}', '{penicilina}', null, null, 3, 12, 'falta_tele_interconsulta'),
  (11, 'piso', 'Rodrigo Mena Kantún', 'M', 45, 'urgencias', null, null, 98, null, 'S32.4', 'derecho', 'Fractura de acetábulo derecho, pared posterior', '{}', null, null, null, 1, 13, 'fuera_reciente'),
  (12, 'piso', 'Isidro Pool Chuc', 'M', 38, 'urgencias', null, null, 122, null, 'S32.0', null, 'Fractura de L1 por estallamiento, sin déficit neurológico', '{}', null, null, null, 6, 14, 'tercer_nivel'),
  (13, 'piso', 'Daniela Abigail Novelo Ruz', 'F', 22, 'urgencias', null, null, 26, null, 'S42.0', 'izquierdo', 'Fractura de tercio medio de clavícula izquierda, desplazada', '{}', null, null, null, 7, 15, 'falta_rx_lesion'),
-- Listos para programar
  (14, 'piso', 'Gonzalo Cetina Puc', 'M', 58, 'urgencias', null, null, 75, null, 'S52.5', 'derecho', 'Fractura de radio distal derecho, intraarticular', '{diabetes}', null, null, null, 1, 16, 'listo_con_recomendaciones'),
  (15, 'piso', 'Leticia Kuk Medina', 'F', 41, 'urgencias', null, null, 52, null, 'S82.6', 'izquierdo', 'Fractura de maléolo externo izquierdo, Weber B', '{}', '{sulfas}', null, null, 2, 17, 'listo'),
  (16, 'piso', 'Joaquín Euán Pacab', 'M', 33, 'urgencias', null, null, 100, null, 'S42.0', 'derecho', 'Fractura de clavícula derecha, tercio distal', '{}', null, null, null, 4, 18, 'listo_viejo'),
-- Les falta algo para programar, o algo los detiene
  (17, 'piso', 'Bernardo Chablé Canul', 'M', 81, 'urgencias', null, null, 146, null, 'S72.1', 'izquierdo', 'Fractura intertrocantérica de cadera izquierda', '{cardiopatia,diabetes}', null, 'Clopidogrel', null, 1, 19, 'detiene_valoracion'),
  (18, 'piso', 'Erick Daniel Yam Chi', 'M', 29, 'urgencias', null, null, 194, null, 'S72.3', 'izquierdo', 'Fractura conminuta de diáfisis femoral izquierda', '{}', null, null, null, 3, 20, 'detiene_material'),
  (19, 'piso', 'Ofelia Tamayo Batún', 'F', 57, 'urgencias', null, null, 218, null, 'S82.3', 'derecho', 'Fractura de pilón tibial derecho, Rüedi II', '{tiroides}', null, null, null, 5, 1, 'labs_por_vencer'),
  (20, 'piso', 'Herminia Ku Interián', 'F', 76, 'urgencias', null, null, 290, null, 'S72.0', 'derecho', 'Fractura de cuello femoral derecho', '{hipertension}', null, null, null, 2, 2, 'labs_vencidos'),
-- Programados
  (21, 'piso', 'Raymundo Dzib Cen', 'M', 50, 'urgencias', null, null, 72, null, 'S82.0', 'derecho', 'Fractura transversa de rótula derecha', '{hipertension}', null, null, null, 6, 3, 'programado_hoy'),
  (22, 'piso', 'Socorro Puc Novelo', 'F', 46, 'urgencias', null, null, 55, null, 'S82.1', 'izquierdo', 'Fractura de platillo tibial izquierdo, Schatzker II', '{}', null, 'Rivaroxabán', null, 1, 4, 'programado_manana'),
-- Posquirúrgicos
  (23, 'piso', 'Amalia Can Chan', 'F', 88, 'urgencias', null, null, 70, null, 'S72.0', 'izquierdo', 'Fractura de cuello femoral izquierdo', '{hipertension,otra}', null, null, 'Anemia aguda posquirúrgica (Hb 7.4); transfusión en curso', 3, 5, 'operado_hoy_grave'),
  (24, 'piso', 'Julio César Mukul Ek', 'M', 36, 'urgencias', null, null, 75, null, 'S82.6', 'derecho', 'Fractura bimaleolar de tobillo derecho', '{}', null, null, null, 4, 6, 'prealta'),
  (25, 'piso', 'Patricia Uitz Canché', 'F', 63, 'urgencias', null, null, 100, null, 'S52.5', 'izquierdo', 'Fractura de radio distal izquierdo tipo Smith', '{diabetes}', null, null, null, 5, 7, 'listo_alta'),
  (26, 'piso', 'Hilario Cocom Cab', 'M', 44, 'urgencias', null, null, 150, null, 'S42.3', 'derecho', 'Fractura de diáfisis humeral derecha (caída de andamio en el trabajo)', '{}', null, null, null, 6, 8, 'evolucion_sin_actualizar'),
  (27, 'piso', 'Concepción May Pat', 'F', 91, 'urgencias', null, null, 260, null, 'S72.1', 'derecho', 'Fractura pertrocantérea de cadera derecha', '{hipertension,cardiopatia}', null, null, null, 2, 9, 'alta_demorada'),
  (28, 'piso', 'Nicolás Chi Kumul', 'M', 52, 'urgencias', null, null, 384, null, 'T84.6', 'izquierdo', 'Osteomielitis de tibia izquierda con infección del clavo centromedular', '{diabetes}', null, null, null, 1, 10, 'osteomielitis_reingreso'),
  (29, 'piso', 'Armando Pacheco Dzul', 'M', 35, 'consulta_externa', null, null, 28, null, 'T84.1', 'izquierdo', 'Retiro de material de osteosíntesis de tobillo izquierdo (tornillo aflojado)', '{}', null, null, null, 7, 11, 'retiro_material'),
  (30, 'piso', 'Teodoro Ek Cauich', 'M', 58, 'urgencias', null, null, 76, null, 'S22.0', null, 'Fractura de T11 por compresión, manejo conjunto con Neurocirugía', '{hipertension}', null, null, null, 8, 12, 'manejo_conjunto'),
-- Relleno (si quedan camas libres)
  (31, 'piso', 'Margarita Poot Chim', 'F', 39, 'urgencias', null, null, 46, null, 'S93.0', 'derecho', 'Luxación de tobillo derecho reducida en urgencias', '{}', null, null, null, 10, 13, 'listo'),
  (32, 'piso', 'Abraham Tun Ucán', 'M', 19, 'urgencias', null, null, 20, null, 'S62.0', 'derecho', 'Fractura de escafoides derecho', '{}', null, null, null, 8, 14, 'recien_labs_rx'),
  (33, 'piso', 'Claudia Interián Sosa', 'F', 66, 'urgencias', null, null, 34, null, 'S92.0', 'izquierdo', 'Fractura de calcáneo izquierdo, Sanders III', '{diabetes,hipertension}', null, null, null, 10, 15, 'falta_vpo_vpa'),
-- Pacientes de Ortopedia en cama prestada de otros servicios (se van a operar)
  (41, 'prestada', 'Francisca Chuc Pool', 'F', 80, 'otro_servicio', 'Cirugía General', '412', 44, null, 'S72.0', 'derecho', 'Fractura de cuello femoral derecho', '{diabetes,hipertension}', null, null, null, 1, 16, 'vpo_glucosa'),
  (42, 'prestada', 'Martha Elena Rosado Can', 'F', 55, 'otro_servicio', 'Medicina Interna', '214', 22, null, 'S52.5', 'derecho', 'Fractura de radio distal derecho conminuta', '{}', null, null, null, 2, 17, 'recien_labs_rx'),
  (43, 'prestada', 'Pedro Pablo Kú Chi', 'M', 29, 'otro_servicio', 'Ginecología', '508', 74, null, 'S82.6', 'izquierdo', 'Fractura de maléolo externo izquierdo', '{}', null, null, null, 3, 18, 'listo'),
  (44, 'prestada', 'Esperanza Uc May', 'F', 72, 'otro_servicio', 'Cirugía General', null, 9, null, 'S42.2', 'izquierdo', 'Fractura de húmero proximal izquierdo en dos partes', '{tiroides}', null, null, null, 4, 19, 'recien'),
  (45, 'prestada', 'Celestino Pat Euán', 'M', 83, 'otro_servicio', 'Medicina Interna', '220', 122, null, 'S72.1', 'izquierdo', 'Fractura pertrocantérea de cadera izquierda', '{diabetes,cardiopatia}', null, null, null, 1, 20, 'detiene_metabolico'),
-- Cierre de valoraciones (0467–0470): la pelota en cada mano, la decisión del jefe y los bordes
  (46, 'prestada', 'Saturnino Canul Xool', 'M', 86, 'otro_servicio', 'Medicina Interna', '216', 70, null, 'S72.0', 'izquierdo', 'Fractura de cuello femoral izquierdo', '{cardiopatia,hipertension}', null, null, null, 2, 1, 'no_candidato'),
  (47, 'prestada', 'Agustina Dzul Poot', 'F', 82, 'otro_servicio', 'Cirugía General', '414', 80, null, 'S72.1', 'derecho', 'Fractura subtrocantérica de cadera derecha, inestable', '{cardiopatia}', null, null, null, 3, 2, 'urgencia_riesgo'),
  (48, 'prestada', 'Ramiro Chan Cauich', 'M', 47, 'consulta_externa', null, '510', 60, null, 'S82.6', 'derecho', 'Fractura de maléolo externo derecho, consolidación viciosa', '{}', null, null, null, 4, 3, 'vpo_antigua'),
  (49, 'prestada', 'Rosalía Ek Tun', 'F', 71, 'otro_servicio', 'Medicina Interna', '222', 40, null, 'S42.2', 'izquierdo', 'Fractura de húmero proximal izquierdo en cuatro partes', '{diabetes}', null, null, null, 5, 4, 'vpo_espera_interna'),
  (50, 'prestada', 'Bartolo Puc Chim', 'M', 77, 'otro_servicio', 'Cirugía General', '416', 90, null, 'S72.1', 'izquierdo', 'Fractura pertrocantérea de cadera izquierda', '{cardiopatia}', null, null, null, 6, 5, 'no_se_pudo'),
-- «Iniciar protocolo quirúrgico» (0510): el infectado en evolución con antibiótico que no mejora;
-- entró sin protocolo (manejo médico) y hoy se decide operarlo.
  (53, 'prestada', 'Wilberth Antonio Pech Cauich', 'M', 49, 'urgencias', null, '226', 70, null, 'M00.9', 'derecho', 'Artritis séptica de rodilla derecha', '{diabetes}', null, null, null, 8, 6, 'infectado_antibiotico'),
-- «Dar de alta» (0530): en evolución y al corriente (sin pendientes, sin protocolo, sin cirugía);
-- en el pase y en la ficha aparece «Dar de alta» (Ángel, 4 dic: «el de la 230, fractura de C6»).
  (54, 'prestada', 'Leonardo Javier Cimé Ek', 'M', 58, 'urgencias', null, '228', 80, null, 'S12.2', null, 'Fractura de C6 estable, manejo con collarín', '{hipertension}', null, null, null, 9, 7, 'al_corriente'),
-- A cargo de otro servicio · manejo conjunto (0556): la 230 con Medicina Interna, al corriente
-- (actualizada hoy); en la ficha, «Ortopedia termina: pasa a cargo de Medicina Interna» y «Ya no
-- hay manejo conjunto» (Ángel, 4 dic).
  (51, 'otro', 'Dolores Cab Couoh', 'F', 72, 'otro_servicio', 'Medicina Interna', '230', 60, null, 'S12.2', null, 'Fractura de C6 estable, manejo con collarín', '{hipertension}', null, null, null, 7, 1, 'conjunto_al_corriente'),
  (52, 'otro', 'Sebastián Moo Pech', 'M', 67, 'otro_servicio', 'UCI', 'UCI-4', 30, null, 'S32.7', null, 'Fractura de pelvis en libro abierto con fractura de sacro', '{}', null, null, 'Choque hipovolémico; intubado en UCI', 5, 2, 'a_cargo_grave'),
-- Egresados (no ocupan cama al final)
  (61, 'egresado', 'Yolanda Chim Balam', 'F', 29, 'urgencias', null, null, 30, null, 'S82.6', 'derecho', 'Fractura de maléolo externo derecho', '{}', null, null, null, 4, 3, 'egreso_hoy');

-- Ingreso de un paciente por la misma función que usa la app. Devuelve la estancia o null si no
-- hay cama (grupo piso) o si ya existía (en ese caso no se repite nada de él).
create or replace function pg_temp.demo_ingresar(p demo_pacientes, p_ingreso timestamptz, out estancia uuid, out nueva boolean)
language plpgsql as $f$
declare
  r jsonb;
  v_cama text;
  v_nss text := '99' || lpad(((select corrida from demo_ctx) % 100)::text, 2, '0') || '7' || lpad(p.n::text, 5, '0');
  v_anio int := extract(year from app.fecha_merida(p_ingreso))::int - p.edad;
begin
  select e.id into estancia from public.estancias e where e.clave_idempotencia = pg_temp.demo_clave('paciente:' || p.n);
  nueva := estancia is null;
  if not nueva then return; end if;
  if p.grupo in ('piso', 'egresado') then
    select c.identificador into v_cama
      from public.camas c
     where c.servicio_id = (select servicio from demo_ctx) and c.activa and c.identificador ~ '^3[0-3][0-9]$'
       and c.identificador::int between 301 and 330
       and not exists (select from public.estancias e where e.servicio_id = c.servicio_id and e.egreso_en is null
                          and not e.cama_ajena and upper(e.cama) = upper(c.identificador))
     order by c.identificador::int limit 1;
    if v_cama is null then
      raise notice 'Sin cama libre para el paciente % de la demo: no se siembra', p.n;
      nueva := false;
      return;
    end if;
  else
    v_cama := p.cama_ajena;
  end if;
  r := app.fn_ingresar_paciente(
    p_clave_idempotencia => pg_temp.demo_clave('paciente:' || p.n),
    p_nombre_completo => p.nombre, p_via_ingreso => p.via,
    p_via_ingreso_detalle => p.servicio_ajeno,
    p_nss => v_nss,
    p_agregado => (1 + p.n % 4)::text || p.sexo::text || v_anio::text || (array['OR', 'ES', 'PE'])[1 + p.n % 3],
    p_edad_al_ingreso => p.edad, p_sexo => p.sexo, p_cama => v_cama, p_ingreso_en => p_ingreso,
    -- Desde 1137 la base exige el código al ingresar: el paciente «sin código» (8) ingresa con uno
    -- de paso (S62.4, varios metacarpianos, derecho) y, ya ingresado, se le quita (más abajo).
    p_diagnostico_cie10 => coalesce(p.cie10, 'S62.4'),
    p_lado => case when p.cie10 is null then 'derecho'::public.lado_diagnostico else p.lado end,
    p_diagnostico_texto => p.complemento,
    p_comorbilidades => coalesce(p.cronicas, '{}'),
    p_comorbilidad_otra => case when 'otra' = any (p.cronicas) then 'Enfermedad renal crónica' end,
    p_alergias => coalesce(p.alergias, '{}'), p_sin_alergias_conocidas => p.alergias is null,
    p_anticoagulante => p.anticoagulante is not null, p_anticoagulante_detalle => p.anticoagulante,
    p_grave => p.grave is not null and p.grupo <> 'otro', p_grave_motivo => case when p.grupo <> 'otro' then p.grave end,
    p_estudios_imagen => case when p.cie10 ~ '^(S12|S22|S32)' then '{radiografia,tac}'::text[] else '{radiografia}'::text[] end,
    p_requiere_protocolo => case when p.grupo = 'otro' or p.escenario in ('tercer_nivel', 'infectado_antibiotico', 'al_corriente') then false
                                 when p.via in ('consulta_externa', 'otro_servicio') then true end,
    p_medico_tratante_id => case when p.via = 'consulta_externa' then pg_temp.demo_medico(p.tratante) end,
    p_manejo_inicial => case when p.escenario like 'recien%' or p.escenario in ('politrauma', 'sin_codigo')
                             then 'Inmovilización con férula; analgesia; elevación' end,
    p_envio_tercer_nivel => p.escenario = 'tercer_nivel',
    p_envio_tercer_nivel_en => case when p.escenario = 'tercer_nivel'
                                    then pg_temp.demo_acotar(p_ingreso, p_ingreso + interval '20 hours') end,
    p_envio_tercer_nivel_folio => case when p.escenario = 'tercer_nivel' then 'REF-DEMO-' || lpad(p.n::text, 4, '0') end,
    p_sin_contestar => case when p.escenario = 'recien_sin_contestar' then array['alergias'] else '{}'::text[] end);
  estancia := (r ->> 'estancia_id')::uuid;
  -- Sin código en la tabla: queda como las estancias anteriores a 1137 (complemento sin código ni
  -- lado), igual que el 23 de supabase/seed/semilla.sql; así se ve el pendiente del código.
  if p.cie10 is null then
    update public.estancias set diagnostico_cie10 = null, lado = null
     where id = estancia and diagnostico_cie10 is not null;
  end if;
  -- Lo que falte del diagnóstico (código o complemento) queda como pendiente, como en la app.
  perform app.fn_pendientes_diagnostico(estancia);
  -- Reparto desigual de la carga por tratante (lo hace el jefe en la app).
  if (select medico_tratante_id from public.estancias where id = estancia) is distinct from pg_temp.demo_medico(p.tratante) then
    perform app.fn_reasignar_medico_tratante(estancia, pg_temp.demo_medico(p.tratante));
  end if;
  perform pg_temp.demo_fechar(estancia, p_ingreso, pg_temp.demo_residente(p.residente));
end $f$;

-- Pasos del protocolo prequirúrgico (los que se piden: laboratorios, Rx de la lesión, ECG, tele de
-- tórax, VPO y VPA). p_labs: cuándo se tomaron (null = no hay); se capturan 40 min después (o 40
-- min después del ingreso, si se trajeron de su unidad). Los demás pasos se reparten después de esa
-- captura y hasta p_hasta, en orden.
create or replace function pg_temp.demo_protocolo(
  p_e uuid, p_desde timestamptz, p_hasta timestamptz, p_autor uuid, p_pasos text[],
  p_labs timestamptz default null, p_hb numeric default 12.8, p_vpa text default 'apto'
) returns void language plpgsql as $f$
declare
  e public.estancias;
  i int := 0;
  k int := cardinality(p_pasos) + 1;
  paso text;
  t timestamptz;
  v_desde timestamptz := p_desde;
  v_id uuid;
begin
  select * into e from public.estancias where id = p_e;
  if p_labs is not null then
    t := pg_temp.demo_momento(p_e, greatest(p_labs, p_desde) + interval '40 minutes');
    v_desde := least(t, p_hasta);
    perform app.fn_capturar_laboratorios(
      p_estancia => p_e, p_hb => p_hb, p_tp_seg => 12.4, p_plaquetas => 236000,
      p_glucosa => case when 'diabetes' = any (e.comorbilidades) then 168 else 96 end,
      p_tsh => case when 'tiroides' = any (e.comorbilidades) then 2.1 end,
      p_tomado_en => pg_temp.demo_momento(p_e, p_labs, p_toma => true), p_contexto => 'prequirurgico',
      p_clave_idempotencia => pg_temp.demo_clave('labs:' || p_e));
    perform pg_temp.demo_fechar(p_e, t, p_autor);
  end if;
  foreach paso in array p_pasos loop
    i := i + 1;
    t := pg_temp.demo_momento(p_e, pg_temp.demo_entre(v_desde, p_hasta, i::numeric / k));
    if paso in ('vpo', 'vpa') then
      -- «Apto» va sin texto; con indicaciones es «Apto con recomendaciones», escritas a mano (0450).
      perform app.fn_capturar_valoracion(p_e, paso::public.tipo_valoracion,
        case when paso = 'vpa' then p_vpa
             when 'hipertension' = any (e.comorbilidades) then 'apto_con_recomendaciones'
             else 'apto' end::public.resultado_valoracion,
        app.fecha_merida(t), p_riesgo => case when paso = 'vpo' then 'Goldman II' else 'ASA II' end,
        p_nota => case when paso = 'vpa' and p_vpa = 'apto_con_recomendaciones'
                       then 'Vigilar presión arterial; reserva de 2 paquetes globulares'
                       when paso = 'vpo' and 'hipertension' = any (e.comorbilidades)
                       then 'Tomar antihipertensivo la mañana de la cirugía. Medias compresivas.' end,
        p_clave_idempotencia => pg_temp.demo_clave(paso || ':' || p_e));
    else
      v_id := pg_temp.demo_pend(p_e, paso::public.tipo_pendiente);
      if v_id is not null then
        perform app.fn_resolver_pendiente(v_id);
      end if;
    end if;
    perform pg_temp.demo_fechar(p_e, t, p_autor);
  end loop;
end $f$;

-- Cirugía como la dejaría el bloque de Quirófano (aún no existe): directo, auditado.
create or replace function pg_temp.demo_cirugia(
  p_e uuid, p_estado public.estado_cirugia, p_procedimiento text, p_entrada timestamptz default null,
  p_minutos int default 90, p_sangrado public.sangrado_cirugia default 'minimo', p_ml int default 80,
  p_cirujano uuid default null, p_origen public.origen_cirugia default 'piso'
) returns uuid language plpgsql as $f$
declare
  e public.estancias;
  v_id uuid := pg_temp.demo_clave('cirugia:' || p_e || ':' || p_procedimiento);
  v_entrada timestamptz := pg_temp.demo_momento(p_e, p_entrada);
  v_salida timestamptz := pg_temp.demo_momento(p_e, v_entrada + make_interval(mins => p_minutos));
  v_solicitada timestamptz;
begin
  select * into e from public.estancias where id = p_e;
  v_solicitada := pg_temp.demo_momento(p_e, e.ingreso_en + interval '3 hours');
  insert into public.cirugias
    (id, unidad_id, servicio_id, paciente_id, estancia_id, origen, solicitada_en, solicitante_id,
     diagnostico_cie10, diagnostico_texto, procedimiento_planeado_id, requiere_material, valoracion_preop, estado,
     cerrada_en, cerrada_por, cirujano_id, fue_la_planeada, procedimiento_realizado_id, sangrado, sangrado_ml, paciente_estable,
     entrada_quirofano, salida_quirofano, modalidad, creado_en)
  select v_id, e.unidad_id, e.servicio_id, e.paciente_id, e.id, p_origen,
         v_solicitada, e.medico_tratante_id,
         e.diagnostico_cie10, e.diagnostico_texto, pr.id, true,
         case when e.edad_al_ingreso > 45 or cardinality(e.comorbilidades) > 0 then 'si' else 'no_requiere' end::public.valoracion_preop,
         p_estado,
         case when p_estado = 'realizada' then pg_temp.demo_momento(p_e, v_salida + interval '30 minutes') end,
         case when p_estado = 'realizada' then coalesce(p_cirujano, e.medico_tratante_id) end,
         case when p_estado = 'realizada' then coalesce(p_cirujano, e.medico_tratante_id) end,
         case when p_estado = 'realizada' then true end,
         case when p_estado = 'realizada' then pr.id end,
         case when p_estado = 'realizada' then p_sangrado end,
         case when p_estado = 'realizada' then p_ml end,
         case when p_estado = 'realizada' then true end,
         case when p_estado = 'realizada' then v_entrada end,
         case when p_estado = 'realizada' then v_salida end,
         case when p_estado = 'realizada' then 'hospitalizacion' end::public.modalidad_cirugia,
         v_solicitada
    from public.cat_procedimientos pr
   where pr.servicio_id = e.servicio_id and pr.nombre = p_procedimiento
  on conflict (id) do nothing;
  if not found then
    raise exception 'Procedimiento % no está en el catálogo del servicio', p_procedimiento;
  end if;
  return v_id;
end $f$;

-- El escenario de cada paciente, en orden cronológico (cada paso se fecha con demo_fechar).
create or replace function pg_temp.demo_escenario(p demo_pacientes, p_e uuid, p_ingreso timestamptz)
returns void language plpgsql as $f$
declare
  a uuid := pg_temp.demo_residente(p.residente);
  a2 uuid := pg_temp.demo_residente(p.residente + 5);
  todo text[] := array['rx_lesion', 'ecg', 'rx_torax', 'vpo', 'vpa'];
  t timestamptz;
  v_id uuid;
  v_cx uuid;
  r jsonb;
begin
  case p.escenario
  when 'recien', 'recien_sin_contestar' then
    null;  -- protocolo completo por hacer: laboratorios, Rx, ECG, tele, valoraciones
  when 'recien_labs_rx' then
    perform pg_temp.demo_protocolo(p_e, p_ingreso, now() - interval '20 minutes', a, array['rx_lesion'],
                                   p_ingreso + interval '45 minutes', 10.4);
  when 'politrauma' then
    perform pg_temp.demo_protocolo(p_e, p_ingreso, now() - interval '30 minutes', a, array['rx_lesion'],
                                   p_ingreso + interval '30 minutes', 9.1);
    -- Laboratorio fuera de los habituales (sale en «Laboratorios de la guardia» de la entrega).
    perform app.fn_agregar_laboratorio(p_e, 'Lactato sérico', '3.4', 'mmol/L',
                                       p_tomado_en => pg_temp.demo_momento(p_e, p_ingreso + interval '30 minutes', p_toma => true),
                                       p_clave_idempotencia => pg_temp.demo_clave('lab_libre:' || p.n));
    perform app.fn_crear_pendiente(p_e, 'donadores');
    perform app.fn_crear_pendiente(p_e, 'otro', 'TAC de cráneo de control a las 24 h');
    perform pg_temp.demo_fechar(p_e, now() - interval '25 minutes', a);
  when 'falta_rx' then
    perform pg_temp.demo_protocolo(p_e, p_ingreso, now() - interval '2 hours', a, array['ecg', 'rx_torax'],
                                   p_ingreso + interval '1 hour', 14.1);
  when 'falta_vpo_vpa' then
    perform pg_temp.demo_protocolo(p_e, p_ingreso, now() - interval '1 hour', a, array['rx_lesion', 'ecg', 'rx_torax'],
                                   p_ingreso + interval '1 hour', 11.6);
  when 'sin_codigo' then
    perform pg_temp.demo_protocolo(p_e, p_ingreso, now() - interval '15 minutes', a, array['rx_lesion'],
                                   p_ingreso + interval '30 minutes', 15.0);
  when 'falta_tele_interconsulta' then
    perform app.fn_crear_pendiente(p_e, 'otro', 'Interconsulta a Cardiología (soplo sistólico)');
    perform pg_temp.demo_fechar(p_e, p_ingreso + interval '2 hours', a);
    perform pg_temp.demo_protocolo(p_e, p_ingreso, now() - interval '20 hours', a, array['rx_lesion', 'ecg', 'vpa'],
                                   p_ingreso + interval '3 hours', 12.1);
  when 'fuera_reciente' then
    perform pg_temp.demo_protocolo(p_e, p_ingreso, now() - interval '50 hours', a, todo, p_ingreso + interval '2 hours', 11.9);
    v_id := pg_temp.demo_pend(p_e, 'programar_cirugia');
    perform app.fn_detener_programar(v_id, 'otro', 'Valoración por Cardiología (la pidió Anestesiología)');
    perform pg_temp.demo_fechar(p_e, now() - interval '46 hours', a2);
    t := pg_temp.demo_momento(p_e, now() - interval '95 minutes');
    -- Sale con su cama apartada (0191: con cama propia se contesta si se guarda).
    perform app.fn_sale_de_unidad(p_e, 'HGR No. 1 (prueba)', 'estudio', p_salio_en => t,
                                  p_clave_idempotencia => pg_temp.demo_clave('fuera:' || p.n),
                                  p_guarda_cama => true);
    perform pg_temp.demo_fechar(p_e, t, a);
  when 'tercer_nivel' then
    perform app.fn_cambiar_estado(p_e, 'en_evolucion', 'Espera de traslado a otra unidad (columna)');
    perform pg_temp.demo_fechar(p_e, p_ingreso + interval '20 hours', a);
    perform app.fn_crear_pendiente(p_e, 'otro', 'Llamar a la UMAE para confirmar fecha de traslado');
    perform pg_temp.demo_fechar(p_e, p_ingreso + interval '26 hours', a);
  when 'falta_rx_lesion' then
    perform pg_temp.demo_protocolo(p_e, p_ingreso, now() - interval '4 hours', a, array['ecg', 'rx_torax'],
                                   p_ingreso + interval '1 hour', 12.9);
  when 'listo', 'listo_con_recomendaciones', 'listo_viejo' then
    -- Listo con recomendaciones: VPA «Apto con recomendaciones» con su texto (y VPO con las suyas
    -- si es hipertenso). Listo viejo: listo desde hace días, sin nada que lo detenga («Sin tiempo
    -- quirúrgico» ya no es un motivo, 0466).
    perform pg_temp.demo_protocolo(p_e, p_ingreso, now() - interval '80 hours' * (p.escenario = 'listo_viejo')::int - interval '2 hours',
                                   a, todo, p_ingreso + interval '1 hour', 13.2,
                                   case when p.escenario = 'listo_con_recomendaciones' then 'apto_con_recomendaciones' else 'apto' end);
    if p.escenario = 'listo_con_recomendaciones' then
      -- «No aplica» con motivo, decidido por el jefe (historial).
      perform app.fn_crear_pendiente(p_e, 'lab_especial', 'Tiempos de coagulación');
      perform pg_temp.demo_fechar(p_e, p_ingreso + interval '2 hours', a);
      perform app.fn_decidir_pendiente(pg_temp.demo_pend(p_e, 'lab_especial'), 'no_aplica',
                                       'Anestesia no lo requiere: TP e INR en rango');
      perform pg_temp.demo_fechar(p_e, p_ingreso + interval '20 hours');
    end if;
  -- Cierre de valoraciones (0467–0470).
  when 'no_candidato', 'urgencia_riesgo' then
    -- Interna: «No es candidato a cirugía». La pelota es de la jefatura («Solo tú lo resuelves»).
    -- En la otra, el jefe ya decidió «Se opera aceptando el riesgo»: entra como urgencia.
    perform pg_temp.demo_protocolo(p_e, p_ingreso, now() - interval '40 hours', a,
                                   array['rx_lesion', 'ecg', 'rx_torax', 'vpa'], p_ingreso + interval '1 hour', 11.4);
    v_id := pg_temp.demo_pend(p_e, 'vpo');
    perform app.fn_pendiente_solicitar(v_id, pg_temp.demo_clave('vpo-sol:' || p_e));
    perform pg_temp.demo_fechar(p_e, now() - interval '36 hours', a);
    perform app.fn_valoracion_no_apta(v_id, 'Cardiopatía isquémica descompensada; riesgo quirúrgico prohibitivo',
                                      'no_candidato', p_clave => pg_temp.demo_clave('vpo-no:' || p_e));
    perform pg_temp.demo_fechar(p_e, now() - interval '20 hours', a2);
    if p.escenario = 'urgencia_riesgo' then
      perform app.fn_decidir_no_candidato(v_id, 'se_opera_con_riesgo',
        'Fractura inestable con dolor no controlable; la familia acepta el riesgo',
        p_clave => pg_temp.demo_clave('decide:' || p_e));
      perform pg_temp.demo_fechar(p_e, now() - interval '6 hours');
    end if;
  when 'vpo_antigua' then
    -- Valoración apta de hace 34 días (la trajo de consulta externa): avisa, no caduca ni bloquea.
    perform app.fn_capturar_valoracion(p_e, 'vpo', 'apto', app.fecha_merida(now()) - 34, p_riesgo => 'Goldman I',
                                       p_clave_idempotencia => pg_temp.demo_clave('vpo:' || p_e));
    perform pg_temp.demo_fechar(p_e, p_ingreso + interval '30 minutes', a);
    perform pg_temp.demo_protocolo(p_e, p_ingreso, now() - interval '30 hours', a,
                                   array['rx_lesion', 'ecg', 'rx_torax', 'vpa'], p_ingreso + interval '1 hour', 14.2);
  when 'vpo_espera_interna' then
    -- La VPO se pidió hace 30 h y Medicina interna no ha contestado: la pelota es suya.
    perform pg_temp.demo_protocolo(p_e, p_ingreso, now() - interval '32 hours', a,
                                   array['rx_lesion', 'ecg', 'rx_torax', 'vpa'], p_ingreso + interval '1 hour', 12.6);
    v_id := pg_temp.demo_pend(p_e, 'vpo');
    perform app.fn_pendiente_solicitar(v_id, pg_temp.demo_clave('vpo-sol:' || p_e));
    perform pg_temp.demo_fechar(p_e, now() - interval '30 hours', a);
    -- Un pendiente duplicado que anuló quien lo agregó (motivo «Repetido»; antes en «falta_vpa»,
    -- que ya no tiene paciente desde 0460).
    v_id := (app.fn_crear_pendiente(p_e, 'otro', 'Solicitar TAC de hombro')).id;
    perform pg_temp.demo_fechar(p_e, now() - interval '29 hours', a);
    perform app.fn_crear_pendiente(p_e, 'otro', 'Solicitar TAC del hombro izquierdo');
    perform pg_temp.demo_fechar(p_e, now() - interval '28 hours 56 minutes', a);
    perform app.fn_anular_pendiente(v_id, 'repetido');
    perform pg_temp.demo_fechar(p_e, now() - interval '28 hours 54 minutes', a);
  when 'no_se_pudo' then
    -- Interna pidió ecocardiograma y no hay en la unidad: «No se pudo: ecocardiograma. ¿Qué hacemos?»
    perform pg_temp.demo_protocolo(p_e, p_ingreso, now() - interval '60 hours', a,
                                   array['rx_lesion', 'ecg', 'rx_torax', 'vpa'], p_ingreso + interval '1 hour', 12.2);
    v_id := pg_temp.demo_pend(p_e, 'vpo');
    perform app.fn_pendiente_solicitar(v_id, pg_temp.demo_clave('vpo-sol:' || p_e));
    perform pg_temp.demo_fechar(p_e, now() - interval '56 hours', a);
    perform app.fn_valoracion_no_apta(v_id, 'Soplo sistólico; descartar estenosis aórtica', 'revalora', null,
      '[{"que":"estudio","estudio":"eco"}]', pg_temp.demo_clave('vpo-no:' || p_e));
    perform pg_temp.demo_fechar(p_e, now() - interval '40 hours', a2);
    perform app.fn_decidir_pendiente(pg_temp.demo_pend(p_e, 'estudio_gabinete'), 'no_aplica',
                                     'No hay ecocardiograma en la unidad');
    perform pg_temp.demo_fechar(p_e, now() - interval '9 hours', a2);
  -- La valoración que no se suelta (0460–0466): los tres recorridos a medio camino.
  when 'vpo_glucosa' then
    -- Interna la valoró no apta por la glucosa: pidió glucosa central y ajustar la insulina. La VPO
    -- sigue viva «en espera de» lo pedido; el laboratorio ya se pidió (la pelota es del estudio).
    perform pg_temp.demo_protocolo(p_e, p_ingreso, now() - interval '30 hours', a,
                                   array['rx_lesion', 'ecg', 'rx_torax', 'vpa'], p_ingreso + interval '1 hour', 12.4);
    v_id := pg_temp.demo_pend(p_e, 'vpo');
    perform app.fn_pendiente_solicitar(v_id, pg_temp.demo_clave('vpo-sol:' || p_e));
    perform pg_temp.demo_fechar(p_e, now() - interval '26 hours', a);
    perform app.fn_valoracion_no_apta(v_id, 'Glucosa de 286 mg/dL en ayuno', 'revalora', null,
      '[{"que":"laboratorios","texto":"Glucosa central en ayuno"},{"que":"indicaciones","texto":"Esquema de insulina de acción rápida"}]',
      pg_temp.demo_clave('vpo-no:' || p_e));
    perform pg_temp.demo_fechar(p_e, now() - interval '20 hours', a2);
    perform app.fn_resolver_pendiente(pg_temp.demo_pend(p_e, 'otro'), 'Indicado en hoja de enfermería');
    perform pg_temp.demo_fechar(p_e, now() - interval '19 hours', a2);
    perform app.fn_pendiente_solicitar(pg_temp.demo_pend(p_e, 'lab_especial'), pg_temp.demo_clave('glu-sol:' || p_e));
    perform pg_temp.demo_fechar(p_e, now() - interval '18 hours', a2);
  when 'vpo_cardiologia' then
    -- Interna pasó la VPO a Cardiología (ya no regresa); Cardiología pidió ecocardiograma (4-30-200 a
    -- Electrodiagnóstico) y enzimas cardiacas.
    perform pg_temp.demo_protocolo(p_e, p_ingreso, now() - interval '50 hours', a,
                                   array['rx_lesion', 'ecg', 'rx_torax'], p_ingreso + interval '1 hour', 11.8);
    v_id := pg_temp.demo_pend(p_e, 'vpo');
    perform app.fn_pendiente_solicitar(v_id, pg_temp.demo_clave('vpo-sol:' || p_e));
    perform pg_temp.demo_fechar(p_e, now() - interval '46 hours', a);
    perform app.fn_valoracion_no_apta(v_id, 'Soplo sistólico; FEVI desconocida', 'pasa_a_otro_servicio', 'Cardiología',
                                      p_clave => pg_temp.demo_clave('vpo-no:' || p_e));
    perform pg_temp.demo_fechar(p_e, now() - interval '40 hours', a);
    perform app.fn_pendiente_solicitar(v_id, pg_temp.demo_clave('vpo-sol2:' || p_e));
    perform pg_temp.demo_fechar(p_e, now() - interval '38 hours', a2);
    perform app.fn_valoracion_no_apta(v_id, 'Descartar valvulopatía antes de la cirugía', 'revalora', null,
      '[{"que":"estudio","estudio":"eco"},{"que":"laboratorios","texto":"Enzimas cardiacas"}]',
      pg_temp.demo_clave('vpo-no2:' || p_e));
    perform pg_temp.demo_fechar(p_e, now() - interval '20 hours', a2);
  when 'vpa_infeccion' then
    -- Anestesiología: no apta por infección de vías aéreas; antibiótico y que mejore. La revalora
    -- siempre Anestesiología.
    perform pg_temp.demo_protocolo(p_e, p_ingreso, now() - interval '28 hours', a,
                                   array['rx_lesion', 'ecg', 'rx_torax', 'vpo'], p_ingreso + interval '2 hours', 13.1);
    v_id := pg_temp.demo_pend(p_e, 'vpa');
    perform app.fn_pendiente_solicitar(v_id, pg_temp.demo_clave('vpa-sol:' || p_e));
    perform pg_temp.demo_fechar(p_e, now() - interval '24 hours', a);
    perform app.fn_valoracion_no_apta(v_id, 'Infección de vías aéreas superiores', 'revalora', null,
      '[{"que":"esperar"},{"que":"indicaciones","texto":"Amoxicilina con clavulanato 7 días"}]',
      pg_temp.demo_clave('vpa-no:' || p_e));
    perform pg_temp.demo_fechar(p_e, now() - interval '16 hours', a2);
    perform app.fn_resolver_pendiente(pg_temp.demo_pend(p_e, 'otro'), 'Indicado');
    perform pg_temp.demo_fechar(p_e, now() - interval '15 hours', a2);
    -- Un pendiente duplicado que anuló quien lo agregó (motivo «Repetido»). Era del escenario
    -- «falta_vpa» de este mismo paciente, que v2 cambió por éste; va al final para que el «otro» de
    -- arriba siga siendo la indicación que pidió Anestesiología.
    v_id := (app.fn_crear_pendiente(p_e, 'otro', 'Solicitar TAC de pierna')).id;
    perform pg_temp.demo_fechar(p_e, p_ingreso + interval '3 hours', a);
    perform app.fn_crear_pendiente(p_e, 'otro', 'Solicitar TAC de la pierna derecha');
    perform pg_temp.demo_fechar(p_e, p_ingreso + interval '3 hours 4 minutes', a);
    perform app.fn_anular_pendiente(v_id, 'repetido');
    perform pg_temp.demo_fechar(p_e, p_ingreso + interval '3 hours 6 minutes', a);
  when 'detiene_valoracion' then
    perform pg_temp.demo_protocolo(p_e, p_ingreso, now() - interval '100 hours', a, todo, p_ingreso + interval '1 hour', 11.2,
                                   'apto_con_recomendaciones');
    v_id := pg_temp.demo_pend(p_e, 'programar_cirugia');
    perform app.fn_detener_programar(v_id, 'otro', 'Valoración por Cardiología y suspender clopidogrel 5 días');
    perform pg_temp.demo_fechar(p_e, now() - interval '96 hours', a2);
  when 'detiene_material' then
    -- «Algo lo detiene · Material no disponible»: sigue en Listos con «Espera material · 3 d» y nace
    -- el pendiente de material de osteosíntesis.
    -- Joven sano: desde 0598 también trae su VPA (la preanestésica es para todo el que va a cirugía).
    perform pg_temp.demo_protocolo(p_e, p_ingreso, now() - interval '6 days', a, array['rx_lesion', 'ecg', 'rx_torax', 'vpa'],
                                   p_ingreso + interval '1 hour', 12.2);
    v_id := pg_temp.demo_pend(p_e, 'programar_cirugia');
    perform app.fn_detener_programar(v_id, 'material');
    perform pg_temp.demo_fechar(p_e, now() - interval '3 days', a2);
  when 'labs_por_vencer' then
    -- Laboratorios traídos de su unidad (tomados 18 días antes del ingreso): vencen en 3 días.
    perform pg_temp.demo_protocolo(p_e, p_ingreso, now() - interval '5 days', a, todo,
                                   (app.fecha_merida(now()) - 27)::timestamp at time zone (select zona from demo_ctx) + interval '9 hours', 12.6);
  when 'labs_vencidos' then
    -- Se capturaron vigentes al ingreso (cerraron «Pedir laboratorios» y nació «Programar»); la toma
    -- era de hace 33 días (traída de su unidad): hoy están vencidos. La función no acepta fechar una
    -- toma ya vencida como si no lo estuviera, así que se captura y luego se lleva la toma a su
    -- fecha (ajuste acotado, auditado); al recalcular, a «Programar» le falta y renace
    -- «Pedir laboratorios · los anteriores vencieron».
    perform pg_temp.demo_protocolo(p_e, p_ingreso, now() - interval '9 days', a, todo, p_ingreso + interval '1 hour', 12.0);
    alter table public.laboratorios disable trigger fila_fija;
    alter table public.laboratorios disable trigger tocar;
    alter table public.baterias_laboratorio disable trigger inmutable;
    update public.laboratorios set tomado_en = tomado_en - (tomado_en - (now() - interval '33 days')) where estancia_id = p_e;
    update public.baterias_laboratorio set tomado_en = now() - interval '33 days' where estancia_id = p_e;
    alter table public.laboratorios enable trigger fila_fija;
    alter table public.laboratorios enable trigger tocar;
    alter table public.baterias_laboratorio enable trigger inmutable;
    perform app.recalcular_estado(p_e);
    perform pg_temp.demo_fechar(p_e, app.fecha_merida(now())::timestamp at time zone (select zona from demo_ctx)
                                     + interval '2 minutes');
  when 'programado_hoy', 'programado_manana' then
    perform pg_temp.demo_protocolo(p_e, p_ingreso, now() - interval '20 hours', a, todo, p_ingreso + interval '1 hour', 13.6);
    v_cx := pg_temp.demo_cirugia(p_e, 'programada',
              case when p.escenario = 'programado_hoy' then 'RAFI de rótula' else 'RAFI de platillo tibial' end);
    perform app.fn_preparar_cirugia(v_cx, app.fecha_merida(now()) + (p.escenario = 'programado_manana')::int);
    perform pg_temp.demo_fechar(p_e, now() - interval '18 hours');
    if p.escenario = 'programado_hoy' then
      perform app.fn_marcar_preparacion(v_cx, 'ayuno');
      perform app.fn_marcar_preparacion(v_cx, 'cruzar_paquetes');
      perform pg_temp.demo_fechar(p_e, now() - interval '8 hours', a);
    end if;
  when 'operado_hoy_grave', 'prealta', 'listo_alta', 'evolucion_sin_actualizar', 'alta_demorada', 'egreso_hoy' then
    t := case p.escenario
           when 'operado_hoy_grave' then now() - interval '9 hours'
           when 'prealta' then now() - interval '22 hours'
           when 'listo_alta' then now() - interval '68 hours'
           when 'evolucion_sin_actualizar' then now() - interval '100 hours'
           when 'alta_demorada' then now() - interval '230 hours'
           else now() - interval '20 hours' end;
    perform pg_temp.demo_protocolo(p_e, p_ingreso, t - interval '3 hours', a, todo, p_ingreso + interval '1 hour', 12.4);
    v_cx := pg_temp.demo_cirugia(p_e, 'realizada',
              case p.escenario when 'operado_hoy_grave' then 'Hemiartroplastia de cadera'
                               when 'prealta' then 'RAFI de tobillo' when 'listo_alta' then 'RAFI de radio distal'
                               when 'evolucion_sin_actualizar' then 'RAFI de húmero'
                               when 'alta_demorada' then 'Clavo cefalomedular de fémur proximal'
                               else 'RAFI de tobillo' end,
              t, case when p.escenario in ('operado_hoy_grave', 'alta_demorada') then 120 else 85 end,
              (case when p.escenario = 'operado_hoy_grave' then 'importante' else 'moderado' end)::public.sangrado_cirugia,
              case when p.escenario = 'operado_hoy_grave' then 450 else 150 end,
              pg_temp.demo_medico(p.tratante % 10 + 1));
    perform pg_temp.demo_fechar(p_e, t + interval '2 hours 30 minutes', a);
    -- Salida del operado
    perform app.fn_salida_operado(p_e,
      case p.escenario when 'prealta' then 'prealta' when 'listo_alta' then 'alta' when 'egreso_hoy' then 'alta'
                       when 'alta_demorada' then 'alta' else 'en_evolucion' end::public.salida_operado,
      case p.escenario when 'operado_hoy_grave' then 'Anemia aguda posquirúrgica; vigilancia'
                       when 'evolucion_sin_actualizar' then 'Neuropraxia radial posquirúrgica; vigilancia' end);
    -- (prealta: el reloj de 24 h corre desde la salida de quirófano: le quedan unas 3 h)
    t := case p.escenario when 'prealta' then now() - interval '19 hours' when 'listo_alta' then now() - interval '5 hours'
                          when 'operado_hoy_grave' then now() - interval '6 hours'
                          when 'evolucion_sin_actualizar' then now() - interval '76 hours'
                          when 'alta_demorada' then now() - interval '75 hours'
                          else now() - interval '4 hours' end;
    perform pg_temp.demo_fechar(p_e, t, a);
    if p.escenario = 'operado_hoy_grave' then
      perform app.fn_capturar_laboratorios(p_estancia => p_e, p_hb => 7.4,
        p_tomado_en => pg_temp.demo_momento(p_e, t + interval '2 hours', p_toma => true),
        p_contexto => 'posquirurgico', p_cirugia => v_cx, p_clave_idempotencia => pg_temp.demo_clave('hbpost:' || p.n));
      perform pg_temp.demo_fechar(p_e, t + interval '3 hours', a);
      perform app.fn_crear_pendiente(p_e, 'transfundir');
      perform pg_temp.demo_fechar(p_e, t + interval '3 hours 10 minutes', a);
      perform app.fn_actualizacion_diaria(p_e, 'sigue_igual', 'Transfundido un paquete; Hb de control pendiente',
                                          pg_temp.demo_clave('actualizacion:' || p.n));
      perform pg_temp.demo_fechar(p_e, now() - interval '30 minutes', a2);
    elsif p.escenario = 'prealta' then
      v_id := pg_temp.demo_pend(p_e, 'rx_control');
      if v_id is not null then
        perform app.fn_resolver_pendiente(v_id);
        perform pg_temp.demo_fechar(p_e, now() - interval '18 hours', a);
      end if;
    elsif p.escenario = 'listo_alta' then
      v_id := pg_temp.demo_pend(p_e, 'rx_control');
      if v_id is not null then
        perform app.fn_resolver_pendiente(v_id);
        perform pg_temp.demo_fechar(p_e, now() - interval '4 hours', a);
      end if;
      perform app.fn_crear_pendiente(p_e, 'curacion');
      perform pg_temp.demo_fechar(p_e, now() - interval '3 hours', a);
      perform app.fn_decidir_pendiente(pg_temp.demo_pend(p_e, 'curacion'), 'no_aplica', 'Herida limpia y cerrada; sin apósito');
      perform pg_temp.demo_fechar(p_e, now() - interval '2 hours');
    elsif p.escenario = 'evolucion_sin_actualizar' then
      perform app.fn_actualizacion_diaria(p_e, 'mejoro', 'Recupera extensión de muñeca',
                                          pg_temp.demo_clave('actualizacion:' || p.n || ':1'));
      perform pg_temp.demo_fechar(p_e, now() - interval '52 hours', a2);
      -- Incapacidad por riesgo de trabajo (sin pantalla aún; directo, auditado).
      insert into public.incapacidades (id, unidad_id, servicio_id, paciente_id, cirugia_id, tipo, inicio, capturada_por)
      select pg_temp.demo_clave('incapacidad:' || p.n), e.unidad_id, e.servicio_id, e.paciente_id, v_cx, 'riesgo_trabajo',
             app.fecha_merida(e.ingreso_en), pg_temp.demo_medico(p.tratante)
        from public.estancias e where e.id = p_e
      on conflict (id) do nothing;
    elsif p.escenario = 'alta_demorada' then
      v_id := pg_temp.demo_pend(p_e, 'rx_control');
      if v_id is not null then
        perform app.fn_resolver_pendiente(v_id);
        perform pg_temp.demo_fechar(p_e, now() - interval '70 hours', a);
      end if;
      -- La causa de ambulancia con el texto único del egreso y del embudo (1126).
      perform app.fn_cambiar_estado(p_e, 'alta_demorada', 'Sin ambulancia');
      perform pg_temp.demo_fechar(p_e, now() - interval '50 hours', a);
      perform app.fn_crear_pendiente(p_e, 'solicitar_ambulancia');
      perform pg_temp.demo_fechar(p_e, now() - interval '49 hours', a);
    elsif p.escenario = 'egreso_hoy' then
      r := app.fn_egresar_censo(p_e, 'alta', 'propios_medios', p_pendientes => 'no_aplican');
      -- Egresó en esta guardia (sale en «Altas» de la entrega).
      perform pg_temp.demo_fechar(p_e, greatest(app.guardia_desde() + interval '5 minutes', now() - interval '3 hours'), a);
    end if;
  when 'osteomielitis_reingreso' then
    perform pg_temp.demo_protocolo(p_e, p_ingreso, p_ingreso + interval '2 days', a, todo, p_ingreso + interval '1 hour', 10.9);
    v_cx := pg_temp.demo_cirugia(p_e, 'realizada', 'Lavado y desbridamiento quirúrgico', p_ingreso + interval '3 days',
                                 75, 'moderado', 200, pg_temp.demo_medico(p.tratante));
    perform pg_temp.demo_fechar(p_e, p_ingreso + interval '3 days 3 hours', a);
    perform app.fn_salida_operado(p_e, 'en_evolucion', 'Antibiótico intravenoso por 6 semanas (cultivo: S. aureus)');
    perform pg_temp.demo_fechar(p_e, p_ingreso + interval '4 days', a);
    v_id := pg_temp.demo_pend(p_e, 'rx_control');
    if v_id is not null then
      perform app.fn_resolver_pendiente(v_id);
      perform pg_temp.demo_fechar(p_e, p_ingreso + interval '5 days', a);
    end if;
    perform app.fn_crear_pendiente(p_e, 'curacion');
    perform pg_temp.demo_fechar(p_e, now() - interval '30 hours', a2);
    perform app.fn_actualizacion_diaria(p_e, 'mejoro', 'Afebril; herida con menos secreción',
                                        pg_temp.demo_clave('actualizacion:' || p.n));
    perform pg_temp.demo_fechar(p_e, now() - interval '13 hours', a2);
    t := pg_temp.demo_momento(p_e, now() - interval '10 hours');
    -- 7b. Lleva 10 h fuera y su cama se liberó al salir (0191): sigue en el censo, sin cama.
    perform app.fn_sale_de_unidad(p_e, 'HGR No. 1 (prueba)', 'interconsulta', p_motivo_texto => null, p_salio_en => t,
                                  p_clave_idempotencia => pg_temp.demo_clave('fuera:' || p.n),
                                  p_guarda_cama => false);
    perform pg_temp.demo_fechar(p_e, t, a2);
  when 'retiro_material' then
    perform pg_temp.demo_protocolo(p_e, p_ingreso, now() - interval '2 hours', a, array['rx_lesion', 'ecg', 'rx_torax', 'vpa'],
                                   p_ingreso + interval '1 hour', 14.6);
  when 'manejo_conjunto' then
    perform pg_temp.demo_protocolo(p_e, p_ingreso, p_ingreso + interval '20 hours', a, array['rx_lesion', 'ecg'],
                                   p_ingreso + interval '1 hour', 13.1);
    r := app.fn_pasa_a_otro_servicio(p_e, 'Neurocirugía', 'Manejo conjunto: valorar fijación', p_conserva => true);
    perform pg_temp.demo_fechar(p_e, p_ingreso + interval '30 hours', a);
    perform app.fn_actualizacion_diaria(p_e, 'sigue_igual', 'Neurocirugía decide manejo conservador con corsé',
                                        pg_temp.demo_clave('actualizacion:' || p.n));
    perform pg_temp.demo_fechar(p_e, now() - interval '40 minutes', a2);
  when 'detiene_metabolico' then
    perform pg_temp.demo_protocolo(p_e, p_ingreso, now() - interval '70 hours', a, todo, p_ingreso + interval '2 hours', 10.8,
                                   'apto_con_recomendaciones');
    v_id := pg_temp.demo_pend(p_e, 'programar_cirugia');
    perform app.fn_detener_programar(v_id, 'otro', 'Control de glucosa antes de programar (lo pidió Medicina Interna)');
    perform pg_temp.demo_fechar(p_e, now() - interval '66 hours', a2);
  when 'infectado_antibiotico' then
    -- Manejo médico desde el ingreso: laboratorios del día de llegada, antibiótico intravenoso y
    -- una actualización por día. No mejora: aquí se usa «Iniciar protocolo quirúrgico» (no se
    -- siembra el inicio: lo hace quien prueba la demo).
    perform pg_temp.demo_protocolo(p_e, p_ingreso, p_ingreso + interval '2 hours', a, '{}',
                                   p_ingreso + interval '1 hour', 12.2);
    perform app.fn_actualizacion_diaria(p_e, 'sigue_igual', 'Antibiótico IV (ceftriaxona + vancomicina); persiste fiebre',
                                        pg_temp.demo_clave('actualizacion:' || p.n || ':1'));
    perform pg_temp.demo_fechar(p_e, p_ingreso + interval '26 hours', a2);
    perform app.fn_actualizacion_diaria(p_e, 'empeoro', 'Sin mejoría con antibiótico: más derrame y dolor; valorar lavado',
                                        pg_temp.demo_clave('actualizacion:' || p.n || ':2'));
    perform pg_temp.demo_fechar(p_e, now() - interval '50 minutes', a);
  when 'al_corriente' then
    -- Manejo conservador desde el ingreso, sin protocolo: labs del día de llegada, todo lo del
    -- ingreso hecho y la actualización de hoy («Mejoró»). Nada vivo: «Dar de alta» a la vista (no
    -- se siembra el alta: la inicia quien prueba la demo).
    perform pg_temp.demo_protocolo(p_e, p_ingreso, p_ingreso + interval '2 hours', a, '{}',
                                   p_ingreso + interval '1 hour', 13.4);
    for v_id in select x.id from public.pendientes x where x.estancia_id = p_e and x.estado = 'abierto' loop
      perform app.fn_resolver_pendiente(v_id);
    end loop;
    perform pg_temp.demo_fechar(p_e, p_ingreso + interval '3 hours', a);
    perform app.fn_actualizacion_diaria(p_e, 'mejoro', 'Sin dolor; tolera la vía oral; sin déficit neurológico',
                                        pg_temp.demo_clave('actualizacion:' || p.n));
    perform pg_temp.demo_fechar(p_e, now() - interval '35 minutes', a);
  when 'conjunto_al_corriente', 'a_cargo_grave' then
    r := app.fn_a_cargo_otro_servicio(p_e,
           case p.escenario when 'a_cargo_grave' then 'Choque hipovolémico; manejo en UCI' else 'Neumonía adquirida en la comunidad' end,
           p.servicio_ajeno);
    perform pg_temp.demo_fechar(p_e, p_ingreso + interval '30 minutes', a);
    if p.escenario = 'a_cargo_grave' then
      perform app.fn_marcar_grave(p_e, true, p.grave);
      perform pg_temp.demo_fechar(p_e, p_ingreso + interval '1 hour', a);
      perform app.fn_actualizacion_diaria(p_e, 'empeoro', 'Sigue intubado; requiere segunda transfusión',
                                          pg_temp.demo_clave('actualizacion:' || p.n));
      perform pg_temp.demo_fechar(p_e, now() - interval '1 hour', a2);
    else
      -- Manejo conjunto al corriente: se actualizó en esta guardia (no sale en «Sin actualizar hoy»).
      perform app.fn_actualizacion_diaria(p_e, 'sigue_igual', 'Con antibiótico; afebril',
                                          pg_temp.demo_clave('actualizacion:' || p.n));
      perform pg_temp.demo_fechar(p_e, greatest(app.guardia_desde(), now() - interval '25 minutes'), a2);
    end if;
  end case;
end $f$;

-- Internamiento anterior del paciente del reingreso (clavo de tibia hace 46 días, egreso hace 31).
-- p_ingreso_actual: el del reingreso; el agregado (año de nacimiento) se calcula igual que en
-- demo_ingresar, o en los primeros días de enero serían dos pacientes distintos y no un reingreso.
create or replace function pg_temp.demo_estancia_previa(p demo_pacientes, p_ingreso_actual timestamptz)
returns void language plpgsql as $f$
declare
  v_e uuid;
  v_ingreso timestamptz := now() - interval '46 days';
  v_cx uuid;
  r jsonb;
begin
  r := app.fn_ingresar_paciente(
    p_clave_idempotencia => pg_temp.demo_clave('paciente:' || p.n || ':previa'),
    p_nombre_completo => p.nombre, p_via_ingreso => 'urgencias',
    p_nss => '99' || lpad(((select corrida from demo_ctx) % 100)::text, 2, '0') || '7' || lpad(p.n::text, 5, '0'),
    p_agregado => (1 + p.n % 4)::text || p.sexo::text
                  || (extract(year from app.fecha_merida(p_ingreso_actual))::int - p.edad)::text
                  || (array['OR', 'ES', 'PE'])[1 + p.n % 3],
    p_edad_al_ingreso => p.edad, p_sexo => p.sexo, p_ingreso_en => v_ingreso,
    p_diagnostico_cie10 => 'S82.2', p_lado => 'izquierdo',
    p_diagnostico_texto => 'Fractura de diáfisis de tibia izquierda', p_comorbilidades => p.cronicas,
    p_sin_alergias_conocidas => true, p_estudios_imagen => '{radiografia}');
  v_e := (r ->> 'estancia_id')::uuid;
  if r ->> 'resultado' <> 'creada' then return; end if;
  perform pg_temp.demo_fechar(v_e, v_ingreso, pg_temp.demo_residente(p.residente + 3));
  perform pg_temp.demo_protocolo(v_e, v_ingreso, v_ingreso + interval '30 hours', pg_temp.demo_residente(p.residente + 3),
                                 array['rx_lesion', 'ecg', 'rx_torax', 'vpo', 'vpa'], v_ingreso + interval '1 hour', 13.0);
  v_cx := pg_temp.demo_cirugia(v_e, 'realizada', 'Clavo centromedular de tibia', v_ingreso + interval '2 days',
                               110, 'moderado', 180, pg_temp.demo_medico(p.tratante));
  perform pg_temp.demo_fechar(v_e, v_ingreso + interval '2 days 3 hours', pg_temp.demo_residente(p.residente + 3));
  perform app.fn_salida_operado(v_e, 'alta');
  perform pg_temp.demo_fechar(v_e, v_ingreso + interval '3 days', pg_temp.demo_residente(p.residente + 3));
  r := app.fn_egresar_censo(v_e, 'alta', 'propios_medios', p_pendientes => 'resueltos');
  perform pg_temp.demo_fechar(v_e, now() - interval '31 days', pg_temp.demo_residente(p.residente + 3));
end $f$;

-- 6a–6d. Pacientes por grupo, cada uno con su escenario. Grupos en orden: egresados (dejan su cama
-- libre), en cama de Ortopedia (piso), en cama prestada y a cargo de otro servicio.
do $$
declare
  p demo_pacientes;
  g text;
  v_ingreso timestamptz;
  x record;
begin
  foreach g in array array['egresado', 'piso', 'prestada', 'otro'] loop
    -- Si faltan camas (el jefe ocupa algunas de 301–330), los primeros en quedarse fuera son el
    -- relleno (31–33) y luego los escenarios repetidos (6, 13, 29).
    for p in select * from demo_pacientes where grupo = g
              order by case when n >= 31 then 3 when n in (6, 13, 29) then 2 else 1 end, n loop
      v_ingreso := case when p.guardia_f is not null then pg_temp.demo_ingreso_guardia(p.guardia_f)
                        else now() - make_interval(secs => p.horas * 3600) end;
      if p.escenario = 'osteomielitis_reingreso'
         and not exists (select from public.estancias where clave_idempotencia = pg_temp.demo_clave('paciente:' || p.n)) then
        -- Su internamiento anterior (clavo de tibia hace 46 días, egreso hace 31): el actual es reingreso.
        perform pg_temp.demo_estancia_previa(p, v_ingreso);
      end if;
      select * into x from pg_temp.demo_ingresar(p, v_ingreso);
      if x.nueva then
        perform pg_temp.demo_escenario(p, x.estancia, v_ingreso);
      end if;
    end loop;
  end loop;
end $$;

-- ── 7. Rama f1-fuera-cama (0191–0194) ──────────────────────────────────────────
--   7a. Pacientes de Ortopedia esperando cama en Urgencias (sin cama: la espera la abre el
--       ingreso, desde su llegada): uno reciente, uno de más de 12 h (el umbral del HGR, 0217),
--       uno de varios días y uno
--       grave, en «URG» o en el lugar que usa el personal (app.fn_espera_cama). El de varios
--       días no supo su hora de llegada: cuenta desde el ingreso, marcada aproximada (0195).
--   7a'. «Espera cama» en RECUPERACIÓN (0410, k1-espera-cama): dos operados de urgencia que nunca
--       tuvieron cama, uno reciente (2 h) y uno que ya pasó el umbral (14 h). Con lugar =
--       recuperación desde el ingreso: no cuentan en el indicador de espera en urgencias.
--   7b. Fuera de la unidad con la cama liberada: el escenario «interconsulta» de arriba
--       (fn_sale_de_unidad con p_guarda_cama => false).
-- Tipo de hospital (0205, 0217): si la unidad aún no lo tiene, HGR (segundo nivel). De él sale el
-- umbral de espera en Urgencias (12 h). Si el jefe ya lo eligió, no se toca. Lo hace la función del
-- jefe (auditada; retira un ajuste a mano del umbral, como cuando lo elige el jefe).
do $$
begin
  if (select u.tipo_hospital from public.unidades u where u.id = (select unidad from demo_ctx)) is null then
    perform app.fn_elegir_tipo_hospital('hgr');
  end if;
end $$;

insert into demo_pacientes values
  (71, 'urgencias', 'Gerardo Ek Tun', 'M', 45, 'urgencias', null, null, 1, null, 'S82.2', 'derecho', 'Fractura de diáfisis de tibia derecha cerrada', '{}', null, null, null, 3, 11, 'urg'),
  (72, 'urgencias', 'Leticia Balam Noh', 'F', 79, 'urgencias', null, null, 13, null, 'S72.0', 'derecho', 'Fractura de cuello femoral derecho, Garden III', '{hipertension}', null, null, null, 1, 12, 'urg'),
  (73, 'urgencias', 'Bernardo Caamal Yam', 'M', 58, 'urgencias', null, null, 52, null, 'S32.4', 'izquierdo', 'Fractura de acetábulo izquierdo', '{diabetes}', null, null, null, 2, 13, 'urg'),
  (74, 'urgencias', 'Ofelia Dzib Chablé', 'F', 86, 'urgencias', null, null, 4, null, 'S72.1', 'izquierdo', 'Fractura pertrocantérea de cadera izquierda', '{cardiopatia}', null, null, 'Fibrilación auricular con respuesta rápida', 1, 14, 'urg'),
  (75, 'urgencias', 'Mateo Poot Canul', 'M', 33, 'urgencias', null, null, 2, null, 'S82.1', 'derecho', 'Fractura de platillo tibial derecho; osteosíntesis de urgencia', '{}', null, null, null, 2, 15, 'rec'),
  (76, 'urgencias', 'Irma Tzuc Chan', 'F', 70, 'urgencias', null, null, 14, null, 'S72.3', 'izquierdo', 'Fractura de diáfisis femoral izquierda; enclavado de urgencia', '{hipertension}', null, null, null, 3, 16, 'rec');

do $$
declare
  p demo_pacientes;
  x record;
  v_ingreso timestamptz;
begin
  for p in select * from demo_pacientes where grupo = 'urgencias' order by n loop
    v_ingreso := now() - make_interval(secs => p.horas * 3600);
    -- Sin cama (grupo distinto de piso/egresado y sin cama ajena): el ingreso abre la espera.
    select * into x from pg_temp.demo_ingresar(p, v_ingreso);
    if x.nueva then
      -- (Lugar: urgencias, o recuperación en 7a'. Recién abierta: se corrige en el mismo tramo.)
      perform app.fn_espera_cama(x.estancia,
                                 case p.n when 72 then 'Pasillo 1' when 73 then 'Camilla 4'
                                          when 74 then 'Cama 10 de choque' when 76 then 'Cubículo 2' end,
                                 null, p.n = 73,
                                 case when p.escenario = 'rec' then 'recuperacion' else 'urgencias' end);
      perform pg_temp.demo_fechar(x.estancia, v_ingreso, pg_temp.demo_residente(p.residente));
    end if;
  end loop;
end $$;

-- ── 7c. Prioritarios del jefe (0380, h1) ───────────────────────────────────────
-- Tres, con las funciones del jefe (como en la app) y su reloj relativo a ahora (sin depender de
-- la hora): uno dirigido a un residente con nota (hasta 50 min, sin pasar de la creación de su
-- pendiente), uno «a quien lo tome» que ya lleva
-- más de dos horas (realerta, «sin tomar» para el jefe) y uno agregado como prioritario (hace
-- 10 min). Idempotente: clave determinista; el reloj se ajusta solo en lo recién marcado.
do $$
declare
  v_a uuid;
  v_b uuid;
  v_c uuid;
  r jsonb;
  v_ids uuid[] := '{}';
  v_min int[] := '{}';
  i int;
begin
  select x.id into v_a from public.pendientes x
    join public.estancias e on e.id = x.estancia_id and e.egreso_en is null
    join public.pacientes p on p.id = e.paciente_id and p.nss ~ '^99[0-9]{2}7[0-9]{5}$'
   where x.servicio_id = (select servicio from demo_ctx) and x.estado = 'abierto' and x.tipo = 'otro'
     and x.descripcion = 'TAC de cráneo de control a las 24 h'
   order by e.ingreso_en limit 1;
  select x.id into v_b from public.pendientes x
    join public.estancias e on e.id = x.estancia_id and e.egreso_en is null and e.cama is not null
    join public.pacientes p on p.id = e.paciente_id and p.nss ~ '^99[0-9]{2}7[0-9]{5}$'
   where x.servicio_id = (select servicio from demo_ctx) and x.estado = 'abierto'
     and x.tipo in ('curacion', 'donadores', 'transfundir', 'ecg') and x.id is distinct from v_a
     and x.creado_en < now() - interval '3 hours'
   order by array_position(array['curacion', 'donadores', 'transfundir', 'ecg'], x.tipo::text), e.ingreso_en, x.id
   limit 1;
  select e.id into v_c from public.estancias e
    join public.pacientes p on p.id = e.paciente_id and p.nss ~ '^99[0-9]{2}7[0-9]{5}$'
   where e.servicio_id = (select servicio from demo_ctx) and e.egreso_en is null and e.cama is not null
     and not e.cama_ajena and e.ingreso_en < now() - interval '1 day'
     and e.id not in (select y.estancia_id from public.pendientes y where y.id in (v_a, v_b))
   order by e.cama limit 1;
  if v_a is not null then
    r := app.fn_prioridad_marcar(v_a, 'antes del pase', pg_temp.demo_residente(1),
                                 pg_temp.demo_clave('prioritario:1'));
    v_ids := v_ids || (r ->> 'prioridad_id')::uuid;
    v_min := v_min || 50;
  end if;
  if v_b is not null then
    r := app.fn_prioridad_marcar(v_b, null, null, pg_temp.demo_clave('prioritario:2'));
    v_ids := v_ids || (r ->> 'prioridad_id')::uuid;
    v_min := v_min || 125;
  end if;
  if v_c is not null then
    r := app.fn_pendiente_prioritario_crear(v_c, 'otro', 'Hablar con la familia antes de la cirugía', null,
                                            null, pg_temp.demo_clave('prioritario:3'));
    -- El pendiente recién agregado nace hace 12 min (queda «del jefe», sin autor de residente).
    perform pg_temp.demo_fechar(v_c, now() - interval '12 minutes');
    v_ids := v_ids || (r ->> 'prioridad_id')::uuid;
    v_min := v_min || 10;
  end if;
  -- El reloj de cada prioritario recién marcado (y de su asignación) a «hace N min», sin pasar de
  -- la creación de su pendiente. Solo durante este UPDATE, sin la fila fija (la bitácora queda).
  if exists (select from public.pendiente_prioridades where id = any (v_ids) and marcada_en = now()) then
    alter table public.pendiente_prioridades disable trigger fija;
    alter table public.pendiente_asignaciones disable trigger fija;
    for i in 1 .. cardinality(v_ids) loop
      update public.pendiente_prioridades pr
         set marcada_en = least(now() - interval '1 minute',
                                greatest(x.creado_en + interval '1 minute', now() - make_interval(mins => v_min[i])))
        from public.pendientes x
       where pr.id = v_ids[i] and x.id = pr.pendiente_id and pr.marcada_en = now();
      update public.pendiente_asignaciones a set asignada_en = pr.marcada_en
        from public.pendiente_prioridades pr
       where pr.id = v_ids[i] and a.pendiente_id = pr.pendiente_id and a.retirada_en is null
         and a.origen = 'jefe' and a.asignada_en = now();
    end loop;
    alter table public.pendiente_prioridades enable trigger fija;
    alter table public.pendiente_asignaciones enable trigger fija;
  end if;
end $$;

-- ── 7d. Pendientes que cierran su ciclo con un formato (0401, i1) ──────────────────
-- Pendientes en los dos tiempos, con las funciones de la app (como el jefe, atribuidos después a un
-- residente) y su reloj relativo a ahora (sin depender de la hora; nunca antes de que naciera el
-- pendiente): una tele de tórax con su solicitud impresa hace 2 h (recabar), una VPO entregada sin
-- imprimir hace 5 h, transfundir con la solicitud impresa hace 14 h («en espera de paquetes»;
-- atorada para el jefe), un envío a otra unidad (4-30-8) impreso hace 26 h (atorado) y un
-- consentimiento informado recién pedido (rápido nuevo, en «pedir»). Lo demás queda en «pedir».
-- Idempotente: claves deterministas; el reloj se ajusta solo en lo recién hecho (demo_fechar).
do $$
declare
  v uuid;
  e uuid;
  h public.formatos_emitidos;
  -- Un momento hace N min, nunca antes de que naciera el pendiente.
  momento constant text := 'select greatest(x.creado_en + interval ''1 minute'', now() - make_interval(mins => $2))
                              from public.pendientes x where x.id = $1';
  t timestamptz;
begin
  -- 1. Tele de tórax: solicitud impresa hace 2 h.
  select x.id, x.estancia_id into v, e from public.pendientes x
    join public.estancias es on es.id = x.estancia_id and es.egreso_en is null and es.cama is not null
    join public.pacientes p on p.id = es.paciente_id and p.nss ~ '^99[0-9]{2}7[0-9]{5}$'
   where x.servicio_id = (select servicio from demo_ctx) and x.estado = 'abierto' and x.tipo = 'rx_torax'
     and x.creado_en < now() - interval '3 hours'
   order by es.ingreso_en, x.id limit 1;
  if v is not null then
    h := app.fn_emitir_formato(e, 'estudios',
           '{"rayos": {"regiones": ["torax"], "proyecciones": [], "datos_clinicos": "Protocolo prequirúrgico"}}',
           v, pg_temp.demo_clave('ciclo:1'));
    execute momento into t using v, 120;
    perform pg_temp.demo_fechar(e, t, pg_temp.demo_residente(2));
  end if;

  -- 2. VPO: entregada sin imprimir hace 5 h.
  v := null;
  select x.id, x.estancia_id into v, e from public.pendientes x
    join public.estancias es on es.id = x.estancia_id and es.egreso_en is null and es.cama is not null
    join public.pacientes p on p.id = es.paciente_id and p.nss ~ '^99[0-9]{2}7[0-9]{5}$'
   where x.servicio_id = (select servicio from demo_ctx) and x.estado = 'abierto' and x.tipo = 'vpo'
     and x.creado_en < now() - interval '6 hours'
   order by es.ingreso_en, x.id limit 1;
  if v is not null then
    perform app.fn_pendiente_solicitar(v, pg_temp.demo_clave('ciclo:2'));
    execute momento into t using v, 300;
    perform pg_temp.demo_fechar(e, t, pg_temp.demo_residente(3));
  end if;

  -- 3. Transfundir (pedido hace 16 h): solicitud de transfusión impresa hace 14 h, en espera de
  -- paquetes. En un operado en evolución que no tenga ya uno abierto (una sola vez por corrida).
  e := null;
  if not exists (select from public.formatos_emitidos f
                  where f.servicio_id = (select servicio from demo_ctx)
                    and f.clave_idempotencia = pg_temp.demo_clave('ciclo:3')) then
  select es.id into e from public.estancias es
    join public.pacientes p on p.id = es.paciente_id and p.nss ~ '^99[0-9]{2}7[0-9]{5}$'
   where es.servicio_id = (select servicio from demo_ctx) and es.egreso_en is null and es.cama is not null
     and es.estado = 'en_evolucion' and es.ingreso_en < now() - interval '2 days'
     and not exists (select from public.pendientes y where y.estancia_id = es.id and y.estado = 'abierto'
                       and y.tipo = 'transfundir')
   order by es.ingreso_en, es.id limit 1;
  end if;
  if e is not null then
    v := (app.fn_crear_pendiente(e, 'transfundir')).id;
    perform pg_temp.demo_fechar(e, now() - interval '16 hours', pg_temp.demo_residente(4));
    h := app.fn_emitir_formato(e, 'transfusion',
           '{"producto": "concentrado", "prioridad": "urgente", "paquetes": 2, "inmediata_ml": 300, "reserva_ml": 300}',
           v, pg_temp.demo_clave('ciclo:3'));
    execute momento into t using v, 840;
    perform pg_temp.demo_fechar(e, t, pg_temp.demo_residente(4));
  end if;

  -- 4. Envío o interconsulta a otra unidad (4-30-8): impreso hace 26 h, esperando respuesta (una
  -- sola vez por corrida).
  e := null;
  if not exists (select from public.formatos_emitidos f
                  where f.servicio_id = (select servicio from demo_ctx)
                    and f.clave_idempotencia = pg_temp.demo_clave('ciclo:4')) then
  select es.id into e from public.estancias es
    join public.pacientes p on p.id = es.paciente_id and p.nss ~ '^99[0-9]{2}7[0-9]{5}$'
   where es.servicio_id = (select servicio from demo_ctx) and es.egreso_en is null and es.cama is not null
     and es.estado = 'en_evolucion' and es.ingreso_en < now() - interval '2 days'
     and not exists (select from public.pendientes y where y.estancia_id = es.id and y.estado = 'abierto'
                       and y.tipo = 'transfundir' and y.creado_en < now() - interval '15 hours')
   order by es.ingreso_en desc, es.id limit 1;
  end if;
  if e is not null then
    v := (app.fn_crear_pendiente(e, 'otra_unidad', 'Cirugía de mano (UMAE)')).id;
    perform pg_temp.demo_fechar(e, now() - interval '30 hours', pg_temp.demo_residente(5));
    h := app.fn_emitir_formato(e, 'referencia',
           '{"prioridad": "ordinario", "especialidad": "Cirugía de mano", "motivo": 2}',
           v, pg_temp.demo_clave('ciclo:4'));
    execute momento into t using v, 26 * 60;
    perform pg_temp.demo_fechar(e, t, pg_temp.demo_residente(5));
  end if;

  -- 5. Consentimiento informado de un programado: recién pedido, en «pedir».
  e := null;
  select es.id into e from public.estancias es
    join public.pacientes p on p.id = es.paciente_id and p.nss ~ '^99[0-9]{2}7[0-9]{5}$'
   where es.servicio_id = (select servicio from demo_ctx) and es.egreso_en is null and es.estado = 'programado'
   order by es.ingreso_en, es.id limit 1;
  if e is not null then
    perform app.fn_crear_pendiente(e, 'consentimiento');
    perform pg_temp.demo_fechar(e, now() - interval '40 minutes', pg_temp.demo_residente(6));
  end if;
end $$;

-- ── 7e. Pase de visita (0480, p2) ──────────────────────────────────────────────
-- Algunos «Visto en pase de visita»: los primeros pacientes por cama, vistos AYER por un residente
-- en un pase que no terminó (así «No se vieron ayer en pase» del jefe tiene camas), y tres vistos HOY
-- por otro residente (la tarjeta dice «Lo vio…» y la línea «Pase de hoy» tiene cifras). Por la
-- función de la app (como el jefe) y luego atribuidos y, los de ayer, llevados a ayer con el
-- disparador «inmutable» apagado SOLO durante ese UPDATE. Idempotente: clave determinista por
-- corrida y paciente; solo se ajusta lo que aún figura a nombre del jefe.
do $$
declare
  r record;
  v jsonb;
  n int := 0;
  v_jefe uuid := (select jefe from demo_ctx);
  -- Día de guardia de hoy (corte de las 07:00) con la zona de la unidad del servicio, como 0480.
  v_zona text := app.zona_horaria_servicio((select servicio from demo_ctx));
  v_hoy date := app.fecha_local(now() - interval '7 hours', v_zona);
  -- Inicio del día de guardia de AYER: solo pacientes ya internados entonces (ni un visto antes de
  -- su ingreso) y el visto de ayer a las 08:00 de ese día (nunca en el futuro: ya terminó).
  v_ayer_inicio timestamptz := ((v_hoy - 1)::timestamp + time '07:00') at time zone v_zona;
begin
  for r in
    select es.id from public.estancias es
      join public.pacientes p on p.id = es.paciente_id and p.nss ~ '^99[0-9]{2}7[0-9]{5}$'
     where es.servicio_id = (select servicio from demo_ctx) and es.egreso_en is null
       and es.invalidada_en is null and es.cama is not null and es.ingreso_en < v_ayer_inicio
     order by es.cama, es.id
     limit 12
  loop
    n := n + 1;
    v := app.fn_pase_visto(r.id, 'telefono', pg_temp.demo_clave('pase:' || n));
    alter table public.pase_vistos disable trigger inmutable;
    if n <= 9 then
      update public.pase_vistos
         set persona_id = pg_temp.demo_residente(1),
             visto_en = v_ayer_inicio + interval '1 hour' + make_interval(mins => n * 3),
             creado_en = v_ayer_inicio + interval '1 hour' + make_interval(mins => n * 3),
             fecha = v_hoy - 1
       where id = (v -> 'visto' ->> 'id')::uuid and persona_id = v_jefe;
    else
      update public.pase_vistos set persona_id = pg_temp.demo_residente(2)
       where id = (v -> 'visto' ->> 'id')::uuid and persona_id = v_jefe;
    end if;
    alter table public.pase_vistos enable trigger inmutable;
  end loop;
end $$;

-- ── 7f. Mesa de la colegiada (1150–1180) ───────────────────────────────────────
-- Lo mismo que siembra `accion=mesa` (solo la mesa): ver supabase/demo/mesa-colegiada.sql.
\ir mesa-colegiada.sql

-- ── 8. Cierre ──────────────────────────────────────────────────────────────────
-- Estadísticas al día de lo sembrado: sin ellas, recién sembrado, el planificador elige mal y la
-- tarjeta «Programación» del tablero tarda segundos (medido: 7 s → 0.5 s) hasta que pase el
-- autovacuum.
analyze public.estancias, public.pacientes, public.pendientes, public.programar_eventos, public.laboratorios,
        public.baterias_laboratorio, public.valoraciones, public.cirugias, public.estancia_estados,
        public.pendiente_actualizaciones, public.salidas_de_unidad, public.salidas_operado, public.camas;
-- Se borra la verificación de segundo factor inventada: al confirmar no queda rastro de ella.
delete from privado.segundo_factor_sesiones where sesion_auth = (select sesion from demo_ctx);
select set_config('request.jwt.claim.sub', '', true) as demo_sub,
       set_config('request.jwt.claims', '', true) as demo_claims,
       set_config('app.navegador', '', true) as demo_nav \gset

-- 0605 · Varios pendientes abiertos del mismo tipo por paciente (q1; Ángel, 6 dic).
--
-- Ángel, sobre la regla de «uno abierto por tipo» que dejó 0604: «tiene que haber varios, se deben
-- poder poner varios tipos. Así que no, ese más bien es un defecto.» Una segunda curación, otra
-- transfusión, otra Hb o un segundo material para el mismo paciente se rechazaban (o se fundían en
-- silencio con el abierto).
--
-- De dónde salía el rechazo (todas las capas):
--  · índice único parcial public.pendientes_uno_abierto (estancia, tipo) para los tipos que no son
--    «por texto» (0461), y pendientes_texto_abierto (estancia, tipo, texto) para los demás;
--  · app.pendiente_datos_pedido (0604): 23505 «Ya hay un pendiente de ese tipo abierto…»;
--  · app.crear_pendiente_manual: `on conflict do nothing` y devolvía el abierto;
--  · en la app, `porQueNoSePide` apagaba el tipo con «Ya hay uno abierto».
--
-- Qué cambia:
--  1. Lo que se ESCRIBE en «Agregar pendiente» (marca `datos.escrito`, los 10 tipos de la lista;
--     desde hoy también el pendiente simple) queda fuera de esos dos índices: cada envío es su
--     propio pendiente, con su texto, su temporalidad, sus asignados y su ciclo. Dos del mismo tipo
--     conviven, se muestran y se cierran por separado (todo va por el id del pendiente).
--     Lo que nace por reglas o de los rápidos de antes (sin `escrito`) sigue igual: uno abierto por
--     tipo (o por texto), con su `on conflict do nothing` de siempre.
--  2. Doble toque: la protección ya no la da la unicidad por tipo sino la CLAVE DEL ENVÍO (la que la
--     pantalla genera al abrir el diálogo y renueva tras guardar). public.pendiente_envios guarda
--     (servicio, clave) → pendiente; repetir el mismo envío devuelve el mismo pendiente. La fila del
--     pendiente no se toca (regla 2 de la pendientera: sin columnas nuevas en pendientes).
--     Sin clave (llamadas viejas), un escrito con el mismo tipo y texto que otro escrito abierto
--     sigue devolviendo ese (la protección de antes); con otro texto, es otro pendiente.
--  3. app.crear_pendiente_manual y app.fn_crear_pendiente reciben `p_clave` (opcional);
--     app.fn_pedir_pendiente y app.fn_pendiente_prioritario_crear pasan la suya.
--  4. Quien buscaba «el abierto de ese tipo» tras un `on conflict` (deshacer, vuelta de serie,
--     «Programar cirugía» detenido por material u otro motivo, pedidos del hilo de valoración) ya no
--     confunde un escrito con el de la regla: busca solo entre los no escritos (los únicos que
--     pueden chocar). Las series escritas nunca adoptan un pendiente suelto: su vuelta nace propia
--     (una abierta por serie, pendiente_serie_vueltas_una_abierta, 0599).
--  5. La antigüedad heredada al volver a pedir (app.pendiente_nacimiento, 0141/0461): un escrito
--     solo hereda de uno cerrado con su mismo texto, como los de texto (dos curaciones distintas no
--     comparten antigüedad).
--
-- Reglas de varias unidades: la tabla nueva lleva unidad_id y servicio_id obligatorios con llaves
-- compuestas a servicios, estancias, pendientes y personal; RLS activo y forzado, lectura por
-- app.servicio_id(); sin escritura directa ni delete; su clave única incluye el servicio. Toda
-- función toma el servicio de la sesión (app.exigir_captura) en su primera línea y busca con él;
-- la estancia la toma app.censo_tomar_estancia (candado: dos envíos del mismo paciente van en fila).

-- ── 1. Envíos de «Agregar pendiente» (idempotencia por envío) ──────────────────
create table public.pendiente_envios (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  estancia_id uuid not null,
  pendiente_id uuid not null,
  clave_idempotencia uuid not null,
  creado_por uuid,
  creado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (estancia_id, servicio_id) references public.estancias (id, servicio_id),
  foreign key (pendiente_id, servicio_id) references public.pendientes (id, servicio_id),
  foreign key (creado_por, servicio_id) references public.personal (id, servicio_id)
);
comment on table public.pendiente_envios is
  'Cada envío de «Agregar pendiente» con su clave (0605): repetir el mismo envío devuelve el mismo pendiente. Inmutable.';
create unique index pendiente_envios_clave on public.pendiente_envios (servicio_id, clave_idempotencia);
create index pendiente_envios_pendiente on public.pendiente_envios (servicio_id, pendiente_id);
create trigger inmutable before update or delete on public.pendiente_envios
  for each row execute function app.impedir_cambios();

alter table public.pendiente_envios enable row level security;
alter table public.pendiente_envios force row level security;
revoke all on public.pendiente_envios from public, anon, authenticated, service_role;
grant select on public.pendiente_envios to authenticated;
create policy pendiente_envios_leer on public.pendiente_envios for select to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.ambito()) in ('jefe', 'personal'));
call auditoria.activar('public.pendiente_envios');

-- ── 2. Lo escrito no cuenta para «uno abierto por tipo (o por texto)» ───────────
drop index public.pendientes_uno_abierto;
drop index public.pendientes_texto_abierto;
create unique index pendientes_uno_abierto on public.pendientes (estancia_id, tipo)
  where estado = 'abierto' and not (datos ? 'escrito')
    and tipo not in ('otro', 'lab_especial', 'interconsulta', 'otra_unidad', 'rx_control', 'estudio_gabinete',
                     'en_condiciones');
create unique index pendientes_texto_abierto
  on public.pendientes (estancia_id, tipo, (coalesce(lower(trim(descripcion)), '')))
  where estado = 'abierto' and not (datos ? 'escrito')
    and tipo in ('otro', 'lab_especial', 'interconsulta', 'otra_unidad', 'rx_control', 'estudio_gabinete',
                 'en_condiciones');

-- ── 3. Crear un pendiente a mano, con la clave del envío ───────────────────────
drop function app.fn_crear_pendiente(uuid, public.tipo_pendiente, text, jsonb);
drop function app.crear_pendiente_manual(uuid, public.tipo_pendiente, text, jsonb);

create function app.crear_pendiente_manual(
  p_estancia uuid, p_tipo public.tipo_pendiente, p_descripcion text, p_datos jsonb, p_clave uuid default null
) returns public.pendientes
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  e public.estancias := app.censo_tomar_estancia(p_estancia);
  v_desc text := left(nullif(trim(p_descripcion), ''), 300);
  v_datos jsonb := coalesce(p_datos, '{}'::jsonb);
  v_envio public.pendiente_envios;
  p public.pendientes;
begin
  if p_tipo is null then
    raise exception 'Falta el tipo de pendiente' using errcode = '22023';
  end if;
  if p_tipo in ('labs_tomados', 'a_cargo_otro_servicio', 'envio_tercer_nivel') then
    raise exception 'Ese pendiente se registra con su propia operación' using errcode = '22023';
  end if;
  if p_tipo in ('otro', 'lab_especial') and v_desc is null then
    raise exception 'Escribe el pendiente' using errcode = '22023';
  end if;
  if jsonb_typeof(v_datos) <> 'object' then
    raise exception 'Datos del pendiente inválidos' using errcode = '22023';
  end if;

  -- El mismo envío otra vez (doble toque, reintento): lo que ya quedó.
  if p_clave is not null then
    select * into v_envio from public.pendiente_envios x
     where x.servicio_id = v_servicio and x.clave_idempotencia = p_clave;
    if v_envio.id is not null then
      if v_envio.estancia_id <> e.id then
        raise exception 'Ese envío ya se usó para otro paciente' using errcode = '22023';
      end if;
      select * into p from public.pendientes x
       where x.id = v_envio.pendiente_id and x.servicio_id = v_servicio;
      return p;
    end if;
  end if;

  -- Escrito sin clave (llamadas de antes): el mismo tipo y texto que un escrito abierto es ese.
  if p_clave is null and v_datos ? 'escrito' and not v_datos ? 'serie' then
    select * into p from public.pendientes x
     where x.estancia_id = e.id and x.servicio_id = v_servicio and x.tipo = p_tipo and x.estado = 'abierto'
       and x.datos ? 'escrito' and not x.datos ? 'serie'
       and coalesce(lower(trim(x.descripcion)), '') = coalesce(lower(v_desc), '')
     order by x.creado_en, x.id
     limit 1;
  end if;

  if p.id is null then
    insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, descripcion, origen, datos, creado_por,
                                   del_jefe)
    values (e.unidad_id, e.servicio_id, e.id, p_tipo, v_desc, 'manual', v_datos, app.personal_actual(), app.es_jefe())
    on conflict do nothing
    returning * into p;
  end if;
  if p.id is null then
    -- Chocó con uno de los únicos (los que no son escritos): ese es el vigente.
    select * into p from public.pendientes x
     where x.estancia_id = e.id and x.servicio_id = v_servicio and x.tipo = p_tipo and x.estado = 'abierto'
       and not (x.datos ? 'escrito')
       and (not (p_tipo = any (app.tipos_por_texto()))
            or coalesce(lower(trim(x.descripcion)), '') = coalesce(lower(v_desc), ''));
  end if;

  if p_clave is not null and p.id is not null then
    insert into public.pendiente_envios (unidad_id, servicio_id, estancia_id, pendiente_id, clave_idempotencia,
                                         creado_por)
    values (e.unidad_id, v_servicio, e.id, p.id, p_clave, app.personal_actual())
    on conflict do nothing;
  end if;
  perform app.recalcular_estado(e.id);
  return p;
end $$;
revoke all on function app.crear_pendiente_manual(uuid, public.tipo_pendiente, text, jsonb, uuid)
  from public, anon, authenticated, service_role;
comment on function app.crear_pendiente_manual(uuid, public.tipo_pendiente, text, jsonb, uuid) is
  'Crea un pendiente a mano (0605: lo escrito admite varios del mismo tipo; la clave del envío hace idempotente el toque).';

create function app.fn_crear_pendiente(
  p_estancia uuid, p_tipo public.tipo_pendiente, p_descripcion text default null, p_datos jsonb default '{}'::jsonb,
  p_clave uuid default null
) returns public.pendientes
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  perform app.exigir_captura();
  return app.crear_pendiente_manual(
    p_estancia, p_tipo, p_descripcion,
    case when jsonb_typeof(p_datos) = 'object' then p_datos - 'solicitado_por' else p_datos end,
    p_clave);
end $$;
revoke all on function app.fn_crear_pendiente(uuid, public.tipo_pendiente, text, jsonb, uuid)
  from public, anon, authenticated, service_role;
grant execute on function app.fn_crear_pendiente(uuid, public.tipo_pendiente, text, jsonb, uuid) to authenticated;

-- ── 4. El disparador del pedido ya no rechaza un segundo del mismo tipo ─────────
create or replace function app.pendiente_datos_pedido() returns trigger
language plpgsql set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio text;
  v_ambito text;
  v_n numeric;
begin
  if jsonb_typeof(new.datos) <> 'object' then
    return new;
  end if;
  -- Interconsulta con su servicio y su ámbito (rápida o escrita).
  -- («servicio» sin ámbito es lo que ya escribía el hilo de valoración, 0468: no cambia.)
  if new.datos ? 'ambito' then
    if new.tipo <> 'interconsulta' then
      raise exception 'Solo la interconsulta lleva servicio y ámbito' using errcode = '22023';
    end if;
    v_ambito := new.datos ->> 'ambito';
    v_servicio := left(nullif(regexp_replace(trim(coalesce(new.datos ->> 'servicio', '')), '\s+', ' ', 'g'), ''), 120);
    if v_ambito is null or v_ambito not in ('dentro', 'fuera') then
      raise exception 'Elige si es dentro o fuera de la unidad' using errcode = '22023';
    end if;
    if v_servicio is null then
      raise exception 'Elige a qué servicio' using errcode = '22023';
    end if;
    if new.descripcion is null then
      raise exception 'La interconsulta lleva su texto' using errcode = '22023';
    end if;
    new.datos := new.datos || jsonb_build_object(
      'servicio', v_servicio, 'ambito', v_ambito,
      'formato', case v_ambito when 'fuera' then 'referencia' else 'servicios' end);
  end if;
  -- Escrito a mano con su tipo: el texto es su nombre (0565; n1: los 10 tipos de la lista; q1: varios
  -- abiertos del mismo tipo, cada uno el suyo).
  if new.datos ? 'escrito' then
    if new.datos -> 'escrito' is distinct from 'true'::jsonb then
      raise exception 'Marca de pendiente escrito inválida' using errcode = '22023';
    end if;
    if new.tipo not in ('otro', 'lab_especial', 'rx_control', 'interconsulta', 'otra_unidad',
                        'hb_posquirurgica', 'transfundir', 'curacion', 'material_osteosintesis', 'donadores') then
      raise exception 'Ese tipo de pendiente no existe' using errcode = '22023';
    end if;
    if new.descripcion is null or trim(new.descripcion) = '' then
      raise exception 'Escribe el pendiente' using errcode = '22023';
    end if;
    if new.tipo = 'interconsulta' and not new.datos ? 'ambito' then
      raise exception 'Elige a qué servicio' using errcode = '22023';
    end if;
    if new.tipo = 'donadores' and not new.datos ? 'paquetes' then
      raise exception 'Elige cuántos paquetes' using errcode = '22023';
    end if;
  end if;
  -- Donadores: cuántos paquetes y, si se dijo, el tipo de sangre (0566).
  if new.datos ? 'paquetes' or new.datos ? 'tipo_sangre' then
    if new.tipo <> 'donadores' then
      raise exception 'Solo los donadores llevan paquetes' using errcode = '22023';
    end if;
    if jsonb_typeof(new.datos -> 'paquetes') is distinct from 'number' then
      raise exception 'Elige cuántos paquetes' using errcode = '22023';
    end if;
    v_n := (new.datos ->> 'paquetes')::numeric;
    if v_n <> trunc(v_n) or v_n < 1 or v_n > 10 then
      raise exception 'Elige cuántos paquetes (1 a 10)' using errcode = '22023';
    end if;
    if new.datos ? 'tipo_sangre'
       and not coalesce((new.datos ->> 'tipo_sangre') = any (array['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']), false) then
      raise exception 'Tipo de sangre no válido' using errcode = '22023';
    end if;
  end if;
  return new;
end $$;
revoke all on function app.pendiente_datos_pedido() from public, anon, authenticated, service_role;
comment on function app.pendiente_datos_pedido() is
  'Valida y completa los datos del pedido de un pendiente al nacer (0565; 0604: el texto escrito vale para los 10 tipos de «Agregar pendiente»; 0605: varios abiertos del mismo tipo).';

-- ── 5. Quien busca «el abierto de ese tipo» no confunde un escrito con el de la regla ─
-- Sobre la definición vigente; si cambió, se avisa (como 0461).
do $$
declare
  f text;
  def text;
  nueva text;
  cambios text[][];
  i integer;
begin
  -- [función, texto de hoy, texto nuevo]
  cambios := array[
    -- El médico de base pide con la clave de su toque.
    ['app.fn_pedir_pendiente(uuid, public.tipo_pendiente, text, uuid, uuid, jsonb)',
     $v$jsonb_build_object('id', v_yo.id, 'nombre', v_yo.nombre_completo)));$v$,
     $v$jsonb_build_object('id', v_yo.id, 'nombre', v_yo.nombre_completo)), p_clave);$v$],
    -- El prioritario del jefe, igual.
    ['app.fn_pendiente_prioritario_crear(uuid, public.tipo_pendiente, text, text, uuid, uuid, jsonb)',
     $v$coalesce(p_datos, '{}'::jsonb) - 'solicitado_por');$v$,
     $v$coalesce(p_datos, '{}'::jsonb) - 'solicitado_por', p_clave);$v$],
    -- Deshacer: si chocó, el vigente es el no escrito (un escrito deshecho nunca choca).
    ['app.fn_deshacer_pendiente(uuid)',
     $v$     where x.estancia_id = p.estancia_id and x.tipo = p.tipo and x.estado = 'abierto'
       and (not (p.tipo = any (app.tipos_por_texto()))$v$,
     $v$     where x.estancia_id = p.estancia_id and x.tipo = p.tipo and x.estado = 'abierto'
       and not (x.datos ? 'escrito')
       and (not (p.tipo = any (app.tipos_por_texto()))$v$],
    -- Vuelta de una serie de antes (sin texto): adopta solo un suelto no escrito.
    ['app.serie_nueva_vuelta(public.pendiente_series, timestamptz, timestamptz)',
     $v$       and x.estado = 'abierto'
       and (not (s.tipo = any (app.tipos_por_texto()))$v$,
     $v$       and x.estado = 'abierto' and not (x.datos ? 'escrito')
       and (not (s.tipo = any (app.tipos_por_texto()))$v$],
    -- Antigüedad al volver a pedir: un escrito hereda solo de uno con su mismo texto.
    ['app.pendiente_nacimiento()',
     $v$       and (not (new.tipo = any (app.tipos_por_texto()))$v$,
     $v$       and (not (new.tipo = any (app.tipos_por_texto()) or new.datos ? 'escrito')$v$],
    -- Pedidos del hilo de valoración: «nuevo» frente al del hilo, no frente a uno escrito.
    ['app.hilo_crear_pedidos(public.estancias, public.pendientes, uuid, uuid, text, jsonb)',
     $v$       and coalesce(lower(trim(x.descripcion)), '') = coalesce(lower(trim(v_desc)), '')
     limit 1;$v$,
     $v$       and coalesce(lower(trim(x.descripcion)), '') = coalesce(lower(trim(v_desc)), '')
       and not (x.datos ? 'escrito')
     limit 1;$v$],
    -- «Programar cirugía» detenido por material: si ya había uno, se le anota la detención (al de la
    -- regla; uno escrito es otro pedido y un update de varias filas con «into» fallaría).
    ['app.fn_detener_programar(uuid, text, text, uuid)',
     $v$       where estancia_id = p.estancia_id and tipo = 'material_osteosintesis' and estado = 'abierto'
      returning id into v_pendiente;$v$,
     $v$       where estancia_id = p.estancia_id and tipo = 'material_osteosintesis' and estado = 'abierto'
         and not (datos ? 'escrito')
      returning id into v_pendiente;$v$],
    ['app.fn_detener_programar(uuid, text, text, uuid)',
     $v$         and lower(trim(descripcion)) = lower(trim(v_desc))
      returning id into v_pendiente;$v$,
     $v$         and lower(trim(descripcion)) = lower(trim(v_desc)) and not (datos ? 'escrito')
      returning id into v_pendiente;$v$]
  ];
  for i in 1 .. array_length(cambios, 1) loop
    f := cambios[i][1];
    def := pg_get_functiondef(f::regprocedure);
    nueva := replace(def, cambios[i][2], cambios[i][3]);
    if nueva = def or position(cambios[i][2] in nueva) > 0 then
      raise exception '% cambió: revisa la búsqueda del pendiente abierto (0605)', f;
    end if;
    execute nueva;
  end loop;
end $$;

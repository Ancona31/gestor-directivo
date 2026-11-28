-- Auditoría genérica de cambios con cadena de hashes (F0-07) y registro de lecturas sensibles.
-- Plan maestro §2.6, §4.10 ("registro silencioso de cambios"), §11.1 (trazabilidad declarativa:
-- hora exacta, dispositivo/navegador y sesión de origen), §11.4 (inmutabilidad); AUDITORIA §5.4, H-50.
--
-- ── Decisiones ─────────────────────────────────────────────────────────────────
-- 1. Cadena por servicio, encadenada AL CONFIRMAR. El disparador de cada tabla solo inserta la
--    fila de auditoría (sin posición ni hash). Un disparador de restricción DIFERIDO sobre
--    auditoria.cambios la encadena al final de la transacción: toma el candado de la cabeza de
--    la cadena del servicio (auditoria.cadenas), asigna posición = anterior + 1, hash_previo y
--    hash. El candado se retiene solo entre ese momento y el COMMIT (microsegundos a pocos ms),
--    no durante toda la transacción: una transacción larga que escribe no frena a las demás
--    del mismo servicio, y dos escrituras simultáneas se forman en fila solo al confirmar.
--    El orden de la cadena es el orden de confirmación; ocurrido_en es la hora del cambio.
--    Un índice único (cadena, posición) hace imposible bifurcarla aunque fallara el candado.
--    Si una sesión pide SET CONSTRAINTS ALL IMMEDIATE, se encadena al final de cada sentencia
--    (sigue siendo correcto; solo retiene el candado más tiempo).
--    Alternativa descartada: candado en el disparador de cada fila (retenido hasta el COMMIT
--    de toda la transacción) — más simple, pero un proceso largo bloquearía a todo el servicio.
-- 2. Tablas sin servicio (unidades) van a una cadena global (cadena_id = uuid nulo).
-- 3. Contexto de la petición (auditoria.contexto()):
--    · sesion_id = auth.uid(); ámbito y nombre declarado de app.sesion() o, para el jefe,
--      su propia fila de personal; sin usuario final: 'servidor' (service_role), 'worker'
--      (trabajador_mensajes) o 'sistema' (migraciones, tareas, superusuario).
--    · navegador e IP, campo por campo, de la primera fuente que lo tenga:
--      a) set_config('app.navegador' / 'app.ip', ..., true) que fija el servidor de la app en
--         la misma transacción (rutas privilegiadas, funciones RPC que lo reciban);
--      b) las cabeceras que PostgREST deja en request.headers (user-agent, x-forwarded-for);
--      c) lo que el servidor guardó al canjear el enlace en sesiones_dispositivo.
--      contexto_origen dice de cuál vino. Las cabeceras b) las controla el cliente: sirven
--      para reconstruir, no como prueba; la IP de c) la fijó el servidor y se puede cruzar.
-- 4. Nunca se guardan secretos ni columnas reservadas (lista global abajo), ni columnas
--    generadas, ni actualizado_en (cambia siempre). En UPDATE solo se guardan las columnas
--    que cambiaron más la llave; un UPDATE sin cambios reales no deja fila.
-- 5. Inmutable: sin privilegios para ningún rol de la app y disparadores que impiden update,
--    delete y truncate a todos (incluido service_role); la única actualización permitida es
--    la del encadenado, una sola vez, sobre una fila todavía sin hash.
-- 6. Lectura solo del jefe, de su servicio, por funciones app.* (el esquema auditoria no se
--    expone por la API). auditoria.verificar_cadena solo para service_role.

-- ── Tablas ─────────────────────────────────────────────────────────────────────
create type auditoria.accion_lectura as enum ('ver', 'exportar', 'reimprimir');

create type auditoria.contexto_peticion as (
  sesion_id uuid,
  personal_declarado_id uuid,
  ambito text,
  navegador text,
  ip inet,
  contexto_origen text
);

create table auditoria.cambios (
  id bigint generated always as identity primary key,
  ocurrido_en timestamptz not null default clock_timestamp(),
  cadena_id uuid not null,              -- servicio_id, o el uuid nulo para la cadena global
  unidad_id uuid,
  servicio_id uuid,                     -- sin llave foránea: la bitácora sobrevive al registro
  tabla text not null,                  -- esquema.tabla
  registro_id uuid,
  operacion char(1) not null check (operacion in ('I', 'U', 'D')),
  antes jsonb,
  despues jsonb,
  campos text[] not null,
  sesion_id uuid,
  personal_declarado_id uuid,
  ambito text,
  navegador text,
  ip inet,
  contexto_origen text not null,
  posicion bigint,                      -- se asigna al confirmar
  hash_previo bytea,
  hash bytea,
  check ((cadena_id = '00000000-0000-0000-0000-000000000000') = (servicio_id is null))
);

create unique index cambios_posicion on auditoria.cambios (cadena_id, posicion);
create index cambios_registro on auditoria.cambios (tabla, registro_id, ocurrido_en);
create index cambios_servicio on auditoria.cambios (servicio_id, ocurrido_en);

-- Cabeza de cada cadena: última posición y último hash (detecta también el borrado de la cola).
create table auditoria.cadenas (
  cadena_id uuid primary key,
  posicion bigint not null default 0,
  ultimo_hash bytea
);

create table auditoria.lecturas (
  id bigint generated always as identity primary key,
  ocurrido_en timestamptz not null default clock_timestamp(),
  unidad_id uuid not null,
  servicio_id uuid not null,
  objeto_tipo text not null check (objeto_tipo ~ '^[a-z0-9_]{1,60}$'),
  objeto_id uuid not null,
  accion auditoria.accion_lectura not null,
  sesion_id uuid,
  personal_declarado_id uuid,
  ambito text,
  navegador text,
  ip inet,
  contexto_origen text not null
);

create index lecturas_servicio on auditoria.lecturas (servicio_id, ocurrido_en);
create index lecturas_objeto on auditoria.lecturas (objeto_tipo, objeto_id, ocurrido_en);

revoke all on all tables in schema auditoria from public, anon, authenticated, service_role, trabajador_mensajes;
revoke all on all sequences in schema auditoria from public, anon, authenticated, service_role, trabajador_mensajes;

-- ── Contexto de la petición ────────────────────────────────────────────────────
create or replace function auditoria.ip_segura(t text) returns inet
language plpgsql immutable as $$
begin
  return nullif(trim(t), '')::inet;
exception when others then
  return null;
end $$;

create or replace function auditoria.contexto() returns auditoria.contexto_peticion
language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
declare
  c auditoria.contexto_peticion;
  s public.sesiones_dispositivo := app.sesion();
  cabeceras jsonb;
  nav_config text := nullif(current_setting('app.navegador', true), '');
  ip_config inet := auditoria.ip_segura(current_setting('app.ip', true));
  nav_cab text;
  ip_cab inet;
begin
  c.sesion_id := auth.uid();
  if s.id is not null then
    c.ambito := s.ambito::text;
    c.personal_declarado_id := s.personal_declarado_id;
  elsif app.es_jefe() then
    c.ambito := 'jefe';
    c.personal_declarado_id := (app.jefe()).id;
  else
    c.ambito := case current_setting('role', true)
                  when 'service_role' then 'servidor'
                  when 'trabajador_mensajes' then 'worker'
                  else 'sistema' end;
  end if;

  begin
    cabeceras := nullif(current_setting('request.headers', true), '')::jsonb;
  exception when others then
    cabeceras := null;
  end;
  nav_cab := nullif(cabeceras ->> 'user-agent', '');
  ip_cab := auditoria.ip_segura(split_part(cabeceras ->> 'x-forwarded-for', ',', 1));

  c.navegador := left(coalesce(nav_config, nav_cab, s.navegador), 512);
  c.ip := coalesce(ip_config, ip_cab, s.ip);
  c.contexto_origen := case
    when nav_config is not null or ip_config is not null then 'servidor'
    when nav_cab is not null or ip_cab is not null then 'cabeceras'
    when s.navegador is not null or s.ip is not null then 'sesion'
    else 'ninguno' end;
  return c;
end $$;

-- ── Hash de una fila ───────────────────────────────────────────────────────────
-- Representación canónica: arreglo jsonb (orden fijo; jsonb normaliza las llaves de los
-- objetos) y la hora como época en microsegundos, independiente de DateStyle y TimeZone.
create or replace function auditoria.hash_fila(r auditoria.cambios) returns bytea
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select sha256(convert_to(jsonb_build_array(
    r.cadena_id, r.posicion, extract(epoch from r.ocurrido_en)::text, r.unidad_id, r.servicio_id,
    r.tabla, r.registro_id, r.operacion, r.antes, r.despues, to_jsonb(r.campos), r.sesion_id,
    r.personal_declarado_id, r.ambito, r.navegador, r.ip::text, r.contexto_origen,
    encode(r.hash_previo, 'hex'))::text, 'UTF8'))
$$;

-- ── Disparador genérico ────────────────────────────────────────────────────────
-- Columnas que nunca entran a la bitácora, en ninguna tabla.
create or replace function auditoria.columnas_reservadas() returns text[]
language sql immutable as $$
  select array['token_hash', 'codigo_hash', 'chat_id', 'correo_destino', 'variables',
               'telegram_usuario', 'auth_user_id', 'actualizado_en']
$$;

-- Argumentos (los fija auditoria.activar): 0 = columnas excluidas, 1 = llaves del registro
-- (la primera no nula da registro_id).
create or replace function auditoria.registrar() returns trigger
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  excluidas text[] := coalesce(tg_argv[0], '{}')::text[] || auditoria.columnas_reservadas();
  llaves text[] := coalesce(tg_argv[1], '{id}')::text[];
  nuevo jsonb;
  viejo jsonb;
  fila jsonb;
  v_campos text[];
  v_antes jsonb;
  v_despues jsonb;
  v_registro uuid;
  v_servicio uuid;
  v_unidad uuid;
  llave text;
  ctx auditoria.contexto_peticion;
begin
  if tg_op <> 'DELETE' then nuevo := to_jsonb(new); end if;
  if tg_op <> 'INSERT' then viejo := to_jsonb(old); end if;
  fila := coalesce(nuevo, viejo);

  foreach llave in array llaves loop
    v_registro := auditoria.uuid_seguro(fila ->> llave);
    exit when v_registro is not null;
  end loop;
  if tg_table_schema = 'public' and tg_table_name = 'servicios' then
    v_servicio := (fila ->> 'id')::uuid;
  else
    v_servicio := auditoria.uuid_seguro(fila ->> 'servicio_id');
  end if;
  if tg_table_schema = 'public' and tg_table_name = 'unidades' then
    v_unidad := (fila ->> 'id')::uuid;
  else
    v_unidad := auditoria.uuid_seguro(fila ->> 'unidad_id');
  end if;

  nuevo := nuevo - excluidas;
  viejo := viejo - excluidas;

  if tg_op = 'INSERT' then
    v_despues := nuevo;
    v_campos := array(select jsonb_object_keys(nuevo) order by 1);
  elsif tg_op = 'DELETE' then
    v_antes := viejo;
    v_campos := array(select jsonb_object_keys(viejo) order by 1);
  else
    v_campos := array(
      select n.key from jsonb_each(nuevo) n
       where n.value is distinct from viejo -> n.key
       order by 1);
    if cardinality(v_campos) = 0 then
      return null; -- nada que valga la pena registrar
    end if;
    select jsonb_object_agg(k, viejo -> k), jsonb_object_agg(k, nuevo -> k)
      into v_antes, v_despues
      from unnest(v_campos || auditoria.quitar(llaves, excluidas)) k
     where nuevo ? k or viejo ? k;
  end if;

  ctx := auditoria.contexto();
  insert into auditoria.cambios
    (cadena_id, unidad_id, servicio_id, tabla, registro_id, operacion, antes, despues, campos,
     sesion_id, personal_declarado_id, ambito, navegador, ip, contexto_origen)
  values
    (coalesce(v_servicio, '00000000-0000-0000-0000-000000000000'), v_unidad, v_servicio,
     tg_table_schema || '.' || tg_table_name, v_registro, left(tg_op, 1), v_antes, v_despues,
     v_campos, ctx.sesion_id, ctx.personal_declarado_id, ctx.ambito, ctx.navegador, ctx.ip,
     ctx.contexto_origen);
  return null;
end $$;

create or replace function auditoria.uuid_seguro(t text) returns uuid
language plpgsql immutable as $$
begin
  return t::uuid;
exception when others then
  return null;
end $$;

-- Quita del primer arreglo los elementos del segundo.
create or replace function auditoria.quitar(a text[], b text[]) returns text[]
language sql immutable as $$ select array(select x from unnest(a) x where not (x = any (b))) $$;

-- ── Encadenado al confirmar ────────────────────────────────────────────────────
create or replace function auditoria.encadenar() returns trigger
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  cabeza auditoria.cadenas;
  r auditoria.cambios := new;
begin
  insert into auditoria.cadenas (cadena_id) values (new.cadena_id) on conflict do nothing;
  select * into cabeza from auditoria.cadenas where cadena_id = new.cadena_id for update;

  r.posicion := cabeza.posicion + 1;
  r.hash_previo := cabeza.ultimo_hash;
  r.hash := auditoria.hash_fila(r);

  update auditoria.cambios
     set posicion = r.posicion, hash_previo = r.hash_previo, hash = r.hash
   where id = new.id;
  update auditoria.cadenas
     set posicion = r.posicion, ultimo_hash = r.hash
   where cadena_id = new.cadena_id;
  return null;
end $$;

create constraint trigger encadenar after insert on auditoria.cambios
  deferrable initially deferred
  for each row execute function auditoria.encadenar();

-- ── Inmutabilidad ──────────────────────────────────────────────────────────────
create or replace function auditoria.impedir_cambios() returns trigger
language plpgsql as $$
begin
  -- Única excepción: el encadenado, una vez, sobre una fila aún sin hash, y sin tocar nada más.
  if tg_op = 'UPDATE' and tg_table_name = 'cambios' then
    if to_jsonb(old) -> 'hash' = 'null'::jsonb and to_jsonb(new) -> 'hash' <> 'null'::jsonb
       and to_jsonb(new) -> 'posicion' <> 'null'::jsonb
       and (to_jsonb(new) - 'posicion' - 'hash_previo' - 'hash')
         = (to_jsonb(old) - 'posicion' - 'hash_previo' - 'hash') then
      return new;
    end if;
  end if;
  raise exception 'La bitácora % es inmutable', tg_table_name using errcode = 'P0001';
end $$;

create trigger inmutable before update or delete on auditoria.cambios
  for each row execute function auditoria.impedir_cambios();
create trigger inmutable before update or delete on auditoria.lecturas
  for each row execute function auditoria.impedir_cambios();
create trigger inmutable_truncate before truncate on auditoria.cambios
  for each statement execute function auditoria.impedir_cambios();
create trigger inmutable_truncate before truncate on auditoria.lecturas
  for each statement execute function auditoria.impedir_cambios();
-- La cabeza solo la mueve el encadenado (que siempre avanza).
create or replace function auditoria.cabeza_solo_avanza() returns trigger
language plpgsql as $$
begin
  if tg_op <> 'UPDATE' or new.posicion <> old.posicion + 1 or new.cadena_id <> old.cadena_id then
    raise exception 'La cabeza de la cadena solo avanza' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger solo_avanza before update or delete on auditoria.cadenas
  for each row execute function auditoria.cabeza_solo_avanza();
create trigger inmutable_truncate before truncate on auditoria.cadenas
  for each statement execute function auditoria.impedir_cambios();

-- ── Instalación por tabla ──────────────────────────────────────────────────────
-- Idempotente: reinstala el disparador con la lista vigente de exclusiones (reservadas +
-- generadas + las del parámetro). Vuelve a llamarla si agregas columnas a la tabla.
create or replace procedure auditoria.activar(
  tabla regclass, columnas_excluidas text[] default '{}', llaves text[] default '{id}'
)
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare
  excluidas text[];
  faltante text;
begin
  select l into faltante from unnest(llaves) l
   where not exists (select from pg_attribute a
                      where a.attrelid = tabla and a.attname = l and a.attnum > 0 and not a.attisdropped);
  if faltante is not null or cardinality(llaves) = 0 then
    raise exception 'La tabla % no tiene la llave %', tabla, coalesce(faltante, '(vacía)')
      using errcode = '42703';
  end if;

  select coalesce(array_agg(distinct x order by x), '{}') into excluidas
    from (select unnest(columnas_excluidas || auditoria.columnas_reservadas())
          union
          select a.attname::text from pg_attribute a
           where a.attrelid = tabla and a.attnum > 0 and not a.attisdropped and a.attgenerated <> '') e (x);

  execute format('drop trigger if exists auditar on %s', tabla);
  execute format(
    'create trigger auditar after insert or update or delete on %s
       for each row execute function auditoria.registrar(%L, %L)',
    tabla, excluidas::text, llaves::text);
end $$;

revoke all on procedure auditoria.activar(regclass, text[], text[]) from public;

-- ── Verificación ───────────────────────────────────────────────────────────────
create type auditoria.ruptura as (id bigint, posicion bigint, ocurrido_en timestamptz, motivo text);

-- Primera fila rota de la cadena de un servicio (nulo = íntegra). Con desde/hasta revisa solo
-- las filas de ese rango (pero compara con su vecina aunque quede fuera). Sin hasta, además
-- compara la cola con la cabeza (detecta el borrado de las últimas filas).
-- Motivos: sin_encadenar · contenido_alterado · hueco · enlace_roto · cola_alterada.
create or replace function auditoria.verificar_cadena(
  servicio uuid, desde timestamptz default null, hasta timestamptz default null
) returns auditoria.ruptura
language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
declare
  cadena uuid := coalesce(servicio, '00000000-0000-0000-0000-000000000000');
  r auditoria.cambios;
  previo_pos bigint;
  previo_hash bytea;
  esperado bytea;
  ultimo auditoria.cambios;
  cabeza auditoria.cadenas;
  rota auditoria.ruptura;
begin
  for r in
    select * from auditoria.cambios c
     where c.cadena_id = cadena
       and (desde is null or c.ocurrido_en >= desde)
       and (hasta is null or c.ocurrido_en < hasta)
     order by c.posicion nulls first, c.id
  loop
    if r.posicion is null or r.hash is null then
      rota := (r.id, r.posicion, r.ocurrido_en, 'sin_encadenar'); return rota;
    end if;
    if r.hash is distinct from auditoria.hash_fila(r) then
      rota := (r.id, r.posicion, r.ocurrido_en, 'contenido_alterado'); return rota;
    end if;
    if r.posicion = 1 then
      esperado := null;
    elsif previo_pos = r.posicion - 1 then
      esperado := previo_hash;
    else
      select c.hash into esperado from auditoria.cambios c
       where c.cadena_id = cadena and c.posicion = r.posicion - 1;
      if not found then
        rota := (r.id, r.posicion, r.ocurrido_en, 'hueco'); return rota;
      end if;
    end if;
    if r.hash_previo is distinct from esperado then
      rota := (r.id, r.posicion, r.ocurrido_en, 'enlace_roto'); return rota;
    end if;
    previo_pos := r.posicion;
    previo_hash := r.hash;
    ultimo := r;
  end loop;

  if hasta is null then
    select * into cabeza from auditoria.cadenas where cadena_id = cadena;
    select * into ultimo from auditoria.cambios c
     where c.cadena_id = cadena order by c.posicion desc nulls last limit 1;
    if coalesce(cabeza.posicion, 0) <> coalesce(ultimo.posicion, 0)
       or cabeza.ultimo_hash is distinct from ultimo.hash then
      rota := (ultimo.id, ultimo.posicion, ultimo.ocurrido_en, 'cola_alterada'); return rota;
    end if;
  end if;
  return null;
end $$;

grant usage on schema auditoria to service_role;
revoke all on function auditoria.verificar_cadena(uuid, timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function auditoria.verificar_cadena(uuid, timestamptz, timestamptz) to service_role;
revoke all on function auditoria.contexto() from public, anon, authenticated;

-- ── Lecturas sensibles (H-50) ──────────────────────────────────────────────────
-- Apertura de objetos sensibles: detalle de conflicto, carpeta legal, línea de tiempo,
-- exportaciones y reimpresiones. Cualquier sesión vigente o el jefe.
create or replace function app.registrar_lectura(objeto_tipo text, objeto_id uuid, accion text)
returns void
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  ctx auditoria.contexto_peticion;
  servicio uuid := app.servicio_id();
begin
  if servicio is null then
    raise exception 'Sin sesión vigente' using errcode = '42501';
  end if;
  ctx := auditoria.contexto();
  insert into auditoria.lecturas
    (unidad_id, servicio_id, objeto_tipo, objeto_id, accion, sesion_id, personal_declarado_id,
     ambito, navegador, ip, contexto_origen)
  values
    (app.unidad_id(), servicio, registrar_lectura.objeto_tipo, registrar_lectura.objeto_id,
     registrar_lectura.accion::auditoria.accion_lectura, ctx.sesion_id, ctx.personal_declarado_id,
     ctx.ambito, ctx.navegador, ctx.ip, ctx.contexto_origen);
end $$;

-- ── Consulta para el jefe (solo su servicio) ───────────────────────────────────
-- Línea de tiempo de un registro. tabla: 'personal' o 'public.personal'.
create or replace function app.historial_de(tabla text, registro_id uuid)
returns table (id bigint, ocurrido_en timestamptz, operacion char(1), campos text[], antes jsonb,
               despues jsonb, sesion_id uuid, personal_declarado_id uuid, personal_nombre text,
               ambito text, navegador text, ip inet)
language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
declare
  t text := case when position('.' in historial_de.tabla) > 0 then historial_de.tabla
                 else 'public.' || historial_de.tabla end;
begin
  if not app.es_jefe() then
    raise exception 'Solo el jefe del servicio' using errcode = '42501';
  end if;
  return query
    select c.id, c.ocurrido_en, c.operacion, c.campos, c.antes, c.despues, c.sesion_id,
           c.personal_declarado_id, p.nombre_completo, c.ambito, c.navegador, c.ip
      from auditoria.cambios c
      left join public.personal p on p.id = c.personal_declarado_id and p.servicio_id = c.servicio_id
     where c.servicio_id = app.servicio_id()
       and c.tabla = t and c.registro_id = historial_de.registro_id
     order by c.ocurrido_en, c.id;
end $$;

create or replace function app.cambios_del_servicio(
  desde timestamptz default null, hasta timestamptz default null, limite integer default 200
) returns table (id bigint, ocurrido_en timestamptz, tabla text, registro_id uuid, operacion char(1),
                 campos text[], antes jsonb, despues jsonb, sesion_id uuid,
                 personal_declarado_id uuid, personal_nombre text, ambito text, navegador text, ip inet)
language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
begin
  if not app.es_jefe() then
    raise exception 'Solo el jefe del servicio' using errcode = '42501';
  end if;
  return query
    select c.id, c.ocurrido_en, c.tabla, c.registro_id, c.operacion, c.campos, c.antes, c.despues,
           c.sesion_id, c.personal_declarado_id, p.nombre_completo, c.ambito, c.navegador, c.ip
      from auditoria.cambios c
      left join public.personal p on p.id = c.personal_declarado_id and p.servicio_id = c.servicio_id
     where c.servicio_id = app.servicio_id()
       and (desde is null or c.ocurrido_en >= desde)
       and (hasta is null or c.ocurrido_en < hasta)
     order by c.ocurrido_en desc, c.id desc
     limit greatest(1, least(coalesce(limite, 200), 1000));
end $$;

create or replace function app.lecturas_del_servicio(
  desde timestamptz default null, hasta timestamptz default null, limite integer default 200
) returns table (id bigint, ocurrido_en timestamptz, objeto_tipo text, objeto_id uuid,
                 accion auditoria.accion_lectura, sesion_id uuid, personal_declarado_id uuid,
                 personal_nombre text, ambito text, navegador text, ip inet)
language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
begin
  if not app.es_jefe() then
    raise exception 'Solo el jefe del servicio' using errcode = '42501';
  end if;
  return query
    select l.id, l.ocurrido_en, l.objeto_tipo, l.objeto_id, l.accion, l.sesion_id,
           l.personal_declarado_id, p.nombre_completo, l.ambito, l.navegador, l.ip
      from auditoria.lecturas l
      left join public.personal p on p.id = l.personal_declarado_id and p.servicio_id = l.servicio_id
     where l.servicio_id = app.servicio_id()
       and (desde is null or l.ocurrido_en >= desde)
       and (hasta is null or l.ocurrido_en < hasta)
     order by l.ocurrido_en desc, l.id desc
     limit greatest(1, least(coalesce(limite, 200), 1000));
end $$;

revoke all on function app.registrar_lectura(text, uuid, text) from public, anon, trabajador_mensajes;
revoke all on function app.historial_de(text, uuid) from public, anon, trabajador_mensajes;
revoke all on function app.cambios_del_servicio(timestamptz, timestamptz, integer) from public, anon, trabajador_mensajes;
revoke all on function app.lecturas_del_servicio(timestamptz, timestamptz, integer) from public, anon, trabajador_mensajes;
grant execute on function app.registrar_lectura(text, uuid, text) to authenticated;
grant execute on function app.historial_de(text, uuid) to authenticated;
grant execute on function app.cambios_del_servicio(timestamptz, timestamptz, integer) to authenticated;
grant execute on function app.lecturas_del_servicio(timestamptz, timestamptz, integer) to authenticated;

-- ── Tablas auditadas ───────────────────────────────────────────────────────────
-- Exentas (con motivo, ver 999_guardas_globales.sql): configuracion_historial (ya es el
-- historial inmutable de la configuración), cat_diagnosticos (global, solo por migración),
-- mensajes_salientes (outbox técnico que mueve el worker; su contenido es reservado),
-- telegram_entrantes (ya es un registro de solo inserción).
call auditoria.activar('public.unidades');
call auditoria.activar('public.servicios');
call auditoria.activar('public.configuracion_servicio', '{}', '{servicio_id}');
call auditoria.activar('public.personal');
call auditoria.activar('public.sesiones_dispositivo');
call auditoria.activar('public.cat_procedimientos');
call auditoria.activar('public.estancia_esperada');
call auditoria.activar('public.metas_tiempo');
call auditoria.activar('public.cat_servicios_interconsulta');
call auditoria.activar('public.notificaciones');
-- El chat_id es la llave primaria pero es reservado: el registro se identifica por la persona.
call auditoria.activar('public.telegram_vinculos', '{}', '{personal_id,paciente_id}');

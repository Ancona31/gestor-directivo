-- 0822 · Acceso: la dirección del hospital nace sola, al azar, y la jefatura la puede cambiar
-- (auditoría de arranque, docs/especificacion/origen/acceso.md «Arranque y auditoría externa
-- (10 dic 2026, noche)», hallazgo G4/R7).
--
-- Hasta 0821 nadie llenaba privado.codigos_hospital: ni app.primer_arranque (0091/0096), ni una
-- pantalla, ni una función. En un despliegue nuevo /h/<código> no existía y nadie podía entrar con
-- nombre y PIN. Ahora:
--
-- 1. app.codigo_hospital_al_azar() → text (interna): 12 símbolos al azar (gen_random_bytes) del
--    alfabeto «23456789abcdefghjkmnpqrstuvwxyz» (31 símbolos: minúsculas y dígitos sin 0/o, 1/l/i),
--    en tres grupos de 4 («k7mq-3xht-9cwa»). Cumple el check de la tabla (0800). NO se deriva del
--    nombre del hospital (descartado por Ángel, 10 dic).
--    Largo: la dirección es lo único que protege la lista de nombres (búsqueda de /entrada) y la
--    entrada misma. 31^12 ≈ 7.9·10^17 (≈ 59 bits). Aun con un millón de direcciones probadas por
--    segundo (muy por encima del freno por IP de /h/, 120 cada 10 min), encontrar UNA de 1 000
--    hospitales tomaría en promedio 31^12 / (2 · 1 000 · 10^6) s ≈ 12 años; enumerar no es viable.
--    Con 10 símbolos (≈ 50 bits) serían ~4 días a ese ritmo: por eso 12.
-- 2. app.crear_codigo_hospital(p_unidad uuid) → text (interna): crea el código vigente de una unidad
--    que no tiene uno (reintenta ante el raro choque con otro código, que es único para siempre).
-- 3. Disparador codigo_hospital_nuevo (after insert on public.unidades): toda unidad nace, en la
--    MISMA transacción, con su dirección. Vale para app.primer_arranque, la semilla, las pruebas y
--    cualquier alta futura de unidad: ninguna puede existir sin código.
-- 4. Disparador diferido codigo_hospital_siempre (constraint trigger sobre privado.codigos_hospital):
--    al terminar una transacción que revoca o borra un código, la unidad debe seguir teniendo uno
--    vigente. Cambiar la dirección (5) revoca y crea en la misma transacción.
-- 5. app.fn_cambiar_direccion_hospital() → text                           [authenticated]
--    Solo el jefe TITULAR del servicio de la sesión (no el suplente; 42501 a los demás). Revoca la
--    dirección vigente de su unidad y crea otra al azar; registra 'direccion_cambiada' (sin el
--    código) en la bitácora de acceso de cada servicio de la unidad y avisa a la jefatura de los
--    demás servicios. Devuelve el código nuevo. La unidad sale de la sesión; no recibe parámetros.
--    Enfriamiento: un cambio por unidad cada 24 h (55000; el hint lleva cuándo se puede otra vez).
--    Cuenta el evento 'direccion_cambiada' de una jefatura; la siembra (6) no cuenta.
-- 6. Siembra: cada unidad que hoy no tiene código vigente, o tiene uno que no es del formato al
--    azar (puesto a mano), recibe uno al azar, una por una; la anterior se revoca y se avisa.
-- 7. app.agregar_tipos_evento_acceso(text[]) (interna, para esta y las siguientes migraciones):
--    agrega tipos al check de public.eventos_acceso sin perder los que ya había.
--
-- Reglas de varias unidades: sin tablas nuevas; todo por unidad (nunca «el único» hospital); la
-- función de la jefatura toma servicio y unidad de la sesión en su primera línea.

-- ── 7. Tipos de evento (los usa 0822–0826) ─────────────────────────────────────
create or replace function app.agregar_tipos_evento_acceso(p_tipos text[])
returns void
language plpgsql set search_path = pg_catalog, public, pg_temp as $$
declare
  v_tipos text[];
begin
  -- Desde 0810 la restricción es «tipo = any ('{…}'::text[])» (ver 0816).
  select array_agg(distinct t order by t) into v_tipos
    from pg_constraint k
   cross join lateral (
     select unnest(string_to_array(substring(pg_get_constraintdef(k.oid) from '''\{([a-z0-9_,]+)\}'''), ',')) as t
     union
     select m[1] from regexp_matches(pg_get_constraintdef(k.oid), '''([a-z0-9_]+)''', 'g') m) x
   where k.conrelid = 'public.eventos_acceso'::regclass and k.conname = 'eventos_acceso_tipo_check'
     and t is not null;
  if v_tipos is null then
    raise exception 'eventos_acceso_tipo_check no existe' using errcode = 'P0001';
  end if;
  v_tipos := array(select distinct t from unnest(v_tipos || p_tipos) t order by 1);
  alter table public.eventos_acceso drop constraint eventos_acceso_tipo_check;
  execute format('alter table public.eventos_acceso add constraint eventos_acceso_tipo_check check (tipo = any (%L::text[]))',
                 v_tipos);
end $$;
revoke all on function app.agregar_tipos_evento_acceso(text[]) from public, anon, authenticated, service_role;

do $$ begin perform app.agregar_tipos_evento_acceso(array['direccion_creada', 'direccion_cambiada']); end $$;

-- ── 1. Código al azar ──────────────────────────────────────────────────────────
create or replace function app.codigo_hospital_al_azar()
returns text
language plpgsql volatile set search_path = pg_catalog, extensions, public, pg_temp as $$
declare
  c_alfabeto constant text := '23456789abcdefghjkmnpqrstuvwxyz';  -- 31 símbolos
  v_bytes bytea;
  v_byte integer;
  v_simbolos text := '';
  i integer;
begin
  -- Rechazo para no sesgar: solo los bytes < 248 (= 31 · 8) sirven; byte % 31 es uniforme.
  while length(v_simbolos) < 12 loop
    v_bytes := gen_random_bytes(32);
    for i in 0 .. 31 loop
      v_byte := get_byte(v_bytes, i);
      if v_byte < 248 and length(v_simbolos) < 12 then
        v_simbolos := v_simbolos || substr(c_alfabeto, (v_byte % 31) + 1, 1);
      end if;
    end loop;
  end loop;
  return substr(v_simbolos, 1, 4) || '-' || substr(v_simbolos, 5, 4) || '-' || substr(v_simbolos, 9, 4);
end $$;
revoke all on function app.codigo_hospital_al_azar() from public, anon, authenticated, service_role;

-- ── 2. Crear el código vigente de una unidad ───────────────────────────────────
-- Interna: la llaman el disparador de unidades, la siembra y fn_cambiar_direccion_hospital (que
-- antes revoca el vigente). Si la unidad ya tiene uno vigente, lo devuelve sin crear otro.
create or replace function app.crear_codigo_hospital(p_unidad uuid)
returns text
language plpgsql security definer set search_path = pg_catalog, extensions, public, pg_temp as $$
declare
  v_codigo text;
  v_intento integer := 0;
begin
  if p_unidad is null then
    raise exception 'Unidad requerida' using errcode = '22023';
  end if;
  -- Dos altas a la vez para la misma unidad: la segunda espera y ve la primera.
  perform pg_advisory_xact_lock(hashtextextended('codigo_hospital:' || p_unidad::text, 0));
  select c.codigo into v_codigo from privado.codigos_hospital c
   where c.unidad_id = p_unidad and c.revocado_en is null;
  if v_codigo is not null then
    return v_codigo;
  end if;
  loop
    v_intento := v_intento + 1;
    v_codigo := app.codigo_hospital_al_azar();
    begin
      insert into privado.codigos_hospital (unidad_id, codigo) values (p_unidad, v_codigo);
      return v_codigo;
    exception when unique_violation then
      -- Otro código (vigente o revocado: nunca se reasigna) ya era ese. Con ~59 bits no pasa en la
      -- práctica; si pasara 10 veces seguidas algo está mal en el generador.
      if v_intento >= 10 then
        raise exception 'No se pudo crear la dirección del hospital' using errcode = 'P0001';
      end if;
    end;
  end loop;
end $$;
revoke all on function app.crear_codigo_hospital(uuid) from public, anon, authenticated, service_role;

-- ── 3. Toda unidad nace con su dirección ───────────────────────────────────────
create or replace function app.codigo_hospital_de_unidad_nueva()
returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  perform app.crear_codigo_hospital(new.id);
  return null;
end $$;
revoke all on function app.codigo_hospital_de_unidad_nueva() from public, anon, authenticated, service_role;
create trigger codigo_hospital_nuevo
  after insert on public.unidades
  for each row execute function app.codigo_hospital_de_unidad_nueva();

-- ── 4. Nunca sin dirección ─────────────────────────────────────────────────────
-- Diferido: revocar y crear en la misma transacción (cambiar la dirección) pasa; revocar o borrar
-- la última y terminar así, no. Una unidad que ya no existe no cuenta.
create or replace function app.codigo_hospital_siempre()
returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if exists (select from public.unidades u where u.id = old.unidad_id)
     and not exists (select from privado.codigos_hospital c
                      where c.unidad_id = old.unidad_id and c.revocado_en is null) then
    raise exception 'La unidad se quedaría sin dirección: crea otra en la misma operación'
      using errcode = '23514';
  end if;
  return null;
end $$;
revoke all on function app.codigo_hospital_siempre() from public, anon, authenticated, service_role;
create constraint trigger codigo_hospital_siempre
  after update or delete on privado.codigos_hospital
  deferrable initially deferred
  for each row execute function app.codigo_hospital_siempre();

-- ── 5. Cambiar la dirección (jefe titular) ─────────────────────────────────────
create or replace function app.fn_cambiar_direccion_hospital()
returns text
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_unidad uuid := app.unidad_id();
  j public.personal := app.jefe();
  v_codigo text;
  s record;
  v_marca text := to_char(now() at time zone 'UTC', 'YYYYMMDDHH24MISSMS');
begin
  if v_servicio is null or v_unidad is null or j.id is null or j.tipo <> 'jefe'
     or j.servicio_id <> v_servicio or j.unidad_id <> v_unidad then
    raise exception 'Solo el jefe titular del servicio' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('codigo_hospital:' || v_unidad::text, 0));
  -- Enfriamiento: un cambio por unidad cada 24 h (un error o un clic de más no deja al hospital
  -- cambiando de dirección; si se filtra otra vez, al día siguiente).
  -- Cuenta solo el cambio de una jefatura ('direccion_cambiada'), no la siembra (6, 'direccion_creada').
  if exists (select from public.eventos_acceso e
              where e.unidad_id = v_unidad and e.tipo = 'direccion_cambiada'
                and e.ocurrido_en > now() - interval '24 hours') then
    raise exception 'La dirección ya se cambió en las últimas 24 horas' using errcode = '55000',
      hint = to_char(((select max(e.ocurrido_en) from public.eventos_acceso e
                        where e.unidad_id = v_unidad and e.tipo = 'direccion_cambiada')
                      + interval '24 hours') at time zone 'UTC',
                     'YYYY-MM-DD"T"HH24:MI:SS"Z"');
  end if;
  -- La guarda «nunca sin dirección» se revisa al final (aunque quien llama la haya puesto inmediata):
  -- entre revocar y crear la unidad no tiene ninguna.
  set constraints privado.codigo_hospital_siempre deferred;
  update privado.codigos_hospital c set revocado_en = now()
   where c.unidad_id = v_unidad and c.revocado_en is null;
  v_codigo := app.crear_codigo_hospital(v_unidad);
  for s in select x.id from public.servicios x where x.unidad_id = v_unidad order by x.id loop
    perform app.registrar_evento_acceso(s.id, 'direccion_cambiada', j.id, null,
      'la dirección anterior del hospital dejó de servir');
    if s.id <> v_servicio then
      perform app.fn_notificar(s.id, 'direccion_cambiada', 'atencion',
        'Cambió la dirección del hospital',
        'direccion_cambiada:' || v_unidad::text || ':' || v_marca,
        'La dirección anterior ya no sirve. Comparte la nueva con tu gente (Jefatura › Accesos).');
    end if;
  end loop;
  return v_codigo;
end $$;
revoke all on function app.fn_cambiar_direccion_hospital() from public, anon, authenticated, service_role;
grant execute on function app.fn_cambiar_direccion_hospital() to authenticated;

-- ── 6. Siembra: toda unidad con una dirección al azar ──────────────────────────
-- Las que no tienen y las que tienen una que no es del formato al azar (puesta a mano, quizá
-- derivada del nombre del hospital: adivinable). Esa se revoca y se sustituye, y se avisa a la
-- jefatura de cada servicio de la unidad (hay que volver a compartirla). Una por una.
do $$
declare
  u record;
  s record;
begin
  set constraints privado.codigo_hospital_siempre deferred;
  for u in
    select x.id,
           (select c.codigo from privado.codigos_hospital c
             where c.unidad_id = x.id and c.revocado_en is null) as vieja
      from public.unidades x
     where not exists (select from privado.codigos_hospital c
                        where c.unidad_id = x.id and c.revocado_en is null
                          and c.codigo ~ '^[2-9a-hjkmnp-z]{4}-[2-9a-hjkmnp-z]{4}-[2-9a-hjkmnp-z]{4}$')
     order by x.id
  loop
    update privado.codigos_hospital c set revocado_en = now()
     where c.unidad_id = u.id and c.revocado_en is null;
    perform app.crear_codigo_hospital(u.id);
    for s in select y.id from public.servicios y where y.unidad_id = u.id order by y.id loop
      perform app.registrar_evento_acceso(s.id, 'direccion_creada', null, null,
        case when u.vieja is null then 'dirección del hospital creada al azar'
             else 'dirección al azar en lugar de la puesta a mano (la anterior ya no sirve)' end);
      if u.vieja is not null then
        perform app.fn_notificar(s.id, 'direccion_cambiada', 'atencion',
          'Cambió la dirección del hospital',
          'direccion_cambiada:siembra:' || u.id::text,
          'La dirección puesta a mano ya no sirve: ahora es una al azar. Compártela de nuevo (Jefatura › Accesos).');
      end if;
    end loop;
  end loop;
end $$;

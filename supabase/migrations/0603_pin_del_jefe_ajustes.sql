-- 0603 · PIN del jefe: ajustes (6 dic 2026). Origen: docs/especificacion/origen/entrevista-6-dic.md
-- (§ PIN del jefe) y docs/especificacion/origen/pin-del-jefe.md. Reporte:
-- docs/estado/reportes/p2-pin-del-jefe-ajustes.md.
--
-- 1. La verificación del jefe (passkey o PIN) dura 12 h DESDE EL ÚLTIMO USO, no desde que se
--    confirmó. privado.segundo_factor_sesiones.verificado_en pasa a ser «último uso registrado»
--    (lo renueva app.fn_segundo_factor_uso(true), como mucho cada 5 min, desde la navegación del
--    jefe y desde sus toques en la pantalla) y la nueva confirmado_en guarda cuándo confirmó de
--    verdad. Tope absoluto: 7 días desde la confirmación, aunque la siga usando (una sesión robada
--    que se mantenga activa no vive para siempre). Las mismas reglas para passkey y PIN.
--    El nombre de la columna verificado_en se conserva: 0091 (recuperación) la pone en -infinity
--    para anular las sesiones, y las pruebas y la demo la siembran; con -infinity ya no se renueva.
-- 2. Rechazar PIN obvios al crear o cambiar (app.pin_es_obvio): cuatro iguales, secuencias de
--    cuatro seguidos hacia arriba o hacia abajo, ABAB (1212, 2020), AABB (1122), columnas del
--    teclado (2580, 0852, 1470, 0741, 3690, 0963) y años 1900–2099. 408 de 10 000. Un PIN ya
--    creado sigue valiendo (solo se revisa al definir). La misma lista en src/lib/acceso/pin-jefe.ts.
--
-- Funciones redefinidas (última definición previa): app.jefe() (0190), app.fn_estado_cuenta()
-- (0082), app.verificada_con, app.marcar_segundo_factor, app.pin_cuenta_verificar y
-- app.pin_cuenta_definir (0597). Mismas firmas; `create or replace` conserva los grants.
-- De paso, en app.jefe() y app.fn_estado_cuenta() la fecha de la suplencia sale de la zona de la
-- unidad de la persona (app.fecha_local, 0240) y no de la zona fija: para la unidad existente da
-- el mismo día (regla 2 de scripts/verificar-aislamiento.mjs).

-- ── 1. Cuándo se confirmó (tope absoluto) ──────────────────────────────────────
alter table privado.segundo_factor_sesiones add column confirmado_en timestamptz;
update privado.segundo_factor_sesiones set confirmado_en = verificado_en;
alter table privado.segundo_factor_sesiones
  alter column confirmado_en set default now(),
  alter column confirmado_en set not null;
comment on column privado.segundo_factor_sesiones.verificado_en is
  'Último uso registrado de la sesión verificada (0603: la ventana de 12 h cuenta desde aquí).';
comment on column privado.segundo_factor_sesiones.confirmado_en is
  'Cuándo se confirmó con passkey o PIN (0603: tope absoluto de 7 días desde aquí).';

-- Regla (escrita igual en cada función, sin ayudante: app.jefe() va en cada política y un
-- ayudante con search_path fijo se re-planearía en cada llamada, ver 0190):
--   verificado_en > now() - interval '12 hours' and confirmado_en > now() - interval '7 days'

-- El jefe autenticado (mismo cuerpo que 0190, con la ventana deslizante y el tope).
create or replace function app.jefe() returns public.personal
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  r public.personal;
begin
  select p.* into r
    from public.personal p
   where p.auth_user_id = auth.uid() and p.activo
     and (p.tipo = 'jefe'
          or exists (select from public.suplencias_jefatura s
                      where s.personal_id = p.id and s.anulado_en is null
                        and app.fecha_local(now(), (select u.zona_horaria from public.unidades u
                                                     where u.id = p.unidad_id))
                            between s.desde and s.hasta))
     and (not p.requiere_segundo_factor
          or exists (select from privado.segundo_factor_sesiones v
                      where v.user_id = auth.uid() and v.sesion_auth = app.sesion_auth_id()
                        and v.verificado_en > now() - interval '12 hours'
                        and v.confirmado_en > now() - interval '7 days'));
  if not found then
    return null;
  end if;
  return r;
end $$;

-- Estado de la cuenta de quien llama (mismo cuerpo que 0082, con la misma regla).
create or replace function app.fn_estado_cuenta()
returns table (personal_id uuid, nombre text, titular boolean, suplencia_vigente boolean,
               requiere_segundo_factor boolean, tiene_passkey boolean, verificada boolean)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  return query
    select p.id, p.nombre_completo, p.tipo = 'jefe',
           exists (select from public.suplencias_jefatura s
                    where s.personal_id = p.id and s.anulado_en is null
                      and app.fecha_local(now(), (select u.zona_horaria from public.unidades u
                                                   where u.id = p.unidad_id))
                          between s.desde and s.hasta),
           p.requiere_segundo_factor,
           exists (select from privado.credenciales_webauthn c
                    where c.auth_user_id = auth.uid() and c.revocada_en is null),
           exists (select from privado.segundo_factor_sesiones v
                    where v.user_id = auth.uid() and v.sesion_auth = app.sesion_auth_id()
                      and v.verificado_en > now() - interval '12 hours'
                      and v.confirmado_en > now() - interval '7 days')
      from public.personal p
     where p.auth_user_id = auth.uid() and p.activo;
end $$;

-- Con qué se verificó esa sesión (vigente): 'passkey', 'pin' o nulo.
create or replace function app.verificada_con(usuario uuid, sesion_auth uuid) returns text
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select v.metodo from privado.segundo_factor_sesiones v
   where v.sesion_auth = verificada_con.sesion_auth and v.user_id = verificada_con.usuario
     and v.verificado_en > now() - interval '12 hours'
     and v.confirmado_en > now() - interval '7 days'
$$;

-- La passkey confirma: último uso y confirmación, ahora.
create or replace function app.marcar_segundo_factor(usuario uuid, sesion_auth uuid)
returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  p public.personal;
begin
  select * into p from public.personal x where x.auth_user_id = usuario;
  if p.id is null or marcar_segundo_factor.sesion_auth is null then
    raise exception 'Cuenta no ligada' using errcode = '42501';
  end if;
  insert into privado.segundo_factor_sesiones as v (sesion_auth, user_id, verificado_en, confirmado_en, metodo)
  values (marcar_segundo_factor.sesion_auth, usuario, now(), now(), 'passkey')
  on conflict on constraint segundo_factor_sesiones_pkey do update
    set verificado_en = now(), confirmado_en = now(), metodo = 'passkey'
   where v.user_id = excluded.user_id;
  perform app.registrar_evento_acceso(p.servicio_id, 'segundo_factor', p.id, null, null, usuario);
end $$;

-- ── Último uso: renovar la ventana y decir cuánto le queda ─────────────────────
-- Quien llama es SIEMPRE la sesión (auth.uid() y el session_id del JWT): ningún id viene del
-- cliente. Primero la persona de la sesión (y con ella su servicio); sin persona activa, nada.
-- p_renovar: el servidor la llama así en cada carga de página del jefe y en el latido de sus
-- toques; solo escribe si la sesión sigue vigente y la última renovación tiene 5 min o más
-- (una escritura cada 5 min como mucho, nunca en cada lectura). Una sesión vencida (o anulada
-- por la recuperación, -infinity) no revive: hay que confirmar otra vez.
-- Devuelve: requerido (la cuenta exige segundo factor), vence_en (null si no está vigente),
-- restante_s (segundos que le quedan; 0 si venció) y por_tope (vence por los 7 días, no por
-- falta de uso: la pantalla lo dice distinto).
create or replace function app.fn_segundo_factor_uso(p_renovar boolean default false)
returns table (requerido boolean, vence_en timestamptz, restante_s integer, por_tope boolean)
language plpgsql volatile security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  p public.personal;
  v privado.segundo_factor_sesiones;
  v_sesion uuid := app.sesion_auth_id();
  v_vence timestamptz;
begin
  select x.* into p from public.personal x where x.auth_user_id = auth.uid() and x.activo;
  if p.id is null or v_sesion is null then
    return;
  end if;
  if not p.requiere_segundo_factor then
    return query select false, null::timestamptz, null::integer, false;
    return;
  end if;
  if p_renovar then
    update privado.segundo_factor_sesiones s set verificado_en = now()
     where s.sesion_auth = v_sesion and s.user_id = auth.uid()
       and s.verificado_en > now() - interval '12 hours'
       and s.verificado_en <= now() - interval '5 minutes'
       and s.confirmado_en > now() - interval '7 days';
  end if;
  select s.* into v from privado.segundo_factor_sesiones s
   where s.sesion_auth = v_sesion and s.user_id = auth.uid();
  if v.sesion_auth is null
     or not (v.verificado_en > now() - interval '12 hours'
             and v.confirmado_en > now() - interval '7 days') then
    return query select true, null::timestamptz, 0, false;
    return;
  end if;
  v_vence := least(v.verificado_en + interval '12 hours', v.confirmado_en + interval '7 days');
  return query select true, v_vence,
                      greatest(0, floor(extract(epoch from v_vence - now())))::integer,
                      v.confirmado_en + interval '7 days' <= v.verificado_en + interval '12 hours';
end $$;

-- ── 2. PIN obvios ──────────────────────────────────────────────────────────────
create or replace function app.pin_es_obvio(pin text) returns boolean
language plpgsql immutable set search_path = pg_catalog, pg_temp as $$
declare
  a integer;
  b integer;
  c integer;
  d integer;
begin
  if coalesce(pin, '') !~ '^[0-9]{4}$' then
    return false;
  end if;
  a := substr(pin, 1, 1)::integer;
  b := substr(pin, 2, 1)::integer;
  c := substr(pin, 3, 1)::integer;
  d := substr(pin, 4, 1)::integer;
  return (a = b and b = c and c = d)                             -- 0000 … 9999
      or (b - a = 1 and c - b = 1 and d - c = 1)                 -- 0123 … 6789
      or (a - b = 1 and b - c = 1 and c - d = 1)                 -- 9876 … 3210
      or (a = c and b = d)                                       -- 1212, 2020, 6969
      or (a = b and c = d)                                       -- 1122, 7788
      or pin in ('2580', '0852', '1470', '0741', '3690', '0963') -- columnas del teclado
      or substr(pin, 1, 2) in ('19', '20');                      -- años 1900–2099
end $$;

-- Crear o cambiar el PIN (mismo cuerpo que 0597, más el rechazo de los obvios).
create or replace function app.pin_cuenta_definir(usuario uuid, sesion_auth uuid, pin text)
returns void
language plpgsql security definer
set search_path = pg_catalog, extensions, public, pg_temp as $$
declare
  p public.personal := app.cuenta_con_passkey(usuario, sesion_auth);
begin
  if coalesce(pin, '') !~ '^[0-9]{4}$' then
    raise exception 'El PIN son 4 números' using errcode = '22023';
  end if;
  if app.pin_es_obvio(pin) then
    raise exception 'PIN obvio: elige uno que no sea fácil de adivinar' using errcode = '22023';
  end if;
  insert into privado.pines_cuenta as x (personal_id, unidad_id, servicio_id, hash, actualizado_en)
  values (p.id, p.unidad_id, p.servicio_id, crypt(pin, gen_salt('bf', 10)), now())
  on conflict (personal_id) do update set hash = excluded.hash, actualizado_en = now();
  perform app.pin_cuenta_perdonar(p.id);
  perform app.registrar_evento_acceso(p.servicio_id, 'pin_cuenta_definido', p.id, null, null, usuario);
end $$;

-- Comprobar el PIN (mismo cuerpo que 0597; el PIN correcto confirma: último uso y confirmación).
create or replace function app.pin_cuenta_verificar(
  usuario uuid, sesion_auth uuid, equipo bytea, descripcion text, pin text
) returns table (resultado text, restantes integer, bloqueado_hasta timestamptz)
language plpgsql security definer
set search_path = pg_catalog, extensions, public, pg_temp as $$
declare
  p public.personal := app.cuenta_con_contrasena(usuario);
  k privado.pines_cuenta;
  e privado.pin_cuenta_equipos;
  v_desc text := nullif(left(btrim(coalesce(descripcion, '')), 80), '');
  n integer;
begin
  if p.id is null or pin_cuenta_verificar.sesion_auth is null
     or pin_cuenta_verificar.equipo is null or length(pin_cuenta_verificar.equipo) <> 32 then
    raise exception 'Sin cuenta con contraseña' using errcode = '42501';
  end if;
  select * into k from privado.pines_cuenta x where x.personal_id = p.id for update;
  if k.personal_id is null or k.hash is null then
    return query select 'sin_pin'::text, null::integer, null::timestamptz;
    return;
  end if;
  if app.verificada_con(usuario, pin_cuenta_verificar.sesion_auth) is not null then
    return query select 'ok'::text, null::integer, null::timestamptz;
    return;
  end if;
  if app.pin_cuenta_fallos_vigentes(p.id) >= 15 then
    return query select 'bloqueo_total'::text, 0, null::timestamptz;
    return;
  end if;

  insert into privado.pin_cuenta_equipos (personal_id, unidad_id, servicio_id, equipo, descripcion)
  values (p.id, p.unidad_id, p.servicio_id, pin_cuenta_verificar.equipo, v_desc)
  on conflict do nothing;
  select * into e from privado.pin_cuenta_equipos x
   where x.personal_id = p.id and x.equipo = pin_cuenta_verificar.equipo
     for update;
  if e.bloqueado_hasta is not null and e.bloqueado_hasta > now() then
    return query select 'bloqueado'::text, 0, e.bloqueado_hasta;
    return;
  end if;

  if coalesce(pin, '') ~ '^[0-9]{4}$' and crypt(pin, k.hash) = k.hash then
    update privado.pin_cuenta_equipos x
       set fallos = 0, bloqueado_hasta = null, descripcion = coalesce(v_desc, x.descripcion)
     where x.personal_id = p.id and x.equipo = pin_cuenta_verificar.equipo;
    insert into privado.segundo_factor_sesiones as v (sesion_auth, user_id, verificado_en, confirmado_en, metodo)
    values (pin_cuenta_verificar.sesion_auth, usuario, now(), now(), 'pin')
    on conflict on constraint segundo_factor_sesiones_pkey do update
      set verificado_en = now(), confirmado_en = now(), metodo = 'pin'
     where v.user_id = excluded.user_id;
    get diagnostics n = row_count;
    if n <> 1 then
      raise exception 'Sesión ajena' using errcode = '42501';
    end if;
    perform app.registrar_evento_acceso(p.servicio_id, 'segundo_factor_pin', p.id, null, v_desc, usuario);
    return query select 'ok'::text, null::integer, null::timestamptz;
    return;
  end if;

  insert into privado.pin_cuenta_fallos (personal_id, unidad_id, servicio_id, equipo, descripcion)
  values (p.id, p.unidad_id, p.servicio_id, pin_cuenta_verificar.equipo, coalesce(v_desc, e.descripcion));
  perform app.registrar_evento_acceso(p.servicio_id, 'pin_cuenta_fallido', p.id, null, v_desc, usuario);
  if e.fallos + 1 >= 5 then
    update privado.pin_cuenta_equipos x
       set fallos = 0, bloqueado_hasta = now() + interval '10 minutes'
     where x.personal_id = p.id and x.equipo = pin_cuenta_verificar.equipo
    returning x.bloqueado_hasta into e.bloqueado_hasta;
    perform app.registrar_evento_acceso(p.servicio_id, 'pin_cuenta_bloqueado', p.id, null, v_desc, usuario);
    return query select 'bloqueado'::text, 0, e.bloqueado_hasta;
    return;
  end if;
  update privado.pin_cuenta_equipos x set fallos = x.fallos + 1
   where x.personal_id = p.id and x.equipo = pin_cuenta_verificar.equipo;
  if app.pin_cuenta_fallos_vigentes(p.id) >= 15 then
    perform app.registrar_evento_acceso(p.servicio_id, 'pin_cuenta_bloqueado', p.id, null,
                                        'Tope de la cuenta', usuario);
    return query select 'bloqueo_total'::text, 0, null::timestamptz;
    return;
  end if;
  return query select 'incorrecto'::text, 4 - e.fallos, null::timestamptz;
end $$;

-- ── Ejecución (0015; misma lista en 999) ───────────────────────────────────────
revoke all on function app.fn_segundo_factor_uso(boolean) from public, anon;
grant execute on function app.fn_segundo_factor_uso(boolean) to authenticated;
revoke all on function app.pin_es_obvio(text) from public, anon, authenticated;

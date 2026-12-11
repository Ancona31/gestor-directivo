-- 0823 · Acceso: el plazo de 30 días de los enlaces empieza cuando la entrada nueva ya funcionó
-- (auditoría de arranque, docs/especificacion/origen/acceso.md «Arranque y auditoría externa
-- (10 dic 2026, noche)», hallazgo G1/R8).
--
-- 0808 sembraba enlaces_hasta = hoy + 30 al aplicarse (y al crear cada servicio) y el plazo corría
-- aunque la entrada nueva no pudiera usarse (sin dirección del hospital o sin la clave de los PIN
-- en el servidor): ese día todos quedaban fuera. La base no ve las variables del servidor, así que
-- el plazo ahora empieza con un HECHO comprobable en la base:
--
--   el primer canje de un boleto de entrada con código o con nombre y PIN de alguien del servicio
--   (privado.boletos_acceso.usado_en, origen 'codigo' o 'pin').
--
-- Ese canje solo ocurre si la dirección del hospital existe y la abrió alguien (la unidad sale de
-- app.unidad_de_codigo), si la clave de los PIN del servidor es la buena (la huella del código o
-- el prehash del PIN coincidieron) y si Supabase dejó crear la sesión anónima del navegador
-- (canjear_boleto exige el usuario nuevo). Es decir: la entrada nueva funciona de punta a punta.
--
-- 1. privado.transicion_acceso: enlaces_hasta admite nulo (= el plazo aún no empieza) y se agrega
--    plazo_desde (cuándo empezó). Nulo los dos o ninguno.
-- 2. app.transicion_vigente(servicio): sin plazo todavía, VIGENTE (los enlaces y el PIN de 4 siguen
--    sirviendo y app.mantener_accesos no cierra a nadie). Sin fila (no debería pasar): apagados,
--    como en 0808.
-- 3. app.iniciar_plazo_transicion(servicio, desde) (interna): enlaces_hasta = día de «desde» en la
--    zona de la unidad + 30; registra 'transicion_iniciada' y avisa a la jefatura. Solo la primera
--    vez. Disparador plazo_de_la_transicion sobre privado.boletos_acceso.
-- 4. Servicio nuevo (disparador de 0808): nace SIN plazo.
-- 5. Servicios que ya existen (staging): se recalcula con la misma regla. Si alguno ya tuvo un canje
--    con código o PIN, su plazo empieza en el primero; si no, se borra el plazo de 0808 (que corría
--    sin que la entrada nueva pudiera usarse) y los enlaces siguen sirviendo hasta que empiece.
-- 6. app.resumen_accesos_del_servicio() (se reemplaza; misma lectura que 0808 más tres columnas):
--    hoy (el día del servicio, para contar los días que faltan sin zona horaria en la app),
--    plazo_iniciado y con_enlace (personas del servicio que aún tienen un enlace personal vivo).
--
-- Reglas de varias unidades: cada servicio con su plazo y su «hoy»; las funciones toman el
-- servicio de la fila que procesan o de la sesión; nada viene del cliente.

do $$ begin perform app.agregar_tipos_evento_acceso(array['transicion_iniciada']); end $$;

-- ── 1. Plazo opcional ──────────────────────────────────────────────────────────
-- (La restricción «nulos los dos o ninguno» se agrega en el punto 5, ya recalculadas las filas de
-- 0808, que traen fecha sin plazo_desde.)
alter table privado.transicion_acceso
  alter column enlaces_hasta drop not null,
  add column plazo_desde timestamptz;

-- ── 2. Vigente mientras el plazo no empiece ────────────────────────────────────
create or replace function app.transicion_vigente(p_servicio uuid)
returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce((select t.enlaces_hasta is null
                          or app.hoy_del_servicio(p_servicio) < t.enlaces_hasta
                     from privado.transicion_acceso t where t.servicio_id = p_servicio), false)
$$;

-- ── 3. Empieza el plazo ────────────────────────────────────────────────────────
create or replace function app.iniciar_plazo_transicion(p_servicio uuid, p_desde timestamptz)
returns date
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_hasta date;
begin
  v_hasta := app.fecha_local(p_desde, coalesce(app.zona_horaria_servicio(p_servicio),
                                               app.zona_horaria_de_fabrica())) + 30;
  update privado.transicion_acceso t
     set plazo_desde = p_desde, enlaces_hasta = v_hasta
   where t.servicio_id = p_servicio and t.enlaces_hasta is null;
  if not found then
    return null;
  end if;
  perform app.registrar_evento_acceso(p_servicio, 'transicion_iniciada', null, null,
    format('la entrada nueva ya funcionó; los enlaces personales sirven hasta el %s',
           to_char(v_hasta - 1, 'DD/MM/YYYY')));
  if exists (select from privado.enlaces_acceso e
              where e.servicio_id = p_servicio and e.revocado_en is null and not e.para_piso
                and (e.personal_id is not null or e.ambito = 'personal')) then
    perform app.fn_notificar(p_servicio, 'transicion_iniciada', 'info',
      format('Los enlaces anteriores se apagan el %s', to_char(v_hasta, 'DD/MM/YYYY')),
      'transicion_iniciada:' || p_servicio::text,
      'Alguien ya entró con su código o su PIN: la entrada nueva funciona. Quien aún use su enlace tiene 30 días para crear su PIN.');
  end if;
  return v_hasta;
end $$;
revoke all on function app.iniciar_plazo_transicion(uuid, timestamptz) from public, anon, authenticated, service_role;

create or replace function app.plazo_por_boleto_canjeado()
returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  perform app.iniciar_plazo_transicion(new.servicio_id, new.usado_en);
  return null;
end $$;
revoke all on function app.plazo_por_boleto_canjeado() from public, anon, authenticated, service_role;
create trigger plazo_de_la_transicion
  after update of usado_en on privado.boletos_acceso
  for each row
  when (old.usado_en is null and new.usado_en is not null and new.origen in ('codigo', 'pin'))
  execute function app.plazo_por_boleto_canjeado();

-- ── 4. Servicio nuevo: sin plazo hasta que su entrada funcione ─────────────────
create or replace function app.transicion_de_servicio_nuevo()
returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  insert into privado.transicion_acceso (servicio_id, unidad_id, enlaces_hasta, plazo_desde)
  values (new.id, new.unidad_id, null, null)
  on conflict (servicio_id) do nothing;
  return null;
end $$;

-- ── 5. Los servicios que ya existen, con la misma regla ────────────────────────
do $$
declare
  s record;
  v_desde timestamptz;
begin
  for s in select t.servicio_id from privado.transicion_acceso t order by t.servicio_id loop
    select min(b.usado_en) into v_desde from privado.boletos_acceso b
     where b.servicio_id = s.servicio_id and b.usado_en is not null and b.origen in ('codigo', 'pin');
    update privado.transicion_acceso t set enlaces_hasta = null, plazo_desde = null
     where t.servicio_id = s.servicio_id;
    if v_desde is not null then
      perform app.iniciar_plazo_transicion(s.servicio_id, v_desde);
    end if;
  end loop;
end $$;
alter table privado.transicion_acceso
  add constraint transicion_acceso_plazo check ((enlaces_hasta is null) = (plazo_desde is null));

-- ── 6. Contador de Jefatura ────────────────────────────────────────────────────
drop function app.resumen_accesos_del_servicio();
create function app.resumen_accesos_del_servicio()
returns table (total integer, con_pin integer, enlaces_hasta date, hoy date, plazo_iniciado boolean,
               con_enlace integer)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_unidad uuid := app.unidad_id();
begin
  if v_servicio is null or not app.es_jefe() then
    raise exception 'Solo el jefe del servicio o su suplente' using errcode = '42501';
  end if;
  return query
    select count(*)::integer,
           count(*) filter (where exists (select from privado.pines k
                                           where k.personal_id = p.id and k.hash is not null
                                             and k.version = 2 and k.apagado_en is null))::integer,
           app.enlaces_hasta(v_servicio),
           app.hoy_del_servicio(v_servicio),
           app.enlaces_hasta(v_servicio) is not null,
           count(*) filter (where exists (select from privado.enlaces_acceso e
                                           where e.personal_id = p.id and e.servicio_id = v_servicio
                                             and e.revocado_en is null and not e.para_piso))::integer
      from public.personal p
     where p.servicio_id = v_servicio and p.unidad_id = v_unidad and p.activo
       and p.tipo in ('medico_base', 'residente');
end $$;
revoke all on function app.resumen_accesos_del_servicio() from public, anon, authenticated, service_role;
grant execute on function app.resumen_accesos_del_servicio() to authenticated;

-- 0802 · Acceso, PIN de 6 con prehash (plan técnico docs/propuestas/acceso-plan-tecnico.md §1
-- «PIN», §2, §6.1, §6.2 y §6.6; especificación docs/especificacion/acceso.md §4 y §5).
--
-- 1. privado.pines: version (1 = PIN de 4 heredado, bcrypt del PIN en claro; 2 = PIN de 6, bcrypt
--    del prehash), pimienta_version (qué pimienta del servidor; 1 por ahora) y apagado_en.
--    El prehash lo calcula SOLO el servidor de la app: HMAC-SHA256(pimienta, persona ‖ ':' ‖ PIN)
--    en hex (src/lib/servidor/privilegiado/pimienta.ts). SQL valida ^[0-9a-f]{64}$ y aplica
--    crypt(…, gen_salt('bf', 10)); una copia de la base no basta para sacar el PIN.
-- 2. privado.pin_fallos (pk persona + clase) reemplaza a privado.pin_intentos, que contaba por
--    sesión (reabrir el enlace del piso daba una sesión nueva y cinco intentos más). pin_intentos
--    queda en desuso (no se borra). Clases: 'propio' (el equipo de la persona) y 'otros' (equipo
--    desconocido o computadora del piso); los fallos de una clase nunca pausan la otra.
-- 3. app.comprobar_pin(persona, clase, prehash, pin_v1) → 'ok'|'incorrecto'|'pausado'|'apagado'
--    (interna). Reglas:
--    · Siempre corre UN bcrypt de costo 10: contra el hash real o contra uno ficticio si la
--      persona no existe, no tiene PIN, lo tiene apagado o el formato no es el de su versión.
--      Misma respuesta y mismo trabajo para «no existe», «sin PIN» e «incorrecto».
--    · El fallo cuenta también a quien no tiene PIN (si existe la persona).
--    · 5 fallos seguidos de una clase → pausa de 10 min; las tandas siguientes, 20, 40 y 60.
--      Durante la pausa no se comprueba nada (ni el PIN bueno) y no se cuenta.
--    · Clase 'otros': 10 fallos sin acierto apagan el PIN (privado.pines.apagado_en), avisan al
--      dueño y registran pin_apagado. A quien no tiene PIN se le responde igual ('apagado') para no
--      revelar nada. Clase 'propio': nunca se apaga, solo esperas crecientes.
--    · Un acierto limpia su clase (no la otra).
--    · PIN v1 (4 dígitos, parámetro aparte p_pin_v1): solo si la persona aún no tiene v2 y
--      app.pin_v1_vigente(servicio) (0808 la redefinirá con la fecha de transicion_acceso).
-- 4. Tope del hospital: 200 fallos en una hora desde la clase 'otros' en una unidad pausan 15 min
--    la entrada por PIN en equipos nuevos de esa unidad (app.tope_hospital_vigente, para
--    app.entrar_con_pin de 0803), avisan a los jefes de cada servicio y registran tope_hospital.
--    Se cuenta con los eventos pin_fallido de la clase 'otros' (detalle «clase otros»); sin tabla
--    nueva. La computadora del piso cuenta para el tope pero no se pausa (es equipo registrado).
-- 5. Funciones de la sesión (authenticated), todas con prehash:
--    · app.fn_definir_pin(prehash): PIN v2 desde la sesión propia desbloqueada; limpia los fallos y
--      el apagado.
--    · app.fn_desbloquear_con_pin(prehash, pin_v1) → (resultado, pausado_hasta): clase 'propio'.
--      Mientras dure la transición también acepta el PIN de 4 de quien aún no tiene el de 6 (para
--      que nadie quede fuera de su propio teléfono).
--    · app.fn_desbloquear_piso(persona, prehash, pin_v1) → (resultado, pausado_hasta): clase
--      'otros'. Persona de otro servicio, de otra unidad, jefe o inexistente: se comprueba contra el
--      hash ficticio y responde 'incorrecto' (antes 42501, que revelaba quién es del servicio).
--      Persona sin acceso vigente (baja o fin de rotación): 'terminado', solo tras PIN correcto.
--      El PIN v1 llega en p_pin_v1 (con p_prehash nulo); nunca los dos.
-- 6. Búsquedas de nombre (nunca la lista completa ni si tiene PIN): mínimo 3 letras, sin acentos
--    ni mayúsculas, cada palabra escrita es el inicio de una palabra del nombre (nombre o
--    apellido, en cualquier orden), máximo 6.
--    · app.buscar_en_piso(texto): sesión de la computadora del piso; médicos de base y residentes
--      activos y con acceso vigente del servicio de la sesión. Límite de 60 búsquedas por 10 min
--      por computadora (es de todos: en el cambio de turno buscan muchos).
--    · app.buscar_personas(hospital, texto, equipo): solo service_role; la unidad sale del código del
--      hospital (app.unidad_de_codigo); límite de 30 búsquedas por 10 min por equipo y unidad.
--    · Se retira app.personal_para_piso (sin grants).
-- 7. Funciones del jefe que siguen hasta que se retiren sus botones: app.fn_desbloquear_pin
--    (quita la pausa), app.fn_restablecer_pin (borra el PIN y los fallos) y app.pines_bloqueados
--    (pausas vigentes), ahora sobre pin_fallos y filtradas por servicio y unidad de la sesión.
-- 8. app.fn_estado_sesion: tiene_pin no cuenta un PIN apagado.

-- ── 1. privado.pines ───────────────────────────────────────────────────────────
alter table privado.pines
  add column version smallint not null default 1 check (version in (1, 2)),
  add column pimienta_version smallint check (pimienta_version between 1 and 32767),
  add column apagado_en timestamptz;
alter table privado.pines
  add constraint pines_pimienta_de_v2 check (version = 1 or pimienta_version is not null);

-- ── 2. privado.pin_fallos ──────────────────────────────────────────────────────
create table privado.pin_fallos (
  personal_id uuid not null,
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null,
  clase text not null check (clase in ('propio', 'otros')),
  -- Fallos de la tanda en curso (a los 5, pausa y vuelve a 0).
  fallos_tanda integer not null default 0 check (fallos_tanda between 0 and 5),
  -- Tandas completas desde el último acierto (escala la espera: 10, 20, 40, 60 min).
  tandas integer not null default 0 check (tandas >= 0),
  -- Fallos desde el último acierto (clase 'otros': a los 10 se apaga el PIN).
  fallos_desde_ok integer not null default 0 check (fallos_desde_ok >= 0),
  pausado_hasta timestamptz,
  actualizado_en timestamptz not null default now(),
  primary key (personal_id, clase),
  foreign key (personal_id, servicio_id) references public.personal (id, servicio_id) on update cascade,
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id)
);
create index pin_fallos_pausados on privado.pin_fallos (servicio_id, pausado_hasta) where pausado_hasta is not null;
alter table privado.pin_fallos enable row level security;
alter table privado.pin_fallos force row level security;
revoke all on privado.pin_fallos from public, anon, authenticated, service_role;

-- Conteo del tope del hospital (eventos pin_fallido por unidad en la última hora).
create index eventos_acceso_unidad_tipo on public.eventos_acceso (unidad_id, tipo, ocurrido_en desc);

-- ── 3. Piezas internas ─────────────────────────────────────────────────────────
-- bcrypt (costo 10, el mismo de los PIN reales) de un valor aleatorio que nadie conoce: se compara
-- contra él cuando no hay hash real, para que la respuesta tarde lo mismo.
create or replace function app.hash_pin_ficticio() returns text
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select '$2a$10$vyBSMaD3xM6pDBjkkyXpAO0zmpwSV6OrzBUB.7hxp1XvlQZHBiclC'::text
$$;

-- ¿Sigue valiendo el PIN de 4 (v1) en este servicio? Hasta que exista privado.transicion_acceso
-- (0808), sí. 0808 la redefine: hasta enlaces_hasta del servicio.
create or replace function app.pin_v1_vigente(p_servicio uuid) returns boolean
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  return p_servicio is not null;
end $$;

-- ¿Está en pausa la entrada por PIN en equipos nuevos de esta unidad (tope del hospital)?
create or replace function app.tope_hospital_vigente(p_unidad uuid) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select exists (select from public.eventos_acceso e
                  where e.unidad_id = p_unidad and e.tipo = 'tope_hospital'
                    and e.ocurrido_en > now() - interval '15 minutes')
$$;

-- Tras un fallo de la clase 'otros' (ya registrado como evento): si la unidad llegó a 200 en la
-- última hora y no está ya en pausa, la pausa 15 min servicio por servicio (evento y aviso a los
-- jefes de cada uno). El candado por unidad evita dos pausas por la misma carrera.
create or replace function app.tope_hospital_contar(p_unidad uuid) returns boolean
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_fallos integer;
  v record;
begin
  select count(*) into v_fallos from (
    select 1 from public.eventos_acceso e
     where e.unidad_id = p_unidad and e.tipo = 'pin_fallido' and e.detalle = 'clase otros'
       and e.ocurrido_en > now() - interval '1 hour'
     limit 200) x;
  if v_fallos < 200 or app.tope_hospital_vigente(p_unidad) then
    return false;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('tope_hospital:' || p_unidad::text, 0));
  if app.tope_hospital_vigente(p_unidad) then
    return false;
  end if;
  for v in select s.id from public.servicios s where s.unidad_id = p_unidad and s.activo order by s.id loop
    perform app.registrar_evento_acceso(v.id, 'tope_hospital', null, null,
      '200 PIN fallidos en 1 h desde equipos desconocidos: entrada por PIN en equipos nuevos en pausa 15 min');
    perform app.fn_notificar(v.id, 'tope_hospital', 'urgente',
      'Muchos intentos fallidos de PIN en el hospital',
      'tope_hospital:' || p_unidad::text || ':' || to_char(now() at time zone 'UTC', 'YYYYMMDDHH24MI'),
      'Durante 15 minutos nadie puede entrar con su PIN desde un equipo nuevo. Los teléfonos ya recordados y la computadora del piso siguen funcionando.');
  end loop;
  return true;
end $$;

-- ── 4. Comprobar un PIN ────────────────────────────────────────────────────────
-- Interna: la llaman las funciones de la sesión (y entrar_con_pin, 0803) DESPUÉS de comprobar que
-- la persona es de su servicio y unidad; si no lo es, pasan persona nula (fallo ficticio).
create or replace function app.comprobar_pin(p_persona uuid, p_clase text, p_prehash text,
                                             p_pin_v1 text default null)
returns text
language plpgsql security definer set search_path = pg_catalog, extensions, public, pg_temp as $$
declare
  v_pausas constant integer[] := array[10, 20, 40, 60];
  p public.personal;
  k privado.pines;
  f privado.pin_fallos;
  v_intento text;
  v_hash text;
  v_calculado text;
  v_ok boolean;
  v_tanda integer;
begin
  if p_clase is null or p_clase not in ('propio', 'otros') then
    raise exception 'Clase de intento inválida' using errcode = '22023';
  end if;
  -- Exactamente una de las dos formas: prehash (v2) o PIN de 4 en claro (v1).
  if p_pin_v1 is null then
    if coalesce(p_prehash, '') !~ '^[0-9a-f]{64}$' then
      raise exception 'PIN con formato inválido' using errcode = '22023';
    end if;
    v_intento := p_prehash;
  else
    if p_prehash is not null or p_pin_v1 !~ '^[0-9]{4}$' then
      raise exception 'PIN con formato inválido' using errcode = '22023';
    end if;
    v_intento := p_pin_v1;
  end if;

  if p_persona is not null then
    select * into p from public.personal x where x.id = p_persona;
  end if;
  if p.id is not null then
    -- Fila de fallos de esta persona y clase, con candado: los intentos simultáneos se forman.
    insert into privado.pin_fallos (personal_id, unidad_id, servicio_id, clase)
    values (p.id, p.unidad_id, p.servicio_id, p_clase)
    on conflict (personal_id, clase) do nothing;
    select * into f from privado.pin_fallos x
     where x.personal_id = p.id and x.clase = p_clase
       for update;
    select * into k from privado.pines x where x.personal_id = p.id;
    if k.hash is not null and k.apagado_en is null
       and ((p_pin_v1 is null and k.version = 2)
            or (p_pin_v1 is not null and k.version = 1 and app.pin_v1_vigente(p.servicio_id))) then
      v_hash := k.hash;
    end if;
  end if;

  -- Siempre un bcrypt, real o ficticio.
  v_calculado := crypt(v_intento, coalesce(v_hash, app.hash_pin_ficticio()));
  v_ok := v_hash is not null and v_calculado = v_hash;

  if p.id is null then
    return 'incorrecto';
  end if;
  if k.apagado_en is not null or (p_clase = 'otros' and f.fallos_desde_ok >= 10) then
    return 'apagado';
  end if;
  if f.pausado_hasta is not null and f.pausado_hasta > now() then
    return 'pausado';
  end if;

  if v_ok then
    update privado.pin_fallos x
       set fallos_tanda = 0, tandas = 0, fallos_desde_ok = 0, pausado_hasta = null, actualizado_en = now()
     where x.personal_id = p.id and x.clase = p_clase;
    return 'ok';
  end if;

  -- Fallo.
  f.fallos_tanda := f.fallos_tanda + 1;
  f.fallos_desde_ok := f.fallos_desde_ok + 1;
  perform app.registrar_evento_acceso(p.servicio_id, 'pin_fallido', p.id, null, 'clase ' || p_clase);

  if p_clase = 'otros' and f.fallos_desde_ok >= 10 then
    update privado.pin_fallos x
       set fallos_tanda = 0, fallos_desde_ok = f.fallos_desde_ok, pausado_hasta = null, actualizado_en = now()
     where x.personal_id = p.id and x.clase = p_clase;
    update privado.pines x set apagado_en = now()
     where x.personal_id = p.id and x.hash is not null and x.apagado_en is null;
    perform app.registrar_evento_acceso(p.servicio_id, 'pin_apagado', p.id, null,
      case when k.hash is not null then '10 fallos desde equipos desconocidos' else '10 fallos (sin PIN)' end);
    if k.hash is not null then
      perform app.fn_notificar(p.servicio_id, 'pin_apagado', 'atencion',
        'Por seguridad apagamos tu PIN',
        'pin_apagado:' || p.id::text || ':' || to_char(now() at time zone 'UTC', 'YYYYMMDDHH24MISS'),
        'Hubo muchos intentos fallidos desde otros equipos. Crea uno nuevo.', p.id, 'personal', p.id);
    end if;
    perform app.tope_hospital_contar(p.unidad_id);
    return 'apagado';
  end if;

  if f.fallos_tanda >= 5 then
    v_tanda := f.tandas + 1;
    update privado.pin_fallos x
       set fallos_tanda = 0, tandas = v_tanda, fallos_desde_ok = f.fallos_desde_ok,
           pausado_hasta = now() + make_interval(mins => v_pausas[least(v_tanda, 4)]),
           actualizado_en = now()
     where x.personal_id = p.id and x.clase = p_clase;
    perform app.registrar_evento_acceso(p.servicio_id, 'pin_pausado', p.id, null,
      format('clase %s · %s min', p_clase, v_pausas[least(v_tanda, 4)]));
    perform app.fn_notificar(p.servicio_id, 'pin_bloqueado', 'atencion',
      format('PIN de %s en pausa por intentos fallidos', p.nombre_completo),
      'pin_pausado:' || p.id::text || ':' || p_clase || ':' || v_tanda::text || ':' ||
        to_char(now() at time zone 'UTC', 'YYYYMMDDHH24'),
      format('Cinco intentos fallidos: %s min de espera. Puedes quitar la pausa en su ficha.',
             v_pausas[least(v_tanda, 4)]),
      null, 'personal', p.id);
    if p_clase = 'otros' then
      perform app.tope_hospital_contar(p.unidad_id);
    end if;
    return 'pausado';
  end if;

  update privado.pin_fallos x
     set fallos_tanda = f.fallos_tanda, fallos_desde_ok = f.fallos_desde_ok, actualizado_en = now()
   where x.personal_id = p.id and x.clase = p_clase;
  if p_clase = 'otros' then
    perform app.tope_hospital_contar(p.unidad_id);
  end if;
  return 'incorrecto';
end $$;

-- ── 5. Funciones de la sesión ──────────────────────────────────────────────────
drop function app.fn_definir_pin(text);
create function app.fn_definir_pin(prehash text)
returns void
language plpgsql security definer set search_path = pg_catalog, extensions, public, pg_temp as $$
declare
  yo public.sesiones_dispositivo := app.sesion();
begin
  if yo.id is null or not yo.nombre_fijo then
    raise exception 'El PIN se crea desde tu propio dispositivo' using errcode = '42501';
  end if;
  if coalesce(prehash, '') !~ '^[0-9a-f]{64}$' then
    raise exception 'PIN con formato inválido' using errcode = '22023';
  end if;
  insert into privado.pines as x (personal_id, hash, version, pimienta_version, apagado_en, actualizado_en)
  values (yo.personal_declarado_id, crypt(prehash, gen_salt('bf', 10)), 2, 1, null, now())
  on conflict (personal_id) do update
    set hash = excluded.hash, version = 2, pimienta_version = excluded.pimienta_version,
        apagado_en = null, actualizado_en = now();
  -- PIN nuevo: se olvidan los fallos de las dos clases (y el apagado).
  update privado.pin_fallos x
     set fallos_tanda = 0, tandas = 0, fallos_desde_ok = 0, pausado_hasta = null, actualizado_en = now()
   where x.personal_id = yo.personal_declarado_id and x.servicio_id = yo.servicio_id;
  perform app.registrar_evento_acceso(yo.servicio_id, 'pin_definido', yo.personal_declarado_id, yo.id);
end $$;

drop function app.fn_desbloquear_con_pin(text);
create function app.fn_desbloquear_con_pin(prehash text default null, pin_v1 text default null,
                                           out resultado text, out pausado_hasta timestamptz)
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s public.sesiones_dispositivo;
begin
  select * into s from public.sesiones_dispositivo x where x.id = auth.uid() and x.revocada_en is null;
  if s.id is null or not s.nombre_fijo or app.estado_de_sesion(s) = 'cerrada' then
    raise exception 'Sin sesión de dispositivo personal' using errcode = '42501';
  end if;
  if exists (select from privado.credenciales_webauthn c where c.sesion_id = s.id and c.revocada_en is null) then
    raise exception 'Este dispositivo se desbloquea con su huella, cara o código' using errcode = '42501';
  end if;
  resultado := app.comprobar_pin(s.personal_declarado_id, 'propio', prehash, pin_v1);
  if resultado = 'ok' then
    insert into privado.actividad_sesiones as a (sesion_id, actividad_en, desbloqueada_en)
    values (s.id, now(), now())
    on conflict (sesion_id) do update set actividad_en = now(), desbloqueada_en = now(), bloqueada_en = null;
    perform app.registrar_evento_acceso(s.servicio_id, 'desbloqueo_pin', s.personal_declarado_id, s.id);
  elsif resultado = 'pausado' then
    select f.pausado_hasta into pausado_hasta from privado.pin_fallos f
     where f.personal_id = s.personal_declarado_id and f.clase = 'propio';
  end if;
end $$;

drop function app.fn_desbloquear_piso(uuid, text);
create function app.fn_desbloquear_piso(persona uuid, prehash text default null, pin_v1 text default null,
                                        out resultado text, out pausado_hasta timestamptz)
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s public.sesiones_dispositivo;
  p public.personal;
  v_vigente boolean;
begin
  select * into s from public.sesiones_dispositivo x where x.id = auth.uid() and x.revocada_en is null;
  if s.id is null or not s.compartida or app.estado_de_sesion(s) = 'cerrada' then
    raise exception 'Sin sesión de computadora del piso' using errcode = '42501';
  end if;
  -- Solo médicos de base y residentes de ESTE servicio y unidad; cualquier otro (o inexistente)
  -- se comprueba contra el hash ficticio: misma respuesta que un PIN incorrecto.
  select * into p from public.personal x
   where x.id = persona and x.servicio_id = s.servicio_id and x.unidad_id = s.unidad_id
     and x.tipo in ('medico_base', 'residente');
  resultado := app.comprobar_pin(p.id, 'otros', prehash, pin_v1);
  if resultado = 'pausado' then
    select f.pausado_hasta into pausado_hasta from privado.pin_fallos f
     where f.personal_id = p.id and f.clase = 'otros';
    return;
  end if;
  if resultado <> 'ok' then
    return;
  end if;
  -- PIN correcto: solo ahora se dice si su acceso terminó.
  v_vigente := p.activo and (app.fin_de_acceso(p.id) is null
                             or app.fin_de_acceso(p.id) >= app.hoy_del_servicio(s.servicio_id));
  if not v_vigente then
    resultado := 'terminado';
    return;
  end if;
  update public.sesiones_dispositivo set personal_declarado_id = p.id, ultimo_uso_en = now()
   where id = s.id;
  insert into privado.actividad_sesiones as a (sesion_id, actividad_en, desbloqueada_en)
  values (s.id, now(), now())
  on conflict (sesion_id) do update set actividad_en = now(), desbloqueada_en = now(), bloqueada_en = null;
  perform app.registrar_evento_acceso(s.servicio_id, 'desbloqueo_piso', p.id, s.id);
end $$;

-- ── 6. Búsquedas de nombre ─────────────────────────────────────────────────────
-- Texto buscado → palabras sin acentos ni mayúsculas, solo letras y números (máximo 5 palabras de
-- hasta 40 caracteres). Interna.
create or replace function app.palabras_de_busqueda(p_texto text) returns text[]
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select coalesce(array(
    select left(t, 40)
      from unnest(regexp_split_to_array(
             btrim(regexp_replace(lower(app.sin_acentos(left(coalesce(p_texto, ''), 120))), '[^a-z0-9]+', ' ', 'g')),
             ' ')) with ordinality as w (t, n)
     where t <> ''
     order by n
     limit 5), '{}')
$$;

-- ¿Cada palabra buscada es el inicio de alguna palabra del nombre? Interna.
create or replace function app.nombre_coincide(p_nombre text, p_palabras text[]) returns boolean
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select cardinality(p_palabras) > 0
     and not exists (
       select from unnest(p_palabras) t
        where not (' ' || regexp_replace(lower(app.sin_acentos(p_nombre)), '[^a-z0-9]+', ' ', 'g'))
                  like '% ' || t || '%')
$$;

create or replace function app.buscar_en_piso(p_texto text)
returns table (ref uuid, nombre text, grupo text, detalle text)
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s public.sesiones_dispositivo;
  v_palabras text[];
begin
  select * into s from public.sesiones_dispositivo x where x.id = auth.uid() and x.revocada_en is null;
  if s.id is null or not s.compartida or app.estado_de_sesion(s) = 'cerrada' then
    raise exception 'Sin sesión de computadora del piso' using errcode = '42501';
  end if;
  v_palabras := app.palabras_de_busqueda(p_texto);
  if length(array_to_string(v_palabras, '')) < 3 then
    return;
  end if;
  if not app.registrar_intento('buscar_en_piso:' || s.unidad_id::text || ':' || s.id::text, 60,
                               interval '10 minutes') then
    raise exception 'Demasiadas búsquedas' using errcode = '54000';
  end if;
  return query
    select p.id, p.nombre_completo, p.tipo::text, app.detalle_persona(p.id)
      from public.personal p
     where p.servicio_id = s.servicio_id and p.unidad_id = s.unidad_id and p.activo
       and p.tipo in ('medico_base', 'residente')
       and (app.fin_de_acceso(p.id) is null or app.fin_de_acceso(p.id) >= app.hoy_del_servicio(s.servicio_id))
       and app.nombre_coincide(p.nombre_completo, v_palabras)
     order by p.nombre_completo, p.id
     limit 6;
end $$;

create or replace function app.buscar_personas(p_hospital text, p_texto text, p_equipo bytea)
returns table (ref uuid, nombre text, grupo text, detalle text)
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := app.unidad_de_codigo(p_hospital);
  v_palabras text[];
begin
  if v_unidad is null then
    return;
  end if;
  if p_equipo is null or octet_length(p_equipo) <> 32 then
    raise exception 'Equipo inválido' using errcode = '22023';
  end if;
  v_palabras := app.palabras_de_busqueda(p_texto);
  if length(array_to_string(v_palabras, '')) < 3 then
    return;
  end if;
  if not app.registrar_intento('buscar_personas:' || v_unidad::text || ':' || encode(p_equipo, 'hex'), 30,
                               interval '10 minutes') then
    raise exception 'Demasiadas búsquedas' using errcode = '54000';
  end if;
  return query
    select p.id, p.nombre_completo, p.tipo::text, concat_ws(' · ', sv.nombre, app.detalle_persona(p.id))
      from public.personal p
      join public.servicios sv on sv.id = p.servicio_id and sv.unidad_id = v_unidad and sv.activo
     where p.unidad_id = v_unidad and p.activo
       and p.tipo in ('medico_base', 'residente')
       and app.nombre_coincide(p.nombre_completo, v_palabras)
     order by p.nombre_completo, p.id
     limit 6;
end $$;

-- ── 7. Jefatura (hasta que se retiren sus botones) ─────────────────────────────
create or replace function app.pines_bloqueados()
returns table (personal_id uuid, bloqueado_hasta timestamptz)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_unidad uuid := app.unidad_id();
begin
  if v_servicio is null or not app.es_jefe() then
    raise exception 'Solo el jefe del servicio' using errcode = '42501';
  end if;
  return query
    select f.personal_id, max(f.pausado_hasta)
      from privado.pin_fallos f
     where f.servicio_id = v_servicio and f.unidad_id = v_unidad and f.pausado_hasta > now()
     group by f.personal_id;
end $$;

create or replace function app.fn_desbloquear_pin(persona uuid)
returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_unidad uuid := app.unidad_id();
begin
  if v_servicio is null or not app.es_jefe()
     or not exists (select from public.personal p
                     where p.id = persona and p.servicio_id = v_servicio and p.unidad_id = v_unidad) then
    raise exception 'Solo el jefe del servicio' using errcode = '42501';
  end if;
  -- Quita la pausa de las dos clases; el conteo hacia el apagado sigue (no lo borra el jefe).
  update privado.pin_fallos f set fallos_tanda = 0, pausado_hasta = null, actualizado_en = now()
   where f.personal_id = persona and f.servicio_id = v_servicio and f.unidad_id = v_unidad;
  perform app.registrar_evento_acceso(v_servicio, 'pin_desbloqueado_por_jefe', persona, null,
                                      null, auth.uid());
end $$;

create or replace function app.fn_restablecer_pin(persona uuid)
returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_unidad uuid := app.unidad_id();
begin
  if v_servicio is null or not app.es_jefe()
     or not exists (select from public.personal p
                     where p.id = persona and p.servicio_id = v_servicio and p.unidad_id = v_unidad) then
    raise exception 'Solo el jefe del servicio' using errcode = '42501';
  end if;
  update privado.pines k set hash = null, apagado_en = null, actualizado_en = now()
   where k.personal_id = persona;
  update privado.pin_fallos f
     set fallos_tanda = 0, tandas = 0, fallos_desde_ok = 0, pausado_hasta = null, actualizado_en = now()
   where f.personal_id = persona and f.servicio_id = v_servicio and f.unidad_id = v_unidad;
  perform app.registrar_evento_acceso(v_servicio, 'pin_restablecido_por_jefe', persona, null,
                                      null, auth.uid());
end $$;

-- ── 8. Estado de la sesión: un PIN apagado no cuenta ───────────────────────────
create or replace function app.fn_estado_sesion(p_marcar boolean default true)
returns table (estado text, ambito text, compartida boolean, nombre_fijo boolean, personal_id uuid,
               personal_nombre text, tiene_passkey boolean, tiene_pin boolean, bloqueo_min integer)
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s public.sesiones_dispositivo;
  e text;
begin
  select * into s from public.sesiones_dispositivo x where x.id = auth.uid();
  if s.id is null then
    return;
  end if;
  e := case when coalesce(p_marcar, true) then app.fn_marcar_actividad() else app.estado_de_sesion(s) end;
  return query
    select e, s.ambito::text, s.compartida, s.nombre_fijo,
           case when s.nombre_fijo then s.personal_declarado_id end,
           case when s.nombre_fijo then (select p.nombre_completo from public.personal p where p.id = s.personal_declarado_id) end,
           exists (select from privado.credenciales_webauthn c where c.sesion_id = s.id and c.revocada_en is null),
           -- Solo de la propia persona y solo en su dispositivo: nunca de otros.
           s.nombre_fijo and exists (select from privado.pines k
                                      where k.personal_id = s.personal_declarado_id and k.hash is not null
                                        and k.apagado_en is null),
           case when s.compartida then app.parametro_acceso(s.servicio_id, 'bloqueo_piso_min', 3)
                when s.nombre_fijo then app.parametro_acceso(s.servicio_id, 'bloqueo_personal_min', 15) end;
end $$;

-- ── Ejecución (misma lista en 999) ─────────────────────────────────────────────
revoke all on function app.hash_pin_ficticio() from public, anon, authenticated, service_role;
revoke all on function app.pin_v1_vigente(uuid) from public, anon, authenticated, service_role;
revoke all on function app.tope_hospital_vigente(uuid) from public, anon, authenticated, service_role;
revoke all on function app.tope_hospital_contar(uuid) from public, anon, authenticated, service_role;
revoke all on function app.comprobar_pin(uuid, text, text, text) from public, anon, authenticated, service_role;
revoke all on function app.fn_definir_pin(text) from public, anon, authenticated, service_role;
revoke all on function app.fn_desbloquear_con_pin(text, text) from public, anon, authenticated, service_role;
revoke all on function app.fn_desbloquear_piso(uuid, text, text) from public, anon, authenticated, service_role;
revoke all on function app.palabras_de_busqueda(text) from public, anon, authenticated, service_role;
revoke all on function app.nombre_coincide(text, text[]) from public, anon, authenticated, service_role;
revoke all on function app.buscar_en_piso(text) from public, anon, authenticated, service_role;
revoke all on function app.buscar_personas(text, text, bytea) from public, anon, authenticated, service_role;
revoke all on function app.personal_para_piso() from public, anon, authenticated, service_role;
grant execute on function app.fn_definir_pin(text) to authenticated;
grant execute on function app.fn_desbloquear_con_pin(text, text) to authenticated;
grant execute on function app.fn_desbloquear_piso(uuid, text, text) to authenticated;
grant execute on function app.buscar_en_piso(text) to authenticated;
grant execute on function app.buscar_personas(text, text, bytea) to service_role;

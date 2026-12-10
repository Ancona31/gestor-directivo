-- 0805 · Acceso, códigos de un solo uso (alta y PIN) y alta en bloque (plan técnico
-- docs/propuestas/acceso-plan-tecnico.md §1 «Códigos de un solo uso», §2 «Olvido» y «Códigos» y
-- §3.5 y §3.7; especificación docs/especificacion/acceso.md §3 y §4.5).
--
-- 1. privado.codigos_acceso: código de alta (8 caracteres, 7 días) o de PIN (6 caracteres,
--    10 min), de un solo uso, uno vigente por persona y tipo. La base nunca ve el código en claro:
--    guarda su huella, que calcula SOLO el servidor de la app con la pimienta:
--        huella = HMAC-SHA256(ACCESO_PIMIENTA, 'codigo:' ‖ CODIGO)   (32 bytes)
--    donde CODIGO es el código normalizado: mayúsculas, sin espacios ni guiones, solo del alfabeto
--    ACDEFGHJKMNPQRTUVWXY34679 (sin 0/O, 1/I/L, 2/Z, 5/S, 8/B), 8 caracteres el de alta y 6 el de
--    PIN. El servidor genera el código con números aleatorios seguros, calcula la huella y la manda
--    a la base; si la base responde 23505 (otra huella vigente igual en la unidad), genera otro.
--    Una copia de la base no basta para sacar un código vigente.
-- 2. Límite de intentos al canjear: 20 por 10 min por equipo y unidad, y 600 por hora por unidad
--    (cualquiera que pase de ahí recibe 54000 hasta que corra la ventana).
-- 3. medicos_base.matricula deja de ser obligatoria: «Agregar personas» da de alta con lo mínimo
--    y la matrícula se completa en Plantilla (plan §6.3). Las demás reglas de la matrícula siguen,
--    y el alta de Plantilla (app.fn_alta_medico_base) la sigue exigiendo.
-- 4. privado.boletos_acceso.codigo_id: el boleto que sale de un código lo gasta al canjearse
--    (app.canjear_boleto): «No soy yo» no lo gasta; dos canjes del mismo código, solo uno entra.
--
-- Funciones (firmas para la tanda 2b):
--
--   app.fn_nuevo_codigo_alta(p_persona uuid, p_huella bytea) → timestamptz (vence_en)
--                                                                          [authenticated]
--     Jefe o suplente del servicio de la sesión. Persona de su servicio y unidad, médico de base o
--     residente, activa y con acceso vigente, que AÚN NO tiene PIN de 6 (si ya lo tiene: 22023,
--     «usa el código de 10 minutos»). Anula el código de alta anterior. Registra
--     codigo_alta_creado. Otro caso: 42501. Huella que no mide 32 bytes: 22023.
--
--   app.fn_dar_codigo_pin(p_persona uuid, p_huella bytea) → timestamptz (vence_en)
--                                                                          [authenticated]
--     Solo jefe o suplente, con su huella verificada en los últimos 5 min en esta sesión de su
--     cuenta (segundo factor por passkey, no por PIN de la cuenta); si no, 42501. Persona como
--     arriba (con o sin PIN). Anula el código de PIN anterior. Registra codigo_pin_dado y avisa a
--     la persona («¿No fuiste tú? Cierra todos tus accesos», tipo de aviso 'codigo_pin_dado').
--
--   app.fn_anular_codigo(p_persona uuid) → integer                         [authenticated]
--     Jefe o suplente: anula los códigos vigentes (alta y PIN) de esa persona de su servicio.
--     Devuelve cuántos anuló.
--
--   app.fn_agregar_personas(p_nombres text[], p_huellas bytea[], p_grupo text, p_fin date)
--     → table (orden integer, persona uuid, nombre text, ya_estaba boolean, vence_en timestamptz)
--                                                                          [authenticated]
--     Alta en bloque del jefe o suplente. p_grupo ∈ 'medico_base' | 'residente'; p_fin opcional,
--     solo para residentes (rotante con fin de rotación; no antes de hoy). p_huellas[i] es la
--     huella del código de alta del renglón i (mismo largo que p_nombres, 1 a 200). Por renglón
--     (orden = posición, desde 1): si ya hay una persona ACTIVA del servicio con el mismo nombre
--     (sin acentos, mayúsculas ni espacios de más), ya_estaba = true, persona = la existente y no
--     se crea nada ni se le da código; si no, se crea con lo mínimo (sin matrícula, grado ni
--     guardia) y su código de alta (vence_en = 7 días). Nombres repetidos en la lista, de menos de
--     3 letras o grupo inválido: 22023. Sin ser jefe: 42501. Todo o nada.
--
--   app.revisar_codigo(p_hospital text, p_huella bytea, p_equipo bytea)
--     → (resultado text, nombre text, tipo text)                           [solo service_role]
--     Para «Hola, [nombre]» antes de gastar el código. No lo gasta.
--
--   app.canjear_codigo(p_hospital text, p_huella bytea, p_equipo bytea, p_navegador text, p_ip inet)
--     → (resultado text, persona uuid, nombre text, tipo text, boleto text) [solo service_role]
--     Tras «Sí, soy yo»: boleto de 60 s (origen 'codigo') para app.canjear_boleto, que gasta el
--     código. La sesión nace con origen 'codigo'; luego la persona crea su PIN (app.fn_definir_pin).
--     resultado (de las dos funciones):
--       'ok'          código vigente; nombre de la persona y tipo ('alta' | 'pin').
--       'no_valido'   inexistente, anulado, de otra unidad, persona sin acceso; y para el código de
--                     PIN también vencido o ya usado (misma respuesta).
--       'vencido'     solo el código de alta (la maqueta lo pide): pasaron los 7 días.
--       'usado'       solo el código de alta: ya se usó (o la persona ya creó su PIN).
--     Errores: 22023 equipo o huella inválidos; 54000 demasiados intentos.

-- ── 1. Tabla ───────────────────────────────────────────────────────────────────
create table privado.codigos_acceso (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null,
  personal_id uuid not null,
  tipo text not null check (tipo in ('alta', 'pin')),
  huella bytea not null check (octet_length(huella) = 32),
  creado_por uuid not null references public.personal (id),
  creado_en timestamptz not null default now(),
  vence_en timestamptz not null,
  usado_en timestamptz,
  anulado_en timestamptz,
  check (vence_en > creado_en),
  check (usado_en is null or anulado_en is null),
  foreign key (personal_id, servicio_id) references public.personal (id, servicio_id) on update cascade,
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id)
);
-- Un código vigente por persona y tipo; una huella vigente por unidad.
create unique index codigos_acceso_vigente on privado.codigos_acceso (servicio_id, personal_id, tipo)
  where usado_en is null and anulado_en is null;
create unique index codigos_acceso_huella_vigente on privado.codigos_acceso (unidad_id, huella)
  where usado_en is null and anulado_en is null;
create index codigos_acceso_huella on privado.codigos_acceso (unidad_id, huella, creado_en desc);
alter table privado.codigos_acceso enable row level security;
alter table privado.codigos_acceso force row level security;
revoke all on privado.codigos_acceso from public, anon, authenticated, service_role;

alter table privado.boletos_acceso
  add column codigo_id uuid references privado.codigos_acceso (id),
  add constraint boletos_acceso_codigo check ((codigo_id is not null) = (origen = 'codigo'));

-- ── 3. Matrícula pendiente ─────────────────────────────────────────────────────
alter table public.medicos_base alter column matricula drop not null;

-- El alta de Plantilla (parte de la versión vigente, 0173) la sigue exigiendo, como antes (23502).
create or replace function app.fn_alta_medico_base(p_nombre text, p_matricula text,
                                                   p_turno public.turno_laboral default null,
                                                   p_entra_al_rol boolean default false)
returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_unidad uuid := app.unidad_id();
  v_id uuid;
  v_orden smallint;
  v_matricula text := nullif(regexp_replace(coalesce(p_matricula, ''), '[\s.-]', '', 'g'), '');
begin
  if not app.es_jefe() then
    raise exception 'Solo el jefe da de alta' using errcode = '42501';
  end if;
  if v_matricula is null then
    raise exception 'El médico de base lleva matrícula' using errcode = '23502';
  end if;
  insert into public.personal (unidad_id, servicio_id, tipo, nombre_completo)
  values (v_unidad, v_servicio, 'medico_base', btrim(regexp_replace(p_nombre, '\s+', ' ', 'g')))
  returning id into v_id;
  if p_entra_al_rol then
    -- Mismo candado que el rol: dos altas a la vez no toman el mismo lugar.
    perform from public.servicios s where s.id = v_servicio for no key update;
    select coalesce(max(m.orden_rol), 0) + 1 into v_orden
      from public.medicos_base m where m.servicio_id = v_servicio;
  end if;
  insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula, turno, orden_rol)
  values (v_id, v_unidad, v_servicio, v_matricula, p_turno, v_orden);
  return v_id;
end $$;

-- ── Piezas internas ────────────────────────────────────────────────────────────
-- Nombre para comparar: sin acentos, minúsculas y un solo espacio entre palabras.
create or replace function app.nombre_normalizado(p_nombre text) returns text
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select btrim(regexp_replace(lower(app.sin_acentos(coalesce(p_nombre, ''))), '\s+', ' ', 'g'))
$$;

-- La persona a la que el jefe de la sesión puede dar un código: de su servicio y unidad, médico
-- de base o residente, activa y con acceso vigente. Con candado (una a la vez por persona).
create or replace function app.persona_para_codigo(p_persona uuid, p_servicio uuid, p_unidad uuid)
returns public.personal
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  p public.personal;
begin
  select * into p from public.personal x
   where x.id = p_persona and x.servicio_id = p_servicio and x.unidad_id = p_unidad and x.activo
     and x.tipo in ('medico_base', 'residente')
     and (app.fin_de_acceso(x.id) is null or app.fin_de_acceso(x.id) >= app.hoy_del_servicio(p_servicio))
     for no key update;
  if p.id is null then
    raise exception 'Persona no disponible en este servicio' using errcode = '42501';
  end if;
  return p;
end $$;

create or replace function app.tiene_pin_v2(p_persona uuid) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select exists (select from privado.pines k
                  where k.personal_id = p_persona and k.hash is not null and k.version = 2)
$$;

-- Guarda un código nuevo de esa persona y tipo (anula el vigente anterior). Interna: la llaman las
-- funciones del jefe con la persona ya comprobada. Devuelve el vencimiento.
create or replace function app.guardar_codigo(p public.personal, p_tipo text, p_huella bytea, p_creado_por uuid)
returns timestamptz
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_vence timestamptz := now() + case p_tipo when 'alta' then interval '7 days' else interval '10 minutes' end;
begin
  if p_huella is null or octet_length(p_huella) <> 32 then
    raise exception 'Código con formato inválido' using errcode = '22023';
  end if;
  update privado.codigos_acceso c set anulado_en = now()
   where c.personal_id = p.id and c.servicio_id = p.servicio_id and c.tipo = p_tipo
     and c.usado_en is null and c.anulado_en is null;
  insert into privado.codigos_acceso (unidad_id, servicio_id, personal_id, tipo, huella, creado_por, vence_en)
  values (p.unidad_id, p.servicio_id, p.id, p_tipo, p_huella, p_creado_por, v_vence);
  return v_vence;
end $$;

-- ── Jefatura: códigos ──────────────────────────────────────────────────────────
create or replace function app.fn_nuevo_codigo_alta(p_persona uuid, p_huella bytea)
returns timestamptz
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_unidad uuid := app.unidad_id();
  j public.personal := app.jefe();
  p public.personal;
  v_vence timestamptz;
begin
  if v_servicio is null or j.id is null or j.servicio_id <> v_servicio then
    raise exception 'Solo el jefe del servicio o su suplente' using errcode = '42501';
  end if;
  p := app.persona_para_codigo(p_persona, v_servicio, v_unidad);
  if app.tiene_pin_v2(p.id) then
    raise exception 'Ya creó su PIN: si lo olvidó, dale un código de 10 minutos' using errcode = '22023';
  end if;
  v_vence := app.guardar_codigo(p, 'alta', p_huella, j.id);
  perform app.registrar_evento_acceso(v_servicio, 'codigo_alta_creado', p.id, null, null, auth.uid());
  return v_vence;
end $$;

create or replace function app.fn_dar_codigo_pin(p_persona uuid, p_huella bytea)
returns timestamptz
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_unidad uuid := app.unidad_id();
  j public.personal := app.jefe();
  p public.personal;
  v_vence timestamptz;
begin
  if v_servicio is null or j.id is null or j.servicio_id <> v_servicio then
    raise exception 'Solo el jefe del servicio o su suplente' using errcode = '42501';
  end if;
  -- Confirmó con su huella hace poco (no basta el PIN de la cuenta ni un segundo factor viejo).
  if not exists (select from privado.segundo_factor_sesiones v
                  where v.user_id = auth.uid() and v.sesion_auth = app.sesion_auth_id()
                    and v.metodo = 'passkey' and v.verificado_en > now() - interval '5 minutes') then
    raise exception 'Confirma con tu huella o cara' using errcode = '42501';
  end if;
  p := app.persona_para_codigo(p_persona, v_servicio, v_unidad);
  v_vence := app.guardar_codigo(p, 'pin', p_huella, j.id);
  perform app.registrar_evento_acceso(v_servicio, 'codigo_pin_dado', p.id, null,
                                      format('Por %s', j.nombre_completo), auth.uid());
  perform app.fn_notificar(v_servicio, 'codigo_pin_dado', 'atencion',
    'La jefatura te dio un código para cambiar tu PIN',
    'codigo_pin_dado:' || p.id::text || ':' || to_char(now() at time zone 'UTC', 'YYYYMMDDHH24MISS'),
    '¿No fuiste tú quien lo pidió? Cierra todos tus accesos.', p.id, 'personal', p.id);
  return v_vence;
end $$;

create or replace function app.fn_anular_codigo(p_persona uuid)
returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_unidad uuid := app.unidad_id();
  n integer;
begin
  if v_servicio is null or not app.es_jefe() then
    raise exception 'Solo el jefe del servicio o su suplente' using errcode = '42501';
  end if;
  update privado.codigos_acceso c set anulado_en = now()
   where c.personal_id = p_persona and c.servicio_id = v_servicio and c.unidad_id = v_unidad
     and c.usado_en is null and c.anulado_en is null;
  get diagnostics n = row_count;
  return n;
end $$;

-- ── Alta en bloque ─────────────────────────────────────────────────────────────
create or replace function app.fn_agregar_personas(p_nombres text[], p_huellas bytea[], p_grupo text, p_fin date)
returns table (orden integer, persona uuid, nombre text, ya_estaba boolean, vence_en timestamptz)
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_unidad uuid := app.unidad_id();
  j public.personal := app.jefe();
  v_n integer := coalesce(cardinality(p_nombres), 0);
  v_nombres text[];
  r record;
  p public.personal;
  v_existente uuid;
begin
  if v_servicio is null or j.id is null or j.servicio_id <> v_servicio then
    raise exception 'Solo el jefe del servicio o su suplente' using errcode = '42501';
  end if;
  if p_grupo is null or p_grupo not in ('medico_base', 'residente') then
    raise exception 'Grupo inválido' using errcode = '22023';
  end if;
  if v_n not between 1 and 200 or coalesce(cardinality(p_huellas), 0) <> v_n then
    raise exception 'Entre 1 y 200 personas, cada una con su código' using errcode = '22023';
  end if;
  if p_fin is not null and (p_grupo <> 'residente' or p_fin < app.hoy_del_servicio(v_servicio)) then
    raise exception 'La fecha de fin es solo de residentes y no puede haber pasado' using errcode = '22023';
  end if;
  v_nombres := array(select btrim(regexp_replace(coalesce(x, ''), '\s+', ' ', 'g')) from unnest(p_nombres) x);
  if exists (select from unnest(v_nombres) x where length(x) not between 3 and 200) then
    raise exception 'Cada nombre lleva de 3 a 200 letras' using errcode = '22023';
  end if;
  if (select count(distinct app.nombre_normalizado(x)) from unnest(v_nombres) x) <> v_n then
    raise exception 'Hay nombres repetidos en la lista' using errcode = '22023';
  end if;
  -- Dos altas en bloque del mismo servicio a la vez se forman en fila (no duplican a nadie).
  perform pg_advisory_xact_lock(hashtextextended('agregar_personas:' || v_servicio::text, 0));

  for r in select x.nombre, x.huella, x.i::integer as i
             from unnest(v_nombres, p_huellas) with ordinality as x (nombre, huella, i) loop
    v_existente := null;
    select x.id into v_existente from public.personal x
     where x.servicio_id = v_servicio and x.unidad_id = v_unidad and x.activo
       and app.nombre_normalizado(x.nombre_completo) = app.nombre_normalizado(r.nombre)
     order by x.creado_en, x.id
     limit 1;
    orden := r.i;
    if v_existente is not null then
      persona := v_existente;
      nombre := (select x.nombre_completo from public.personal x where x.id = v_existente);
      ya_estaba := true;
      vence_en := null;
      return next;
      continue;
    end if;
    insert into public.personal (unidad_id, servicio_id, tipo, nombre_completo)
    values (v_unidad, v_servicio, p_grupo::public.tipo_personal, r.nombre)
    returning * into p;
    if p_grupo = 'residente' then
      insert into public.residentes (personal_id, unidad_id, servicio_id, rotante, fin_rotacion)
      values (p.id, v_unidad, v_servicio, p_fin is not null, p_fin);
    else
      insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula)
      values (p.id, v_unidad, v_servicio, null);
    end if;
    persona := p.id;
    nombre := p.nombre_completo;
    ya_estaba := false;
    vence_en := app.guardar_codigo(p, 'alta', r.huella, j.id);
    perform app.registrar_evento_acceso(v_servicio, 'codigo_alta_creado', p.id, null, 'Agregar personas',
                                        auth.uid());
    return next;
  end loop;
end $$;

-- ── Canje del código ───────────────────────────────────────────────────────────
-- El código de esa huella en la unidad y su estado. Interna.
create or replace function app.codigo_de(p_unidad uuid, p_huella bytea,
                                         out resultado text, out codigo_id uuid, out persona uuid,
                                         out nombre text, out tipo text)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  k privado.codigos_acceso;
  p public.personal;
begin
  resultado := 'no_valido';
  -- El vigente si lo hay; si no, el más reciente con esa huella (para «vencido» o «usado»).
  select * into k from privado.codigos_acceso c
   where c.unidad_id = p_unidad and c.huella = p_huella
   order by (c.usado_en is null and c.anulado_en is null) desc, c.creado_en desc
   limit 1;
  if k.id is null or k.anulado_en is not null then
    return;
  end if;
  select x.* into p from public.personal x
    join public.servicios sv on sv.id = x.servicio_id and sv.activo
   where x.id = k.personal_id and x.servicio_id = k.servicio_id and x.unidad_id = p_unidad and x.activo
     and x.tipo in ('medico_base', 'residente')
     and (app.fin_de_acceso(x.id) is null or app.fin_de_acceso(x.id) >= app.hoy_del_servicio(x.servicio_id));
  if p.id is null then
    return;
  end if;
  if k.tipo = 'pin' then
    if k.usado_en is not null or k.vence_en <= now() then
      return;
    end if;
  elsif k.usado_en is not null or app.tiene_pin_v2(p.id) then
    resultado := 'usado';
    return;
  elsif k.vence_en <= now() then
    resultado := 'vencido';
    return;
  end if;
  resultado := 'ok';
  codigo_id := k.id;
  persona := p.id;
  nombre := p.nombre_completo;
  tipo := k.tipo;
end $$;

-- Valida la entrada y cuenta el intento (por equipo y unidad, y por unidad). Interna.
create or replace function app.intento_de_codigo(p_unidad uuid, p_huella bytea, p_equipo bytea)
returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if p_equipo is null or octet_length(p_equipo) <> 32 then
    raise exception 'Equipo inválido' using errcode = '22023';
  end if;
  if p_huella is null or octet_length(p_huella) <> 32 then
    raise exception 'Código con formato inválido' using errcode = '22023';
  end if;
  if p_unidad is null then
    return;
  end if;
  if not app.registrar_intento('codigo:' || p_unidad::text || ':' || encode(p_equipo, 'hex'), 20,
                               interval '10 minutes')
     or not app.registrar_intento('codigo_unidad:' || p_unidad::text, 600, interval '1 hour') then
    raise exception 'Demasiados intentos' using errcode = '54000';
  end if;
end $$;

create or replace function app.revisar_codigo(p_hospital text, p_huella bytea, p_equipo bytea,
                                              out resultado text, out nombre text, out tipo text)
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := app.unidad_de_codigo(p_hospital);
  c record;
begin
  perform app.intento_de_codigo(v_unidad, p_huella, p_equipo);
  if v_unidad is null then
    resultado := 'no_valido';
    return;
  end if;
  c := app.codigo_de(v_unidad, p_huella);
  resultado := c.resultado;
  nombre := c.nombre;
  tipo := c.tipo;
end $$;

-- emitir_boleto (0803) con el código que el boleto gasta al canjearse.
drop function app.emitir_boleto(uuid, text, bytea, text, inet);
create or replace function app.emitir_boleto(p_persona uuid, p_origen text, p_equipo bytea,
                                             p_navegador text, p_ip inet, p_codigo uuid default null)
returns text
language plpgsql security definer set search_path = pg_catalog, extensions, public, pg_temp as $$
declare
  p public.personal;
  v_boleto text := translate(encode(gen_random_bytes(32), 'base64'), E'+/=\n', '-_');
begin
  select * into p from public.personal x where x.id = p_persona;
  if p.id is null then
    raise exception 'Persona inexistente' using errcode = 'P0002';
  end if;
  insert into privado.boletos_acceso
    (unidad_id, servicio_id, personal_id, origen, huella, equipo, navegador, ip, vence_en, codigo_id)
  values
    (p.unidad_id, p.servicio_id, p.id, p_origen, pg_catalog.sha256(convert_to(v_boleto, 'UTF8')),
     p_equipo, left(p_navegador, 512), p_ip, now() + interval '60 seconds', p_codigo);
  return v_boleto;
end $$;

create or replace function app.canjear_codigo(p_hospital text, p_huella bytea, p_equipo bytea,
                                              p_navegador text, p_ip inet,
                                              out resultado text, out persona uuid, out nombre text,
                                              out tipo text, out boleto text)
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := app.unidad_de_codigo(p_hospital);
  c record;
begin
  perform app.intento_de_codigo(v_unidad, p_huella, p_equipo);
  if v_unidad is null then
    resultado := 'no_valido';
    return;
  end if;
  c := app.codigo_de(v_unidad, p_huella);
  resultado := c.resultado;
  if resultado <> 'ok' then
    return;
  end if;
  persona := c.persona;
  nombre := c.nombre;
  tipo := c.tipo;
  boleto := app.emitir_boleto(c.persona, 'codigo', p_equipo, p_navegador, p_ip, c.codigo_id);
end $$;

-- canjear_boleto (0803, mismo equipo del boleto): el boleto de un código lo gasta, una sola vez.
create or replace function app.canjear_boleto(p_boleto text, p_usuario uuid, p_recordar boolean,
                                              p_equipo bytea)
returns public.sesiones_dispositivo
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  b privado.boletos_acceso;
  p public.personal;
  sesion public.sesiones_dispositivo;
  v_max integer;
  v_recordados integer;
  v_recordar boolean;
  n integer;
begin
  -- El boleto (su unidad, servicio y persona) es la credencial: nada de eso viene del cliente.
  select * into b from privado.boletos_acceso x
   where x.huella = pg_catalog.sha256(convert_to(coalesce(p_boleto, ''), 'UTF8'))
     for update;
  -- Solo en el mismo equipo (cookie gd_equipo) para el que se emitió.
  if b.id is null or b.usado_en is not null or b.vence_en <= now() or b.equipo is distinct from p_equipo then
    raise exception 'Boleto no válido' using errcode = '28000';
  end if;
  -- Candado de la persona: dos canjes simultáneos de la misma persona se forman en fila (el
  -- máximo de equipos recordados no se rebasa).
  select x.* into p from public.personal x
    join public.servicios sv on sv.id = x.servicio_id and sv.activo
   where x.id = b.personal_id and x.servicio_id = b.servicio_id and x.unidad_id = b.unidad_id
     for no key update of x;
  if p.id is null or not p.activo
     or (app.fin_de_acceso(p.id) is not null and app.fin_de_acceso(p.id) < app.hoy_del_servicio(p.servicio_id)) then
    raise exception 'Boleto no válido' using errcode = '28000';
  end if;
  if not exists (select from auth.users u where u.id = p_usuario and u.is_anonymous) then
    raise exception 'El usuario de la sesión debe ser anónimo' using errcode = '22023';
  end if;
  -- Boleto de un código: lo gasta (si otro canje ya lo gastó o lo anularon, nada).
  if b.codigo_id is not null then
    update privado.codigos_acceso c set usado_en = now()
     where c.id = b.codigo_id and c.personal_id = p.id and c.unidad_id = p.unidad_id
       and c.usado_en is null and c.anulado_en is null;
    get diagnostics n = row_count;
    if n = 0 then
      raise exception 'Boleto no válido' using errcode = '28000';
    end if;
  end if;

  -- El mismo navegador que vuelve a entrar: su sesión anterior de esta persona se cierra.
  update public.sesiones_dispositivo x set revocada_en = now()
   where x.personal_declarado_id = p.id and x.servicio_id = p.servicio_id and x.unidad_id = p.unidad_id
     and x.nombre_fijo and x.equipo = b.equipo and x.revocada_en is null;

  v_max := app.parametro_acceso(p.servicio_id, 'dispositivos_por_persona', 2);
  select count(*) into v_recordados from public.sesiones_dispositivo x
   where x.personal_declarado_id = p.id and x.servicio_id = p.servicio_id and x.unidad_id = p.unidad_id
     and x.nombre_fijo and x.recordado and x.revocada_en is null
     and app.estado_de_sesion(x) <> 'cerrada';
  v_recordar := coalesce(p_recordar, false) and v_recordados < v_max;

  insert into public.sesiones_dispositivo
    (id, servicio_id, unidad_id, ambito, enlace_id, navegador, ip, personal_declarado_id,
     nombre_fijo, compartida, origen, recordado, equipo)
  values
    (p_usuario, p.servicio_id, p.unidad_id, 'personal', null, b.navegador, b.ip, p.id,
     true, false, b.origen, v_recordar, b.equipo)
  returning * into sesion;
  insert into privado.actividad_sesiones (sesion_id, actividad_en, desbloqueada_en)
  values (sesion.id, now(), now());
  update privado.boletos_acceso set usado_en = now(), sesion_id = sesion.id where id = b.id;

  perform app.registrar_evento_acceso(p.servicio_id,
    case b.origen when 'pin' then 'entrada_pin' when 'passkey' then 'entrada_passkey' else 'codigo_usado' end,
    p.id, sesion.id);
  perform app.registrar_evento_acceso(p.servicio_id, 'equipo_nuevo', p.id, sesion.id,
    concat_ws(' · ', case when v_recordar then 'recordado' else 'solo esta vez' end, left(b.navegador, 200)));
  perform app.fn_notificar(p.servicio_id, 'equipo_nuevo', 'atencion',
    'Entraste desde un equipo nuevo',
    'equipo_nuevo:' || sesion.id::text,
    '¿No fuiste tú? Cierra ese equipo.', p.id, 'sesion_dispositivo', sesion.id);
  return sesion;
end $$;

-- ── Ejecución (misma lista en 999) ─────────────────────────────────────────────
revoke all on function app.nombre_normalizado(text) from public, anon, authenticated, service_role;
revoke all on function app.persona_para_codigo(uuid, uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function app.tiene_pin_v2(uuid) from public, anon, authenticated, service_role;
revoke all on function app.guardar_codigo(public.personal, text, bytea, uuid) from public, anon, authenticated, service_role;
revoke all on function app.fn_nuevo_codigo_alta(uuid, bytea) from public, anon, authenticated, service_role;
revoke all on function app.fn_dar_codigo_pin(uuid, bytea) from public, anon, authenticated, service_role;
revoke all on function app.fn_anular_codigo(uuid) from public, anon, authenticated, service_role;
revoke all on function app.fn_agregar_personas(text[], bytea[], text, date) from public, anon, authenticated, service_role;
revoke all on function app.codigo_de(uuid, bytea) from public, anon, authenticated, service_role;
revoke all on function app.intento_de_codigo(uuid, bytea, bytea) from public, anon, authenticated, service_role;
revoke all on function app.revisar_codigo(text, bytea, bytea) from public, anon, authenticated, service_role;
revoke all on function app.emitir_boleto(uuid, text, bytea, text, inet, uuid) from public, anon, authenticated, service_role;
revoke all on function app.canjear_codigo(text, bytea, bytea, text, inet) from public, anon, authenticated, service_role;
grant execute on function app.fn_nuevo_codigo_alta(uuid, bytea) to authenticated;
grant execute on function app.fn_dar_codigo_pin(uuid, bytea) to authenticated;
grant execute on function app.fn_anular_codigo(uuid) to authenticated;
grant execute on function app.fn_agregar_personas(text[], bytea[], text, date) to authenticated;
grant execute on function app.revisar_codigo(text, bytea, bytea) to service_role;
grant execute on function app.canjear_codigo(text, bytea, bytea, text, inet) to service_role;


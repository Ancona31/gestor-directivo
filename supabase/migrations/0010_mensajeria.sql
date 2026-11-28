-- Mensajería (F0-09): avisos dentro de la app y outbox hacia Telegram y correo.
-- La app nunca habla con Telegram ni con Resend: deja recados en mensajes_salientes y el
-- worker de Railway (rol trabajador_mensajes) los envía. El worker solo usa las funciones
-- app.tomar_mensajes, app.marcar_enviado, app.marcar_fallido y las de Telegram entrante.

create type public.severidad_notificacion as enum ('info', 'atencion', 'urgente');
create type public.canal_mensaje as enum ('telegram', 'correo');
create type public.destinatario_mensaje as enum ('personal', 'paciente', 'proveedor');
create type public.estado_mensaje as enum ('pendiente', 'enviando', 'enviado', 'fallido', 'cancelado');
create type public.tipo_vinculo_telegram as enum ('personal', 'paciente');

-- ───────────────────────── Catálogo cerrado de plantillas ─────────────────────────
-- Es una función inmutable y no una tabla: nadie (ni el jefe) puede agregar una plantilla
-- ni un campo sin una migración revisada. Cada variable tiene un tipo con formato estricto,
-- así que un mensaje no puede llevar texto libre (ni, por tanto, un diagnóstico).
-- Tipos: fecha (AAAA-MM-DD) · hora (HH:MM) · turno · severidad · entero · folio · enlace (https).
create or replace function app.plantillas_mensaje()
returns table (clave text, canales public.canal_mensaje[], variables jsonb, asunto text, texto text)
language sql immutable parallel safe as $$
  values
    ('prueba',
     array['telegram', 'correo']::public.canal_mensaje[],
     '{"folio": "folio"}'::jsonb,
     'Mensaje de prueba',
     'Mensaje de prueba del Gestor Directivo. Folio {{folio}}.'),
    ('aviso_jefe_generico',
     array['telegram']::public.canal_mensaje[],
     '{"severidad": "severidad", "enlace": "enlace"}'::jsonb,
     'Aviso nuevo',
     'Tienes un aviso nuevo ({{severidad}}) en el Gestor Directivo. Revísalo en la app: {{enlace}}'),
    ('recordatorio_cierre_cirugia',
     array['telegram']::public.canal_mensaje[],
     '{"cantidad": "entero", "enlace": "enlace"}'::jsonb,
     'Cierres de cirugía pendientes',
     'Tienes {{cantidad}} cirugía(s) sin cierre. Puedes cerrarlas aquí: {{enlace}}'),
    ('aviso_cirugia_paciente',
     array['telegram', 'correo']::public.canal_mensaje[],
     '{"fecha": "fecha", "turno": "turno", "ayuno_desde": "hora"}'::jsonb,
     'Tu cirugía fue programada',
     'Tu cirugía quedó programada para el {{fecha}}, turno {{turno}}. Ayuno: no comas ni bebas nada (ni agua) a partir de las {{ayuno_desde}} de la noche anterior. Si tienes dudas, acude a tu servicio.'),
    ('confirmacion_material_proveedor',
     array['correo']::public.canal_mensaje[],
     '{"folio": "folio", "fecha": "fecha", "turno": "turno", "enlace": "enlace"}'::jsonb,
     'Confirmación de material quirúrgico',
     'Solicitud de material {{folio}} para una cirugía del {{fecha}}, turno {{turno}}. Confirma la disponibilidad en este enlace (válido 7 días): {{enlace}}')
$$;

-- Valor permitido para un tipo de variable. Solo cadenas o números; nada de objetos.
create or replace function app.valor_variable_valido(tipo text, valor jsonb)
returns boolean language sql immutable parallel safe as $$
  select case
    when jsonb_typeof(valor) not in ('string', 'number') then false
    else case tipo
      when 'fecha' then (valor #>> '{}') ~ '^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$'
      when 'hora' then (valor #>> '{}') ~ '^([01]\d|2[0-3]):[0-5]\d$'
      when 'turno' then (valor #>> '{}') in ('matutino', 'vespertino')
      when 'severidad' then (valor #>> '{}') in ('info', 'atencion', 'urgente')
      when 'entero' then (valor #>> '{}') ~ '^\d{1,5}$'
      when 'folio' then (valor #>> '{}') ~ '^[A-Za-z0-9-]{1,24}$'
      when 'enlace' then (valor #>> '{}') ~ '^https://[A-Za-z0-9.-]+(/[A-Za-z0-9._~/?#&=%-]*)?$'
                         and length(valor #>> '{}') <= 300
      else false
    end
  end
$$;

-- Texto final del mensaje (texto plano: sin HTML ni Markdown, nada que escapar).
create or replace function app.renderizar_mensaje(p_plantilla text, p_variables jsonb)
returns table (asunto text, texto text)
language plpgsql immutable as $$
declare
  p record;
  v record;
  salida text;
begin
  select * into p from app.plantillas_mensaje() t where t.clave = p_plantilla;
  if not found then
    raise exception 'Plantilla desconocida: %', p_plantilla using errcode = '22023';
  end if;
  salida := p.texto;
  for v in select key, value from jsonb_each(p_variables) loop
    salida := replace(salida, '{{' || v.key || '}}',
      case when p.variables ->> v.key = 'fecha'
           then to_char((v.value #>> '{}')::date, 'DD/MM/YYYY')
           else v.value #>> '{}' end);
  end loop;
  return query select p.asunto, salida;
end $$;

-- ───────────────────────── Notificaciones (dentro de la app) ─────────────────────────
create table public.notificaciones (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  destinatario_id uuid references public.personal (id), -- nulo = jefe del servicio
  tipo text not null check (tipo ~ '^[a-z0-9_]{1,60}$'),
  severidad public.severidad_notificacion not null default 'info',
  titulo text not null check (length(trim(titulo)) between 1 and 200),
  cuerpo text check (length(cuerpo) <= 2000),
  recurso_tipo text check (recurso_tipo ~ '^[a-z0-9_]{1,60}$'),
  recurso_id uuid,
  clave_dedupe text not null check (length(clave_dedupe) between 1 and 200),
  leida_en timestamptz,
  resuelta_en timestamptz,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  unique (servicio_id, clave_dedupe)
);

create index notificaciones_bandeja
  on public.notificaciones (servicio_id, destinatario_id, creado_en desc)
  where resuelta_en is null;

create trigger tocar before update on public.notificaciones
  for each row execute function app.tocar_fila();

-- ───────────────────────── Outbox ─────────────────────────
create table public.mensajes_salientes (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  canal public.canal_mensaje not null,
  destinatario_tipo public.destinatario_mensaje not null,
  destinatario_id uuid not null,
  -- Solo para correo: la dirección se fija al encolar (proveedor o paciente que la dio).
  correo_destino text check (correo_destino ~ '^[^@\s]{1,64}@[A-Za-z0-9.-]{1,190}\.[A-Za-z]{2,24}$'),
  plantilla text not null,
  variables jsonb not null default '{}'::jsonb,
  estado public.estado_mensaje not null default 'pendiente',
  intentos smallint not null default 0 check (intentos >= 0),
  proximo_intento_en timestamptz not null default now(),
  tomado_en timestamptz,
  toma_id uuid,           -- quién lo tomó; marcar_* lo exige para no pisar una toma posterior
  enviado_en timestamptz,
  error text check (length(error) <= 300),
  clave_idempotencia text not null unique check (length(clave_idempotencia) between 1 and 200),
  notificacion_id uuid references public.notificaciones (id),
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  check ((canal = 'correo') = (correo_destino is not null)),
  check (canal <> 'telegram' or destinatario_tipo in ('personal', 'paciente')),
  check (estado <> 'enviado' or enviado_en is not null),
  check (estado <> 'enviando' or (tomado_en is not null and toma_id is not null))
);

create index mensajes_pendientes
  on public.mensajes_salientes (proximo_intento_en) where estado = 'pendiente';
create index mensajes_enviando
  on public.mensajes_salientes (tomado_en) where estado = 'enviando';
create index mensajes_por_servicio
  on public.mensajes_salientes (servicio_id, creado_en desc);

-- Plantilla del catálogo, canal admitido y exactamente las variables de la plantilla.
create or replace function app.validar_mensaje_saliente() returns trigger
language plpgsql as $$
declare
  p record;
  k text;
begin
  select * into p from app.plantillas_mensaje() t where t.clave = new.plantilla;
  if not found then
    raise exception 'Plantilla fuera del catálogo: %', new.plantilla using errcode = '22023';
  end if;
  if not (new.canal = any (p.canales)) then
    raise exception 'La plantilla % no admite el canal %', new.plantilla, new.canal
      using errcode = '22023';
  end if;
  if jsonb_typeof(new.variables) <> 'object' then
    raise exception 'variables debe ser un objeto' using errcode = '22023';
  end if;
  for k in select jsonb_object_keys(new.variables) loop
    if not (p.variables ? k) then
      raise exception 'Variable no permitida en %: %', new.plantilla, k using errcode = '22023';
    end if;
    -- El valor no se incluye en el error: podría ser justo lo que no debe salir.
    if not app.valor_variable_valido(p.variables ->> k, new.variables -> k) then
      raise exception 'Valor con formato inválido para la variable % de %', k, new.plantilla
        using errcode = '22023';
    end if;
  end loop;
  for k in select jsonb_object_keys(p.variables) loop
    if not (new.variables ? k) then
      raise exception 'Falta la variable % de %', k, new.plantilla using errcode = '22023';
    end if;
  end loop;
  return new;
end $$;

create trigger validar before insert or update of plantilla, variables, canal
  on public.mensajes_salientes
  for each row execute function app.validar_mensaje_saliente();
create trigger tocar before update on public.mensajes_salientes
  for each row execute function app.tocar_fila();

-- ───────────────────────── Telegram ─────────────────────────
create table public.telegram_vinculos (
  chat_id bigint primary key,
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  tipo public.tipo_vinculo_telegram not null,
  personal_id uuid references public.personal (id),
  paciente_id uuid, -- la llave foránea a pacientes se agrega cuando exista esa tabla (B-18)
  consentimiento_en timestamptz not null,
  vinculado_en timestamptz not null default now(),
  revocado_en timestamptz,
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  check (num_nonnulls(personal_id, paciente_id) = 1),
  check ((tipo = 'personal') = (personal_id is not null))
);

-- Un miembro del personal tiene a lo más un chat vigente.
create unique index telegram_vinculo_personal_vigente
  on public.telegram_vinculos (personal_id) where personal_id is not null and revocado_en is null;
create index telegram_vinculo_paciente
  on public.telegram_vinculos (paciente_id) where paciente_id is not null and revocado_en is null;

create trigger tocar before update on public.telegram_vinculos
  for each row execute function app.tocar_fila();

-- Registro mínimo de lo que llega al bot: sin texto libre, solo el comando reconocido.
create table public.telegram_entrantes (
  id bigint generated always as identity primary key,
  chat_id bigint not null,
  recibido_en timestamptz not null default now(),
  comando text not null check (comando in ('start', 'start_sin_codigo', 'ayuda', 'otro')),
  resultado text not null check (resultado ~ '^[a-z_]{1,40}$'),
  -- Nulos mientras el chat no esté vinculado a un servicio.
  unidad_id uuid references public.unidades (id),
  servicio_id uuid references public.servicios (id)
);

create index telegram_entrantes_chat on public.telegram_entrantes (chat_id, recibido_en desc);

-- Códigos de vinculación de un solo uso (privado: no expuesto por la API).
-- El código en claro solo se devuelve al generarlo; aquí vive su SHA-256.
create table privado.codigos_vinculo_telegram (
  id uuid primary key default gen_random_uuid(),
  personal_id uuid not null references public.personal (id),
  codigo_hash bytea not null unique,
  creado_en timestamptz not null default now(),
  expira_en timestamptz not null,
  consumido_en timestamptz,
  chat_id bigint
);

create index codigos_vinculo_vigentes
  on privado.codigos_vinculo_telegram (personal_id) where consumido_en is null;

alter table public.notificaciones enable row level security;
alter table public.mensajes_salientes enable row level security;
alter table public.telegram_vinculos enable row level security;
alter table public.telegram_entrantes enable row level security;
alter table public.notificaciones force row level security;
alter table public.mensajes_salientes force row level security;
alter table public.telegram_vinculos force row level security;
alter table public.telegram_entrantes force row level security;

-- ───────────────────────── Funciones de la app ─────────────────────────
create or replace function app.mensajes_max_intentos() returns smallint
language sql immutable as $$ select 5::smallint $$;

-- Espera antes del siguiente intento: 1, 2, 4, 8… minutos, con tope de 1 hora.
create or replace function app.espera_reintento(intentos integer) returns interval
language sql immutable as $$
  select least(interval '1 minute' * power(2, greatest(intentos - 1, 0)), interval '1 hour')
$$;

-- Idempotente por (servicio, clave_dedupe): devuelve la notificación existente si ya estaba.
create or replace function app.fn_notificar(
  p_servicio_id uuid,
  p_tipo text,
  p_severidad public.severidad_notificacion,
  p_titulo text,
  p_clave_dedupe text,
  p_cuerpo text default null,
  p_destinatario_id uuid default null,
  p_recurso_tipo text default null,
  p_recurso_id uuid default null
) returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_id uuid;
begin
  insert into public.notificaciones
    (unidad_id, servicio_id, destinatario_id, tipo, severidad, titulo, cuerpo,
     recurso_tipo, recurso_id, clave_dedupe)
  select s.unidad_id, s.id, p_destinatario_id, p_tipo, p_severidad, p_titulo, p_cuerpo,
         p_recurso_tipo, p_recurso_id, p_clave_dedupe
    from public.servicios s where s.id = p_servicio_id
  on conflict (servicio_id, clave_dedupe) do nothing
  returning id into v_id;

  if v_id is null then
    select n.id into v_id from public.notificaciones n
     where n.servicio_id = p_servicio_id and n.clave_dedupe = p_clave_dedupe;
    if v_id is null then
      raise exception 'Servicio inexistente' using errcode = '23503';
    end if;
  end if;
  return v_id;
end $$;

-- Idempotente por clave_idempotencia: la misma clave nunca encola dos veces.
create or replace function app.fn_encolar_mensaje(
  p_servicio_id uuid,
  p_canal public.canal_mensaje,
  p_destinatario_tipo public.destinatario_mensaje,
  p_destinatario_id uuid,
  p_plantilla text,
  p_variables jsonb,
  p_clave_idempotencia text,
  p_correo_destino text default null,
  p_notificacion_id uuid default null,
  p_enviar_desde timestamptz default null
) returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_id uuid;
begin
  insert into public.mensajes_salientes
    (unidad_id, servicio_id, canal, destinatario_tipo, destinatario_id, correo_destino,
     plantilla, variables, clave_idempotencia, notificacion_id, proximo_intento_en)
  select s.unidad_id, s.id, p_canal, p_destinatario_tipo, p_destinatario_id, p_correo_destino,
         p_plantilla, coalesce(p_variables, '{}'::jsonb), p_clave_idempotencia, p_notificacion_id,
         coalesce(p_enviar_desde, now())
    from public.servicios s where s.id = p_servicio_id
  on conflict (clave_idempotencia) do nothing
  returning id into v_id;

  if v_id is null then
    select m.id into v_id from public.mensajes_salientes m
     where m.clave_idempotencia = p_clave_idempotencia;
    if v_id is null then
      raise exception 'Servicio inexistente' using errcode = '23503';
    end if;
  end if;
  return v_id;
end $$;

-- Código de vinculación para un miembro del personal (lo pide el jefe desde la app).
-- 10 caracteres de un alfabeto de 32 sin ambigüedades (sin I, O, 0, 1): 50 bits.
-- Vigente 72 h, un solo uso. Solo funciones nativas (sha256, gen_random_uuid): no depende
-- de dónde viva pgcrypto en cada instalación.
-- Generar uno nuevo invalida los anteriores sin usar de esa persona.
create or replace function app.generar_codigo_vinculo_telegram(p_personal_id uuid)
returns text
language plpgsql security definer set search_path = pg_catalog, public, privado, pg_temp as $$
declare
  alfabeto constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  bytes bytea := uuid_send(gen_random_uuid()); -- 122 bits aleatorios; se usan 50
  codigo text := '';
begin
  if not exists (select from public.personal where id = p_personal_id and activo) then
    raise exception 'Personal inexistente o inactivo' using errcode = '23503';
  end if;
  for i in 0..9 loop
    codigo := codigo || substr(alfabeto, (get_byte(bytes, i) % length(alfabeto)) + 1, 1);
  end loop;
  update privado.codigos_vinculo_telegram
     set consumido_en = now()
   where personal_id = p_personal_id and consumido_en is null;
  insert into privado.codigos_vinculo_telegram (personal_id, codigo_hash, expira_en)
  values (p_personal_id, sha256(convert_to(codigo, 'UTF8')), now() + interval '72 hours');
  return codigo;
end $$;

-- ───────────────────────── Funciones del worker ─────────────────────────
-- Toma hasta p_lote mensajes listos (pendientes vencidos y "enviando" atorados > 5 min),
-- los marca 'enviando' y devuelve el texto ya armado con su destino.
-- for update skip locked: dos workers en paralelo nunca toman el mismo mensaje.
-- Un telegram sin chat vinculado no se devuelve: cuenta como intento fallido 'sin_destino'.
create or replace function app.tomar_mensajes(p_lote integer)
returns table (id uuid, toma_id uuid, canal public.canal_mensaje, destino text,
               asunto text, texto text, intentos smallint)
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
#variable_conflict use_column
declare
  r record;
  v_destino text;
  v_toma uuid := gen_random_uuid();
  v_intentos smallint;
  v_max constant smallint := app.mensajes_max_intentos();
begin
  for r in
    select m.* from public.mensajes_salientes m
     where (m.estado = 'pendiente' and m.proximo_intento_en <= now())
        or (m.estado = 'enviando' and m.tomado_en < now() - interval '5 minutes')
     order by m.proximo_intento_en
     limit greatest(least(coalesce(p_lote, 10), 100), 1)
     for update of m skip locked
  loop
    v_intentos := r.intentos + 1;

    -- Atorado que ya agotó sus intentos: no se vuelve a mandar.
    if r.estado = 'enviando' and r.intentos >= v_max then
      update public.mensajes_salientes m
         set estado = 'fallido', error = 'agotado_tras_envio_sin_confirmar', toma_id = null
       where m.id = r.id;
      continue;
    end if;

    if r.canal = 'correo' then
      v_destino := r.correo_destino;
    else
      select v.chat_id::text into v_destino from public.telegram_vinculos v
       where v.revocado_en is null
         and v.servicio_id = r.servicio_id
         and ((r.destinatario_tipo = 'personal' and v.personal_id = r.destinatario_id)
           or (r.destinatario_tipo = 'paciente' and v.paciente_id = r.destinatario_id));
    end if;

    if v_destino is null then
      update public.mensajes_salientes m
         set intentos = v_intentos,
             estado = case when v_intentos >= v_max then 'fallido' else 'pendiente' end::public.estado_mensaje,
             proximo_intento_en = now() + app.espera_reintento(v_intentos),
             error = 'sin_destino', toma_id = null
       where m.id = r.id;
      continue;
    end if;

    update public.mensajes_salientes m
       set estado = 'enviando', intentos = v_intentos, tomado_en = now(), toma_id = v_toma
     where m.id = r.id;

    return query
      select r.id, v_toma, r.canal, v_destino, t.asunto, t.texto, v_intentos
        from app.renderizar_mensaje(r.plantilla, r.variables) t;
  end loop;
end $$;

-- Devuelve false si el mensaje ya no está en 'enviando' con esa toma (lo rescató otro).
create or replace function app.marcar_enviado(p_id uuid, p_toma_id uuid default null)
returns boolean
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  update public.mensajes_salientes m
     set estado = 'enviado', enviado_en = now(), error = null, toma_id = null
   where m.id = p_id and m.estado = 'enviando'
     and (p_toma_id is null or m.toma_id = p_toma_id);
  return found;
end $$;

-- Fallo de envío: vuelve a 'pendiente' con espera creciente, o 'fallido' definitivo al
-- llegar al tope de intentos (o si el worker sabe que reintentar no sirve: p_definitivo).
-- El error debe ser un código corto sin datos personales; se recorta a 300 caracteres.
create or replace function app.marcar_fallido(
  p_id uuid, p_error text, p_toma_id uuid default null, p_definitivo boolean default false
) returns public.estado_mensaje
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_estado public.estado_mensaje;
begin
  update public.mensajes_salientes m
     set estado = case when p_definitivo or m.intentos >= app.mensajes_max_intentos()
                       then 'fallido' else 'pendiente' end::public.estado_mensaje,
         proximo_intento_en = now() + app.espera_reintento(m.intentos),
         error = left(coalesce(p_error, 'desconocido'), 300),
         toma_id = null
   where m.id = p_id and m.estado = 'enviando'
     and (p_toma_id is null or m.toma_id = p_toma_id)
  returning m.estado into v_estado;
  return v_estado; -- nulo si no estaba en 'enviando' con esa toma
end $$;

-- /start <código> desde un chat. Devuelve un resultado corto que el worker traduce a
-- una respuesta fija: vinculado | ya_vinculado | codigo_invalido | demasiados_intentos.
-- Límite: 5 intentos fallidos por chat por hora. Registra el intento en telegram_entrantes.
create or replace function app.vincular_telegram_personal(p_chat_id bigint, p_codigo text)
returns text
language plpgsql security definer set search_path = pg_catalog, public, privado, pg_temp as $$
declare
  c privado.codigos_vinculo_telegram;
  p public.personal;
  v_resultado text;
begin
  if (select count(*) from public.telegram_entrantes e
       where e.chat_id = p_chat_id and e.comando = 'start'
         and e.resultado = 'codigo_invalido'
         and e.recibido_en > now() - interval '1 hour') >= 5 then
    v_resultado := 'demasiados_intentos';
  else
    select * into c from privado.codigos_vinculo_telegram k
     where k.codigo_hash = sha256(convert_to(upper(trim(coalesce(p_codigo, ''))), 'UTF8'))
     for update;

    if found and c.consumido_en is not null and c.chat_id = p_chat_id then
      v_resultado := 'ya_vinculado'; -- el mismo /start repetido (p. ej. Telegram lo reentregó)
    elsif not found or c.consumido_en is not null or c.expira_en <= now() then
      v_resultado := 'codigo_invalido';
    else
      select * into p from public.personal where id = c.personal_id and activo;
      if not found then
        v_resultado := 'codigo_invalido';
      else
        update privado.codigos_vinculo_telegram
           set consumido_en = now(), chat_id = p_chat_id where id = c.id;
        -- Otro chat que tuviera esta persona queda revocado.
        update public.telegram_vinculos
           set revocado_en = now()
         where personal_id = p.id and chat_id <> p_chat_id and revocado_en is null;
        insert into public.telegram_vinculos
          (chat_id, unidad_id, servicio_id, tipo, personal_id, consentimiento_en)
        values (p_chat_id, p.unidad_id, p.servicio_id, 'personal', p.id, now())
        on conflict (chat_id) do update
          set unidad_id = excluded.unidad_id, servicio_id = excluded.servicio_id,
              tipo = 'personal', personal_id = excluded.personal_id, paciente_id = null,
              consentimiento_en = now(), vinculado_en = now(), revocado_en = null;
        v_resultado := 'vinculado';
      end if;
    end if;
  end if;

  insert into public.telegram_entrantes (chat_id, comando, resultado, unidad_id, servicio_id)
  values (p_chat_id, 'start', v_resultado, p.unidad_id, p.servicio_id);
  return v_resultado;
end $$;

-- Cualquier otro mensaje entrante: solo se registra el tipo de comando, nunca el texto.
create or replace function app.registrar_entrante_telegram(
  p_chat_id bigint, p_comando text, p_resultado text
) returns void
language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  insert into public.telegram_entrantes (chat_id, comando, resultado, unidad_id, servicio_id)
  values (p_chat_id, p_comando, p_resultado,
    (select v.unidad_id from public.telegram_vinculos v
      where v.chat_id = p_chat_id and v.revocado_en is null),
    (select v.servicio_id from public.telegram_vinculos v
      where v.chat_id = p_chat_id and v.revocado_en is null))
$$;

-- ───────────────────────── Permisos ─────────────────────────
-- Postgres concede EXECUTE a PUBLIC por omisión: se quita en todas.
revoke all on function app.fn_notificar(uuid, text, public.severidad_notificacion, text, text, text, uuid, text, uuid) from public, anon, authenticated;
revoke all on function app.fn_encolar_mensaje(uuid, public.canal_mensaje, public.destinatario_mensaje, uuid, text, jsonb, text, text, uuid, timestamptz) from public, anon, authenticated;
revoke all on function app.generar_codigo_vinculo_telegram(uuid) from public, anon, authenticated;
revoke all on function app.tomar_mensajes(integer) from public, anon, authenticated;
revoke all on function app.marcar_enviado(uuid, uuid) from public, anon, authenticated;
revoke all on function app.marcar_fallido(uuid, text, uuid, boolean) from public, anon, authenticated;
revoke all on function app.vincular_telegram_personal(bigint, text) from public, anon, authenticated;
revoke all on function app.registrar_entrante_telegram(bigint, text, text) from public, anon, authenticated;
revoke all on table privado.codigos_vinculo_telegram from public, anon, authenticated;

-- El servidor de la app (clave de servicio) encola y notifica. Las funciones de sesión del
-- jefe y de los dispositivos (0005) decidirán si las exponen a authenticated.
grant execute on function app.fn_notificar(uuid, text, public.severidad_notificacion, text, text, text, uuid, text, uuid) to service_role;
grant execute on function app.fn_encolar_mensaje(uuid, public.canal_mensaje, public.destinatario_mensaje, uuid, text, jsonb, text, text, uuid, timestamptz) to service_role;
grant execute on function app.generar_codigo_vinculo_telegram(uuid) to service_role;

-- Rol del worker: sin login (el usuario de Railway se crea aparte y se hace miembro),
-- sin acceso directo a ninguna tabla; solo estas funciones.
do $$
begin
  if not exists (select from pg_roles where rolname = 'trabajador_mensajes') then
    create role trabajador_mensajes nologin;
  end if;
end $$;

grant usage on schema app to trabajador_mensajes;
grant execute on function app.tomar_mensajes(integer) to trabajador_mensajes;
grant execute on function app.marcar_enviado(uuid, uuid) to trabajador_mensajes;
grant execute on function app.marcar_fallido(uuid, text, uuid, boolean) to trabajador_mensajes;
grant execute on function app.vincular_telegram_personal(bigint, text) to trabajador_mensajes;
grant execute on function app.registrar_entrante_telegram(bigint, text, text) to trabajador_mensajes;

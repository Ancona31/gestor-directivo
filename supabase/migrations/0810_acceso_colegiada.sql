-- 0810 · Acceso: colegiada, moderador, contrato v2 con Quirófano y filtro de tipo en Piso (plan
-- técnico docs/propuestas/acceso-plan-tecnico.md §8, que manda sobre §1, §2 y §5; especificación
-- docs/especificacion/acceso.md §1, §9 y §10).
--
-- ═══ Modelo ════════════════════════════════════════════════════════════════════════════════════
-- · privado.colegiada_anfitrion (unidad_id pk, servicio_id): UNA colegiada por unidad (hospital),
--   colgada de un servicio anfitrión de esa unidad. La siembra un operador o el jefe titular que la
--   estrena (app.fn_estrenar_colegiada); nunca viene del cliente.
-- · La gente de la colegiada son filas de public.personal en el servicio anfitrión, de tipo
--   colegiada_medico o colegiada_asistente, con su fila en public.colegiada_miembros (llave
--   compuesta (personal_id, servicio_id, tipo) a personal; referencia_externa = la `referencia` uuid
--   opaca de Quirófano, única por servicio; servicio_origen_nombre texto libre).
-- · Moderador: membresía en public.moderadores_colegiada (unidad, servicio anfitrión, persona y su
--   servicio, desde, anulado_en). El jefe TITULAR del servicio anfitrión es moderador de fábrica (sin
--   fila). Un jefe o médico de base con cuenta de un servicio de la misma unidad se nombra sobre su
--   propia fila; quien no usa la app se da de alta como personal de tipo 'moderador' en el
--   anfitrión (app.fn_alta_moderador) y recibe su cuenta por instalación de un solo uso
--   (app.fn_puede_instalar_cuenta → servidor → app.crear_instalacion_cuenta). Mismo segundo factor
--   que el jefe (passkey o PIN de la cuenta, 12 h). app.jefe() no cambia: el moderador nunca es jefe.
--
-- ═══ Blindaje contra Piso ══════════════════════════════════════════════════════════════════════
-- · Toda sesión de dispositivo de una persona de la colegiada nace con ámbito 'colegiada' (disparador
--   app.sesion_de_colegiada: convierte el ámbito 'personal' que pone app.canjear_boleto y rechaza con
--   42501 cualquier otra sesión con su nombre: enlace, computadora del piso, dispositivo compartido).
--   El tipo 'moderador' nunca tiene sesión de dispositivo.
-- · app.servicio_id(), app.unidad_id() y app.personal_declarado() devuelven NULO en una sesión de
--   ámbito 'colegiada'. El moderador sin jefatura (cuenta sin app.jefe()) ya obtenía nulo. Toda
--   política de public filtra por app.servicio_id()/app.unidad_id() (guarda 19 de 999): la colegiada
--   y el moderador sin jefatura leen CERO filas de Piso (prueba 810, tabla por tabla, del catálogo).
--   Su propia fila de sesiones_dispositivo (sesiones_leer_propia) es la única excepción.
-- · Lecturas de Piso solo ven jefe, medico_base y residente: políticas de public.personal
--   (personal_leer_dispositivo, personal_leer_jefe, personal_editar_jefe; con ellas la vista
--   personal_lista de Plantilla), app.declarar_personal, app.personal_telegram,
--   app.revisar_personas_nuevas y el «ya estaba» de app.fn_agregar_personas. Ya filtraban:
--   app.buscar_en_piso, app.fn_desbloquear_piso, app.accesos_del_servicio, el rol, las guardias y los
--   selectores de tratante/residente. app.crear_enlace_persona solo da enlace a médicos de base y
--   residentes.
--
-- ═══ Contrato v2 con Quirófano (definitivo; sustituye los stubs de 0800) ═══════════════════════
-- Todas: security definer; la unidad, el servicio y la persona salen de la sesión, nunca de
-- parámetros. «Moderador» = app.es_moderador() (cuenta con membresía vigente, o jefe titular del
-- anfitrión, con su segundo factor vigente).
--
--   app.contexto_acceso()                                                    [authenticated]
--     → table (personal_id uuid, nombre text, unidad_id uuid, grupo text, servicio_id uuid,
--              servicio_anfitrion_id uuid, servicio_origen_nombre text, via text,
--              es_moderador boolean)
--     Cero o una fila. Sin acceso vigente (sin sesión, sesión bloqueada/cerrada/'requiere_pin',
--     computadora del piso sin nombre, cuenta sin su segundo factor, persona dada de baja): cero
--     filas. Por tipo de sesión:
--       médico de base / residente (sesión de su equipo o de la computadora del piso):
--         grupo 'medico_base'|'residente', servicio_id = su servicio, servicio_anfitrion_id = su
--         servicio si es el anfitrión de la unidad (si no, nulo), servicio_origen_nombre nulo,
--         via 'sesion', es_moderador false.
--       colegiada (sesión de ámbito 'colegiada'):
--         grupo 'colegiada_medico'|'colegiada_asistente', servicio_id NULO (no tiene Piso),
--         servicio_anfitrion_id = el anfitrión, servicio_origen_nombre = el que dio Quirófano,
--         via 'sesion', es_moderador false.
--       jefe titular o suplente (cuenta con app.jefe()):
--         grupo 'jefe'|'suplente', servicio_id = su servicio, servicio_anfitrion_id = el
--         anfitrión si su servicio lo es o si es moderador (si no, nulo), servicio_origen_nombre
--         nulo, via 'cuenta', es_moderador = app.es_moderador() (el titular del anfitrión: true).
--       moderador sin jefatura (cuenta sin app.jefe(), con membresía vigente):
--         grupo 'moderador', servicio_id NULO, servicio_anfitrion_id = el anfitrión,
--         servicio_origen_nombre = el nombre de su servicio si no es el anfitrión (si no, nulo),
--         via 'cuenta', es_moderador true.
--     Sin errores.
--
--   app.unidad_de_acceso() → uuid                                            [authenticated]
--     La unidad_id del contexto; nulo sin acceso vigente.
--
--   app.servicio_colegiada() → uuid                                          [authenticated]
--     El servicio anfitrión de la colegiada de la unidad para la colegiada y para el moderador (el
--     jefe titular del anfitrión incluido); nulo para todos los demás.
--
--   app.es_moderador() → boolean                                             [authenticated]
--     true solo para una cuenta moderadora con su segundo factor vigente.
--
--   app.fn_alta_colegiada_en_bloque(p_personas jsonb)                        [authenticated]
--     → table (referencia uuid, personal_id uuid, vence_en timestamptz, ya_existia boolean)
--     CAMBIO respecto del stub de 0800: la columna `codigo text` pasa a ser `vence_en`. La base
--     nunca ve un código en claro (0805): el servidor de Quirófano genera cada código de alta,
--     calcula su huella HMAC-SHA256(ACCESO_PIMIENTA, 'codigo:' ‖ CODIGO) y la manda; el código en
--     claro solo vive en el servidor para imprimir la hoja (HojaCodigos).
--     p_personas: arreglo de 1 a 200 elementos
--       {"referencia": uuid, "nombre": texto (3–200), "grupo": "colegiada_medico" |
--        "colegiada_asistente", "servicio_origen_nombre": texto ≤ 120 u omitido,
--        "huella": 64 hex (32 bytes)}
--     Llama: el moderador. Una fila por elemento, en el orden recibido:
--       ya_existia = false: persona creada en el anfitrión con su código de alta (vence_en, 7 días).
--       ya_existia = true: esa referencia ya estaba en la colegiada (idempotente por
--         (servicio anfitrión, referencia)); personal_id = la existente (aunque esté de baja), sin
--         código nuevo (vence_en nulo) ni cambio de datos: para un código nuevo,
--         app.fn_nuevo_codigo_alta; para cambiar datos, app.fn_cambiar_datos_colegiada.
--     Todo o nada. Errores: 42501 sin ser moderador (o sin colegiada en el hospital); 22023
--     arreglo, referencia, nombre, grupo, servicio de origen o huella inválidos, o referencias
--     repetidas en la lista; 23505 una huella igual a otra vigente de la unidad (el servidor
--     genera otro código y reintenta todo el bloque).
--
--   app.fn_cambiar_datos_colegiada(p_persona uuid, p_nombre text, p_grupo text,
--                                  p_servicio_origen_nombre text) → void   [authenticated]
--     Llama: el moderador. Persona activa de SU colegiada. Nulo = no cambia; servicio de origen ''
--     = sin servicio de origen. Cambia nombre, grupo y servicio de origen sin código nuevo y sin
--     cerrar sus equipos (su próxima lectura de contexto ya trae el grupo nuevo). Errores: 42501
--     sin ser moderador o persona ajena; 22023 nombre, grupo o servicio de origen inválidos.
--
--   app.fn_baja_colegiada(p_persona uuid) → void                             [authenticated]
--     Llama: el moderador. Da de baja a la persona (cierra sus equipos, apaga sus passkeys y anula
--     sus códigos). Idempotente. 42501 sin ser moderador o persona ajena.
--
-- ═══ Moderación (para la pantalla de la colegiada; no las necesita Quirófano) ═════════════════
--   app.fn_estrenar_colegiada() → uuid                                       [authenticated]
--     El jefe titular hace de su servicio el anfitrión de la colegiada de su unidad (devuelve el
--     servicio). Si ya era él, lo mismo. 42501 sin ser jefe titular; 23505 si la unidad ya tiene
--     otro anfitrión.
--   app.fn_nombrar_moderador(p_persona uuid, p_servicio uuid) → uuid         [authenticated]
--     Moderador. p_servicio es el servicio de la persona (se comprueba contra su fila). La persona:
--     activa, de la MISMA unidad, jefe, médico de base o 'moderador'. Devuelve el id de la
--     membresía (la vigente si ya lo era). 42501 en otro caso.
--   app.fn_quitar_moderador(p_id uuid) → void                                [authenticated]
--     Moderador. Anula esa membresía de SU colegiada. El jefe titular del anfitrión no se quita
--     (es de fábrica, sin fila). 42501 si no existe o es de otra colegiada.
--   app.fn_alta_moderador(p_nombre text) → uuid                              [authenticated]
--     Moderador. Persona nueva de tipo 'moderador' en el anfitrión, ya nombrada. Su cuenta, por
--     instalación de un solo uso. 22023 nombre inválido.
--   app.personas_de_la_colegiada()                                            [authenticated]
--     → table (personal_id, nombre, grupo, servicio_origen_nombre, referencia uuid, activo,
--              estado, tiene_pin, codigo_tipo, codigo_vence_en, ultimo_ingreso, equipos)
--     Moderador. estado: 'baja' | 'pin_apagado' | 'codigo_vencido' | 'falta_pin' | 'activo'.
--   app.moderadores_de_la_colegiada()                                         [authenticated]
--     → table (id uuid, personal_id uuid, nombre text, servicio_nombre text, desde timestamptz,
--              de_fabrica boolean)
--     Moderador. El jefe titular del anfitrión sale con id nulo y de_fabrica = true.
--   app.fn_puede_instalar_cuenta(persona uuid) → boolean                      [authenticated]
--     Lo de app.fn_puede_instalar_suplente (jefe titular → médico de base de su servicio) o, para
--     un moderador, una persona de tipo 'moderador' de su colegiada con membresía vigente.
--
-- ═══ Funciones de 0802–0807 que cambian (parten de su última definición vigente) ══════════════
-- · Entrada de la colegiada de ESA unidad (app.persona_de_entrada): app.buscar_personas (grupo =
--   tipo; detalle «Colegiada · <servicio de origen>»), app.entrar_con_pin, app.persona_de_credencial,
--   app.entrar_con_passkey y app.codigo_de (y con ella revisar_codigo/canjear_codigo). Mismas
--   respuestas y el mismo bcrypt ficticio para quien no entra.
-- · Códigos para la colegiada: app.fn_nuevo_codigo_alta, app.fn_dar_codigo_pin (moderador con
--   huella verificada hace menos de 5 min, como el jefe) y app.fn_anular_codigo; también
--   app.fn_cerrar_equipos_de. El jefe y el suplente de Piso ya no tocan a la colegiada.
-- · Cuenta: check personal_cuenta_jefe_o_suplente admite 'moderador'; app.cuenta_con_contrasena y
--   app.crear_instalacion_cuenta, también; app.fn_estado_cuenta agrega `grupo` ('jefe' |
--   'suplente' | 'moderador' | tipo de la persona): el moderador sin jefatura va a RUTA_COLEGIADA.
-- · Tipos nuevos de eventos_acceso: colegiada_estrenada, colegiada_alta, colegiada_cambio,
--   colegiada_baja, moderador_nombrado, moderador_quitado (se agregan a los que ya existan).
-- · Piso › Jefatura: políticas sesiones_leer_jefe y sesiones_revocar_jefe excluyen el ámbito
--   'colegiada'; notificaciones_leer_jefe y notificaciones_marcar_jefe excluyen los avisos dirigidos
--   a una persona de la colegiada o sobre ella; app.pines_bloqueados, app.fn_desbloquear_pin y
--   app.fn_restablecer_pin solo tocan a jefe, médicos de base y residentes; app.personal_para_piso
--   (retirada, sin grants) deja de incluir a la colegiada.
-- app.canjear_boleto NO se redefine: el disparador da el ámbito.
--
-- ═══ CAMBIOS DE FORMA (los ve quien ya programó contra 0800/0082) ═════════════════════════════
--   1. app.fn_alta_colegiada_en_bloque(jsonb): el resultado era (referencia, personal_id, codigo
--      text, ya_existia); ahora es (referencia, personal_id, vence_en timestamptz, ya_existia) y
--      cada elemento lleva "huella" (64 hex). Se hace drop + create (misma firma de entrada).
--   2. app.fn_estado_cuenta(): se hace drop + create para agregar al final la columna `grupo
--      text`; las demás columnas siguen igual y en el mismo orden.
--
-- ═══ Avisos de la colegiada ═══════════════════════════════════════════════════════════════════
--   app.avisos_de_la_colegiada()                                             [authenticated]
--     → table (id, tipo, severidad, titulo, cuerpo, recurso_tipo, recurso_id, creado_en, leida_en)
--     Desde la sesión de ámbito 'colegiada': sus propios avisos (equipo nuevo, código de PIN dado),
--     los 50 más recientes sin resolver. Otra sesión: 42501.
--   app.fn_marcar_aviso_colegiada(p_aviso uuid) → boolean                    [authenticated]
--     Marca leído uno de esos avisos (false si no es suyo o ya estaba leído). Otra sesión: 42501.

-- ── 1. Anfitrión, miembros y moderadores ──────────────────────────────────────────────────────
create table privado.colegiada_anfitrion (
  unidad_id uuid primary key references public.unidades (id),
  servicio_id uuid not null,
  creado_en timestamptz not null default now(),
  creado_por uuid references public.personal (id),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id)
);
alter table privado.colegiada_anfitrion enable row level security;
alter table privado.colegiada_anfitrion force row level security;
revoke all on privado.colegiada_anfitrion from public, anon, authenticated, service_role;

create table public.colegiada_miembros (
  personal_id uuid primary key,
  unidad_id uuid not null references public.unidades (id),
  -- Servicio anfitrión (el de la fila de personal).
  servicio_id uuid not null,
  tipo public.tipo_personal not null check (tipo in ('colegiada_medico', 'colegiada_asistente')),
  -- Servicio de origen cuando usa la app (misma unidad); si no, basta el nombre.
  servicio_origen_id uuid,
  servicio_origen_nombre text check (servicio_origen_nombre is null
                                     or length(btrim(servicio_origen_nombre)) between 1 and 120),
  -- La `referencia` uuid opaca de Quirófano (idempotencia del alta en bloque).
  referencia_externa text check (referencia_externa is null or length(referencia_externa) between 1 and 100),
  creado_por uuid references public.personal (id),
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  foreign key (personal_id, servicio_id, tipo) references public.personal (id, servicio_id, tipo) on update cascade,
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (servicio_origen_id, unidad_id) references public.servicios (id, unidad_id)
);
create unique index colegiada_miembros_referencia on public.colegiada_miembros (servicio_id, referencia_externa)
  where referencia_externa is not null;
create index colegiada_miembros_servicio on public.colegiada_miembros (servicio_id, unidad_id);
alter table public.colegiada_miembros enable row level security;
alter table public.colegiada_miembros force row level security;
revoke all on public.colegiada_miembros from public, anon, authenticated, service_role;
grant select on public.colegiada_miembros to authenticated;
-- Lectura directa: solo el jefe del anfitrión (su servicio). El moderador lee por
-- app.personas_de_la_colegiada; la colegiada, por app.contexto_acceso.
create policy colegiada_miembros_leer_jefe on public.colegiada_miembros for select to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.es_jefe()));
call auditoria.activar('public.colegiada_miembros', '{}', '{personal_id}');

create table public.moderadores_colegiada (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  -- Servicio anfitrión de la colegiada que modera.
  servicio_id uuid not null,
  personal_id uuid not null,
  -- Servicio de la fila de personal del moderador (el suyo o el anfitrión), de la misma unidad.
  personal_servicio_id uuid not null,
  desde timestamptz not null default now(),
  anulado_en timestamptz,
  nombrado_por uuid references public.personal (id),
  anulado_por uuid references public.personal (id),
  check (anulado_en is null or anulado_en >= desde),
  foreign key (personal_id, personal_servicio_id) references public.personal (id, servicio_id),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (personal_servicio_id, unidad_id) references public.servicios (id, unidad_id)
);
create unique index moderadores_colegiada_vigente on public.moderadores_colegiada (servicio_id, personal_id)
  where anulado_en is null;
create index moderadores_colegiada_persona on public.moderadores_colegiada (personal_id) where anulado_en is null;
alter table public.moderadores_colegiada enable row level security;
alter table public.moderadores_colegiada force row level security;
revoke all on public.moderadores_colegiada from public, anon, authenticated, service_role;
grant select on public.moderadores_colegiada to authenticated;
create policy moderadores_colegiada_leer_jefe on public.moderadores_colegiada for select to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.es_jefe()));
call auditoria.activar('public.moderadores_colegiada');

-- ── 2. Tipos de evento (se agregan a los vigentes, sean los de 0800 o los de una migración
--       posterior a ella) ─────────────────────────────────────────────────────────────────────
do $$
declare
  v_tipos text[];
begin
  select array_agg(distinct m[1] order by m[1]) into v_tipos
    from pg_constraint k
   cross join lateral regexp_matches(pg_get_constraintdef(k.oid), '''([a-z0-9_]+)''', 'g') m
   where k.conrelid = 'public.eventos_acceso'::regclass and k.conname = 'eventos_acceso_tipo_check';
  if v_tipos is null then
    raise exception 'eventos_acceso_tipo_check no existe' using errcode = 'P0001';
  end if;
  v_tipos := array(select distinct t from unnest(v_tipos || array[
    'colegiada_estrenada', 'colegiada_alta', 'colegiada_cambio', 'colegiada_baja',
    'moderador_nombrado', 'moderador_quitado']) t order by 1);
  alter table public.eventos_acceso drop constraint eventos_acceso_tipo_check;
  execute format('alter table public.eventos_acceso add constraint eventos_acceso_tipo_check check (tipo = any (%L::text[]))',
                 v_tipos);
end $$;

-- ── 3. Cuenta del moderador ───────────────────────────────────────────────────────────────────
alter table public.personal drop constraint personal_cuenta_jefe_o_suplente;
alter table public.personal add constraint personal_cuenta_jefe_o_suplente
  check (auth_user_id is null or tipo in ('jefe', 'medico_base', 'moderador'));

-- Parte de la vigente (0082 y siguientes): también el moderador tiene contraseña.
create or replace function app.cuenta_con_contrasena(usuario uuid)
returns public.personal
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  r public.personal;
begin
  select p.* into r
    from public.personal p join auth.users u on u.id = p.auth_user_id
   where p.auth_user_id = usuario and p.activo and p.tipo in ('jefe', 'medico_base', 'moderador')
     and not coalesce(u.is_anonymous, false);
  if not found then
    return null;
  end if;
  return r;
end $$;

-- Parte de la vigente: también se instala la cuenta de un moderador (el servidor la pide solo tras
-- app.fn_puede_instalar_suplente o app.fn_puede_instalar_cuenta).
create or replace function app.crear_instalacion_cuenta(persona uuid)
returns text
language plpgsql security definer set search_path = pg_catalog, extensions, public, pg_temp as $$
declare
  p public.personal;
  token text;
begin
  select * into p from public.personal x where x.id = persona and x.activo for no key update;
  if p.id is null or p.tipo not in ('jefe', 'medico_base', 'moderador') then
    raise exception 'Solo el jefe, un médico de base o un moderador tienen cuenta' using errcode = '22023';
  end if;
  update privado.instalaciones_cuenta set anulado_en = now()
   where personal_id = persona and usado_en is null and anulado_en is null;
  token := translate(encode(gen_random_bytes(32), 'base64'), E'+/=\n', '-_');
  insert into privado.instalaciones_cuenta (personal_id, token_hash)
  values (persona, pg_catalog.sha256(convert_to(token, 'UTF8')));
  perform app.registrar_evento_acceso(p.servicio_id, 'instalacion_creada', persona);
  return token;
end $$;

-- ── 4. Piezas internas ────────────────────────────────────────────────────────────────────────
-- El servicio anfitrión de la colegiada de una unidad (activo), o nulo.
create or replace function app.anfitrion_de(p_unidad uuid) returns uuid
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select a.servicio_id
    from privado.colegiada_anfitrion a
    join public.servicios sv on sv.id = a.servicio_id and sv.unidad_id = a.unidad_id and sv.activo
   where a.unidad_id = p_unidad
$$;

-- El moderador de la cuenta autenticada (gemela de app.jefe(), mismo segundo factor): membresía
-- vigente en la colegiada de su unidad, o jefe titular del anfitrión. No depende de su tipo.
create or replace function app.moderador() returns public.personal
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  r public.personal;
begin
  select p.* into r
    from public.personal p
    join privado.colegiada_anfitrion a on a.unidad_id = p.unidad_id
    join public.servicios sv on sv.id = a.servicio_id and sv.unidad_id = a.unidad_id and sv.activo
   where p.auth_user_id = auth.uid() and p.activo
     and ((p.tipo = 'jefe' and p.servicio_id = a.servicio_id)
          or exists (select from public.moderadores_colegiada m
                      where m.personal_id = p.id and m.personal_servicio_id = p.servicio_id
                        and m.servicio_id = a.servicio_id and m.unidad_id = a.unidad_id
                        and m.anulado_en is null))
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

-- ¿Puede esta persona entrar por la dirección del hospital (nombre + PIN, passkey, código) en esa
-- unidad? Médico de base o residente de un servicio activo de la unidad, o persona de la colegiada
-- de la unidad (miembro del anfitrión vigente). Nunca jefe, suplente ni moderador (entran con
-- cuenta). No mira activo ni fin de acceso (eso se dice solo tras el PIN correcto).
create or replace function app.persona_de_entrada(p_persona uuid, p_unidad uuid) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select exists (
    select from public.personal x
      join public.servicios sv on sv.id = x.servicio_id and sv.unidad_id = p_unidad and sv.activo
     where x.id = p_persona and x.unidad_id = p_unidad
       and (x.tipo in ('medico_base', 'residente')
            or (x.tipo in ('colegiada_medico', 'colegiada_asistente')
                and exists (select from public.colegiada_miembros c
                              join privado.colegiada_anfitrion a
                                on a.unidad_id = c.unidad_id and a.servicio_id = c.servicio_id
                             where c.personal_id = x.id and c.servicio_id = x.servicio_id
                               and c.unidad_id = p_unidad))))
$$;

-- La persona activa de la colegiada de esa unidad (con candado), o nula.
create or replace function app.persona_de_la_colegiada(p_persona uuid, p_unidad uuid)
returns public.personal
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  p public.personal;
begin
  if p_persona is null or p_unidad is null then
    return null;
  end if;
  select x.* into p
    from public.personal x
    join public.colegiada_miembros c on c.personal_id = x.id and c.servicio_id = x.servicio_id
                                     and c.unidad_id = x.unidad_id
    join privado.colegiada_anfitrion a on a.unidad_id = c.unidad_id and a.servicio_id = c.servicio_id
   where x.id = p_persona and x.unidad_id = p_unidad and x.activo
     and x.tipo in ('colegiada_medico', 'colegiada_asistente')
     for no key update of x;
  return p;
end $$;

-- El moderador de la sesión o 42501. Interna.
create or replace function app.exigir_moderador() returns public.personal
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.personal := app.moderador();
begin
  if m.id is null or app.anfitrion_de(m.unidad_id) is null then
    raise exception 'Solo el moderador de la colegiada' using errcode = '42501';
  end if;
  return m;
end $$;

-- ── 5. Sesiones de la colegiada: ámbito propio ────────────────────────────────────────────────
create or replace function app.sesion_de_colegiada()
returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_tipo public.tipo_personal;
begin
  if new.personal_declarado_id is not null then
    select p.tipo into v_tipo from public.personal p where p.id = new.personal_declarado_id;
  end if;
  if v_tipo in ('colegiada_medico', 'colegiada_asistente') then
    -- La sesión que crea app.canjear_boleto (por persona, desde PIN, passkey o código) nace
    -- 'personal': aquí pasa a 'colegiada'. Cualquier otra con su nombre se rechaza.
    if tg_op = 'INSERT' and new.ambito = 'personal' and new.nombre_fijo and not new.compartida
       and new.origen in ('pin', 'passkey', 'codigo') then
      new.ambito := 'colegiada';
    end if;
    if new.ambito <> 'colegiada' or not new.nombre_fijo or new.compartida
       or new.origen not in ('pin', 'passkey', 'codigo') then
      raise exception 'La colegiada solo entra con su propio equipo' using errcode = '42501';
    end if;
  elsif v_tipo = 'moderador' then
    raise exception 'El moderador entra con su cuenta' using errcode = '42501';
  elsif new.ambito = 'colegiada' then
    raise exception 'Sesión de la colegiada sin persona de la colegiada' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger colegiada_ambito
  before insert or update of personal_declarado_id, ambito on public.sesiones_dispositivo
  for each row execute function app.sesion_de_colegiada();

-- Parte de 0680: nulo en una sesión de la colegiada.
create or replace function app.servicio_id() returns uuid
language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
declare
  s public.sesiones_dispositivo := app.sesion();
begin
  if s.ambito = 'colegiada' then
    return null;
  end if;
  return coalesce(s.servicio_id, (app.jefe()).servicio_id, (app.servicio_de_tarea()).servicio_id);
end $$;

create or replace function app.unidad_id() returns uuid
language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
declare
  s public.sesiones_dispositivo := app.sesion();
begin
  if s.ambito = 'colegiada' then
    return null;
  end if;
  return coalesce(s.unidad_id, (app.jefe()).unidad_id, (app.servicio_de_tarea()).unidad_id);
end $$;

-- La persona de la sesión para Piso: nula en una sesión de la colegiada.
create or replace function app.personal_declarado() returns uuid
language sql stable security definer set search_path = pg_catalog, pg_temp as $$
  select case when s.ambito = 'colegiada' then null else s.personal_declarado_id end
    from app.sesion() s
$$;

-- ── 6. Piso solo ve jefe, médicos de base y residentes ────────────────────────────────────────
drop policy personal_leer_dispositivo on public.personal;
create policy personal_leer_dispositivo on public.personal for select to authenticated
  using (servicio_id = (select app.servicio_id()) and activo
         and (select app.ambito()) = any (array['personal', 'quirofano'])
         and tipo = any (array['jefe', 'medico_base', 'residente']::public.tipo_personal[]));
drop policy personal_leer_jefe on public.personal;
create policy personal_leer_jefe on public.personal for select to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.es_jefe())
         and tipo = any (array['jefe', 'medico_base', 'residente']::public.tipo_personal[]));
drop policy personal_editar_jefe on public.personal;
create policy personal_editar_jefe on public.personal for update to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.es_jefe())
         and tipo = any (array['jefe', 'medico_base', 'residente']::public.tipo_personal[]))
  with check (servicio_id = (select app.servicio_id())
              and tipo = any (array['jefe', 'medico_base', 'residente']::public.tipo_personal[]));

-- Parte de la vigente: un dispositivo compartido no elige a nadie de la colegiada.
create or replace function app.declarar_personal(personal uuid)
returns void
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  actual public.sesiones_dispositivo;
begin
  select * into actual
    from public.sesiones_dispositivo s
   where s.id = auth.uid() and s.revocada_en is null;
  if actual.id is null or actual.ambito not in ('personal', 'quirofano')
     or app.estado_de_sesion(actual) <> 'vigente' then
    raise exception 'Sin sesión de dispositivo vigente' using errcode = '42501';
  end if;
  if actual.nombre_fijo then
    raise exception 'Este dispositivo es de una persona: su nombre no se cambia' using errcode = '42501';
  end if;
  if actual.compartida then
    raise exception 'En la computadora del piso se entra con nombre y PIN' using errcode = '42501';
  end if;
  if not exists (
    select from public.personal p
     where p.id = declarar_personal.personal and p.servicio_id = actual.servicio_id and p.activo
       and p.tipo in ('jefe', 'medico_base', 'residente')
  ) then
    raise exception 'Personal no disponible en este servicio' using errcode = '42501';
  end if;
  update public.sesiones_dispositivo
     set personal_declarado_id = declarar_personal.personal, ultimo_uso_en = now()
   where id = actual.id and revocada_en is null;
end $$;

create or replace function app.personal_telegram()
returns table (personal_id uuid, telegram_usuario text)
language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
begin
  if not app.es_jefe() then
    raise exception 'Solo el jefe del servicio' using errcode = '42501';
  end if;
  return query
    select p.id, p.telegram_usuario
      from public.personal p
     where p.servicio_id = app.servicio_id() and p.tipo in ('jefe', 'medico_base', 'residente');
end $$;

-- Parte de 0801: solo médicos de base y residentes tienen enlace personal.
create or replace function app.crear_enlace_persona(persona uuid)
returns text
language plpgsql security definer
set search_path = pg_catalog, extensions, public, pg_temp as $$
declare
  p public.personal;
  token text;
begin
  select * into p from public.personal x where x.id = persona for no key update;
  if p.id is null or not p.activo
     or (app.fin_de_acceso(p.id) is not null
         and app.fin_de_acceso(p.id) < app.hoy_del_servicio(p.servicio_id)) then
    raise exception 'Persona no disponible en este servicio' using errcode = 'P0002';
  end if;
  if p.tipo = 'jefe' then
    raise exception 'El jefe entra con su cuenta, no con enlace' using errcode = '22023';
  end if;
  if p.tipo not in ('medico_base', 'residente') then
    raise exception 'Solo médicos de base y residentes tienen enlace' using errcode = '22023';
  end if;
  if not exists (select from public.servicios s where s.id = p.servicio_id and s.activo) then
    raise exception 'Servicio inexistente o inactivo' using errcode = 'P0002';
  end if;
  update privado.enlaces_acceso e set revocado_en = now()
   where e.personal_id = persona and e.revocado_en is null;
  token := translate(encode(gen_random_bytes(32), 'base64'), E'+/=\n', '-_');
  insert into privado.enlaces_acceso (servicio_id, unidad_id, ambito, token_hash, personal_id)
  values (p.servicio_id, p.unidad_id, 'personal', pg_catalog.sha256(convert_to(token, 'UTF8')), p.id);
  return token;
end $$;

-- Parte de 0807: «ya está» solo cuenta a la gente de Piso.
create or replace function app.revisar_personas_nuevas(p_nombres text[])
returns table (orden integer, nombre text, persona uuid)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_unidad uuid := app.unidad_id();
begin
  if v_servicio is null or not app.es_jefe() then
    raise exception 'Solo el jefe del servicio o su suplente' using errcode = '42501';
  end if;
  if coalesce(cardinality(p_nombres), 0) > 200 then
    raise exception 'Hasta 200 personas' using errcode = '22023';
  end if;
  return query
    select x.i::integer, x.limpio,
           (select p.id from public.personal p
             where p.servicio_id = v_servicio and p.unidad_id = v_unidad and p.activo
               and p.tipo in ('jefe', 'medico_base', 'residente')
               and app.nombre_normalizado(p.nombre_completo) = app.nombre_normalizado(x.limpio)
             order by p.creado_en, p.id limit 1)
      from (select btrim(regexp_replace(coalesce(t, ''), '\s+', ' ', 'g')) as limpio, n as i
              from unnest(p_nombres) with ordinality as u (t, n)) x
     where x.limpio <> ''
     order by x.i;
end $$;

-- Parte de 0805: «ya estaba» solo cuenta a la gente de Piso.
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
       and x.tipo in ('jefe', 'medico_base', 'residente')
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

-- ── 7. Entrada de la colegiada por la dirección del hospital ──────────────────────────────────
-- Parte de 0802.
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
    select p.id, p.nombre_completo, p.tipo::text,
           case when p.tipo in ('colegiada_medico', 'colegiada_asistente')
                then concat_ws(' · ', 'Colegiada', c.servicio_origen_nombre)
                else concat_ws(' · ', sv.nombre, app.detalle_persona(p.id)) end
      from public.personal p
      join public.servicios sv on sv.id = p.servicio_id and sv.unidad_id = v_unidad and sv.activo
      left join public.colegiada_miembros c on c.personal_id = p.id and c.servicio_id = p.servicio_id
     where p.unidad_id = v_unidad and p.activo
       and app.nombre_coincide(p.nombre_completo, v_palabras)
       and app.persona_de_entrada(p.id, v_unidad)
     order by p.nombre_completo, p.id
     limit 6;
end $$;

-- Parte de 0803.
create or replace function app.entrar_con_pin(p_hospital text, p_persona uuid, p_prehash text,
                                              p_equipo bytea, p_navegador text, p_ip inet,
                                              out resultado text, out boleto text,
                                              out pausado_hasta timestamptz)
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := app.unidad_de_codigo(p_hospital);
  p public.personal;
begin
  if p_equipo is null or octet_length(p_equipo) <> 32 then
    raise exception 'Equipo inválido' using errcode = '22023';
  end if;
  if coalesce(p_prehash, '') !~ '^[0-9a-f]{64}$' then
    raise exception 'PIN con formato inválido' using errcode = '22023';
  end if;
  if v_unidad is not null then
    if not app.registrar_intento('entrar_con_pin:' || v_unidad::text || ':' || encode(p_equipo, 'hex'), 20,
                                 interval '10 minutes') then
      raise exception 'Demasiados intentos' using errcode = '54000';
    end if;
    -- Tope del hospital: no depende de la persona, se dice tal cual.
    if app.tope_hospital_vigente(v_unidad) then
      resultado := 'tope_hospital';
      select max(e.ocurrido_en) + interval '15 minutes' into pausado_hasta
        from public.eventos_acceso e
       where e.unidad_id = v_unidad and e.tipo = 'tope_hospital';
      return;
    end if;
    -- Médicos de base y residentes de un servicio activo de ESTA unidad, o la colegiada de esta
    -- unidad; cualquier otro (o inexistente) se comprueba contra el hash ficticio: misma
    -- respuesta que un PIN incorrecto.
    select x.* into p
      from public.personal x
     where x.id = p_persona and x.unidad_id = v_unidad and app.persona_de_entrada(x.id, v_unidad);
  end if;

  -- Solo el PIN de 6 (sin p_pin_v1): el de 4 nunca entra en un equipo nuevo.
  resultado := app.comprobar_pin(p.id, 'otros', p_prehash);
  if resultado = 'pausado' then
    select f.pausado_hasta into pausado_hasta from privado.pin_fallos f
     where f.personal_id = p.id and f.clase = 'otros';
    return;
  end if;
  if resultado <> 'ok' then
    return;
  end if;
  -- PIN correcto: solo ahora se dice si su acceso terminó.
  if not p.activo or (app.fin_de_acceso(p.id) is not null
                      and app.fin_de_acceso(p.id) < app.hoy_del_servicio(p.servicio_id)) then
    resultado := 'terminado';
    return;
  end if;
  boleto := app.emitir_boleto(p.id, 'pin', p_equipo, p_navegador, p_ip);
end $$;

-- Parte de 0804.
create or replace function app.persona_de_credencial(p_hospital text, p_credencial text)
returns table (personal_id uuid, llave_publica bytea, contador bigint, transportes text[], manejador bytea)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := app.unidad_de_codigo(p_hospital);
begin
  if v_unidad is null then
    return;
  end if;
  return query
    select p.id, c.llave_publica, c.contador, c.transportes, m.manejador
      from privado.credenciales_webauthn c
      join public.personal p on p.id = c.personal_id and p.unidad_id = v_unidad
      left join privado.manejadores_webauthn m on m.personal_id = p.id and m.unidad_id = v_unidad
     where c.id = p_credencial and c.auth_user_id is null and c.revocada_en is null
       and app.persona_de_entrada(p.id, v_unidad);
end $$;

-- Parte de 0804.
create or replace function app.entrar_con_passkey(p_hospital text, p_credencial text, p_contador bigint,
                                                  p_equipo bytea, p_navegador text, p_ip inet,
                                                  out resultado text, out boleto text)
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := app.unidad_de_codigo(p_hospital);
  c privado.credenciales_webauthn;
  p public.personal;
begin
  if p_equipo is null or octet_length(p_equipo) <> 32 then
    raise exception 'Equipo inválido' using errcode = '22023';
  end if;
  if v_unidad is not null then
    select x.* into c
      from privado.credenciales_webauthn x
      join public.personal y on y.id = x.personal_id and y.unidad_id = v_unidad
     where x.id = p_credencial and x.auth_user_id is null and x.revocada_en is null
       and app.persona_de_entrada(y.id, v_unidad)
       for update of x;
  end if;
  if c.id is null or p_contador is null
     or not (p_contador > c.contador or (p_contador = 0 and c.contador = 0)) then
    resultado := 'no_valida';
    return;
  end if;
  update privado.credenciales_webauthn x set contador = p_contador, usado_en = now() where x.id = c.id;
  select * into p from public.personal x where x.id = c.personal_id;
  if not p.activo or (app.fin_de_acceso(p.id) is not null
                      and app.fin_de_acceso(p.id) < app.hoy_del_servicio(p.servicio_id)) then
    resultado := 'terminado';
    return;
  end if;
  resultado := 'ok';
  boleto := app.emitir_boleto(p.id, 'passkey', p_equipo, p_navegador, p_ip);
end $$;

-- Parte de 0805.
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
   where x.id = k.personal_id and x.servicio_id = k.servicio_id and x.unidad_id = p_unidad and x.activo
     and app.persona_de_entrada(x.id, p_unidad)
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

-- ── 8. Códigos y equipos de la colegiada: el moderador ────────────────────────────────────────
-- Parte de 0805. Colegiada: el moderador; Piso: el jefe o su suplente (solo a su gente de Piso).
create or replace function app.fn_nuevo_codigo_alta(p_persona uuid, p_huella bytea)
returns timestamptz
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_unidad uuid := app.unidad_id();
  j public.personal := app.jefe();
  m public.personal := app.moderador();
  p public.personal;
  v_autor uuid;
  v_vence timestamptz;
begin
  if m.id is not null then
    p := app.persona_de_la_colegiada(p_persona, m.unidad_id);
    v_autor := m.id;
  end if;
  if p.id is null then
    if v_servicio is null or j.id is null or j.servicio_id <> v_servicio then
      raise exception 'Solo el jefe del servicio, su suplente o el moderador' using errcode = '42501';
    end if;
    p := app.persona_para_codigo(p_persona, v_servicio, v_unidad);
    v_autor := j.id;
  end if;
  if app.tiene_pin_v2(p.id) then
    raise exception 'Ya creó su PIN: si lo olvidó, dale un código de 10 minutos' using errcode = '22023';
  end if;
  v_vence := app.guardar_codigo(p, 'alta', p_huella, v_autor);
  perform app.registrar_evento_acceso(p.servicio_id, 'codigo_alta_creado', p.id, null, null, auth.uid());
  return v_vence;
end $$;

-- Parte de 0805.
create or replace function app.fn_dar_codigo_pin(p_persona uuid, p_huella bytea)
returns timestamptz
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_unidad uuid := app.unidad_id();
  j public.personal := app.jefe();
  m public.personal := app.moderador();
  p public.personal;
  v_autor public.personal;
  v_vence timestamptz;
begin
  if m.id is null and (v_servicio is null or j.id is null or j.servicio_id <> v_servicio) then
    raise exception 'Solo el jefe del servicio, su suplente o el moderador' using errcode = '42501';
  end if;
  -- Confirmó con su huella hace poco (no basta el PIN de la cuenta ni un segundo factor viejo).
  if not exists (select from privado.segundo_factor_sesiones v
                  where v.user_id = auth.uid() and v.sesion_auth = app.sesion_auth_id()
                    and v.metodo = 'passkey' and v.verificado_en > now() - interval '5 minutes') then
    raise exception 'Confirma con tu huella o cara' using errcode = '42501';
  end if;
  if m.id is not null then
    p := app.persona_de_la_colegiada(p_persona, m.unidad_id);
    v_autor := m;
  end if;
  if p.id is null then
    if v_servicio is null or j.id is null or j.servicio_id <> v_servicio then
      raise exception 'Persona no disponible en este servicio' using errcode = '42501';
    end if;
    p := app.persona_para_codigo(p_persona, v_servicio, v_unidad);
    v_autor := j;
  end if;
  v_vence := app.guardar_codigo(p, 'pin', p_huella, v_autor.id);
  perform app.registrar_evento_acceso(p.servicio_id, 'codigo_pin_dado', p.id, null,
                                      format('Por %s', v_autor.nombre_completo), auth.uid());
  perform app.fn_notificar(p.servicio_id, 'codigo_pin_dado', 'atencion',
    case when v_autor.id = m.id and p.tipo in ('colegiada_medico', 'colegiada_asistente')
         then 'El moderador te dio un código para cambiar tu PIN'
         else 'La jefatura te dio un código para cambiar tu PIN' end,
    'codigo_pin_dado:' || p.id::text || ':' || to_char(now() at time zone 'UTC', 'YYYYMMDDHH24MISS'),
    '¿No fuiste tú quien lo pidió? Cierra todos tus accesos.', p.id, 'personal', p.id);
  return v_vence;
end $$;

-- Parte de 0805.
create or replace function app.fn_anular_codigo(p_persona uuid)
returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_unidad uuid := app.unidad_id();
  m public.personal := app.moderador();
  p public.personal;
  n integer;
begin
  if m.id is not null then
    p := app.persona_de_la_colegiada(p_persona, m.unidad_id);
    if p.id is not null then
      update privado.codigos_acceso c set anulado_en = now()
       where c.personal_id = p.id and c.servicio_id = p.servicio_id and c.unidad_id = p.unidad_id
         and c.usado_en is null and c.anulado_en is null;
      get diagnostics n = row_count;
      return n;
    end if;
  end if;
  if v_servicio is null or not app.es_jefe() then
    raise exception 'Solo el jefe del servicio, su suplente o el moderador' using errcode = '42501';
  end if;
  update privado.codigos_acceso c set anulado_en = now()
   where c.personal_id = p_persona and c.servicio_id = v_servicio and c.unidad_id = v_unidad
     and c.usado_en is null and c.anulado_en is null
     and exists (select from public.personal x
                  where x.id = c.personal_id and x.tipo in ('jefe', 'medico_base', 'residente'));
  get diagnostics n = row_count;
  return n;
end $$;

-- Parte de 0801. Colegiada: el moderador; Piso: el jefe o su suplente, solo su gente de Piso.
create or replace function app.fn_cerrar_equipos_de(persona uuid)
returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_unidad uuid := app.unidad_id();
  m public.personal := app.moderador();
  c public.personal;
  v_por text := 'Por jefatura';
  v_cerradas integer;
  v_otras integer;
  r record;
  v_piso integer := 0;
begin
  if m.id is not null then
    c := app.persona_de_la_colegiada(persona, m.unidad_id);
  end if;
  if c.id is not null then
    -- La colegiada solo tiene sesiones propias (ámbito 'colegiada', nombre fijo).
    v_servicio := c.servicio_id;
    v_unidad := c.unidad_id;
    v_por := 'Por el moderador';
  else
    if v_servicio is null or not app.es_jefe() then
      raise exception 'Solo el jefe del servicio, su suplente o el moderador' using errcode = '42501';
    end if;
    if not exists (select from public.personal p
                    where p.id = persona and p.servicio_id = v_servicio and p.unidad_id = v_unidad
                      and p.tipo in ('jefe', 'medico_base', 'residente')) then
      raise exception 'Persona no disponible en este servicio' using errcode = '42501';
    end if;
  end if;

  -- Sus equipos personales: se cierran.
  update public.sesiones_dispositivo s set revocada_en = now()
   where s.personal_declarado_id = persona and s.servicio_id = v_servicio and s.unidad_id = v_unidad
     and s.nombre_fijo and s.revocada_en is null;
  get diagnostics v_cerradas = row_count;

  -- La computadora del piso donde está su nombre: se bloquea y queda sin nombre.
  for r in
    select s.id from public.sesiones_dispositivo s
     where s.personal_declarado_id = persona and s.servicio_id = v_servicio and s.unidad_id = v_unidad
       and s.compartida and s.revocada_en is null
       for no key update
  loop
    insert into privado.actividad_sesiones as a (sesion_id, bloqueada_en) values (r.id, now())
    on conflict (sesion_id) do update set bloqueada_en = now();
    update public.sesiones_dispositivo set personal_declarado_id = null where id = r.id;
    perform app.registrar_evento_acceso(v_servicio, 'terminar_piso', persona, r.id, v_por, auth.uid());
    v_piso := v_piso + 1;
  end loop;

  -- Otro dispositivo compartido que la tenía elegida: pierde el nombre.
  update public.sesiones_dispositivo s set personal_declarado_id = null
   where s.personal_declarado_id = persona and s.servicio_id = v_servicio and s.unidad_id = v_unidad
     and not s.nombre_fijo and not s.compartida and s.revocada_en is null;
  get diagnostics v_otras = row_count;

  if v_cerradas + v_piso + v_otras > 0 then
    perform app.registrar_evento_acceso(v_servicio, 'accesos_cerrados_por_persona', persona, null,
      format('%s: %s equipos cerrados, %s del piso bloqueados', v_por, v_cerradas + v_otras, v_piso),
      auth.uid());
  end if;
  return v_cerradas + v_piso + v_otras;
end $$;

-- ── 9. Contrato v2 ────────────────────────────────────────────────────────────────────────────
create or replace function app.contexto_acceso()
returns table (personal_id uuid, nombre text, unidad_id uuid, grupo text, servicio_id uuid,
               servicio_anfitrion_id uuid, servicio_origen_nombre text, via text, es_moderador boolean)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s public.sesiones_dispositivo := app.sesion();
  j public.personal;
  m public.personal;
  v_anfitrion uuid;
begin
  if s.id is not null then
    v_anfitrion := app.anfitrion_de(s.unidad_id);
    if s.ambito = 'colegiada' then
      -- La colegiada: sin servicio de Piso; su anfitrión y su servicio de origen.
      return query
        select p.id, p.nombre_completo, s.unidad_id, p.tipo::text, null::uuid,
               v_anfitrion, c.servicio_origen_nombre, 'sesion'::text, false
          from public.personal p
          join public.colegiada_miembros c on c.personal_id = p.id and c.servicio_id = p.servicio_id
                                           and c.unidad_id = p.unidad_id
         where p.id = s.personal_declarado_id and p.servicio_id = s.servicio_id
           and p.unidad_id = s.unidad_id and p.activo
           and p.tipo in ('colegiada_medico', 'colegiada_asistente')
           and s.servicio_id = v_anfitrion;
      return;
    end if;
    -- Sesión de dispositivo vigente (su equipo o la computadora del piso con su nombre): la
    -- persona que la usa, de ESE servicio. Solo médico de base y residente (un jefe nunca obtiene
    -- su papel desde un dispositivo).
    return query
      select p.id, p.nombre_completo, s.unidad_id, p.tipo::text, s.servicio_id,
             case when s.servicio_id = v_anfitrion then v_anfitrion end, null::text, 'sesion'::text, false
        from public.personal p
       where p.id = s.personal_declarado_id and p.servicio_id = s.servicio_id
         and p.unidad_id = s.unidad_id and p.activo
         and p.tipo in ('medico_base', 'residente');
    return;
  end if;
  j := app.jefe();
  m := app.moderador();
  if j.id is not null then
    v_anfitrion := app.anfitrion_de(j.unidad_id);
    return query
      select j.id, j.nombre_completo, j.unidad_id,
             case when j.tipo = 'jefe' then 'jefe' else 'suplente' end, j.servicio_id,
             case when j.servicio_id = v_anfitrion or m.id is not null then v_anfitrion end,
             null::text, 'cuenta'::text, m.id is not null;
    return;
  end if;
  if m.id is not null then
    v_anfitrion := app.anfitrion_de(m.unidad_id);
    return query
      select m.id, m.nombre_completo, m.unidad_id, 'moderador'::text, null::uuid, v_anfitrion,
             (select sv.nombre from public.servicios sv
               where sv.id = m.servicio_id and sv.unidad_id = m.unidad_id and sv.id <> v_anfitrion),
             'cuenta'::text, true;
  end if;
end $$;

create or replace function app.unidad_de_acceso() returns uuid
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid;
begin
  -- El contexto tiene a lo más una fila (una sesión o una cuenta).
  select c.unidad_id into v_unidad from app.contexto_acceso() c;
  return v_unidad;
end $$;

create or replace function app.servicio_colegiada() returns uuid
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_grupo text;
  v_moderador boolean;
  v_anfitrion uuid;
begin
  select c.grupo, c.es_moderador, c.servicio_anfitrion_id into v_grupo, v_moderador, v_anfitrion
    from app.contexto_acceso() c;
  if v_grupo in ('colegiada_medico', 'colegiada_asistente') or v_moderador then
    return v_anfitrion;
  end if;
  return null;
end $$;

create or replace function app.es_moderador() returns boolean
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  return auth.uid() is not null and (app.moderador()).id is not null;
end $$;

-- Cambia la forma del resultado del stub de 0800 (codigo → vence_en): se reemplaza.
drop function app.fn_alta_colegiada_en_bloque(jsonb);
create function app.fn_alta_colegiada_en_bloque(p_personas jsonb)
returns table (referencia uuid, personal_id uuid, vence_en timestamptz, ya_existia boolean)
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.personal := app.exigir_moderador();
  v_unidad uuid := m.unidad_id;
  v_anfitrion uuid := app.anfitrion_de(m.unidad_id);
  v_n integer;
  e jsonb;
  v_refs uuid[] := '{}';
  v_nombres text[] := '{}';
  v_grupos text[] := '{}';
  v_origenes text[] := '{}';
  v_huellas bytea[] := '{}';
  p public.personal;
  v_existente uuid;
begin
  if p_personas is null or jsonb_typeof(p_personas) <> 'array' then
    raise exception 'Se espera un arreglo de personas' using errcode = '22023';
  end if;
  v_n := jsonb_array_length(p_personas);
  if v_n not between 1 and 200 then
    raise exception 'Entre 1 y 200 personas' using errcode = '22023';
  end if;
  -- Todo se valida antes de crear a nadie.
  for i in 0 .. v_n - 1 loop
    e := p_personas -> i;
    if jsonb_typeof(e) <> 'object'
       or coalesce(e ->> 'referencia', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       or coalesce(e ->> 'grupo', '') not in ('colegiada_medico', 'colegiada_asistente')
       or coalesce(e ->> 'huella', '') !~ '^[0-9a-f]{64}$'
       or length(btrim(regexp_replace(coalesce(e ->> 'nombre', ''), '\s+', ' ', 'g'))) not between 3 and 200
       or length(btrim(coalesce(e ->> 'servicio_origen_nombre', ''))) > 120 then
      raise exception 'Persona % con datos inválidos', i + 1 using errcode = '22023';
    end if;
    v_refs := v_refs || (e ->> 'referencia')::uuid;
    v_nombres := v_nombres || btrim(regexp_replace(e ->> 'nombre', '\s+', ' ', 'g'));
    v_grupos := v_grupos || (e ->> 'grupo');
    v_origenes := v_origenes
      || nullif(btrim(regexp_replace(coalesce(e ->> 'servicio_origen_nombre', ''), '\s+', ' ', 'g')), '');
    v_huellas := v_huellas || decode(e ->> 'huella', 'hex');
  end loop;
  if (select count(distinct x) from unnest(v_refs) x) <> v_n then
    raise exception 'Hay referencias repetidas en la lista' using errcode = '22023';
  end if;
  -- Dos altas en bloque de la misma colegiada a la vez se forman en fila.
  perform pg_advisory_xact_lock(hashtextextended('alta_colegiada:' || v_anfitrion::text, 0));

  for i in 1 .. v_n loop
    referencia := v_refs[i];
    v_existente := null;
    select c.personal_id into v_existente from public.colegiada_miembros c
     where c.servicio_id = v_anfitrion and c.unidad_id = v_unidad and c.referencia_externa = v_refs[i]::text;
    if v_existente is not null then
      personal_id := v_existente;
      vence_en := null;
      ya_existia := true;
      return next;
      continue;
    end if;
    insert into public.personal (unidad_id, servicio_id, tipo, nombre_completo)
    values (v_unidad, v_anfitrion, v_grupos[i]::public.tipo_personal, v_nombres[i])
    returning * into p;
    insert into public.colegiada_miembros
      (personal_id, unidad_id, servicio_id, tipo, servicio_origen_nombre, referencia_externa, creado_por)
    values (p.id, v_unidad, v_anfitrion, p.tipo, v_origenes[i], v_refs[i]::text, m.id);
    personal_id := p.id;
    vence_en := app.guardar_codigo(p, 'alta', v_huellas[i], m.id);
    ya_existia := false;
    perform app.registrar_evento_acceso(v_anfitrion, 'colegiada_alta', p.id, null, v_grupos[i], auth.uid());
    perform app.registrar_evento_acceso(v_anfitrion, 'codigo_alta_creado', p.id, null, 'Alta de la colegiada',
                                        auth.uid());
    return next;
  end loop;
end $$;

create or replace function app.fn_cambiar_datos_colegiada(p_persona uuid, p_nombre text, p_grupo text,
                                                          p_servicio_origen_nombre text)
returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.personal := app.exigir_moderador();
  p public.personal := app.persona_de_la_colegiada(p_persona, m.unidad_id);
  v_nombre text := btrim(regexp_replace(p_nombre, '\s+', ' ', 'g'));
  v_origen text := btrim(regexp_replace(p_servicio_origen_nombre, '\s+', ' ', 'g'));
begin
  if p.id is null then
    raise exception 'Persona no disponible en tu colegiada' using errcode = '42501';
  end if;
  if (v_nombre is not null and length(v_nombre) not between 3 and 200)
     or (p_grupo is not null and p_grupo not in ('colegiada_medico', 'colegiada_asistente'))
     or length(v_origen) > 120 then
    raise exception 'Datos inválidos' using errcode = '22023';
  end if;
  update public.personal x
     set nombre_completo = coalesce(v_nombre, x.nombre_completo),
         tipo = coalesce(p_grupo::public.tipo_personal, x.tipo)
   where x.id = p.id
     and (x.nombre_completo is distinct from coalesce(v_nombre, x.nombre_completo)
          or x.tipo is distinct from coalesce(p_grupo::public.tipo_personal, x.tipo));
  update public.colegiada_miembros c
     set servicio_origen_nombre = case when p_servicio_origen_nombre is null then c.servicio_origen_nombre
                                       else nullif(v_origen, '') end,
         actualizado_en = now()
   where c.personal_id = p.id and c.servicio_id = p.servicio_id and c.unidad_id = p.unidad_id;
  perform app.registrar_evento_acceso(p.servicio_id, 'colegiada_cambio', p.id, null,
    concat_ws(' · ', case when v_nombre is not null then 'nombre' end, p_grupo,
              case when p_servicio_origen_nombre is not null then 'servicio de origen' end),
    auth.uid());
end $$;

create or replace function app.fn_baja_colegiada(p_persona uuid)
returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.personal := app.exigir_moderador();
  p public.personal;
begin
  -- También a quien ya está de baja (idempotente): por eso no usa persona_de_la_colegiada.
  select x.* into p
    from public.personal x
    join public.colegiada_miembros c on c.personal_id = x.id and c.servicio_id = x.servicio_id
                                     and c.unidad_id = x.unidad_id
   where x.id = p_persona and x.unidad_id = m.unidad_id and c.servicio_id = app.anfitrion_de(m.unidad_id)
     for no key update of x;
  if p.id is null then
    raise exception 'Persona no disponible en tu colegiada' using errcode = '42501';
  end if;
  if not p.activo then
    return;
  end if;
  -- La baja (disparador baja_cierra_accesos) cierra sus equipos y apaga sus passkeys.
  update public.personal set activo = false where id = p.id;
  update privado.codigos_acceso c set anulado_en = now()
   where c.personal_id = p.id and c.servicio_id = p.servicio_id and c.usado_en is null and c.anulado_en is null;
  perform app.registrar_evento_acceso(p.servicio_id, 'colegiada_baja', p.id, null, null, auth.uid());
end $$;

-- ── 10. Moderación ────────────────────────────────────────────────────────────────────────────
create or replace function app.fn_estrenar_colegiada()
returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  j public.personal := app.jefe();
  v_actual uuid;
begin
  if v_servicio is null or j.id is null or j.tipo <> 'jefe' or j.servicio_id <> v_servicio then
    raise exception 'Solo el jefe titular del servicio' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('colegiada_anfitrion:' || j.unidad_id::text, 0));
  select a.servicio_id into v_actual from privado.colegiada_anfitrion a where a.unidad_id = j.unidad_id;
  if v_actual = v_servicio then
    return v_servicio;
  end if;
  if v_actual is not null then
    raise exception 'Este hospital ya tiene colegiada en otro servicio' using errcode = '23505';
  end if;
  insert into privado.colegiada_anfitrion (unidad_id, servicio_id, creado_por)
  values (j.unidad_id, v_servicio, j.id);
  perform app.registrar_evento_acceso(v_servicio, 'colegiada_estrenada', j.id, null, null, auth.uid());
  return v_servicio;
end $$;

create or replace function app.fn_nombrar_moderador(p_persona uuid, p_servicio uuid)
returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.personal := app.exigir_moderador();
  v_anfitrion uuid := app.anfitrion_de(m.unidad_id);
  p public.personal;
  v_id uuid;
begin
  select x.* into p from public.personal x
   where x.id = p_persona and x.servicio_id = p_servicio and x.unidad_id = m.unidad_id and x.activo
     and x.tipo in ('jefe', 'medico_base', 'moderador')
     and exists (select from public.servicios sv where sv.id = x.servicio_id and sv.activo)
     for no key update of x;
  if p.id is null then
    raise exception 'Persona no disponible en este hospital' using errcode = '42501';
  end if;
  select k.id into v_id from public.moderadores_colegiada k
   where k.servicio_id = v_anfitrion and k.personal_id = p.id and k.anulado_en is null;
  if v_id is not null then
    return v_id;
  end if;
  insert into public.moderadores_colegiada (unidad_id, servicio_id, personal_id, personal_servicio_id, nombrado_por)
  values (m.unidad_id, v_anfitrion, p.id, p.servicio_id, m.id)
  returning id into v_id;
  perform app.registrar_evento_acceso(v_anfitrion, 'moderador_nombrado', p.id, null,
                                      format('Por %s', m.nombre_completo), auth.uid());
  return v_id;
end $$;

create or replace function app.fn_quitar_moderador(p_id uuid)
returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.personal := app.exigir_moderador();
  v_anfitrion uuid := app.anfitrion_de(m.unidad_id);
  v_persona uuid;
begin
  update public.moderadores_colegiada k set anulado_en = now(), anulado_por = m.id
   where k.id = p_id and k.servicio_id = v_anfitrion and k.unidad_id = m.unidad_id and k.anulado_en is null
  returning k.personal_id into v_persona;
  if v_persona is null then
    raise exception 'Moderador no encontrado en tu colegiada' using errcode = '42501';
  end if;
  perform app.registrar_evento_acceso(v_anfitrion, 'moderador_quitado', v_persona, null,
                                      format('Por %s', m.nombre_completo), auth.uid());
end $$;

create or replace function app.fn_alta_moderador(p_nombre text)
returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.personal := app.exigir_moderador();
  v_anfitrion uuid := app.anfitrion_de(m.unidad_id);
  v_nombre text := btrim(regexp_replace(coalesce(p_nombre, ''), '\s+', ' ', 'g'));
  v_id uuid;
begin
  if length(v_nombre) not between 3 and 200 then
    raise exception 'El nombre lleva de 3 a 200 letras' using errcode = '22023';
  end if;
  insert into public.personal (unidad_id, servicio_id, tipo, nombre_completo)
  values (m.unidad_id, v_anfitrion, 'moderador', v_nombre)
  returning id into v_id;
  insert into public.moderadores_colegiada (unidad_id, servicio_id, personal_id, personal_servicio_id, nombrado_por)
  values (m.unidad_id, v_anfitrion, v_id, v_anfitrion, m.id);
  perform app.registrar_evento_acceso(v_anfitrion, 'moderador_nombrado', v_id, null,
                                      format('Alta por %s', m.nombre_completo), auth.uid());
  return v_id;
end $$;

create or replace function app.personas_de_la_colegiada()
returns table (personal_id uuid, nombre text, grupo text, servicio_origen_nombre text, referencia uuid,
               activo boolean, estado text, tiene_pin boolean, codigo_tipo text,
               codigo_vence_en timestamptz, ultimo_ingreso timestamptz, equipos integer)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.personal := app.exigir_moderador();
  v_anfitrion uuid := app.anfitrion_de(m.unidad_id);
begin
  return query
    with datos as (
      select p.id, p.nombre_completo, p.tipo::text as tipo, c.servicio_origen_nombre as origen,
             c.referencia_externa as ref, p.activo as act,
             k.hash is not null and k.version = 2 as con_v2,
             k.apagado_en is not null as apagado,
             cv.tipo as c_tipo, cv.vence_en as c_vence,
             (select a.vence_en < now() from privado.codigos_acceso a
               where a.personal_id = p.id and a.servicio_id = v_anfitrion and a.tipo = 'alta'
                 and a.anulado_en is null and a.usado_en is null
               order by a.creado_en desc limit 1) as alta_vencida,
             (select max(greatest(s.ultimo_uso_en, s.creado_en, act.actividad_en, act.desbloqueada_en))
                from public.sesiones_dispositivo s
                left join privado.actividad_sesiones act on act.sesion_id = s.id
               where s.personal_declarado_id = p.id and s.servicio_id = v_anfitrion and s.nombre_fijo) as uso,
             (select count(*)::integer from public.sesiones_dispositivo s
               where s.personal_declarado_id = p.id and s.servicio_id = v_anfitrion and s.nombre_fijo
                 and s.recordado and s.revocada_en is null and app.estado_de_sesion(s) <> 'cerrada') as n_equipos
        from public.colegiada_miembros c
        join public.personal p on p.id = c.personal_id and p.servicio_id = c.servicio_id
                               and p.unidad_id = c.unidad_id
        left join privado.pines k on k.personal_id = p.id
        left join lateral (
          select a.tipo, a.vence_en from privado.codigos_acceso a
           where a.personal_id = p.id and a.servicio_id = v_anfitrion
             and a.usado_en is null and a.anulado_en is null and a.vence_en > now()
           order by a.creado_en desc limit 1) cv on true
       where c.servicio_id = v_anfitrion and c.unidad_id = m.unidad_id
    )
    select d.id, d.nombre_completo, d.tipo, d.origen,
           case when d.ref ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then d.ref::uuid end,
           d.act,
           case when not d.act then 'baja'
                when coalesce(d.con_v2, false) and d.apagado then 'pin_apagado'
                when not coalesce(d.con_v2, false) and coalesce(d.alta_vencida, false) then 'codigo_vencido'
                when not coalesce(d.con_v2, false) then 'falta_pin'
                else 'activo' end,
           coalesce(d.con_v2, false) and not coalesce(d.apagado, false),
           d.c_tipo, d.c_vence, d.uso, d.n_equipos
      from datos d
     order by d.act desc, d.nombre_completo, d.id;
end $$;

create or replace function app.moderadores_de_la_colegiada()
returns table (id uuid, personal_id uuid, nombre text, servicio_nombre text, desde timestamptz,
               de_fabrica boolean)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.personal := app.exigir_moderador();
  v_anfitrion uuid := app.anfitrion_de(m.unidad_id);
begin
  return query
    select null::uuid, p.id, p.nombre_completo, sv.nombre, null::timestamptz, true
      from public.personal p join public.servicios sv on sv.id = p.servicio_id
     where p.servicio_id = v_anfitrion and p.unidad_id = m.unidad_id and p.tipo = 'jefe' and p.activo
    union all
    select k.id, p.id, p.nombre_completo, sv.nombre, k.desde, false
      from public.moderadores_colegiada k
      join public.personal p on p.id = k.personal_id and p.servicio_id = k.personal_servicio_id
      join public.servicios sv on sv.id = p.servicio_id
     where k.servicio_id = v_anfitrion and k.unidad_id = m.unidad_id and k.anulado_en is null and p.activo
     order by 6 desc, 3, 2;
end $$;

-- El servidor pregunta antes de crear una instalación de cuenta (src/lib/servidor/jefatura.ts).
create or replace function app.fn_puede_instalar_cuenta(persona uuid)
returns boolean
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.personal := app.moderador();
begin
  if coalesce(app.fn_puede_instalar_suplente(persona), false) then
    return true;
  end if;
  return m.id is not null
     and exists (select from public.personal p
                   join public.moderadores_colegiada k on k.personal_id = p.id and k.personal_servicio_id = p.servicio_id
                  where p.id = persona and p.activo and p.tipo = 'moderador' and p.unidad_id = m.unidad_id
                    and p.servicio_id = app.anfitrion_de(m.unidad_id)
                    and k.servicio_id = p.servicio_id and k.anulado_en is null);
end $$;

-- Parte de la vigente (0082 y siguientes) con `grupo`: 'jefe' (titular), 'suplente' (suplencia
-- vigente), 'moderador' (sin jefatura, con membresía vigente o tipo moderador) o el tipo de la
-- persona. Cambia la forma del resultado: se reemplaza.
drop function app.fn_estado_cuenta();
create function app.fn_estado_cuenta()
returns table (personal_id uuid, nombre text, titular boolean, suplencia_vigente boolean,
               requiere_segundo_factor boolean, tiene_passkey boolean, verificada boolean, grupo text)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  return query
    with c as (
      select p.*,
             exists (select from public.suplencias_jefatura s
                      where s.personal_id = p.id and s.anulado_en is null
                        and app.fecha_local(now(), (select u.zona_horaria from public.unidades u
                                                     where u.id = p.unidad_id))
                            between s.desde and s.hasta) as suplencia,
             exists (select from public.moderadores_colegiada k
                      where k.personal_id = p.id and k.personal_servicio_id = p.servicio_id
                        and k.unidad_id = p.unidad_id and k.anulado_en is null
                        and k.servicio_id = app.anfitrion_de(p.unidad_id)) as membresia
        from public.personal p
       where p.auth_user_id = auth.uid() and p.activo
    )
    select c.id, c.nombre_completo, c.tipo = 'jefe', c.suplencia,
           c.requiere_segundo_factor,
           exists (select from privado.credenciales_webauthn w
                    where w.auth_user_id = auth.uid() and w.revocada_en is null),
           exists (select from privado.segundo_factor_sesiones v
                    where v.user_id = auth.uid() and v.sesion_auth = app.sesion_auth_id()
                      and v.verificado_en > now() - interval '12 hours'
                      and v.confirmado_en > now() - interval '7 days'),
           case when c.tipo = 'jefe' then 'jefe'
                when c.suplencia then 'suplente'
                when c.membresia or c.tipo = 'moderador' then 'moderador'
                else c.tipo::text end
      from c;
end $$;

-- ── 11. Más Piso que no toca a la colegiada ───────────────────────────────────────────────────
-- Jefatura › Dispositivos: las sesiones de la colegiada no se ven ni se revocan desde Piso (las
-- gobierna el moderador: app.fn_cerrar_equipos_de y app.fn_baja_colegiada).
drop policy sesiones_leer_jefe on public.sesiones_dispositivo;
create policy sesiones_leer_jefe on public.sesiones_dispositivo for select to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.es_jefe()) and ambito <> 'colegiada');
drop policy sesiones_revocar_jefe on public.sesiones_dispositivo;
create policy sesiones_revocar_jefe on public.sesiones_dispositivo for update to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.es_jefe()) and ambito <> 'colegiada')
  with check (servicio_id = (select app.servicio_id()) and ambito <> 'colegiada');

-- Avisos del servicio anfitrión: el jefe no ve (ni marca) los de la colegiada (los dirigidos a una
-- persona de la colegiada o sobre ella). La persona los lee con app.avisos_de_la_colegiada().
drop policy notificaciones_leer_jefe on public.notificaciones;
create policy notificaciones_leer_jefe on public.notificaciones for select to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.es_jefe())
         and not exists (select from public.colegiada_miembros c
                          where c.personal_id = notificaciones.destinatario_id
                             or (notificaciones.recurso_tipo = 'personal' and c.personal_id = notificaciones.recurso_id)));
drop policy notificaciones_marcar_jefe on public.notificaciones;
create policy notificaciones_marcar_jefe on public.notificaciones for update to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.es_jefe())
         and not exists (select from public.colegiada_miembros c
                          where c.personal_id = notificaciones.destinatario_id
                             or (notificaciones.recurso_tipo = 'personal' and c.personal_id = notificaciones.recurso_id)))
  with check (servicio_id = (select app.servicio_id()));

-- Los avisos propios de la persona de la colegiada («Entraste desde un equipo nuevo», «El moderador
-- te dio un código…»): solo los suyos, de su sesión de ámbito 'colegiada'. Los 50 más recientes sin
-- resolver.
create or replace function app.avisos_de_la_colegiada()
returns table (id uuid, tipo text, severidad text, titulo text, cuerpo text, recurso_tipo text,
               recurso_id uuid, creado_en timestamptz, leida_en timestamptz)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s public.sesiones_dispositivo := app.sesion();
begin
  if s.id is null or s.ambito <> 'colegiada' then
    raise exception 'Solo desde la sesión de la colegiada' using errcode = '42501';
  end if;
  return query
    select n.id, n.tipo, n.severidad::text, n.titulo, n.cuerpo, n.recurso_tipo, n.recurso_id, n.creado_en, n.leida_en
      from public.notificaciones n
     where n.servicio_id = s.servicio_id and n.unidad_id = s.unidad_id
       and n.destinatario_id = s.personal_declarado_id and n.resuelta_en is null
     order by n.creado_en desc, n.id
     limit 50;
end $$;

create or replace function app.fn_marcar_aviso_colegiada(p_aviso uuid)
returns boolean
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s public.sesiones_dispositivo := app.sesion();
  n integer;
begin
  if s.id is null or s.ambito <> 'colegiada' then
    raise exception 'Solo desde la sesión de la colegiada' using errcode = '42501';
  end if;
  update public.notificaciones x set leida_en = now()
   where x.id = p_aviso and x.servicio_id = s.servicio_id and x.unidad_id = s.unidad_id
     and x.destinatario_id = s.personal_declarado_id and x.leida_en is null;
  get diagnostics n = row_count;
  return n > 0;
end $$;

-- Parte de 0802: el PIN de la colegiada no lo toca el jefe ni el suplente del anfitrión (el
-- moderador le da un código de 10 minutos y ella crea otro, lo que limpia fallos y pausas).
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
      join public.personal p on p.id = f.personal_id and p.tipo in ('jefe', 'medico_base', 'residente')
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
                     where p.id = persona and p.servicio_id = v_servicio and p.unidad_id = v_unidad
                       and p.tipo in ('jefe', 'medico_base', 'residente')) then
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
                     where p.id = persona and p.servicio_id = v_servicio and p.unidad_id = v_unidad
                       and p.tipo in ('jefe', 'medico_base', 'residente')) then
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

-- Retirada desde 0802 (sin grants): igual se cierra a la colegiada (su filtro era «todos menos el
-- jefe»).
create or replace function app.personal_para_piso()
returns table (id uuid, nombre_completo text, tipo public.tipo_personal, detalle text)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s public.sesiones_dispositivo;
begin
  select * into s from public.sesiones_dispositivo x where x.id = auth.uid() and x.revocada_en is null;
  if s.id is null or not s.compartida or app.estado_de_sesion(s) = 'cerrada' then
    return;
  end if;
  return query
    select p.id, p.nombre_completo, p.tipo, app.detalle_persona(p.id)
      from public.personal p
     where p.servicio_id = s.servicio_id and p.activo and p.tipo in ('medico_base', 'residente')
       and (app.fin_de_acceso(p.id) is null or app.fin_de_acceso(p.id) >= app.hoy_del_servicio(s.servicio_id))
     order by p.nombre_completo;
end $$;

-- ── Ejecución (misma lista en 999) ────────────────────────────────────────────────────────────
revoke all on function app.avisos_de_la_colegiada() from public, anon, authenticated, service_role;
revoke all on function app.fn_marcar_aviso_colegiada(uuid) from public, anon, authenticated, service_role;
revoke all on function app.personal_para_piso() from public, anon, authenticated, service_role;
grant execute on function app.avisos_de_la_colegiada() to authenticated;
grant execute on function app.fn_marcar_aviso_colegiada(uuid) to authenticated;
revoke all on function app.anfitrion_de(uuid) from public, anon, authenticated, service_role;
revoke all on function app.moderador() from public, anon, authenticated, service_role;
revoke all on function app.persona_de_entrada(uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function app.persona_de_la_colegiada(uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function app.exigir_moderador() from public, anon, authenticated, service_role;
revoke all on function app.sesion_de_colegiada() from public, anon, authenticated, service_role;
revoke all on function app.fn_alta_colegiada_en_bloque(jsonb) from public, anon, authenticated, service_role;
revoke all on function app.fn_cambiar_datos_colegiada(uuid, text, text, text) from public, anon, authenticated, service_role;
revoke all on function app.fn_baja_colegiada(uuid) from public, anon, authenticated, service_role;
revoke all on function app.fn_estrenar_colegiada() from public, anon, authenticated, service_role;
revoke all on function app.fn_nombrar_moderador(uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function app.fn_quitar_moderador(uuid) from public, anon, authenticated, service_role;
revoke all on function app.fn_alta_moderador(text) from public, anon, authenticated, service_role;
revoke all on function app.personas_de_la_colegiada() from public, anon, authenticated, service_role;
revoke all on function app.moderadores_de_la_colegiada() from public, anon, authenticated, service_role;
revoke all on function app.fn_puede_instalar_cuenta(uuid) from public, anon, authenticated, service_role;
revoke all on function app.fn_estado_cuenta() from public, anon, authenticated, service_role;
grant execute on function app.fn_alta_colegiada_en_bloque(jsonb) to authenticated;
grant execute on function app.fn_cambiar_datos_colegiada(uuid, text, text, text) to authenticated;
grant execute on function app.fn_baja_colegiada(uuid) to authenticated;
grant execute on function app.fn_estrenar_colegiada() to authenticated;
grant execute on function app.fn_nombrar_moderador(uuid, uuid) to authenticated;
grant execute on function app.fn_quitar_moderador(uuid) to authenticated;
grant execute on function app.fn_alta_moderador(text) to authenticated;
grant execute on function app.personas_de_la_colegiada() to authenticated;
grant execute on function app.moderadores_de_la_colegiada() to authenticated;
grant execute on function app.fn_puede_instalar_cuenta(uuid) to authenticated;
grant execute on function app.fn_estado_cuenta() to authenticated;

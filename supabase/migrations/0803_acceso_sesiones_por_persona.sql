-- 0803 · Acceso, sesiones por persona, boletos y entrada con nombre + PIN (plan técnico
-- docs/propuestas/acceso-plan-tecnico.md §1 «Equipos recordados», §2 y §3.1–3.2; especificación
-- docs/especificacion/acceso.md §2 y §5).
--
-- 1. public.sesiones_dispositivo, sesiones por persona además de las de enlace:
--    · enlace_id nulable; origen ('enlace' | 'piso' | 'pin' | 'passkey' | 'codigo'): las de
--      'enlace' y 'piso' cuelgan de un enlace, las otras tres nunca (y siempre son de una persona,
--      nombre_fijo). Las existentes quedan 'enlace' (o 'piso' si son la computadora del piso).
--    · recordado: equipo recordado de su persona (cuenta para el máximo de 2). false = «Entrar
--      solo esta vez»: se cierra 12 h después de abrirse. Las de enlace personal existentes quedan
--      recordadas (son los teléfonos de hoy).
--    · equipo: SHA-256 de la cookie gd_equipo del navegador (32 bytes; lo calcula el servidor).
--    · migrada_en: la sesión de enlace ya pasó al acceso nuevo (lo llena 0808, transición). El
--      disparador revocar_sesiones_de_enlace ya no tumba una sesión migrada.
--    La identidad de una sesión (disparador revocacion_definitiva) incluye ahora el origen.
-- 2. app.estado_de_sesion: para las sesiones «por persona» (origen pin, passkey o código, o de
--    enlace ya migradas):
--    · recordada: 30 días sin entrar → 'requiere_pin' (estado nuevo: no da acceso a nada; solo
--      se abre con el PIN de la persona, nunca con la huella); 180 días → 'cerrada'.
--      Parámetros por servicio: requiere_pin_dias (30) y equipo_cierre_dias (180).
--    · solo esta vez: 'cerrada' a las 12 h de abrirse (parámetro solo_esta_vez_horas).
--    Las sesiones de enlace sin migrar y la computadora del piso siguen como antes (30 días sin
--    entrar, sesion_inactiva_dias). app.mantener_accesos ya cierra toda sesión 'cerrada': no
--    cambia.
-- 3. privado.boletos_acceso: boleto de un solo uso, 60 s, que el servidor canjea por una sesión
--    (app.canjear_boleto). Guarda solo el SHA-256 del boleto. Lo emiten app.entrar_con_pin (aquí),
--    app.entrar_con_passkey (0804) y app.canjear_codigo (0805).
--
-- Funciones (firmas para la tanda 2b; todas security definer):
--
--   app.entrar_con_pin(p_hospital text, p_persona uuid, p_prehash text, p_equipo bytea,
--                      p_navegador text, p_ip inet)
--     → (resultado text, boleto text, pausado_hasta timestamptz)          [solo service_role]
--     La llama src/lib/servidor/privilegiado/entrada.ts tras su propio freno por IP y equipo y tras
--     calcular el prehash con la pimienta. La unidad sale del código del hospital
--     (app.unidad_de_codigo); p_persona es la `ref` de app.buscar_personas; p_equipo, el SHA-256
--     de la cookie gd_equipo (32 bytes). Comprueba con app.comprobar_pin(persona, 'otros', …):
--     solo el PIN de 6 (v2); el de 4 (v1) nunca sirve en un equipo nuevo.
--     resultado:
--       'ok'            boleto de un solo uso (60 s) para app.canjear_boleto.
--       'incorrecto'    nombre o PIN incorrectos. Misma respuesta (y un bcrypt) si la persona no
--                       existe, es de otra unidad, no es médico de base ni residente, no tiene PIN
--                       o el PIN está mal. «Nombre o PIN incorrectos».
--       'pausado'       5 fallos: espera hasta pausado_hasta (10, 20, 40, 60 min).
--       'apagado'       10 fallos desde equipos desconocidos: el PIN se apagó (también a quien no
--                       tenía PIN, para no revelarlo).
--       'terminado'     PIN correcto pero su acceso terminó (baja o fin de rotación). Solo tras un
--                       PIN correcto.
--       'tope_hospital' 200 fallos en 1 h en la unidad: nadie entra con PIN desde un equipo nuevo
--                       hasta pausado_hasta (15 min). No depende de la persona.
--     Errores: 22023 equipo o prehash con formato inválido; 54000 más de 20 intentos en 10 min
--     desde ese equipo en esa unidad.
--
--   app.canjear_boleto(p_boleto text, p_usuario uuid, p_recordar boolean, p_equipo bytea)
--     → public.sesiones_dispositivo                                        [solo service_role]
--     Tras 'ok', el servidor hace signInAnonymously y canjea el boleto con ese usuario anónimo, en
--     la misma petición (el boleto nunca llega al navegador). p_equipo es el SHA-256 de la cookie
--     gd_equipo del navegador que canjea: debe ser el mismo equipo para el que se emitió el boleto
--     (un boleto robado no sirve en otro navegador). La
--     sesión nace desbloqueada, de la persona (nombre_fijo), con el origen del boleto ('pin',
--     'passkey' o 'codigo'), el equipo y el navegador del boleto. Una sesión vigente de la misma
--     persona en el MISMO equipo (misma cookie gd_equipo) se cierra: volver a entrar no gasta un
--     lugar. Máximo 2 equipos recordados por persona (parámetro dispositivos_por_persona): si
--     p_recordar y ya hay 2, la sesión nace recordado = false («solo esta vez»); la app lo lee en
--     la fila devuelta y ofrece cerrar uno (app.fn_cerrar_mi_dispositivo) y luego
--     app.fn_recordar_este_equipo(). Registra entrada_pin | entrada_passkey | codigo_usado y
--     equipo_nuevo, y avisa a la persona («¿No fuiste tú? Cierra ese equipo.», tipo de aviso
--     'equipo_nuevo', recurso la sesión).
--     Errores: 28000 boleto inexistente, usado, vencido, de otro equipo o persona ya sin acceso
--     (misma respuesta); 22023 el usuario no es anónimo.
--
--   app.fn_recordar_este_equipo() → boolean                                [authenticated]
--     Desde una sesión «solo esta vez» vigente: la vuelve recordada si hay lugar (true); si ya hay
--     2 recordados, false. Una sesión ya recordada: true.
--
-- Sesiones en 'requiere_pin': app.fn_estado_sesion la reporta así (estado); se abre con
-- app.fn_desbloquear_con_pin (clase 'propio'), que ahora acepta el PIN en toda sesión por persona
-- aunque tenga huella registrada (respaldo «Usar mi PIN»). La huella no la abre (0804).

-- ── 1. Columnas de sesiones_dispositivo ────────────────────────────────────────
alter table public.sesiones_dispositivo
  alter column enlace_id drop not null,
  add column origen text not null default 'enlace'
    check (origen in ('enlace', 'piso', 'pin', 'passkey', 'codigo')),
  add column recordado boolean not null default false,
  add column equipo bytea check (equipo is null or octet_length(equipo) = 32),
  add column migrada_en timestamptz;

update public.sesiones_dispositivo set origen = 'piso' where compartida and origen <> 'piso';
update public.sesiones_dispositivo set recordado = true where nombre_fijo and not recordado;

alter table public.sesiones_dispositivo
  add constraint sesiones_origen_enlace check ((origen in ('enlace', 'piso')) = (enlace_id is not null)),
  add constraint sesiones_origen_persona check (origen in ('enlace', 'piso') or (nombre_fijo and not compartida)),
  add constraint sesiones_recordado_persona check (not recordado or nombre_fijo);

-- Para contar los equipos de una persona (máximo 2) y cerrar el del mismo navegador.
create index sesiones_dispositivo_persona on public.sesiones_dispositivo (personal_declarado_id)
  where revocada_en is null and nombre_fijo;

-- La identidad de una sesión no cambia (0004), ahora con su origen.
create or replace function app.revocacion_definitiva()
returns trigger
language plpgsql as $$
begin
  if old.revocada_en is not null and new.revocada_en is distinct from old.revocada_en then
    raise exception 'Una sesión revocada no puede reactivarse' using errcode = 'P0001';
  end if;
  if old.revocada_en is null and new.revocada_en is not null then
    new.revocada_en := now();
  end if;
  if (new.id, new.servicio_id, new.unidad_id, new.ambito, new.enlace_id, new.origen, new.equipo)
     is distinct from (old.id, old.servicio_id, old.unidad_id, old.ambito, old.enlace_id, old.origen, old.equipo) then
    raise exception 'La identidad de una sesión no puede cambiar' using errcode = 'P0001';
  end if;
  return new;
end $$;

-- Revocar un enlace ya no tumba las sesiones que pasaron al acceso nuevo (migrada_en, 0808).
create or replace function app.revocar_sesiones_de_enlace()
returns trigger
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
begin
  update public.sesiones_dispositivo
     set revocada_en = now()
   where enlace_id = new.id and revocada_en is null and migrada_en is null;
  return null;
end $$;

-- El canje del enlace (0801) marca el origen y recuerda el teléfono de la persona.
create or replace function app.canjear_enlace(
  token text, usuario uuid, navegador text, ip inet, reemplaza uuid default null
) returns public.sesiones_dispositivo
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  enlace privado.enlaces_acceso;
  sesion public.sesiones_dispositivo;
  persona public.personal;
  v_max integer;
  v_vigentes integer;
begin
  select e.* into enlace
    from privado.enlaces_acceso e
    join public.servicios s on s.id = e.servicio_id and s.activo
   where e.token_hash = pg_catalog.sha256(convert_to(coalesce(token, ''), 'UTF8'))
     and e.revocado_en is null
  -- Candado exclusivo del enlace: canjes simultáneos del mismo enlace se forman en fila (el
  -- máximo de dispositivos no se rebasa); regeneración, revocación y baja esperan a que termine.
     for no key update of e;
  if enlace.personal_id is not null then
    select * into persona from public.personal p where p.id = enlace.personal_id;
  end if;
  if enlace.id is null or enlace.agotado_en is not null
     or (enlace.personal_id is not null and (
           not persona.activo
           or (app.fin_de_acceso(persona.id) is not null
               and app.fin_de_acceso(persona.id) < app.hoy_del_servicio(enlace.servicio_id))
           or enlace.creado_en < now() - app.caducidad_enlace(enlace.servicio_id))) then
    raise exception 'Enlace no válido' using errcode = '28000';
  end if;

  if not exists (select from auth.users u where u.id = usuario and u.is_anonymous) then
    raise exception 'El usuario de la sesión debe ser anónimo' using errcode = '22023';
  end if;

  -- El mismo dispositivo que vuelve a abrir su enlace: la sesión anterior no cuenta.
  if reemplaza is not null then
    update public.sesiones_dispositivo
       set revocada_en = now()
     where id = reemplaza and enlace_id = enlace.id and revocada_en is null;
  end if;

  insert into public.sesiones_dispositivo
    (id, servicio_id, unidad_id, ambito, enlace_id, navegador, ip, personal_declarado_id,
     nombre_fijo, compartida, origen, recordado)
  values
    (usuario, enlace.servicio_id, enlace.unidad_id, enlace.ambito, enlace.id,
     left(navegador, 512), ip, enlace.personal_id, enlace.personal_id is not null, enlace.para_piso,
     case when enlace.para_piso then 'piso' else 'enlace' end, enlace.personal_id is not null)
  returning * into sesion;

  if enlace.personal_id is not null then
    v_max := app.parametro_acceso(enlace.servicio_id, 'dispositivos_por_persona', 2);
    select count(*) into v_vigentes from public.sesiones_dispositivo x
     where x.enlace_id = enlace.id and x.revocada_en is null;
    if v_vigentes >= v_max then
      update privado.enlaces_acceso set agotado_en = now() where id = enlace.id;
      perform app.registrar_evento_acceso(enlace.servicio_id, 'enlace_agotado', persona.id, sesion.id);
    end if;
    if reemplaza is null then
      perform app.registrar_evento_acceso(enlace.servicio_id, 'dispositivo_nuevo', persona.id, sesion.id,
                                          left(navegador, 200));
      perform app.fn_notificar(enlace.servicio_id, 'dispositivo_nuevo', 'atencion',
        format('%s registró un dispositivo nuevo', persona.nombre_completo),
        'dispositivo_nuevo:' || sesion.id::text,
        format('Dispositivo %s de %s.', v_vigentes, v_max), null, 'sesion_dispositivo', sesion.id);
      perform app.fn_notificar(enlace.servicio_id, 'dispositivo_nuevo', 'atencion',
        'Se registró un dispositivo nuevo con tu enlace',
        'dispositivo_nuevo_persona:' || sesion.id::text,
        '¿No fuiste tú? Cierra ese dispositivo.', persona.id, 'sesion_dispositivo', sesion.id);
    end if;
  end if;

  return sesion;
end $$;

-- ── 2. Estado de una sesión ────────────────────────────────────────────────────
-- 'vigente' | 'bloqueada' | 'requiere_pin' | 'cerrada' (parte de 0801).
create or replace function app.estado_de_sesion(s public.sesiones_dispositivo)
returns text
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  a privado.actividad_sesiones;
  ultima timestamptz;
  hasta date;
  -- Equipo de una persona del acceso nuevo (no un enlace sin migrar ni la computadora del piso).
  v_por_persona boolean := s.nombre_fijo and (s.origen in ('pin', 'passkey', 'codigo') or s.migrada_en is not null);
begin
  if s.id is null or s.revocada_en is not null then
    return 'cerrada';
  end if;
  select * into a from privado.actividad_sesiones x where x.sesion_id = s.id;
  ultima := greatest(s.ultimo_uso_en, s.creado_en, a.actividad_en, a.desbloqueada_en);
  if v_por_persona and s.recordado then
    if ultima < now() - make_interval(days => app.parametro_acceso(s.servicio_id, 'equipo_cierre_dias', 180)) then
      return 'cerrada';
    end if;
  elsif ultima < now() - make_interval(days => app.parametro_acceso(s.servicio_id, 'sesion_inactiva_dias', 30)) then
    return 'cerrada';
  end if;
  if s.nombre_fijo then
    select app.fin_de_acceso(p.id) into hasta from public.personal p where p.id = s.personal_declarado_id;
    if hasta is not null then
      if hasta < app.hoy_del_servicio(s.servicio_id) then
        return 'cerrada';
      end if;
    end if;
    if v_por_persona and not s.recordado
       and s.creado_en < now() - make_interval(hours => app.parametro_acceso(s.servicio_id, 'solo_esta_vez_horas', 12)) then
      return 'cerrada';
    end if;
    if v_por_persona and s.recordado
       and ultima < now() - make_interval(days => app.parametro_acceso(s.servicio_id, 'requiere_pin_dias', 30)) then
      return 'requiere_pin';
    end if;
    if a.bloqueada_en is not null and a.bloqueada_en >= coalesce(a.desbloqueada_en, '-infinity') then
      return 'bloqueada';
    end if;
    if ultima < now() - make_interval(mins => app.parametro_acceso(s.servicio_id, 'bloqueo_personal_min', 15)) then
      return 'bloqueada';
    end if;
  elsif s.compartida then
    if s.personal_declarado_id is null or a.desbloqueada_en is null
       or (a.bloqueada_en is not null and a.bloqueada_en >= a.desbloqueada_en) then
      return 'bloqueada';
    end if;
    if greatest(a.actividad_en, a.desbloqueada_en)
       < now() - make_interval(mins => app.parametro_acceso(s.servicio_id, 'bloqueo_piso_min', 3)) then
      return 'bloqueada';
    end if;
    select app.fin_de_acceso(p.id) into hasta from public.personal p where p.id = s.personal_declarado_id;
    if hasta is not null then
      if hasta < app.hoy_del_servicio(s.servicio_id) then
        return 'bloqueada';
      end if;
    end if;
  end if;
  return 'vigente';
end $$;

-- «Usar mi PIN» en el propio teléfono (parte de 0802): en una sesión por persona el PIN siempre
-- sirve de respaldo, aunque el equipo tenga huella registrada, y es lo único que abre una sesión
-- en 'requiere_pin'. Las sesiones de enlace sin migrar con huella siguen sin PIN (como hoy).
create or replace function app.fn_desbloquear_con_pin(prehash text default null, pin_v1 text default null,
                                                      out resultado text, out pausado_hasta timestamptz)
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s public.sesiones_dispositivo;
begin
  select * into s from public.sesiones_dispositivo x where x.id = auth.uid() and x.revocada_en is null;
  if s.id is null or not s.nombre_fijo or app.estado_de_sesion(s) = 'cerrada' then
    raise exception 'Sin sesión de dispositivo personal' using errcode = '42501';
  end if;
  if not (s.origen in ('pin', 'passkey', 'codigo') or s.migrada_en is not null)
     and exists (select from privado.credenciales_webauthn c where c.sesion_id = s.id and c.revocada_en is null) then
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

-- ── 3. Boletos ─────────────────────────────────────────────────────────────────
create table privado.boletos_acceso (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null,
  personal_id uuid not null,
  origen text not null check (origen in ('pin', 'passkey', 'codigo')),
  -- SHA-256 del boleto (el boleto en claro solo lo ve el servidor, una vez).
  huella bytea not null check (octet_length(huella) = 32),
  equipo bytea not null check (octet_length(equipo) = 32),
  navegador text check (length(navegador) <= 512),
  ip inet,
  creado_en timestamptz not null default now(),
  vence_en timestamptz not null,
  usado_en timestamptz,
  sesion_id uuid references public.sesiones_dispositivo (id),
  check (vence_en > creado_en),
  check ((usado_en is null) = (sesion_id is null)),
  foreign key (personal_id, servicio_id) references public.personal (id, servicio_id) on update cascade,
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id)
);
create unique index boletos_acceso_huella on privado.boletos_acceso (unidad_id, huella);
-- El canje busca solo por la huella (el boleto es la credencial: trae su unidad).
create index boletos_acceso_buscar on privado.boletos_acceso (huella);
create index boletos_acceso_persona on privado.boletos_acceso (personal_id, creado_en desc);
alter table privado.boletos_acceso enable row level security;
alter table privado.boletos_acceso force row level security;
revoke all on privado.boletos_acceso from public, anon, authenticated, service_role;

-- Emite un boleto de 60 s para una persona ya comprobada (interna: la llaman entrar_con_pin,
-- entrar_con_passkey y canjear_codigo con la persona de SU unidad). Devuelve el boleto en claro.
create or replace function app.emitir_boleto(p_persona uuid, p_origen text, p_equipo bytea,
                                             p_navegador text, p_ip inet)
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
    (unidad_id, servicio_id, personal_id, origen, huella, equipo, navegador, ip, vence_en)
  values
    (p.unidad_id, p.servicio_id, p.id, p_origen, pg_catalog.sha256(convert_to(v_boleto, 'UTF8')),
     p_equipo, left(p_navegador, 512), p_ip, now() + interval '60 seconds');
  return v_boleto;
end $$;

-- ── 4. Entrar con nombre + PIN en un equipo nuevo ──────────────────────────────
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
    -- Solo médicos de base y residentes de un servicio activo de ESTA unidad; cualquier otro (o
    -- inexistente) se comprueba contra el hash ficticio: misma respuesta que un PIN incorrecto.
    select x.* into p
      from public.personal x
      join public.servicios sv on sv.id = x.servicio_id and sv.unidad_id = v_unidad and sv.activo
     where x.id = p_persona and x.unidad_id = v_unidad and x.tipo in ('medico_base', 'residente');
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

-- ── 5. Canjear un boleto por la sesión del equipo ──────────────────────────────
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

-- ── 6. Recordar este equipo (tras cerrar otro) ─────────────────────────────────
create or replace function app.fn_recordar_este_equipo()
returns boolean
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  yo public.sesiones_dispositivo := app.sesion();
  v_recordados integer;
begin
  if yo.id is null or not yo.nombre_fijo or yo.origen not in ('pin', 'passkey', 'codigo') then
    raise exception 'Solo desde tu propio equipo' using errcode = '42501';
  end if;
  if yo.recordado then
    return true;
  end if;
  perform from public.personal x
   where x.id = yo.personal_declarado_id and x.servicio_id = yo.servicio_id and x.unidad_id = yo.unidad_id
     for no key update;
  select count(*) into v_recordados from public.sesiones_dispositivo x
   where x.personal_declarado_id = yo.personal_declarado_id and x.servicio_id = yo.servicio_id
     and x.unidad_id = yo.unidad_id and x.nombre_fijo and x.recordado and x.revocada_en is null
     and app.estado_de_sesion(x) <> 'cerrada';
  if v_recordados >= app.parametro_acceso(yo.servicio_id, 'dispositivos_por_persona', 2) then
    return false;
  end if;
  update public.sesiones_dispositivo set recordado = true where id = yo.id;
  perform app.registrar_evento_acceso(yo.servicio_id, 'equipo_nuevo', yo.personal_declarado_id, yo.id,
                                      'recordado después');
  return true;
end $$;

-- ── Ejecución (misma lista en 999) ─────────────────────────────────────────────
revoke all on function app.emitir_boleto(uuid, text, bytea, text, inet) from public, anon, authenticated, service_role;
revoke all on function app.entrar_con_pin(text, uuid, text, bytea, text, inet) from public, anon, authenticated, service_role;
revoke all on function app.canjear_boleto(text, uuid, boolean, bytea) from public, anon, authenticated, service_role;
revoke all on function app.fn_recordar_este_equipo() from public, anon, authenticated, service_role;
grant execute on function app.entrar_con_pin(text, uuid, text, bytea, text, inet) to service_role;
grant execute on function app.canjear_boleto(text, uuid, boolean, bytea) to service_role;
grant execute on function app.fn_recordar_este_equipo() to authenticated;

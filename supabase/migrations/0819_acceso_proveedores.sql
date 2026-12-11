-- 0819 · Acceso, grupo «Proveedores» (2 de 2). Origen: docs/especificacion/origen/acceso.md
-- «Grupo «Proveedores» (10 dic 2026)» y su nota de coordinación con Quirófano; plan técnico
-- docs/propuestas/acceso-plan-tecnico.md §9.2. Usa los valores de enum de 0818.
--
-- ═══ Modelo ════════════════════════════════════════════════════════════════════════════════════
-- · La persona de una empresa proveedora de material de osteosíntesis es una fila de public.personal
--   de tipo 'proveedor' en el servicio que la da de alta, con su fila en public.proveedores_miembros
--   (llave compuesta (personal_id, servicio_id, tipo) a personal y (servicio_id, unidad_id) a
--   servicios; empresa_nombre texto libre; referencia_externa = la `referencia` uuid opaca de
--   Quirófano, el id de su tabla de proveedores: la EMPRESA, así que varias personas pueden tener la
--   misma; opcional). Varias personas por empresa y varias empresas por servicio.
-- · La dan de alta, le cambian datos y la dan de baja SOLO el jefe titular o el suplente del
--   servicio de la sesión (app.jefe(), con su segundo factor); ni el moderador de la colegiada ni un
--   médico de base. Su código de alta, su código de PIN nuevo (con la huella reciente del jefe), su
--   teléfono y los envíos: las funciones de siempre (0805, 0810, 0816), porque
--   app.persona_para_codigo (y con ella app.persona_administrada) ahora la incluye.
-- · Sin foto de perfil (app.persona_de_mi_foto solo es de Piso) y sin computadora del piso (el
--   disparador de su ámbito la rechaza; app.buscar_en_piso y app.fn_desbloquear_piso ya filtraban
--   por tipo de Piso). Propuesta del orquestador, como la colegiada.
--
-- ═══ Blindaje (como la colegiada) ══════════════════════════════════════════════════════════════
-- · Toda sesión de dispositivo de un proveedor nace con ámbito 'proveedor' (disparador
--   app.sesion_de_proveedor: convierte el 'personal' que pone app.canjear_boleto y rechaza con 42501
--   cualquier otra sesión con su nombre: enlace, computadora del piso, dispositivo compartido; y
--   rechaza el ámbito 'proveedor' sin proveedor).
-- · app.servicio_id(), app.unidad_id() y app.personal_declarado() devuelven NULO en una sesión de
--   ámbito 'proveedor': lee CERO filas de Piso y de la colegiada (toda política filtra por ellas o
--   por una lista positiva de ámbitos; prueba 818 tabla por tabla). Su propia fila de sesión es la
--   única excepción.
-- · Piso no lo ve: las políticas de personal (Plantilla), app.accesos_del_servicio(),
--   app.resumen_accesos_del_servicio(), app.revisar_personas_nuevas, el «ya estaba» de
--   app.fn_agregar_personas y app.personas_de_la_colegiada() ya filtran con listas positivas.
--
-- ═══ Contrato con Quirófano (§9.2) ═════════════════════════════════════════════════════════════
--   app.contexto_acceso()                                                    [authenticated]
--     CAMBIO DE FORMA: agrega al final `referencia uuid` y `empresa text` (drop + create; las demás
--     columnas siguen igual y en el mismo orden):
--     → table (personal_id uuid, nombre text, unidad_id uuid, grupo text, servicio_id uuid,
--              servicio_anfitrion_id uuid, servicio_origen_nombre text, via text,
--              es_moderador boolean, referencia uuid, empresa text)
--       proveedor (sesión de ámbito 'proveedor'): grupo 'proveedor', servicio_id NULO (no tiene
--         Piso), servicio_anfitrion_id nulo, servicio_origen_nombre nulo, via 'sesion',
--         es_moderador false, referencia = la de Quirófano (o nula), empresa = empresa_nombre.
--       colegiada: además, referencia = la suya (empresa nula). Los demás: las dos nulas.
--   app.servicio_proveedor() → uuid                                          [authenticated]
--     El servicio que dio de alta al proveedor de la sesión; para el jefe o suplente (cuenta), el
--     suyo (el que administra sus proveedores). Nulo para todos los demás.
--   app.unidad_de_acceso() no cambia: también da la unidad del proveedor.
--
-- ═══ Funciones de jefatura (jefe o suplente; servicio de la sesión) ═══════════════════════════
--   app.fn_alta_proveedores_en_bloque(p_personas jsonb)                      [authenticated]
--     → table (orden integer, personal_id uuid, nombre text, ya_estaba boolean, vence_en timestamptz)
--     p_personas: 1 a 200 elementos {"nombre": texto 3–200, "empresa_nombre": texto 1–120,
--       "huella": 64 hex (la del código de alta que genera el servidor), "telefono": texto u
--       omitido (10 números, como 0816), "referencia": uuid u omitida}.
--     ya_estaba = true: ya hay un proveedor ACTIVO del servicio con ese nombre (sin acentos ni
--       mayúsculas): su id, sin código nuevo (vence_en nulo) ni cambio de datos. Si no: persona
--       nueva con su código de alta (vence_en, 7 días) y su teléfono. Todo o nada.
--     Errores: 42501 sin ser jefe o suplente del servicio de la sesión; 22023 arreglo o datos
--       inválidos («Persona 3 con datos inválidos»), nombres repetidos en la lista o teléfonos
--       («Persona 2: el teléfono lleva 10 números», «Personas 1 y 4: el mismo teléfono», «Persona 3:
--       ese teléfono ya es de otra persona del servicio»).
--   app.fn_cambiar_datos_proveedor(p_persona uuid, p_nombre text, p_empresa_nombre text,
--                                  p_referencia text) → void                [authenticated]
--     Nulo = no cambia; p_referencia '' = sin referencia (si no, un uuid). Sin código nuevo ni cerrar
--     sus equipos. 42501 sin ser jefe/suplente o persona ajena (otro servicio, de baja o no
--     proveedor); 22023 datos inválidos.
--   app.fn_baja_proveedor(p_persona uuid) → void                             [authenticated]
--     Da de baja (cierra sus equipos y apaga sus huellas o caras: disparador baja_cierra_accesos) y
--     anula sus códigos. Idempotente. 42501 como arriba.
--   app.proveedores_del_servicio()                                           [authenticated]
--     → table (personal_id uuid, nombre text, empresa_nombre text, referencia uuid, activo boolean,
--              estado text, tiene_pin boolean, codigo_tipo text, codigo_vence_en timestamptz,
--              ultimo_ingreso timestamptz, equipos integer, codigo_vencio_en timestamptz,
--              tiene_telefono boolean, telefono_tapado text, envio_canal text, envio_estado text,
--              envio_en timestamptz)
--     Los proveedores del servicio (los de baja al final). estado: 'baja' | 'pin_apagado' |
--     'codigo_vencido' | 'falta_pin' | 'activo'. 42501 sin ser jefe o suplente.
--   Partes de 0810 que ahora incluyen a los proveedores del servicio: app.persona_para_codigo (y con
--   ella fn_nuevo_codigo_alta, fn_dar_codigo_pin, telefono_de, fn_poner_telefono,
--   fn_registrar_envio, fn_actualizar_envio), app.fn_anular_codigo, app.fn_cerrar_equipos_de,
--   app.pines_bloqueados y app.fn_desbloquear_pin. Los envíos de sus códigos salen en
--   app.envios_del_servicio(). app.fn_restablecer_pin (retirada de la interfaz) no los toca.
--
-- ═══ El proveedor, desde su sesión ═════════════════════════════════════════════════════════════
--   Entra por la dirección del hospital (app.persona_de_entrada: búsqueda con grupo 'proveedor' y
--   detalle = la empresa, nombre + PIN, huella o cara, código). Crea y cambia su PIN, usa huella,
--   ve «Mi acceso» y sus equipos y cierra sus accesos con las funciones de siempre (todas leen su
--   sesión, no el servicio). Sus avisos:
--   app.avisos_del_proveedor() → table (id, tipo, severidad, titulo, cuerpo, recurso_tipo,
--     recurso_id, creado_en, leida_en)                                       [authenticated]
--     Los suyos, los 50 más recientes sin resolver. Otra sesión: 42501.
--   app.fn_marcar_aviso_proveedor(p_aviso uuid) → boolean                    [authenticated]
--     Marca leído uno de esos avisos (false si no es suyo o ya estaba leído). Otra sesión: 42501.
--
-- Tipos nuevos de eventos_acceso: proveedor_alta, proveedor_cambio, proveedor_baja.

-- ── 0. Tipos de evento ─────────────────────────────────────────────────────────
do $$
declare
  v_tipos text[];
begin
  -- Como 0816: la restricción es «tipo = any ('{…}'::text[])» (o, si alguien la volvió a escribir
  -- como lista, se leen las comillas).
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
  v_tipos := array(select distinct t from unnest(v_tipos || array[
    'proveedor_alta', 'proveedor_cambio', 'proveedor_baja']) t order by 1);
  alter table public.eventos_acceso drop constraint eventos_acceso_tipo_check;
  execute format('alter table public.eventos_acceso add constraint eventos_acceso_tipo_check check (tipo = any (%L::text[]))',
                 v_tipos);
end $$;

-- ── 1. Miembros ────────────────────────────────────────────────────────────────
create table public.proveedores_miembros (
  personal_id uuid primary key,
  unidad_id uuid not null references public.unidades (id),
  -- El servicio que lo dio de alta (el de su fila de personal).
  servicio_id uuid not null,
  tipo public.tipo_personal not null default 'proveedor' check (tipo = 'proveedor'),
  empresa_nombre text not null check (length(btrim(empresa_nombre)) between 1 and 120),
  -- La `referencia` uuid opaca de Quirófano (su tabla de proveedores: la empresa). No es única:
  -- varias personas de la misma empresa la comparten.
  referencia_externa uuid,
  creado_por uuid references public.personal (id),
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  foreign key (personal_id, servicio_id, tipo) references public.personal (id, servicio_id, tipo) on update cascade,
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id)
);
create index proveedores_miembros_servicio on public.proveedores_miembros (servicio_id, unidad_id);
create index proveedores_miembros_referencia on public.proveedores_miembros (servicio_id, referencia_externa)
  where referencia_externa is not null;
alter table public.proveedores_miembros enable row level security;
alter table public.proveedores_miembros force row level security;
revoke all on public.proveedores_miembros from public, anon, authenticated, service_role;
grant select on public.proveedores_miembros to authenticated;
-- Lectura directa: solo la jefatura de su servicio. El proveedor se lee por app.contexto_acceso.
create policy proveedores_miembros_leer_jefe on public.proveedores_miembros for select to authenticated
  using (servicio_id = (select app.servicio_id()) and unidad_id = (select app.unidad_id())
         and (select app.es_jefe()));
call auditoria.activar('public.proveedores_miembros', '{}', '{personal_id}');

-- ── 2. Piezas internas ─────────────────────────────────────────────────────────
-- El proveedor de ese servicio y unidad (con candado), o nulo. Con p_con_bajas, también el de baja.
create or replace function app.proveedor_del_servicio(p_persona uuid, p_servicio uuid, p_unidad uuid,
                                                      p_con_bajas boolean default false)
returns public.personal
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  p public.personal;
begin
  if p_persona is null or p_servicio is null or p_unidad is null then
    return null;
  end if;
  select x.* into p
    from public.personal x
    join public.proveedores_miembros m on m.personal_id = x.id and m.servicio_id = x.servicio_id
                                       and m.unidad_id = x.unidad_id
   where x.id = p_persona and x.servicio_id = p_servicio and x.unidad_id = p_unidad
     and x.tipo = 'proveedor' and (x.activo or coalesce(p_con_bajas, false))
     for no key update of x;
  return p;
end $$;

-- El jefe titular o el suplente del servicio de la sesión, o 42501. Interna.
create or replace function app.exigir_jefatura_de_proveedores() returns public.personal
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  j public.personal := app.jefe();
begin
  if v_servicio is null or j.id is null or j.servicio_id <> v_servicio
     or j.unidad_id is distinct from app.unidad_id() then
    raise exception 'Solo el jefe del servicio o su suplente' using errcode = '42501';
  end if;
  return j;
end $$;

-- ── 3. Sesiones del proveedor: ámbito propio ───────────────────────────────────
-- Corre después del de la colegiada (orden alfabético de los disparadores: colegiada_ambito,
-- proveedor_ambito); aquel deja pasar a un proveedor y rechaza el ámbito 'proveedor' con alguien de
-- la colegiada (su ámbito debe ser 'colegiada').
create or replace function app.sesion_de_proveedor()
returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_tipo public.tipo_personal;
begin
  if new.personal_declarado_id is not null then
    select p.tipo into v_tipo from public.personal p where p.id = new.personal_declarado_id;
  end if;
  if v_tipo = 'proveedor' then
    -- La sesión que crea app.canjear_boleto (por persona, desde PIN, passkey o código) nace
    -- 'personal': aquí pasa a 'proveedor'. Cualquier otra con su nombre se rechaza.
    if tg_op = 'INSERT' and new.ambito = 'personal' and new.nombre_fijo and not new.compartida
       and new.origen in ('pin', 'passkey', 'codigo') then
      new.ambito := 'proveedor';
    end if;
    if new.ambito <> 'proveedor' or not new.nombre_fijo or new.compartida
       or new.origen not in ('pin', 'passkey', 'codigo') then
      raise exception 'El proveedor solo entra con su propio equipo' using errcode = '42501';
    end if;
  elsif new.ambito = 'proveedor' then
    raise exception 'Sesión de proveedor sin proveedor' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger proveedor_ambito
  before insert or update of personal_declarado_id, ambito on public.sesiones_dispositivo
  for each row execute function app.sesion_de_proveedor();

-- Parte de 0810: nulo en una sesión de la colegiada o de un proveedor.
create or replace function app.servicio_id() returns uuid
language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
declare
  s public.sesiones_dispositivo := app.sesion();
begin
  if s.ambito in ('colegiada', 'proveedor') then
    return null;
  end if;
  return coalesce(s.servicio_id, (app.jefe()).servicio_id, (app.servicio_de_tarea()).servicio_id);
end $$;

create or replace function app.unidad_id() returns uuid
language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
declare
  s public.sesiones_dispositivo := app.sesion();
begin
  if s.ambito in ('colegiada', 'proveedor') then
    return null;
  end if;
  return coalesce(s.unidad_id, (app.jefe()).unidad_id, (app.servicio_de_tarea()).unidad_id);
end $$;

create or replace function app.personal_declarado() returns uuid
language sql stable security definer set search_path = pg_catalog, pg_temp as $$
  select case when s.ambito in ('colegiada', 'proveedor') then null else s.personal_declarado_id end
    from app.sesion() s
$$;

-- ── 4. Entrada por la dirección del hospital ───────────────────────────────────
-- Parte de 0810: también el proveedor de un servicio activo de esa unidad (miembro de él).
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
                               and c.unidad_id = p_unidad))
            or (x.tipo = 'proveedor'
                and exists (select from public.proveedores_miembros m
                             where m.personal_id = x.id and m.servicio_id = x.servicio_id
                               and m.unidad_id = p_unidad))))
$$;

-- Parte de 0810: el detalle del proveedor es su empresa (la app antepone «Proveedor»).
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
                when p.tipo = 'proveedor' then m.empresa_nombre
                else concat_ws(' · ', sv.nombre, app.detalle_persona(p.id)) end
      from public.personal p
      join public.servicios sv on sv.id = p.servicio_id and sv.unidad_id = v_unidad and sv.activo
      left join public.colegiada_miembros c on c.personal_id = p.id and c.servicio_id = p.servicio_id
      left join public.proveedores_miembros m on m.personal_id = p.id and m.servicio_id = p.servicio_id
     where p.unidad_id = v_unidad and p.activo
       and app.nombre_coincide(p.nombre_completo, v_palabras)
       and app.persona_de_entrada(p.id, v_unidad)
     order by p.nombre_completo, p.id
     limit 6;
end $$;

-- ── 5. Contrato: contexto con referencia y empresa ─────────────────────────────
-- Cambia la forma del resultado (dos columnas al final): se reemplaza.
drop function app.contexto_acceso();
create function app.contexto_acceso()
returns table (personal_id uuid, nombre text, unidad_id uuid, grupo text, servicio_id uuid,
               servicio_anfitrion_id uuid, servicio_origen_nombre text, via text, es_moderador boolean,
               referencia uuid, empresa text)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s public.sesiones_dispositivo := app.sesion();
  j public.personal;
  m public.personal;
  v_anfitrion uuid;
begin
  if s.id is not null then
    if s.ambito = 'proveedor' then
      -- El proveedor: sin servicio de Piso ni colegiada; su empresa y la referencia de Quirófano.
      return query
        select p.id, p.nombre_completo, s.unidad_id, 'proveedor'::text, null::uuid, null::uuid,
               null::text, 'sesion'::text, false, pm.referencia_externa, pm.empresa_nombre
          from public.personal p
          join public.proveedores_miembros pm on pm.personal_id = p.id and pm.servicio_id = p.servicio_id
                                              and pm.unidad_id = p.unidad_id
         where p.id = s.personal_declarado_id and p.servicio_id = s.servicio_id
           and p.unidad_id = s.unidad_id and p.activo and p.tipo = 'proveedor';
      return;
    end if;
    v_anfitrion := app.anfitrion_de(s.unidad_id);
    if s.ambito = 'colegiada' then
      -- La colegiada: sin servicio de Piso; su anfitrión, su servicio de origen y su referencia.
      return query
        select p.id, p.nombre_completo, s.unidad_id, p.tipo::text, null::uuid,
               v_anfitrion, c.servicio_origen_nombre, 'sesion'::text, false,
               case when c.referencia_externa ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                    then c.referencia_externa::uuid end,
               null::text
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
             case when s.servicio_id = v_anfitrion then v_anfitrion end, null::text, 'sesion'::text, false,
             null::uuid, null::text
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
             null::text, 'cuenta'::text, m.id is not null, null::uuid, null::text;
    return;
  end if;
  if m.id is not null then
    v_anfitrion := app.anfitrion_de(m.unidad_id);
    return query
      select m.id, m.nombre_completo, m.unidad_id, 'moderador'::text, null::uuid, v_anfitrion,
             (select sv.nombre from public.servicios sv
               where sv.id = m.servicio_id and sv.unidad_id = m.unidad_id and sv.id <> v_anfitrion),
             'cuenta'::text, true, null::uuid, null::text;
  end if;
end $$;

-- El servicio que dio de alta al proveedor de la sesión, o el del jefe/suplente; nulo si no.
create or replace function app.servicio_proveedor() returns uuid
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_grupo text;
  v_servicio uuid;
begin
  select c.grupo, c.servicio_id into v_grupo, v_servicio from app.contexto_acceso() c;
  if v_grupo = 'proveedor' then
    return (app.sesion()).servicio_id;
  end if;
  if v_grupo in ('jefe', 'suplente') then
    return v_servicio;
  end if;
  return null;
end $$;

-- ── 6. Avisos propios del proveedor ────────────────────────────────────────────
create or replace function app.avisos_del_proveedor()
returns table (id uuid, tipo text, severidad text, titulo text, cuerpo text, recurso_tipo text,
               recurso_id uuid, creado_en timestamptz, leida_en timestamptz)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s public.sesiones_dispositivo := app.sesion();
begin
  if s.id is null or s.ambito <> 'proveedor' then
    raise exception 'Solo desde la sesión de un proveedor' using errcode = '42501';
  end if;
  return query
    select n.id, n.tipo, n.severidad::text, n.titulo, n.cuerpo, n.recurso_tipo, n.recurso_id, n.creado_en, n.leida_en
      from public.notificaciones n
     where n.servicio_id = s.servicio_id and n.unidad_id = s.unidad_id
       and n.destinatario_id = s.personal_declarado_id and n.resuelta_en is null
     order by n.creado_en desc, n.id
     limit 50;
end $$;

create or replace function app.fn_marcar_aviso_proveedor(p_aviso uuid)
returns boolean
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s public.sesiones_dispositivo := app.sesion();
  n integer;
begin
  if s.id is null or s.ambito <> 'proveedor' then
    raise exception 'Solo desde la sesión de un proveedor' using errcode = '42501';
  end if;
  update public.notificaciones x set leida_en = now()
   where x.id = p_aviso and x.servicio_id = s.servicio_id and x.unidad_id = s.unidad_id
     and x.destinatario_id = s.personal_declarado_id and x.leida_en is null;
  get diagnostics n = row_count;
  return n > 0;
end $$;

-- ── 7. La jefatura administra a sus proveedores con las funciones de siempre ───
-- Parte de 0805: también un proveedor activo del servicio.
create or replace function app.persona_para_codigo(p_persona uuid, p_servicio uuid, p_unidad uuid)
returns public.personal
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  p public.personal;
begin
  select * into p from public.personal x
   where x.id = p_persona and x.servicio_id = p_servicio and x.unidad_id = p_unidad and x.activo
     and (x.tipo in ('medico_base', 'residente')
          or (x.tipo = 'proveedor'
              and exists (select from public.proveedores_miembros m
                           where m.personal_id = x.id and m.servicio_id = p_servicio
                             and m.unidad_id = p_unidad)))
     and (app.fin_de_acceso(x.id) is null or app.fin_de_acceso(x.id) >= app.hoy_del_servicio(p_servicio))
     for no key update;
  if p.id is null then
    raise exception 'Persona no disponible en este servicio' using errcode = '42501';
  end if;
  return p;
end $$;

-- Parte de 0810: la jefatura también anula los códigos de sus proveedores.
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
                  where x.id = c.personal_id and x.servicio_id = v_servicio and x.unidad_id = v_unidad
                    and x.tipo in ('jefe', 'medico_base', 'residente', 'proveedor'));
  get diagnostics n = row_count;
  return n;
end $$;

-- Parte de 0810: la jefatura también cierra los equipos de sus proveedores (sesiones de ámbito
-- 'proveedor', siempre propias: nunca la computadora del piso).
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
                      and p.tipo in ('jefe', 'medico_base', 'residente', 'proveedor')) then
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

-- Parte de 0810: los PIN en pausa de la gente de Piso y de los proveedores del servicio.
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
      join public.personal p on p.id = f.personal_id
                            and p.tipo in ('jefe', 'medico_base', 'residente', 'proveedor')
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
                       and p.tipo in ('jefe', 'medico_base', 'residente', 'proveedor')) then
    raise exception 'Solo el jefe del servicio' using errcode = '42501';
  end if;
  -- Quita la pausa de las dos clases; el conteo hacia el apagado sigue (no lo borra el jefe).
  update privado.pin_fallos f set fallos_tanda = 0, pausado_hasta = null, actualizado_en = now()
   where f.personal_id = persona and f.servicio_id = v_servicio and f.unidad_id = v_unidad;
  perform app.registrar_evento_acceso(v_servicio, 'pin_desbloqueado_por_jefe', persona, null,
                                      null, auth.uid());
end $$;

-- ── 8. Alta, cambio, baja y lista ──────────────────────────────────────────────
create or replace function app.fn_alta_proveedores_en_bloque(p_personas jsonb)
returns table (orden integer, personal_id uuid, nombre text, ya_estaba boolean, vence_en timestamptz)
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.exigir_jefatura_de_proveedores();
  v_servicio uuid := j.servicio_id;
  v_unidad uuid := j.unidad_id;
  v_n integer;
  e jsonb;
  v_nombres text[] := '{}';
  v_empresas text[] := '{}';
  v_refs uuid[] := '{}';
  v_huellas bytea[] := '{}';
  v_tels_crudos text[] := '{}';
  v_tels text[];
  p public.personal;
  v_existente public.personal;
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
       or coalesce(e ->> 'huella', '') !~ '^[0-9a-f]{64}$'
       or length(btrim(regexp_replace(coalesce(e ->> 'nombre', ''), '\s+', ' ', 'g'))) not between 3 and 200
       or length(btrim(regexp_replace(coalesce(e ->> 'empresa_nombre', ''), '\s+', ' ', 'g'))) not between 1 and 120
       or coalesce(jsonb_typeof(e -> 'referencia'), 'null') not in ('string', 'null')
       or (e ->> 'referencia') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       or coalesce(jsonb_typeof(e -> 'telefono'), 'null') not in ('string', 'null') then
      raise exception 'Persona % con datos inválidos', i + 1 using errcode = '22023';
    end if;
    v_nombres := v_nombres || btrim(regexp_replace(e ->> 'nombre', '\s+', ' ', 'g'));
    v_empresas := v_empresas || btrim(regexp_replace(e ->> 'empresa_nombre', '\s+', ' ', 'g'));
    v_refs := v_refs || (e ->> 'referencia')::uuid;
    v_huellas := v_huellas || decode(e ->> 'huella', 'hex');
    v_tels_crudos := v_tels_crudos || (e ->> 'telefono');
  end loop;
  if (select count(distinct app.nombre_normalizado(x)) from unnest(v_nombres) x) <> v_n then
    raise exception 'Hay nombres repetidos en la lista' using errcode = '22023';
  end if;
  v_tels := app.telefonos_de_la_lista(v_tels_crudos, v_n, 'Persona');
  -- Dos altas en bloque del mismo servicio a la vez se forman en fila (no duplican a nadie).
  perform pg_advisory_xact_lock(hashtextextended('alta_proveedores:' || v_servicio::text, 0));

  for i in 1 .. v_n loop
    orden := i;
    select x.* into v_existente from public.personal x
     where x.servicio_id = v_servicio and x.unidad_id = v_unidad and x.activo and x.tipo = 'proveedor'
       and app.nombre_normalizado(x.nombre_completo) = app.nombre_normalizado(v_nombres[i])
     order by x.creado_en, x.id
     limit 1;
    if v_existente.id is not null then
      personal_id := v_existente.id;
      nombre := v_existente.nombre_completo;
      ya_estaba := true;
      vence_en := null;
      return next;
      continue;
    end if;
    insert into public.personal (unidad_id, servicio_id, tipo, nombre_completo)
    values (v_unidad, v_servicio, 'proveedor', v_nombres[i])
    returning * into p;
    insert into public.proveedores_miembros
      (personal_id, unidad_id, servicio_id, tipo, empresa_nombre, referencia_externa, creado_por)
    values (p.id, v_unidad, v_servicio, 'proveedor', v_empresas[i], v_refs[i], j.id);
    if v_tels[i] is not null then
      begin
        perform app.guardar_telefono(p, v_tels[i], j.id);
      exception when unique_violation then
        raise exception 'Persona %: ese teléfono ya es de otra persona del servicio', i using errcode = '22023';
      end;
    end if;
    personal_id := p.id;
    nombre := p.nombre_completo;
    ya_estaba := false;
    vence_en := app.guardar_codigo(p, 'alta', v_huellas[i], j.id);
    perform app.registrar_evento_acceso(v_servicio, 'proveedor_alta', p.id, null, v_empresas[i], auth.uid());
    perform app.registrar_evento_acceso(v_servicio, 'codigo_alta_creado', p.id, null, 'Alta de proveedores',
                                        auth.uid());
    return next;
  end loop;
end $$;

create or replace function app.fn_cambiar_datos_proveedor(p_persona uuid, p_nombre text, p_empresa_nombre text,
                                                          p_referencia text)
returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.exigir_jefatura_de_proveedores();
  p public.personal := app.proveedor_del_servicio(p_persona, j.servicio_id, j.unidad_id);
  v_nombre text := btrim(regexp_replace(p_nombre, '\s+', ' ', 'g'));
  v_empresa text := btrim(regexp_replace(p_empresa_nombre, '\s+', ' ', 'g'));
  v_ref text := btrim(p_referencia);
begin
  if p.id is null then
    raise exception 'Proveedor no disponible en este servicio' using errcode = '42501';
  end if;
  if (v_nombre is not null and length(v_nombre) not between 3 and 200)
     or (v_empresa is not null and length(v_empresa) not between 1 and 120)
     or (v_ref is not null and v_ref <> ''
         and v_ref !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') then
    raise exception 'Datos inválidos' using errcode = '22023';
  end if;
  update public.personal x set nombre_completo = v_nombre
   where x.id = p.id and v_nombre is not null and x.nombre_completo is distinct from v_nombre;
  update public.proveedores_miembros m
     set empresa_nombre = coalesce(v_empresa, m.empresa_nombre),
         referencia_externa = case when v_ref is null then m.referencia_externa
                                   else nullif(v_ref, '')::uuid end,
         actualizado_en = now()
   where m.personal_id = p.id and m.servicio_id = p.servicio_id and m.unidad_id = p.unidad_id;
  perform app.registrar_evento_acceso(p.servicio_id, 'proveedor_cambio', p.id, null,
    concat_ws(' · ', case when v_nombre is not null then 'nombre' end,
              case when v_empresa is not null then 'empresa' end,
              case when v_ref is not null then 'referencia' end,
              format('Por %s', j.nombre_completo)),
    auth.uid());
end $$;

create or replace function app.fn_baja_proveedor(p_persona uuid)
returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.exigir_jefatura_de_proveedores();
  -- También a quien ya está de baja (idempotente).
  p public.personal := app.proveedor_del_servicio(p_persona, j.servicio_id, j.unidad_id, true);
begin
  if p.id is null then
    raise exception 'Proveedor no disponible en este servicio' using errcode = '42501';
  end if;
  if not p.activo then
    return;
  end if;
  -- La baja (disparador baja_cierra_accesos) cierra sus equipos y apaga sus huellas o caras.
  update public.personal set activo = false where id = p.id;
  update privado.codigos_acceso c set anulado_en = now()
   where c.personal_id = p.id and c.servicio_id = p.servicio_id and c.unidad_id = p.unidad_id
     and c.usado_en is null and c.anulado_en is null;
  perform app.registrar_evento_acceso(p.servicio_id, 'proveedor_baja', p.id, null,
                                      format('Por %s', j.nombre_completo), auth.uid());
end $$;

create or replace function app.proveedores_del_servicio()
returns table (personal_id uuid, nombre text, empresa_nombre text, referencia uuid, activo boolean,
               estado text, tiene_pin boolean, codigo_tipo text, codigo_vence_en timestamptz,
               ultimo_ingreso timestamptz, equipos integer, codigo_vencio_en timestamptz,
               tiene_telefono boolean, telefono_tapado text, envio_canal text, envio_estado text,
               envio_en timestamptz)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.exigir_jefatura_de_proveedores();
  v_servicio uuid := j.servicio_id;
  v_unidad uuid := j.unidad_id;
begin
  return query
    with datos as (
      select p.id, p.nombre_completo, pm.empresa_nombre as empresa, pm.referencia_externa as ref,
             p.activo as act,
             k.hash is not null and k.version = 2 as con_v2,
             k.apagado_en is not null as apagado,
             cv.id as c_id, cv.tipo as c_tipo, cv.vence_en as c_vence,
             (select case when a.vence_en < now() then a.vence_en end from privado.codigos_acceso a
               where a.personal_id = p.id and a.servicio_id = v_servicio and a.tipo = 'alta'
                 and a.anulado_en is null and a.usado_en is null
               order by a.creado_en desc limit 1) as alta_vencio,
             (select max(greatest(s.ultimo_uso_en, s.creado_en, act.actividad_en, act.desbloqueada_en))
                from public.sesiones_dispositivo s
                left join privado.actividad_sesiones act on act.sesion_id = s.id
               where s.personal_declarado_id = p.id and s.servicio_id = v_servicio and s.nombre_fijo) as uso,
             (select count(*)::integer from public.sesiones_dispositivo s
               where s.personal_declarado_id = p.id and s.servicio_id = v_servicio and s.nombre_fijo
                 and s.recordado and s.revocada_en is null and app.estado_de_sesion(s) <> 'cerrada') as n_equipos,
             (select t.telefono from privado.telefonos_personal t
               where t.personal_id = p.id and t.servicio_id = v_servicio and t.unidad_id = v_unidad) as tel
        from public.proveedores_miembros pm
        join public.personal p on p.id = pm.personal_id and p.servicio_id = pm.servicio_id
                               and p.unidad_id = pm.unidad_id and p.tipo = 'proveedor'
        left join privado.pines k on k.personal_id = p.id
        left join lateral (
          select a.id, a.tipo, a.vence_en from privado.codigos_acceso a
           where a.personal_id = p.id and a.servicio_id = v_servicio
             and a.usado_en is null and a.anulado_en is null and a.vence_en > now()
           order by a.creado_en desc limit 1) cv on true
       where pm.servicio_id = v_servicio and pm.unidad_id = v_unidad
    )
    select d.id, d.nombre_completo, d.empresa, d.ref, d.act,
           case when not d.act then 'baja'
                when coalesce(d.con_v2, false) and d.apagado then 'pin_apagado'
                when not coalesce(d.con_v2, false) and d.alta_vencio is not null then 'codigo_vencido'
                when not coalesce(d.con_v2, false) then 'falta_pin'
                else 'activo' end,
           coalesce(d.con_v2, false) and not coalesce(d.apagado, false),
           d.c_tipo, d.c_vence, d.uso, d.n_equipos,
           case when d.act and not coalesce(d.con_v2, false) then d.alta_vencio end,
           d.tel is not null, app.telefono_tapado(d.tel),
           ev.canal, ev.estado, ev.creado_en
      from datos d
      left join lateral (
        select e.canal, e.estado, e.creado_en from public.envios_codigo e
         where e.codigo_id = d.c_id and e.servicio_id = v_servicio
         order by e.creado_en desc limit 1) ev on true
     order by d.act desc, d.empresa, d.nombre_completo, d.id;
end $$;

-- ── Ejecución (misma lista en 999) ─────────────────────────────────────────────
revoke all on function app.proveedor_del_servicio(uuid, uuid, uuid, boolean) from public, anon, authenticated, service_role;
revoke all on function app.exigir_jefatura_de_proveedores() from public, anon, authenticated, service_role;
revoke all on function app.sesion_de_proveedor() from public, anon, authenticated, service_role;
revoke all on function app.persona_de_entrada(uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function app.contexto_acceso() from public, anon, authenticated, service_role;
revoke all on function app.servicio_proveedor() from public, anon, authenticated, service_role;
revoke all on function app.avisos_del_proveedor() from public, anon, authenticated, service_role;
revoke all on function app.fn_marcar_aviso_proveedor(uuid) from public, anon, authenticated, service_role;
revoke all on function app.persona_para_codigo(uuid, uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function app.fn_alta_proveedores_en_bloque(jsonb) from public, anon, authenticated, service_role;
revoke all on function app.fn_cambiar_datos_proveedor(uuid, text, text, text) from public, anon, authenticated, service_role;
revoke all on function app.fn_baja_proveedor(uuid) from public, anon, authenticated, service_role;
revoke all on function app.proveedores_del_servicio() from public, anon, authenticated, service_role;
grant execute on function app.contexto_acceso() to authenticated;
grant execute on function app.servicio_proveedor() to authenticated;
grant execute on function app.avisos_del_proveedor() to authenticated;
grant execute on function app.fn_marcar_aviso_proveedor(uuid) to authenticated;
grant execute on function app.fn_alta_proveedores_en_bloque(jsonb) to authenticated;
grant execute on function app.fn_cambiar_datos_proveedor(uuid, text, text, text) to authenticated;
grant execute on function app.fn_baja_proveedor(uuid) to authenticated;
grant execute on function app.proveedores_del_servicio() to authenticated;

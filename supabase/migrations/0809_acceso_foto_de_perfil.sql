-- 0809 · Acceso, foto de perfil (plan técnico docs/propuestas/acceso-plan-tecnico.md §1 «Foto de
-- perfil», §2 «Foto» y tanda 3 H; especificación docs/especificacion/acceso.md §6 y §6 bis; maqueta
-- docs/especificacion/origen/maquetas/acceso.html, sección «Foto de perfil»).
--
-- · Cada quien sube SU foto desde su propia sesión vigente (su teléfono desbloqueado, o el jefe o
--   suplente con su cuenta). El encargado no sube fotos; el jefe o su suplente solo pueden QUITAR
--   la de alguien de su servicio. Obligatoria para residentes; opcional para los demás.
-- · Privada: bucket «perfiles» de Storage, sin política de inserción para la app (sube solo el
--   servidor con la clave de servicio, a la ruta que reservó la base para la sesión) y con lectura
--   solo de la foto VIGENTE de una persona del servicio y la unidad de la sesión. Antes de entrar
--   (búsqueda de nombre, sesión bloqueada, computadora del piso sin nombre) no se ve ninguna.
-- · Solo la gente de Piso (jefe, suplente, médico de base, residente) tiene foto: filtro POSITIVO
--   de tipos ('jefe', 'medico_base', 'residente'; el suplente es uno de ellos) y de ámbito de la
--   sesión ('personal', 'quirofano'). Ni la colegiada ni el moderador (0810) suben, quitan ni leen
--   fotos, y el jefe no quita «fotos» de quien no es de Piso.
-- · Ruta del objeto: <unidad>/<servicio>/<persona>/<id>.webp (la fija la base, nunca el cliente).
-- · Sin delete: quitar o cambiar = marcar retirada (retirada_en, retirada_por, motivo). El objeto
--   viejo se queda en Storage pero deja de servirse (la política solo deja leer la vigente). El repo
--   no tiene aún un patrón de borrado de objetos con la clave de servicio; cuando lo tenga, una tarea
--   del servidor podrá purgar las retiradas.
--
-- Flujo (src/lib/servidor/privilegiado/fotos.ts):
--   1. el navegador recorta en círculo, reduce a 512 px y quita EXIF (src/lib/acceso/recorte-circulo.ts);
--   2. el servidor valida los bytes por contenido y los vuelve a codificar a WebP (sharp);
--   3. app.fn_reservar_foto() con la sesión de la persona → (id, ruta);
--   4. el servidor sube con la clave de servicio a esa ruta (y solo a esa);
--   5. app.fn_confirmar_foto(id) con la sesión: comprueba el objeto (WebP, tamaño), retira la
--      anterior, deja vigente la nueva y registra «foto_cambiada».
--
-- Funciones (firmas para la integración):
--   app.fn_reservar_foto() → table (id uuid, ruta text)                        [authenticated]
--   app.fn_confirmar_foto(p_foto uuid) → text (ruta vigente)                   [authenticated]
--   app.fn_quitar_mi_foto() → boolean (había una)                              [authenticated]
--   app.fn_quitar_foto(p_persona uuid) → boolean (había una)  jefe o suplente  [authenticated]
--   app.mi_foto() → table (personal_id uuid, ruta text, obligatoria boolean)   [authenticated]
--   app.fotos_de(p_personas uuid[]) → table (personal_id uuid, ruta text)      [authenticated]
--   app.puede_leer_foto(p_ruta text) → boolean (para la política de Storage)   [authenticated]
--   app.accesos_del_servicio(): falta_foto deja de ser nulo (residente sin foto vigente).
--
-- Reglas de varias unidades: la tabla lleva unidad_id y servicio_id obligatorios con llaves
-- compuestas a servicios y a personal; RLS activo y forzado, lectura por app.servicio_id() y
-- app.unidad_id(); únicos con servicio; toda función security definer toma la sesión (y con ella el
-- servicio) en su primera línea y busca con él; ningún id de servicio o unidad llega del cliente.

-- ── 1. La tabla ────────────────────────────────────────────────────────────────
create table public.fotos_perfil (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  personal_id uuid not null,
  ruta text not null,
  -- Tamaño real del objeto, leído de Storage al confirmar (nulo mientras está reservada).
  bytes integer check (bytes is null or bytes between 1 and 262144),
  -- Usuario de Auth (sesión de dispositivo o cuenta) que la reservó: solo él la confirma.
  creado_por_sesion uuid not null,
  creado_en timestamptz not null default now(),
  confirmada_en timestamptz,
  retirada_en timestamptz,
  retirada_por uuid,
  motivo_retiro text check (motivo_retiro in ('cambiada', 'quitada_por_persona', 'quitada_por_jefatura')),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (personal_id, servicio_id) references public.personal (id, servicio_id),
  foreign key (retirada_por, servicio_id) references public.personal (id, servicio_id),
  unique (servicio_id, ruta),
  check ((retirada_en is null) = (motivo_retiro is null)),
  check (confirmada_en is null or bytes is not null)
);
comment on table public.fotos_perfil is
  'Fotos de perfil del personal (0809). Una vigente por persona (confirmada y no retirada). Privadas: solo las ve quien tiene sesión en el mismo servicio y unidad.';
create unique index fotos_perfil_una_vigente on public.fotos_perfil (servicio_id, personal_id)
  where confirmada_en is not null and retirada_en is null;
create index fotos_perfil_persona on public.fotos_perfil (servicio_id, personal_id, creado_en desc);

alter table public.fotos_perfil enable row level security;
alter table public.fotos_perfil force row level security;
revoke all on public.fotos_perfil from public, anon, authenticated, service_role;
-- Solo columnas sin datos de sesión (creado_por_sesion es el usuario de Auth de un equipo ajeno; lo
-- de retiro no se ve porque solo se leen las vigentes). La app lee por app.fotos_de y app.mi_foto.
grant select (id, unidad_id, servicio_id, personal_id, ruta, bytes, creado_en, confirmada_en)
  on public.fotos_perfil to authenticated;
-- Solo las vigentes del servicio y la unidad de la sesión (las reservas y las retiradas, nadie).
create policy fotos_perfil_leer on public.fotos_perfil for select to authenticated
  using (servicio_id = (select app.servicio_id()) and unidad_id = (select app.unidad_id())
         and (select app.ambito()) in ('jefe', 'personal')
         and confirmada_en is not null and retirada_en is null);
call auditoria.activar('public.fotos_perfil');

-- ── 2. Reglas puras ────────────────────────────────────────────────────────────
-- Tope del WebP guardado (512 × 512): 256 KB.
create or replace function app.limite_bytes_foto_perfil() returns integer
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select 262144
$$;

-- Obligatoria solo para residentes (spec §6.2).
create or replace function app.foto_obligatoria(p_tipo public.tipo_personal) returns boolean
language sql immutable parallel safe set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(p_tipo = 'residente', false)
$$;

-- Ruta del objeto: <unidad>/<servicio>/<persona>/<id>.webp.
create or replace function app.ruta_foto_perfil(p_unidad uuid, p_servicio uuid, p_persona uuid, p_id uuid)
returns text
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select p_unidad::text || '/' || p_servicio::text || '/' || p_persona::text || '/' || p_id::text || '.webp'
$$;

-- ── 3. Quién es «yo» para la foto ──────────────────────────────────────────────
-- La persona de la sesión vigente: su propio dispositivo (nombre fijo, desbloqueado, de ámbito de
-- Piso) o la cuenta del jefe o suplente (con segundo factor). Nunca la computadora del piso, una
-- sesión bloqueada, una sesión de otro ámbito (la de la colegiada) ni alguien que no sea de Piso.
-- Sin coincidencia, nada.
create or replace function app.persona_de_mi_foto() returns public.personal
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s public.sesiones_dispositivo := app.sesion();
  r public.personal;
begin
  if s.id is not null then
    if not s.nombre_fijo or s.ambito::text <> all (array['personal', 'quirofano']) then
      return null;
    end if;
    select p.* into r from public.personal p
     where p.id = s.personal_declarado_id and p.servicio_id = s.servicio_id
       and p.unidad_id = s.unidad_id and p.activo
       and p.tipo = any (array['jefe', 'medico_base', 'residente']::public.tipo_personal[]);
    if not found then
      return null;
    end if;
    return r;
  end if;
  r := app.jefe();
  if r.id is null or r.tipo <> all (array['jefe', 'medico_base', 'residente']::public.tipo_personal[]) then
    return null;
  end if;
  return r;
end $$;

-- ── 4. Subir o cambiar la foto propia ──────────────────────────────────────────
create or replace function app.fn_reservar_foto()
returns table (id uuid, ruta text)
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  yo public.personal := app.persona_de_mi_foto();
  v_id uuid := gen_random_uuid();
  v_ruta text;
begin
  if yo.id is null then
    raise exception 'La foto se sube desde tu propia sesión, desbloqueada' using errcode = '42501';
  end if;
  -- Freno: 20 reservas por persona en la última hora.
  if (select count(*) from public.fotos_perfil f
       where f.servicio_id = yo.servicio_id and f.personal_id = yo.id
         and f.creado_en > now() - interval '1 hour') >= 20 then
    raise exception 'Demasiadas fotos seguidas; espera un poco' using errcode = '54000';
  end if;
  v_ruta := app.ruta_foto_perfil(yo.unidad_id, yo.servicio_id, yo.id, v_id);
  insert into public.fotos_perfil (id, unidad_id, servicio_id, personal_id, ruta, creado_por_sesion)
  values (v_id, yo.unidad_id, yo.servicio_id, yo.id, v_ruta, auth.uid());
  return query select v_id, v_ruta;
end $$;

create or replace function app.fn_confirmar_foto(p_foto uuid)
returns text
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  yo public.personal := app.persona_de_mi_foto();
  f public.fotos_perfil;
  v_tamano bigint;
  v_mime text;
begin
  if yo.id is null then
    raise exception 'La foto se sube desde tu propia sesión, desbloqueada' using errcode = '42501';
  end if;
  -- Candado de la persona: dos confirmaciones simultáneas van en fila (una sola vigente).
  perform 1 from public.personal p where p.id = yo.id and p.servicio_id = yo.servicio_id for no key update;
  select x.* into f from public.fotos_perfil x
   where x.id = p_foto and x.servicio_id = yo.servicio_id and x.unidad_id = yo.unidad_id
     and x.personal_id = yo.id and x.creado_por_sesion = auth.uid()
   for update;
  if f.id is null then
    raise exception 'Foto no encontrada' using errcode = 'P0002';
  end if;
  if f.confirmada_en is not null then
    if f.retirada_en is null then
      return f.ruta;  -- idempotente
    end if;
    raise exception 'Esa foto ya no está vigente' using errcode = 'P0001';
  end if;
  if f.creado_en < now() - interval '1 hour' then
    raise exception 'La reserva de la foto venció; vuelve a intentarlo' using errcode = 'P0001';
  end if;
  if to_regclass('storage.objects') is null then
    raise exception 'Storage no está disponible' using errcode = '55000';
  end if;
  execute 'select (o.metadata ->> ''size'')::bigint, o.metadata ->> ''mimetype''
             from storage.objects o where o.bucket_id = ''perfiles'' and o.name = $1'
    into v_tamano, v_mime using f.ruta;
  if v_tamano is null then
    raise exception 'La foto no está en Storage' using errcode = 'P0002';
  end if;
  if v_mime is distinct from 'image/webp' or v_tamano <= 0 or v_tamano > app.limite_bytes_foto_perfil() then
    raise exception 'La foto debe ser un WebP de hasta 256 KB' using errcode = '22023';
  end if;
  update public.fotos_perfil x
     set retirada_en = now(), retirada_por = yo.id, motivo_retiro = 'cambiada'
   where x.servicio_id = yo.servicio_id and x.personal_id = yo.id
     and x.confirmada_en is not null and x.retirada_en is null;
  update public.fotos_perfil x set confirmada_en = now(), bytes = v_tamano::integer
   where x.id = f.id;
  perform app.registrar_evento_acceso(yo.servicio_id, 'foto_cambiada', yo.id,
                                      (select s.id from public.sesiones_dispositivo s where s.id = auth.uid()));
  return f.ruta;
end $$;

-- ── 5. Quitar ──────────────────────────────────────────────────────────────────
-- La propia (desde «Mi acceso»).
create or replace function app.fn_quitar_mi_foto()
returns boolean
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  yo public.personal := app.persona_de_mi_foto();
  v_n integer;
begin
  if yo.id is null then
    raise exception 'La foto se quita desde tu propia sesión, desbloqueada' using errcode = '42501';
  end if;
  update public.fotos_perfil x
     set retirada_en = now(), retirada_por = yo.id, motivo_retiro = 'quitada_por_persona'
   where x.servicio_id = yo.servicio_id and x.unidad_id = yo.unidad_id and x.personal_id = yo.id
     and x.confirmada_en is not null and x.retirada_en is null;
  get diagnostics v_n = row_count;
  if v_n > 0 then
    perform app.registrar_evento_acceso(yo.servicio_id, 'foto_quitada', yo.id,
                                        (select s.id from public.sesiones_dispositivo s where s.id = auth.uid()),
                                        'la persona');
  end if;
  return v_n > 0;
end $$;

-- La de alguien de Piso de su servicio (jefe o suplente; Jefatura › Accesos › «⋯» › Quitar foto).
-- Nunca pone una: el residente sube otra al volver a entrar.
create or replace function app.fn_quitar_foto(p_persona uuid)
returns boolean
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.jefe();
  v_n integer;
begin
  if j.id is null or j.tipo <> all (array['jefe', 'medico_base', 'residente']::public.tipo_personal[]) then
    raise exception 'Solo el jefe del servicio o su suplente' using errcode = '42501';
  end if;
  if not exists (select from public.personal p
                  where p.id = p_persona and p.servicio_id = j.servicio_id and p.unidad_id = j.unidad_id
                    and p.tipo = any (array['jefe', 'medico_base', 'residente']::public.tipo_personal[])) then
    raise exception 'Persona no encontrada en tu servicio' using errcode = 'P0002';
  end if;
  update public.fotos_perfil x
     set retirada_en = now(), retirada_por = j.id, motivo_retiro = 'quitada_por_jefatura'
   where x.servicio_id = j.servicio_id and x.unidad_id = j.unidad_id and x.personal_id = p_persona
     and x.confirmada_en is not null and x.retirada_en is null;
  get diagnostics v_n = row_count;
  if v_n > 0 then
    perform app.registrar_evento_acceso(j.servicio_id, 'foto_quitada', p_persona, null, 'jefatura', auth.uid());
  end if;
  return v_n > 0;
end $$;

-- ── 6. Leer ────────────────────────────────────────────────────────────────────
-- La foto propia y si es obligatoria (para el primer ingreso, «Mi acceso» y el proxy: residente
-- sin foto → que suba otra). Una fila si hay persona de la sesión; ninguna si no.
create or replace function app.mi_foto()
returns table (personal_id uuid, ruta text, obligatoria boolean)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  yo public.personal := app.persona_de_mi_foto();
begin
  if yo.id is null then
    return;
  end if;
  return query
    select yo.id,
           (select f.ruta from public.fotos_perfil f
             where f.servicio_id = yo.servicio_id and f.unidad_id = yo.unidad_id and f.personal_id = yo.id
               and f.confirmada_en is not null and f.retirada_en is null),
           app.foto_obligatoria(yo.tipo);
end $$;

-- Fotos vigentes de varias personas de Piso del servicio y la unidad de la sesión (avatares de
-- Piso y de Jefatura). Las de otro servicio o unidad, o de quien no es de Piso, no salen. Hasta 500
-- a la vez.
create or replace function app.fotos_de(p_personas uuid[])
returns table (personal_id uuid, ruta text)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_unidad uuid := app.unidad_id();
begin
  if v_servicio is null or v_unidad is null or coalesce(app.ambito(), '') not in ('jefe', 'personal') then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  if coalesce(cardinality(p_personas), 0) > 500 then
    raise exception 'Hasta 500 personas' using errcode = '22023';
  end if;
  return query
    select f.personal_id, f.ruta
      from public.fotos_perfil f
      join public.personal p on p.id = f.personal_id and p.servicio_id = f.servicio_id
     where f.servicio_id = v_servicio and f.unidad_id = v_unidad
       and f.personal_id = any (p_personas)
       and f.confirmada_en is not null and f.retirada_en is null
       and p.tipo = any (array['jefe', 'medico_base', 'residente']::public.tipo_personal[])
     order by f.personal_id;
end $$;

-- Para la política de Storage: el objeto es la foto VIGENTE de alguien de Piso del servicio y la
-- unidad de la sesión (jefe o personal con sesión vigente).
create or replace function app.puede_leer_foto(p_ruta text) returns boolean
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_unidad uuid := app.unidad_id();
begin
  if auth.uid() is null or v_servicio is null or v_unidad is null
     or coalesce(app.ambito(), '') not in ('jefe', 'personal') then
    return false;
  end if;
  return exists (select from public.fotos_perfil f
                   join public.personal p on p.id = f.personal_id and p.servicio_id = f.servicio_id
                  where f.ruta = p_ruta and f.servicio_id = v_servicio and f.unidad_id = v_unidad
                    and f.confirmada_en is not null and f.retirada_en is null
                    and p.tipo = any (array['jefe', 'medico_base', 'residente']::public.tipo_personal[]));
end $$;

-- ── 7. Storage: bucket privado y su única política (lectura) ───────────────────
-- Sin política de inserción, update ni delete: la app no escribe en este bucket; solo el servidor
-- con la clave de servicio, a la ruta que la base reservó para la sesión.
create or replace procedure app.configurar_almacenamiento_perfiles()
language plpgsql set search_path = pg_catalog, public, pg_temp as $$
begin
  if to_regclass('storage.objects') is null or to_regclass('storage.buckets') is null then
    raise notice 'Storage no está disponible: el bucket de fotos de perfil queda pendiente (llama a app.configurar_almacenamiento_perfiles() cuando exista)';
    return;
  end if;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('perfiles', 'perfiles', false, app.limite_bytes_foto_perfil(), array['image/webp'])
  on conflict (id) do update
    set public = false, file_size_limit = excluded.file_size_limit,
        allowed_mime_types = excluded.allowed_mime_types;

  drop policy if exists gestor_perfiles_leer on storage.objects;
  -- La carpeta es <unidad>/<servicio>/…: las dos de la sesión, y además la foto vigente.
  create policy gestor_perfiles_leer on storage.objects for select to authenticated
    using (bucket_id = 'perfiles'
           and split_part(name, '/', 1) = (select app.unidad_id())::text
           and split_part(name, '/', 2) = (select app.servicio_id())::text
           and app.puede_leer_foto(name));
end $$;

call app.configurar_almacenamiento_perfiles();

-- ── 8. Jefatura › Accesos: «Falta su foto» ─────────────────────────────────────
-- Misma definición que 0807; solo cambia falta_foto: verdadero si su foto es obligatoria
-- (residente) y no tiene una vigente; falso en los demás casos.
create or replace function app.accesos_del_servicio()
returns table (personal_id uuid, nombre text, grupo text, estado text, tiene_pin boolean,
               codigo_tipo text, codigo_vence_en timestamptz, fin_acceso date,
               ultimo_ingreso timestamptz, equipos integer, falta_foto boolean)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_unidad uuid := app.unidad_id();
begin
  if v_servicio is null or not app.es_jefe() then
    raise exception 'Solo el jefe del servicio o su suplente' using errcode = '42501';
  end if;
  return query
    with personas as (
      select p.id, p.nombre_completo, p.tipo::text as tipo, app.fin_de_acceso(p.id) as fin
        from public.personal p
       where p.servicio_id = v_servicio and p.unidad_id = v_unidad and p.activo
         and p.tipo in ('medico_base', 'residente')
    ), datos as (
      select x.*,
             k.hash is not null and k.version = 2 as con_v2,
             k.apagado_en is not null as apagado,
             cv.tipo as c_tipo, cv.vence_en as c_vence,
             (select a.vence_en < now() from privado.codigos_acceso a
               where a.personal_id = x.id and a.servicio_id = v_servicio and a.tipo = 'alta'
                 and a.anulado_en is null and a.usado_en is null
               order by a.creado_en desc limit 1) as alta_vencida,
             (select max(greatest(s.ultimo_uso_en, s.creado_en, act.actividad_en, act.desbloqueada_en))
                from public.sesiones_dispositivo s
                left join privado.actividad_sesiones act on act.sesion_id = s.id
               where s.personal_declarado_id = x.id and s.servicio_id = v_servicio and s.nombre_fijo) as uso_equipos,
             (select max(e.ocurrido_en) from public.eventos_acceso e
               where e.personal_id = x.id and e.servicio_id = v_servicio and e.tipo = 'desbloqueo_piso') as uso_piso,
             (select count(*)::integer from public.sesiones_dispositivo s
               where s.personal_declarado_id = x.id and s.servicio_id = v_servicio and s.nombre_fijo
                 and s.recordado and s.revocada_en is null and app.estado_de_sesion(s) <> 'cerrada') as n_equipos,
             exists (select from public.fotos_perfil f
                      where f.servicio_id = v_servicio and f.unidad_id = v_unidad and f.personal_id = x.id
                        and f.confirmada_en is not null and f.retirada_en is null) as con_foto
        from personas x
        left join privado.pines k on k.personal_id = x.id
        left join lateral (
          select a.tipo, a.vence_en from privado.codigos_acceso a
           where a.personal_id = x.id and a.servicio_id = v_servicio
             and a.usado_en is null and a.anulado_en is null and a.vence_en > now()
           order by a.creado_en desc limit 1) cv on true
    )
    select d.id, d.nombre_completo, d.tipo,
           case when coalesce(d.con_v2, false) and d.apagado then 'pin_apagado'
                when not coalesce(d.con_v2, false) and coalesce(d.alta_vencida, false) then 'codigo_vencido'
                when not coalesce(d.con_v2, false) then 'falta_pin'
                when d.fin is not null then 'termina_rotacion'
                else 'activo' end,
           coalesce(d.con_v2, false) and not coalesce(d.apagado, false),
           d.c_tipo, d.c_vence, d.fin,
           nullif(greatest(coalesce(d.uso_equipos, '-infinity'), coalesce(d.uso_piso, '-infinity')), '-infinity'),
           d.n_equipos, d.tipo = 'residente' and not d.con_foto
      from datos d
     order by d.nombre_completo, d.id;
end $$;

-- ── 9. Privilegios (las funciones nuevas nacen sin EXECUTE; misma lista en 999) ─
revoke all on function app.limite_bytes_foto_perfil() from public, anon, authenticated, service_role;
revoke all on function app.foto_obligatoria(public.tipo_personal) from public, anon, authenticated, service_role;
revoke all on function app.ruta_foto_perfil(uuid, uuid, uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function app.persona_de_mi_foto() from public, anon, authenticated, service_role;
revoke all on function app.fn_reservar_foto() from public, anon, authenticated, service_role;
revoke all on function app.fn_confirmar_foto(uuid) from public, anon, authenticated, service_role;
revoke all on function app.fn_quitar_mi_foto() from public, anon, authenticated, service_role;
revoke all on function app.fn_quitar_foto(uuid) from public, anon, authenticated, service_role;
revoke all on function app.mi_foto() from public, anon, authenticated, service_role;
revoke all on function app.fotos_de(uuid[]) from public, anon, authenticated, service_role;
revoke all on function app.puede_leer_foto(text) from public, anon, authenticated, service_role;
revoke all on procedure app.configurar_almacenamiento_perfiles() from public, anon, authenticated, service_role;
grant execute on function app.fn_reservar_foto() to authenticated;
grant execute on function app.fn_confirmar_foto(uuid) to authenticated;
grant execute on function app.fn_quitar_mi_foto() to authenticated;
grant execute on function app.fn_quitar_foto(uuid) to authenticated;
grant execute on function app.mi_foto() to authenticated;
grant execute on function app.fotos_de(uuid[]) to authenticated;
-- La política de Storage la evalúa authenticated.
grant execute on function app.puede_leer_foto(text) to authenticated;

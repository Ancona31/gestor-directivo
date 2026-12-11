-- 0950 · Quirófano, Q3C: cirugía de urgencia (docs/propuestas/quirofano-plan-tecnico.md §0.5,
-- §1.5 «cirugia_urgencias», §2.3 «fn_solicitar_urgencia» y §7.4; docs/especificacion/quirofano-dia.md
-- §2 «Paquete de urgencia» y §5; docs/especificacion/origen/dia-de-quirofano.md §3, §6 y §8).
--
-- «Debe haber en el módulo de quirófano, al entrar, la opción de solicitar una cirugía de urgencia,
-- para que se registre en el sistema… Eso solamente servirá como registro de petición.» (Ángel)
--
-- 1. La guardia de la unidad: de las 07:00 de un día a las 07:00 del siguiente, en la zona de la
--    UNIDAD (app.zona_horaria_unidad, 0850). Una urgencia de madrugada (03:40) cuenta en la guardia
--    que empezó el día anterior (Ángel, 11-dic). Internas: reciben la unidad que ya tomó de la sesión
--    la función que las llama. Sin zona fija.
-- 2. public.cirugia_urgencias (1:1 con su cirugía `origen = 'urgencia'`): motivo (los de la maqueta),
--    a qué hora entró, en qué guardia quedó, quién la pidió, el folio `UR-AAMMDD-NN` (por servicio y
--    día de entrada) y la clave de idempotencia (por servicio). Lo clínico vive en public.cirugias
--    (diagnóstico, cirugía CIE-9, cirujano, sangre, material); el material, en solicitudes_material
--    (`origen 'urgencia'`). No ocupa sala: no hay programación. La cirugía nace `programada` (es la
--    que se va a operar; el cierre de Q3B la lleva a realizada, suspendida o cancelada).
-- 3. app.fn_solicitar_urgencia: cualquiera del servicio (jefe, médico de base, residente, con su
--    nombre). Paciente del censo del servicio (su estancia) o nuevo: con NSS y agregado (se busca o
--    se crea DENTRO de la unidad) o provisional sin NSS (`pacientes.provisional`). Repetir la clave no
--    duplica.
-- 4. Lecturas: app.urgencia_formulario() (lo que necesita la pantalla: censo, cirujanos, guardia) y
--    app.urgencias_de_la_guardia() (la lista de «Mi servicio»).
-- 5. Paquete impreso: app.fn_paquete_urgencia(cirugía) devuelve lo que se imprime y un token NUEVO
--    del QR de cierre (privado.tokens_recurso, `cierre_cirugia`, con servicio y unidad; se guarda
--    solo su hash). Cada impresión da otro token; los anteriores siguen sirviendo hasta el cierre
--    (lo consume Q3B). La impresión queda en la bitácora de lecturas.
--
-- Varias unidades: la tabla lleva unidad y servicio con llave compuesta; la política filtra por el
-- servicio de la sesión; los únicos (folio, clave) incluyen el servicio; toda función toma el
-- servicio de la sesión en su primera línea y busca con él; ninguna recibe unidad ni servicio.

-- ── 1. Guardia de la unidad ──────────────────────────────────────────────────────────────────────
-- El día de guardia de un instante: las 07:00 locales lo parten (como app.dia_de_guardia, 0245, pero
-- con la zona de la unidad que se le pasa y no la de la sesión).
create or replace function app.guardia_de_la_unidad(p_unidad uuid, p_instante timestamptz) returns date
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select ((p_instante at time zone app.zona_horaria_unidad(p_unidad)) - interval '7 hours')::date
$$;
revoke all on function app.guardia_de_la_unidad(uuid, timestamptz) from public, anon, authenticated, service_role;

-- Cuándo empieza una guardia (las 07:00 locales de su día).
create or replace function app.inicio_guardia_unidad(p_unidad uuid, p_guardia date) returns timestamptz
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select (p_guardia + time '07:00') at time zone app.zona_horaria_unidad(p_unidad)
$$;
revoke all on function app.inicio_guardia_unidad(uuid, date) from public, anon, authenticated, service_role;

-- «Guardia del miércoles 9 de diciembre» (el día de la semana y la fecha, sin año).
create or replace function app.guardia_en_llano(p_guardia date) returns text
language sql immutable strict set search_path = pg_catalog, pg_temp as $$
  select 'Guardia del '
         || (array['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'])[extract(isodow from p_guardia)::integer]
         || ' ' || extract(day from p_guardia)::integer || ' de '
         || (array['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre',
                   'octubre', 'noviembre', 'diciembre'])[extract(month from p_guardia)::integer]
$$;
revoke all on function app.guardia_en_llano(date) from public, anon, authenticated, service_role;

-- ── 2. Tabla ─────────────────────────────────────────────────────────────────────────────────────
create table public.cirugia_urgencias (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  cirugia_id uuid not null,
  -- Los de la maqueta (quirofano-dia-y-hojas.html, constante MOTU).
  motivo text not null check (motivo in ('fractura_expuesta', 'sindrome_compartimental', 'infeccion',
                                         'lesion_vascular', 'luxacion_irreductible', 'otro')),
  motivo_texto text check (length(btrim(motivo_texto)) between 3 and 120),
  -- Edad que se capturó (el paciente nuevo no trae fecha de nacimiento; el del censo, la de su ingreso).
  edad smallint check (edad between 0 and 120),
  -- Cuándo entró la urgencia (por omisión, al registrarla) y la guardia en la que cuenta.
  entrada_en timestamptz not null,
  guardia date not null,
  solicitada_por uuid not null,
  solicitada_en timestamptz not null default now(),
  -- UR-AAMMDD-NN: día (de la unidad) en que entró y consecutivo del servicio en ese día.
  folio_texto text not null check (folio_texto ~ '^UR-[0-9]{6}-[0-9]{2,3}$'),
  clave_idempotencia uuid not null,
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (cirugia_id, servicio_id) references public.cirugias (id, servicio_id),
  foreign key (solicitada_por, servicio_id) references public.personal (id, servicio_id),
  constraint cirugia_urgencias_cirugia_unica unique (cirugia_id),
  constraint cirugia_urgencias_folio unique (servicio_id, folio_texto),
  constraint cirugia_urgencias_clave unique (servicio_id, clave_idempotencia),
  constraint cirugia_urgencias_motivo_otro check ((motivo = 'otro') = (motivo_texto is not null)),
  constraint cirugia_urgencias_entrada_registro check (entrada_en <= solicitada_en + interval '5 minutes')
);
comment on table public.cirugia_urgencias is
  'Cirugía de urgencia (Quirófano, 0950): registro de la petición, no ocupa sala. Motivo, hora de entrada, guardia, quién la pidió y folio. Una por cirugía. Nadie la escribe directo; nunca se borra.';
create index cirugia_urgencias_guardia on public.cirugia_urgencias (servicio_id, guardia desc, entrada_en desc);

create trigger tocar before update on public.cirugia_urgencias
  for each row execute function app.tocar_fila();
-- Lo registrado no se reescribe (la corrección, si hiciera falta, la decide otra pieza).
create or replace function app.cirugia_urgencia_fija() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  if (new.unidad_id, new.servicio_id, new.cirugia_id, new.entrada_en, new.guardia, new.solicitada_por,
      new.solicitada_en, new.folio_texto, new.clave_idempotencia, new.creado_en)
     is distinct from
     (old.unidad_id, old.servicio_id, old.cirugia_id, old.entrada_en, old.guardia, old.solicitada_por,
      old.solicitada_en, old.folio_texto, old.clave_idempotencia, old.creado_en) then
    raise exception 'La urgencia no cambia de servicio, cirugía, guardia ni folio' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function app.cirugia_urgencia_fija() from public, anon, authenticated, service_role;
create trigger fija before update on public.cirugia_urgencias
  for each row execute function app.cirugia_urgencia_fija();

alter table public.cirugia_urgencias enable row level security;
alter table public.cirugia_urgencias force row level security;
revoke all on public.cirugia_urgencias from public, anon, authenticated, service_role;
grant select on public.cirugia_urgencias to authenticated;
-- Lo propio del servicio (L-S del plan).
create policy cirugia_urgencias_leer on public.cirugia_urgencias for select to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.ambito()) in ('jefe', 'personal'));
call auditoria.activar('public.cirugia_urgencias', '{version}');

-- ── 3. Quién pide ────────────────────────────────────────────────────────────────────────────────
-- Cualquiera del servicio con su nombre: jefe, médico de base o residente (quirofano-dia.md §5; la
-- contradicción 10 del plan la resuelve a favor de los residentes). Devuelve su id de personal.
create or replace function app.urgencia_solicitante(p_servicio uuid) returns uuid
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_yo uuid := app.personal_actual();
begin
  if v_yo is null or not exists (
       select from public.personal p
        where p.id = v_yo and p.servicio_id = p_servicio and p.activo
          and p.tipo in ('jefe', 'medico_base', 'residente')) then
    raise exception 'Solo el personal médico del servicio registra urgencias' using errcode = '42501';
  end if;
  return v_yo;
end $$;
revoke all on function app.urgencia_solicitante(uuid) from public, anon, authenticated, service_role;

-- Nombre corto del motivo (los rótulos de la maqueta).
create or replace function app.motivo_urgencia_en_llano(p_motivo text, p_texto text) returns text
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select case p_motivo
           when 'fractura_expuesta' then 'Fractura expuesta'
           when 'sindrome_compartimental' then 'Síndrome compartimental'
           when 'infeccion' then 'Infección'
           when 'lesion_vascular' then 'Lesión vascular'
           when 'luxacion_irreductible' then 'Luxación irreductible'
           else coalesce(p_texto, 'Otro') end
$$;
revoke all on function app.motivo_urgencia_en_llano(text, text) from public, anon, authenticated, service_role;

-- ── 4. Solicitar ─────────────────────────────────────────────────────────────────────────────────
-- p_paciente  del censo: {estancia_id}
--             nuevo:     {nombre, edad (0–120, opcional), sexo ('F'|'M', opcional),
--                         nss (opcional), agregado (opcional)}. Sin NSS (o sin agregado), provisional.
-- p_datos     {diagnostico_cie10, diagnostico_texto, procedimiento_cie9, procedimiento_texto,
--              motivo, motivo_texto (si 'otro'), cirujano_id, sangre_paquetes (0–10),
--              sangre_tipo (si hay paquetes), material {requiere, texto},
--              entrada_en (instante, opcional) o entrada_local (hora de pared de la unidad, opcional)}
-- Devuelve el id de la CIRUGÍA (el que usan el paquete, el QR y el cierre). La misma clave devuelve
-- la misma cirugía.
create or replace function app.fn_solicitar_urgencia(p_paciente jsonb, p_datos jsonb, p_clave uuid)
returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_unidad uuid := app.unidad_id();
  v_yo uuid;
  v_ahora timestamptz := now();
  v_entrada timestamptz;
  v_guardia date;
  v_dia date;
  v_folio text;
  v_n integer;
  e public.estancias;
  v_paciente uuid;
  v_nombre text;
  v_edad integer;
  v_sexo public.sexo_paciente;
  v_nss text;
  v_agregado text;
  v_cie10 text;
  v_dx_texto text;
  v_cie9 text;
  v_op_texto text;
  v_motivo text;
  v_motivo_texto text;
  v_cirujano uuid;
  v_paquetes integer;
  v_tipo_sangre text;
  v_requiere boolean := false;
  v_material text;
  v_cirugia uuid;
begin
  if p_clave is null then
    raise exception 'Falta la clave del envío' using errcode = '22023';
  end if;
  v_yo := app.urgencia_solicitante(v_servicio);
  perform pg_advisory_xact_lock(hashtextextended('fn_solicitar_urgencia:' || v_servicio || ':' || p_clave, 0));
  select u.cirugia_id into v_cirugia from public.cirugia_urgencias u
   where u.servicio_id = v_servicio and u.clave_idempotencia = p_clave;
  if v_cirugia is not null then
    return v_cirugia;
  end if;
  p_paciente := coalesce(p_paciente, '{}'::jsonb);
  p_datos := coalesce(p_datos, '{}'::jsonb);

  -- Hora de entrada: ahora, o la que se diga (registro tardío de hasta 3 días; nunca futura).
  if nullif(p_datos ->> 'entrada_en', '') is null and nullif(p_datos ->> 'entrada_local', '') is null then
    v_entrada := v_ahora;
  else
    begin
      -- `entrada_local`: hora de pared en la zona de la unidad («2026-12-10T03:40»), como la escribe
      -- la pantalla; `entrada_en`: un instante con zona.
      v_entrada := coalesce((nullif(p_datos ->> 'entrada_en', ''))::timestamptz,
                            (p_datos ->> 'entrada_local')::timestamp at time zone app.zona_horaria_unidad(v_unidad));
    exception when others then
      raise exception 'La hora de entrada no es válida' using errcode = '22023';
    end;
    if v_entrada > v_ahora + interval '5 minutes' then
      raise exception 'La hora de entrada no puede ser después de ahora' using errcode = '22023';
    end if;
    if v_entrada < v_ahora - interval '72 hours' then
      raise exception 'La hora de entrada es de hace más de 3 días' using errcode = '22023';
    end if;
  end if;
  v_guardia := app.guardia_de_la_unidad(v_unidad, v_entrada);

  -- Diagnóstico (CIE-10) y cirugía (CIE-9): se elige el código y se escribe el texto.
  v_cie10 := app.normalizar_cie10(p_datos ->> 'diagnostico_cie10');
  if v_cie10 is null or not exists (select from public.cat_diagnosticos d where d.cie10 = v_cie10) then
    raise exception 'Falta el diagnóstico: búscalo y elígelo del catálogo' using errcode = '22023';
  end if;
  v_dx_texto := nullif(regexp_replace(btrim(coalesce(p_datos ->> 'diagnostico_texto', '')), '\s+', ' ', 'g'), '');
  v_dx_texto := coalesce(v_dx_texto, (select d.descripcion from public.cat_diagnosticos d where d.cie10 = v_cie10));
  if length(v_dx_texto) > 500 then
    raise exception 'El diagnóstico es demasiado largo (500 letras)' using errcode = '22023';
  end if;
  v_cie9 := app.normalizar_cie9(p_datos ->> 'procedimiento_cie9');
  if v_cie9 is null or not exists (select from public.cat_cie9 c where c.codigo = v_cie9) then
    raise exception 'Falta la cirugía: búscala y elígela del catálogo' using errcode = '22023';
  end if;
  v_op_texto := nullif(regexp_replace(btrim(coalesce(p_datos ->> 'procedimiento_texto', '')), '\s+', ' ', 'g'), '');
  v_op_texto := coalesce(v_op_texto, (select c.descripcion from public.cat_cie9 c where c.codigo = v_cie9));
  if length(v_op_texto) > 300 then
    raise exception 'La cirugía es demasiado larga (300 letras)' using errcode = '22023';
  end if;

  -- Motivo.
  v_motivo := p_datos ->> 'motivo';
  if v_motivo is null or v_motivo not in ('fractura_expuesta', 'sindrome_compartimental', 'infeccion',
                                          'lesion_vascular', 'luxacion_irreductible', 'otro') then
    raise exception 'Falta el motivo de la urgencia' using errcode = '22023';
  end if;
  if v_motivo = 'otro' then
    v_motivo_texto := nullif(regexp_replace(btrim(coalesce(p_datos ->> 'motivo_texto', '')), '\s+', ' ', 'g'), '');
    if v_motivo_texto is null or length(v_motivo_texto) < 3 then
      raise exception 'Escribe cuál es el motivo de la urgencia' using errcode = '22023';
    end if;
    if length(v_motivo_texto) > 120 then
      raise exception 'El motivo es demasiado largo (120 letras)' using errcode = '22023';
    end if;
  end if;

  -- Cirujano: médico de base o jefe activo del servicio.
  if coalesce(p_datos ->> 'cirujano_id', '') !~ '^[0-9a-fA-F-]{36}$' then
    raise exception 'Falta el cirujano' using errcode = '22023';
  end if;
  select p.id into v_cirujano from public.personal p
   where p.id = (p_datos ->> 'cirujano_id')::uuid and p.servicio_id = v_servicio and p.activo
     and p.tipo in ('jefe', 'medico_base');
  if v_cirujano is null then
    raise exception 'El cirujano debe ser médico activo del servicio' using errcode = '22023';
  end if;

  -- Sangre: 0 a 10 paquetes; con paquetes, el tipo (o «sin tipificar»).
  if nullif(p_datos ->> 'sangre_paquetes', '') is not null then
    if (p_datos ->> 'sangre_paquetes') !~ '^[0-9]{1,2}$' or (p_datos ->> 'sangre_paquetes')::integer > 10 then
      raise exception 'Los paquetes de sangre van de 0 a 10' using errcode = '22023';
    end if;
    v_paquetes := nullif((p_datos ->> 'sangre_paquetes')::integer, 0);
  end if;
  if v_paquetes is not null then
    v_tipo_sangre := p_datos ->> 'sangre_tipo';
    if v_tipo_sangre is null or v_tipo_sangre not in ('O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'sin_tipificar') then
      raise exception 'Falta el tipo de sangre (si no se sabe, «Sin tipificar»)' using errcode = '22023';
    end if;
  end if;

  -- Material: si aplica, qué.
  if jsonb_typeof(p_datos #> '{material,requiere}') = 'boolean' then
    v_requiere := (p_datos #>> '{material,requiere}')::boolean;
  end if;
  if v_requiere then
    v_material := nullif(regexp_replace(btrim(coalesce(p_datos #>> '{material,texto}', '')), '\s+', ' ', 'g'), '');
    if v_material is null then
      raise exception 'Falta qué material de osteosíntesis' using errcode = '22023';
    end if;
    if length(v_material) > 200 then
      raise exception 'El material es demasiado largo (200 letras)' using errcode = '22023';
    end if;
  end if;

  -- Paciente.
  if nullif(p_paciente ->> 'estancia_id', '') is not null then
    -- Del censo del servicio (nunca de otro servicio ni de la vecina).
    if (p_paciente ->> 'estancia_id') !~ '^[0-9a-fA-F-]{36}$' then
      raise exception 'Paciente no encontrado en el censo' using errcode = 'P0002';
    end if;
    select * into e from public.estancias x
     where x.id = (p_paciente ->> 'estancia_id')::uuid and x.servicio_id = v_servicio and x.unidad_id = v_unidad
       and x.egreso_en is null and x.invalidada_en is null
       for update;
    if e.id is null then
      raise exception 'Paciente no encontrado en el censo' using errcode = 'P0002';
    end if;
    v_paciente := e.paciente_id;
    v_edad := e.edad_al_ingreso;
  else
    v_nombre := regexp_replace(btrim(coalesce(p_paciente ->> 'nombre', '')), '\s+', ' ', 'g');
    if length(v_nombre) < 3 then
      raise exception 'Falta el nombre del paciente' using errcode = '22023';
    end if;
    if length(v_nombre) > 120 then
      raise exception 'El nombre es demasiado largo' using errcode = '22023';
    end if;
    if nullif(p_paciente ->> 'edad', '') is not null then
      if (p_paciente ->> 'edad') !~ '^[0-9]{1,3}$' or (p_paciente ->> 'edad')::integer > 120 then
        raise exception 'La edad va de 0 a 120 años' using errcode = '22023';
      end if;
      v_edad := (p_paciente ->> 'edad')::integer;
    end if;
    if nullif(p_paciente ->> 'sexo', '') is not null then
      if p_paciente ->> 'sexo' not in ('F', 'M') then
        raise exception 'El sexo no es válido' using errcode = '22023';
      end if;
      v_sexo := (p_paciente ->> 'sexo')::public.sexo_paciente;
    end if;
    if nullif(btrim(coalesce(p_paciente ->> 'nss', '')), '') is not null then
      v_nss := app.nss_canonico(p_paciente ->> 'nss');
      if v_nss is null then
        raise exception 'El NSS no es válido: 10 dígitos, o 11 con el dígito verificador correcto' using errcode = '22023';
      end if;
      v_agregado := app.normalizar_agregado(p_paciente ->> 'agregado');
      if v_agregado is not null and not app.agregado_valido(v_agregado) then
        raise exception 'El agregado no es válido: 8 caracteres, como 1M1985OR' using errcode = '22023';
      end if;
    elsif nullif(btrim(coalesce(p_paciente ->> 'agregado', '')), '') is not null then
      raise exception 'El agregado requiere NSS' using errcode = '22023';
    end if;

    if v_nss is not null then
      -- Por NSS + agregado, dentro de la unidad (la vecina nunca se encuentra).
      select p.id into v_paciente from public.pacientes p
       where p.unidad_id = v_unidad and p.nss = v_nss and coalesce(p.agregado, '') = coalesce(v_agregado, '')
         and p.fusionado_en_id is null
         for update;
      if v_paciente is null then
        insert into public.pacientes (unidad_id, servicio_id, nss, agregado, nombre_completo, sexo, provisional)
        values (v_unidad, v_servicio, v_nss, v_agregado, v_nombre,
                coalesce(v_sexo, app.agregado_sexo(v_agregado)), v_agregado is null)
        returning id into v_paciente;
      end if;
      -- Si está internado en el servicio, la urgencia es de esa estancia.
      select * into e from public.estancias x
       where x.paciente_id = v_paciente and x.servicio_id = v_servicio and x.egreso_en is null
         and x.invalidada_en is null
         for update;
      if e.id is not null then
        v_edad := coalesce(v_edad, e.edad_al_ingreso);
      end if;
    else
      -- Sin NSS por ahora: paciente provisional (se completa después).
      insert into public.pacientes (unidad_id, servicio_id, nombre_completo, sexo, provisional)
      values (v_unidad, v_servicio, v_nombre, v_sexo, true)
      returning id into v_paciente;
    end if;
  end if;
  if exists (select from public.cirugias c join public.cirugia_urgencias u on u.cirugia_id = c.id
              where c.paciente_id = v_paciente and c.servicio_id = v_servicio and c.estado = 'programada') then
    raise exception 'Este paciente ya tiene una urgencia sin cerrar en el servicio' using errcode = 'P0001';
  end if;

  insert into public.cirugias
    (unidad_id, servicio_id, paciente_id, estancia_id, origen, solicitada_en, solicitante_id, diagnostico_cie10,
     diagnostico_texto, procedimiento_planeado_cie9, procedimiento_planeado_texto, requiere_material,
     prioridad_solicitada, cirujano_id, sangre_paquetes, sangre_tipo, estado)
  values
    (v_unidad, v_servicio, v_paciente, e.id, 'urgencia', v_entrada, v_yo, v_cie10, v_dx_texto, v_cie9, v_op_texto,
     v_requiere, true, v_cirujano, v_paquetes, v_tipo_sangre, 'programada')
  returning id into v_cirugia;

  if v_requiere then
    insert into public.solicitudes_material
      (unidad_id, servicio_id, origen, cirugia_id, estancia_id, nombre, estado, solicitada_por)
    values (v_unidad, v_servicio, 'urgencia', v_cirugia, e.id, v_material, 'solicitado', v_yo);
  end if;

  -- Folio: consecutivo del servicio en el día (de la unidad) en que entró.
  v_dia := app.fecha_local(v_entrada, app.zona_horaria_unidad(v_unidad));
  perform pg_advisory_xact_lock(hashtextextended('folio_urgencia:' || v_servicio || ':' || v_dia, 0));
  select count(*) + 1 into v_n from public.cirugia_urgencias u
   where u.servicio_id = v_servicio and u.folio_texto like 'UR-' || to_char(v_dia, 'YYMMDD') || '-%';
  v_folio := 'UR-' || to_char(v_dia, 'YYMMDD') || '-' || lpad(v_n::text, 2, '0');

  insert into public.cirugia_urgencias
    (unidad_id, servicio_id, cirugia_id, motivo, motivo_texto, edad, entrada_en, guardia, solicitada_por,
     solicitada_en, folio_texto, clave_idempotencia)
  values
    (v_unidad, v_servicio, v_cirugia, v_motivo, v_motivo_texto, v_edad, v_entrada, v_guardia, v_yo,
     v_ahora, v_folio, p_clave);
  return v_cirugia;
end $$;
revoke all on function app.fn_solicitar_urgencia(jsonb, jsonb, uuid) from public, anon, authenticated, service_role;
grant execute on function app.fn_solicitar_urgencia(jsonb, jsonb, uuid) to authenticated;

-- ── 5. Lecturas ──────────────────────────────────────────────────────────────────────────────────
-- Exige una sesión del servicio (jefe o personal) y devuelve el servicio. Interna.
create or replace function app.urgencia_exigir_servicio() returns uuid
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_servicio uuid := app.servicio_id();
begin
  if v_servicio is null or coalesce(app.ambito(), '') not in ('jefe', 'personal') then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  return v_servicio;
end $$;
revoke all on function app.urgencia_exigir_servicio() from public, anon, authenticated, service_role;

-- Una urgencia tal como la ven la lista y el paquete. Interna: el llamador ya la tomó de su servicio.
create or replace function app.urgencia_json(u public.cirugia_urgencias) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object(
    'id', u.id, 'cirugia_id', c.id, 'folio', u.folio_texto, 'estado', c.estado,
    'motivo', u.motivo, 'motivo_texto', app.motivo_urgencia_en_llano(u.motivo, u.motivo_texto),
    'entrada_en', u.entrada_en, 'guardia', u.guardia, 'guardia_texto', app.guardia_en_llano(u.guardia),
    'solicitada_en', u.solicitada_en, 'cerrada_en', c.cerrada_en,
    'paciente', jsonb_build_object(
      'id', p.id, 'nombre', p.nombre_completo, 'nss', p.nss, 'agregado', p.agregado,
      'provisional', p.provisional, 'edad', u.edad, 'sexo', p.sexo, 'tipo_sangre', p.tipo_sangre,
      'estancia_id', e.id, 'cama', e.cama),
    'diagnostico', jsonb_build_object('cie10', c.diagnostico_cie10, 'texto', c.diagnostico_texto),
    'procedimiento', jsonb_build_object('cie9', c.procedimiento_planeado_cie9, 'texto', c.procedimiento_planeado_texto),
    'cirujano', case when cj.id is not null then jsonb_build_object(
      'id', cj.id, 'nombre', cj.nombre_completo,
      'matricula', coalesce((select mb.matricula from public.medicos_base mb where mb.personal_id = cj.id),
                            (select r.matricula from public.residentes r where r.personal_id = cj.id))) end,
    'solicito', jsonb_build_object(
      'id', sp.id, 'nombre', sp.nombre_completo, 'tipo', sp.tipo,
      'matricula', coalesce((select mb.matricula from public.medicos_base mb where mb.personal_id = sp.id),
                            (select r.matricula from public.residentes r where r.personal_id = sp.id)),
      'grado', (select r.grado from public.residentes r where r.personal_id = sp.id)),
    'sangre', case when c.sangre_paquetes is not null then
      jsonb_build_object('paquetes', c.sangre_paquetes, 'tipo', c.sangre_tipo) end,
    'material', (select jsonb_build_object('nombre', m.nombre, 'estado', m.estado)
                   from public.solicitudes_material m
                  where m.cirugia_id = c.id and m.servicio_id = c.servicio_id and m.anulada_en is null))
    from public.cirugias c
    join public.pacientes p on p.id = c.paciente_id and p.unidad_id = c.unidad_id
    left join public.estancias e on e.id = c.estancia_id and e.servicio_id = c.servicio_id
    left join public.personal cj on cj.id = c.cirujano_id and cj.servicio_id = c.servicio_id
    join public.personal sp on sp.id = u.solicitada_por and sp.servicio_id = u.servicio_id
   where c.id = u.cirugia_id and c.servicio_id = u.servicio_id
$$;
revoke all on function app.urgencia_json(public.cirugia_urgencias) from public, anon, authenticated, service_role;

-- Lo que necesita la pantalla «Solicitar cirugía de urgencia»: quién soy, la guardia en curso, los
-- cirujanos del servicio y el censo (para elegir al paciente en un toque, con su diagnóstico y su
-- tipo de sangre precargados).
create or replace function app.urgencia_formulario() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.urgencia_exigir_servicio();
  v_unidad uuid := app.unidad_id();
  v_yo uuid := app.personal_actual();
  v_ahora timestamptz := now();
begin
  return jsonb_build_object(
    'zona', app.zona_horaria_unidad(v_unidad),
    'ahora', v_ahora,
    'guardia', app.guardia_de_la_unidad(v_unidad, v_ahora),
    'guardia_texto', app.guardia_en_llano(app.guardia_de_la_unidad(v_unidad, v_ahora)),
    'yo', (select jsonb_build_object('id', p.id, 'nombre', p.nombre_completo, 'tipo', p.tipo)
             from public.personal p where p.id = v_yo and p.servicio_id = v_servicio),
    'puede', exists (select from public.personal p
                      where p.id = v_yo and p.servicio_id = v_servicio and p.activo
                        and p.tipo in ('jefe', 'medico_base', 'residente')),
    'cirujanos', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'nombre', p.nombre_completo, 'tipo', p.tipo)
                       order by case p.tipo when 'jefe' then 0 else 1 end, p.nombre_completo)
        from public.personal p
       where p.servicio_id = v_servicio and p.activo and p.tipo in ('jefe', 'medico_base')), '[]'::jsonb),
    'censo', coalesce((
      select jsonb_agg(jsonb_build_object(
               'estancia_id', e.id, 'paciente', p.nombre_completo, 'cama', e.cama, 'edad', e.edad_al_ingreso,
               'sexo', p.sexo, 'nss', p.nss, 'agregado', p.agregado, 'tipo_sangre', p.tipo_sangre,
               'diagnostico_cie10', e.diagnostico_cie10, 'diagnostico_texto', e.diagnostico_texto,
               'diagnostico_descripcion', (select d.descripcion from public.cat_diagnosticos d
                                            where d.cie10 = e.diagnostico_cie10),
               'tratante_id', e.medico_tratante_id,
               'urgencia_abierta', exists (
                 select from public.cirugias c join public.cirugia_urgencias u on u.cirugia_id = c.id
                  where c.paciente_id = e.paciente_id and c.servicio_id = v_servicio and c.estado = 'programada'))
             order by e.cama nulls last, p.nombre_completo)
        from public.estancias e
        join public.pacientes p on p.id = e.paciente_id and p.unidad_id = e.unidad_id
       where e.servicio_id = v_servicio and e.unidad_id = v_unidad and e.egreso_en is null
         and e.invalidada_en is null), '[]'::jsonb));
end $$;
revoke all on function app.urgencia_formulario() from public, anon, authenticated, service_role;
grant execute on function app.urgencia_formulario() to authenticated;

-- «Urgencias de la guardia» en «Mi servicio»: las de la guardia en curso y, aparte, las de guardias
-- anteriores (hasta 7 días) que siguen sin cerrar. Solo las del servicio de la sesión.
create or replace function app.urgencias_de_la_guardia() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.urgencia_exigir_servicio();
  v_unidad uuid := app.unidad_id();
  v_guardia date := app.guardia_de_la_unidad(v_unidad, now());
begin
  return jsonb_build_object(
    'zona', app.zona_horaria_unidad(v_unidad),
    'guardia', v_guardia,
    'guardia_texto', app.guardia_en_llano(v_guardia),
    'desde', app.inicio_guardia_unidad(v_unidad, v_guardia),
    'hasta', app.inicio_guardia_unidad(v_unidad, v_guardia + 1),
    'urgencias', coalesce((
      select jsonb_agg(app.urgencia_json(u) order by u.entrada_en desc)
        from public.cirugia_urgencias u
       where u.servicio_id = v_servicio and u.unidad_id = v_unidad and u.guardia = v_guardia), '[]'::jsonb),
    'sin_cerrar', coalesce((
      select jsonb_agg(app.urgencia_json(u) order by u.entrada_en desc)
        from public.cirugia_urgencias u
        join public.cirugias c on c.id = u.cirugia_id and c.servicio_id = u.servicio_id
       where u.servicio_id = v_servicio and u.unidad_id = v_unidad
         and u.guardia < v_guardia and u.guardia >= v_guardia - 7 and c.estado = 'programada'), '[]'::jsonb));
end $$;
revoke all on function app.urgencias_de_la_guardia() from public, anon, authenticated, service_role;
grant execute on function app.urgencias_de_la_guardia() to authenticated;

-- ── 6. Paquete impreso y token del QR ────────────────────────────────────────────────────────────
-- Un token nuevo de cierre para una cirugía del servicio (interna; la llama el paquete, que ya tomó
-- la cirugía de su servicio). 32 bytes aleatorios en base64url; se guarda solo su SHA-256, con el
-- servicio y la unidad (0850), sin caducidad: deja de servir cuando el cierre lo consume (Q3B).
create or replace function app.token_cierre_nuevo(p_cirugia uuid, p_servicio uuid, p_unidad uuid) returns text
language plpgsql security definer
-- extensions va antes de public: en Supabase pgcrypto vive ahí; en local, en public.
set search_path = pg_catalog, extensions, public, pg_temp as $$
declare
  v_token text := translate(encode(gen_random_bytes(32), 'base64'), E'+/=\n', '-_');
begin
  insert into privado.tokens_recurso (tipo, recurso_id, token_hash, servicio_id, unidad_id)
  values ('cierre_cirugia', p_cirugia, pg_catalog.sha256(convert_to(v_token, 'UTF8')), p_servicio, p_unidad);
  return v_token;
end $$;
revoke all on function app.token_cierre_nuevo(uuid, uuid, uuid) from public, anon, authenticated, service_role;

-- Lo que se imprime en el paquete de urgencia (solicitud con QR, laboratorios y, si hay sangre,
-- banco de sangre). Cualquiera del servicio con su nombre. Mientras la cirugía siga sin cerrar trae
-- un token NUEVO para el QR; cerrada, `token` es nulo (el QR ya no sirve). La impresión queda en la
-- bitácora de lecturas. La vecina y otro servicio: «no existe».
create or replace function app.fn_paquete_urgencia(p_cirugia uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_unidad uuid := app.unidad_id();
  u public.cirugia_urgencias;
  c public.cirugias;
  v_token text;
begin
  perform app.urgencia_solicitante(v_servicio);
  select * into u from public.cirugia_urgencias x
   where x.cirugia_id = p_cirugia and x.servicio_id = v_servicio and x.unidad_id = v_unidad;
  if u.id is null then
    raise exception 'Urgencia no encontrada' using errcode = 'P0002';
  end if;
  select * into c from public.cirugias x where x.id = u.cirugia_id and x.servicio_id = v_servicio;
  if c.estado = 'programada' then
    v_token := app.token_cierre_nuevo(c.id, v_servicio, v_unidad);
  end if;
  perform app.registrar_lectura('paquete_urgencia', c.id, case when exists (
    select from auditoria.lecturas l where l.objeto_tipo = 'paquete_urgencia' and l.objeto_id = c.id
                                       and l.servicio_id = v_servicio) then 'reimprimir' else 'exportar' end);
  return app.urgencia_json(u) || jsonb_build_object(
    'token', v_token,
    'hojas', case when c.sangre_paquetes is not null then 3 else 2 end,
    'zona', app.zona_horaria_unidad(v_unidad),
    'servicio', (select s.nombre from public.servicios s where s.id = v_servicio),
    'impreso_por', (select p.nombre_completo from public.personal p where p.id = app.personal_actual()));
end $$;
revoke all on function app.fn_paquete_urgencia(uuid) from public, anon, authenticated, service_role;
grant execute on function app.fn_paquete_urgencia(uuid) to authenticated;

-- 0824 · Acceso: una clave de los PIN equivocada no castiga a nadie, y los fallos del código de 4 se
-- cuentan por código durante toda su vida (auditoría de arranque, docs/especificacion/origen/
-- acceso.md «Arranque y auditoría externa (10 dic 2026, noche)», hallazgos G2 y G3).
--
-- ═══ G2 · Clave del servidor (pimienta) equivocada o perdida ═══════════════════════════════════
-- Hasta 0823, si ACCESO_PIMIENTA cambiaba sin pasar la anterior a ACCESO_PIMIENTA_ANTERIOR (o se
-- perdía y se ponía otra), cada intento LEGÍTIMO contaba como fallo: pausaba, a los 10 apagaba el
-- PIN, avisaba a la persona, alimentaba el tope del hospital y anulaba códigos.
--
-- 1. app.comprobar_pin: cada PIN de 6 guarda la versión de la pimienta con la que se creó (0815).
--    Si esa versión no es la vigente ni la anterior que trae la petición, el intento NO se compara
--    (un bcrypt ficticio, para el mismo tiempo) ni cuenta: no suma fallos, no pausa, no apaga, no
--    avisa a la persona ni alimenta el tope del hospital. Responde 'configuracion', registra
--    'pimienta_desconocida' (solo las versiones, que no revelan la clave) y avisa a la jefatura (un
--    aviso por hora y servicio). Excepciones, como antes: el PIN de 4 (v1, sin pimienta), los PIN de
--    6 guardados antes de 0815 (versión 1: se tratan como de la vigente) y el prehash sin versión
--    (las pruebas SQL). Las funciones que lo llaman (entrar_con_pin, fn_desbloquear_con_pin,
--    fn_desbloquear_piso, fn_cambiar_pin) devuelven el resultado tal cual.
-- 2. Códigos de un solo uso: la huella (HMAC de la pimienta) no llevaba versión. Ahora el servidor
--    la manda detrás de cada huella, en 2 bytes (big endian):
--      al crear:   huella(32) ‖ versión(2)                         → 34 bytes
--      al buscar:  huella(32) ‖ v(2) [‖ huella_anterior(32) ‖ v_anterior(2)] → 34 o 68 bytes
--    Las formas sin versión (32 al crear; 32 o 64 al buscar) siguen valiendo (pruebas, contrato con
--    Quirófano). privado.codigos_acceso.pimienta_version guarda la versión (nula: código creado sin
--    ella). Si TODOS los códigos vigentes de la persona son de una versión que la petición no trae,
--    no se cuenta nada: 'configuracion', evento y aviso a la jefatura, como el PIN. Un código sin
--    versión (creado por una llamada vieja) no se puede distinguir: cuenta como antes, pero el daño
--    se limita a ese código (5 intentos, la jefatura manda otro) y el tope de la unidad (abajo) le
--    avisa a la jefatura el mismo día.
--    app.fn_alta_colegiada_en_bloque y app.fn_alta_proveedores_en_bloque (MISMA firma y resultado)
--    aceptan en «huella» 64 hex (sin versión) o 68 (con versión).
--
-- ═══ G3 · Código de 4 adivinable poco a poco ═══════════════════════════════════════════════════
-- 0817 reiniciaba cada día la cuenta de fallos de la persona: 4 intentos hoy, 4 mañana… sin anular
-- nunca. Ahora:
-- 3. privado.codigos_acceso.fallos: cada código equivocado suma 1 a CADA código vigente de esa
--    persona (cualquiera pudo ser el blanco). Sin reinicio: el quinto fallo de la vida de un código
--    lo anula para siempre (anulado_motivo 'fallos'; evento y avisos como en 0817). Un código nuevo
--    empieza en cero. privado.codigo_fallos deja de usarse.
-- 4. Persona sin código vigente (o que no existe, o de otra unidad): misma respuesta y mismo
--    trabajo, con su cuenta en privado.limites_intentos ('codigo_persona:<unidad>:<persona>') que
--    tampoco se reinicia cada día: dura 8 días desde su primer fallo (más que el código más largo,
--    7 días). La limpia la tarea diaria (0825).
-- 5. Tope diario por unidad: al llegar a 30 códigos equivocados en el día (UTC) en una unidad, se
--    registra 'tope_codigos' y se avisa (urgente) a la jefatura de cada servicio de la unidad, una
--    vez por día. Solo avisa: no detiene la entrada (un atacante no puede dejar sin alta a todo el
--    hospital). 30: un día de altas de 100 personas con algún error de dedo da muy por debajo; un
--    ataque que reparta 4 intentos por persona para no anular llega a 30 con 8 personas.
--
-- El código sigue siendo de 4 números (decisión firme del dueño, 10 dic).

do $$ begin perform app.agregar_tipos_evento_acceso(array['pimienta_desconocida', 'tope_codigos']); end $$;

-- ── Columnas ───────────────────────────────────────────────────────────────────
alter table privado.codigos_acceso
  add column pimienta_version smallint check (pimienta_version between 2 and 32767),
  add column fallos smallint not null default 0 check (fallos between 0 and 5);

-- ── Las partes de una huella de código ─────────────────────────────────────────
-- 32 | 64 (sin versión, como 0815) o 34 | 68 (con versión). Otra forma: 22023.
create or replace function app.huella_partes(p_huella bytea,
                                             out vigente bytea, out version smallint,
                                             out anterior bytea, out version_anterior smallint)
language plpgsql immutable set search_path = pg_catalog, pg_temp as $$
declare
  n integer := coalesce(octet_length(p_huella), 0);
begin
  if n = 32 then
    vigente := p_huella;
  elsif n = 64 then
    vigente := substring(p_huella from 1 for 32);
    anterior := substring(p_huella from 33 for 32);
  elsif n in (34, 68) then
    vigente := substring(p_huella from 1 for 32);
    version := (get_byte(p_huella, 32) * 256 + get_byte(p_huella, 33))::smallint;
    if n = 68 then
      anterior := substring(p_huella from 35 for 32);
      version_anterior := (get_byte(p_huella, 66) * 256 + get_byte(p_huella, 67))::smallint;
    end if;
  else
    raise exception 'Código con formato inválido' using errcode = '22023';
  end if;
  if (version is not null and version not between 2 and 32767)
     or (version_anterior is not null and (version_anterior not between 2 and 32767
                                           or version_anterior = version)) then
    raise exception 'Código con formato inválido' using errcode = '22023';
  end if;
end $$;
revoke all on function app.huella_partes(bytea) from public, anon, authenticated, service_role;

-- ── 1. Comprobar el PIN (parte de 0815) ────────────────────────────────────────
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
  v_vig text;
  v_ver smallint;
  v_ant text;
  v_ver_ant smallint;
  v_rehacer boolean := false;
  v_ajena boolean := false;
begin
  if p_clase is null or p_clase not in ('propio', 'otros') then
    raise exception 'Clase de intento inválida' using errcode = '22023';
  end if;
  if p_pin_v1 is null then
    select x.vigente, x.version, x.anterior, x.version_anterior into v_vig, v_ver, v_ant, v_ver_ant
      from app.prehash_partes(p_prehash) x;
    v_intento := v_vig;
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
      -- 0824: su PIN se guardó con una pimienta que la petición no trae (ni vigente ni anterior).
      -- Con el prehash sin versión (v 1) o un PIN de antes de 0815 (versión 1) no se puede saber.
      v_ajena := p_pin_v1 is null and v_ver <> 1 and k.pimienta_version <> 1
                 and k.pimienta_version <> v_ver
                 and (v_ver_ant is null or k.pimienta_version <> v_ver_ant);
      if not v_ajena then
        v_hash := k.hash;
        if p_pin_v1 is null and v_ant is not null and k.pimienta_version = v_ver_ant then
          v_intento := v_ant;
          v_rehacer := true;
        elsif p_pin_v1 is null and k.pimienta_version = 1 and v_ver <> 1 then
          v_rehacer := true;
        end if;
      end if;
    end if;
  end if;

  -- Siempre un bcrypt, real o ficticio (también con la pimienta ajena: el mismo tiempo).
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

  if v_ajena then
    -- No es un intento fallido: el servidor no tiene la clave con la que se guardó este PIN.
    perform app.registrar_evento_acceso(p.servicio_id, 'pimienta_desconocida', p.id, null,
      format('PIN guardado con la versión %s de la clave; el servidor trae %s%s', k.pimienta_version,
             v_ver, case when v_ver_ant is not null then ' y ' || v_ver_ant else '' end));
    perform app.fn_notificar(p.servicio_id, 'pimienta_desconocida', 'urgente',
      'La entrada con PIN falla por la configuración del servidor',
      'pimienta_desconocida:' || p.servicio_id::text || ':' || to_char(now() at time zone 'UTC', 'YYYYMMDDHH24'),
      'Los PIN se guardaron con una clave (ACCESO_PIMIENTA) que el servidor ya no tiene. Revisa la clave en Vercel; si se perdió, manda a cada quien un código para crear su PIN nuevo.');
    return 'configuracion';
  end if;

  if v_ok then
    update privado.pin_fallos x
       set fallos_tanda = 0, tandas = 0, fallos_desde_ok = 0, pausado_hasta = null, actualizado_en = now()
     where x.personal_id = p.id and x.clase = p_clase;
    if v_rehacer then
      update privado.pines x
         set hash = case when v_intento = v_vig then x.hash else crypt(v_vig, gen_salt('bf', 10)) end,
             pimienta_version = v_ver
       where x.personal_id = p.id and x.version = 2;
    end if;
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

-- ── 2. Guardar un código, con su versión ───────────────────────────────────────
create or replace function app.guardar_codigo(p public.personal, p_tipo text, p_huella bytea, p_creado_por uuid)
returns timestamptz
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_vence timestamptz := now() + case p_tipo when 'alta' then interval '7 days' else interval '10 minutes' end;
  h record;
begin
  if p_huella is null or octet_length(p_huella) not in (32, 34) then
    raise exception 'Código con formato inválido' using errcode = '22023';
  end if;
  h := app.huella_partes(p_huella);
  update privado.codigos_acceso c set anulado_en = now()
   where c.personal_id = p.id and c.servicio_id = p.servicio_id and c.tipo = p_tipo
     and c.usado_en is null and c.anulado_en is null;
  insert into privado.codigos_acceso
    (unidad_id, servicio_id, personal_id, tipo, huella, pimienta_version, creado_por, vence_en)
  values (p.unidad_id, p.servicio_id, p.id, p_tipo, h.vigente, h.version, p_creado_por, v_vence);
  return v_vence;
end $$;

-- ── Frenos del intento (parte de 0815): las formas con versión ─────────────────
create or replace function app.intento_de_codigo(p_unidad uuid, p_huella bytea, p_equipo bytea)
returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if p_equipo is null or octet_length(p_equipo) <> 32 then
    raise exception 'Equipo inválido' using errcode = '22023';
  end if;
  perform app.huella_partes(p_huella);
  if p_unidad is null then
    return;
  end if;
  if not app.registrar_intento('codigo:' || p_unidad::text || ':' || encode(p_equipo, 'hex'), 20,
                               interval '10 minutes')
     or not app.registrar_intento('codigo_unidad:' || p_unidad::text, 600, interval '1 hour') then
    raise exception 'Demasiados intentos' using errcode = '54000';
  end if;
end $$;

-- ── Cuenta que dura desde su primer fallo (no se reinicia cada día) ────────────
-- Interna. Suma 1 a la cuenta de esa clave (privado.limites_intentos; la ventana guarda cuándo fue
-- el primer fallo) y la devuelve; si el primer fallo es más viejo que p_dura, empieza de nuevo.
-- Con candado por clave: los intentos simultáneos se forman.
create or replace function app.contar_desde_el_primero(p_clave text, p_dura interval)
returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  l privado.limites_intentos;
  v_total integer;
begin
  perform pg_advisory_xact_lock(hashtextextended('limite:' || p_clave, 0));
  select * into l from privado.limites_intentos x where x.clave = p_clave order by x.ventana desc;
  if l.clave is null or l.ventana < now() - p_dura then
    delete from privado.limites_intentos x where x.clave = p_clave;
    insert into privado.limites_intentos (clave, ventana, conteo) values (p_clave, now(), 1);
    return 1;
  end if;
  update privado.limites_intentos x set conteo = x.conteo + 1
   where x.clave = p_clave and x.ventana = l.ventana
  returning x.conteo into v_total;
  return v_total;
end $$;
revoke all on function app.contar_desde_el_primero(text, interval) from public, anon, authenticated, service_role;

-- La misma cuenta, sin sumar (0 si no hay o ya caducó). Interna.
create or replace function app.cuenta_desde_el_primero(p_clave text, p_dura interval)
returns integer
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(sum(x.conteo), 0)::integer from privado.limites_intentos x
   where x.clave = p_clave and x.ventana >= now() - p_dura
$$;
revoke all on function app.cuenta_desde_el_primero(text, interval) from public, anon, authenticated, service_role;

-- ── 3–5. Comprobar el código (parte de 0817) ───────────────────────────────────
create or replace function app.comprobar_codigo(p_unidad uuid, p_persona uuid, p_huella bytea,
                                                out resultado text, out codigo_id uuid,
                                                out nombre text, out tipo text, out restantes integer)
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c_tope_unidad constant integer := 30;
  h record;
  p public.personal;
  k privado.codigos_acceso;
  v_versiones smallint[];
  v_vigentes integer := 0;
  v_ajenos integer := 0;
  v_fallos integer;
  v_anulados integer;
  v_del_dia integer;
  v_marca text := to_char(now() at time zone 'UTC', 'YYYYMMDDHH24MISSMS');
  s record;
begin
  h := app.huella_partes(p_huella);
  if p_unidad is null then
    resultado := 'incorrecto';
    restantes := 4;
    return;
  end if;
  v_versiones := array_remove(array[h.version, h.version_anterior], null);
  if p_persona is not null then
    select x.* into p from public.personal x
     where x.id = p_persona and x.unidad_id = p_unidad and x.activo
       and app.persona_de_entrada(x.id, p_unidad)
       and (app.fin_de_acceso(x.id) is null or app.fin_de_acceso(x.id) >= app.hoy_del_servicio(x.servicio_id));
  end if;
  if p.id is not null then
    -- Solo los de ESA persona. El vigente si lo hay; si no, el más reciente con esa huella (la
    -- primera fila del orden: plpgsql toma esa).
    select c.* into k from privado.codigos_acceso c
     where c.personal_id = p.id and c.servicio_id = p.servicio_id and c.unidad_id = p_unidad
       and (c.huella = h.vigente or c.huella = h.anterior)
     order by (c.usado_en is null and c.anulado_en is null) desc, c.creado_en desc;
  end if;

  if k.id is not null then
    if k.anulado_en is not null then
      resultado := case when k.anulado_motivo = 'fallos' then 'anulado' else 'vencido' end;
    elsif k.usado_en is not null or (k.tipo = 'alta' and app.tiene_pin_v2(p.id)) then
      resultado := 'usado';
    elsif k.vence_en <= now() then
      resultado := 'vencido';
    else
      resultado := 'ok';
      codigo_id := k.id;
      nombre := p.nombre_completo;
      tipo := k.tipo;
    end if;
    if resultado = 'anulado' then
      restantes := 0;
    end if;
    return;
  end if;

  if p.id is not null then
    -- Sus códigos vigentes y, de ellos, los de una pimienta que la petición no trae.
    select count(*), count(*) filter (where cardinality(v_versiones) > 0 and c.pimienta_version is not null
                                            and c.pimienta_version <> all (v_versiones))
      into v_vigentes, v_ajenos
      from privado.codigos_acceso c
     where c.personal_id = p.id and c.servicio_id = p.servicio_id and c.unidad_id = p_unidad
       and c.usado_en is null and c.anulado_en is null and c.vence_en > now();
    if v_vigentes > 0 and v_ajenos = v_vigentes then
      -- No es un intento fallido: el servidor no tiene la clave con la que se crearon sus códigos.
      perform app.registrar_evento_acceso(p.servicio_id, 'pimienta_desconocida', p.id, null,
        format('código de un solo uso creado con otra versión de la clave; el servidor trae %s',
               array_to_string(v_versiones, ' y ')));
      perform app.fn_notificar(p.servicio_id, 'pimienta_desconocida', 'urgente',
        'La entrada con código falla por la configuración del servidor',
        'pimienta_desconocida:' || p.servicio_id::text || ':' || to_char(now() at time zone 'UTC', 'YYYYMMDDHH24'),
        'Los códigos se crearon con una clave (ACCESO_PIMIENTA) que el servidor ya no tiene. Revisa la clave en Vercel o manda códigos nuevos.');
      resultado := 'configuracion';
      return;
    end if;
  end if;

  -- Tope diario de la unidad: solo avisa (una vez por día y servicio).
  insert into privado.limites_intentos as l (clave, ventana, conteo)
  values ('codigo_fallos_unidad:' || p_unidad::text, date_trunc('day', now(), 'UTC'), 1)
  on conflict on constraint limites_intentos_pkey do update set conteo = l.conteo + 1
  returning l.conteo into v_del_dia;
  if v_del_dia = c_tope_unidad then
    for s in select x.id from public.servicios x where x.unidad_id = p_unidad and x.activo order by x.id loop
      perform app.registrar_evento_acceso(s.id, 'tope_codigos', null, null,
        format('%s códigos equivocados hoy en el hospital', c_tope_unidad));
      perform app.fn_notificar(s.id, 'tope_codigos', 'urgente',
        'Muchos códigos equivocados hoy en el hospital',
        'tope_codigos:' || p_unidad::text || ':' || to_char(now() at time zone 'UTC', 'YYYYMMDD'),
        'Alguien podría estar probando códigos. Si nadie puede entrar con su código, revisa la clave de los PIN del servidor; si no, manda códigos nuevos a quien no ha entrado.');
    end loop;
  end if;

  if p.id is not null and v_vigentes > v_ajenos then
    -- Fallo contra sus códigos vigentes (los de su pimienta o sin versión): cada uno suma, sin
    -- reinicio. El quinto de un código lo anula para siempre (con candado de cada fila: cinco a la
    -- vez anulan una vez).
    with u as (
      update privado.codigos_acceso c set fallos = least(c.fallos + 1, 5)
       where c.personal_id = p.id and c.servicio_id = p.servicio_id and c.unidad_id = p_unidad
         and c.usado_en is null and c.anulado_en is null and c.vence_en > now()
         and not (cardinality(v_versiones) > 0 and c.pimienta_version is not null
                  and c.pimienta_version <> all (v_versiones))
      returning c.fallos)
    -- Sin filas (otra petición las anuló al mismo tiempo): ya está anulado.
    select coalesce(max(u.fallos), 5) into v_fallos from u;
    perform app.registrar_evento_acceso(p.servicio_id, 'codigo_fallido', p.id, null,
                                        format('intento %s de 5', v_fallos));
    if v_fallos >= 5 then
      update privado.codigos_acceso c set anulado_en = now(), anulado_motivo = 'fallos'
       where c.personal_id = p.id and c.servicio_id = p.servicio_id and c.unidad_id = p_unidad
         and c.usado_en is null and c.anulado_en is null and c.fallos >= 5;
      get diagnostics v_anulados = row_count;
      if v_anulados > 0 then
        perform app.registrar_evento_acceso(p.servicio_id, 'codigo_anulado_fallos', p.id, null,
                                            '5 intentos fallidos con su código');
        perform app.fn_notificar(p.servicio_id, 'codigo_anulado', 'atencion',
          format('Anulamos el código de %s', p.nombre_completo),
          'codigo_anulado:jefatura:' || p.id::text || ':' || v_marca,
          'Hubo 5 intentos fallidos con su código. Mándale uno nuevo.', null, 'personal', p.id);
        if exists (select from public.sesiones_dispositivo x
                    where x.personal_declarado_id = p.id and x.servicio_id = p.servicio_id
                      and x.nombre_fijo and x.revocada_en is null) then
          perform app.fn_notificar(p.servicio_id, 'codigo_anulado', 'atencion',
            'Anulamos tu código para entrar',
            'codigo_anulado:persona:' || p.id::text || ':' || v_marca,
            'Hubo 5 intentos fallidos con tu código. ¿No fuiste tú? Avisa a la jefatura.', p.id,
            'personal', p.id);
        end if;
      end if;
      resultado := 'anulado';
      restantes := 0;
      return;
    end if;
  else
    -- Sin código vigente, inexistente o de otra unidad: misma respuesta, su propia cuenta (8 días).
    v_fallos := app.contar_desde_el_primero(
      'codigo_persona:' || p_unidad::text || ':' || coalesce(p_persona::text, '-'), interval '8 days');
    if p.id is not null then
      perform app.registrar_evento_acceso(p.servicio_id, 'codigo_fallido', p.id, null,
                                          format('intento %s de 5 (sin código vigente)', v_fallos));
    end if;
    if v_fallos >= 5 then
      update privado.limites_intentos l set conteo = 0
       where l.clave = 'codigo_persona:' || p_unidad::text || ':' || coalesce(p_persona::text, '-');
      resultado := 'anulado';
      restantes := 0;
      return;
    end if;
  end if;
  resultado := 'incorrecto';
  restantes := 5 - v_fallos;
end $$;

-- ── Alta en bloque de la colegiada (parte de 0816): huella con o sin versión ───
create or replace function app.fn_alta_colegiada_en_bloque(p_personas jsonb)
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
  v_tels_crudos text[] := '{}';
  v_tels text[];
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
  for i in 0 .. v_n - 1 loop
    e := p_personas -> i;
    if jsonb_typeof(e) <> 'object'
       or coalesce(e ->> 'referencia', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       or coalesce(e ->> 'grupo', '') not in ('colegiada_medico', 'colegiada_asistente')
       or coalesce(e ->> 'huella', '') !~ '^[0-9a-f]{64}([0-9a-f]{4})?$'
       or length(btrim(regexp_replace(coalesce(e ->> 'nombre', ''), '\s+', ' ', 'g'))) not between 3 and 200
       or length(btrim(coalesce(e ->> 'servicio_origen_nombre', ''))) > 120
       or coalesce(jsonb_typeof(e -> 'telefono'), 'null') not in ('string', 'null') then
      raise exception 'Persona % con datos inválidos', i + 1 using errcode = '22023';
    end if;
    v_refs := v_refs || (e ->> 'referencia')::uuid;
    v_nombres := v_nombres || btrim(regexp_replace(e ->> 'nombre', '\s+', ' ', 'g'));
    v_grupos := v_grupos || (e ->> 'grupo');
    v_origenes := v_origenes
      || nullif(btrim(regexp_replace(coalesce(e ->> 'servicio_origen_nombre', ''), '\s+', ' ', 'g')), '');
    v_huellas := v_huellas || decode(e ->> 'huella', 'hex');
    v_tels_crudos := v_tels_crudos || (e ->> 'telefono');
  end loop;
  if (select count(distinct x) from unnest(v_refs) x) <> v_n then
    raise exception 'Hay referencias repetidas en la lista' using errcode = '22023';
  end if;
  v_tels := app.telefonos_de_la_lista(v_tels_crudos, v_n, 'Persona');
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
    if v_tels[i] is not null then
      begin
        perform app.guardar_telefono(p, v_tels[i], m.id);
      exception when unique_violation then
        raise exception 'Persona %: ese teléfono ya es de otra persona del servicio', i using errcode = '22023';
      end;
    end if;
    personal_id := p.id;
    vence_en := app.guardar_codigo(p, 'alta', v_huellas[i], m.id);
    ya_existia := false;
    perform app.registrar_evento_acceso(v_anfitrion, 'colegiada_alta', p.id, null, v_grupos[i], auth.uid());
    perform app.registrar_evento_acceso(v_anfitrion, 'codigo_alta_creado', p.id, null, 'Alta de la colegiada',
                                        auth.uid());
    return next;
  end loop;
end $$;

-- ── Alta en bloque de proveedores (parte de 0819): huella con o sin versión ────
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
  for i in 0 .. v_n - 1 loop
    e := p_personas -> i;
    if jsonb_typeof(e) <> 'object'
       or coalesce(e ->> 'huella', '') !~ '^[0-9a-f]{64}([0-9a-f]{4})?$'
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
  perform pg_advisory_xact_lock(hashtextextended('alta_proveedores:' || v_servicio::text, 0));

  for i in 1 .. v_n loop
    orden := i;
    -- El más antiguo con ese nombre (plpgsql toma la primera fila del orden).
    select x.* into v_existente from public.personal x
     where x.servicio_id = v_servicio and x.unidad_id = v_unidad and x.activo and x.tipo = 'proveedor'
       and app.nombre_normalizado(x.nombre_completo) = app.nombre_normalizado(v_nombres[i])
     order by x.creado_en, x.id;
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

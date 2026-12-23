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
--    app.fn_alta_colegiada_en_bloque y app.fn_alta_proveedores_en_bloque NO cambian (contrato con
--    Quirófano): su «huella» sigue siendo de 64 hex, sin versión; esos códigos cuentan como antes.
--    Los códigos VIVOS sin versión que haya al aplicar esta migración se anulan (anulado_motivo
--    'clave'): la jefatura manda otro, ya con versión. Así, tras 0824, solo pueden quedar sin versión
--    los de las altas en bloque de colegiada y proveedores.
--    Versión 1 de un PIN: la pone 0802 a un prehash sin versión, que solo mandan las pruebas SQL; la
--    app manda la versión desde 0815, y 0802–0815 se desplegaron juntas (develop, PR #71), así que en
--    un despliegue real no hay PIN de versión 1. Si alguno existiera, se compara como siempre (no se
--    puede saber de qué pimienta es).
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
-- 5. Tope diario por unidad: al llegar a 30 códigos equivocados en el día (de la zona de la unidad) se
--    registra 'tope_codigos' y se avisa (urgente) a la jefatura de cada servicio de la unidad, una
--    vez por día. Solo avisa: no detiene la entrada (un atacante no puede dejar sin alta a todo el
--    hospital). 30: un día de altas de 100 personas con algún error de dedo da muy por debajo; un
--    ataque que reparta 4 intentos por persona para no anular llega a 30 con 8 personas.
--
-- 6. Listas de la jefatura (app.accesos_del_servicio, de 0817, y app.proveedores_del_servicio, de
--    0820; MISMAS firmas): «Código anulado: mándale otro» también con el motivo 'clave' (antes
--    solo 'fallos', y quien escribía un código anulado por la clave veía «vencido» sin que la
--    jefatura lo distinguiera). Solo cambia esa condición.
-- 7. app.version_de_codigos_nuevos(p_huellas bytea[], p_version smallint) → integer   [service_role]
--    (tercera y cuarta auditoría, E y H). Las altas en bloque de colegiada y proveedores no cambian
--    (contrato con Quirófano: su «huella» es de 64 hex y la regex de 0816/0819 rechaza 68), así que
--    NUESTRO servidor, justo después de un alta en bloque (con la sesión del moderador o de la
--    jefatura ya comprobada), le pone a esos códigos la versión de SU pimienta. Solo con la clave de
--    servicio: nadie más puede marcar una versión falsa (que haría que los fallos contra ese código no
--    contaran). Sin ids: las huellas (HMAC que solo el servidor calcula) bastan; solo los vivos, sin
--    versión y creados en los últimos 10 minutos. Devuelve cuántos marcó.
--
-- El código sigue siendo de 4 números (decisión firme del dueño, 10 dic).

do $$ begin perform app.agregar_tipos_evento_acceso(array['pimienta_desconocida', 'tope_codigos']); end $$;

-- ── Columnas ───────────────────────────────────────────────────────────────────
alter table privado.codigos_acceso
  add column pimienta_version smallint check (pimienta_version between 2 and 32767),
  add column fallos smallint not null default 0 check (fallos between 0 and 5),
  drop constraint codigos_acceso_anulado_motivo_check,
  add constraint codigos_acceso_anulado_motivo_check check (anulado_motivo in ('fallos', 'formato', 'clave'));
-- Los vivos de antes no traen versión: se anulan (la jefatura manda otro). Tercera auditoría: con
-- aviso a la jefatura de cada servicio (cuántos) y, en sus listas, «Código anulado: mándale otro»
-- (abajo, 6).
do $$
declare
  r record;
begin
  for r in
    with anulados as (
      update privado.codigos_acceso set anulado_en = now(), anulado_motivo = 'clave'
       where usado_en is null and anulado_en is null
      returning servicio_id)
    select a.servicio_id, count(*) as n from anulados a group by a.servicio_id order by a.servicio_id
  loop
    perform app.fn_notificar(r.servicio_id, 'codigo_anulado', 'atencion',
      case when r.n = 1 then 'Anulamos 1 código para entrar' else format('Anulamos %s códigos para entrar', r.n) end,
      'codigos_anulados_clave:' || r.servicio_id::text,
      'Se crearon antes de un cambio de seguridad y ya no sirven. En Accesos aparecen como «Código anulado»: mándales otro.');
  end loop;
end $$;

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
-- 0825 (frenos por origen) le pasa p_origen_frenado: ese fallo NO cuenta para la persona (ni pausa,
-- ni apagado, ni tope del hospital; tercera auditoría: antes sí sumaba al apagado y desde una sola
-- IP se apagaban PIN ajenos en segundos). Al apagar un PIN (10 fallos libres) se avisa a la persona
-- y, desde la tercera auditoría, también a la jefatura. Cambia la firma: se reemplaza.
drop function app.comprobar_pin(uuid, text, text, text);
create function app.comprobar_pin(p_persona uuid, p_clase text, p_prehash text,
                                  p_pin_v1 text default null, p_origen_frenado boolean default false)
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
    -- Candados en el orden de quien define o restablece un PIN: primero privado.pines, luego
    -- privado.pin_fallos (cuarta auditoría, G: al revés se cruzaban).
    select * into k from privado.pines x where x.personal_id = p.id for update;
    insert into privado.pin_fallos (personal_id, unidad_id, servicio_id, clase)
    values (p.id, p.unidad_id, p.servicio_id, p_clase)
    on conflict (personal_id, clase) do nothing;
    select * into f from privado.pin_fallos x
     where x.personal_id = p.id and x.clase = p_clase
       for update;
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

  -- Fallo desde un origen frenado (0825): no cuenta para nada de la persona (ni pausa, ni apagado,
  -- ni tope del hospital). Lo acota el freno de 0825 (cuándo se comprueba), no la persona.
  if coalesce(p_origen_frenado, false) then
    perform app.registrar_evento_acceso(p.servicio_id, 'pin_fallido', p.id, null,
      'clase ' || p_clase || ' · origen frenado');
    return 'incorrecto';
  end if;
  f.fallos_tanda := f.fallos_tanda + 1;
  f.fallos_desde_ok := f.fallos_desde_ok + 1;
  -- El tope del hospital cuenta solo 'clase otros' exacto.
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
      -- Tercera auditoría: también la jefatura (antes solo la persona).
      perform app.fn_notificar(p.servicio_id, 'pin_apagado', 'atencion',
        format('Apagamos el PIN de %s', p.nombre_completo),
        'pin_apagado:jefatura:' || p.id::text || ':' || to_char(now() at time zone 'UTC', 'YYYYMMDDHH24MISS'),
        'Hubo 10 intentos fallidos con su nombre desde equipos desconocidos. Tendrá que crear uno nuevo; si no puede con su huella, mándale un código.',
        null, 'personal', p.id);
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
revoke all on function app.comprobar_pin(uuid, text, text, text, boolean) from public, anon, authenticated, service_role;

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
  v_zona text;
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

  -- Tope diario de la unidad: solo avisa (una vez por día y servicio). El día es el de la zona de la
  -- unidad (cuarta auditoría, L: antes, medianoche UTC).
  v_zona := coalesce((select u.zona_horaria from public.unidades u where u.id = p_unidad),
                     app.zona_horaria_de_fabrica());
  insert into privado.limites_intentos as l (clave, ventana, conteo)
  values ('codigo_fallos_unidad:' || p_unidad::text, date_trunc('day', now(), v_zona), 1)
  on conflict on constraint limites_intentos_pkey do update set conteo = l.conteo + 1
  returning l.conteo into v_del_dia;
  if v_del_dia = c_tope_unidad then
    for s in select x.id from public.servicios x where x.unidad_id = p_unidad and x.activo order by x.id loop
      perform app.registrar_evento_acceso(s.id, 'tope_codigos', null, null,
        format('%s códigos equivocados hoy en el hospital', c_tope_unidad));
      perform app.fn_notificar(s.id, 'tope_codigos', 'urgente',
        'Muchos códigos equivocados hoy en el hospital',
        'tope_codigos:' || p_unidad::text || ':' || to_char(now() at time zone v_zona, 'YYYYMMDD'),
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

-- ── 6. Listas de la jefatura: «Código anulado» también por la clave ───────────
-- (Copia de 0817 y 0820; solo cambia «anulado_motivo = 'fallos'» por «in ('fallos', 'clave')».)
create or replace function app.accesos_del_servicio()
returns table (personal_id uuid, nombre text, grupo text, estado text, tiene_pin boolean,
               codigo_tipo text, codigo_vence_en timestamptz, fin_acceso date,
               ultimo_ingreso timestamptz, equipos integer, falta_foto boolean,
               codigo_vencio_en timestamptz, tiene_telefono boolean, telefono_tapado text,
               envio_canal text, envio_estado text, envio_en timestamptz)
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
             cv.id as c_id, cv.tipo as c_tipo, cv.vence_en as c_vence,
             (select case when a.vence_en < now() then a.vence_en end from privado.codigos_acceso a
               where a.personal_id = x.id and a.servicio_id = v_servicio and a.tipo = 'alta'
                 and a.anulado_en is null and a.usado_en is null
               order by a.creado_en desc limit 1) as alta_vencio,
             (select a.anulado_motivo in ('fallos', 'clave') from privado.codigos_acceso a
               where a.personal_id = x.id and a.servicio_id = v_servicio and a.unidad_id = v_unidad
               order by a.creado_en desc limit 1) as anulado_fallos,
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
                        and f.confirmada_en is not null and f.retirada_en is null) as con_foto,
             (select t.telefono from privado.telefonos_personal t
               where t.personal_id = x.id and t.servicio_id = v_servicio and t.unidad_id = v_unidad) as tel
        from personas x
        left join privado.pines k on k.personal_id = x.id
        left join lateral (
          select a.id, a.tipo, a.vence_en from privado.codigos_acceso a
           where a.personal_id = x.id and a.servicio_id = v_servicio
             and a.usado_en is null and a.anulado_en is null and a.vence_en > now()
           order by a.creado_en desc limit 1) cv on true
    )
    select d.id, d.nombre_completo, d.tipo,
           case when d.c_id is null and coalesce(d.anulado_fallos, false)
                     and not (coalesce(d.con_v2, false) and not d.apagado) then 'codigo_anulado'
                when coalesce(d.con_v2, false) and d.apagado then 'pin_apagado'
                when not coalesce(d.con_v2, false) and d.alta_vencio is not null then 'codigo_vencido'
                when not coalesce(d.con_v2, false) then 'falta_pin'
                when d.fin is not null then 'termina_rotacion'
                else 'activo' end,
           coalesce(d.con_v2, false) and not coalesce(d.apagado, false),
           d.c_tipo, d.c_vence, d.fin,
           nullif(greatest(coalesce(d.uso_equipos, '-infinity'), coalesce(d.uso_piso, '-infinity')), '-infinity'),
           d.n_equipos, d.tipo = 'residente' and not d.con_foto,
           case when not coalesce(d.con_v2, false) then d.alta_vencio end,
           d.tel is not null, app.telefono_tapado(d.tel),
           ev.canal, ev.estado, ev.creado_en
      from datos d
      left join lateral (
        select e.canal, e.estado, e.creado_en from public.envios_codigo e
         where e.codigo_id = d.c_id and e.servicio_id = v_servicio
         order by e.creado_en desc limit 1) ev on true
     order by d.nombre_completo, d.id;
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
             (select a.anulado_motivo in ('fallos', 'clave') from privado.codigos_acceso a
               where a.personal_id = p.id and a.servicio_id = v_servicio and a.unidad_id = v_unidad
               order by a.creado_en desc limit 1) as anulado_fallos,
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
                when d.c_id is null and coalesce(d.anulado_fallos, false)
                     and not (coalesce(d.con_v2, false) and not d.apagado) then 'codigo_anulado'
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

-- ── 7. La versión de los códigos de un alta en bloque ──────────────────────────
create or replace function app.version_de_codigos_nuevos(p_huellas bytea[], p_version smallint)
returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_marcados integer;
begin
  if p_version is null or p_version not between 2 and 32767 or p_huellas is null
     or cardinality(p_huellas) not between 1 and 200
     or exists (select from unnest(p_huellas) h where h is null or octet_length(h) <> 32) then
    raise exception 'Huellas o versión inválidas' using errcode = '22023';
  end if;
  update privado.codigos_acceso c set pimienta_version = p_version
   where c.huella = any (p_huellas) and c.pimienta_version is null
     and c.usado_en is null and c.anulado_en is null and c.creado_en > now() - interval '10 minutes';
  get diagnostics v_marcados = row_count;
  return v_marcados;
end $$;
revoke all on function app.version_de_codigos_nuevos(bytea[], smallint) from public, anon, authenticated, service_role;
grant execute on function app.version_de_codigos_nuevos(bytea[], smallint) to service_role;

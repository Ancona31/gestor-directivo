-- 0599 · Pendientes recurrentes (Ángel, 5 dic; docs/especificacion/origen/pendientes-recurrentes.md).
--
-- «Son pendientes que se asignan y que se tienen que estar actualizando cada cierto tiempo, ej.
-- curación de la herida con fotos diarias […] En caso de que el pendiente no se complete en el
-- intervalo especificado, se marcará que no se realizó el pasado y deberá renovarse el nuevo periodo.»
--
-- Modelo (la fila del pendiente no se toca: regla 2 de la pendientera; nada de columnas nuevas):
--  · public.pendiente_series: lo que se repite, ligado a la estancia. Tipo, texto y datos del pedido
--    (los mismos de «Agregar pendiente», 0565), frecuencia, hasta cuándo (alta, N veces o una fecha),
--    si exige foto, a quién se asigna (opcional) y su estado (activa, pausada, terminada).
--  · public.pendiente_serie_vueltas: una fila por periodo. La vuelta vigente ES un pendiente normal
--    (pendiente_id): asignar, prioritario, fotos, aviso de asignados (0595), en vivo (0590), candado
--    (0591), categorías (0565), pendientes de hoy (0575) y el reporte del piso lo ven como a
--    cualquiera. Su resultado: hecha (se resolvió), no_realizada (venció su periodo: lo cierra el
--    sistema, con el motivo si estaba en quirófano o fuera del piso), cancelada (alguien dijo «no
--    aplica», o la serie se pausó) o terminada (la serie terminó con ella abierta: egreso o «Terminar»).
--    Un periodo que pasó entero sin vuelta (nadie abrió la app ni corrió la tarea) también queda
--    como no_realizada, sin pendiente. Idempotencia: unique (servicio, serie, inicio del periodo).
--  · public.pendiente_serie_cambios: crear, pausar, reanudar, cambiar frecuencia y terminar, con
--    quién y cuándo (además de la bitácora de auditoría de las tres tablas).
--  · El pendiente de cada vuelta lleva en `datos.serie` {id, frecuencia, numero, exige_foto, hasta}
--    escrito UNA vez al nacer: así las lecturas que ya devuelven `datos` (censo, ficha, pase, modo
--    pendientes) muestran «se repite · diario» sin reescribirse.
--
-- Periodos (una sola definición: app.periodo_de_serie; gemela en src/lib/dominio/pendientes-recurrentes.ts):
--  · diario: el día de guardia, 07:00 a 07:00 en la zona de la unidad del servicio (0580);
--  · cada_12h: 07:00–19:00 y 19:00–07:00;
--  · cada_turno: matutino 07:00–14:00, vespertino 14:00–21:00, nocturno 21:00–07:00 (los turnos del
--    piso dentro del día de guardia; no son los de quirófano);
--  · cada_2_dias, cada_3_dias, semanal: bloques de días de guardia anclados al día de inicio.
--
-- Cómo avanza (app.serie_poner_al_dia, idempotente):
--  1. Si la estancia egresó: la serie termina (motivo egreso) y su vuelta abierta se cierra.
--  2. La vuelta abierta cuyo periodo ya terminó se cierra «no realizada» (sin aviso a nadie).
--  3. Periodos enteros sin vuelta: «no realizada» sin pendiente. Luego, la vuelta del periodo en
--     curso nace (nunca antes de que empiece; nunca dos abiertas de la misma serie).
--  4. Con N veces o fecha fin cumplidas, la serie termina sola (motivo veces o fecha).
--  Lo llaman: la tarea programada (cada 5 min, servicio por servicio), app.fn_series_al_dia() (la
--  pantalla, antes de leer: no depende de que la tarea haya corrido justo a las 07:00) y las
--  operaciones de la serie. app.series_al_dia_en(servicio, instante) lo hace a un instante dado
--  (pruebas); no se concede a nadie de la app.
--
-- Egreso y alta (0530, 0593): la vuelta vigente de una serie no cuenta como pendiente abierto para
-- «Dar de alta» (app.alta_bloqueos) ni pide decisión al egresar: app.fn_egresar_censo termina las
-- series del paciente (y cierra su vuelta como «terminada», «Al egreso: la serie termina») antes de
-- pedir decisión de lo abierto; un disparador en estancias hace lo mismo en cualquier otro egreso.
-- Un prioritario del jefe sigue bloqueando el egreso aunque sea una vuelta (es una marca explícita).
--
-- Exige foto: la vuelta no se cierra como hecha sin una foto subida y ligada a ella
-- (app.fn_reservar_adjunto acepta ligar la foto a cualquier vuelta de una serie).
--
-- Reglas de varias unidades: unidad_id y servicio_id obligatorios con llaves compuestas; RLS activo
-- y forzado, lectura por app.servicio_id(); sin escritura directa ni delete; toda función toma el
-- servicio de la sesión en su primera línea (o de la serie ya buscada con él); la tarea programada va
-- servicio por servicio; las horas, con la zona de la unidad del servicio.

-- ── 1. Tipos y periodo ────────────────────────────────────────────────────────
create type public.frecuencia_serie as enum
  ('cada_turno', 'cada_12h', 'diario', 'cada_2_dias', 'cada_3_dias', 'semanal');

-- Lo que se puede repetir: los rápidos del piso y los escritos con su categoría. Nada de quirófano.
create or replace function app.tipos_que_se_repiten() returns public.tipo_pendiente[]
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select array['curacion', 'otro', 'transfundir', 'actualizar_labs', 'hb_posquirurgica', 'rx_control',
               'lab_especial', 'interconsulta', 'otra_unidad', 'donadores']::public.tipo_pendiente[]
$$;
revoke all on function app.tipos_que_se_repiten() from public, anon, authenticated, service_role;

-- Los que se cierran en un paso (sin solicitud ni captura): pueden exigir foto.
create or replace function app.tipos_con_foto_de_vuelta() returns public.tipo_pendiente[]
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select array['curacion', 'otro', 'transfundir']::public.tipo_pendiente[]
$$;
revoke all on function app.tipos_con_foto_de_vuelta() from public, anon, authenticated, service_role;

-- El periodo de una serie que contiene al instante. Zona: la de la unidad del servicio.
create or replace function app.periodo_de_serie(
  p_servicio uuid, p_frecuencia public.frecuencia_serie, p_ancla date, p_instante timestamptz,
  out desde timestamptz, out hasta timestamptz
)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_zona text := coalesce(app.zona_horaria_servicio(p_servicio), app.zona_horaria_de_fabrica());
  v_pared timestamp := p_instante at time zone v_zona;
  v_dia date := (v_pared - interval '7 hours')::date;
  v_hora time := v_pared::time;
  v_n integer;
  v_k integer;
begin
  if p_frecuencia = 'cada_turno' then
    if v_hora >= time '07:00' and v_hora < time '14:00' then
      desde := (v_dia + time '07:00') at time zone v_zona;
      hasta := (v_dia + time '14:00') at time zone v_zona;
    elsif v_hora >= time '14:00' and v_hora < time '21:00' then
      desde := (v_dia + time '14:00') at time zone v_zona;
      hasta := (v_dia + time '21:00') at time zone v_zona;
    else
      desde := (v_dia + time '21:00') at time zone v_zona;
      hasta := (v_dia + 1 + time '07:00') at time zone v_zona;
    end if;
  elsif p_frecuencia = 'cada_12h' then
    if v_hora >= time '07:00' and v_hora < time '19:00' then
      desde := (v_dia + time '07:00') at time zone v_zona;
      hasta := (v_dia + time '19:00') at time zone v_zona;
    else
      desde := (v_dia + time '19:00') at time zone v_zona;
      hasta := (v_dia + 1 + time '07:00') at time zone v_zona;
    end if;
  else
    v_n := case p_frecuencia when 'diario' then 1 when 'cada_2_dias' then 2 when 'cada_3_dias' then 3 else 7 end;
    -- Bloques de v_n días de guardia desde el ancla (división entera hacia abajo, también antes).
    v_k := floor((v_dia - coalesce(p_ancla, v_dia))::numeric / v_n)::integer * v_n;
    desde := (coalesce(p_ancla, v_dia) + v_k + time '07:00') at time zone v_zona;
    hasta := (coalesce(p_ancla, v_dia) + v_k + v_n + time '07:00') at time zone v_zona;
  end if;
end $$;
revoke all on function app.periodo_de_serie(uuid, public.frecuencia_serie, date, timestamptz)
  from public, anon, authenticated, service_role;
comment on function app.periodo_de_serie(uuid, public.frecuencia_serie, date, timestamptz) is
  'Periodo de una serie de pendientes que contiene al instante (0599). Gemela de periodoDeSerie (src/lib/dominio/pendientes-recurrentes.ts).';

-- ── 2. Tablas ─────────────────────────────────────────────────────────────────
create table public.pendiente_series (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  estancia_id uuid not null,
  -- Lo que se pide en cada vuelta (como «Agregar pendiente»; 0565 valida los datos al nacer).
  tipo public.tipo_pendiente not null,
  descripcion text check (length(trim(descripcion)) between 1 and 300),
  datos jsonb not null default '{}'::jsonb check (jsonb_typeof(datos) = 'object'),
  frecuencia public.frecuencia_serie not null default 'diario',
  -- Día de guardia desde el que cuentan los bloques de 2, 3 y 7 días.
  ancla date not null,
  -- Desde cuándo corre (al crear o reanudar): los periodos anteriores no cuentan como omisión.
  vigente_desde timestamptz not null default now(),
  exige_foto boolean not null default false,
  hasta text not null default 'alta' check (hasta in ('alta', 'veces', 'fecha')),
  veces smallint check (veces between 1 and 60),
  hasta_fecha date,
  asignada_a uuid,
  del_jefe boolean not null default false,
  estado text not null default 'activa' check (estado in ('activa', 'pausada', 'terminada')),
  terminada_en timestamptz,
  terminada_por uuid,
  terminada_motivo text check (terminada_motivo in ('manual', 'egreso', 'veces', 'fecha')),
  creada_por uuid not null,
  creada_en timestamptz not null default now(),
  clave_idempotencia uuid,
  version integer not null default 1,
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (estancia_id, servicio_id) references public.estancias (id, servicio_id),
  foreign key (asignada_a, servicio_id) references public.personal (id, servicio_id),
  foreign key (creada_por, servicio_id) references public.personal (id, servicio_id),
  foreign key (terminada_por, servicio_id) references public.personal (id, servicio_id),
  constraint pendiente_series_id_servicio unique (id, servicio_id),
  check ((hasta = 'veces') = (veces is not null)),
  check ((hasta = 'fecha') = (hasta_fecha is not null)),
  check ((estado = 'terminada') = (terminada_en is not null)),
  check ((estado = 'terminada') = (terminada_motivo is not null)),
  check (terminada_por is null or estado = 'terminada'),
  check (tipo not in ('otro', 'lab_especial') or descripcion is not null)
);
comment on table public.pendiente_series is
  'Pendientes recurrentes (0599): lo que se repite cada periodo para una estancia. Cada vuelta es un pendiente normal (pendiente_serie_vueltas).';
-- Una serie viva por paciente y pendiente (mismo tipo; los de texto, mismo texto).
create unique index pendiente_series_una_viva on public.pendiente_series
  (servicio_id, estancia_id, tipo, (coalesce(lower(trim(descripcion)), '')))
  where estado <> 'terminada';
create unique index pendiente_series_clave on public.pendiente_series (servicio_id, clave_idempotencia)
  where clave_idempotencia is not null;
create index pendiente_series_vivas on public.pendiente_series (servicio_id, estancia_id)
  where estado <> 'terminada';

create table public.pendiente_serie_vueltas (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  estancia_id uuid not null,
  serie_id uuid not null,
  -- El pendiente de la vuelta; nulo si el periodo pasó entero sin que naciera.
  pendiente_id uuid,
  numero integer not null check (numero >= 1),
  periodo_desde timestamptz not null,
  periodo_hasta timestamptz not null,
  -- Nulo mientras está vigente.
  resultado text check (resultado in ('hecha', 'no_realizada', 'cancelada', 'terminada')),
  -- Dónde estaba el paciente si no se hizo (cuenta igual), o por qué se canceló.
  motivo text check (motivo in ('quirofano', 'fuera_de_la_unidad', 'sin_cama', 'en_pausa', 'egreso', 'manual', 'veces', 'fecha')),
  cerrada_en timestamptz,
  creado_en timestamptz not null default now(),
  version integer not null default 1,
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (estancia_id, servicio_id) references public.estancias (id, servicio_id),
  foreign key (serie_id, servicio_id) references public.pendiente_series (id, servicio_id),
  foreign key (pendiente_id, servicio_id) references public.pendientes (id, servicio_id),
  check (periodo_hasta > periodo_desde),
  check ((resultado is null) = (cerrada_en is null)),
  check (pendiente_id is not null or resultado = 'no_realizada'),
  check (motivo is null or resultado is not null)
);
comment on table public.pendiente_serie_vueltas is
  'Cada periodo de una serie de pendientes (0599): su pendiente y si se hizo, no se realizó, se canceló o terminó con la serie.';
-- Idempotencia del generador: una vuelta por serie y periodo (dentro del servicio).
create unique index pendiente_serie_vueltas_periodo on public.pendiente_serie_vueltas
  (servicio_id, serie_id, periodo_desde);
create unique index pendiente_serie_vueltas_numero on public.pendiente_serie_vueltas
  (servicio_id, serie_id, numero);
create unique index pendiente_serie_vueltas_pendiente on public.pendiente_serie_vueltas
  (servicio_id, pendiente_id) where pendiente_id is not null;
-- Nunca dos vueltas abiertas de la misma serie.
create unique index pendiente_serie_vueltas_una_abierta on public.pendiente_serie_vueltas
  (servicio_id, serie_id) where resultado is null;
create index pendiente_serie_vueltas_estancia on public.pendiente_serie_vueltas (servicio_id, estancia_id);

create table public.pendiente_serie_cambios (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  estancia_id uuid not null,
  serie_id uuid not null,
  accion text not null check (accion in ('crear', 'pausar', 'reanudar', 'frecuencia', 'terminar')),
  antes jsonb,
  despues jsonb,
  -- Nulo: lo hizo el sistema (egreso, N veces, fecha fin).
  por uuid,
  en timestamptz not null default now(),
  clave_idempotencia uuid,
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (estancia_id, servicio_id) references public.estancias (id, servicio_id),
  foreign key (serie_id, servicio_id) references public.pendiente_series (id, servicio_id),
  foreign key (por, servicio_id) references public.personal (id, servicio_id)
);
comment on table public.pendiente_serie_cambios is
  'Control de las series de pendientes (0599): quién creó, pausó, reanudó, cambió la frecuencia o terminó, y cuándo. Inmutable.';
create unique index pendiente_serie_cambios_clave on public.pendiente_serie_cambios (servicio_id, clave_idempotencia)
  where clave_idempotencia is not null;
create index pendiente_serie_cambios_serie on public.pendiente_serie_cambios (servicio_id, serie_id, en);

-- ── 3. Forma de las filas ─────────────────────────────────────────────────────
create trigger tocar before update on public.pendiente_series
  for each row execute function app.tocar_fila();
create trigger tocar before update on public.pendiente_serie_vueltas
  for each row execute function app.tocar_fila();
create trigger inmutable before update or delete on public.pendiente_serie_cambios
  for each row execute function app.impedir_cambios();

-- La serie solo cambia de estado, frecuencia (con su ancla y desde cuándo corre) y su término.
create or replace function app.pendiente_serie_fija() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare
  libres text[] := array['estado', 'frecuencia', 'ancla', 'vigente_desde', 'terminada_en', 'terminada_por',
                         'terminada_motivo', 'version', 'actualizado_en'];
begin
  if (to_jsonb(new) - libres) is distinct from (to_jsonb(old) - libres) then
    raise exception 'Una serie no se edita: se pausa, se reanuda, cambia de frecuencia o termina'
      using errcode = 'P0001';
  end if;
  if old.estado = 'terminada' then
    raise exception 'La serie ya terminó' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function app.pendiente_serie_fija() from public, anon, authenticated, service_role;
create trigger fija before update on public.pendiente_series
  for each row execute function app.pendiente_serie_fija();

-- La vuelta: su periodo y su serie no cambian. Se cierra una vez; solo «Deshacer» la reabre ligándola
-- al pendiente que lo deshizo (mismo periodo).
create or replace function app.pendiente_serie_vuelta_fija() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  if (new.unidad_id, new.servicio_id, new.estancia_id, new.serie_id, new.numero, new.periodo_desde,
      new.periodo_hasta, new.creado_en)
     is distinct from
     (old.unidad_id, old.servicio_id, old.estancia_id, old.serie_id, old.numero, old.periodo_desde,
      old.periodo_hasta, old.creado_en) then
    raise exception 'El periodo de una vuelta no se edita' using errcode = 'P0001';
  end if;
  if old.resultado is not null and new.resultado is not null then
    raise exception 'La vuelta ya se cerró' using errcode = 'P0001';
  end if;
  if new.pendiente_id is distinct from old.pendiente_id and new.resultado is not null then
    raise exception 'Solo «Deshacer» liga otro pendiente a la vuelta' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function app.pendiente_serie_vuelta_fija() from public, anon, authenticated, service_role;
create trigger fija before update on public.pendiente_serie_vueltas
  for each row execute function app.pendiente_serie_vuelta_fija();

-- La vuelta es del mismo paciente y servicio que su serie y que su pendiente.
create or replace function app.pendiente_serie_vuelta_coherente() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if not exists (select from public.pendiente_series s
                  where s.id = new.serie_id and s.servicio_id = new.servicio_id
                    and s.estancia_id = new.estancia_id and s.unidad_id = new.unidad_id) then
    raise exception 'La vuelta no es de esa serie' using errcode = '23503';
  end if;
  if new.pendiente_id is not null and not exists (
       select from public.pendientes x
        where x.id = new.pendiente_id and x.servicio_id = new.servicio_id and x.estancia_id = new.estancia_id) then
    raise exception 'El pendiente no es de ese paciente ni de ese servicio' using errcode = '23503';
  end if;
  return new;
end $$;
revoke all on function app.pendiente_serie_vuelta_coherente() from public, anon, authenticated, service_role;
create trigger coherente before insert or update of pendiente_id on public.pendiente_serie_vueltas
  for each row execute function app.pendiente_serie_vuelta_coherente();

-- ── 4. Acceso: leer el propio servicio; escribir solo por funciones ─────────────
alter table public.pendiente_series enable row level security;
alter table public.pendiente_series force row level security;
alter table public.pendiente_serie_vueltas enable row level security;
alter table public.pendiente_serie_vueltas force row level security;
alter table public.pendiente_serie_cambios enable row level security;
alter table public.pendiente_serie_cambios force row level security;
revoke all on public.pendiente_series, public.pendiente_serie_vueltas, public.pendiente_serie_cambios
  from public, anon, authenticated, service_role;
grant select on public.pendiente_series, public.pendiente_serie_vueltas, public.pendiente_serie_cambios
  to authenticated;
create policy pendiente_series_leer on public.pendiente_series for select to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.ambito()) in ('jefe', 'personal'));
create policy pendiente_serie_vueltas_leer on public.pendiente_serie_vueltas for select to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.ambito()) in ('jefe', 'personal'));
create policy pendiente_serie_cambios_leer on public.pendiente_serie_cambios for select to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.ambito()) in ('jefe', 'personal'));
call auditoria.activar('public.pendiente_series', '{version}');
call auditoria.activar('public.pendiente_serie_vueltas', '{version}');
call auditoria.activar('public.pendiente_serie_cambios');

-- «En vivo» (0590): una serie que se pausa o una vuelta que nace se ven en todos los aparatos.
create trigger en_vivo after insert or update on public.pendiente_series
  for each row execute function app.en_vivo_avisar('estancia_id');
create trigger en_vivo after insert or update on public.pendiente_serie_vueltas
  for each row execute function app.en_vivo_avisar('estancia_id');

-- ── 5. Piezas internas ────────────────────────────────────────────────────────
-- El nombre de lo que se repite («Curación», o el texto escrito), como el de su pendiente.
create or replace function app.serie_nombre(p_tipo public.tipo_pendiente, p_descripcion text) returns text
language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  select app.texto_breve_pendiente(jsonb_populate_record(null::public.pendientes,
           jsonb_build_object('tipo', p_tipo, 'descripcion', p_descripcion)))
$$;
revoke all on function app.serie_nombre(public.tipo_pendiente, text) from public, anon, authenticated, service_role;

-- Dónde estaba el paciente durante un periodo no realizado (cuenta igual como omisión).
create or replace function app.serie_motivo_omision(e public.estancias, p_desde timestamptz, p_hasta timestamptz)
returns text
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select case
    when exists (select from public.cirugias c
                  where c.estancia_id = e.id and c.servicio_id = e.servicio_id and c.estado = 'realizada'
                    and coalesce(c.entrada_quirofano, c.salida_quirofano, c.cerrada_en) < p_hasta
                    and coalesce(c.salida_quirofano, c.entrada_quirofano, c.cerrada_en) >= p_desde)
      then 'quirofano'
    when exists (select from public.salidas_de_unidad s
                  where s.estancia_id = e.id and s.servicio_id = e.servicio_id
                    and s.salio_en < p_hasta and coalesce(s.cerrada_en, 'infinity') > p_desde)
      then 'fuera_de_la_unidad'
    when exists (select from public.esperas_de_cama w
                  where w.estancia_id = e.id and w.servicio_id = e.servicio_id
                    and w.desde < p_hasta and coalesce(w.hasta, 'infinity') > p_desde)
      then 'sin_cama'
  end
$$;
revoke all on function app.serie_motivo_omision(public.estancias, timestamptz, timestamptz)
  from public, anon, authenticated, service_role;

create or replace function app.serie_nota_de_cierre(p_resultado text, p_motivo text) returns text
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select case p_resultado
    when 'no_realizada' then 'No se realizó en su periodo' || case p_motivo
      when 'quirofano' then ' (estaba en quirófano)'
      when 'fuera_de_la_unidad' then ' (estaba fuera de la unidad)'
      when 'sin_cama' then ' (estaba fuera del piso, en espera de cama)'
      else '' end
    when 'cancelada' then case p_motivo when 'en_pausa' then 'La serie se pausó' else 'Ya no aplica' end
    else case p_motivo
      when 'egreso' then 'Al egreso: la serie termina'
      when 'veces' then 'La serie completó sus vueltas'
      when 'fecha' then 'La serie llegó a su fecha fin'
      else 'La serie se terminó' end
  end
$$;
revoke all on function app.serie_nota_de_cierre(text, text) from public, anon, authenticated, service_role;

-- Cierra una vuelta abierta (y su pendiente, si sigue abierto) con el resultado dado.
create or replace function app.serie_cerrar_vuelta(
  v public.pendiente_serie_vueltas, p_resultado text, p_motivo text, p_por uuid
) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  update public.pendiente_serie_vueltas
     set resultado = p_resultado, motivo = p_motivo, cerrada_en = now()
   where id = v.id and servicio_id = v.servicio_id and resultado is null;
  if v.pendiente_id is not null then
    update public.pendientes
       set estado = 'cancelado', cerrado_en = now(), cerrado_por = p_por, cierre_decision = 'no_aplica',
           cierre_nota = app.serie_nota_de_cierre(p_resultado, p_motivo)
     where id = v.pendiente_id and servicio_id = v.servicio_id and estado = 'abierto';
  end if;
end $$;
revoke all on function app.serie_cerrar_vuelta(public.pendiente_serie_vueltas, text, text, uuid)
  from public, anon, authenticated, service_role;

-- Nace la vuelta de un periodo: su pendiente (o el igual que ya estaba abierto) y su asignación.
create or replace function app.serie_nueva_vuelta(
  s public.pendiente_series, p_desde timestamptz, p_hasta timestamptz
) returns public.pendiente_serie_vueltas
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_numero integer := coalesce((select max(x.numero) from public.pendiente_serie_vueltas x
                                 where x.servicio_id = s.servicio_id and x.serie_id = s.id), 0) + 1;
  p public.pendientes;
  v public.pendiente_serie_vueltas;
begin
  insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, descripcion, origen, datos,
                                 creado_por, del_jefe)
  values (s.unidad_id, s.servicio_id, s.estancia_id, s.tipo, s.descripcion, 'manual',
          s.datos || jsonb_build_object('serie', jsonb_build_object(
            'id', s.id, 'frecuencia', s.frecuencia, 'numero', v_numero, 'exige_foto', s.exige_foto,
            'hasta', p_hasta)),
          s.creada_por, s.del_jefe)
  on conflict do nothing
  returning * into p;
  if p.id is null then
    -- Ya había uno igual abierto (alguien lo agregó a mano): ese es la vuelta de este periodo.
    select * into p from public.pendientes x
     where x.estancia_id = s.estancia_id and x.servicio_id = s.servicio_id and x.tipo = s.tipo
       and x.estado = 'abierto'
       and (not (s.tipo = any (app.tipos_por_texto()))
            or coalesce(lower(trim(x.descripcion)), '') = coalesce(lower(trim(s.descripcion)), ''))
       for update;
    if p.id is null or exists (select from public.pendiente_serie_vueltas w
                                where w.servicio_id = s.servicio_id and w.pendiente_id = p.id) then
      raise exception 'Ese pendiente ya está abierto como parte de otra serie' using errcode = '23505';
    end if;
  end if;
  insert into public.pendiente_serie_vueltas
    (unidad_id, servicio_id, estancia_id, serie_id, pendiente_id, numero, periodo_desde, periodo_hasta)
  values (s.unidad_id, s.servicio_id, s.estancia_id, s.id, p.id, v_numero, p_desde, p_hasta)
  returning * into v;
  -- Asignada a un residente (como «Agregar pendiente» del jefe o del médico de base, 0352/0401): cada
  -- vuelta nace asignada, si sigue activo en el servicio y nadie la asignó ya.
  if s.asignada_a is not null and (app.residente_activo(s.servicio_id, s.asignada_a)).id is not null
     and not exists (select from public.pendiente_asignaciones a
                      where a.servicio_id = s.servicio_id and a.pendiente_id = p.id and a.retirada_en is null) then
    insert into public.pendiente_asignaciones
      (unidad_id, servicio_id, pendiente_id, estancia_id, asignada_a, asignada_por, origen)
    values (s.unidad_id, s.servicio_id, p.id, s.estancia_id, s.asignada_a, s.creada_por,
            case when s.del_jefe then 'jefe' else 'medico_base' end);
  end if;
  return v;
end $$;
revoke all on function app.serie_nueva_vuelta(public.pendiente_series, timestamptz, timestamptz)
  from public, anon, authenticated, service_role;

-- Termina una serie (ya tomada con candado): cierra su vuelta abierta y deja constancia.
create or replace function app.serie_terminar_una(
  s public.pendiente_series, p_motivo text, p_por uuid, p_clave uuid default null
) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v public.pendiente_serie_vueltas;
begin
  if s.estado = 'terminada' then
    return;
  end if;
  for v in select * from public.pendiente_serie_vueltas x
            where x.servicio_id = s.servicio_id and x.serie_id = s.id and x.resultado is null loop
    perform app.serie_cerrar_vuelta(v, 'terminada', p_motivo, p_por);
  end loop;
  update public.pendiente_series
     set estado = 'terminada', terminada_en = now(), terminada_por = p_por, terminada_motivo = p_motivo
   where id = s.id and servicio_id = s.servicio_id;
  insert into public.pendiente_serie_cambios
    (unidad_id, servicio_id, estancia_id, serie_id, accion, antes, despues, por, clave_idempotencia)
  values (s.unidad_id, s.servicio_id, s.estancia_id, s.id, 'terminar',
          jsonb_build_object('estado', s.estado, 'frecuencia', s.frecuencia),
          jsonb_build_object('estado', 'terminada', 'motivo', p_motivo), p_por, p_clave);
end $$;
revoke all on function app.serie_terminar_una(public.pendiente_series, text, uuid, uuid)
  from public, anon, authenticated, service_role;

-- Termina las series vivas de una estancia (egreso). Devuelve cuántas.
create or replace function app.series_terminar(p_estancia uuid, p_servicio uuid, p_motivo text, p_por uuid)
returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s public.pendiente_series;
  n integer := 0;
begin
  for s in select * from public.pendiente_series x
            where x.estancia_id = p_estancia and x.servicio_id = p_servicio and x.estado <> 'terminada'
            order by x.creada_en, x.id
              for update loop
    perform app.serie_terminar_una(s, p_motivo, p_por);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function app.series_terminar(uuid, uuid, text, uuid) from public, anon, authenticated, service_role;

-- ── 6. Poner al día una serie a un instante (idempotente) ─────────────────────
-- Candados en el orden de siempre: estancia, luego la serie, luego vueltas y pendientes.
create or replace function app.serie_poner_al_dia(p_serie uuid, p_servicio uuid, p_ahora timestamptz)
returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s public.pendiente_series;
  e public.estancias;
  ult public.pendiente_serie_vueltas;
  q record;
  v_fin timestamptz;
  v_cuenta integer;
  n integer := 0;
  i integer := 0;
begin
  select * into s from public.pendiente_series x where x.id = p_serie and x.servicio_id = p_servicio;
  if s.id is null or s.estado = 'terminada' then
    return 0;
  end if;
  select * into e from public.estancias x where x.id = s.estancia_id and x.servicio_id = p_servicio for update;
  select * into s from public.pendiente_series x where x.id = p_serie and x.servicio_id = p_servicio for update;
  if s.estado = 'terminada' then
    return 0;
  end if;
  -- 1. Egresó (por cualquier camino): la serie termina con él.
  if e.egreso_en is not null or e.invalidada_en is not null then
    perform app.serie_terminar_una(s, 'egreso', null);
    return 1;
  end if;
  if s.estado = 'pausada' then
    return 0;
  end if;
  -- 2. La vuelta abierta cuyo periodo terminó: no realizada (sin aviso), con dónde estaba.
  select * into ult from public.pendiente_serie_vueltas x
   where x.servicio_id = p_servicio and x.serie_id = s.id
   order by x.periodo_desde desc limit 1;
  if ult.id is not null and ult.resultado is null and ult.periodo_hasta <= p_ahora then
    perform app.serie_cerrar_vuelta(ult, 'no_realizada',
                                    app.serie_motivo_omision(e, ult.periodo_desde, ult.periodo_hasta), null);
    n := n + 1;
  end if;
  -- 3. Los periodos que siguen hasta el de ahora: los pasados enteros sin vuelta, no realizados; el
  --    de ahora, su vuelta. Nunca antes de que empiece ni encimado con la última vuelta: tras un
  --    cambio de frecuencia, el primer periodo nuevo empieza donde terminó la última vuelta.
  q := app.periodo_de_serie(p_servicio, s.frecuencia, s.ancla,
                            greatest(coalesce(ult.periodo_hasta, s.vigente_desde), s.vigente_desde));
  if ult.id is not null and q.desde < ult.periodo_hasta then
    q.desde := ult.periodo_hasta;
  end if;
  v_fin := case when s.hasta = 'fecha' then app.inicio_de_guardia(p_servicio, s.hasta_fecha + 1) end;
  select count(*) into v_cuenta from public.pendiente_serie_vueltas x
   where x.servicio_id = p_servicio and x.serie_id = s.id;
  while q.desde <= p_ahora and i < 400 loop
    i := i + 1;
    -- 4. N veces o fecha fin: termina sola en cuanto tocaría la siguiente.
    if (s.hasta = 'veces' and v_cuenta >= s.veces) or (v_fin is not null and q.desde >= v_fin) then
      perform app.serie_terminar_una(s, s.hasta, null);
      return n + 1;
    end if;
    if q.hasta <= p_ahora then
      insert into public.pendiente_serie_vueltas
        (unidad_id, servicio_id, estancia_id, serie_id, pendiente_id, numero, periodo_desde, periodo_hasta,
         resultado, motivo, cerrada_en)
      values (s.unidad_id, p_servicio, s.estancia_id, s.id, null, v_cuenta + 1, q.desde, q.hasta,
              'no_realizada', app.serie_motivo_omision(e, q.desde, q.hasta), now())
      on conflict do nothing;
    else
      perform app.serie_nueva_vuelta(s, q.desde, q.hasta);
    end if;
    v_cuenta := v_cuenta + 1;
    n := n + 1;
    q := app.periodo_de_serie(p_servicio, s.frecuencia, s.ancla, q.hasta);
  end loop;
  return n;
end $$;
revoke all on function app.serie_poner_al_dia(uuid, uuid, timestamptz) from public, anon, authenticated, service_role;

-- Todas las series vivas de UN servicio a un instante. Solo las que tienen algo que hacer: sin
-- vuelta que cubra el instante, o de un paciente que ya egresó. No se concede a nadie de la app.
create or replace function app.series_al_dia_en(p_servicio uuid, p_ahora timestamptz) returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  r record;
  n integer := 0;
begin
  for r in
    select s.id from public.pendiente_series s
      join public.estancias e on e.id = s.estancia_id and e.servicio_id = s.servicio_id
     where s.servicio_id = p_servicio and s.estado <> 'terminada'
       and (e.egreso_en is not null or e.invalidada_en is not null
            or (s.estado = 'activa'
                and not exists (select from public.pendiente_serie_vueltas v
                                 where v.servicio_id = p_servicio and v.serie_id = s.id
                                   and v.periodo_hasta > p_ahora)))
     order by s.estancia_id, s.id
  loop
    n := n + app.serie_poner_al_dia(r.id, p_servicio, p_ahora);
  end loop;
  return n;
end $$;
revoke all on function app.series_al_dia_en(uuid, timestamptz) from public, anon, authenticated, service_role;
comment on function app.series_al_dia_en(uuid, timestamptz) is
  'Pone al día las series de pendientes de un servicio a un instante (0599): para la tarea, la pantalla y las pruebas; nadie de la app elige la hora.';

-- La pantalla, antes de leer: no depende de que la tarea haya corrido justo al cambiar el periodo.
create or replace function app.fn_series_al_dia() returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
begin
  if v_servicio is null or coalesce(app.ambito(), '') not in ('jefe', 'personal') then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  return app.series_al_dia_en(v_servicio, now());
end $$;
revoke all on function app.fn_series_al_dia() from public, anon, service_role;
grant execute on function app.fn_series_al_dia() to authenticated;

-- La tarea programada: servicio por servicio, cada uno en su bloque (su error no detiene a los demás).
create or replace function app.series_al_dia_todas() returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s record;
  n integer := 0;
begin
  for s in select x.id from public.servicios x where x.activo order by x.id loop
    begin
      n := n + app.series_al_dia_en(s.id, now());
    exception when others then
      raise warning 'Series de pendientes del servicio %: % (%)', s.id, sqlerrm, sqlstate;
    end;
  end loop;
  return n;
end $$;
revoke all on function app.series_al_dia_todas() from public, anon, authenticated, service_role;

-- ── 7. Crear una serie ────────────────────────────────────────────────────────
-- Jefe (o su suplente), médico de base o residente del servicio. El jefe y el médico de base pueden
-- asignarla a un residente; solo el jefe la marca prioritaria (la vuelta de ahora). Lo del médico de
-- base queda «Solicitado por» (como 0352). Nace de inmediato la vuelta del periodo en curso.
create or replace function app.fn_serie_crear(
  p_estancia uuid, p_tipo public.tipo_pendiente, p_descripcion text default null, p_datos jsonb default '{}',
  p_frecuencia public.frecuencia_serie default 'diario', p_hasta text default 'alta', p_veces integer default null,
  p_hasta_fecha date default null, p_exige_foto boolean default false, p_para uuid default null,
  p_prioritario boolean default false, p_clave uuid default null
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_jefe boolean := app.es_jefe();
  v_yo public.personal;
  v_desc text := left(nullif(regexp_replace(trim(coalesce(p_descripcion, '')), '\s+', ' ', 'g'), ''), 300);
  v_datos jsonb;
  v_hoy date;
  e public.estancias;
  s public.pendiente_series;
  v public.pendiente_serie_vueltas;
begin
  select * into v_yo from public.personal x
   where x.id = app.personal_actual() and x.servicio_id = v_servicio and x.activo;
  if v_yo.id is null or not (v_jefe or v_yo.tipo in ('medico_base', 'residente')) then
    raise exception 'Solo el jefe, los médicos de base y los residentes del servicio piden pendientes que se repiten'
      using errcode = '42501';
  end if;
  -- Reintento del mismo toque: lo que ya quedó.
  if p_clave is not null then
    select * into s from public.pendiente_series x where x.servicio_id = v_servicio and x.clave_idempotencia = p_clave;
    if s.id is not null then
      select * into v from public.pendiente_serie_vueltas x
       where x.servicio_id = v_servicio and x.serie_id = s.id order by x.numero desc limit 1;
      return jsonb_build_object('serie_id', s.id, 'pendiente_id', v.pendiente_id, 'repetida', true);
    end if;
  end if;
  e := app.censo_tomar_estancia(p_estancia);
  if p_tipo is null or not (p_tipo = any (app.tipos_que_se_repiten())) then
    raise exception 'Ese pendiente no se puede repetir' using errcode = '22023';
  end if;
  if p_tipo in ('otro', 'lab_especial') and v_desc is null then
    raise exception 'Escribe el pendiente' using errcode = '22023';
  end if;
  if jsonb_typeof(coalesce(p_datos, '{}'::jsonb)) <> 'object' then
    raise exception 'Datos del pendiente inválidos' using errcode = '22023';
  end if;
  if p_frecuencia is null then
    raise exception 'Elige cada cuánto se repite' using errcode = '22023';
  end if;
  if coalesce(p_hasta, 'alta') not in ('alta', 'veces', 'fecha') then
    raise exception 'Hasta cuándo: hasta el alta, unas veces o una fecha' using errcode = '22023';
  end if;
  v_hoy := app.dia_de_guardia_de(v_servicio, now());
  if p_hasta = 'veces' and (p_veces is null or p_veces not between 1 and 60) then
    raise exception 'Cuántas veces: de 1 a 60' using errcode = '22023';
  end if;
  if p_hasta = 'fecha' and (p_hasta_fecha is null or p_hasta_fecha < v_hoy or p_hasta_fecha > v_hoy + 180) then
    raise exception 'La fecha fin va de hoy a 6 meses' using errcode = '22023';
  end if;
  if coalesce(p_exige_foto, false) and not (p_tipo = any (app.tipos_con_foto_de_vuelta())) then
    raise exception 'Solo la curación, la transfusión y el pendiente simple piden foto en cada vuelta'
      using errcode = '22023';
  end if;
  if p_para is not null then
    if not (v_jefe or v_yo.tipo = 'medico_base') then
      raise exception 'Solo el jefe o un médico de base asigna pendientes' using errcode = '42501';
    end if;
    if (app.residente_activo(v_servicio, p_para)).id is null then
      raise exception 'Elige un residente activo del servicio' using errcode = '22023';
    end if;
  end if;
  if coalesce(p_prioritario, false) and not v_jefe then
    raise exception 'Solo el jefe marca prioritarios' using errcode = '42501';
  end if;
  -- Lo que llega del cliente no trae la marca de serie ni la leyenda: la pone la base.
  v_datos := coalesce(p_datos, '{}'::jsonb) - 'serie' - 'solicitado_por';
  if not v_jefe and v_yo.tipo = 'medico_base' then
    v_datos := v_datos || jsonb_build_object('solicitado_por',
                                             jsonb_build_object('id', v_yo.id, 'nombre', v_yo.nombre_completo));
  end if;
  begin
    insert into public.pendiente_series
      (unidad_id, servicio_id, estancia_id, tipo, descripcion, datos, frecuencia, ancla, exige_foto, hasta, veces,
       hasta_fecha, asignada_a, del_jefe, creada_por, clave_idempotencia)
    values (e.unidad_id, v_servicio, e.id, p_tipo, v_desc, v_datos, p_frecuencia, v_hoy, coalesce(p_exige_foto, false),
            coalesce(p_hasta, 'alta'), case when p_hasta = 'veces' then p_veces end,
            case when p_hasta = 'fecha' then p_hasta_fecha end, p_para, v_jefe, v_yo.id, p_clave)
    returning * into s;
  exception when unique_violation then
    raise exception 'Ya se repite «%» para este paciente: cámbiale la frecuencia o termínala',
      app.serie_nombre(p_tipo, v_desc)
      using errcode = '23505', hint = 'serie_repetida';
  end;
  insert into public.pendiente_serie_cambios
    (unidad_id, servicio_id, estancia_id, serie_id, accion, despues, por, clave_idempotencia)
  values (s.unidad_id, v_servicio, s.estancia_id, s.id, 'crear',
          jsonb_build_object('frecuencia', s.frecuencia, 'hasta', s.hasta, 'veces', s.veces, 'hasta_fecha', s.hasta_fecha,
                             'exige_foto', s.exige_foto, 'asignada_a', s.asignada_a),
          v_yo.id, p_clave);
  perform app.serie_poner_al_dia(s.id, v_servicio, now());
  select * into v from public.pendiente_serie_vueltas x
   where x.servicio_id = v_servicio and x.serie_id = s.id and x.resultado is null;
  if coalesce(p_prioritario, false) and v.pendiente_id is not null then
    perform app.prioridad_marcar(v_servicio, v.pendiente_id, null, p_para, p_para is not null, null);
  end if;
  return jsonb_build_object('serie_id', s.id, 'pendiente_id', v.pendiente_id, 'repetida', false);
end $$;
revoke all on function app.fn_serie_crear(uuid, public.tipo_pendiente, text, jsonb, public.frecuencia_serie, text,
                                          integer, date, boolean, uuid, boolean, uuid)
  from public, anon, service_role;
grant execute on function app.fn_serie_crear(uuid, public.tipo_pendiente, text, jsonb, public.frecuencia_serie, text,
                                             integer, date, boolean, uuid, boolean, uuid)
  to authenticated;

-- ── 8. Pausar, reanudar, cambiar frecuencia, terminar ─────────────────────────
-- Quien captura en el servicio (jefe, médico de base o residente). Queda quién y cuándo.
--  · pausar: la vuelta abierta se cancela («La serie se pausó»); no nacen vueltas ni cuentan
--    omisiones mientras está en pausa.
--  · reanudar: corre desde ahora; si el periodo en curso ya tuvo su vuelta (la que se canceló al
--    pausar), la siguiente nace al empezar el próximo.
--  · frecuencia: la nueva aplica al terminar el periodo de la vuelta en curso (se anclan ahí los
--    bloques de 2, 3 o 7 días).
--  · terminar: la vuelta abierta se cierra («La serie se terminó»).
create or replace function app.fn_serie_cambiar(
  p_serie uuid, p_accion text, p_frecuencia public.frecuencia_serie default null, p_clave uuid default null
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_yo uuid := app.personal_actual();
  s public.pendiente_series;
  ult public.pendiente_serie_vueltas;
  c public.pendiente_serie_cambios;
  v_antes jsonb;
begin
  if p_clave is not null then
    select * into c from public.pendiente_serie_cambios x
     where x.servicio_id = v_servicio and x.clave_idempotencia = p_clave;
    if c.id is not null then
      return jsonb_build_object('serie_id', c.serie_id, 'accion', c.accion, 'repetida', true);
    end if;
  end if;
  select * into s from public.pendiente_series x where x.id = p_serie and x.servicio_id = v_servicio;
  if s.id is null then
    raise exception 'Serie no encontrada' using errcode = 'P0002';
  end if;
  if p_accion is null or p_accion not in ('pausar', 'reanudar', 'frecuencia', 'terminar') then
    raise exception 'Acción inválida: pausar, reanudar, frecuencia o terminar' using errcode = '22023';
  end if;
  perform app.censo_tomar_estancia(s.estancia_id);
  select * into s from public.pendiente_series x where x.id = p_serie and x.servicio_id = v_servicio for update;
  if s.estado = 'terminada' then
    if p_accion = 'terminar' then
      return jsonb_build_object('serie_id', s.id, 'accion', p_accion, 'repetida', true);
    end if;
    raise exception 'La serie ya terminó' using errcode = 'P0001', hint = 'serie_terminada';
  end if;
  v_antes := jsonb_build_object('estado', s.estado, 'frecuencia', s.frecuencia);
  select * into ult from public.pendiente_serie_vueltas x
   where x.servicio_id = v_servicio and x.serie_id = s.id order by x.periodo_desde desc limit 1;

  if p_accion = 'pausar' then
    if s.estado = 'pausada' then
      return jsonb_build_object('serie_id', s.id, 'accion', p_accion, 'repetida', true);
    end if;
    if ult.id is not null and ult.resultado is null then
      perform app.serie_cerrar_vuelta(ult, 'cancelada', 'en_pausa', v_yo);
    end if;
    update public.pendiente_series set estado = 'pausada' where id = s.id returning * into s;
  elsif p_accion = 'reanudar' then
    if s.estado = 'activa' then
      return jsonb_build_object('serie_id', s.id, 'accion', p_accion, 'repetida', true);
    end if;
    update public.pendiente_series set estado = 'activa', vigente_desde = now() where id = s.id returning * into s;
  elsif p_accion = 'frecuencia' then
    if p_frecuencia is null then
      raise exception 'Elige la nueva frecuencia' using errcode = '22023';
    end if;
    if p_frecuencia = s.frecuencia then
      return jsonb_build_object('serie_id', s.id, 'accion', p_accion, 'repetida', true);
    end if;
    update public.pendiente_series
       set frecuencia = p_frecuencia,
           ancla = app.dia_de_guardia_de(v_servicio, greatest(coalesce(ult.periodo_hasta, now()), now())),
           vigente_desde = now()
     where id = s.id returning * into s;
  else
    perform app.serie_terminar_una(s, 'manual', v_yo, p_clave);
    return jsonb_build_object('serie_id', s.id, 'accion', p_accion, 'repetida', false);
  end if;
  insert into public.pendiente_serie_cambios
    (unidad_id, servicio_id, estancia_id, serie_id, accion, antes, despues, por, clave_idempotencia)
  values (s.unidad_id, v_servicio, s.estancia_id, s.id, p_accion, v_antes,
          jsonb_build_object('estado', s.estado, 'frecuencia', s.frecuencia), v_yo, p_clave);
  perform app.serie_poner_al_dia(s.id, v_servicio, now());
  return jsonb_build_object('serie_id', s.id, 'accion', p_accion, 'repetida', false);
end $$;
revoke all on function app.fn_serie_cambiar(uuid, text, public.frecuencia_serie, uuid) from public, anon, service_role;
grant execute on function app.fn_serie_cambiar(uuid, text, public.frecuencia_serie, uuid) to authenticated;

-- ── 9. Lo que hace el pendiente de una vuelta ─────────────────────────────────
-- Al cerrarse (por quien sea): la vuelta queda hecha o cancelada (si el sistema ya la cerró, no cambia).
create or replace function app.serie_vuelta_al_cerrar() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  update public.pendiente_serie_vueltas
     set resultado = case when new.estado = 'resuelto' then 'hecha' else 'cancelada' end,
         motivo = case when new.estado = 'resuelto' then null else 'manual' end,
         cerrada_en = coalesce(new.cerrado_en, now())
   where servicio_id = new.servicio_id and pendiente_id = new.id and resultado is null;
  return null;
end $$;
revoke all on function app.serie_vuelta_al_cerrar() from public, anon, authenticated, service_role;
create trigger serie_vuelta after update of estado on public.pendientes
  for each row when (old.estado = 'abierto' and new.estado <> 'abierto')
  execute function app.serie_vuelta_al_cerrar();

-- «Deshacer» (fn_deshacer_pendiente) no reabre: abre otro pendiente encadenado con los mismos datos.
-- Si la vuelta sigue siendo la última de una serie viva y su periodo no ha terminado, vuelve a
-- estar vigente con ese pendiente nuevo.
create or replace function app.serie_vuelta_al_reabrir() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  update public.pendiente_serie_vueltas v
     set pendiente_id = new.id, resultado = null, motivo = null, cerrada_en = null
   where v.servicio_id = new.servicio_id and v.pendiente_id = new.anterior_id
     and v.resultado in ('hecha', 'cancelada') and v.periodo_hasta > now()
     and exists (select from public.pendiente_series s
                  where s.id = v.serie_id and s.servicio_id = v.servicio_id and s.estado = 'activa')
     and not exists (select from public.pendiente_serie_vueltas w
                      where w.servicio_id = v.servicio_id and w.serie_id = v.serie_id
                        and (w.periodo_desde > v.periodo_desde or w.resultado is null));
  return null;
end $$;
revoke all on function app.serie_vuelta_al_reabrir() from public, anon, authenticated, service_role;
create trigger serie_vuelta_reabierta after insert on public.pendientes
  for each row when (new.anterior_id is not null and new.datos ? 'serie')
  execute function app.serie_vuelta_al_reabrir();

-- El pendiente de una vuelta y los que «Deshacer» dejó atrás (la foto pudo tomarse en uno anterior).
create or replace function app.serie_cadena_de_pendiente(p_pendiente uuid, p_servicio uuid) returns uuid[]
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  with recursive c (id, anterior_id, n) as (
    select x.id, x.anterior_id, 1 from public.pendientes x where x.id = p_pendiente and x.servicio_id = p_servicio
    union all
    select x.id, x.anterior_id, c.n + 1 from public.pendientes x join c on x.id = c.anterior_id
     where x.servicio_id = p_servicio and c.n < 50
  )
  select coalesce(array_agg(c.id), '{}') from c
$$;
revoke all on function app.serie_cadena_de_pendiente(uuid, uuid) from public, anon, authenticated, service_role;

-- Exige foto: la vuelta no se cierra como hecha sin una foto subida y ligada a ella.
create or replace function app.serie_exige_foto() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if exists (select from public.pendiente_serie_vueltas v
               join public.pendiente_series s on s.id = v.serie_id and s.servicio_id = v.servicio_id
              where v.servicio_id = new.servicio_id and v.pendiente_id = new.id and s.exige_foto)
     and not exists (select from public.adjuntos j join public.archivos a on a.id = j.archivo_id
                      where j.pendiente_id = any (app.serie_cadena_de_pendiente(new.id, new.servicio_id))
                        and j.servicio_id = new.servicio_id
                        and a.subido_en is not null and a.anulado_en is null) then
    raise exception 'Esta vuelta pide foto: tómala antes de marcarla hecha'
      using errcode = 'P0001', hint = 'falta_foto';
  end if;
  return new;
end $$;
revoke all on function app.serie_exige_foto() from public, anon, authenticated, service_role;
create trigger serie_exige_foto before update of estado on public.pendientes
  for each row when (old.estado = 'abierto' and new.estado = 'resuelto')
  execute function app.serie_exige_foto();

-- Nacimiento (0141): cada vuelta nace nueva; no hereda la antigüedad de la vuelta anterior aunque se
-- haya cerrado hace un momento o como «no realizada» («se vuelve a pedir», rama 3).
do $$
declare
  def text := pg_get_functiondef('app.pendiente_nacimiento()'::regprocedure);
  nueva text;
begin
  nueva := replace(def, $v$elsif new.origen = 'manual' then$v$,
                   $v$elsif new.origen = 'manual' and not (new.datos ? 'serie') then$v$);
  if nueva = def then
    raise exception 'app.pendiente_nacimiento cambió: revisa la rama «se vuelve a pedir»';
  end if;
  execute nueva;
end $$;

-- ── 10. Egreso y alta ─────────────────────────────────────────────────────────
-- Cualquier egreso (alta, defunción, traslado, cambio de servicio, retiro o anulación): las series
-- terminan con él.
create or replace function app.series_al_egreso() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  perform app.series_terminar(new.id, new.servicio_id, 'egreso', app.personal_actual());
  return null;
end $$;
revoke all on function app.series_al_egreso() from public, anon, authenticated, service_role;
create trigger series_al_egreso after update of egreso_en on public.estancias
  for each row when (old.egreso_en is null and new.egreso_en is not null)
  execute function app.series_al_egreso();

-- fn_egresar_censo (0593): la vuelta vigente de una serie no pide decisión; la serie termina antes de
-- decidir lo abierto (después de la regla del prioritario del jefe, que sigue mandando).
do $$
declare
  def text := pg_get_functiondef(
    'app.fn_egresar_censo(uuid, public.tipo_egreso, public.medio_egreso, text, text, jsonb, text, timestamptz)'::regprocedure);
  ancla text := $v$    n := n + app.cerrar_prioritarios_al_salir(e, 'Al egreso: ya no aplica (defunción)');
  end if;
$v$;
  nueva text;
begin
  nueva := replace(def, ancla, ancla || $v$
  -- 0599 · Las series terminan con el egreso; su vuelta abierta se cierra sin pedir decisión.
  perform app.series_terminar(e.id, v_servicio, 'egreso', app.personal_actual());
$v$);
  if nueva = def then
    raise exception 'app.fn_egresar_censo cambió: revisa dónde terminan las series';
  end if;
  execute nueva;
end $$;

-- «Dar de alta» (0530): la vuelta vigente de una serie no cuenta como pendiente abierto.
do $$
declare
  def text := pg_get_functiondef('app.alta_bloqueos(public.estancias)'::regprocedure);
  nueva text;
begin
  nueva := replace(def,
    $v$where p.estancia_id = e.id and p.servicio_id = e.servicio_id and p.estado = 'abierto'$v$,
    $v$where p.estancia_id = e.id and p.servicio_id = e.servicio_id and p.estado = 'abierto'
         and not exists (select from public.pendiente_serie_vueltas v
                          where v.servicio_id = e.servicio_id and v.pendiente_id = p.id)$v$);
  if nueva = def then
    raise exception 'app.alta_bloqueos cambió: revisa qué pendientes bloquean el alta';
  end if;
  execute nueva;
end $$;

-- ── 11. Fotos de las vueltas ──────────────────────────────────────────────────
-- La foto se puede ligar a cualquier vuelta de una serie (además de VPO, VPA, ECG y radiografías).
do $$
declare
  def text := pg_get_functiondef(
    'app.fn_reservar_adjunto(uuid, public.tipo_archivo, text, bigint, public.modalidad_estudio, text, text, date, integer, uuid)'::regprocedure);
  nueva text;
begin
  nueva := replace(def,
    $v$and x.tipo = any (app.pendientes_con_foto(p_tipo))) then$v$,
    $v$and (x.tipo = any (app.pendientes_con_foto(p_tipo))
               or exists (select from public.pendiente_serie_vueltas v
                           where v.servicio_id = e.servicio_id and v.pendiente_id = x.id))) then$v$);
  if nueva = def then
    raise exception 'app.fn_reservar_adjunto cambió: revisa a qué pendientes se liga una foto';
  end if;
  execute nueva;
end $$;

-- ── 12. Lecturas ──────────────────────────────────────────────────────────────
-- Lo de la serie de un pendiente (para las listas que no traen datos, como Pendientes de hoy).
create or replace function app.serie_de_pendiente(p_pendiente uuid, p_servicio uuid) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('id', s.id, 'frecuencia', s.frecuencia, 'numero', v.numero,
                            'exige_foto', s.exige_foto, 'estado', s.estado)
    from public.pendiente_serie_vueltas v
    join public.pendiente_series s on s.id = v.serie_id and s.servicio_id = v.servicio_id
   where v.servicio_id = p_servicio and v.pendiente_id = p_pendiente
$$;
revoke all on function app.serie_de_pendiente(uuid, uuid) from public, anon, authenticated, service_role;

-- Resumen de una serie: vigente, hechas, omisiones (total y seguidas al final) y la última omisión.
create or replace function app.serie_resumen(s public.pendiente_series) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  with v as (
    select x.* from public.pendiente_serie_vueltas x where x.servicio_id = s.servicio_id and x.serie_id = s.id
  ), cerradas as (
    select v.*, row_number() over (order by v.periodo_desde desc) as atras from v where v.resultado is not null
  )
  select jsonb_build_object(
    'id', s.id, 'estancia_id', s.estancia_id, 'tipo', s.tipo, 'descripcion', s.descripcion, 'datos', s.datos,
    'nombre', app.serie_nombre(s.tipo, s.descripcion),
    'frecuencia', s.frecuencia, 'estado', s.estado, 'exige_foto', s.exige_foto,
    'hasta', s.hasta, 'veces', s.veces, 'hasta_fecha', s.hasta_fecha,
    'terminada_en', s.terminada_en, 'terminada_motivo', s.terminada_motivo,
    'asignada_a', (select jsonb_build_object('id', m.id, 'nombre', m.nombre_completo)
                     from public.personal m where m.id = s.asignada_a and m.servicio_id = s.servicio_id),
    'creada_por', (select jsonb_build_object('id', m.id, 'nombre', m.nombre_completo, 'tipo', m.tipo)
                     from public.personal m where m.id = s.creada_por and m.servicio_id = s.servicio_id),
    'creada_en', s.creada_en,
    'vigente', (select jsonb_build_object('pendiente_id', v.pendiente_id, 'numero', v.numero,
                                          'desde', v.periodo_desde, 'hasta', v.periodo_hasta)
                  from v where v.resultado is null),
    'vueltas', (select count(*) from v),
    'hechas', (select count(*) from v where v.resultado = 'hecha'),
    'omisiones', (select count(*) from v where v.resultado = 'no_realizada'),
    -- Seguidas: las no realizadas al final, sin contar la vigente.
    'racha', coalesce((select min(c.atras) - 1 from cerradas c where c.resultado <> 'no_realizada'),
                      (select count(*) from cerradas)),
    'ultima_omision', (select jsonb_build_object('numero', c.numero, 'desde', c.periodo_desde,
                                                 'hasta', c.periodo_hasta, 'motivo', c.motivo)
                         from cerradas c where c.resultado = 'no_realizada' order by c.atras limit 1))
$$;
revoke all on function app.serie_resumen(public.pendiente_series) from public, anon, authenticated, service_role;

-- Las series vivas de los pacientes en el censo del servicio de quien mira (marcas de la ficha y del
-- pase, y el tablero del jefe).
create or replace function app.series_del_piso() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
begin
  if v_servicio is null or coalesce(app.ambito(), '') not in ('jefe', 'personal') then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(app.serie_resumen(s) || jsonb_build_object('cama', e.cama, 'paciente', pa.nombre_completo)
                     order by e.cama nulls last, s.creada_en, s.id)
      from public.pendiente_series s
      join public.estancias e on e.id = s.estancia_id and e.servicio_id = v_servicio
                             and e.egreso_en is null and e.invalidada_en is null
      join public.pacientes pa on pa.id = e.paciente_id
     where s.servicio_id = v_servicio and s.estado <> 'terminada'), '[]'::jsonb);
end $$;
revoke all on function app.series_del_piso() from public, anon, service_role;
grant execute on function app.series_del_piso() to authenticated;

-- Todas las series de un paciente con sus vueltas (quién y cuándo, sus fotos en orden) y sus cambios:
-- la tira de la ficha.
create or replace function app.series_de_estancia(p_estancia uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
begin
  if v_servicio is null or coalesce(app.ambito(), '') not in ('jefe', 'personal') then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(app.serie_resumen(s) || jsonb_build_object(
             'tira', (select coalesce(jsonb_agg(jsonb_build_object(
                        'numero', v.numero, 'desde', v.periodo_desde, 'hasta', v.periodo_hasta,
                        'resultado', v.resultado, 'motivo', v.motivo, 'cerrada_en', v.cerrada_en,
                        'pendiente_id', v.pendiente_id,
                        'por', (select app.persona_breve(x.cerrado_por, v_servicio)
                                  from public.pendientes x
                                 where x.id = v.pendiente_id and x.servicio_id = v_servicio and x.cerrado_por is not null),
                        'nota', (select x.cierre_nota from public.pendientes x
                                  where x.id = v.pendiente_id and x.servicio_id = v_servicio),
                        'fotos', (select coalesce(jsonb_agg(app.adjunto_json(j, a) order by j.creado_en), '[]'::jsonb)
                                    from public.adjuntos j join public.archivos a on a.id = j.archivo_id
                                   where j.pendiente_id = any (app.serie_cadena_de_pendiente(v.pendiente_id, v_servicio))
                                     and j.servicio_id = v_servicio
                                     and a.subido_en is not null and a.anulado_en is null))
                      order by v.periodo_desde), '[]'::jsonb)
                        from public.pendiente_serie_vueltas v
                       where v.servicio_id = v_servicio and v.serie_id = s.id),
             'cambios', (select coalesce(jsonb_agg(jsonb_build_object(
                           'accion', c.accion, 'antes', c.antes, 'despues', c.despues, 'en', c.en,
                           'por', app.persona_breve(c.por, v_servicio)) order by c.en, c.id), '[]'::jsonb)
                           from public.pendiente_serie_cambios c
                          where c.servicio_id = v_servicio and c.serie_id = s.id))
           order by (s.estado = 'terminada'), s.creada_en desc, s.id)
      from public.pendiente_series s
     where s.servicio_id = v_servicio and s.estancia_id = p_estancia), '[]'::jsonb);
end $$;
revoke all on function app.series_de_estancia(uuid) from public, anon, service_role;
grant execute on function app.series_de_estancia(uuid) to authenticated;

-- Pendientes de hoy (0575): cada pedido dice si es la vuelta de una serie.
do $$
declare
  def text := pg_get_functiondef('app.pendientes_de_hoy_en(timestamptz)'::regprocedure);
  nueva text;
begin
  nueva := replace(def, $v$'nota', l.cierre_nota, 'reabierto', l.paso > 0,$v$,
                   $v$'nota', l.cierre_nota, 'reabierto', l.paso > 0,
               'serie', app.serie_de_pendiente(l.id, v_servicio),$v$);
  if nueva = def then
    raise exception 'app.pendientes_de_hoy_en cambió: revisa dónde va la serie';
  end if;
  execute nueva;
end $$;

-- ── 13. Tarea programada: cada 5 minutos ──────────────────────────────────────
do $$
begin
  if not exists (select from pg_available_extensions where name = 'pg_cron') then
    raise notice 'pg_cron no está disponible: no se programa series_de_pendientes (normal en el Postgres local de pruebas)';
    return;
  end if;
  create extension if not exists pg_cron;
  if not has_function_privilege('cron.schedule(text, text, text)', 'EXECUTE') then
    raise exception 'El rol % no puede ejecutar cron.schedule; concédelo antes de esta migración',
      current_user using errcode = '42501';
  end if;
  perform cron.schedule('series_de_pendientes', '*/5 * * * *', 'select app.series_al_dia_todas()');
end $$;

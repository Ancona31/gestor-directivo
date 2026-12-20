-- 1200 · «Mi servicio» por bloques (S0): el modelo (miservicio-decisiones.md §2, §3, §7, §8, §10;
-- miservicio-plan.md §3.1–§3.2).
--
--  · Sala propia: la que tiene UN solo servicio en sus chips «Servicios que pueden usarla» (se deriva
--    al leer: app.sala_propia_de, 1201). Aquí se convierten los datos una vez: cada sala viva con
--    «sala fija» (fija_servicio_hospital_id) queda con chips = solo ese servicio. La columna fija se
--    conserva como dato (ya no dice «de quién es»; app.tramos_de_la_unidad la sigue leyendo para
--    «abre»). Las listas de UN servicio sin fija previa también quedan propias (regla pura, supuesto 1).
--  · Reglas por unidad: tiempo de sala de fábrica (quirofano_unidad.tiempo_sala_min, 120): prellena la
--    duración sin catálogo y es lo que reserva un espacio prestado.
--  · salas.ofrece_libres: «Ofrecer los espacios libres» de una sala propia (al iniciar la junta, lo
--    libre aparece en la mesa). Nace apagado.
--  · programaciones_quirofano.colocada_en / colocada_por: la última vez que la cirugía recibió lugar
--    (programar, apartar, mover, reordenar la arrastrada); NO cambian al recalcular. programada_en /
--    programada_por siguen inmutables con su significado de siempre. Lo existente: colocada = programada.
--  · mesa_prestamos: espacios (o el turno completo) que el dueño de una sala propia presta a la mesa.
--    Un préstamo vivo no tomado cuenta en la cadena y en la suma como una fila de tiempo_sala_min
--    (1201); tomado, cuenta la programación que lo ocupa.
--  · mesa_registro gana los tipos 'prestado', 'recuperado', 'prestado_tomado' y 'programado_ms'.
--
-- Piso: no se quita ni cambia nada de lo que lee (sala, inicio, fin, estado, programación vigente);
-- solo se AGREGAN columnas. Varias unidades: unidad y servicio obligatorios con llave compuesta, RLS
-- activa y forzada con lectura de la unidad de Quirófano, sin escritura directa (todo por funciones
-- de 1202–1205), todo único con la unidad. Nada se borra.

-- ── 1. Reglas, salas y marcas de tiempo ─────────────────────────────────────────────────────────
alter table public.quirofano_unidad
  add column tiempo_sala_min smallint not null default 120 check (tiempo_sala_min between 30 and 600);

alter table public.salas
  add column ofrece_libres boolean not null default false;

alter table public.programaciones_quirofano
  add column colocada_en timestamptz,
  add column colocada_por uuid references public.personal (id);

-- Lo existente: colocada = programada. Sin disparadores (la regla «lo liberado no revive» de 0900 y
-- la auditoría no aplican a un relleno de columnas nuevas; ninguna hora ni lugar cambia).
alter table public.programaciones_quirofano disable trigger user;
update public.programaciones_quirofano set colocada_en = programada_en, colocada_por = programada_por
 where colocada_en is null;
alter table public.programaciones_quirofano enable trigger user;

-- Lo nuevo nace con su marca; cambiar de sala, día o turno la renueva (mover, autorizar, regresar),
-- salvo que quien escribe ya la haya puesto. Reacomodar dentro del turno (reordenar) y recalcular
-- horas no la tocan: reordenar la pone a mano solo en la que se arrastró (1202).
create or replace function app.programacion_colocada() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if tg_op = 'INSERT' then
    new.colocada_en := coalesce(new.colocada_en, new.programada_en, now());
    new.colocada_por := coalesce(new.colocada_por, new.programada_por);
    return new;
  end if;
  if new.liberada_en is null
     and (new.sala_id, new.fecha, new.turno) is distinct from (old.sala_id, old.fecha, old.turno)
     and new.colocada_en is not distinct from old.colocada_en then
    new.colocada_en := now();
    new.colocada_por := coalesce((select x.id from public.personal x
                                   where x.id = app.personal_actual() and x.unidad_id = new.unidad_id),
                                 new.colocada_por);
  end if;
  return new;
end $$;
revoke all on function app.programacion_colocada() from public, anon, authenticated, service_role;
create trigger colocada before insert or update on public.programaciones_quirofano
  for each row execute function app.programacion_colocada();

-- ── 2. Préstamos ────────────────────────────────────────────────────────────────────────────────
create table public.mesa_prestamos (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  -- Servicio de Argus del dueño (quien presta).
  servicio_id uuid not null,
  -- El dueño (= app.sala_propia_de al prestar).
  servicio_hospital_id uuid not null,
  sala_id uuid not null,
  fecha date not null,
  turno public.turno_quirurgico not null,
  espacio smallint not null check (espacio between 1 and 24),
  turno_completo boolean not null default false,
  prestado_por uuid not null references public.personal (id),
  prestado_en timestamptz not null default now(),
  -- La programación que lo ocupa (nula: libre en la mesa). tomado_en se fija al apartarlo (antes de
  -- crear la programación, para que la cadena ya no lo cuente) y se borra si esa programación se
  -- libera o se va de ese espacio.
  tomado_programacion_id uuid,
  tomado_en timestamptz,
  recuperado_en timestamptz,
  recuperado_por uuid references public.personal (id),
  clave_idempotencia uuid,
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  check (not turno_completo or espacio = 1),
  check (tomado_programacion_id is null or tomado_en is not null),
  check ((recuperado_en is null) = (recuperado_por is null)),
  check (recuperado_en is null or tomado_en is null),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (servicio_hospital_id, unidad_id) references public.servicios_hospital (id, unidad_id),
  foreign key (sala_id, unidad_id) references public.salas (id, unidad_id),
  foreign key (tomado_programacion_id, unidad_id) references public.programaciones_quirofano (id, unidad_id),
  unique (id, unidad_id)
);
comment on table public.mesa_prestamos is
  'Espacios (o turnos completos) que el dueño de una sala propia presta a la mesa de la colegiada (1200). Libre: cuenta en la cadena como tiempo de sala; tomado: lo ocupa una programación. Nunca se borra (se recupera).';
create unique index mesa_prestamos_vivo on public.mesa_prestamos (unidad_id, sala_id, fecha, turno, espacio)
  where recuperado_en is null;
create unique index mesa_prestamos_clave on public.mesa_prestamos (unidad_id, clave_idempotencia)
  where clave_idempotencia is not null;
create index mesa_prestamos_fecha on public.mesa_prestamos (unidad_id, fecha) where recuperado_en is null;
create index mesa_prestamos_tomado on public.mesa_prestamos (unidad_id, tomado_programacion_id)
  where tomado_programacion_id is not null;

create trigger tocar before update on public.mesa_prestamos for each row execute function app.tocar_fila();
-- Unidad, servicio, lugar y creación no cambian (la misma regla de las tablas de la mesa, 1150).
create trigger fija before update on public.mesa_prestamos for each row execute function app.mesa_fila_fija();
-- Sin disparador `quirofano` propio: prestar y recuperar escriben mesa_registro, y tomar o soltar un
-- préstamo cambia la programación; esas dos ya avisan al tema quirofano:<unidad> y mueven la huella.
alter table public.mesa_prestamos enable row level security;
alter table public.mesa_prestamos force row level security;
revoke all on public.mesa_prestamos from public, anon, authenticated, service_role;
-- Sin grant: se lee por las funciones de 1204 (el dueño en «Mi servicio», todos en la mesa). La
-- política existe por si algún día se concede: nunca fuera de la unidad de Quirófano de la sesión.
create policy mesa_prestamos_leer on public.mesa_prestamos for select to authenticated
  using (unidad_id = (select app.unidad_quirofano()));
call auditoria.activar('public.mesa_prestamos');

-- Si la programación que ocupaba un préstamo se libera (liberar, suspender, cancelar) o se va de
-- ese lugar, el préstamo vuelve a «libre en la mesa» (no regresa solo al dueño).
create or replace function app.prestamo_soltar() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if new.liberada_en is not null
     or (new.sala_id, new.fecha, new.turno, new.espacio) is distinct from (old.sala_id, old.fecha, old.turno, old.espacio) then
    update public.mesa_prestamos x set tomado_programacion_id = null, tomado_en = null
     where x.unidad_id = new.unidad_id and x.tomado_programacion_id = new.id and x.recuperado_en is null
       and (new.liberada_en is not null
            or (x.sala_id, x.fecha, x.turno, x.espacio) is distinct from (new.sala_id, new.fecha, new.turno, new.espacio));
  end if;
  return null;
end $$;
revoke all on function app.prestamo_soltar() from public, anon, authenticated, service_role;
create trigger prestamo_soltar after update on public.programaciones_quirofano
  for each row execute function app.prestamo_soltar();

-- ── 3. Registro de la mesa: tipos nuevos ────────────────────────────────────────────────────────
alter table public.mesa_registro drop constraint mesa_registro_tipo_check;
alter table public.mesa_registro
  add constraint mesa_registro_tipo_check
    check (tipo in ('apartado', 'propuesto', 'aceptado', 'desacuerdo', 'movido', 'liberado',
                    'turno_completo', 'forzado', 'cedio', 'no_listo_se_queda',
                    'no_listo_cambiada', 'extemporaneo_pedido', 'autorizado', 'no_autorizado',
                    'extemporaneo_moderador', 'presente_app', 'presente_agregado',
                    'presente_quitado', 'alta_en_junta', 'adelantado', 'duracion', 'cerrada',
                    'prestado', 'recuperado', 'prestado_tomado', 'programado_ms'));

-- ── 4. Conversión: sala fija → chips de un solo servicio (una vez, unidad por unidad) ──────────────
-- Por cada sala viva de la unidad con fija F: admite := 'lista', se anulan los permitidos ≠ F, se
-- asegura F; ofrece_libres := false. El resto de salas, como estén. → cuántas convirtió.
create or replace function app.ms_convertir_fijas(p_unidad uuid) returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s record;
  n integer := 0;
begin
  for s in select x.* from public.salas x
            join public.servicios_hospital h on h.id = x.fija_servicio_hospital_id and h.unidad_id = x.unidad_id
           where x.unidad_id = p_unidad and x.quitada_en is null and x.fija_servicio_hospital_id is not null
           order by x.orden, x.nombre, x.id loop
    update public.sala_servicios_permitidos p set anulado_en = now()
     where p.unidad_id = p_unidad and p.sala_id = s.id and p.anulado_en is null
       and p.servicio_hospital_id <> s.fija_servicio_hospital_id;
    insert into public.sala_servicios_permitidos (unidad_id, servicio_id, sala_id, servicio_hospital_id)
    select p_unidad, s.servicio_id, s.id, s.fija_servicio_hospital_id
     where not exists (select from public.sala_servicios_permitidos p
                        where p.unidad_id = p_unidad and p.sala_id = s.id and p.anulado_en is null
                          and p.servicio_hospital_id = s.fija_servicio_hospital_id);
    update public.salas x set admite = 'lista', ofrece_libres = false
     where x.id = s.id and x.unidad_id = p_unidad;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function app.ms_convertir_fijas(uuid) from public, anon, authenticated, service_role;

do $$
declare
  u uuid;
  s record;
  n integer;
begin
  for u in select distinct x.unidad_id from public.salas x
            where x.quitada_en is null and x.fija_servicio_hospital_id is not null loop
    n := app.ms_convertir_fijas(u);
    raise notice '1200: % sala(s) fija(s) de la unidad % quedan como sala propia de su servicio', n, u;
  end loop;
  -- Lo que queda propio por la regla (incluye las listas de un servicio sin fija previa).
  for s in select x.unidad_id, x.nombre, h.abreviatura
             from public.salas x
             join lateral (select array_agg(p.servicio_hospital_id) as l
                             from public.sala_servicios_permitidos p
                             join public.servicios_hospital y on y.id = p.servicio_hospital_id
                                                             and y.unidad_id = p.unidad_id and y.quitado_en is null
                            where p.unidad_id = x.unidad_id and p.sala_id = x.id and p.anulado_en is null) a on true
             join public.servicios_hospital h on h.id = a.l[1]
            where x.quitada_en is null and x.admite = 'lista' and cardinality(a.l) = 1
            order by x.unidad_id, x.orden, x.nombre loop
    raise notice '1200: sala propia: % (%) en la unidad %', s.nombre, s.abreviatura, s.unidad_id;
  end loop;
end $$;

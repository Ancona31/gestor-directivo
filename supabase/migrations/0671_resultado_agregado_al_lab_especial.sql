-- 0671 · Laboratorio especial: agregar el resultado después de cerrado (g1; decisión del jefe,
-- entrevista del 6 dic, noche: docs/especificacion/origen/resultados-en-completados.md, «Decisiones
-- del 6 dic, noche (g1)»).
--
-- «Igual que la curación deja "Agregar foto" desde el detalle del completado, un laboratorio especial
-- cerrado sin resultado (p. ej. al egreso) o al que le llegó tarde debe permitir agregar el texto del
-- resultado y/o la foto del reporte desde su detalle; queda registrado quién y cuándo lo agregó.»
--
--  · El texto va en una tabla propia, public.pendiente_resultados_agregados: una fila por cada vez
--    que se agrega, con quién y cuándo. No se reescribe el cierre original (cierre_nota, cerrado_por y
--    cerrado_en quedan como estaban); se AÑADE. Inmutable, sin delete, auditada.
--  · La foto del reporte ya se podía ligar a un laboratorio especial cerrado (0650: app.
--    pendientes_con_foto('documento') lo admite y app.fn_reservar_adjunto no pide que esté abierto);
--    el adjunto guarda quién lo subió y cuándo. Aquí solo se abre en la pantalla.
--  · Permiso: el mismo de completar pendientes (app.exigir_captura + app.exigir_quien_completa: el
--    médico de base no completa).
--  · Solo el laboratorio especial cerrado como resuelto (hecho, «al egreso» o «en consulta externa»).
--    «No aplica» y anulado no: no se hicieron.
--  · El texto sale con el resto del resultado (app.resultado_de_pendiente → «agregados»): en el
--    renglón del completado, el detalle, «Desde el último pase», «Lo último» del pase y «Pendientes de
--    hoy». El resultado del laboratorio especial sigue siendo texto del pendiente y NO entra a la
--    pestaña de laboratorios (confirmado por el jefe).
--
-- Varias unidades: la tabla lleva unidad_id y servicio_id con llaves compuestas a servicios,
-- estancias y pendientes; RLS activo y forzado, lectura por app.servicio_id(); la clave de
-- idempotencia es única por servicio. La función toma el servicio de la sesión en su primera línea y
-- busca el pendiente con él; el servicio nunca viene del cliente.

-- ── 1. La tabla ───────────────────────────────────────────────────────────────
create table public.pendiente_resultados_agregados (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  estancia_id uuid not null,
  pendiente_id uuid not null,
  texto text not null,
  clave_idempotencia uuid,
  creado_por uuid not null,
  creado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (estancia_id, servicio_id) references public.estancias (id, servicio_id),
  foreign key (pendiente_id, servicio_id) references public.pendientes (id, servicio_id),
  foreign key (pendiente_id, estancia_id) references public.pendientes (id, estancia_id),
  foreign key (creado_por, servicio_id) references public.personal (id, servicio_id),
  constraint pendiente_resultados_agregados_texto
    check (length(texto) between 1 and 300 and texto !~ '[[:cntrl:]]')
);
comment on table public.pendiente_resultados_agregados is
  'Resultado que se agregó después de cerrar un laboratorio especial (0671): texto, quién y cuándo. No reescribe el cierre. Inmutable.';
create unique index pendiente_resultados_agregados_clave
  on public.pendiente_resultados_agregados (servicio_id, clave_idempotencia) where clave_idempotencia is not null;
create index pendiente_resultados_agregados_pendiente on public.pendiente_resultados_agregados (pendiente_id);
create trigger inmutable before update or delete on public.pendiente_resultados_agregados
  for each row execute function app.impedir_cambios();

alter table public.pendiente_resultados_agregados enable row level security;
alter table public.pendiente_resultados_agregados force row level security;
revoke all on public.pendiente_resultados_agregados from public, anon, authenticated, service_role;
grant select on public.pendiente_resultados_agregados to authenticated;
create policy pendiente_resultados_agregados_leer on public.pendiente_resultados_agregados for select to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.ambito()) in ('jefe', 'personal'));
call auditoria.activar('public.pendiente_resultados_agregados');

-- ── 2. Agregar el resultado ─────────────────────────────────────────────────────
create or replace function app.fn_agregar_resultado_pendiente(
  p_pendiente uuid, p_texto text, p_clave_idempotencia uuid default null
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_texto text := nullif(regexp_replace(trim(coalesce(p_texto, '')), '\s+', ' ', 'g'), '');
  p public.pendientes;
  r public.pendiente_resultados_agregados;
begin
  perform app.exigir_quien_completa();
  if p_clave_idempotencia is not null then
    select * into r from public.pendiente_resultados_agregados x
     where x.servicio_id = v_servicio and x.clave_idempotencia = p_clave_idempotencia;
    if r.id is not null then
      if r.pendiente_id <> p_pendiente then
        raise exception 'Clave de idempotencia ya usada' using errcode = '22023';
      end if;
      return jsonb_build_object('agregado', to_jsonb(r), 'repetido', true);
    end if;
  end if;
  select * into p from public.pendientes x
   where x.id = p_pendiente and x.servicio_id = v_servicio
   for share;
  if p.id is null then
    raise exception 'Pendiente no encontrado' using errcode = 'P0002';
  end if;
  if p.tipo <> 'lab_especial' then
    raise exception 'El resultado se agrega después solo a un laboratorio especial' using errcode = '22023';
  end if;
  if p.estado <> 'resuelto' then
    raise exception 'Solo a un laboratorio especial ya cerrado como hecho' using errcode = 'P0001';
  end if;
  if v_texto is null then
    raise exception 'Escribe lo que dice el reporte' using errcode = '22023', hint = 'falta_resultado';
  end if;
  if length(v_texto) > 300 or v_texto ~ '[[:cntrl:]]' then
    raise exception 'El resultado cabe en 300 letras' using errcode = '22023';
  end if;
  insert into public.pendiente_resultados_agregados
    (unidad_id, servicio_id, estancia_id, pendiente_id, texto, clave_idempotencia, creado_por)
  values (p.unidad_id, p.servicio_id, p.estancia_id, p.id, v_texto, p_clave_idempotencia, app.personal_actual())
  returning * into r;
  return jsonb_build_object('agregado', to_jsonb(r), 'repetido', false);
end $$;
revoke all on function app.fn_agregar_resultado_pendiente(uuid, text, uuid) from public, anon, authenticated, service_role;
grant execute on function app.fn_agregar_resultado_pendiente(uuid, text, uuid) to authenticated;
comment on function app.fn_agregar_resultado_pendiente(uuid, text, uuid) is
  'g1 (0671): agrega el texto del resultado a un laboratorio especial ya cerrado, con quién y cuándo; no reescribe el cierre.';

-- ── 3. Sale con el resto del resultado ──────────────────────────────────────────
do $$
declare
  def text := pg_get_functiondef('app.resultado_de_pendiente(public.pendientes)'::regprocedure);
  viejo text := $v$    'nota', nullif(trim(p.cierre_nota), ''),$v$;
  nuevo text := $v$    'nota', nullif(trim(p.cierre_nota), ''),
    -- Lo que se agregó después de cerrarlo (0671), con quién y cuándo, en orden.
    'agregados', (select jsonb_agg(jsonb_build_object(
                           'texto', g.texto, 'en', g.creado_en,
                           'por', (select jsonb_build_object('id', m.id, 'nombre', m.nombre_completo)
                                     from public.personal m
                                    where m.id = g.creado_por and m.servicio_id = g.servicio_id))
                         order by g.creado_en, g.id)
                    from public.pendiente_resultados_agregados g
                   where g.servicio_id = p.servicio_id and g.pendiente_id = p.id),$v$;
begin
  if position(viejo in def) = 0 or position(viejo in substr(def, position(viejo in def) + 1)) > 0 then
    raise exception '0671: app.resultado_de_pendiente cambió; revisa el parche';
  end if;
  execute replace(def, viejo, nuevo);
end $$;

-- 1490 · La solicitud de consulta externa lleva dos teléfonos de contacto del paciente (pedido 2026-12-29-128; número provisional;
-- docs/especificacion/quirofano-servicio.md). Ángel, 29-dic: el primero es obligatorio y el segundo puede ir vacío.
--
--  · public.solicitudes_externa.telefono_contacto y telefono_contacto_2: 10 dígitos. Vacíos en las de antes.
--  · app.telefono_diez: los 10 dígitos de lo que se escribió, sin la clave del país.
--  · app.fn_solicitar_externa los exige y los guarda; lo demás queda igual.
--  · app.concentrado_solicitudes y app.concentrado_buscar («Solicitudes» y «Mis solicitudes») los traen en «telefonos», para
--    el detalle de la solicitud (Ángel, 30-dic); quién las ve no cambia.
--
-- Varias unidades: los renglones ya son de su servicio y unidad (RLS de 0890); nada cruza.

alter table public.solicitudes_externa
  add column telefono_contacto text check (telefono_contacto ~ '^[0-9]{10}$'),
  add column telefono_contacto_2 text check (telefono_contacto_2 ~ '^[0-9]{10}$'),
  add constraint solicitudes_externa_telefonos check (
    telefono_contacto_2 is null or (telefono_contacto is not null and telefono_contacto_2 <> telefono_contacto));
comment on column public.solicitudes_externa.telefono_contacto is 'Teléfono de contacto del paciente, 10 dígitos. Vacío solo en las solicitudes de antes de 1490.';
comment on column public.solicitudes_externa.telefono_contacto_2 is 'Segundo teléfono de contacto; puede ir vacío.';

create function app.telefono_diez(p text) returns text
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select substring(regexp_replace(p, '\D', '', 'g') from '^(?:521?)?([0-9]{10})$')
$$;
revoke all on function app.telefono_diez(text) from public, anon, authenticated;

do $$
declare
  x record;
  def text := pg_get_functiondef('app.fn_solicitar_externa(jsonb, jsonb, jsonb, jsonb, jsonb, uuid)'::regprocedure);
begin
  for x in select * from (values
    ($a$  v_edad := (p_paciente ->> 'edad')::integer;
$a$, $d$  v_edad := (p_paciente ->> 'edad')::integer;
  if nullif(btrim(p_paciente ->> 'telefono'), '') is null then
    raise exception 'Falta un teléfono de contacto' using errcode = '22023';
  end if;
  v_telefono := app.telefono_diez(p_paciente ->> 'telefono');
  if v_telefono is null then
    raise exception 'El teléfono 1 lleva 10 dígitos' using errcode = '22023';
  end if;
  if nullif(btrim(p_paciente ->> 'telefono_2'), '') is not null then
    v_telefono_2 := app.telefono_diez(p_paciente ->> 'telefono_2');
    if v_telefono_2 is null then
      raise exception 'El teléfono 2 lleva 10 dígitos, o déjalo vacío' using errcode = '22023';
    end if;
    -- El mismo dos veces es uno.
    v_telefono_2 := nullif(v_telefono_2, v_telefono);
  end if;
$d$),
    ($a$  v_edad integer;
$a$, $d$  v_edad integer;
  v_telefono text;
  v_telefono_2 text;
$d$),
    ($a$     clave_idempotencia)
  values$a$, $d$     clave_idempotencia, telefono_contacto, telefono_contacto_2)
  values$d$),
    ($a$v_yo, v_hoy, p_clave)$a$, $d$v_yo, v_hoy, p_clave, v_telefono, v_telefono_2)$d$)
  ) v (antes, despues) loop
    if strpos(def, x.antes) = 0 then
      raise exception '1490: app.fn_solicitar_externa cambió: %', x.antes;
    end if;
    def := replace(def, x.antes, x.despues);
  end loop;
  execute def;
end $$;

do $$
declare
  f text;
  def text;
  antes constant text := 'jsonb_agg(to_jsonb(d) order by';
begin
  foreach f in array array['app.concentrado_solicitudes(integer, boolean)', 'app.concentrado_buscar(text, integer, boolean)'] loop
    def := pg_get_functiondef(f::regprocedure);
    if strpos(def, antes) = 0 then
      raise exception '1490: % cambió', f;
    end if;
    execute replace(def, antes, $d$jsonb_agg(to_jsonb(d) || jsonb_build_object('telefonos', array(
                select x.tel from public.solicitudes_externa se, unnest(array[se.telefono_contacto, se.telefono_contacto_2]) with ordinality x (tel, n)
                 where se.id = d.solicitud_id and se.servicio_id = v_servicio and x.tel is not null order by x.n)) order by$d$);
  end loop;
end $$;

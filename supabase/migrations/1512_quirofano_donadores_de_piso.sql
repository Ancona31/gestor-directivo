-- 1512 · Quirófano dice de los donadores lo mismo que Piso (pedido 127 f).
--
--  · Lo que llegó lo cuenta app.donadores_cuenta (1501). La mesa y la cola de «Mi servicio» lo enseñan junto a su propio dato, que
--    no cambia. Solo al servicio del paciente.
--  · app.ms_sangre_de leía solo el último pendiente de donadores: ahora parte de esa misma cuenta. Lo de una consulta externa no
--    tiene cuenta en Piso.

-- La cuenta de ahora de un paciente; nada si no es del servicio de quien mira o si nunca se pidieron.
create function app.quirofano_donadores_de_piso(p_estancia uuid) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  with s as (select app.servicio_id() as id where app.ambito() in ('jefe', 'personal'))
  select jsonb_build_object('pedidos', (array_agg(d.pedidos order by d.n desc))[1],
                            'llegaron', (array_agg(d.llegaron order by d.n desc))[1],
                            'sinNumero', (array_agg(d.sin_numero order by d.n desc))[1],
                            'contestado', bool_or(d.contestado))
    from s cross join lateral app.donadores_cuenta(s.id, p_estancia) with ordinality
         d (pendiente_id, abierto, pedidos, llegaron, sin_numero, contestado, cuentas, n)
  having count(*) > 0
$$;
revoke all on function app.quirofano_donadores_de_piso(uuid) from public, anon, authenticated, service_role;

-- «sangre»: los paquetes de la cirugía o, si no los dice, los que pidió Piso. «sangreLista»: ya llegó uno (basta uno, como en la
-- mesa) o Piso los confirmó sin decir cuántos.
create or replace function app.ms_sangre_de(p_estancia uuid, p_cirugia uuid) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object(
    'sangre', coalesce(
      (select c.sangre_paquetes::integer from public.cirugias c where c.id = p_cirugia and c.servicio_id = app.servicio_id()),
      nullif((x.d ->> 'pedidos')::integer, 0)),
    'sangreLista', coalesce((x.d ->> 'contestado')::boolean
                            and ((x.d ->> 'sinNumero')::boolean or (x.d ->> 'llegaron')::integer > 0), false),
    'donadoresPiso', x.d)
    from (select app.quirofano_donadores_de_piso(p_estancia) as d) x
$$;

do $$
declare
  f regprocedure := 'app.mesa_protocolo(uuid, text, uuid)';
  def text := pg_get_functiondef(f);
  antes text := $a$                              'vpo', null, 'vpa', null, 'labs', null, 'editable', false,
                              'donadores', coalesce(d.donadores, 0), 'material', v_material,$a$;
begin
  if (length(def) - length(replace(def, antes, ''))) / length(antes) <> 1 then
    raise exception '1512: % cambió', f;
  end if;
  execute replace(def, antes, antes || $d$
                              'donadoresPiso', case when v_serv = app.servicio_id() then app.quirofano_donadores_de_piso(e.id) end,$d$);
end $$;

-- La mesa enseña del protocolo solo los campos de esta lista.
do $$
declare
  f regprocedure := 'app.mesa_protocolo_json(jsonb)';
  def text := pg_get_functiondef(f);
  antes text := $a$'donadores', coalesce((pr ->> 'donadores')::integer, 0),$a$;
begin
  if (length(def) - length(replace(def, antes, ''))) / length(antes) <> 1 then
    raise exception '1512: % cambió', f;
  end if;
  execute replace(def, antes, antes || $d$ 'donadoresPiso', pr -> 'donadoresPiso',$d$);
end $$;

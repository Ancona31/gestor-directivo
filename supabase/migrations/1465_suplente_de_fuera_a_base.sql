-- El suplente de fuera que se queda en el servicio pasa a médico de base, sin otra alta: es la misma persona, con su
-- matrícula, su PIN y lo que hizo.
--   1. Al de fuera no se le pone turno. Ponérselo en su ficha lo deja como médico de base: su acceso ya no se cierra solo.
--   2. «Deshacer» quita ese turno y lo regresa a suplente de fuera, si después no se le dio otro papel ni una ausencia.
--   3. Dar de alta su matrícula, o ponerla en otra ficha, dice de quién es. La de otro servicio sigue sin decirlo.

-- Desde 1446 alguno pudo quedar con turno sin ser de base: se le pone otra vez desde su ficha.
update public.medicos_base set turno = null where de_fuera and turno is not null;
alter table public.medicos_base add constraint medicos_base_de_fuera_sin_turno check (not de_fuera or turno is null);
comment on column public.medicos_base.de_fuera is
  'Solo entra en las fechas de las ausencias que suple. La app no la escribe; se quita al ponerle turno en su ficha (fn_editar_persona).';

-- Si esa matrícula es de un suplente de fuera activo de este servicio, lo dice: se cambia su ficha, no se da de alta otra vez.
create function app.exigir_matricula_sin_suplente(p_servicio uuid, p_persona uuid, p_matricula text) returns void
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_nombre text;
begin
  select p.nombre_completo into v_nombre
    from public.medicos_base m join public.personal p on p.id = m.personal_id and p.servicio_id = m.servicio_id
   where m.servicio_id = p_servicio and m.matricula = p_matricula and m.de_fuera and p.activo
     and m.personal_id is distinct from p_persona;
  if found then
    raise exception 'Esa matrícula es de un suplente de fuera (matricula)' using errcode = '23505',
      hint = 'matricula_de_suplente', detail = v_nombre;
  end if;
end $$;
revoke all on function app.exigir_matricula_sin_suplente(uuid, uuid, text) from public, anon, authenticated, service_role;

-- ¿El turno que tiene fue el que lo pasó a médico de base?
create function app.paso_a_base_con_su_turno(p public.personal) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce((select 'de_fuera' = any (c.campos)
                     from auditoria.cambios c
                    where c.tabla = 'public.medicos_base' and c.registro_id = p.id and c.servicio_id = p.servicio_id
                      and c.operacion = 'U' and 'turno' = any (c.campos)
                    order by c.ocurrido_en desc, c.id desc
                    limit 1), false)
$$;
revoke all on function app.paso_a_base_con_su_turno(public.personal) from public, anon, authenticated, service_role;

do $$
declare
  c record;
  v text;
begin
  for c in select * from (values
    ('app.fn_alta_medico_base(text, text, public.turno_laboral, boolean, uuid)',
     '  insert into public.personal (unidad_id, servicio_id, tipo, nombre_completo)
',
     '  perform app.exigir_matricula_sin_suplente(v_servicio, null, v_matricula);
  insert into public.personal (unidad_id, servicio_id, tipo, nombre_completo)
'),
    ('app.fn_editar_persona(uuid, text, text, jsonb, uuid)',
     '  v_igual boolean;
begin
',
     '  v_igual boolean;
  v_a_base boolean := false;
begin
'),
    ('app.fn_editar_persona(uuid, text, text, jsonb, uuid)',
     '  if not v_igual then
    if v_tabla',
     '  if not v_igual then
    if p_campo = ''matricula'' then
      perform app.exigir_matricula_sin_suplente(p.servicio_id, p.id, v_valor);
    end if;
    if v_tabla'),
    ('app.fn_editar_persona(uuid, text, text, jsonb, uuid)',
     '    elsif p_campo = ''turno'' then
      update public.medicos_base m set turno = v_valor::public.turno_laboral where m.personal_id = p.id;
',
     '    elsif p_campo = ''turno'' and v_valor is null and app.paso_a_base_con_su_turno(p) then
      -- Deshacer su paso a médico de base (1465).
      if exists (select from public.medicos_base m where m.personal_id = p.id and m.servicio_id = p.servicio_id and m.orden_rol is not null)
         or exists (select from public.suplencias_jefatura x where x.personal_id = p.id and x.servicio_id = p.servicio_id and x.anulado_en is null
                      and x.hasta >= app.hoy_del_servicio(p.servicio_id))
         or exists (select from public.moderadores_colegiada x where x.personal_id = p.id and x.servicio_id = app.anfitrion_de(p.unidad_id)
                      and x.anulado_en is null)
         or exists (select from public.ausentismos x where x.personal_id = p.id and x.servicio_id = p.servicio_id and x.anulado_en is null) then
        raise exception ''Ya tiene otro papel o una ausencia en el servicio: se queda como médico de base'' using errcode = ''22023'';
      end if;
      update public.medicos_base m set turno = null, de_fuera = true
       where m.personal_id = p.id and m.servicio_id = p.servicio_id;
    elsif p_campo = ''turno'' then
      -- Al suplente de fuera, su turno lo deja como médico de base (1465).
      v_a_base := app.es_de_fuera(p.id);
      update public.medicos_base m set turno = v_valor::public.turno_laboral, de_fuera = false
       where m.personal_id = p.id and m.servicio_id = p.servicio_id;
'),
    ('app.fn_editar_persona(uuid, text, text, jsonb, uuid)',
     'jsonb_build_object(''igual'', v_igual)',
     'jsonb_build_object(''igual'', v_igual) || case when v_a_base then ''{"a_base": true}'' else ''{}'' end::jsonb')) z (funcion, antes, despues)
  loop
    v := pg_get_functiondef(c.funcion::regprocedure);
    if (length(v) - length(replace(v, c.antes, ''))) / length(c.antes) <> 1 then
      raise exception '% ya no es la que se esperaba', c.funcion;
    end if;
    execute replace(v, c.antes, c.despues);
  end loop;
end $$;

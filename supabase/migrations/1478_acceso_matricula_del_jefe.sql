-- 1478 · Acceso: la matrícula del jefe (pedido 2026-12-29-132). Opcional y con las reglas de las demás: de 5 a 12 números y una
-- sola persona por hospital. La guarda el jefe titular con app.fn_editar_persona (1336).
-- El suplente de jefatura es médico de base: la suya es la de medicos_base y no se guarda otra vez.
-- Quien arma un formato lee la de cualquiera con app.matricula_de(persona, servicio).

-- Como medicos_base y residentes (0171). El renglón nace al guardarla: un jefe sin renglón no tiene matrícula.
create table public.jefes (
  personal_id uuid primary key,
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  tipo public.tipo_personal not null default 'jefe' check (tipo = 'jefe'),
  matricula text check (matricula ~ '^[0-9]{5,12}$'),
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  constraint jefes_personal foreign key (personal_id, servicio_id, tipo) references public.personal (id, servicio_id, tipo)
);
create unique index jefes_matricula_unica on public.jefes (unidad_id, matricula) where matricula is not null;
comment on table public.jefes is 'Datos propios del jefe de servicio. Solo la escribe app.fn_editar_persona.';

alter table public.jefes enable row level security;
alter table public.jefes force row level security;
revoke all on public.jefes from public, anon, authenticated, service_role;
grant select on public.jefes to authenticated;
create policy jefes_leer on public.jefes for select to authenticated
  using (servicio_id = (select app.servicio_id())
         and ((select app.es_jefe())
              or ((select app.ambito()) in ('personal', 'quirofano')
                  and exists (select from public.personal p where p.id = personal_id))));

create trigger identidad before update on public.jefes for each row execute function app.datos_propios_identidad();
create trigger tocar before update on public.jefes for each row execute function app.tocar_fila();
call auditoria.activar('public.jefes', '{}', '{personal_id}');

-- Una sola persona por matrícula en el hospital, ahora entre las tres tablas.
create or replace function app.matricula_libre() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if new.matricula is not null and (
       (tg_table_name <> 'medicos_base' and exists (
          select from public.medicos_base m where m.unidad_id = new.unidad_id and m.matricula = new.matricula))
    or (tg_table_name <> 'residentes' and exists (
          select from public.residentes r where r.unidad_id = new.unidad_id and r.matricula = new.matricula))
    or (tg_table_name <> 'jefes' and exists (
          select from public.jefes j where j.unidad_id = new.unidad_id and j.matricula = new.matricula))) then
    raise exception 'Ya hay alguien con esa matrícula en la unidad (matricula)' using errcode = '23505';
  end if;
  return new;
end $$;
create trigger matricula_libre before insert or update of matricula on public.jefes
  for each row execute function app.matricula_libre();

create function app.matricula_de(p_persona uuid, p_servicio uuid) returns text
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(
    (select m.matricula from public.medicos_base m where m.personal_id = p_persona and m.servicio_id = p_servicio),
    (select r.matricula from public.residentes r where r.personal_id = p_persona and r.servicio_id = p_servicio),
    (select j.matricula from public.jefes j where j.personal_id = p_persona and j.servicio_id = p_servicio))
$$;
comment on function app.matricula_de(uuid, uuid) is
  'La matrícula de una persona de ese servicio: médico de base (también el suplente de jefatura), residente o jefe. Null, no la ha puesto.';
revoke all on function app.matricula_de(uuid, uuid) from public, anon, authenticated, service_role;

do $$
declare
  c record;
  v text := pg_get_functiondef('app.fn_editar_persona(uuid, text, text, jsonb, uuid)'::regprocedure);
begin
  for c in select * from (values
    ('and p_campo in (''matricula'', ''grado'') then ''public.residentes'' end;',
     'and p_campo in (''matricula'', ''grado'') then ''public.residentes''
    when p.tipo = ''jefe'' and p_campo = ''matricula'' then ''public.jefes'' end;'),
    ('  elsif v_tabla = ''public.residentes'' then
',
     '  elsif v_tabla = ''public.jefes'' then
    select x.matricula into v_antes from public.jefes x where x.personal_id = p.id and x.servicio_id = p.servicio_id for no key update;
  elsif v_tabla = ''public.residentes'' then
'),
    ('    elsif p_campo = ''matricula'' then
',
     '    elsif v_tabla = ''public.jefes'' then
      -- La persona ya está apartada: dos a la vez no chocan aquí.
      update public.jefes x set matricula = v_valor where x.personal_id = p.id and x.servicio_id = p.servicio_id;
      if not found then
        insert into public.jefes (personal_id, unidad_id, servicio_id, matricula) values (p.id, p.unidad_id, p.servicio_id, v_valor);
      end if;
    elsif p_campo = ''matricula'' then
')) z (antes, despues)
  loop
    if (length(v) - length(replace(v, c.antes, ''))) / length(c.antes) <> 1 then
      raise exception 'app.fn_editar_persona ya no es la que se esperaba: %', c.antes;
    end if;
    v := replace(v, c.antes, c.despues);
  end loop;
  execute v;
end $$;

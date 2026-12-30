-- 1470 · El suplente de fuera se busca solo entre los médicos del propio servicio.
create or replace function app.suplente_de_fuera(j public.personal, p_fuera jsonb) returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_nombre text := btrim(regexp_replace(coalesce(p_fuera ->> 'nombre', ''), '\s+', ' ', 'g'));
  v_matricula text := regexp_replace(coalesce(p_fuera ->> 'matricula', ''), '[\s.-]', '', 'g');
  x record;
  v_id uuid;
begin
  if exists (select from jsonb_object_keys(p_fuera) k where k not in ('nombre', 'matricula', 'misma'))
     or length(v_nombre) < 3 or v_matricula !~ '^[0-9]{5,12}$' then
    raise exception 'Escribe su nombre y su matrícula' using errcode = '22023', hint = 'fuera_incompleto';
  end if;
  select p.id, p.nombre_completo, p.activo, m.de_fuera into x
    from public.medicos_base m join public.personal p on p.id = m.personal_id and p.servicio_id = m.servicio_id
   where m.servicio_id = j.servicio_id and m.unidad_id = j.unidad_id and m.matricula = v_matricula for share of p;
  if found then
    if not x.activo then
      raise exception 'Esa persona está de baja' using errcode = 'P0001', hint = 'suplente_de_baja', detail = x.nombre_completo;
    end if;
    if not x.de_fuera then
      raise exception 'Ya es médico de base del servicio' using errcode = 'P0001', hint = 'ya_es_del_servicio', detail = x.nombre_completo;
    end if;
    if p_fuera ->> 'misma' is distinct from x.id::text then
      raise exception 'Esa matrícula ya se usó aquí' using errcode = 'P0001', hint = 'confirmar_suplente',
        detail = jsonb_build_object('id', x.id, 'nombre', x.nombre_completo)::text;
    end if;
    return x.id;
  end if;
  -- La matrícula es única en todo el hospital.
  if exists (select from public.medicos_base m where m.unidad_id = j.unidad_id and m.matricula = v_matricula) then
    raise exception 'Ya hay alguien con esa matrícula en la unidad (matricula)' using errcode = '23505';
  end if;
  insert into public.personal (unidad_id, servicio_id, tipo, nombre_completo)
  values (j.unidad_id, j.servicio_id, 'medico_base', v_nombre) returning id into v_id;
  insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula, de_fuera)
  values (v_id, j.unidad_id, j.servicio_id, v_matricula, true);
  return v_id;
end $$;

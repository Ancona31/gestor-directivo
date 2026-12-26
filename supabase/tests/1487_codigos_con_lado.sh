#!/usr/bin/env bash
# La lista de diagnósticos en los que Quirófano avisa «No dice de qué lado» (Ángel, 26-dic-2026) contra el
# catálogo CIE-10 de la base: cuántos códigos tiene cada grupo, que todos existan y se puedan usar, y que no
# avisen los que Ángel dejó fuera. La lista vive en src/lib/dominio/quirofano/codigos-con-lado.json.
# Uso: BD_LOCAL=<base> supabase/tests/1487_codigos_con_lado.sh   (solo lee)
set -euo pipefail
cd "$(dirname "$0")/../.."
export PGHOST="${PGHOST:-localhost}" PGPORT="${PGPORT:-5432}"
export PGUSER="${PGUSER:-postgres}" PGPASSWORD="${PGPASSWORD:-postgres}" PGDATABASE="${BD_LOCAL:-gestor_local}"

psql -X -q -v ON_ERROR_STOP=1 -v lista="$(cat src/lib/dominio/quirofano/codigos-con-lado.json)" <<'SQL'
begin;
create temp table lista as
  select g ->> 'grupo' as grupo, c as cie10
    from jsonb_array_elements(:'lista'::jsonb) g, unnest(string_to_array(g ->> 'codigos', ' ')) c;
do $$
declare
  v text;
begin
  -- La cuenta de cada grupo.
  select string_agg(format('%s: %s en la lista, %s aprobados', coalesce(a.grupo, e.grupo), coalesce(a.n, 0), coalesce(e.n, 0)), '; ')
    into v
    from (select grupo, count(*) as n from lista group by grupo) a
    full join (values
      ('Huesos y articulaciones (los del principio)', 442),
      ('Hernia inguinal y femoral', 6),
      ('Ojo y párpado', 217),
      ('Oído y oreja', 84),
      ('Riñón, uréter y suprarrenal', 60),
      ('Mama', 33),
      ('Ovario, trompa y Bartholin', 31),
      ('Testículo, epidídimo y cordón', 25),
      ('Rodilla', 25),
      ('Cadera y pelvis', 21),
      ('Mano, muñeca, codo y brazo', 35),
      ('Pie, tobillo, pierna y muslo', 55),
      ('Articulaciones, tendones y hueso', 31),
      ('Tumores y lunares de brazo o pierna', 31),
      ('Vasos de miembros y carótida', 24),
      ('Golpes, quemaduras, infección y muñón de miembro', 103),
      ('Pulmón, pleura y costilla', 30),
      ('Cara: parótida, pómulo y labio leporino', 9),
      ('Retiro de placa', 1),
      ('Hematoma dentro del cráneo', 5),
      ('Fractura por osteoporosis', 8)) e (grupo, n) on e.grupo = a.grupo
   where a.n is distinct from e.n;
  assert v is null, v;
  assert (select count(*) = 1276 and count(distinct cie10) = 1276 from lista), 'sin repetidos';

  -- Todos existen y se pueden usar.
  select string_agg(l.cie10, ', ') into v from lista l left join public.cat_diagnosticos d on d.cie10 = l.cie10
   where d.valido is not true;
  assert v is null, 'no están en el catálogo: ' || v;

  -- Los del principio son los que Piso pregunta, menos los que ya dicen «bilateral».
  select string_agg(d.cie10, ', ' order by d.cie10) into v from public.cat_diagnosticos d
   where d.valido and d.admite_lado and not exists (select from lista l where l.cie10 = d.cie10);
  assert v = 'M16.0, M16.2, M16.4, M16.6, M17.0, M17.2, M17.4', v;
  assert not exists (select from lista l join public.cat_diagnosticos d on d.cie10 = l.cie10 where d.descripcion ~* '\mbilateral');

  -- No avisan: por nombre y por código.
  for v in
    select l.cie10 || ' ' || d.descripcion from lista l join public.cat_diagnosticos d on d.cie10 = l.cie10
     where app.sin_acentos(lower(d.descripcion)) ~
           '(apendic|diverticul|vesicula biliar|colecist|colelit|\mdiscos?\M|\mlumb|ciatica|tiroid|seno (maxilar|frontal|etmoid|esfeno)|sinusitis|estrabismo|hipertrofia de la mama|vertebr|columna)'
  loop
    raise exception 'No debía avisar: %', v;
  end loop;
  select string_agg(l.cie10, ', ') into v from lista l
   where l.cie10 ~ '^(K3[5-7]|K57|K8[0-3]|M51|M54|E0[0-7]|D34|C73|J01|J32|J34|H49|H50|N62)';
  assert v is null, 'no debían avisar: ' || v;
  -- Y esos sí existen en el catálogo (la comprobación de arriba no está vacía).
  assert (select count(*) from public.cat_diagnosticos d where d.valido
           and d.cie10 in ('K35.8', 'K57.3', 'K80.2', 'M51.1', 'M54.3', 'M54.4', 'E04.1', 'J32.0', 'H50.0', 'N62.X')) = 10;
end $$;
rollback;
SQL

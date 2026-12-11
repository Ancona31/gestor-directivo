-- 1050 · Material de osteosíntesis, etapa 5: resolver el proveedor de cada clave para el pedido.
-- Origen: docs/especificacion/material-de-osteosintesis.md §2 («el proveedor sale de la clave»),
-- §3 (fin del contrato sin contrato nuevo: sigue «en extensión»; «la app nunca impide pedir
-- material»), §6 (los sistemas se piden aunque no haya contrato: «Sin proveedor este año»), §7, §8
-- («manda la fecha de la cirugía… se ofrece su equivalente») y §10 («función que, dadas las claves
-- de una opción y la fecha, devuelve el proveedor de cada una»);
-- docs/especificacion/origen/material-de-osteosintesis.md (tanda 1: «el proveedor sale solo del
-- contrato vigente», «cambio de contrato… según la fecha de la cirugía»; tanda 4: «hasta no tener
-- contratos nuevos, seguimos con lo mismo»); plan técnico docs/propuestas/material-plan-tecnico.md
-- §0 (acuerdos con Quirófano) y §7 (contrato de la etapa 2).
--
-- ═══ Contrato (para Quirófano) ═════════════════════════════════════════════════════════════════
-- Las tres son INTERNAS: sin EXECUTE para authenticated, anon ni service_role (como las internas de
-- 1026: app.contratos_de_claves_en). Quirófano las llama desde SUS funciones security definer, que
-- ya sacaron el servicio de la SESIÓN en su primera línea y se lo pasan en p_servicio. Nunca reciben
-- el servicio del cliente. Todo se busca SOLO dentro de p_servicio (su unidad va implícita: la llave
-- compuesta (servicio_id, unidad_id) → servicios de cada tabla). p_servicio nulo → 22023. Sin
-- precios: el proveedor y los médicos nunca los ven (§1).
--
--   app.proveedores_de_claves(p_servicio uuid, p_claves text[], p_fecha date)
--     → table (clave text, empresa_id uuid, empresa text, contrato_id uuid, en_extension boolean)
--     Quién trae cada clave pedida en p_fecha (la fecha de la cirugía; nula = hoy del servicio,
--     app.hoy_del_servicio). UNA fila por clave pedida, en el orden en que llegó la primera vez:
--     la clave se lleva a su forma canónica (060.GGG.EEEE; «0607251642» = «060.725.1642») y las
--     repetidas salen una sola vez. Una clave que no tiene forma canónica sale tal cual (sin
--     espacios a los lados) y sin proveedor; los nulos y vacíos no salen. empresa_id, empresa y
--     contrato_id nulos y en_extension false = nadie la trae en esa fecha («Sin proveedor»; se
--     pide igual). en_extension true = la trae un contrato vencido que sigue solo (§3).
--     La regla es la de la etapa 2 (app.contratos_de_claves_en, 1026), sin copiarla: el periodo
--     nominal de cada clave contratada (con lo que ya pasó a otro proveedor desde el inicio de su
--     contrato) y, si nadie la trae así, la extensión.
--     Equivalentes: NO cuentan solas. La especificación (§2 y §8) dice que cada clave conserva su
--     clave y su precio y que, si una clave ya no está contratada, se OFRECE su equivalente: el
--     humano decide. Para ofrecerla, app.equivalentes_contratadas.
--   app.equivalentes_contratadas(p_servicio uuid, p_claves text[], p_fecha date)
--     → table (clave text, equivalente text, empresa_id uuid, empresa text, contrato_id uuid,
--              en_extension boolean)
--     De las claves pedidas que NADIE trae en p_fecha (nula = hoy), sus equivalentes (veredicto
--     «misma» que marcó la jefatura del servicio, claves_equivalentes) que sí trae alguien esa
--     fecha, con quién. Las claves, canónicas y sin repetir, como arriba; en el orden pedido y, por
--     clave, por equivalente. Cero filas si no hay nada que ofrecer.
--   app.claves_de_juego(p_servicio uuid, p_juego uuid) → table (clave text)
--     Las claves ACTIVAS de un juego completo del servicio, en su orden (las que el servicio ocultó
--     no salen: el médico y el quirófano tampoco las ven en app.sistema_material). Cero filas si el
--     juego no es de p_servicio o no existe. Para resolver el proveedor de un renglón «juego»:
--     app.proveedores_de_claves(s, array(select clave from app.claves_de_juego(s, j)), fecha).
--
-- Referencia de la sesión del proveedor (Acceso): public.proveedores_miembros.referencia_externa
-- ya es de tipo uuid (0819) y Material la compara contra empresas_proveedoras.id filtrando los dos
-- lados por el servicio de la sesión (app.empresa_proveedora, 1026): no hay conversión de texto que
-- pueda reventar. No se cambia nada aquí.
--
-- Varias unidades: p_servicio viene de otra función security definer que lo sacó de la sesión; cada
-- lectura filtra por él (contrato_claves, contratos_material, empresas_proveedoras, claves_material,
-- claves_equivalentes, juegos_material, juego_claves). Nada de «el único» servicio ni zona horaria
-- fija: «hoy» es app.hoy_del_servicio(p_servicio).

-- ── 1. Claves pedidas, canónicas y sin repetir ───────────────────────────────────────────────────
create or replace function app.claves_pedidas_material(p_claves text[])
returns table (clave text, orden bigint)
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select z.k, min(z.o)
    from (select coalesce(app.clave_material_canonica(t), nullif(btrim(t), '')) as k, o
            from unnest(coalesce(p_claves, '{}')) with ordinality u (t, o)) z
   where z.k is not null
   group by z.k
$$;

-- ── 2. Proveedor de cada clave ───────────────────────────────────────────────────────────────────
create or replace function app.proveedores_de_claves(p_servicio uuid, p_claves text[], p_fecha date)
returns table (clave text, empresa_id uuid, empresa text, contrato_id uuid, en_extension boolean)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
#variable_conflict use_column
declare
  v_fecha date;
begin
  if p_servicio is null then
    raise exception 'Falta el servicio' using errcode = '22023';
  end if;
  v_fecha := coalesce(p_fecha, app.hoy_del_servicio(p_servicio));
  return query
    with pedidas as (select * from app.claves_pedidas_material(p_claves)),
         quien as (select * from app.contratos_de_claves_en(p_servicio, v_fecha))
    select p.clave, q.empresa_id, e.nombre, q.contrato_id, coalesce(q.en_extension, false)
      from pedidas p
      left join quien q on q.clave = p.clave
      left join public.empresas_proveedoras e on e.id = q.empresa_id and e.servicio_id = p_servicio
     order by p.orden;
end $$;

-- ── 3. Equivalentes que sí están contratadas ─────────────────────────────────────────────────────
create or replace function app.equivalentes_contratadas(p_servicio uuid, p_claves text[], p_fecha date)
returns table (clave text, equivalente text, empresa_id uuid, empresa text, contrato_id uuid,
               en_extension boolean)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
#variable_conflict use_column
declare
  v_fecha date;
begin
  if p_servicio is null then
    raise exception 'Falta el servicio' using errcode = '22023';
  end if;
  v_fecha := coalesce(p_fecha, app.hoy_del_servicio(p_servicio));
  return query
    with pedidas as (select * from app.claves_pedidas_material(p_claves)),
         quien as (select * from app.contratos_de_claves_en(p_servicio, v_fecha)),
         pares as (
           select q.clave_a as clave, q.clave_b as equivalente from public.claves_equivalentes q
            where q.servicio_id = p_servicio and q.veredicto = 'misma'
           union
           select q.clave_b, q.clave_a from public.claves_equivalentes q
            where q.servicio_id = p_servicio and q.veredicto = 'misma')
    select p.clave, x.equivalente, w.empresa_id, e.nombre, w.contrato_id, w.en_extension
      from pedidas p
      join pares x on x.clave = p.clave
      join quien w on w.clave = x.equivalente
      join public.empresas_proveedoras e on e.id = w.empresa_id and e.servicio_id = p_servicio
     where not exists (select from quien d where d.clave = p.clave)
     order by p.orden, x.equivalente;
end $$;

-- ── 4. Claves de un juego completo ───────────────────────────────────────────────────────────────
create or replace function app.claves_de_juego(p_servicio uuid, p_juego uuid)
returns table (clave text)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
#variable_conflict use_column
begin
  if p_servicio is null then
    raise exception 'Falta el servicio' using errcode = '22023';
  end if;
  return query
    select jc.clave
      from public.juegos_material j
      join public.juego_claves jc on jc.juego_id = j.id and jc.servicio_id = p_servicio
      left join public.claves_material m on m.clave = jc.clave and m.servicio_id = p_servicio
     where j.id = p_juego and j.servicio_id = p_servicio and jc.activo
       and not coalesce(m.oculta, false)
     order by jc.orden, jc.clave;
end $$;

-- ── 5. Permisos: internas, nadie de la app las ejecuta directo ───────────────────────────────────
revoke all on function app.claves_pedidas_material(text[]) from public, anon, authenticated, service_role;
revoke all on function app.proveedores_de_claves(uuid, text[], date) from public, anon, authenticated, service_role;
revoke all on function app.equivalentes_contratadas(uuid, text[], date) from public, anon, authenticated, service_role;
revoke all on function app.claves_de_juego(uuid, uuid) from public, anon, authenticated, service_role;

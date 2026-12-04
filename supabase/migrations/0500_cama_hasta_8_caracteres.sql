-- 0500 · La cama escrita admite hasta 8 caracteres (decisión de Ángel, 4 dic).
--
-- «Aislado de tercer piso» no cabe en el recuadro de la cama y rompe los formatos. Desde aquí:
-- · public.estancias.cama (ingreso, cambio de cama, otro servicio, regreso, regreso de fuera…) y
--   public.camas.identificador (el catálogo del jefe): hasta 8 caracteres (sin contar espacios de
--   las orillas, que las funciones ya quitan).
-- · public.esperas_de_cama.detalle: con lugar «otro» se lee donde iría la cama («Hemodinamia»):
--   hasta 12; el detalle de urgencias o recuperación («Camilla 4», «Cubículo 2»): hasta 20.
-- La app ya no deja escribir más (contador «5/8» y maxLength); esto es la regla de la base, con el
-- mismo texto para todos los caminos (las funciones antes recortaban a 20 o 40 sin decir nada).
--
-- Datos que ya existen (staging puede tener camas más largas): NO se recortan ni se renombran.
-- Una cama es identidad (regla de cama única, catálogo, historial de cambios): recortar
-- «AISLADO-A» y «AISLADO-B» a 8 las volvería la misma y rompería la cama única; y un CHECK
-- «not valid» tampoco sirve, porque Postgres lo vuelve a comprobar en CUALQUIER update de la fila
-- (un egreso o un cambio de estado de ese paciente fallaría). Por eso la regla es un disparador
-- que valida el valor solo cuando se ESCRIBE (alta, o cambio de ese campo): lo viejo sigue
-- leyéndose (la pantalla y el impreso lo achican o lo cortan con «…»), y en cuanto alguien
-- cambia esa cama, ya entra con el tope. Lo que hoy pase del tope se lista con
--   select servicio_id, id, cama from public.estancias where char_length(trim(cama)) > 8;
--   select servicio_id, id, identificador from public.camas where char_length(identificador) > 8;
-- Sin tablas nuevas ni funciones security definer: los disparadores corren con los permisos de
-- quien escribe (las funciones de siempre, ya filtradas por el servicio de la sesión).

create or replace function app.validar_largo_cama() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.cama is not null and char_length(btrim(new.cama)) > 8
     and (tg_op = 'INSERT' or new.cama is distinct from old.cama) then
    raise exception 'La cama admite hasta 8 caracteres («%» tiene %).', btrim(new.cama),
      char_length(btrim(new.cama)) using errcode = '22023', hint = 'cama_larga';
  end if;
  return new;
end $$;
revoke all on function app.validar_largo_cama() from public, anon, authenticated;

create trigger cama_hasta_8 before insert or update of cama on public.estancias
  for each row execute function app.validar_largo_cama();

create or replace function app.validar_largo_identificador_cama() returns trigger
language plpgsql set search_path = '' as $$
begin
  if char_length(btrim(new.identificador)) > 8
     and (tg_op = 'INSERT' or new.identificador is distinct from old.identificador) then
    raise exception 'La cama admite hasta 8 caracteres («%» tiene %).', btrim(new.identificador),
      char_length(btrim(new.identificador)) using errcode = '22023', hint = 'cama_larga';
  end if;
  return new;
end $$;
revoke all on function app.validar_largo_identificador_cama() from public, anon, authenticated;

create trigger cama_hasta_8 before insert or update of identificador on public.camas
  for each row execute function app.validar_largo_identificador_cama();

-- Dónde espera cama: el tope depende del lugar. Un tramo que CONTINÚA a otro (regreso de fuera,
-- 0410) copia el detalle del anterior: si ese detalle es de antes de esta regla, se respeta.
create or replace function app.validar_largo_detalle_espera() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_tope integer := case when new.lugar = 'otro' then 12 else 20 end;
  v_largo integer := char_length(btrim(coalesce(new.detalle, '')));
begin
  if v_largo <= v_tope then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.detalle is not distinct from old.detalle
     and new.lugar is not distinct from old.lugar then
    return new;
  end if;
  if tg_op = 'INSERT' and new.continua_de is not null and exists (
       select from public.esperas_de_cama a
        where a.id = new.continua_de and a.servicio_id = new.servicio_id
          and a.detalle is not distinct from new.detalle and a.lugar = new.lugar) then
    return new;
  end if;
  raise exception '%', case when new.lugar = 'otro'
      then format('El lugar donde espera admite hasta 12 caracteres («%s» tiene %s).', btrim(new.detalle), v_largo)
      else format('El detalle del lugar admite hasta 20 caracteres («%s» tiene %s).', btrim(new.detalle), v_largo) end
    using errcode = '22023', hint = 'lugar_largo';
end $$;
revoke all on function app.validar_largo_detalle_espera() from public, anon, authenticated;

create trigger detalle_corto before insert or update of detalle, lugar on public.esperas_de_cama
  for each row execute function app.validar_largo_detalle_espera();

comment on column public.estancias.cama is
  'Cama escrita (del catálogo o a mano). Hasta 8 caracteres al escribirla (0500; lo anterior se conserva).';
comment on column public.camas.identificador is
  'Identificador de la cama en el catálogo del servicio. Hasta 8 caracteres al darla de alta o renombrarla (0500).';

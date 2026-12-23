-- Quirófano · la CIE-9 legible para quien ve la colegiada.
--
-- El formulario corto del tablero colegiado («agregar cirugía») busca la operación con
-- app.buscar_cie9, que 0989 ya abrió a quien ve la colegiada (app.ve_colegiada()). Pero la app,
-- además, lee public.cat_cie9 directo con la sesión del usuario (src/lib/datos/quirofano/
-- procedimientos.ts: el tipo de cada código para dejar solo cirugías, el diccionario del cirujano y
-- las sugerencias), y la política de 0880 solo dejaba leer a los ámbitos jefe, personal y
-- quirófano. Con el médico de la colegiada (ámbito colegiada) y el moderador sin jefatura (ámbito
-- nulo) esa lectura volvía vacía sin error, y el buscador decía «Sin resultados».
--
-- La CIE-9-MC es un catálogo global, público y de solo lectura (sin pacientes ni datos de ninguna
-- unidad): se abre también a quien ve la colegiada. Nada más cambia: sin sesión, kiosko,
-- pantalla y proveedor siguen sin leerla; nadie escribe desde la app.
--
-- Otros catálogos del mismo camino: el diagnóstico (CIE-10) va por app.buscar_diagnosticos
-- (security definer) y cat_procedimientos solo se lee dentro de app.buscar_cie9; el diccionario del
-- cirujano vive en el código. Ninguno se lee directo desde ese formulario, así que no se tocan.
alter policy cie9_leer on public.cat_cie9
  using ((select app.ambito()) in ('jefe', 'personal', 'quirofano')
         or (select coalesce(app.ve_colegiada(), false)));

# E4 · Integración de la etapa 4 de Quirófano (16–17 dic 2026)

Rama `etapa4-integrada` desde `origin/etapa4` (`8ee8e579`). `origin/develop` seguía en `2494924d`
(nada que fusionar). Fusionadas, en orden: `e4b-tablero-colegiado` (`3d9f9ce1`),
`e4c-personas-acta-enlace` (`2f3c2a78`), `e4d-concentrado-solicitudes` (`ec409dcf`). Un commit de
fusión por rama y uno de costuras. Migraciones 0981–0993, 0995 y **0996** (0994 sin usar). Nada de
Material ni de la etapa 5.

## Conflictos

- `scripts/probar-vaciar.sh`, `supabase/demo/vaciar-pacientes.sql`, guardas de
  `supabase/tests/999_guardas_globales.sql` (listas blancas de 0985–0989 y 0990–0993): las dos partes.
- `src/lib/navegacion/bloques.ts` y su prueba: «Colegiada» (E4B) y «Solicitudes» (E4D), las dos solo
  para jefatura.
- `src/tipos/bd.ts`: regenerado con `tipos:bd` contra el stack propio (no fusionado a mano).
- `/colegiada/page.tsx`, la prueba 981 y `api/quirofano/pdf` se fusionaron solos.

## Costuras (0996 y app)

- `app.colegiada_directorio(p_unidad)` (misma firma): la ficha vigente de `colegiada_personas` manda
  en cargo y servicio del hospital; sin ficha, lo de antes.
- `app.colegiada_acta_datos(p_ciclo)` (misma forma de E4C): tablero de `colegiada_tablero_semana`
  con cada cirugía viva completada por `colegiada_cirugia_vista(p, true, null, null, null)`
  (autorizada, tramo, material, laboratorios, compromisos, cambio posterior; la forma de E4C manda
  en las claves comunes, el PDF no cambia); asistentes presentes + directorio (= firmas del acta);
  revisión de la sesión pasada con su resultado; compromisos del ciclo; suspendidas de la app (semana
  pasada, causa en texto) y a mano.
- `app.colegiada_cambios_posteriores`: suma `solicito` (de la solicitud aprobada en la misma
  transacción) y `decidio`. El anexo imprime «Pidió: … / Aprobó: …»; la página pública no lo expone.
- `fn_cerrar_colegiada`: queda la de 0988 (E4C no la recrea); el acta nace por el disparador de 0992
  después de autorizar. Huella `app.quirofano_version`: la de 0989 ya cubre todas las tablas con
  disparador `quirofano` (E4C y E4D no agregan); guarda 22 en verde.
- Prueba 985 ampliada: acta real al cerrar (asistentes, compromisos, revisión, suspendidas, tablero
  de la unidad), quién pidió/decidió, y la vecina no ve nada. 981 (ajustada por E4C) y 985 pasan
  juntas: el médico de la colegiada carga lo de su servicio.
- Configuración a 390 px: con seis pestañas los nombres cortos no cabían a partes iguales; ahora
  la barra se desplaza de lado dentro de su contenedor desde 560 px (llenan el ancho si caben).
  Cubierto en `encabezados-sin-colisiones` (sin recorte, sin encimado, la página no se mueve).
- **`/colegiada` sin lista propia de personas** (Ángel lo autorizó el 16-dic): con el quirófano
  estrenado, el moderador ve `ModeradorConPersonas` (Quirófano): ciclo, accesos (Personas primero,
  Actas), tablero colegiado, Moderadores (pieza de Acceso sin cambios) y «Salir». Sin quirófano
  estrenado sigue la pantalla de Acceso completa (no hay lista única sin quirófano).
  `Moderacion`, `AgregarPersonas` y demás piezas de Acceso no se tocaron.

## Pendientes

- ~~La lista de Acceso tenía tres acciones que Personas (E4C) no tiene: cambiar teléfono, cerrar
  sus equipos y quitar la espera del PIN.~~ Resuelto en `e4p-personas-acciones`: el editor de
  Personas (sección «Acceso») las llama tal cual (`CambiarTelefono`, `cerrarEquiposColegiada` con
  confirmación, `quitarEsperaColegiada`); equipos y espera solo con PIN vigente, como en Acceso. Sin
  migración ni cambios en Acceso.
- `Moderacion.tsx` y `AgregarPersonas.tsx` siguen en uso solo antes de estrenar el quirófano.
- Envío del enlace (`encargarEnvioEnlace`) sigue sin enviar (sesión «Telegram»).
- Solicitar «agregar» desde la cola externa de un servicio de Argus: sin botón (E4B).

## Verificación

lint, tipos, formato y build sin errores · `npm run pruebas` 225 archivos, 2 384 pruebas ·
`BD_LOCAL=gestor_e4int npm run bd:todo` completo, 200 de 200 (incluye 981, 985, 990, 995, 999) ·
`scripts/probar-vaciar.sh` en verde · `tipos:bd` regenerado contra `argus-e4int` ·
`BASE_REF=origin/develop npm run verificar` en verde · e2e, cada uno solo: tablero 3 (+1 de
capturas omitida), personas 3, ciclo 3, acceso-colegiada 3, concentrado 8, programar 2, arrastre 12,
mi-servicio-tablero 5 (+2 omitidas), encabezados-sin-colisiones 7 (la prueba nueva falló una vez
por esperar el desplazamiento; corregida y re-corrida sola).

## Qué cambia

«Actualizar hoy» deja corregir el motivo escrito (Ángel: «Sí, poder corregirlo»). El motivo sale ya escrito en su propio renglón y se guarda junto con la opción que se toque, en una sola operación. Sin tocarlo, nada cambia ni suma toques. La nota del día sigue aparte.

- «Por petición del médico de base» y el manejo conjunto se conservan: solo se corrige el texto.
- «Ya puede irse» y «Empeoró» escriben su motivo automático solo si la persona no lo corrigió.
- «Deshacer» regresa también el motivo. Si otra persona ya lo cambió, sale el aviso con lo que dice ahora y no se pisa.
- Si se borra: donde la opción escribe su motivo, queda el automático; en lo demás valen las reglas de antes («en evolución» y «alta demorada» lo exigen).
- La línea de ayuda ya no repite el motivo, porque está en su renglón.
- «Sigue igual» de la lista queda igual.

Migración 1442 (número provisional): cambia `fn_actualizacion_diaria`, `fn_ya_en_condiciones` y `fn_anular_actualizacion`, deja corregir el motivo de `manejos_conjuntos` y agrega tres columnas a `pendiente_actualizaciones`.

Las funciones que cambia comparan el servicio en cada búsqueda.

También corrige dos fallas menores del 329, que halló Material:

- Pase: si lo que se tocó desaparecía antes de soltar, la app creía que el dedo seguía puesto y «Sigue» se quedaba con el motivo viejo hasta el siguiente toque.
- Lo que escribió la persona se lee y se guarda tal cual: «pH bajo» salía «PH bajo» y, en la frase del manejo conjunto, «TEP» se guardaba «tEP». Por eso la 1442 también cambia `texto_manejo_conjunto`, y cambian cuatro comprobaciones de `040` y `556` que esperaban la minúscula. Las frases ya guardadas no se tocan.

## Cómo se probó

- [x] `npm run lint` · `npm run tipos` · `npm run pruebas` (4682 unitarias)
- [x] `npm run build` y e2e con chromium en un Supabase propio con todas las migraciones, 1442 incluida: `corregir-motivo` (nueva, 8), `estado-en-la-tarjeta`, `pase-no-cambia-de-paciente`, `embudos-cortos`, `otro-servicio-conjunto`, `valoracion-viva`, `salidas` y `hoy-en-el-piso`: 70 pasan, 6 omitidas.
- `estados-automaticos`, `otro-servicio-programar`, `dar-de-alta`, `cerrar-al-recabar` e `ingreso-por-completar` pasaron antes de las dos correcciones del 329 y no se repitieron.
- Después se trajeron los PR 326, 332, 334 y 340 y se ajustó la 1442. Sobre la versión final se repitieron tipos, lint, `verificar`, build, la e2e `corregir-motivo` (8 de 8) y las pruebas `040`, `340`, `467`, `556`, `999`, `1307`, `1442`, `1486`, `1487` y `1488`; no las unitarias, las demás e2e ni `bd:todo` completo.
- [x] `npm run verificar`
- [x] `npm run bd:todo`: 351 de 351, en base propia.
- [x] En `src/tipos/bd.ts`, lo de este PR coincide con lo que genera la base. Quedan 4 renglones distintos (`impresiones` y un espacio) que ya están así en develop desde el 332.
- [x] Las pruebas de las dos fallas del 329 fallaban antes del arreglo y pasan después.
- [x] Revisado en capturas a 390 y 1280: renglón escrito, corregido y aviso de cambio ajeno.
- «Ya está en condiciones de revalorar» con el motivo corregido está probado en la base (`467`), no en pantalla.
- No se probó en teléfonos reales ni en Safari.

## Conteo de toques (si es flujo de médico o residente)

| Flujo | Antes | Después |
| ----- | ----- | ------- |
| Actualizar hoy sin cambiar el motivo | 1 | 1 |
| Actualizar hoy y corregir el motivo | no se podía | 2 (renglón, opción) y escribir |

## Lista de RLS (si crea o cambia tablas)

- [x] La migración es nueva; número provisional 1442, por confirmar al fusionar.
- [x] No modifica migraciones ya fusionadas.
- [x] No crea tablas: tres columnas en una que ya tiene RLS activo y forzado.
- [x] Las funciones toman el servicio de la sesión y filtran por él; ninguna es para `anon`.
- [x] No hay `delete` desde la app.
- [x] `supabase/tests/1442_corregir_motivo.sql`: dos hospitales y otro servicio del mismo hospital, también para «Ya está en condiciones de revalorar».

## Frontera y datos

- [x] Sin integración, scraping ni envío automático a PHEDS u otro sistema del IMSS.
- [x] Solo datos ficticios; ningún dato real de pacientes.
- [x] Sin secretos ni archivos `.env` (salvo `.env.example`).

🤖 Generated with [Claude Code](https://claude.com/claude-code)

https://claude.ai/code/session_01SFKuRTpUWrqjzvWLP2onoG

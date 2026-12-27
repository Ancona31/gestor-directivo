## Qué cambia

«Actualizar hoy» deja corregir el motivo escrito (Ángel: «Sí, poder corregirlo»). El motivo sale ya escrito en su propio renglón y se guarda junto con la opción que se toque, en una sola operación. Sin tocarlo, nada cambia ni suma toques. La nota del día sigue aparte.

- «Por petición del médico de base» y el manejo conjunto se conservan: solo se corrige el texto.
- «Ya puede irse» y «Empeoró» escriben su motivo automático solo si la persona no lo corrigió.
- Si otra persona ya lo cambió, sale el aviso con lo que dice ahora y no se pisa. Lo que la persona vio solo cambia cuando un aviso se lo enseñó; una falla de red no cuenta.
- Repetir el mismo guardado contesta «ya estaba» solo si se manda lo mismo y sigue como quedó. Si no, se avisa qué hay, y el siguiente toque ya es otro guardado.
- «Deshacer» regresa también el motivo. Si después alguien lo corrigió, no se deshace nada y se dice. Vale también para «Ya puede irse» y «Empeoró».
- Usa lo visto y las claves comunes de los guardados (`guardado.ts`, `lo-visto.ts`).
- Si se borra: donde la opción escribe su motivo, queda el automático; en lo demás valen las reglas de antes («en evolución» y «alta demorada» lo exigen).
- La línea de ayuda ya no repite el motivo, porque está en su renglón.
- «Sigue igual» de la lista queda igual.

Migración 1431: cambia `fn_actualizacion_diaria`, `fn_ya_en_condiciones` y `fn_anular_actualizacion`, deja corregir el motivo de `manejos_conjuntos` y agrega cuatro columnas a `pendiente_actualizaciones`.

Las funciones que cambia comparan el servicio en cada búsqueda.

También corrige dos fallas menores del 329, que halló Material:

- Pase: si lo que se tocó desaparecía antes de soltar, la app creía que el dedo seguía puesto y «Sigue» se quedaba con el motivo viejo hasta el siguiente toque.
- Lo que escribió la persona se lee y se guarda tal cual: «pH bajo» salía «PH bajo» y, en la frase del manejo conjunto, «TEP» se guardaba «tEP». Por eso la 1431 también cambia `texto_manejo_conjunto`, y cambian cuatro comprobaciones de `040` y `556` que esperaban la minúscula. Las frases ya guardadas no se tocan.

## Cómo se probó

- [x] `npm run lint` · `npm run tipos` · `npm run pruebas` (4900 unitarias)
- [x] `npm run build` y e2e con chromium en un Supabase propio con todas las migraciones: `corregir-motivo` (nueva, 14), `estado-en-la-tarjeta`, `embudos-cortos`, `otro-servicio-conjunto`, `valoracion-viva`, `salidas`, `hoy-en-el-piso` y `estados-automaticos` (71 pasan, 6 omitidas); `cama-sin-pisarse` y `cama-y-egreso-seguros` (45 pasan).
- [x] SQL: `040`, `165`, `180`, `182`, `340`, `410`, `422`, `467`, `556`, `999`, `1307`, `1386` (deshacer), `1415`, `1419`, `1431`, `1486`, `1487`, `1488` y `guardados_piso`.
- [x] Repetir con otro texto, falla de red y «Deshacer»: las tres e2e fallaban antes del arreglo y pasan después.
- [x] `npm run verificar`
- `npm run bd:todo` completo pasó (351 de 351) antes de los últimos cambios de la 1431 y no se repitió entero.
- [x] `src/tipos/bd.ts` es idéntico a lo que genera la base.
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

- [x] La migración es nueva: 1431.
- [x] No modifica migraciones ya fusionadas.
- [x] No crea tablas: cuatro columnas en una que ya tiene RLS activo y forzado.
- [x] Las funciones toman el servicio de la sesión y filtran por él; ninguna es para `anon`.
- [x] No hay `delete` desde la app.
- [x] `supabase/tests/1431_corregir_motivo.sql`: dos hospitales y otro servicio del mismo hospital, también para «Ya está en condiciones de revalorar».

## Frontera y datos

- [x] Sin integración, scraping ni envío automático a PHEDS u otro sistema del IMSS.
- [x] Solo datos ficticios; ningún dato real de pacientes.
- [x] Sin secretos ni archivos `.env` (salvo `.env.example`).

🤖 Generated with [Claude Code](https://claude.com/claude-code)

https://claude.ai/code/session_01SFKuRTpUWrqjzvWLP2onoG

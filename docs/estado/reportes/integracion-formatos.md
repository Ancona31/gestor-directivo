# Integración · formatos imprimibles (h2) sobre prioritarios del jefe (h1)

Rama local `integracion-formatos`, desde `origin/foundation` (`c11f344`, ya con «Prioritarios del
jefe», migración 0380), con `git merge --no-ff h2-formatos-imprimibles` (`ac9ac5f`; migraciones
0390 y 0391; nació de `98d824e`). Sin push ni PR. Solo datos ficticios.

| Commit | Qué |
|---|---|
| `3b15dd2` | Merge de h2. Único conflicto: `src/tipos/bd.ts` (generado), regenerado |
| `89684ca` | Costuras: «Hecho» del prioritario en la ficha por la barra «Sigue»; prueba del censo con identidad y prioritarios; e2e y capturas |
| `ceba949` | Pruebas 390 y 391 corregidas para Supabase real (`supabase:probar`, el que corre CI) |
| (último) | Este reporte |

## Cruces

- **`src/tipos/bd.ts`** (conflicto): no se resolvió a mano. Supabase local propio con Storage
  (`supabase@3.4.0`, `--workdir` en el scratchpad, proyecto `integ-formatos`, API 56721, base 56722)
  con las migraciones 0001–0391; `supabase gen types typescript --schema public --schema app`
  (el mismo comando de `scripts/supabase-local.sh tipos`). Una segunda generación es **idéntica**
  byte a byte al archivo. El resultado es la unión exacta: frente a foundation y frente a h2 no
  quita ni una línea, solo agrega lo de la otra rama.
- **`supabase/tests/999_guardas_globales.sql`** (sin conflicto de texto): conserva la lista blanca de
  funciones de 0380 (`prioridad_*`, `fn_prioridad_*`, `prioritarios*`) y la de 0390/0391
  (`fn_identidad`, `fn_configurar_identidad`, `fn_registrar_logo`, `fn_quitar_logo`,
  `puede_leer_logo`, `puede_subir_logo`, `configurar_almacenamiento_identidad`, `formatos_*`,
  `fn_emitir_formato`, `fn_reimprimir_formato`, `fn_formatos_de_estancia`, `fn_datos_formato`, …), y
  las guardas de Storage con el bucket **`identidad`** (5 buckets, ninguno público, sin
  update/delete). Pasa en la base local, en Supabase real y sobre la base «como staging».
- Fusionados solos y revisados: `Ficha.tsx`, `impreso.ts`, `impreso.test.ts`, `censo-impreso.ts`,
  `BarraSigue.tsx`, `barra-sigue.ts`, `contexto.tsx`, `018_archivos.sql`, `package.json`
  (`sharp` explícito) y el lockfile.

## Costuras

1. **Censo impreso: chip «PRIORITARIO: …» (h1) + identidad y logos en la cabecera (h2).** Conviven:
   la identidad entra al membrete (`datosDelImpreso` → `ctx.identidad`) y los prioritarios a la celda
   de pendientes (`prioritarios`, primero, estilo de alarma). Prueba nueva en
   `censo-estilos.test.tsx`: con 72 pacientes, nueve con prioritario y la identidad más cargada
   (tres renglones, unidad larga, dos logos), en los tres preajustes de columnas y los tres estilos,
   con y sin filtro, salen **los mismos pacientes por hoja** que con los mismos prioritarios sin
   identidad; con las columnas de fábrica, además, los mismos que sin prioritarios ni identidad. La
   prueba de h2 contra el impreso medido en `e647fcc` sigue pasando sin cambios.
   *Visto:* con el preajuste «Más» (celda de pendientes angosta), «PRIORITARIO: …» puede bajar un
   renglón y mover un paciente a la hoja siguiente (47 en vez de 48 al cierre de la hoja 2). Es de
   0380, con o sin identidad; por eso la prueba con «Más» compara contra «solo prioritarios».
2. **«Hecho» de un prioritario de pedir estudios → «Imprimir».** El «Hecho» del prioritario llama a
   `piso.resolver` con el tipo del pendiente, que es donde h2 engancha `formatoAlCompletar`: cierra
   el pendiente (y con él el prioritario) y ofrece «Imprimir».
   - En Resumen de piso: aviso «Resuelto» con «Deshacer» e «Imprimir» (tintados); la tarjeta
     «Ahora» vuelve con su único botón relleno.
   - **Ajuste:** en la ficha, el bloque rojo del prioritario mandaba el «Hecho» al aviso flotante
     y no a la barra «Sigue», a diferencia del renglón normal de la ficha. Ahora pasa `enFicha`
     (camino normal de la ficha): barra «Sigue» con «Deshacer», «Imprimir» y «Sigue: …», todos
     tintados. En la ficha queda un solo relleno (el azul de «qué sigue»); el «Ingresar» de la barra
     del censo está antes y después.
   - E2E nueva `e2e/integracion-formatos.spec.ts`: las dos rutas (Resumen de piso y ficha),
     comprueba pendiente `resuelto`, la prioridad sin retirar (queda como hecha), la franja/bloque
     desaparecen, «Imprimir» sin relleno, sin botones rellenos de más, y desde Resumen de piso la
     hoja de laboratorio con lo premarcado y el registro en `formatos_emitidos` (folio 1, ligado al
     pendiente).
3. **Ficha:** «Formatos» (Más › Acciones) y «Agregar pendiente prioritario»/bandera conviven; la
   e2e abre «Más» y ve «Formatos» con el bloque del prioritario en la misma ficha.
4. **Demo (corrida 4 con prioritarios) con 0390–0391:** `bd:demo:probar` en verde y, además, la
   prueba «como staging» de abajo.

## Verificación (resultados reales, sobre el árbol final)

Entorno: Postgres 16 propio en `/tmp/pg-integformatos` (puerto 56590), Supabase propio con Storage
en `scratchpad/integ-formatos/sb` (API 56721, base 56722), app de e2e en el puerto 3721.

| Comando | Resultado |
|---|---|
| `npm run lint` | sin errores |
| `npm run tipos` | sin errores |
| `npm run pruebas` | 98 archivos, 1018 pruebas, todas pasan |
| `BASE_REF=origin/develop npm run verificar` | migraciones en orden (0390, 0391 tras 0380), frontera, secretos y aislamiento en verde |
| `npm run formato:verificar` | en verde |
| `npm run build` | compila |
| `BD_LOCAL=integ_formatos npm run bd:todo` | 86 ✓, 0 ✗ (incluye 380, 390, 391 y 999) |
| `supabase:probar` (Supabase real, el de CI) | 86 ✓, 0 ✗ tras corregir 390/391 (antes: ✗ 390 y ✗ 391) |
| «Como staging»: 0001–0380 + demo sembrada, luego 0390–0391 | aplican limpio; 44 estancias antes y después; 3 prioritarios siguen activos; resiembra idempotente; 999, 380, 390 y 391 en verde sobre esa base; lecturas sin error (censo 119 ms, Hoy 54 ms, prioritarios 3 ms) |
| `bd:demo:probar` | en verde (siembra, idempotencia, conteos, 999, 230, corrida nueva, retirar) |
| `tipos:bd` | `bd.ts` idéntico a la salida del generador |
| e2e nueva `integracion-formatos.spec.ts` | 2 ✓ (+ capturas con `CAPTURAS_INTEG=1`: ✓) |
| e2e completa, Chromium, `--trace off`, 3 trabajadores | **303 ✓, 0 ✗, 127 omitidas** (12.6 min; las omitidas son las de capturas `CAPTURAS_*` y las que piden otro motor o ambiente). Corrida sobre Supabase recién reiniciado (`db reset`) |

## Problemas vistos

- **Pruebas 390 y 391 fallaban en Supabase real** (`supabase:probar`, que corre CI): el intento de
  borrar un logo chocaba con `storage.protect_delete` («Direct deletion from storage tables is not
  allowed»). h2 solo las había corrido con `bd:todo` (sustituto sin ese disparador). Corregidas como
  `018_archivos.sql`: el rechazo cuenta como cero filas.
- Con el preajuste «Más» columnas, un prioritario puede mover un paciente a la hoja siguiente del
  censo impreso (ver costura 1). No es de la integración; lo anoto para h1.
- El «Hecho» del bloque prioritario de la ficha no usaba la barra «Sigue» (corregido, costura 2).

## Capturas

`docs/capturas/integracion-formatos/` (Chromium completo con visor de PDF, claro, 390 y 1280; las
revisé): `*-ficha-prioritario-de-estudios` (bloque rojo con «Voy yo»), `*-hecho-ofrece-imprimir`
(barra «Sigue» con Deshacer · Imprimir · Sigue, ningún relleno nuevo), `*-solicitud-tras-hecho`
(hoja de laboratorio con biometría y química premarcadas, Urgente), `*-censo-impreso-con-logo-y-prioritario`
(modal «Imprimir censo» con la vista previa) y `censo-impreso-hoja-1.png` (la hoja a 110 ppp: logo,
«INSTITUCIÓN DE PRUEBA · DELEGACIÓN DE PRUEBA» y «PRIORITARIO: Interconsulta a Hematología.» en rojo
primero en la celda). Se regeneran con `CAPTURAS_INTEG=1 npx playwright test e2e/integracion-formatos.spec.ts`.

## Qué probar (formatos, en lenguaje llano, por pantalla)

**Configuración › Identidad y formatos (solo el jefe)**
- Escribe el nombre de la institución (hasta tres renglones), la delegación y la ciudad; mira cómo
  cambia la cabecera de muestra mientras escribes. Guarda y prueba «Deshacer».
- Sube un logo (PNG, JPG o SVG, máximo 1 MB); luego cámbialo y quítalo. Intenta subir algo que no
  sea imagen: debe decirte que no.
- Revisa la lista corta de laboratorio, cuáles salen marcados en «prequirúrgicos» y el texto de
  riesgos del consentimiento; cambia algo y luego «Restablecer de fábrica».
- Descarga las plantillas en blanco de los siete formatos e imprímelas: una hoja cada una.

**Ficha del paciente (residente)**
- Marca como hecho un pendiente de pedir estudios (Hb posquirúrgica, labs prequirúrgicos, Rx de
  tórax…): abajo debe salir «Imprimir». Tócalo: la hoja trae ya marcado lo que pedía el pendiente y
  a un lado (abajo en el teléfono) la vista previa real. Imprime: debe quedar con folio.
- Si no quieres imprimir, ignora el botón: el pendiente ya quedó hecho.
- Más › «Formatos»: emite un 4-30-200 sin pendiente, luego en «Ya emitidas» toca «Reimprimir»: mismo
  folio y la palabra «Reimpresión».
- Prueba la hoja quirúrgica, el consentimiento, el vale de material y hemoderivados desde «Formatos».

**Resumen de piso, con un prioritario del jefe de pedir estudios**
- «Voy yo» → «Hecho»: el prioritario desaparece de la franja, abajo sale «Resuelto» con «Imprimir»;
  la tarjeta «Ahora» vuelve y no hay dos botones azules llenos.

**Censo › Imprimir censo**
- Con logo y un prioritario: el logo sale en la cabecera (en gris si eliges «Escala de grises») y el
  prioritario va primero, en rojo, en la celda de pendientes. Cambia estilo y columnas: no deben
  desaparecer pacientes.

**Papel**
- Imprime cada formato en la impresora del piso: una sola hoja carta, nada cortado, legible en gris;
  el pie dice quién, cuándo, el folio y «DATOS DE PRUEBA».

## Preguntas pendientes (de h1 y h2, sin cambios)

Las de `h1-prioritarios-del-jefe.md` (realerta de noche, «No se pudo», hoja al jefe a los 15 min,
residentes fuera de guardia) y `h2-formatos-imprimibles.md` (cita de la NOM-004, paquete
prequirúrgico en un PDF, «Otro» pendiente, datos de la reimpresión, laboratorio o rayos solos).

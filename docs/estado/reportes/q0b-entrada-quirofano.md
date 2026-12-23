# Q0B · Entrada a Quirófano para médicos de base y residentes (11 dic 2026)

Rama local `q0b-entrada-quirofano` (sin push), desde `origin/quirofano`. Sin migraciones.
Decisión del jefe (11 dic): un renglón «Quirófano» en el «Más» de quien no tiene selector de
bloques. Nada más: ni selector, ni rutas, ni permisos nuevos.

## Qué se construyó

- `quirofanoEnMas(persona)` en `src/lib/navegacion/bloques.ts`: regla pura de quién ve el renglón.
  Lo ve todo el que no es jefe (médico de base, residente y la computadora compartida del piso,
  que tampoco tiene selector). El jefe no lo ve, porque ya tiene Quirófano en su selector de
  bloques: la entrada no se duplica. Usa el destino del bloque (`/quirofano`, icono `bisturi`,
  mosaico rosa, el mismo del selector) con la etiqueta «Quirófano».
- «Más» (`src/app/(personal)/mas/page.tsx`): el renglón con el mismo `FilaLista` que los demás,
  sin texto secundario y con transición de pestaña (cambia de bloque, no es una subpantalla).
  Su nombre accesible es «Quirófano».
- **Posición:** después de lo del piso (Modo pendientes, Entrega de guardia) y antes de lo
  personal (Mi acceso, Tema, Cerrar sesión). No se movió ningún renglón existente.

## Capturas (`docs/capturas/q0b-entrada-quirofano/`)

`mas-390-claro`, `mas-390-oscuro`, `mas-1280-claro`, `mas-1280-oscuro` (residente, con la entrega
abierta: «Más» completo) y `quirofano-390-claro`, `quirofano-1280-claro` (a donde lleva). Se
regeneran con `CAPTURAS_Q0B=1 npx playwright test e2e/capturas-q0b-entrada-quirofano.spec.ts`.

## Pruebas

- Unitaria (`bloques.test.ts`): médico de base, residente y sin tipo lo ven con el icono del
  bloque; el jefe no; los destinos de Piso no cambian. Falla sin el cambio.
- Proxy (`proxy.test.ts`): el personal abre `/mas` y `/quirofano` con su sesión normal; la
  colegiada va a `/colegiada` y el proveedor a `/proveedor` (no ven «Más» ni nada de Piso).
- E2E `e2e/quirofano-en-mas.spec.ts` (Chromium, 1280 y 390): médico de base y residente abren
  «Más», ven «Quirófano» en su lugar, sin renglones encimados (y la regla de colisiones a 390), lo
  tocan y llegan a «Mi servicio»; en el teléfono siguen las pestañas de Piso. El jefe no tiene el
  renglón y sí Quirófano en su selector (píldora o barra superior).

## Verificación

- `npm run lint`, `npm run tipos`, `npm run formato:verificar`: sin errores.
- `npm run pruebas`: 180 archivos, 1940 pruebas, todas pasan.
- `BASE_REF=origin/develop npm run verificar`: pasa (migraciones, frontera, secretos, aislamiento).
- `npm run build`: compila.
- `BD_LOCAL=q0b npm run bd:todo`: pasa (no se tocó SQL).
- E2E completa (stack propio `argus-q0b`, API 54910, base 54911): 764 pruebas, **564 pasan**, 172
  se saltan (capturas y opcionales) y 28 fallan. De esas 28, 23 son de WebKit: esta máquina no
  puede lanzar WebKit («Host system is missing dependencies»; con el WebKit de `obra/pw`, igual),
  y Q0 tuvo las mismas. Las otras 5 (`acceso-sin-telegram`, dos de `en-vivo-en-toda-la-app`,
  `estados-automaticos:75`, `historico-de-laboratorios:422`) pasaron al repetirlas solas: eran
  inestables por la carga de la máquina compartida. `navegacion-bloques`, «Más» y la nueva
  `quirofano-en-mas` (4/4) pasan.

## Archivos de Piso tocados (para la sesión de Piso)

- `src/app/(personal)/mas/page.tsx` (un renglón y el comentario de cabecera)
- `src/lib/navegacion/bloques.ts` (función nueva `quirofanoEnMas`; nada existente cambió)
- `src/lib/navegacion/bloques.test.ts`, `src/proxy.test.ts` (solo pruebas añadidas)

## Dudas para el orquestador

1. **Escritorio:** médicos y residentes no tienen «Más» en la barra lateral (solo existe como
   pestaña del teléfono). En escritorio el renglón se ve si se abre `/mas`, pero no hay cómo
   llegar a él con un clic. Lo dejé así por la instrucción («Nada más»). Si se quiere, la opción
   mínima es una sección «Quirófano» en su barra lateral, decisión del jefe.
2. **Escritorio, de regreso:** en `/quirofano` la barra lateral de un médico o residente muestra
   solo «Quirófano · Mi servicio», sin camino de vuelta a Piso (solo con el botón atrás del
   navegador). En el teléfono no pasa: siguen las pestañas de Piso. Viene de Q0 y no lo toqué.

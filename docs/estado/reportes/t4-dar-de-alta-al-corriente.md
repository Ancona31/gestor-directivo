# t4 · Dar de alta al paciente al corriente

Rama local `t4-dar-de-alta-al-corriente`, creada desde `origin/foundation` (`9d9bc93`). No hubo
push ni PR y solo se usaron datos ficticios. Quirófano, `HojaSolicitud.tsx`, `censo/imprimir.ts` y
`ModalImprimir.tsx` quedaron sin tocar, y nada se integra con PHEDS ni con otro sistema del IMSS.

**Referencias:**
- origen: `docs/especificacion/origen/dar-de-alta-al-corriente.md` (lo que pidió Ángel, 4-dic);
- migración: `supabase/migrations/0530_dar_de_alta_al_corriente.sql`;
- regla única «al corriente»: `src/lib/dominio/censo/alta.ts` (pruebas en `alta.test.ts`);
- prueba SQL: `supabase/tests/530_dar_de_alta.sql` (dos unidades);
- pantalla: `src/app/(personal)/_piso/DarDeAlta.tsx`;
- e2e: `e2e/dar-de-alta.spec.ts`;
- capturas: `docs/capturas/t4-dar-de-alta/`.

## Qué cambió, en palabras simples

**El botón.** Si el paciente está en evolución y no tiene nada vivo, aparece «Dar de alta» (verde):
- en el pase de visita, en la zona de acciones, como renglón propio sobre «＋ Pendiente» y «Visto»
  (en el teléfono y en la computadora). No va dentro de «＋ Pendiente»;
- en la ficha, a lo ancho, antes de «Iniciar protocolo quirúrgico» y «Agregar pendiente».

«Nada vivo» = ningún pendiente abierto de ningún tipo, ninguna cirugía en cola ni programada, en la
unidad (no fuera) y estado guardado «en evolución». Es una sola regla en la app (`alCorriente`) y
la base revisa lo mismo (`app.alta_bloqueos`); si la app se equivocara, la base rechaza con «Este
paciente todavía tiene pendientes: para darlo de alta, primero se cierran o se cancelan». Si se
agrega un pendiente, el botón desaparece al instante.

**Una pregunta: «¿Para cuándo?»** · Hoy · Mañana · En 2 días · En 3 días · Otra fecha (hasta 30
días). Un toque guarda: tarjeta → «Dar de alta» → «Hoy» = 2 toques.
- Hoy → «Listo para alta» (motivo «Se inició el alta»).
- Otro día → «Prealta» que vence ese día a las 07:00 de la unidad; entonces pasa sola a «Listo para
  alta» y aparece entre las altas de ese día.
- No genera pendientes de egreso. El egreso real sigue siendo «Egresar».

**Si se complica.** El aviso trae «Deshacer» (cancela, o regresa al día de antes). En la ficha queda
la tarjeta «Alta para hoy / para mañana / en N días», con quién la inició, «Cambiar día» y
«Cancelar alta» (regresa al estado de antes). Lo puede hacer cualquiera: residente, médico de base o
jefe.

**Otros caminos al alta con pendientes vivos.**
- «Actualizar hoy» → «Ya puede irse»: con pendientes vivos (no del protocolo) ya no se guarda; dice
  «Este paciente todavía tiene pendientes», los nombra y ofrece «Ver sus pendientes» (su ficha). Con
  el protocolo abierto manda el candado de 0421 como antes.
- «Egresar»: el paso de pendientes abiertos ahora dice «Este paciente todavía tiene pendientes» y
  los nombra; ahí se cierran o se cancelan. El egreso siempre es posible (defunción, traslado, alta
  voluntaria).
- Sin cambios: prealta del operado, «se va sin operarse», alta voluntaria, `/estado` (ya no cambia
  estados a mano), `alta-demorada`.

## Base de datos (0530)

- `public.altas_iniciadas`: una fila por alta iniciada con `unidad_id` y `servicio_id` obligatorios,
  llaves compuestas, estado anterior (para cancelar), clave de idempotencia única por servicio, una
  sola vigente por estancia, RLS activo y forzado, solo lectura desde la app (sin `delete`),
  auditada.
- Funciones con la sesión primero (`app.exigir_captura`), sin servicio ni unidad del cliente:
  `fn_dar_de_alta`, `fn_cambiar_fecha_alta`, `fn_cancelar_alta`, `altas_iniciadas_vigentes`.
- La zona horaria sale de la unidad (`app.zona_horaria_servicio`); ningún `'America/Merida'` nuevo.
- `app.estancia_antes` y `app.avanzar_prealtas` se redefinen: la prealta toma la fecha pedida, y al
  vencer conserva el motivo «Se inició el alta».
- Un disparador cierra el alta iniciada sola si el paciente egresa o sale de los estados de salida
  («Empeoró»); si se deshace el egreso, vuelve.
- `src/tipos/bd.ts` regenerado con el stack propio.

## Demo

Paciente ficticio nuevo (n = 54, cama prestada 228, fractura de C6 estable, sin protocolo, labs del
ingreso, «Mejoró» hoy, sin pendientes): al corriente, con «Dar de alta» a la vista. `corrida=13` en
`supabase/demo/EJECUTAR`. `scripts/probar-demo.sh` acepta un internado más (49 → 50).

## Decisiones tomadas (para que Ángel las confirme)

1. Agregar un pendiente con el alta ya iniciada **no la cancela** (no se bloquea agregar
   pendientes); el egreso ya obliga a decidir cada pendiente abierto. «Empeoró» sí la termina.
2. El candado de «Ya puede irse» con pendientes vivos está en la pantalla; la base no lo exige en
   esa función (para no romper la prealta del operado ni «se va sin operarse»).
3. La prealta vence a las 07:00 del día elegido (inicio de la guardia).
4. «Esperar cama» no impide el alta.

## Preguntas abiertas

1. **Nombre:** ¿se queda «Egresar» para el egreso real junto a «Dar de alta», o se renombra para
   que no se confundan?
2. **El ejemplo de la 230:** en la demo ese paciente está «a cargo de Medicina Interna», con el
   pendiente «a cargo de otro servicio» abierto, así que con la regla no está al corriente. ¿Ese
   pendiente cuenta como «algo vivo»? (Se sembró otro paciente al corriente en la 228.)
3. ¿«Cambiar día» y «Cancelar» también para la prealta que nace en la salida del operado?
4. «Ya puede irse» sin pendientes sigue pasando a «Listo para alta» sin la tarjeta del alta
   iniciada. ¿Se reemplaza por «Dar de alta»?

## Pantallas pequeñas

Antes de entregar se mezcló `origin/foundation` con lo de t1 (tarjeta del pase con desplazamiento
interno y acciones fijas abajo). Se mezcló sin conflictos: «Dar de alta» vive en la zona de acciones
de t1, como renglón propio arriba de «＋ Pendiente» y «Visto», sin alturas fijas.

Revisado a 390×560, 320×568 y 844×390 con una prueba e2e que comprueba que «Dar de alta» no se
encima con «＋ Pendiente» ni con «Visto» y que no se sale de la pantalla. Capturas:
`390x560-pase.png`, `320x568-pase.png` y `844x390-pase.png`. Con la tarjeta de t1 ya no hay nada
encimado. Antes de mezclar, a 320×568 la tarjeta se amontonaba, con botón o sin él.

A 844×390 (acostado), el renglón del botón le quita unos 50 px a la tarjeta, que se desplaza por
dentro. Está a la vista, pero conviene que Ángel lo vea.

## Verificación

Corrido de verdad, con un stack de Supabase propio (`gd-t4-alta`, puertos 58520–58522) y bases
locales `t4_alta`/`t4_demo`. `supabase/config.toml` quedó como estaba y el stack se detuvo al final.

- `npm run lint`: limpio.
- `npm run tipos`: limpio.
- `npm run pruebas`: 111 archivos, 1245 pruebas, todas pasan.
- `npm run build`: compila.
- `npm run formato:verificar`: limpio.
- `BASE_REF=origin/develop npm run verificar`: migraciones en orden, frontera, secretos y aislamiento
  en verde.
- `npm run bd:todo` (`BD_LOCAL=t4_alta`): todo en verde, incluida `530_dar_de_alta.sql` (dos
  unidades: la vecina no ve ni toca nada) y las guardas globales (999).
- `scripts/probar-demo.sh`: pasa (siembra, idempotencia, fechas, corrida nueva y retiro).
- `scripts/bd-reloj.sh "07:02" "23:55"`: las dos horas en verde.
- e2e completa con `--trace off` (2 trabajadores): 363 pasan, 134 omitidas, 1 falla:
  `ver-y-asignar.spec.ts` «390 WebKit: «Ver y asignar» abre lo atorado y asigna» (se quedó en
  `/hoy` esperando `/censo`). Sola, pasa. No toca nada de este cambio; la reporto tal cual, como
  falla bajo carga.
- `e2e/dar-de-alta.spec.ts`: sus 4 pruebas pasan, sola y dentro de la suite completa. Ninguna
  depende de la hora del día.

**Después de mezclar `origin/foundation` (t1):** `lint`, `tipos`, `formato:verificar`, `verificar`,
`build` limpios; `pruebas` 1253 de 1253; `bd:todo` y `probar-demo.sh` en verde; stack reiniciado
con todas las migraciones (0500 y 0530) y `tipos-verificar` al día; e2e de `dar-de-alta`,
`pase-de-visita`, `cama-ocho-caracteres`, `iniciar-protocolo`, `salidas` y `salidas-bloqueo`: 39
pasan, 2 omitidas (solo capturas). La suite e2e completa no se volvió a correr después de mezclar.

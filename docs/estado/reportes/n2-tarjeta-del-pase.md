# n2 · La tarjeta del pase

**Rama:** `n2-tarjeta-del-pase`, sobre `foundation` (926c255).
**Origen:** `docs/especificacion/origen/tarjeta-del-pase.md` (Ángel, 8 dic) y la maqueta aprobada
`docs/especificacion/origen/maquetas/tarjeta-del-pase.html`.

## Lo que se ve

- **«Evidencia reciente»** bajo los laboratorios, solo si el paciente tiene fotos o estudios:
  1. la Rx de la lesión más reciente (siempre),
  2. solo la Rx de control más reciente,
  3. una por serie activa con su última foto; si aún no tiene la de hoy, banda naranja «falta hoy»
     («Falta la de hoy» donde cabe en una línea) y el «cuándo» en naranja,
  4. lo subido desde el último pase de cualquiera del servicio, del más nuevo al más viejo, con
     el punto azul de «nuevo».

  Hasta 4 a la vista y «+N · N en total», que abre la hoja «Evidencia reciente» agrupada en
  Radiografías, Series activas y Desde el último pase. Cada miniatura dice qué es y cuándo
  («Rx lesión · 3 dic», «ECG · hoy 07:30», «Curación · ayer»). Un toque abre el visor único de
  f1 con todas (se desliza entre ellas) y, si es de una serie, «Ver evolución» abre la hoja de
  evolución de f1, sin salir del pase.
- **Pendientes completos.** Ya no existe «y N más · abrir ficha». La lista completa va en un
  recuadro que se desplaza por dentro: prioritarios arriba y luego lo más reciente primero. Se
  ven 3 renglones y el asomo del 4.º en el teléfono (la regla de cupo de siempre: 1 con «Sigue
  igual», 2 con recomendaciones; uno menos con la tira de evidencia o en pantallas bajas) y, si a
  la tarjeta le sobra alto, el recuadro crece hasta llenarlo. 5 en el iPad y la computadora.
  Difuminado abajo mientras hay más, arriba en cuanto se bajó. Los botones de cada renglón (incluido
  «Asignar») y el enlace «Ficha» siguen igual. «Le falta … y N más» sigue resumido.
- **«Lo último»** completo (hasta 10 hechos) en el iPad y la computadora, en un recuadro de 5 que se
  desplaza y se enfoca con Tab (↑ ↓ lo mueven sin cambiar de paciente); 2 renglones en el teléfono.
- **En la computadora (≥ 1280 px, dos columnas)** la tira va en la columna izquierda, bajo los
  laboratorios y sobre «Lo último»; los pendientes, a la derecha.

## Cómo funciona

- **Qué fotos se abren.** De la tarjeta actual y sus dos vecinas se pide solo la lista
  (`leerEvidenciaDelPaseAccion`: adjuntos, evolución de series y último pase; sin abrir archivos
  ni registrar lecturas). Las imágenes se piden solo de la tarjeta visible, y cada una por el
  camino de siempre (`urlAdjunto` → URL firmada de 60 s desde `privilegiado/`, con su lectura en
  `auditoria.lecturas` y la cuota). Nunca todo el piso. No hay miniaturas reducidas guardadas:
  se dibuja la foto completa (o la primera hoja del PDF a 96 ppp) en chico.
- **Lógica pura** en `src/lib/dominio/pase/evidencia.ts` (orden, tope, etiquetas, «nuevo»,
  falta de la serie) con pruebas en `evidencia.test.ts`. «Nuevo» usa el último pase de t1
  (`app.ultimo_pase_de`).
- **En vivo.** La lista se vuelve a pedir cuando cambia la versión en vivo del paciente (l1) o la
  de fotos del piso; mientras llega, se conserva la anterior (sin brincos).
- **Recuadro que se desplaza** (`CajaDesplaza.tsx` + `.caja-desplaza` en `globals.css`): mide los
  renglones reales antes de pintar; `overscroll-behavior: contain` (no arrastra la tarjeta ni
  pelea con el deslizar entre pacientes); difuminados con `mask-image` (sin animación, nada que
  apagar con «reducir movimiento»); ↑ ↓ dentro del recuadro lo desplazan en vez de cambiar de
  paciente.

## Base (0700)

Hacía falta migración (dos cosas que la app sola no podía):

1. `app.pase_de_visita_en`: «Lo último» traía como mucho 2 hechos por paciente; ahora hasta 10 (la
   misma ventana de 14 días). Se cambia solo ese tope sobre la definición vigente.
2. La confirmación de una subida solo tocaba `archivos.subido_en`, que no avisaba en vivo: la foto
   subida durante el pase no llegaba sola. Disparador `en_vivo` en `archivos` (al cambiar
   `subido_en` o `anulado_en`) que avisa a cada paciente que la adjunta, del servicio del archivo, y
   la huella de `app.en_vivo_version()` cuenta esa hora. Función `security definer` sin permiso
   para nadie.

Pruebas: `supabase/tests/700_lo_ultimo_del_pase_completo.sql` (dos unidades: 12 hechos → 10 en
orden; la vecina no ve nada; el aviso de la confirmación cambia la versión; sin sesión, 42501),
y `690`/`999` al día con la tabla y la función nuevas.

## Capturas

Escenario ficticio: Rx de la lesión hace 4.5 días, dos Rx de control (sale la de hace 3.5 días),
curación diaria con foto ayer y sin la de hoy, ECG de hoy, tele de tórax de hace 60 h y una TAC de
hace 80 h (antes del último pase, que hizo un médico de base hace 72 h).

| | |
|---|---|
| Teléfono, claro (sin actualizar hoy: 1 renglón y se desplaza) ![](n2-capturas/01-telefono-claro.png) | Teléfono, oscuro (actualizado: el recuadro llena el alto) ![](n2-capturas/10-telefono-oscuro.png) |
| «+1»: todo agrupado ![](n2-capturas/02-telefono-todo.png) | El visor único (4 de 5) ![](n2-capturas/03-telefono-visor.png) |
| «Ver evolución» sin salir del pase ![](n2-capturas/04-telefono-evolucion.png) | Teléfono, claro ![](n2-capturas/10-telefono-claro.png) |
| iPad vertical, claro ![](n2-capturas/10-ipad-claro.png) | iPad vertical, oscuro ![](n2-capturas/10-ipad-oscuro.png) |
| iPad horizontal, claro ![](n2-capturas/10-ipad-horizontal-claro.png) | iPad horizontal, oscuro ![](n2-capturas/10-ipad-horizontal-oscuro.png) |
| Computadora 1280 (dos columnas) ![](n2-capturas/05-computadora-claro.png) | |

## Diferencias con la maqueta

- «Lo último» en el teléfono: 2 renglones (como se decidió), no completo.
- El cupo del teléfono no es fijo en 3: es el mínimo de la regla de siempre y crece con el alto
  libre (sin hueco en blanco bajo la lista). Con la tira de evidencia el mínimo baja a 2 para que
  «Lo último» quepa sin desplazar la tarjeta en un teléfono de 844 px.
- La etiqueta de una serie es su nombre («Curación»), no un texto armado.
- La banda «Falta la de hoy» se acorta a «falta hoy» donde no cabe en una línea.
- Las miniaturas son la foto completa dibujada en chico (no hay miniaturas reducidas guardadas).

## Verificación

| Comando | Resultado |
|---|---|
| `npm run lint` | sin errores ni avisos |
| `npm run tipos` | sin errores |
| `npm run formato:verificar` | todo con Prettier |
| `npm run pruebas` | 144 archivos, 1573 pruebas, todas pasan |
| `BASE_REF=origin/develop npm run verificar` | pasa (frontera, secretos, aislamiento) |
| `npm run build` | compila |
| `BD_LOCAL=gd_n2 npm run bd:todo` | 135 pruebas SQL, todas pasan |
| `scripts/bd-reloj.sh "07:02" "23:55"` | las dos horas pasan |
| `npm run supabase:local` + `supabase:probar` | 135 pasan (sobre la base recién reiniciada) |
| `npm run tipos:bd:verificar` | `src/tipos/bd.ts` al día |
| e2e completo (`--trace off`) | 530 pasan, 137 se saltan por su propia condición (`test.skip`), 0 fallan |
| e2e nuevo `e2e/tarjeta-del-pase.spec.ts` | 5 de 5 |

El e2e nuevo cubre: orden de la tira y tope de 4 con «+1» (la hoja agrupada con la tele en «Desde
el último pase»); «falta hoy» en la serie; el punto de nuevo desde el pase de OTRA persona (en el
ECG y la tele, no en las Rx de antes); el visor (4 de 5), deslizar a la curación y «Ver
evolución» sin salir del pase; que la foto de un paciente lejano no se abre (0 lecturas) y la de
la tarjeta visible sí queda en la bitácora; la lista completa en orden (prioritario arriba, luego
lo reciente), el desplazamiento por dentro sin mover la tarjeta, los difuminados y la ausencia de
«y N más»; el recuadro que llena el alto libre sin desbordar la tarjeta; «Lo último» en 2 renglones
en el teléfono y completo con desplazamiento y teclado a 1280; la tira en la columna izquierda bajo
los laboratorios sin invadir los pendientes; el paciente sin fotos (sin tira) y la foto subida por
otra persona durante el pase que aparece sola. `e2e/pase-de-visita.spec.ts` se ajustó: «y 1 más»
ya no existe (ahora se comprueba que no está y que el recuadro sí), y el chequeo de «nada se corta»
a 568×320 y demás tamaños ya no busca ese enlace.

Observado sin tocar: en el iPad vertical (820 px) la tarjeta del pase queda angosta junto a la
lista y el botón «Visto ›» se recorta por la derecha (ver la captura); parece del acomodo de la
pantalla de dos paneles (esta rama no lo toca), pero no se comprobó contra `foundation`.

## Para que el jefe confirme

1. «Lo último» guarda hasta 10 hechos por paciente (antes 2), de los últimos 14 días.
2. En teléfonos altos ya no hay 1–2 renglones extra fijos: el recuadro crece con el alto que sobra.
3. Con la tira de evidencia, el mínimo del teléfono baja a 2 renglones (crece si hay espacio).
4. Los prioritarios también van del más reciente al más viejo entre ellos.
5. Las fotos de una serie ya terminada no tienen lugar de serie: salen en «Desde el último pase»
   si son nuevas.
6. El punto de «nuevo» cuenta desde el último pase de t1: el primer «Visto» del día de guardia
   anterior en que alguien lo vio (si nadie, desde la guardia de ayer o el ingreso).
7. De la tarjeta actual y las dos vecinas se pide la lista (sin abrir archivos ni registrar
   lecturas) para que la tira no tarde al cambiar de paciente.
8. A 1280 px la tira va en la columna izquierda, bajo los laboratorios.

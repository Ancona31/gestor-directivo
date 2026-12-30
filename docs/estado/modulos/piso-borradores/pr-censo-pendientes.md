## Qué cambia

Pedido 115, segunda entrega (sigue al #317): en Censo, Pendientes, la ficha, la entrega y las hojas para imprimir, lo que se teclea, toca o guarda ya no cae en otro paciente cuando otra persona cambia el censo.

**Una sola regla para todas las acciones del modo pendientes** (computadora, iPad y teléfono):

- Si la acción no se completó (se canceló, no hubo red o la base la rechazó), lo elegido vuelve al mismo pendiente.
- Si lo elegido cambió sin que la persona lo tocara, el siguiente Enter, Espacio o toque no actúa hasta que ella elija («Seguir con la 302», un renglón o las flechas).
- Su propio «Hecho», «Más tarde» o «No se pudo» guardado sí avanza solo. Mientras va en camino también avanza; si falla, regresa.
- Propio es solo lo que se tocó en esa pantalla. Lo que la misma persona hace con el mismo enlace en otro aparato cuenta como cambio ajeno.
- «Empezar» abre en el primero de lo que se tocó. Si alguien lo cierra en ese momento y la tanda abre en otro paciente, también espera.
- Tomar, hacer y aplazar pasan por un solo punto, que recibe la clave de lo que la persona veía: si ya no es eso, no hace nada.

| Acción | Cancelada | Sin red o error 500 | Otra persona lo egresa o lo cierra |
| --- | --- | --- | --- |
| Hecho | no aplica | vuelve al mismo | no actúa sobre otro |
| Dos «Hecho» y falla el primero | no aplica | el segundo queda; vuelve al primero | no aplica |
| Deshacer «Hecho» | no aplica | sin red: el que se veía no se hace | no actúa sobre otro |
| No ahora, Más tarde, No se pudo | vuelve al mismo | vuelve al mismo | no actúa sobre otro |
| Empezar (propuesta) | no aplica | vuelve al mismo | no actúa sobre otro |
| Imprimir, Capturar | vuelve al mismo | vuelve al mismo | no actúa sobre otro |
| Prioritario del jefe | no aplica | sin red: vuelve al mismo | no actúa sobre otro |
| Ver todos, Lo que sigue | no aplica | no aplica | no actúa sobre otro |

Cada renglón se probó en navegador en los tres tamaños, comprobando en la base que los otros pacientes no cambian. No todas las combinaciones de falla llevan prueba en navegador: «Más tarde» va sin red, «No se pudo» con error 500 y «No ahora» cancelado. En este modo no existen «Agregar» ni «Asignar».

| Otras pantallas | Resultado |
| --- | --- |
| Listas: Pendientes, Censo, «Sin actualizar hoy», «Lo que sigue» | El renglón que cambió de lugar con datos nuevos no recibe toques por 0.6 s. El que regresa con el «Deshacer» propio, sí. Si un renglón solo creció, no recibe toques la parte que tapó a otro |
| Mesa de la computadora y franja de prioritarios | Un clic solo cuenta si en ese punto ya estaba ese mismo renglón. Cubre la franja de la entrega que pide el jefe, un título que crece y lo que se agregue después |
| La base confirma lo que uno completó en Pendientes o en el pase y su renglón crece | No frena su siguiente toque. Si en esa lectura viene algo ajeno, sí |
| Lo que hace la propia persona en el modo pendientes y la franja (Empezar, Hecho, Más tarde, «Voy yo», abrir o cerrar hojas, girar, teclado, tamaño) | No frena su siguiente toque. Si en ese momento también cambió algo de otra persona, sí |
| «Voy yo» que no se guardó y luego se toma en otro aparato | El clic que ya venía no lo da por hecho |
| Pendientes en computadora e iPad (Espacio, panel) | No brincan a otro paciente; lo que no se guardó recupera el foco del teclado |
| Pendientes y pase en teléfono, al deslizar | Las altas y bajas de camas esperan a que el dedo se detenga; girar el teléfono a medio camino no regresa de tarjeta |
| «Agregar pendiente» del Censo del jefe | Se queda en su paciente; si egresó, lo dice y conserva lo escrito |
| «Qué vigilar» en la entrega | Lo escrito antes de «Siguiente» queda en su paciente. Una sugerencia tocada justo después de escribir ya no se borra. Lo escrito se guarda al cambiar de app |
| Ficha de quien ya egresó | Lo dice y ninguna acción actúa; sí se puede leer, plegar y copiar |
| «¿Para cuándo?» y «Diagnóstico» abiertas al egresar | Lo dicen, no guardan y conservan lo escrito |
| Pase | El egresado no cuenta en «N de N vistos» y su tarjeta dice «Egresó» |
| Cerrar el modal de imprimir (censo, una o todas las solicitudes) | Cerrar cancela; lo que llega tarde no se imprime ni marca nada |

**Fuera de este PR**

- En Pendientes y pase, completar uno cada 1.9 s pierde toques sin aviso. Ya pasa en `develop`, donde lo que se movió no recibe toques por 0.45 s; aquí son 0.6 s (abajo).
- «Sin actualizar hoy»: con toques propios seguidos cada 0.5 a 0.8 s, algunos no cuentan. «Sigue igual», 7 y 5 de 16 (`develop`: 1 de 15 y 0). «Deshacer» cada 0.5 s, 8 de 16 (`develop`: 2). Se repite el toque; nunca cae en otro paciente. Va en un PR aparte.
- **Límite conocido:** en «Qué vigilar», si se recarga o se cierra la pestaña a menos de 0.7 s de teclear, lo último escrito se pierde: el navegador corta el envío. Arreglarlo pide una ruta propia que sobreviva al cierre (`keepalive`); las acciones de Next no lo permiten.
- En el pase, si «Visto» falla, la vista sigue en el paciente siguiente y el aviso nombra al que falló.
- Deslizar sobre el cuerpo de la tarjeta de Pendientes en teléfono no pasa de cama; encabezado, flechas y puntos sí.
- `HojaDeImpresion.tsx` y `HojaImprimirPDF.tsx` tienen, por lectura, la misma falla al cerrar. Un folio ya apartado al cerrar queda sin usar.
- **Quirófano:** no tiene la falla, por lectura.
- **`e2e/pase-en-vivo.spec.ts:630`:** la falla vieja (hoy, el caso de la 678) era de la prueba y la corrigió el #267. Aparte, el caso de la 594 mostró una causa real de la app: girar el teléfono a medio camino perdía el toque. Se corrige aquí en `useCarril.ts`.

Sin migraciones. La especificación del censo queda al día.

## Cómo se probó

Sobre el commit `a93f1e94d`, con `develop` hasta `422cbf860`:

- [x] `npm run lint` · `npm run tipos` · formato · `npm run verificar` · `npm run build`
- [x] `npm run pruebas`: 5278 de 5278.
- [ ] Suites completas en navegador (modo, prioritarios, pase, Pendientes, Censo, completar, foto e impresión): pendientes sobre este commit.

Pruebas nuevas en navegador, con el mismo código de este PR, antes de traer el #389:

- [x] Foto que hace crecer un renglón: 33 casos. 32 bien; el otro apuntaba a un punto que no se veía. Corregida la prueba, pasa.
- [x] Modo y franja: 35 casos. 27 bien; los 8 de 1440 px, bien después de corregir un ayudante de la prueba.
- [x] La lista que se asienta: 12 de 12, antes de los últimos cambios. Con 0.45 s fallan 6 de 12.

De antes:

- [x] Sobre `2a89d36a1`, e2e de lo que tocaba ese arreglo (completar, foto al recabar, pase, Censo y Pendientes, en vivo): 131 bien, 2 omitidas y 1 falla, `foto-al-recabar:361`, que también falla en `develop` (abajo).
- [x] Sobre `072cdb618`: 374 bien, 5 omitidas y 2 fallas (`completar-con-circulo:631` y `foto-al-recabar:643`). Incluye modo pendientes, prioritarios e impresión.

Las dos fallas de esa batería, repetidas:

- `completar-con-circulo:631` fallaba en dos puntos. En `:664` era de este PR: al confirmar la base lo que uno completó, sus renglones crecen y eso frenaba el siguiente toque. Corregido: 0 de 9; antes, 10 de 26. En `:655` falla también en `develop` (5 de 12; aquí 6 de 15), con la máquina cargada: cuando la prueba mira, la lista ya se asentó.
- `foto-al-recabar:643` pasó 15 de 15 con el arreglo; antes, 1 falla en 20 en una tanda y ninguna en 10 en otra. En `develop`, 10 de 10.

`foto-al-recabar:361` falla 2 de 36 aquí y 2 de 36 en `develop`. La espera de 5 s vence con la foto guardada y el pendiente aún abierto. En una de las de aquí la tarjeta se cerró porque, al deshacer, la base abre el pendiente con otro id justo después del toque. En 96 repeticiones con registro no se frenó ningún toque.

Cada falla grave lleva sus pruebas en navegador mirando la base. Con las pruebas nuevas contra `3a6de95cc`:

- La franja de la entrega (2.º y 3.er renglón a 0, 100, 200 y 400 ms) falla en 8 de 8. En `develop` también.
- Un renglón que crece, en 4 de 4. En `develop` también. El texto de un pendiente no se edita en la app: la prueba lo cambia en la base.
- «Voy yo» sin red y luego tomado en otro aparato, en 4 de 4. En `develop` también.
- Tocar el que regresó con «Deshacer» a 0.1, 0.3 y 0.5 s, en 9 de 9. Esta era nueva del PR.

**Al asentarse la lista** de Pendientes o del pase, 1.6 s después de completar, el que subió ya no recibe toques por 0.6 s, como en las demás listas. Eran 0.45 s, y un toque a 0.48 o 0.54 s caía en él: 12 de 12. `develop` usa los mismos 0.45 s.

En el modo pendientes el freno tras un cambio sigue en 0.45 s: subirlo frena los toques propios seguidos.

**Tres fallas graves más, con la misma causa.** Un pendiente que uno ya había tocado en esa pantalla volvía propio todo lo que después le hiciera otra persona, y el toque que venía caía en otro paciente:

- Empezar el de la 301 y luego el jefe lo marca prioritario, o uno mismo lo deja para más tarde en su otro aparato: 28 de 28. **También pasa en `develop`, 28 de 28.**
- En teléfono, en la franja de Resumen: «Voy yo» aquí y «No se pudo» en el otro aparato. El toque que iba a «Hecho» de la 301 tomaba el prioritario de la 302: 3 de 3. También pasa en `develop`.
- En Pendientes «Por tipo», con un renglón abierto: crece con una foto, propia o de otra persona, y el toque que iba al de abajo abre la hoja del que creció. También pasa en `develop`.

Ahora cada acto explica un solo cambio, el que él produce, y se gasta al llegar (`pendientera/esperados.ts`). Vale para el modo, la franja, la ficha, Pendientes y el pase. Costo: si algo propio y algo ajeno llegan juntos, ese toque se pierde.

Lo propio se espera 10 s, que vuelven a contar cuando contesta el guardado. Si falla, se deja de esperar.

Un renglón que crece con una foto frena igual sea de quien sea: por 0.6 s, un toque cuenta solo si ese punto ya era del mismo pendiente. Costo: justo después de la foto propia, el toque al de abajo en su lugar nuevo se repite.

Las pruebas nuevas contra `2a89d36a1`, antes de este arreglo:

- Modo y franja: 27 pruebas, 22 fallan tocando a otro paciente (19 de 24 en el modo, 3 de 3 en la franja). En 4 el mismo renglón quedó otra vez bajo el dedo, así que pasan. Una no arrancó porque la base tardó.
- Foto de otra persona: 10 de 12 abren la hoja del otro paciente. En las otras 2 (computadora, 0 y 160 ms) el toque cayó en «Completar» del otro paciente; no se vio si lo completó.
- Foto propia (en un build anterior de este PR, que no la frenaba): a 160 y 480 ms, en computadora, abre la hoja del otro paciente.

De antes, contra `fc6ca85eb`: «Lo que sigue» falla en 8 de 8; dos aparatos, en 34 de 36; «Empezar» que abre en otro paciente, en 9 de 9.

`imagenes-del-operado:312`: la falla era de la prueba. Tocaba el «Deshacer» del aviso de la foto antes de que saliera el de «no aplica», y daba 5 s a la subida. Con la misma prueba, cinco a la vez y la máquina cargada, todavía falla: 18 de 40 aquí y 8 de 40 en `develop`, con la carga cambiando entre corridas. En las fallas revisadas la pantalla seguía en «Guardando» al vencer los 5 s; con 40 s de espera, en 20 corridas aquí ninguna comprobación falló y 3 cayeron por la propia prueba. En la batería completa pasó.

Falla a veces, también antes de este PR: «recabar la firma» de `completar-con-circulo` (1 de 6 al repetirla; en verde en la batería completa).

## Conteo de toques (si es flujo de médico o residente)

| Flujo | Antes | Después |
| ----- | ----- | ------- |
| Completar, capturar o imprimir | Igual | Igual |
| Seguir cuando otra persona cerró lo elegido | 0 (podía actuar sobre otro paciente) | 1 («Seguir con…») |
| Tomar un prioritario que entra solo a media tanda | 1 | 2 («Seguir con…» y «Voy yo») en teléfono e iPad |

## Lista de RLS (si crea o cambia tablas)

No aplica: sin SQL.

**Compatible con MCP: sí.** No agrega ni cambia lecturas, escrituras ni acciones; lo nuevo de `src/lib` es cálculo puro. A qué paciente va cada toque es solo de pantalla.

## Frontera y datos

- [x] Sin integración, scraping ni envío automático a PHEDS u otro sistema del IMSS.
- [x] Solo datos ficticios; ningún dato real de pacientes.
- [x] Sin secretos ni archivos `.env`.

🤖 Generated with [Claude Code](https://claude.com/claude-code)

https://claude.ai/code/session_01SFKuRTpUWrqjzvWLP2onoG

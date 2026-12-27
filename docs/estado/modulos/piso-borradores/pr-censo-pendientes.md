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
| Listas: Pendientes, Censo, «Sin actualizar hoy», «Lo que sigue» | El renglón que cambió de lugar con datos nuevos no recibe toques por 0.6 s. El que regresa con el «Deshacer» propio, sí |
| Mesa de la computadora y franja de prioritarios | Un clic solo cuenta si en ese punto ya estaba ese mismo renglón. Cubre la franja de la entrega que pide el jefe, un título que crece y lo que se agregue después |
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

- En Pendientes y pase, completar uno cada 1.9 s pierde toques sin aviso. Ya pasa en `develop`: lo hecho se quita a los 1.6 s y lo que se movió no recibe toques por 0.45 s.
- **Límite conocido:** en «Qué vigilar», si se recarga o se cierra la pestaña a menos de 0.7 s de teclear, lo último escrito se pierde: el navegador corta el envío. Arreglarlo pide una ruta propia que sobreviva al cierre (`keepalive`); las acciones de Next no lo permiten.
- En el pase, si «Visto» falla, la vista sigue en el paciente siguiente y el aviso nombra al que falló.
- Deslizar sobre el cuerpo de la tarjeta de Pendientes en teléfono no pasa de cama; encabezado, flechas y puntos sí.
- `HojaDeImpresion.tsx` y `HojaImprimirPDF.tsx` tienen, por lectura, la misma falla al cerrar. Un folio ya apartado al cerrar queda sin usar.
- **Quirófano:** no tiene la falla, por lectura.
- **`e2e/pase-en-vivo.spec.ts:630`:** la falla vieja (hoy, el caso de la 678) era de la prueba y la corrigió el #267. Aparte, el caso de la 594 mostró una causa real de la app: girar el teléfono a medio camino perdía el toque. Se corrige aquí en `useCarril.ts`.

Sin migraciones. La especificación del censo queda al día.

## Cómo se probó

Sobre el commit `0bf70bebe`:

- [x] `npm run lint` · `npm run tipos` · formato · `npm run verificar` · `npm run build`
- [x] `npm run pruebas`: 5051 en verde.
- [x] e2e: `modo-no-cambia` completa (143), `foto-al-recabar` completa cuatro veces (68) y modo, prioritarios, Pendientes, pase, completar, en vivo, entrega e imágenes del operado (113), sin fallas. Después se trajeron #347 y #356 de `develop` y se repitieron 84, sin fallas.

Cada falla grave lleva sus pruebas en navegador mirando la base. Con las pruebas nuevas contra `3a6de95cc`:

- La franja de la entrega (2.º y 3.er renglón a 0, 100, 200 y 400 ms) falla en 8 de 8. En `develop` también.
- Un renglón que crece, en 4 de 4. En `develop` también. El texto de un pendiente no se edita en la app: la prueba lo cambia en la base.
- «Voy yo» sin red y luego tomado en otro aparato, en 4 de 4. En `develop` también.
- Tocar el que regresó con «Deshacer» a 0.1, 0.3 y 0.5 s, en 9 de 9. Esta era nueva del PR.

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

## Frontera y datos

- [x] Sin integración, scraping ni envío automático a PHEDS u otro sistema del IMSS.
- [x] Solo datos ficticios; ningún dato real de pacientes.
- [x] Sin secretos ni archivos `.env`.

🤖 Generated with [Claude Code](https://claude.com/claude-code)

https://claude.ai/code/session_01SFKuRTpUWrqjzvWLP2onoG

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
| Listas: Pendientes, Censo, «Sin actualizar hoy», «Lo que sigue» | El renglón que cambió de lugar con datos nuevos no recibe toques por 0.6 s |
| Pendientes en computadora e iPad (Espacio, panel) | No brincan a otro paciente; lo que no se guardó recupera el foco del teclado |
| Pendientes y pase en teléfono, al deslizar | Las altas y bajas de camas esperan a que el dedo se detenga; girar el teléfono a medio camino no regresa de tarjeta |
| «Agregar pendiente» del Censo del jefe | Se queda en su paciente; si egresó, lo dice y conserva lo escrito |
| «Qué vigilar» en la entrega | Lo escrito antes de «Siguiente» queda en su paciente. Una sugerencia tocada justo después de escribir ya no se borra. Lo escrito se guarda al cambiar de app |
| Ficha de quien ya egresó | Lo dice y ninguna acción actúa; sí se puede leer, plegar y copiar |
| «¿Para cuándo?» y «Diagnóstico» abiertas al egresar | Lo dicen, no guardan y conservan lo escrito |
| Pase | El egresado no cuenta en «N de N vistos» y su tarjeta dice «Egresó» |
| Cerrar el modal de imprimir (censo, una o todas las solicitudes) | Cerrar cancela; lo que llega tarde no se imprime ni marca nada |

**Fuera de este PR**

- **Límite conocido:** en «Qué vigilar», si se recarga o se cierra la pestaña a menos de 0.7 s de teclear, lo último escrito se pierde: el navegador corta el envío. Arreglarlo pide una ruta propia que sobreviva al cierre (`keepalive`); las acciones de Next no lo permiten.
- En el pase, si «Visto» falla, la vista sigue en el paciente siguiente y el aviso nombra al que falló.
- Deslizar sobre el cuerpo de la tarjeta de Pendientes en teléfono no pasa de cama; encabezado, flechas y puntos sí.
- `HojaDeImpresion.tsx` y `HojaImprimirPDF.tsx` tienen, por lectura, la misma falla al cerrar. Un folio ya apartado al cerrar queda sin usar.
- **Quirófano:** no tiene la falla, por lectura.
- **`e2e/pase-en-vivo.spec.ts:630`:** la falla vieja (hoy, el caso de la 678) era de la prueba y la corrigió el #267. Aparte, el caso de la 594 mostró una causa real de la app: girar el teléfono a medio camino perdía el toque. Se corrige aquí en `useCarril.ts`.

Sin migraciones. La especificación del censo queda al día.

## Cómo se probó

Sobre el commit `fc6ca85eb`:

- [x] `npm run lint` · `npm run tipos` · formato · `npm run verificar` · `npm run build`
- [ ] `npm run pruebas` y e2e: corriendo sobre este commit. Antes de traer 320, 326, 332 y 341 y del último ajuste del modo pasaron 4702 unitarias, `pase-en-vivo`, `pase-no-cambia` y las de hojas, entrega y ficha, salvo lo de abajo.

Fallan a veces por carga, también con el código anterior: dos casos de `completar-con-circulo` («varios seguidos» y «recabar la firma»). Sin aclarar: `imagenes-del-operado:312` falló una vez.

Las pruebas nuevas de «Qué vigilar», ficha del egresado, «¿Para cuándo?», «Diagnóstico» y Espacio que no se guardó fallan con `a85e4c34d` y pasan aquí. La tabla del modo no se corrió completa contra lo anterior.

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

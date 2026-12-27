## Qué cambia

Pedido 115, segunda entrega (sigue al #317): en Censo, Pendientes, la ficha, la entrega y las hojas para imprimir, lo que se teclea, toca o guarda ya no cae en otro paciente cuando otra persona cambia el censo.

| Punto | Resultado |
| --- | --- |
| Modo pendientes en computadora (Enter, N, tecla sostenida) | Corregido: lo elegido va por paciente; si otra persona lo cierra, las teclas no actúan hasta elegir otro |
| Pendientes en iPad y tablero (Espacio) | Corregido: el panel o el foco no brincan a otro paciente |
| «Agregar pendiente» del Censo del jefe | Corregido: se queda en su paciente; si egresó, lo dice y conserva lo escrito |
| «Qué vigilar» en la entrega | Corregido: lo escrito antes de «Siguiente» se guarda en su paciente |
| Lista que se asienta | Corregido: distingue lo propio de lo que cambió otra persona |
| Deslizar en teléfono en Pendientes | Corregido: las altas y bajas de camas esperan a que el dedo se detenga |
| Ficha abierta de un paciente que egresó | Corregido: lo dice, quita sus acciones y ningún botón actúa |
| Pase: «N de N vistos» y tarjeta del egresado | Corregido: ya no cuenta al egresado y su tarjeta dice «Egresó» |
| **Cerrar el modal de imprimir** (censo, solicitud, todas las solicitudes) | Corregido: cerrar cancela; lo que llega tarde no se imprime ni marca nada |
| «No se pudo» con nota | No era: ya funcionaba antes |

**Fuera de este PR**

- Deslizar sobre el cuerpo de la tarjeta de Pendientes en teléfono no pasa de cama. Encabezado, flechas y puntos sí funcionan, así que no impide usarla.
- `src/componentes/impresion/HojaDeImpresion.tsx` y `HojaImprimirPDF.tsx` tienen, por lectura, la misma falla al cerrar. En `imprimirHojas` queda una ventana corta mientras se decodifican las imágenes.
- Si se cierra cuando el servidor ya apartó el folio, ese folio queda sin usar.
- **Quirófano:** no tiene la falla, por lectura: sus atajos en Concentrado, Mesa y Mi servicio solo manejan Escape.
- **`e2e/pase-en-vivo.spec.ts:630`: era la prueba, no la app.** La falla fue del caso «si otra persona ingresa a alguien mientras la tarjeta se desliza», que antes estaba en esa línea (hoy, la 678): la prueba acababa en «Fin», donde no hay tarjeta. Ya lo corrigió el #267, sin debilitarla; aquí no se tocó.

Sin migraciones. La especificación del censo queda al día.

## Cómo se probó

- [x] `npm run lint` (0 errores, 1 aviso ajeno) · `npm run tipos` · formato · `npm run verificar`, sobre este commit
- [x] `npm run build`, sobre este commit
- [ ] `npm run pruebas`: 2421 en verde antes de las últimas mezclas de `develop`; sobre este commit se está repitiendo
- [ ] e2e: pasaron antes de traer 302, 329 y 321 de `develop`; **falta repetirlas sobre este commit**

Pruebas nuevas: `censo-pendientes-no-cambian-de-paciente` (9), más casos en `pase-no-cambia-de-paciente`, `entrega-clinica` e `impresion-fiable`, y `elegido.test.ts`.

Comprobado que fallan con el código anterior y pasan con este: Enter, N y tecla sostenida en el modo, Espacio en el tablero, iPad, Censo del jefe, «Qué vigilar», las 3 de imprimir y las 2 de deslizar en teléfono. No se corrieron contra lo anterior las de la ficha del egresado, el aviso «Egresó», el conteo y «Dar de alta».

En `modo-pendientes` se agregó una espera de 600 ms: lo que acaba de cambiar solo no recibe toques por 0.45 s, a propósito.

No comprobado en vivo: Hoy en el piso. Por lectura, cada botón va por paciente.

## Conteo de toques (si es flujo de médico o residente)

| Flujo | Antes | Después |
| ----- | ----- | ------- |
| Completar, capturar, agregar o imprimir | Igual | Igual |
| Seguir en el modo cuando otra persona cerró lo elegido | 0 (actuaba sobre otro paciente) | 1 (elegir) |

## Lista de RLS (si crea o cambia tablas)

No aplica: sin SQL.

## Frontera y datos

- [x] Sin integración, scraping ni envío automático a PHEDS u otro sistema del IMSS.
- [x] Solo datos ficticios; ningún dato real de pacientes.
- [x] Sin secretos ni archivos `.env`.

🤖 Generated with [Claude Code](https://claude.com/claude-code)

https://claude.ai/code/session_01SFKuRTpUWrqjzvWLP2onoG

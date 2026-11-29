# f1-ingreso-pantallas: embudo de ingreso y "Completar protocolo" reales

Rama `f1-ingreso-pantallas` (desde `foundation`, con `foundation` ya fusionada después: enlace por persona, 0050). Contrato visual y de flujo: `docs/maquetas/embudos-ingreso.html` (aprobada). Solo datos ficticios.

## Qué hay

### Rutas (bajo `src/app/(personal)/censo/`)

| Ruta | Qué hace |
|---|---|
| `/censo/ingresar` | Lo abre el **+** del censo. Muestra la tarjeta "¿Por dónde llega?" (con los borradores para retomar arriba) y luego el embudo. También `?via=urgencias\|posquirurgico\|otro_servicio\|consulta_externa` (entra directo) y `?retomar=<id>`. |
| `/censo/ingresar/listo?e=<estancia>&r=<resultado>` | Aterrizaje mínimo tras confirmar. Si `/censo` ya existe (lo hace el otro escritor) va ahí con `?paciente=<estancia>`; si no, muestra el resultado: estado, motivo, médico, pendientes, alerta en línea, y "Completar protocolo" / "Ingresar otro" / "Ir al censo". |
| `/censo/[estancia]/protocolo` | "Completar protocolo" de un recién ingresado: recorre solo lo que le falta. Si no le falta nada o ingresó sin protocolo, lo dice. |

Protegidas: `"/censo"` se agregó a `RUTAS_PERSONAL` (`src/lib/acceso/canje.ts`, la guarda del proxy) y cada página llama `exigirCaptura()` (`src/lib/datos/censo/exigir-captura.ts`): personal con su enlace o el jefe con su cuenta; sin sesión de captura, a `/sin-acceso`. **Coordinación:** el otro escritor también deja `exigir-captura.ts` en foundation; al fusionar, me quedo con el suyo si la firma coincide (`{ cliente, captura }`).

### Componentes genéricos nuevos en `src/componentes/ui/` (documentados en `/muestra/embudo`)

El `Embudo` declarativo que ya existía (jefatura) no cambió de comportamiento. Lo que la maqueta tiene y él no, se agregó como **embudo guiado**, genérico:

- `EmbudoGuiado.tsx`: el cromo y la presentación. Teléfono: pantalla completa que entra de lado (resorte 1 · 0.40 s). Escritorio (≥ 1024 px): tarjeta de 520 px que se materializa (0.8 · 0.40 s) sobre el velo del 22 % con 7 px de desenfoque. "‹ Atrás" (en el primer paso cierra y guarda), ✕ (cierra y guarda), "Pregunta N de M", "Faltan K" o "Faltan K · Ir al resumen ›", barra con resorte, línea de lo ya resuelto. El paso nuevo entra de lado y el anterior (copia inerte) se corre 30 % y se apaga. `<dialog>` modal nativo (fondo inerte, foco atrapado), Escape cierra, Alt+← es Atrás, el foco va al campo o a la pregunta. Movimiento reducido: no se desliza nada.
- `EmbudoPiezas.tsx`: `OpcionEmbudo` (avance al tocar, con ícono, letra o etiqueta "Sugerido"), `GrupoOpcionesEmbudo`, `CasillaEmbudo` y `CasillasConNinguna` ("No, ninguna" en un toque + casillas + Listo), `TecladoNumerico` (teclas de 56 px, teclado físico, nota discreta; el "menor que" espera 650 ms), `CampoEmbudo` (validación en vivo) y `SegmentosCampo`, `TarjetaNota`, `BloqueRiesgo` (el único bloque rojo; ahora es el `Aviso` llamativo del sistema en rojo, sin duplicar estilos), `BotonPie` (principal, "Después", plano), `CapaProceso`, piezas del resumen (`FichaResumen`, `EstadoResumen`, `GrupoResumen`, `FilaResumen` con UNA etiqueta "Pendiente" neutra u "Obligatorio" roja, `PendientesResumen`, `AlertaEnLinea`) y `TarjetaEleccion` (la tarjeta del +).
- `embudo-flujo.ts`: motor puro (Atrás por historial, saltar lo ya resuelto, "Ir al resumen", corregir desde el resumen pasando solo por lo que el cambio vuelve necesario, posición y fracción). Con pruebas.
- `borradores.ts`: borradores con caducidad. Con pruebas.
- `Icono.tsx`: 16 íconos nuevos (ambulancia, tijeras, edificio, cámara, reloj de arena, matraz, ECG, radiografía, estetoscopio, borrar tecla, capas, actividad, pastilla, puerta, portapapeles, sello).

No toqué `TablaDatos`, `AlertaClinica` ni las páginas de jefatura.

### Específico del censo (`src/componentes/censo/ingreso/`)

- `flujo-ingreso.ts` (puro, con pruebas): pasos por vía y por lo contestado, dependencias, obligatorios, cortes de laboratorio desde `ConfigCenso` (una sola fuente; TSH 0.4 / 4.5 / 10), pendientes y estado previstos con `semaforoPrequirurgico`, `requiereProtocolo`, `protocoloSugerido`, `requiereValoraciones` del dominio (no se reescribió ninguna regla), y la traducción a `DatosIngreso` + acciones posteriores.
- `EmbudoIngreso.tsx`, `EmbudoProtocolo.tsx`, `Aterrizaje.tsx`, `Estados.tsx` (cargando y error con reintento).
- Acciones del servidor en `src/app/(personal)/censo/ingresar/acciones.ts`: `confirmarIngreso`, `guardarProtocolo`, `buscarDiagnosticos`, `buscarPorNss`. Usan solo los envoltorios de `src/lib/datos/censo/` con la sesión del usuario (nunca la clave de servicio).
- Foto de cartilla con el **lector real** (OCR local, `leerConLectorLocal`, audita el uso con `/api/cartilla/uso`). `LectorCartilla.tsx` se refactorizó para exponer `useLecturaDeCartilla` y `motivoDeCampo`, que usan la pieza original y el embudo. La foto no sale del teléfono ni se guarda. "Escribir a mano" siempre está a la vista.

### Las cuatro vías (lo que hace cada una)

- **Urgencias:** foto → revisar (el NSS dudoso se marca en ámbar con el motivo del lector) → diagnóstico (frecuentes del servicio + búsqueda CIE-10 + texto libre) → **lado obligatorio** si el CIE lo admite → cama (libres conocidas, "En espera" u otra escrita; una ocupada se rechaza) → crónicas → alergias → anticoagulante → **¿Requiere protocolo?** (Sugerido: Sí) → laboratorios en teclado (TSH solo con tiroides) → estudios → valoraciones si > 45 años o comorbilidad. Médico por rol (la línea dice quién sigue); reingreso detectado por NSS en vivo ("vuelve con su médico; el rol no avanza").
- **Posquirúrgico:** lista de cirugías realizadas en 36 h sin internamiento. Al elegir una vienen identidad, diagnóstico, lado (leído del procedimiento), antecedentes (de su última estancia) y sangrado; su **cirujano queda de tratante**. Casilla "El médico fue suplido" → "¿Quién es su médico tratante?" (sin el cirujano); queda el titular y "Operó X en suplencia". Laboratorios de control: Hb posquirúrgica si es cirugía mayor o sangró > 100 ml (Hb < 8: bloque rojo "Valorar transfusión"), laboratorio especial, salida (alta / prealta / en evolución con motivo). Nunca pregunta protocolo. "Cirugía de urgencia sin programar": "¿Quién lo operó?" y el embudo completo.
- **De otro servicio:** servicio → cama escrita o "No sé la cama" (no se inventan camas ajenas) → motivo (con motivo queda "a cargo de otro servicio" y pide actualización diaria; sin motivo, pendiente "Anotar por qué está en otro servicio") → protocolo (sin sugerencia: si no se contesta, Sí).
- **Consulta externa:** conserva a quien lo ingresa si es médico de base; "¿Para qué ingresa?"; protocolo sugerido No → entra "En evolución · manejo médico" sin pendientes de protocolo.

### Servidor: lo mínimo que faltaba (migración 0071)

`supabase/migrations/0071_censo_ingreso_lectura.sql`, **solo lecturas**, sin tablas, todas con `exigir_captura` y del propio servicio:

- `app.datos_para_ingreso()`: quién sigue en el rol (misma regla que `asignar_medico_rol`, sin moverlo; el personal no puede leer `rol_del_servicio`, que es del jefe), médicos de base, camas libres conocidas y ocupadas, cirugías realizadas sin internamiento (con paciente, diagnóstico, lado, sangrado, cirugía mayor, cirujano y antecedentes), diagnósticos frecuentes con lateralidad y la configuración.
- `app.buscar_diagnosticos_ingreso(texto)`: `buscar_diagnosticos` + `admite_lado` + cirugía mayor.
- `app.paciente_por_nss(nss, agregado)`: ¿ya internado? ¿reingreso? (de otro servicio solo dice que existe, sin datos).
- `app.lado_de_texto(t)`: "RAFI de tobillo derecho" → derecho; si es ambiguo, null.

Pruebas en `supabase/tests/071_censo_ingreso_lectura.sql` (incluye que "quién sigue" es el que de verdad asigna el rol, otro servicio no ve nada, quirófano, sin sesión y anónimo fallan) y lista blanca de `999`. `src/tipos/bd.ts` regenerado con la CLI desde mi stack.

## Estados reales

- **Cargando:** silueta del embudo (`Suspense`). **Error al abrir:** "No se pudo abrir" + Reintentar.
- **Falla de red al confirmar:** aviso "No se guardó", todo sigue capturado, se reintenta. Lo que siguió al ingreso se marca como hecho y el reintento lo salta.
- **Doble toque:** el botón se bloquea con un candado síncrono y además todo es idempotente: clave del ingreso generada al abrir (y guardada en el borrador), claves propias para la Hb y las valoraciones, pendientes únicos por tipo o texto, la salida del operado no se repite. Probado: doble toque en el reintento → una sola estancia.
- **Sesión vencida:** el proxy rechaza la acción; la pantalla lo distingue de una falla de red (pregunta con un HEAD si hay redirección) y dice "Tu sesión terminó. Lo capturado quedó guardado en este dispositivo: vuelve a abrir tu enlace y retómalo." No se guarda nada y el borrador queda (probado).
- **Borrador** (decisión, documentada en `borradores.ts`): `sessionStorage` (vive mientras la pestaña o la app sigan abiertas), uno por persona (`ingreso:<personal>`), caduca a las 12 h y se purga al leer, se borra al confirmar o descartar, como máximo 5. Guarda lo capturado, el paso y las claves. **No** guarda fotos, ni los motivos de duda del lector, ni lo que el servidor puede volver a dar (cirugías, búsquedas, reingreso). Se va guardando solo; ✕, Escape o Atrás en el primer paso cierran y en la tarjeta del + aparece "Borrador · Urgencias — nombre · faltan K" con Retomar / Descartar.
- **Accesibilidad:** `<dialog>` modal, pregunta como título que se enfoca y anuncia, posición con `aria-live`, opciones con `aria-pressed`, teclado numérico con `output` vivo y teclado físico, Escape y Alt+←. **Movimiento reducido:** sin deslizar ni sacudir (probado).

## Jerarquía visual

Un protagonista por pantalla (la pregunta y sus opciones). Lo resuelto va en una línea de 13 px. Alergia y anticoagulante: ícono rojo + texto en una línea. Fuera de rango no crítico (Hb < 10, TP > 15, plaquetas < 150 mil, TSH 4.5–10 o < 0.4): número en rojo y nota discreta. Bloque rojo solo en riesgo real (glucosa > 200, TSH > 10, Hb posquirúrgica < 8), una vez, y sigue solo. Nada late ni parpadea.

## Fricción medida (`e2e/ingreso.spec.ts`; cada prueba falla si pasa del tope)

El primer toque es el + del censo (en la prueba, la navegación a `/censo/ingresar`).

| Embudo | Camino | Toques | Escritos | Tope |
|---|---|---|---|---|
| Urgencias | +, vía, foto, "Sí, están correctos", diagnóstico frecuente, lado, Ir al resumen, Ingresar | **8** | **0** | 8 / 0 ✓ |
| Posquirúrgico | +, vía, cirugía, cama, "Pedir Hb", "Ninguno", Prealta, Ingresar | **8** | 0 | 8 ✓ |
| Posquirúrgico con suplencia | + casilla y titular | **10** | 0 | 10 ✓ |
| De otro servicio | +, vía, foto, correctos, diagnóstico, lado, Ir al resumen, Ingresar | **8** | 0 | 8 ✓ |
| Completar protocolo | abrir, "Aún no se piden", ECG/tele/VPO/VPA "Aún no", Guardar | **7** | 0 | 7 ✓ |

Además: consulta externa sin protocolo a mano (4 escritos), y en `e2e/ingreso-estados.spec.ts` borrador, red, doble toque, sesión vencida, teclado y movimiento reducido.

**Ojo con el posquirúrgico:** las 8 suponen que se conocen los antecedentes del paciente (estancia anterior en el servicio). Si no se conocen, el embudo pregunta crónicas, alergias y anticoagulante: +3 toques (11), o 8 con "Ir al resumen" (quedan como "Preguntar …" y la salida como pendiente). No subí el tope: lo dejo como decisión (ver abajo).

## Verificación (después de fusionar `foundation` con 0050 y `npm ci`)

| Paso | Resultado |
|---|---|
| `npm run lint` | 0 errores, 0 avisos |
| `npm run tipos` | ✓ |
| `npm run pruebas` | 393 en verde (nuevas: `embudo-flujo.test.ts`, `borradores.test.ts`, `flujo-ingreso.test.ts`) |
| `npm run build` | ✓ |
| `npm run verificar` | migraciones, frontera y secretos ✓ |
| `npm run e2e -- --trace off` (Supabase propio, `E2E_PUERTO=3521 SUPABASE_BD_PUERTO=54522`) | 58 pasan, 5 se omiten (las capturas, que solo corren con `CAPTURAS_INGRESO=1`). Nuevas: `ingreso.spec.ts` (6, con los topes de toques) e `ingreso-estados.spec.ts` (4). |
| `BD_LOCAL=f1_ingreso npm run bd:todo` ×2 | 27 de 27 las dos veces (nueva `071_censo_ingreso_lectura.sql`) |
| Supabase propio (`gestor-f1-ingreso`) | `db reset` con 0001–0071, semilla (`npm run supabase:semilla`, auditoría íntegra) y las 27 baterías contra él; `bd.ts` generado de ahí |

Nota: `e2e/acceso.spec.ts` lee la bitácora con psql en `SUPABASE_BD_PUERTO` (por omisión 54322); con un stack en otro puerto hay que pasar esa variable o falla sin relación con este trabajo.

## Capturas

`docs/capturas/f1-ingreso/` (JPG): `390-claro-*` (recorrido completo: vía, foto, revisar, diagnóstico, cama, protocolo, Hb baja, glucosa en riesgo, resumen, borrador, posquirúrgico con transfusión, otro servicio con cama escrita, protocolo y aterrizaje), `390-oscuro-*`, `1440-claro-*` y `1440-oscuro-*` (tarjeta centrada), y `comparacion-*` (maqueta aprobada y app lado a lado: vía, foto y resumen a 390; vía y resumen a 1440). Se regeneran con `CAPTURAS_INGRESO=1 npm run e2e -- capturas-ingreso`.

Diferencias con la maqueta, a propósito: tokens del sistema de diseño (azul y grises de `globals.css`, no los de la maqueta); sin contador de la maqueta; el estado previsto sale del semáforo real (por eso dice, p. ej., "falta tiempo de protrombina" en vez de "faltan Hb, TP…"); "Pregunta 1 de 12" cuenta los pasos reales.

## Requiere decisión (supuesto conservador aplicado)

1. **Catálogo de camas.** El servicio solo tiene `camas_censables` (un número). "Camas libres" = las que el servicio usó en 120 días y hoy nadie ocupa, más "otra cama" escrita. ¿Se quiere un catálogo de camas por servicio (lo editaría el jefe)?
2. **Médico tratante en urgencias / otro servicio.** `fn_ingresar_paciente` ignora el médico indicado en esas vías (asigna por rol), así que el renglón del resumen no se puede cambiar ahí ("el jefe puede reasignarlo"). La maqueta lo permitía. ¿Se abre el cambio manual al residente en el ingreso?
3. **Posquirúrgico sin antecedentes conocidos:** ver "Ojo" arriba. ¿Preguntarlos (11 toques) o que vengan de la solicitud de cirugía cuando exista Quirófano?
4. **Lado de la cirugía** se lee del texto del procedimiento; `cirugias` no tiene columna de lado (equipo B).
5. **Sangrado de la cirugía de urgencia sin programar:** no hay dónde guardarlo sin registro de cirugía, así que no se pregunta; la Hb posquirúrgica se ofrece siempre en ese caso.
6. **"¿Para qué ingresa?" (consulta externa)** se guarda en `tratamiento_requerido` ("Cirugía programada" / "Toma de estudios") porque `via_ingreso_detalle` solo vale para "de otro servicio" (check de 0016).
7. **Salida del posquirúrgico sin cirugía registrada:** `fn_salida_operado` exige una cirugía, así que se usa `fn_cambiar_estado` (alta → listo para alta, prealta, en evolución con motivo). "Definir salida" y "¿Pidieron laboratorio especial?" saltados quedan como pendiente "otro" con ese texto (no hay tipo propio).
8. **Deshacer el ingreso** (la maqueta tenía "Deshacer" en el aviso): no existe operación que anule un ingreso sin egresarlo; no se ofrece.
9. **Borrador en `sessionStorage`:** se pierde al cerrar la app. ¿Se prefiere `localStorage` (sobrevive al cierre, pero queda en el teléfono hasta 12 h)?
10. **Protocolo sin respuesta** vale la sugerencia (Sí en de otro servicio), como en la maqueta; el resumen dice "Sugerido; no se confirmó".
11. Los abiertos de la maqueta siguen abiertos (suplencia, cirugía mayor, motivos, cámara, Luhn).

## Notas para integrar

- Rutas que coordino con el otro escritor: `/censo/ingresar`, `/censo/ingresar/listo`, `/censo/[estancia]/protocolo` (el segmento dinámico se llama `[estancia]`; si su ficha usa otro nombre en el mismo nivel, Next falla al compilar). El aterrizaje redirige a `/censo?paciente=<id>` (abre su ficha).
- Supabase propio para e2e: proyecto `gestor-f1-ingreso`, puertos 54521/54522/54520, carpeta propia del scratchpad (`sb-ingreso/`). Se detiene por nombre de proyecto al terminar.

## Último merge con `foundation` (censo, Hoy en el piso, 0070)

- **Numeración:** `BASE_REF=foundation npm run verificar` no se quejó, pero para que `db push` no rechace una migración anterior a 0070 la renumeré: `0071_censo_ingreso_lectura.sql` y su prueba `071_censo_ingreso_lectura.sql` (referencias al día).
- **`exigir-captura.ts`:** me quedé con el de foundation (misma firma `{ cliente, captura }`); el mío desapareció.
- **Rutas:** el segmento dinámico de foundation también es `[estancia]`; la ruta fija `protocolo` gana sobre `[estancia]/[embudo]` ("Próximamente"). El botón Ingresar de la navegación y del censo abre `/censo/ingresar`; el "siguiente paso · Completar protocolo" de la ficha abre mi embudo (probado en `e2e/ingreso.spec.ts`, que ahora parte del censo, y en `e2e/censo-pantallas.spec.ts`, que esperaba "Próximamente" y ahora espera el embudo). Tras ingresar o guardar el protocolo se llega a `/censo?paciente=<id>`, que abre su ficha.
- **Íconos:** foundation trajo los suyos con el mismo nombre (ambulancia, edificio, tijeras, matraz, radiografía, estetoscopio): quedan los suyos; agregué solo los que faltaban.
- **999** con todas las listas (0070 y 0071). `bd.ts` regenerado con la CLI desde mi stack.
- **Verificación tras el merge:** lint 0 errores; tipos ✓; pruebas 399; `BASE_REF=foundation npm run verificar` ✓; build ✓; `bd:todo` ×2 28/28; Supabase propio: reset 0001–0071, semilla y 28/28; e2e 62 pasan y 5 se omiten (capturas). Capturas regeneradas.
- Las pruebas e2e entran con el enlace personal y ahora aterrizan en `/hoy` (antes `/inicio`).

# f1-ingreso-2: decisiones de la ronda nocturna en los embudos de ingreso y protocolo

Rama `f1-ingreso-2` (desde `foundation`, con el servidor 0072–0075 de `f1-censo-ronda2`). Fuente: `docs/decisiones/2026-11-29-ronda-nocturna.md` y `docs/estado/reportes/f1-censo-ronda2.md`. Alcance: `EmbudoGuiado` y sus piezas, el embudo de ingreso y "Completar protocolo". **Sin SQL nuevo** (no se tocó `supabase/`). Solo datos ficticios.

## Qué cambió

### 1. VPO / VPA con comentario que no bloquea

- "Condicionada" se muestra como **"Apto con recomendación"** (`ETIQUETA_RESULTADO_VALORACION` del dominio; el valor en la base no cambia).
- Tras elegir el resultado aparece un paso de comentario (`ComentarioValoracion.tsx`, en ingreso y en protocolo):
  - **Apto** → "¿Alguna recomendación?": opción **"Ninguna"** (un toque), sugerencias (`RECOMENDACIONES_VALORACION`) y texto libre.
  - **Apto con recomendación** → la misma pregunta, sin "Ninguna".
  - **No apto** → "¿Por qué no fue apto?": campo "Motivo del no apto" enfocado, en tono de aviso, con sugerencias (`MOTIVOS_NO_APTO`: "TSH elevada: control tiroideo antes de cirugía", glucosa, cardiopatía, Hb baja). El botón dice **"Seguir sin motivo"** si está vacío; el resumen muestra "Sin motivo" con la etiqueta Pendiente y, al tocar la fila, vuelve directo al motivo.
- La nota se guarda en `valoraciones.nota` (`registrar_valoracion`, ya existente).
- **Fricción:** un apto sin recomendación cuesta **exactamente 1 toque extra** ("Ninguna"). Los topes e2e **no cambian** (urgencias 8 / 0 con foto, posqx 8, suplencia 10, otro servicio 8, protocolo 7): los caminos medidos no pasan por valoraciones (pacientes ≤ 45 años sin comorbilidad, o "Ir al resumen", o protocolo sin valoración). El toque extra se prueba aparte en `e2e/ingreso-ronda2.spec.ts`.

### 2. Camas del catálogo

`datos_para_ingreso()` ya devuelve `camas_catalogo` y las `camas_libres` del catálogo. Si el servicio tiene catálogo, la rejilla ofrece sus camas libres ("Camas libres del piso ahora mismo.") y escribir una cama fuera del catálogo avisa "No está en el catálogo…"; "En espera de cama" y la cama escrita se conservan. Sin catálogo, igual que antes.

### 3. Médico tratante según `tratante_modo`

Regla pura en `flujo-ingreso.ts` (`tratanteMostrado`, `textoFuente`) sobre `tratanteAlIngresar` del dominio:

| Modo | Urgencias / otro servicio | Línea del resumen |
|---|---|---|
| `quien_ingresa` | médico de base que ingresa → él; residente → rol | "lo ingresa" / "por rol" |
| `rol_al_asignar_cama` | temporal | "temporal: quien ingresa · se asigna al darle cama" |

Posquirúrgico (cirujano / suplencia) y consulta externa no cambian; el reingreso sigue ganando. **El personal no puede reasignar** (la fila de médico no es editable para él); **el jefe sí**: si elige otro médico, tras crear la estancia se llama a `fn_reasignar_medico_tratante` (acción `reasignar`, idempotente como las demás acciones posteriores).

### 4. Anular ingreso

- Tras confirmar, el aterrizaje muestra un aviso "<nombre> ingresado. En unos segundos vas al censo." con **"Deshacer"** y a los 6 s va a `/censo?paciente=…` (tocar la pantalla pausa el paso). Deshacer llama a `fn_anular_ingreso` (acción `anularIngresoAccion`), **sin diálogo**, y vuelve a `/censo/ingresar?retomar=<borrador>` con todo lo capturado y **claves nuevas** (repetir la clave anulada devolvería el registro anulado). Probado: anula, reingresa y queda una sola estancia activa.
- Para eso el borrador ya no se borra al confirmar: queda oculto y marcado `confirmado` durante el plazo (15 min) — `borrador-ingreso.ts`.
- **Ficha:** "Anular ingreso · quedan N minutos" quedó como pieza lista, `src/componentes/censo/ingreso/AnularIngreso.tsx` (`<AnularIngreso estanciaId anulableHasta alAnular />`, se oculta al vencer el plazo, tiempo en palabras con `tiempoRestanteEnPalabras`). **No la monté en la ficha** porque la ficha estaba fuera de mi alcance en este lote; montarla es una línea para quien la tenga.

### 5. Gravedad

Sin impedimentos: el resumen tiene la fila "Grave No/Sí". Si se marca grave, pide "¿Por qué está grave?" con sugerencias (`MOTIVOS_GRAVE` del dominio) y "Continuar" no avanza sin motivo. Se guarda en `grave` / `grave_motivo` al ingresar.

### 6. EmbudoGuiado reutilizable para los embudos de salida

Piezas nuevas genéricas, documentadas en `/muestra/embudo` (sin construir esos embudos):

- `EmbudoGuiado` acepta `icono` para la **portada de sección** (entrega de guardia), con `ListaPortada` (renglones de la sección o el "vacío").
- `TarjetaLectura`: **tarjeta de lectura** en voz alta (cama, nombre, detalle, alertas, párrafos).
- `SugerenciasTexto`: chips que llenan o completan un campo de texto (aria-pressed).
- `CapaProceso` con `fraccion` (porcentaje y barra).

### Además, de las decisiones

- **"Configurando el lector"** con porcentaje animado la primera vez que se descarga el lector (`useLecturaDeCartilla` expone `fraccion`).

## Arreglos de paso en el motor y el cromo

- `embudo-flujo.ts`: al corregir desde el resumen un paso que estaba oculto (p. ej. "Grave"), el motor buscaba las dependencias solo después del paso actual y regresaba al resumen sin pedir el motivo. Ahora las busca desde el inicio. Con prueba.
- `EmbudoGuiado`: con `cacheComponents`, Next deja la ruta anterior oculta en `<Activity>`; el `<dialog>` modal seguía abierto ahí y volvía inerte la página nueva (el "Deshacer" no recibía el toque). Ahora el diálogo se cierra en la limpieza del efecto.
- `Aterrizaje` y `EmbudoIngreso` llevan `key` por estancia / vía / retomar para no reutilizar el estado de una instancia oculta.

## Capturas (`docs/capturas/f1-ingreso-2/`)

390 claro y oscuro, 1440 claro: `01-cama-catalogo`, `02-grave-motivo`, `03-resumen-tratante-y-grave`, `04-aviso-deshacer`; solo 390: `05-vpo-recomendacion`, `06-vpa-no-apto-motivo`, `07-protocolo-sin-motivo`. Las genera `e2e/capturas-ingreso-2.spec.ts` con `CAPTURAS_INGRESO=1`.

## Verificación

- `npm run lint`, `npm run tipos`: limpios. `npm run pruebas`: 410 pasan (nuevas en `flujo-ingreso.test.ts` y `embudo-flujo.test.ts`).
- `BASE_REF=foundation npm run verificar`: migraciones en orden, frontera y secretos limpios.
- `npm run build`: correcto.
- e2e completo con un trabajador (sin build en paralelo), Supabase propio con 0001–0075: **62 pasan, 8 omitidas** (las de capturas, que solo corren con su variable), 7.3 min. Nuevo `e2e/ingreso-ronda2.spec.ts` (Deshacer, grave, camas del catálogo, valoraciones).
- Sin SQL tocado: `bd:todo` no aplica.

## Al fusionar

`foundation` avanzó mientras tanto (dd32034, f1-lector-paddle) con su propia pantalla "Configurando el lector" (`BarraProgreso`, cambios en `LectorCartilla.tsx`, `EmbudoIngreso.tsx` y `EmbudoPiezas.tsx`). Esta rama no la fusionó; al integrar hay que quedarse con la de foundation (la mía era un porcentaje simulado en `CapaProceso`). La rama `f1-salidas`, que sale de esta, ya trae esa fusión resuelta.

## Requiere decisión

- Montar `AnularIngreso` en la ficha del recién ingresado (quien sea dueño de la ficha).
- El aviso con Deshacer dura 6 s antes de ir al censo; pasado eso, anular queda en la ficha durante los 15 min. ¿6 s está bien?
- Las listas de sugerencias (recomendaciones y motivos de no apto) son fijas en el código; si deben venir del servicio, hace falta configuración en el servidor.

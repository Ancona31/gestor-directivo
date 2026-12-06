# z1 · Agregar pendiente, ordenado

Rama local `z1-agregar-pendiente-ordenado`, sale de `origin/foundation` (137de3a). Sin push ni PR.
Sin SQL. Datos ficticios. Nada de PHEDS ni de otros sistemas del IMSS.

**Referencias:** origen `docs/especificacion/origen/agregar-pendiente-ordenado.md`, maqueta
`origen/maquetas/agregar-pendiente-lista-de-ajustes.html`, especificación final
`docs/especificacion/agregar-pendiente.md`.

## Qué se hizo

1. **Interruptor compartido** (`src/componentes/ui/Interruptor.tsx`). El riel, las marcas I/O y la
   perilla ahora son `span`; el `input` (role="switch") va encima, invisible, con ancho y alto
   explícitos (65 × 45 px, que es también el área táctil de 44 px). Antes el `input` era el riel
   (`appearance-none` + `absolute inset-0`, sin ancho ni alto) y el área táctil era un `::after`
   sobre el `input`. Nuevo `tono="rojo"` (para «Prioritario»).
2. **«Agregar pendiente» como lista de ajustes**, igual para jefe, médico de base y residente:
   campo «Pendiente»; «¿Qué es?» al escribir; un solo grupo con «Para», «Prioritario» y «Se
   repite» (con «Cada cuánto», «Hasta cuándo» y «Foto en cada vuelta»); los 8 rápidos en rejilla
   de dos columnas; «Agregar» y «Cancelar». Solo un renglón abierto a la vez. Las vistas de
   «Valoración o interconsulta» y «Donadores» llevan el mismo grupo debajo.
   - Piezas nuevas en `src/app/(personal)/_piso/AjustesDelPendiente.tsx` (`GrupoAjustes`,
     `RenglonElegir`, `ListaDeOpciones`, `RenglonInterruptor`, `useRenglonAbierto`).
   - `RenglonPara` (PedirPendiente.tsx), `RenglonPrioritario` (PedirDelJefe.tsx; sustituye a
     `OpcionesDelJefe`), `RenglonesSeRepite` + `PieSeRepite` (Series.tsx; sustituyen a
     `OpcionesSeRepite`), `CategoriaDelEscrito` en renglón (PedidoConPreguntas.tsx).
   - La hoja del prioritario del jefe (`MarcarPrioritario.tsx`, crear y marcar) usa el mismo orden.
   - No cambié la hoja «Asignar» de un pendiente existente (`CicloPendiente.tsx`, sigue con
     `ParaResidente` en pastillas): no agrega pendientes y es otro flujo.
3. **Rápidos de 11 a 8** (`PENDIENTES_RAPIDOS`): fuera hoja quirúrgica, consentimiento y Hb
   posquirúrgica. `RAPIDOS_A_LA_VISTA` y el botón «Más» se quitaron. Los tipos siguen; «Programar
   cirugía» sigue dando hoja quirúrgica + consentimiento + material + transfusión (sin tocar
   `formatos.ts`, la prueba lo comprueba).
   - **Hb posquirúrgica a mano**: dentro de «¿Qué es?», con sangría bajo «Laboratorio». Se guarda
     como `{ tipo: "hb_posquirurgica" }` (el camino del rápido de antes, en todos los caminos: jefe,
     médico de base, residente y «Se repite»), así la captura la marca posquirúrgica y cierra el
     pendiente (0593). Se ofrece con las mismas reglas que tenía de rápido: no si ya hay una abierta
     y no con «Foto en cada vuelta». «Laboratorios» sigue de un toque.

Lógica pura en `src/lib/dominio/censo/agregar-pendiente.ts` (`rapidosDisponibles`,
`hbManualDisponible`, `residentesDeLaLista`), con pruebas.

## Decisiones del escritor

- **Dónde va la Hb**: en «¿Qué es?» y no junto a la rejilla. Ángel dijo «se podría agrupar dentro
  de laboratorios» y quitarla de los rápidos; una entrada junto a la rejilla sería un noveno rápido
  con otro nombre. En la lista de categorías es una opción más bajo Laboratorio: no agrega toques al
  laboratorio normal (el rápido sigue de un toque y el escrito como Laboratorio también). Costo: hay
  que escribir algo antes (el renglón solo aparece con texto) y el texto escrito no se usa como
  nombre: se llama «Hb posquirúrgica», como siempre. Lo dice la ayuda.
- **Hb en la hoja del prioritario**: no se ofrece ahí (la hoja no conoce los pendientes abiertos
  del paciente). El jefe puede pedirla prioritaria desde «Agregar pendiente» con «Prioritario».
- **Textos de «Para»**: «Sin asignar» (jefe), «Nadie en especial» (médico de base, como hoy) y «A
  quien lo tome» (hoja del prioritario, como hoy). Lista corta = guardia de ahora con su marca «de
  guardia»; sin guardia configurada, los primeros seis (como hoy).
- **«Hasta cuándo»**: «Hasta el alta» cierra la lista; «Unas veces» y «Hasta una fecha» la dejan
  abierta con «¿Cuántas?» (el `Stepper` de la app, 1 a 60) o «Termina el» (fecha).
- **Quitado**: la descripción «Curación diaria, glucemia cada turno…» bajo «Se repite» (la
  maqueta no la tiene).
- **Movimiento**: la lista abierta entra con `animate-aparecer` y el chevron gira; con
  `prefers-reduced-motion` la regla global de `globals.css` los apaga.

## El interruptor en Safari de iPad

- **Causa**: no la pude reproducir. Con Playwright WebKit (el de Linux, `webkit-2359`, también con
  el perfil «iPad (gen 7)») un `input type=checkbox` con `appearance:none` y `position:absolute;
  inset:0` sí se estira a 51 × 31, igual que en Chromium. El síntoma que describe Ángel (riel
  encogido a un punto y perilla suelta) es justo el de un `input` que se queda en su tamaño propio
  (un elemento reemplazado absoluto con `width:auto` usa su tamaño intrínseco y no se estira con
  `left/right`). Eso depende del tema de controles de iOS, que el WebKit de Linux no tiene. Queda
  como **causa probable, no confirmada**.
- **Arreglo**: el dibujo ya no depende del tamaño del `input`. El riel es un `span` (`inset-0` sí
  lo estira) y el `input` lleva ancho y alto explícitos. Tampoco depende de un `::after` sobre el
  `input`. En las capturas de WebKit el interruptor se ve entero en claro y oscuro.
- **Otros controles**: busqué `appearance-none` y `type="checkbox"`/`"radio"` en `src/`. Solo el
  interruptor tenía el patrón. `Casilla` (`size-6`) y la casilla de `HoyEnElPiso` (`size-full`
  dentro de una caja de 22 px) ya tienen tamaño explícito. `ControlSegmentado` usa `sr-only`. Las
  casillas densas usan `width/height` en CSS. Ninguno cambió.

## Verificación

- `npm ci`: bien.
- `npm run lint`, `npm run tipos`, `npm run formato:verificar`: limpios.
- `BASE_REF=origin/develop npm run verificar`: en verde.
- `npm run pruebas`: 128 archivos, 1425 pruebas en verde.
- `npm run build`: en verde.
- Sin SQL: no corrí `bd:todo` ni `bd-reloj.sh`.
- E2E contra un Supabase propio (`gd-z1`, API 59621, base 59622, copia de `supabase/` en mi
  scratchpad) y la app en `E2E_PUERTO=3621`. Corrí `pendientes-con-categoria`,
  `pendientes-con-ciclo`, `ver-y-asignar`, `pendientes-recurrentes`, `pase-de-visita`,
  `prioritarios-jefe`, `censo-mis-pacientes`, `iniciar-protocolo`, `dar-de-alta` y
  `diferir-alta-donadores-protocolo`, con 3 workers:
  - 52 pasaron, 2 se saltaron y 2 fallaron.
  - `dar-de-alta.spec.ts:184` falló con «Element is not attached to the DOM» en el botón «Dar de
    alta» del pase, que no se tocó.
  - `pase-de-visita.spec.ts:323` falló porque Escape no regresó a `/hoy`.
  - Repetí las dos solas, dos veces cada una. `pase-de-visita:323` pasó las dos. `dar-de-alta:184`
    pasó una y falló otra con el mismo error. Las tomo por inestables y ajenas al diálogo.
  - Después agregué la prueba de la Hb manual; `pendientes-con-categoria` completa: 5 de 5.
- E2E ajustadas al diseño nuevo: `pendientes-con-categoria` (más la prueba nueva de la Hb manual),
  `pendientes-con-ciclo`, `ver-y-asignar`, `pendientes-recurrentes`, `prioritarios-jefe`,
  `censo-mis-pacientes` y `capturas-censo-mis-pacientes` (esta última solo corre con su bandera).
  Los cambios:
  - «Para» y «¿Qué es?» se abren antes de elegir.
  - «Prioritario» y «Foto en cada vuelta» son interruptores nativos: `toBeChecked`.
  - `data-frecuencia` usa `aria-checked`.
  - Sin `data-mas-rapidos`.
- Capturas: `e2e/capturas-z1-agregar-pendiente.spec.ts`, que solo corre con `CAPTURAS_Z1=1`. Cubre
  jefe, médico de base y residente; iPad (820) y 375 px; claro y oscuro; Chromium y WebKit, en 4
  momentos (96 fotos). Las fotos quedaron fuera del repo.

## Preguntas abiertas para Ángel

1. Para pedir la Hb posquirúrgica a mano hay que escribir algo antes de que aparezca «¿Qué es?» →
   «Hb posquirúrgica». ¿Le sirve así, o la quiere también sin escribir (por ejemplo, una opción
   dentro del rápido «Laboratorios», que entonces dejaría de ser de un toque)?
2. ¿La hoja «Agregar pendiente prioritario» también debe ofrecer la Hb posquirúrgica?
3. ¿La hoja «Asignar» de un pendiente que ya existe también debe pasar a lista de ajustes?
4. «Transfundir» y «Donadores» comparten el icono de gota (su grupo es «sangre»). ¿Los
   distinguimos?

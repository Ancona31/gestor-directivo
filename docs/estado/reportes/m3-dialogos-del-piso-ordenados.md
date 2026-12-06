# m3 · Diálogos chicos del piso, ordenados

Rama local `m3-dialogos-del-piso-ordenados`, sale de `origin/foundation` (97077e7). Sin push ni PR.
Sin SQL. Datos ficticios. Nada de PHEDS ni de otros sistemas del IMSS.

**Referencias:** origen `docs/especificacion/origen/modales-ordenados.md` y
`agregar-pendiente-ordenado.md`; maqueta `origen/maquetas/modales/antes-y-despues.html` (secciones
6–13) e `inventario.json`; especificación final `docs/especificacion/dialogos-del-piso.md`.

## Qué se hizo

Los 9 diálogos pasan al lenguaje de «Agregar pendiente» (grupos de renglones, valor a la derecha,
listas con palomita en el sitio, interruptores, rejilla de casillas iguales, segmentado de una
línea). Detalle de cada uno en la especificación.

| # | Diálogo | Archivo |
|---|---|---|
| 6 | Marcar como prioritario (y Agregar pendiente prioritario) | `_piso/MarcarPrioritario.tsx` |
| 7 | Asignar pendiente | `_piso/CicloPendiente.tsx` (`HojaAsignar`) + `_piso/contexto.tsx` |
| 8 | ¿Quedó hecho? | `_piso/CicloPendiente.tsx` (`HojaOtro`) + `_piso/frases-del-cierre.ts` |
| 9 | Cierre de transfusión | `_piso/CicloPendiente.tsx` (`HojaCierre`) |
| 10 | Cierre de valoración VPO/VPA | `_piso/CicloPendiente.tsx` (`HojaCierre`) |
| 11 | Cambiar serie | `_piso/Series.tsx` (`CambiarSerie`) |
| 12 | No se pudo (prioritario) | `_piso/Prioritarios.tsx` (`HojaNoSePudo`) |
| 13 | Modo pendientes «No ahora» | `pendientes/ModoPendientes.tsx` (`HojaNoAhora`) |
| 17 | Corregir laboratorio | `_piso/LabsPersonalizados.tsx` |

Piezas nuevas o extendidas en `_piso/AjustesDelPendiente.tsx`: `useRenglonAbierto(abierto,
inicial)`, `ListaDeOpciones` (`aRas`, `modo="boton"`), `RenglonCampo`, `RenglonArea`,
`RenglonAccion`, `RenglonSegmentos`, `RejillaDeCasillas`, `TituloDeGrupo`. Se quitaron piezas que
quedaron sin uso: `ParaResidente` (PedirPendiente.tsx), `Grupo`/`Chip` (CicloPendiente.tsx),
`Pastilla` (Series.tsx) y la hoja `HojaPrioritario` que montaba `contexto.tsx` solo para el botón
«Marcar prioritario» de Asignar. No toqué `formatos/HojaSolicitud.tsx`, `ModalImprimir.tsx` ni
`src/componentes/ui/index.ts`.

## Defectos arreglados

1. **«Agregar pendiente prioritario» borraba lo escrito** antes de que llegara la lista de
   residentes (la hoja se limpiaba al llegar la respuesta). Ahora se limpia al abrirse.
   Reproducido con la prueba nueva (retrasa las acciones del servidor y escribe antes): con el
   código de `foundation` falla con `Expected: "Interconsulta a Cardiología" / Received: ""`; con
   el arreglo pasa.
2. **«¿Quedó hecho?»: «No fue posible: …» se desmarcaba** al escribir la nota. Ahora sigue marcada
   mientras la nota empiece con la frase. De paso, tocarla otra vez ya no borra el porqué escrito
   (solo enfoca la nota). Prueba de unidad y e2e.

## Decisiones del escritor

- **«Prioritario» en Asignar**: interruptor rojo en el grupo, solo para el jefe y si el pendiente no
  es prioritario (la misma condición del botón de antes). Encendido salen su ayuda y «Nota
  (opcional)», y el botón relleno pasa a «Marcar prioritario», que hace lo mismo que la hoja de
  antes (`marcarPrioritarioAccion` con nota, para y su clave; mismo aviso; «ya lo cerró otra
  persona» igual). Antes: botón → segunda hoja → confirmar (2 toques). Ahora: interruptor →
  confirmar (2 toques). Apagado, «Asignar» queda igual.
- **Renglones que empiezan abiertos**: «Para» en Asignar y «Cada cuánto» en Cambiar serie. Las
  pastillas eran de un toque; con el renglón cerrado serían dos. Empezar abierto conserva el toque
  único y sigue el lenguaje (lista en el sitio, se cierra al elegir). En «Marcar como prioritario»
  «Para» sigue cerrado, como lo dejó z1.
- **Foto de «¿Quedó hecho?»**: «Foto como evidencia · Sin foto / Guardando… / Guardada» y, con
  serie que pide foto, «Foto de hoy · Tomarla». Sustituye los textos de la pastilla («Agregar
  foto como evidencia», «Tomar la foto de hoy», «Foto guardada»), como pide la maqueta.
- **Botones de Asignar**: «Asignar», «Cancelar» y «Completarlo yo» (plano), como la maqueta; antes
  el jefe no tenía «Cancelar» (cerraba con la X).
- **Cambiar serie**: la ayuda junta «aplica desde la siguiente vuelta» (antes en el título de las
  pastillas) con la de la pausa en un solo párrafo bajo el grupo. «En pausa» se mueve en el acto y
  regresa si la base dice que no.
- **Títulos de grupo visibles** donde la maqueta los pone («¿Por qué?» en No se pudo; antes solo
  `aria-label`; «No se pudo, porque…» ya existía).
- **Paquetes de la transfusión**: segmentado de botones (`aria-pressed`) y no `ControlSegmentado`,
  porque la respuesta es opcional y otro toque la suelta (como antes).

## Atributos y pruebas e2e

- Se conservan `data-hoja-asignar`, `data-asignar`, `data-completar-yo`, `data-hoja-otro`,
  `data-cerrar-otro`, `data-foto-evidencia`, `data-pide-foto`, `data-hoja-cierre`,
  `data-cerrar-ciclo`, `data-recomendaciones-texto`, `data-cambiar-serie`, `data-cambiar-frecuencia`,
  `data-terminar-serie`, `data-hoja-no-ahora`, `data-mas-tarde`, `data-seguir`, `data-renglon`,
  `data-opciones-pendiente`. `data-hoja-marcar-prioritario` pasa del botón al interruptor;
  `data-pausar-serie` va en el interruptor «En pausa» (ya no hay `data-reanudar-serie`). Nuevos:
  `data-foto-guardada`, `data-marca-prioritario`, `data-sugerencias-lab`, `data-renglon-campo`,
  `data-hoja-no-se-pudo`.
- Ajustadas: `pendientes-con-ciclo.spec.ts` (el renglón de la foto; «Prioritario» como interruptor)
  y `pendientes-recurrentes.spec.ts` (foto «Guardada»).
- Nueva: `e2e/dialogos-del-piso.spec.ts` (los dos defectos y el interruptor de Asignar; con
  `CAPTURAS_M3=1` deja las capturas).

## Verificación

- `npm ci`, `npm run tipos`, `npm run lint`, `npm run formato:verificar`: limpios.
- `npm run pruebas`: 129 archivos, 1428 pruebas, todas pasan (incluye `frases-del-cierre.test.ts`).
- `npm run build`: compila.
- e2e afectadas contra base propia aislada (`gd_m3`, puertos propios, 3 workers): 22 archivos
  (dialogos-del-piso, prioritarios-jefe, prioritarios-al-egreso, pendientes-con-ciclo,
  ver-y-asignar, cerrar-al-recabar, pendientes-recurrentes, modo-pendientes, censo-adjuntos,
  campos-fecha-hora, pendientes-de-hoy, pendientes-con-categoria, antiguedad-alerta,
  historial-pendientes, recorte-fotos, valoracion-viva, preanestesica-para-todos, pase-en-vivo,
  pase-de-visita, censo-mis-pacientes, aviso-de-asignados, ingreso-ronda2): **118 pasan, 0
  fallan, 10 omitidas** (las 10 son suites de capturas que solo corren con su variable).
- Capturas (`CAPTURAS_M3=1`): 44 imágenes, iPad 820×1180 y 375×812, claro y oscuro, sin desborde
  horizontal (la suite lo comprueba). Revisadas una por una.
- No verificado: iPad real ni WebKit (solo Chromium); los flujos «Terminar serie» y «En pausa» no
  tienen e2e (sí captura); la suite e2e completa no se corrió, solo las afectadas. Detalle visual
  menor: el anillo de foco de `RenglonCampo` se recorta en las esquinas redondeadas del grupo.

## Dudas para el dueño

1. En Asignar con «Prioritario» encendido, el «Para» que se manda es el que se ve, y al abrir es
   quien ya lo tiene. La hoja de antes empezaba en «A quien lo tome». ¿Está bien así?
2. «Terminar serie» sigue sin confirmación (no la tenía). Ahora es un renglón rojo aparte; ¿la
   quiere con «¿Terminar la serie?»?
3. Valoración: «Apto» guarda en el toque y las otras dos solo eligen (la maqueta lo dibuja como
   lista uniforme). Se conservó; ¿lo dejamos así?
4. «Para» y «Cada cuánto» empiezan abiertos para no sumar un toque. ¿Le gusta así o los prefiere
   cerrados como en la maqueta?

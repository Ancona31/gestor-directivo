# Diálogos chicos del piso (ordenados)

Origen: `origen/modales-ordenados.md` (Ángel, 5–6 dic 2026; maqueta aprobada:
`origen/maquetas/modales/antes-y-despues.html`, secciones 6 a 13, más «Corregir laboratorio»).
Construido en la rama `m3-dialogos-del-piso-ordenados`. **Solo se ordenó**: ninguna función, opción,
regla ni texto de ayuda se agregó o quitó, salvo los dos defectos que el origen manda arreglar.

El lenguaje es el de «Agregar pendiente» (`agregar-pendiente.md`): grupos de renglones en tarjeta
(`GrupoAjustes`), renglones con su valor a la derecha que abren su lista en el sitio, sí/no con
interruptor, listas con palomita y opciones de un toque en rejilla de casillas iguales o en control
segmentado. Las piezas viven en `src/app/(personal)/_piso/AjustesDelPendiente.tsx`.

## Piezas nuevas (AjustesDelPendiente.tsx)

- `useRenglonAbierto(abierto, inicial)`: ahora acepta el renglón que empieza abierto. Se usa donde la
  hoja existe para elegir eso («Para» en Asignar, «Cada cuánto» en Cambiar serie), para que elegir
  siga siendo de un toque como con las pastillas.
- `ListaDeOpciones` con `aRas` (lista sola en su grupo, sin sangría) y `modo="boton"` (cada opción
  es una acción de un toque que se ve marcada, `aria-pressed`).
- `RenglonCampo` y `RenglonArea`: un campo como renglón del grupo (etiqueta chica arriba, texto
  debajo; con foco, el renglón se marca por dentro).
- `RenglonAccion`: renglón de un toque con su valor o estado a la derecha; `tono="rojo"`.
- `RenglonSegmentos`: opciones cortas en una línea, como segmentado, que se pueden soltar.
- `RejillaDeCasillas`: uno de N en dos columnas de casillas del mismo alto.
- `TituloDeGrupo`: el título encima de un grupo.

## Cada diálogo

6. **Marcar como prioritario** (`MarcarPrioritario.tsx`, también «Agregar pendiente prioritario»):
   un grupo con «Para · A quien lo tome» (se abre en el sitio) y la nota como último renglón (al
   crear, entre ellos van los renglones de «Se repite»).
7. **Asignar** (`CicloPendiente.tsx`, `HojaAsignar`): un grupo con «Para» (abierto al entrar: elegir
   es un toque) y, para el jefe si el pendiente no es prioritario, el interruptor rojo
   «Prioritario». Botones: «Asignar» (relleno), «Cancelar» y, para el jefe, «Completarlo yo» (plano).
   - **Cómo se combina «Prioritario» con «Asignar»** (decisión del escritor): antes el botón «Marcar
     prioritario» cerraba la hoja y abría «Marcar como prioritario» (Para + Nota + «Marcar
     prioritario»). Ahora, al encender el interruptor, en la misma hoja salen su ayuda («A la
     brevedad: se avisa a todos y se realerta cada hora») y «Nota (opcional)», y el botón relleno
     dice «Marcar prioritario». Guardar hace lo mismo que la otra hoja
     (`marcarPrioritarioAccion` con nota, para y su clave de idempotencia; mismo aviso). Son dos
     toques, como antes (botón + confirmar). Apagado, todo es como antes. El «Para» que se ve es el
     que se manda (al abrir, quien ya lo tiene; la otra hoja empezaba en «A quien lo tome»).
8. **¿Quedó hecho?** (`HojaOtro`): las tres frases como lista con palomita (de un toque, como
   antes). Debajo, un grupo con «Nota del resultado (opcional)» y el renglón de la foto, que dice su
   estado: «Foto como evidencia · Sin foto / Guardando… / Guardada» («Foto de hoy · Tomarla» cuando
   la serie pide foto). La ayuda sigue debajo.
9. **Cierre de transfusión** (`HojaCierre`): «¿Cuántos paquetes? (opcional)» en una línea
   segmentada (1–4; otro toque la suelta) y la nota, en un grupo.
10. **Cierre de valoración (VPO/VPA)** (`HojaCierre`): la pregunta como título del grupo; los tres
    resultados como lista con palomita y, debajo en el mismo grupo, «¿Qué recomendaciones dejó?» o
    «Motivo (opcional)». **Sin cambio de comportamiento**: «Apto» guarda en ese toque (con
    «Deshacer»), «Apto con recomendaciones» pide el texto, «No apto» abre su embudo cuando la
    valoración está viva.
11. **Cambiar serie** (`Series.tsx`, `CambiarSerie`): un grupo con «Cada cuánto · Diario» (abierto
    al entrar; elegir otra guarda en ese toque, como las pastillas) y el interruptor «En pausa»
    (encender = Pausar, apagar = Reanudar; guarda en ese toque). Debajo, la ayuda. Aparte, en su
    propio grupo, «Terminar serie» en rojo. Hoy no tenía confirmación y sigue sin ella.
12. **No se pudo (prioritario)** (`Prioritarios.tsx`): «¿Por qué?» como título del grupo; los cinco
    motivos en lista con palomita y la nota en el mismo grupo.
13. **Modo pendientes «No ahora»** (`ModoPendientes.tsx`): «Más tarde» es un renglón de un toque en
    su grupo; «No se pudo, porque…» es un grupo con los siete motivos en rejilla de casillas iguales
    (un toque) y, con «Otro», «¿Qué pasó?» debajo. Los atajos de teclado del modo no cambian (la
    hoja no tenía atajos propios).
17. **Corregir laboratorio** (`LabsPersonalizados.tsx`): las sugerencias «Usados en el servicio»
    son una lista de renglones bajo el campo: nombre a la izquierda y su unidad a la derecha (hasta
    seis, como antes).

## Defectos arreglados

- **«Agregar pendiente prioritario» borraba lo escrito** si se escribía antes de que llegara la
  lista de residentes: la hoja se limpiaba al llegar la respuesta. Ahora se limpia al abrirse y la
  respuesta solo trae la lista. Prueba: `e2e/dialogos-del-piso.spec.ts` (retrasa las acciones del
  servidor y escribe antes; con el código anterior falla con el campo vacío).
- **«¿Quedó hecho?»: «No fue posible: …» se desmarcaba** al escribir el porqué. Ahora sigue marcada
  mientras la nota empiece con la frase, y tocarla otra vez ya no borra lo escrito (solo enfoca la
  nota). Pruebas: `frases-del-cierre.test.ts` y `e2e/dialogos-del-piso.spec.ts`.

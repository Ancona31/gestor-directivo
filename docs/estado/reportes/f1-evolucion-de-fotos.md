# f1 · Evolución de fotos

**Rama:** `f1-evolucion-de-fotos`, sobre `foundation` (38c702f), con `r1-fondo-protocolo-anular-posquirurgico`
y `u1-foto-curacion-y-lab-especial` fusionadas (u1 hasta 6a5f5f5).
**Origen:** `docs/especificacion/origen/evolucion-de-fotos.md` (Ángel, 6 dic) y la maqueta aprobada
`docs/especificacion/origen/maquetas/evolucion-de-fotos.html`.

## Lo que se ve

- **Ficha.** Bajo la vuelta abierta de una serie con foto: «📷 4 fotos · falta la de hoy · Ver
  evolución». Un toque abre la evolución. Sin miniaturas (la ficha no abre fotos al abrirse).
  «Se repite» abre la misma evolución desde la cámara de cada vuelta.
- **Otros pendientes completados.** La serie con foto es un solo renglón: «Curación · diaria», «3 de
  4 días con foto · última ayer 09:16», las tres últimas miniaturas y «+1». Va en el día de su
  último cierre y, si se cerró algo desde el pase, una vez en «Desde el último pase» (t1). El
  contador de la ficha cuenta la serie como uno.
- **Evolución** (hoja): «Diario · desde 2 dic · 3 de 4 días con foto», la tira «Día N · fecha» con
  los huecos («Sin foto» en naranja; «Falta» en azul para la vuelta de hoy), lo elegido con
  hora, quién y nota (o por qué no hay foto), «Comparar dos» y «Ver en grande».
- **En grande** (pantalla negra completa): la foto sigue al dedo 1:1, resiste en los extremos, al
  soltar proyecta la inercia y un resorte termina el viaje con la velocidad del dedo; se puede
  retomar a medio camino. Flechas en pantalla y ← → del teclado. Con «Reducir movimiento» la foto
  nueva se funde en su lugar. Puntos de posición con los huecos punteados. Descargar/compartir
  con el aviso de privacidad y anular (jefe) como antes.
- **Comparar:** dos lado a lado, por omisión la primera contra la última; un selector por lado.
- **Cualquier pendiente con foto** (ECG, Rx, estudio, valoraciones, «otro», curación suelta de
  u1): su detalle trae la foto en grande, la tira si hay varias, «Comparar dos» y el mismo visor;
  la lista «Fotos» del detalle abre el visor en esa foto. «Fotos de valoraciones y estudios» abre
  la más reciente en el mismo visor. El visor de documentos (PDF de varias hojas, «Estudios y
  documentos») sigue igual; una foto de varias hojas ofrece «Ver las N hojas».
- **Espacio del internamiento** (pestaña Estudios y labs, debajo de «Estudios y documentos»):
  «6 de 150 archivos», la barra, «0.1 de 60 MB · alcanza para unas 140 fotos más» y, con 10
  archivos o menos o el 10 % de los MB, «Quedan 9 fotos · Avisa al jefe: puede ampliar el
  espacio.» Lleno: «Ya no hay espacio».
- **Jefatura → Servicio:** «Espacio para estudios y fotos»: archivos (150, 200, 300, 500) y MB (60,
  100, 150, 250) por internamiento; un toque, con aviso y Deshacer.

## Base (0660)

- `app.censo_valores_de_fabrica`: 30 → 150 archivos; 60 MB igual.
- `app.cuota_de_fabrica_al_dia()` (interna): el servicio con 30 guardado pasa a 150; lo
  personalizado se respeta. Se corre en la migración, servicio por servicio.
- `app.fn_configurar_cuota_adjuntos(archivos, mb)`: solo el jefe, servicio de la sesión, rangos
  de 0254 (1–500, 1–2000).
- `app.evolucion_de_fotos(estancia)`: servicio de la sesión en la primera línea; cada serie con
  foto con todas sus vueltas (día de guardia por `app.dia_de_guardia_de`, «Día N», resultado,
  motivo, quién, nota y fotos vivas) y sus pendientes; `hoy` y `zona` de la unidad.
- Sin tablas nuevas (nada que clasificar en `vaciar-pacientes.sql`).
- La cuota la sigue imponiendo `app.fn_reservar_adjunto` (sin cambios).

## Código

- `src/lib/dominio/evolucion-fotos.ts` (+ prueba): cuadros de la tira, resumen de la serie y
  cálculo del espacio.
- `src/componentes/censo/fotos/`: `imagenes.tsx` (URL firmada de 60 s, `no-store`, blob en
  memoria, una apertura por foto mientras la hoja está abierta), `Galeria.tsx` (tira, visor,
  comparar), `acciones-de-archivo.tsx` (compartir/descargar/anular, sacado de VisorAdjuntos).
- `src/app/(personal)/_piso/EvolucionDeFotos.tsx`, cambios en `Ficha.tsx`,
  `HistorialPendientes.tsx`, `ResultadoDePendiente.tsx`, `Series.tsx`, `FotosDePendientes.tsx`,
  `Adjuntos.tsx`, `contexto.tsx`; Jefatura: `EspacioAdjuntos.tsx`, `acciones-espacio.ts`.
- CSS: entrada y salida de la capa negra y el fundido con movimiento reducido (`globals.css`).

## Decisiones para Ángel (a confirmar)

1. **Ampliar el espacio es del servicio, no de un paciente.** La maqueta decía «de este
   paciente»; no existía ninguna forma de ampliar y lo más conservador fue un ajuste del jefe en
   Jefatura → Servicio para todos los internamientos. Si se quiere ampliar a un solo paciente, es
   una pieza aparte.
2. El aviso sale con 10 archivos o menos, o con el 10 % de los MB.
3. «Unas N fotos» usa lo que pesan las fotos del paciente (o 400 KB) y redondea a la decena.
4. Solo se agrupan las series que piden foto o que tienen alguna; las demás siguen un renglón
   por vuelta.
5. Las vueltas canceladas (pausa, egreso) no cuentan como días; la de hoy sin foto es «Falta».
6. Al jefe que ya había cambiado los 30 archivos no se le toca su número.

## Verificación (resultado real)

Stack Supabase propio (project_id `gd_f1`, puertos 56400–56402), app en 3640, `BD_LOCAL=gd_f1`.

| Paso | Resultado |
| --- | --- |
| `npm run lint` | OK |
| `npm run tipos` | OK |
| `npm run formato:verificar` | OK |
| `npm run pruebas` | OK, 139 archivos, 1529 pruebas |
| `BASE_REF=origin/develop npm run verificar` | OK (migraciones, frontera, secretos, aislamiento) |
| `npm run build` | OK |
| `supabase-local.sh tipos-verificar` | `src/tipos/bd.ts` regenerado (3 funciones nuevas) |
| `BD_LOCAL=gd_f1 npm run bd:todo` | OK (incluye 660 y 999) |
| `scripts/bd-reloj.sh "07:02" "23:55"` | OK en las dos horas |
| `scripts/probar-vaciar.sh` | OK |
| e2e `evolucion-de-fotos.spec.ts` | OK, 2 de 2 (prueba y capturas) |
| e2e tocadas: resultados-en-completados, foto-curacion-y-lab-especial, historial-pendientes, recorte-fotos, censo-adjuntos, pendientes-recurrentes | 30 pasaron, 4 omitidas (capturas sin su variable), 1 falla |

La falla: `recorte-fotos` «lugar fijo» espera un solo renglón de VPA en «Fotos de valoraciones y
estudios» y hay dos (la resuelta y una VPA nueva «Pendiente»). f1 no crea ni cambia pendientes ni
esa lista (solo su visor); no se comprobó en la base sin f1.

- `e2e/resultados-en-completados.spec.ts`: la curación de la serie ya es el renglón «Ver la
  evolución…» y abre la evolución; sus capturas 02 y 04 se regeneraron.
- `e2e/censo-adjuntos.spec.ts`: el lleno se lee en el medidor («Ya no hay espacio»).

Capturas en `docs/estado/reportes/f1-capturas/` (390 px y escritorio, claro y oscuro): 01 ficha,
02 completados, 03 evolución, 04 visor, 05 comparar, 06 ECG suelto, 07 espacio, 08 aviso.

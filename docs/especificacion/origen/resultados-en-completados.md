# Resultados en los completados (6 dic 2026)

Lo que Ángel pidió el 6 de diciembre al revisar «Otros pendientes completados». Construido en t1:
migración `supabase/migrations/0630_resultados_en_completados.sql`, reporte
`docs/estado/reportes/t1-resultados-en-completados.md`.

Origen de cada punto: [Ángel] lo dijo él; [Aceptada] lo propuso el orquestador y Ángel lo
aprobó; [Claude] lo decidió el escritor por ser lo más conservador (a confirmar); [No se habló].

## Lo que vio

- [Ángel] Completó una Hb posquirúrgica capturando el valor. En «Otros pendientes completados» el
  renglón decía «Hecho… tardó…», pero no el valor. «¿Dónde quedan?»
- [Ángel] «Parte del pase de visita es corroborar que los pendientes previos se hayan hecho.»

## La regla

- [Aceptada] **Todo pendiente completado muestra su resultado ahí mismo, sin salir de la
  pantalla.** Vale en «Otros pendientes completados» y en toda lista de completados: ficha, modo
  pendientes, pase de visita y entrega de guardia (si los lista).

## En el renglón

- [Aceptada] Hb posquirúrgica: «Hb 10.2 g/dL», en rojo si está baja según la configuración del
  servicio.
- [Aceptada] Laboratorios: los valores que se pidieron, con lo fuera de rango marcado.
- [Aceptada] Curación o fotos: una miniatura. Estudio de imagen: una miniatura o «Ver estudio».
- [Aceptada] Pendiente simple: su comentario. Transfusión, interconsulta, envío y los demás: lo
  que se registró al cerrarlos.
- [Aceptada] En el teléfono, el resultado va en su propia línea, debajo del título.

## Al tocar el renglón

- [Aceptada] Se abre el detalle completo: quién lo pidió, quién lo hizo y cuándo, todos los
  valores capturados y las fotos en grande, con una URL firmada de vida corta que nunca se guarda
  en caché.
- [Aceptada] Hay un enlace directo a la pestaña que corresponde (labs, fotos o estudios).

## Cerrado sin resultado

- [Aceptada] Se muestra visible: «Completado sin resultado capturado».
- [Aceptada] Anulado y «No aplica» siguen siendo distintos, cada uno con su motivo.

## «Desde el último pase»

- [Aceptada] Un bloque «Desde el último pase», encima de los completados.
- [Aceptada] «Último pase» se define con lo que ya existe en el dominio: el día de guardia de
  07:00 a 07:00 y las funciones de zona del servicio, sin zona fija nueva. La definición queda
  documentada.
- [Claude] **La definición:**
  - Se toma el día de guardia anterior más reciente en que alguien marcó al paciente como «visto»
    en el pase (`pase_vistos`).
  - Se cuenta desde el **primer** visto de ese día.
  - El pase de hoy no cuenta. Así, mientras se pasa visita hoy, el bloque enseña lo que se cerró
    desde el pase anterior, que es justo lo que se corrobora.
  - Si nunca se le pasó visita, se cuenta desde el inicio del día de guardia de ayer o desde el
    ingreso, lo que sea más tarde. El pie lo dice: «sin pase registrado».

## Lo que se auditó

- [Aceptada] Se revisó tipo por tipo qué se guarda al cerrar y si queda ligado al pendiente por id
  o solo por coincidencia. Lo que no estaba ligado se ligó con una tabla, por id y no por tipo:
  desde 0605 pueden estar abiertos varios pendientes del mismo tipo.
- [Aceptada] Lo que se cerró antes del arreglo se lee con una regla determinista y documentada.
  Los datos no se corrigen a mano.

## Lo que decidió el escritor (a confirmar con Ángel)

- [Claude] Las miniaturas solo aparecen dentro de las listas de completados que uno abre (la
  hoja «Otros pendientes completados»), no en la ficha principal. Cada apertura de una imagen
  queda en la bitácora, y no se quiere registrar aperturas que nadie pidió. En la ficha va el
  conteo «1 foto».
- [Claude] La curación simple (no de serie) no tiene dónde tomar foto al cerrarla. Solo la tienen
  las vueltas de una serie con «pide foto en cada vuelta». No se amplió.
- [Claude] El laboratorio especial («Ya está» con nota opcional) no captura un valor ligado. Se
  muestra su nota o, si no tiene, «Completado sin resultado capturado».
- [Claude] El resultado de un laboratorio cerrado antes del arreglo cuya batería no se creó en la
  misma captura se muestra con la leyenda «aproximado», en lugar de esconderlo.

## No se habló

- [No se habló] Si «Desde el último pase» debe contar por residente (su último pase) o por
  paciente. Se hizo por paciente, sin importar quién pasó.
- [No se habló] La entrega de guardia no lista completados, así que no se tocó.
- [No se habló] El modo pendientes solo da un conteo de completados. La lista de «Pendientes de
  hoy» sí lleva ya el resultado de lo hecho.

## Decisiones del 6 dic (u1)

Construido en u1: migración `supabase/migrations/0650_foto_de_curacion_y_resultado_de_lab_especial.sql`,
reporte `docs/estado/reportes/u1-foto-curacion-y-lab-especial.md`. Corrigen dos puntos de arriba
que había decidido el escritor de t1 (curación simple sin foto; laboratorio especial sin valor).

- [Ángel] Curación suelta: «sí [puede llevar foto] pero no debe de ser obligatorio».
- [Ángel] «Sí, laboratorio especial debe pedir resultado.»

### Curación suelta

- [Claude] Se sigue cerrando con **un toque**, sin hoja de por medio. La foto se ofrece después,
  en el aviso de «Resuelto» (botón «Foto», como VPO, VPA y ECG) y en el detalle del completado
  («Agregar foto»). Quien no la quiere no da ningún toque de más.
- [Claude] Mismo camino que la foto de una vuelta de serie: foto recortada en PDF, reservada con
  `app.fn_reservar_adjunto`, subida a Storage con URL firmada y ligada por `adjuntos.pendiente_id`.
- [Claude] También se ofrece en la vuelta de una serie **sin** «pide foto en cada vuelta» (también es
  una curación). Las series con «pide foto en cada vuelta» no cambian.
- [Claude] Se ve en el completado con lo de t1: miniatura en «Otros pendientes completados» y foto
  grande en el detalle.

### Laboratorio especial

- [Claude] Al recabarlo se abre «Recabar laboratorio especial: …» con dos renglones: «Resultado»
  (texto libre, p. ej. «Ferritina 480 ng/mL») y «Foto del reporte». «Guardar resultado» se activa
  con cualquiera de los dos. En el modo pendientes el botón dice «Capturar resultado».
- [Claude] El texto se guarda como nota de cierre de **su** pendiente (`pendientes.cierre_nota`,
  la misma fila, por id) y la foto en `adjuntos.pendiente_id`. No se usó `pendiente_resultados`
  (0630): esa tabla liga lo que vive en otra tabla (batería, valoración). Así sale, sin más
  cambios, en el renglón, el detalle, «Desde el último pase», el pase de visita y «Pendientes de
  hoy».
- [Claude] La base lo exige: un disparador impide cerrarlo como hecho sin nota ni foto ya subida.
  «No aplica», anular y «consulta externa» siguen su camino con motivo. El egreso que cierra todo
  lleva su propia nota («Al egreso: …») y no se bloquea.
- [Aceptada] Lo cerrado antes sin resultado sigue diciendo «Completado sin resultado capturado». No
  se tocan datos.

### A confirmar con Ángel

- [Claude] Una curación cerrada sin foto sigue diciendo «Completado sin resultado capturado» en
  naranja (regla de t1). Si la foto no es obligatoria, quizá no debería salir ese aviso.
- [Claude] Al laboratorio especial ya cerrado no se le ofrece «Agregar foto» en el detalle (sí a la
  curación). Se puede agregar si se quiere.

## Decisiones del 6 dic, noche (g1)

Entrevista del jefe, transmitida por el orquestador. Construido en g1: migración
`supabase/migrations/0671_resultado_agregado_al_lab_especial.sql` (y 0670 para la VPA, ver
`fallas-de-fondo-6-dic.md`), reporte `docs/estado/reportes/g1-decisiones-vpa-curacion-lab.md`.
Contestan los dos «A confirmar con Ángel» de u1.

- [Ángel] **Curación cerrada sin foto dice solo «Hecho».** «Sin el aviso naranja "Completado sin
  resultado capturado": la foto es opcional y la curación no tiene resultado que capturar. Aplica a
  curación suelta y a vueltas de serie que no piden foto. El naranja queda para lo que sí debía traer
  dato (laboratorios, valoraciones, lab especial cerrado sin resultado).» Por regla en el lugar único
  que decide ese texto, no caso por caso.
- [Claude] Se quitó la curación de la lista única de tipos que esperan resultado
  (`TIPOS_QUE_ESPERAN_RESULTADO`, `src/lib/dominio/censo/resultado.ts`); todas las listas de
  completados pasan por ella. Las vueltas que piden foto no se cierran sin ella (0599). Las vueltas
  de series de otros tipos (p. ej. «otro», transfusión) no cambian: el jefe habló de curación.
- [Ángel] **Laboratorio especial: agregar el resultado después de cerrado.** «Igual que la curación
  deja "Agregar foto" desde el detalle del completado, un laboratorio especial cerrado sin resultado
  (p. ej. al egreso) o al que le llegó tarde debe permitir agregar el texto del resultado y/o la foto
  del reporte desde su detalle; queda registrado quién y cuándo lo agregó (auditoría; sin delete; no
  reescribas el cierre original, añade). Permiso: el mismo de completar pendientes.»
- [Claude] «Agregar resultado» en el detalle del laboratorio especial cerrado (hecho, al egreso o en
  consulta externa; no en «No aplica» ni anulado) abre la misma hoja de «Recabar laboratorio
  especial» con «Resultado» y «Foto del reporte». El texto va a una tabla propia
  (`pendiente_resultados_agregados`: texto, quién, cuándo; inmutable) y sale tras la nota del cierre
  en el renglón, el detalle («Agregado después», con nombre y hora), el pase y «Pendientes de hoy».
  Agregar algo quita el naranja.
- [Claude] No hay ficha de egresados, así que en pantalla solo se agrega mientras el paciente sigue
  en el censo; la base ya acepta el texto aunque haya egresado (la foto no: subir adjuntos pide al
  paciente en el censo, como siempre).

### Confirmadas, no cambian

- [Ángel] El resultado del laboratorio especial es texto en el pendiente y no entra a la pestaña de
  laboratorios. **Ángel lo cambió el 26 dic** («Sí, propuesta 3», pedido 98): se guarda como laboratorio,
  con el día de la toma (`labs-por-pendiente-y-listo.md`, sección C). «Agregar resultado» de lo ya
  cerrado no cambia.
- [Ángel] Al egreso el laboratorio especial se cierra sin pedir resultado.
- [Ángel] «Desde el último pase» queda como se definió: desde el último «visto» de un día anterior;
  el pase de hoy no cuenta.

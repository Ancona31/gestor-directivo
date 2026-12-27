# Evolución de fotos (6 dic 2026)

Lo que Ángel preguntó el 6 de diciembre sobre los pendientes con foto diaria y el espacio por
paciente. Maqueta aprobada: `docs/especificacion/origen/maquetas/evolucion-de-fotos.html`.
Construido en f1: migración `supabase/migrations/0660_evolucion_de_fotos.sql`, reporte
`docs/estado/reportes/f1-evolucion-de-fotos.md`.

Origen de cada punto: [Ángel] lo dijo él; [Aceptada] está en la maqueta que Ángel aprobó; [Claude]
lo decidió el escritor por ser lo más conservador (a confirmar); [No se habló].

## Lo que dijo

- [Ángel] «Los pendientes que requieren una foto diaria, ¿cómo se mostrará el historial de varias
  fotos? Y con el límite de 60 MB por paciente, ¿para cuántas fotos tiene espacio?»
- [Ángel] Sobre la maqueta: «ok me parece, adelante».
- [Ángel] «Estas modificaciones también deberían aplicar a los pendientes que se les agregue
  foto, para ser congruentes.»

## En la ficha

- [Aceptada] La vuelta abierta de una serie con foto dice cuántas fotos lleva y si falta la de
  hoy: «6 fotos · falta la de hoy · Ver evolución». Un toque abre la evolución.
- [Claude] «Falta la de hoy» cambia con la frecuencia: «falta la de este turno», «… de esta
  semana».
- [Claude] La ficha no abre ninguna foto al abrirse (no hay miniaturas en ese renglón): cada foto
  abierta queda registrada y la ficha se abre muchas veces al día.
- [Claude] «Se repite» (la sección de las series) abre la misma evolución desde la cámara de cada
  vuelta, en lugar del visor de documentos.

## En «Otros pendientes completados»

- [Aceptada] Una serie es **un** renglón, no uno por día: «Curación de herida · diaria», «6 de 7
  días con foto · última ayer 09:12», las últimas miniaturas y «+N».
- [Aceptada] Respeta lo de t1: el resultado en el renglón y el bloque «Desde el último pase» (si
  alguna vuelta de la serie se cerró desde el pase, la serie sale ahí una vez).
- [Claude] Solo se agrupan las series que piden foto o que tienen alguna; una serie sin fotos
  (p. ej. transfundir diario) sigue con un renglón por vuelta, porque ahí el resultado de cada
  vuelta es lo que se corrobora.
- [Claude] El renglón de la serie va en el día de su cierre más reciente.
- [Claude] Las miniaturas solo se piden dentro de las hojas que se abren a propósito (completados,
  evolución, detalle) y con URL firmada de 60 s; nada se guarda en caché ni en el navegador. Si
  una misma foto sale en la miniatura, la tira y el visor, se abre una sola vez mientras la hoja
  está abierta.

## La evolución

- [Aceptada] Todas las fotos en orden con «Día N · fecha». El día sin foto queda como hueco
  visible («Sin foto»).
- [Aceptada] Tocar una foto dice quién, a qué hora y la nota: «09:12 · R2 Daniela Chan Pech ·
  «Bordes afrontados»».
- [Aceptada] «Comparar dos» y «Ver en grande».
- [Claude] «Día N» cuenta desde el día de guardia (07:00–07:00) de la primera vuelta; la fecha, la
  hora, «hoy» y «ayer» van en la zona de la unidad (no una zona fija).
- [Claude] La vuelta en curso sin foto sale como hueco «Falta» (todavía se puede tomar); el hueco
  de un día pasado dice por qué: «No se hizo · estaba en quirófano», «Se hizo sin foto».
- [Claude] Las vueltas canceladas por una pausa o por el egreso no son días: no salen en la tira.
- [Claude] Un día con dos fotos muestra las dos, con el mismo «Día N».
- [Claude] «Quién» es quien cerró la vuelta; si no se cerró, quien subió la foto.

## La foto en grande

- [Aceptada] Se desliza a la anterior o a la siguiente sin cerrar. Los puntos marcan dónde vas y
  los días sin foto.
- [Claude] El deslizamiento sigue al dedo 1:1, resiste en los extremos, al soltar proyecta la
  inercia y se puede retomar a medio camino. Flechas en pantalla y ← → en el teclado. Con
  «Reducir movimiento» no se desliza: la foto nueva se funde en su lugar.
- [Claude] Compartir, descargar (con el aviso de privacidad) y anular (solo el jefe, con motivo)
  como en el visor de siempre. Una foto de varias hojas ofrece «Ver las N hojas» en el visor de
  documentos.

## Comparar

- [Aceptada] Dos fotos lado a lado; por omisión, la primera contra la última. Cada lado se cambia
  con su selector.

## Todo pendiente con foto (congruencia)

- [Ángel] Lo mismo para cualquier pendiente al que se le agregue foto.
- [Claude] Electrocardiograma, Rx, estudio, valoraciones, «otro» y la curación suelta (u1): su
  detalle muestra la foto en grande y, si hay varias, la tira en orden de toma, «Comparar dos» y
  el mismo visor. «Fotos de valoraciones y estudios» abre la más reciente en el mismo visor.
- [Claude] Un pendiente suelto no tiene días: su tira no tiene huecos y dice fecha y hora.
- [Claude] El visor de documentos (PDF de varias hojas, estudios de «Estudios y documentos») no
  cambia.

## Espacio

- [Aceptada] El tope de fábrica sube de 30 a 150 archivos por internamiento; los 60 MB se quedan.
- [Aceptada] «Espacio del internamiento» en «Estudios y documentos»: «14 de 150 archivos», la
  barra y «5.2 de 60 MB · alcanza para unas 130 fotos más».
- [Aceptada] Avisa con tiempo en vez de rechazar de golpe: «Quedan 9 fotos · Avisa al jefe: puede
  ampliar el espacio».
- [Claude] El aviso sale con 10 archivos o menos, o con el 10 % de los MB o menos.
- [Claude] «Unas N fotos» usa lo que pesan las fotos del paciente (la mediana, si hay al menos 3) o
  400 KB, y de 20 para arriba redondea hacia abajo a la decena: es un cálculo, no una promesa.
- [Claude] Los servicios que tenían el tope de fábrica (30) pasan a 150; el que el jefe ya había
  cambiado se respeta.
- [Claude] **Ampliar es del servicio, no de un paciente.** La maqueta decía «el espacio de este
  paciente»; no existía ninguna forma de ampliar y lo más conservador fue un ajuste del jefe en
  Jefatura → Servicio («Espacio para estudios y fotos»: archivos y MB por internamiento), sin una
  excepción por paciente. A confirmar con Ángel si quiere ampliar a un solo paciente.
- [Claude] Lleno: «Ya no hay espacio · Avisa al jefe: puede ampliar el espacio o anular algún
  archivo».

## No se habló

- [No se habló] Descargar o imprimir la evolución completa (p. ej. para el expediente).
- [No se habló] Fotos de un internamiento anterior (reingreso) en la misma evolución.
- [No se habló] Ampliar el espacio de un solo paciente.
- [No se habló] Anotar o marcar sobre la foto.

## Confirmado por el jefe (6 dic, noche; anotado en g1)

- [Ángel] El espacio para fotos se amplía por servicio, no por paciente (como quedó en f1). No se
  cambia nada.

## Zoom y bajar para cerrar (pedido 2026-12-26-91)

- [Ángel, 26 dic] Aprobó la maqueta: zoom hasta 400 %, y al comparar las dos fotos se mueven juntas.
- [Aceptada] Una sola pieza para las cuatro pantallas (visor de fotos, comparar dos, antes y después, y
  el visor de estudios): pellizcar, doble toque, arrastrar, rueda, teclas + − 0 y botones «− 100 % +».
  Sin ampliar, deslizar pasa de foto y bajar el dedo cierra solo la foto, no la hoja del paciente.
- [Aceptada] Compartir, descargar y anular se quedan como estaban. Quién tomó la foto y su nota pasan
  arriba, bajo el título, y su lugar lo toma el zoom.
- [Claude] En «Antes / después» se corre la manija y no toda la foto, para poder mover lo ampliado. En
  «Alternar», un toque espera un tercio de segundo por si es doble.
- Código: `src/componentes/fotos/zoom/`.

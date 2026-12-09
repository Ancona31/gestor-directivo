# La tarjeta del pase (8 dic 2026)

Dos cosas que Ángel pidió el 8 de diciembre sobre las tarjetas del pase de visita: que se vean las
fotos más recientes del paciente y que los pendientes no se escondan tras un enlace. Maqueta
aprobada: `docs/especificacion/origen/maquetas/tarjeta-del-pase.html`. Construido en n2: migración
`supabase/migrations/0700_lo_ultimo_del_pase_completo.sql`, reporte
`docs/estado/reportes/n2-tarjeta-del-pase.md`.

Origen de cada punto: [Ángel] lo dijo él; [Aceptada] está en la maqueta o en las decisiones que
Ángel aprobó; [Claude] lo decidió el escritor por ser lo más conservador (a confirmar);
[No se habló].

## Lo que dijo

- [Ángel] «En el pase de visita deberían de ser visibles las fotos más recientes del paciente, como
  la radiografía de la lesión o las fotos de las curaciones que son cíclicas… Las fotos de
  evidencia más recientes deben de estar vistas en el pase para que en el pase se vea la
  evolución… Eso tiene que estar presente en las tarjetas del pase.»
- [Ángel] «Las cards del pase ocultan los pendientes… dice aquí un pendiente y dos más. Y hay que
  picarle ahí ese link que aparece para que te abra la card del paciente y te saque directamente
  del pase… mejor pusieras un scroll a cada card de pendientes… no quiero tener que picar un
  link.»

## A. «Evidencia reciente» en la tarjeta

- [Aceptada] Una tira de miniaturas reales, solo si el paciente tiene fotos (sin fotos, no hay
  tira ni hueco).
- [Aceptada] Orden: (1) la radiografía de la lesión más reciente, siempre; (2) solo la Rx de
  control más reciente; (3) una por cada serie activa con su última foto y «falta la de hoy» si
  aún no la tiene; (4) lo subido desde el último pase de cualquiera del servicio (estudios y fotos),
  con un punto azul de «nuevo».
- [Aceptada] Hasta 4 a la vista y «+N», que abre una hoja con todo agrupado: Radiografías, Series
  activas, Desde el último pase.
- [Aceptada] Cada miniatura con una etiqueta corta de qué es y cuándo.
- [Aceptada] Un toque abre el visor único de f1 (se desliza entre todas) y, en las series, «Ver
  evolución»; sin salir del pase. No hay visor nuevo.
- [Aceptada] Cada apertura queda en la bitácora de lecturas por el mecanismo de siempre (URL
  firmada de 60 s, cuota, `privilegiado/`); sin atajos.
- [Aceptada] Solo la tarjeta visible abre sus fotos; nunca todo el piso.
- [Aceptada] Con el «en vivo» de l1, una foto subida durante el pase aparece sola.
- [Aceptada] En la computadora (≥ 1280 px, dos columnas) la tira va en la columna izquierda, bajo
  los laboratorios.
- [Claude] «El último pase» es el de t1 (`app.ultimo_pase_de`): el primer «Visto» del día de
  guardia anterior en que alguien lo vio; si nadie lo ha visto, desde el inicio de la guardia de
  ayer (o el ingreso).
- [Claude] La etiqueta de una serie es su nombre completo («Curación»), y la falta cambia con la
  frecuencia («falta la de este turno», «… de esta semana»).
- [Claude] Las fotos de una serie terminada no ocupan lugar de serie: si se subieron desde el
  último pase, salen en «Desde el último pase».
- [Claude] En la miniatura angosta dice «falta hoy»; «Falta la de hoy» solo donde cabe en una
  línea.
- [Claude] No existen miniaturas reducidas en el almacenamiento: se dibuja la foto completa (o la
  primera página del PDF a 96 ppp) en chico.
- [Claude] De la tarjeta actual y sus dos vecinas se pide la lista (sin abrir ningún archivo, sin
  lecturas); las imágenes, solo de la actual.

## B. Pendientes completos con desplazamiento

- [Aceptada] Se quita «y N más · abrir ficha»; la lista completa va en un recuadro que se desplaza
  por dentro.
- [Aceptada] 3 renglones y un asomo del siguiente en el teléfono; 5 en el iPad y la computadora.
  Difuminado abajo cuando hay más y arriba cuando ya se bajó.
- [Aceptada] Prioritarios arriba; luego lo más reciente primero.
- [Aceptada] Los botones de cada renglón no cambian (incluido «Asignar»); se conserva «Ficha».
- [Aceptada] «Lo último» completo con desplazamiento en el iPad y la computadora; 2 renglones en
  el teléfono.
- [Aceptada] «Le falta … y N más» sigue resumido.
- [Aceptada] El desplazamiento interior no pelea con el de la tarjeta ni con el deslizar entre
  pacientes; se usa con teclado; sin brincos con los datos en vivo; claro y oscuro; respeta
  «reducir movimiento».
- [Claude] En el teléfono los 3 renglones son el mínimo y bajan como la regla de siempre: 1 con
  «Sigue igual» a la vista, 2 con recomendaciones, uno menos con la tira de evidencia o en
  pantallas bajas. Si a la tarjeta le sobra alto, el recuadro crece hasta llenarlo (no queda hueco
  en blanco bajo la lista).
- [Claude] Ya no hay renglones extra en teléfonos altos (antes 1 o 2 más): ahora el recuadro
  crece solo con el alto que sobra.
- [Claude] Los prioritarios también van entre sí del más reciente al más viejo.
- [Claude] «Lo último» guarda hasta 10 hechos por paciente (antes 2), en la misma ventana de 14
  días.

## No se habló

- [No se habló] Miniaturas reducidas guardadas aparte (ahorrarían datos en la tira).
- [No se habló] Que la tira muestre labs en foto u hojas de laboratorio (hoy, solo si se subieron
  desde el último pase).

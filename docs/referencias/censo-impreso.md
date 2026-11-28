# Formato de referencia del censo impreso

Extraído de la bitácora en Excel que usa Ángel hoy. Este documento describe **solo la forma**; el archivo original contiene datos de pacientes y no se guarda en el repo ni se comparte con los escritores.

## Página

- Horizontal, una sola hoja de cálculo impresa a escala reducida (50 %), márgenes laterales mínimos.
- Letra pequeña y uniforme (9 pt en el original), sin negritas salvo el encabezado de columnas.
- Encabezado de columnas con fondo verde oscuro y texto en negritas.
- Alrededor de 24 pacientes por hoja; cada fila crece en alto según su texto (de 2 a 6 renglones).
- Algunas filas llevan fondo lila para resaltarlas (significado por confirmar con Ángel).

## Encabezado del documento

- Título: "Bitácora <día> de <mes> de <año>".
- Unidad médica y directivo responsable.
- Contadores: ingresos · egresos / pendientes de egresar · estancia prolongada (mayor a 7 días), en número y en porcentaje · hospitalizados · número total de pacientes · pacientes en urgencias · pacientes en manejo conjunto · ocupación sobre el total de camas del servicio.

## Columnas, en orden, con su peso relativo

| # | Columna | Ancho relativo | Contenido |
|---|---|---|---|
| 1 | Servicio | 1 | Clave del servicio |
| 2 | Cama | 1 | Número de cama |
| 3 | NSS | 2 | Afiliación |
| 4 | Agregado | 2 | Agregado médico |
| 5 | Nombre | 5 | Nombre completo |
| 6 | Edad | 1 | Años |
| 7 | Ingreso | 1.5 | Fecha de ingreso |
| 8 | EH | 1 | Días de estancia hospitalaria (calculado) |
| 9 | Diagnóstico(s) | 8 | Diagnóstico completo con clasificación y comorbilidades |
| 10 | Médico tratante | 1.5 | Médico de base responsable |
| 11 | Pendiente | 6.5 | Pendientes separados por "/" |
| 12 | Labs | 7 | Fecha y valores del último laboratorio |
| 13 | RX | 2 | Tele de tórax y electrocardiograma |
| 14 | PTE | 1.5 | Otros estudios y cultivos |
| 15 | Protocolo QX | 2 | Valoraciones preoperatorias con fecha y resultado |

Las tres columnas anchas (diagnóstico, pendiente, labs) ocupan cerca del 60 % del ancho útil.

## Lo que este formato revela y el plan no traía

- **Médico tratante** por paciente.
- **Dos valoraciones distintas:** la preoperatoria de medicina interna y la preanestésica, cada una con fecha, resultado (apto, no apto, condicionada) y clase de riesgo.
- **Laboratorios más amplios** que los cuatro del semáforo: también creatinina, leucocitos, hematocrito, entre otros, siempre con su fecha.
- **Pendientes recurrentes de ortopedia** que conviene ofrecer como opciones rápidas: donadores de sangre, curación, transfusión, envío a tercer nivel con fecha y folio, cultivos.
- **Contadores del encabezado:** pacientes en urgencias, manejo conjunto y ocupación sobre camas totales.

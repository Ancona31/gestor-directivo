# Pendientera inteligente — análisis y propuesta

2 dic 2026. **Es análisis, no construcción.** Nada de esto se programa hasta que Ángel elija. El nombre «Pendientera inteligente» es provisional. Página resumen con las pantallas dibujadas: `docs/maquetas/pendientera-inteligente.html`.

## En corto

- Lo que se pide: que cualquier residente en piso abra una pantalla en su celular, pregunte «¿ahora qué hago?» y la app le diga con qué pendiente empezar y cuál sigue, como si alguien hubiera trazado la ruta más corta para dejar el piso sin pendientes. El fin es el de todo Argus: **que no se escape nada**, con el menor número de toques.
- Argus ya tiene casi toda la materia prima: cada pendiente con su tipo, su paciente, su cama, la hora exacta en que nació (que no se puede falsear), quién lo cerró y cuándo; si el paciente está grave, fuera de la unidad o en urgencias sin cama; quién se opera mañana; qué guardia está hoy y quién falta. **Lo que no existe:** quién está haciendo qué en este momento, horarios límite (a qué hora deja de tomar muestras el laboratorio, a qué hora cierra la ventanilla), cuánto tarda cada tarea, qué tarea destraba a cuál (salvo «pedir laboratorios → ¿ya se tomaron?»), y las tareas de rutina que no son pendientes (pasar a revisar al paciente).
- Tres caminos realmente distintos, de menor a mayor ambición:
  - **A. Rutina del piso.** El jefe define los momentos del día y qué tipo de pendiente va en cada uno. La app enseña el momento actual y su lista en orden de camas. Chico.
  - **B. Siguiente mejor tarea.** La app calcula para cada pendiente qué tan urgente es y los junta en tandas (misma tarea, camas seguidas). El residente ve una sola tarjeta grande: «Ahora: esto». Con «Lo tomo» nadie duplica. Mediano.
  - **C. Ruta del día repartida.** Un planificador arma el día completo con horarios, dependencias y duraciones, y lo reparte entre los residentes presentes. Grande.
  - **Complemento opcional:** un modelo de lenguaje solo para entender los pendientes escritos a mano («Otro»). Nunca como motor.
- **Añadido de Ángel (2-dic): el «pendiente prioritario» del jefe.** El jefe marca un pendiente (nuevo o ya existente) como prioritario: «se hace de ya». Aparece destacado en todas las listas y en la pendientera va siempre al frente, en las tres opciones. Es una pieza chica que puede construirse antes que todo lo demás (sección 3 bis).
- **Recomendación: B como destino, llegando por etapas.** Primero la parte de A que sirve de base (momentos del día y orden de camas), luego la tarjeta «Ahora» con puntaje, «Lo tomo» y «Después»; de C solo se toma, más adelante, lo que los datos de uso demuestren que hace falta. Razón: el piso se interrumpe todo el tiempo; un plan fijo de todo el día se rompe a la primera urgencia, y una regla que recalcula «lo mejor ahora» aguanta. Además C necesita datos que hoy nadie ha medido (cuánto tarda cada cosa).
- Lo que se respeta en cualquier opción: la app **sugiere, no manda**; nunca oculta un pendiente ni impide hacer otro; nada se conecta ni se envía a sistemas del Instituto; solo datos ficticios en pruebas; todo por servicio (listo para varias unidades).

---

## 1. Qué ya dijo Ángel (y no se contradice)

Busqué «pendientera», «ruta», «tarea» y «pendiente» en el plan maestro, la especificación del censo, `docs/especificacion/origen/` y todas las decisiones. **La idea de una ruta sugerida es nueva: no aparece en el chat de planeación ni en decisiones anteriores.** Lo que sí está dicho y rige el diseño:

| Qué dijo | Dónde | Qué implica aquí |
|---|---|---|
| Los pendientes son «el motor que hace que entren todos los días»; la burbuja con número es el enganche: «ve el número, pica, resuelve» | Plan maestro §4.4 | La pendientera es la misma lógica llevada a todo el piso: un toque para resolver. |
| Pendientes automáticos por regla, manuales y **encadenados** («pedir laboratorios» abre «¿ya se tomaron?») | Plan §4.4; especificación del censo §7 | Ya existe una primera dependencia real entre tareas. |
| «Todo lo que la app pida a un médico debe ser un funnel extremadamente pulido… que un niño de 7 años complete» | Plan §2 (fricción mínima) | Una tarjeta, un botón grande. Nada de configurar la ruta desde el celular. |
| El jefe puede asignar pendientes como tareas para el equipo; aparecen marcados como del jefe | Decisiones 29-nov (ronda nocturna) | Lo «del jefe» sube en el orden. |
| **«Agregar pendiente prioritario»**: el jefe marca un pendiente y a los residentes les aparece destacado («El jefe marcó esto como prioritario») en sus listas normales y en la pendientera; prioritario = a la brevedad, de ya | Ángel, 2-dic (añadido a este encargo) | Sección 3 bis. Vale para las tres opciones. |
| La antigüedad no se puede falsear: deshacer conserva la fecha; no hay vía para reiniciar el contador; alerta a las 72 h | Decisiones 30-nov (historial de pendientes) | **Posponer en la pendientera jamás toca la fecha de nacimiento del pendiente.** |
| Orden del pase de visita: programación del día, pendientes del piso, graves, urgencias, altas (antes de las 10:00 y de las 18:00), eventualidades | Especificación del censo §13 | El día ya tiene hitos con hora: pase, altas. Sirven de «momentos». |
| La entrega es de guardia a guardia, nunca de persona a persona; la cierran los residentes | Decisiones 1-dic (urgencias y entrega) | El reparto es dentro del equipo de guardia; lo no hecho lo hereda la guardia siguiente, no una persona. |
| Camas: «sin sugerencias ni asignación automática» | Decisiones 1-dic | Se dijo de las **camas**, no de las tareas. Aun así marca un estilo: el sistema informa y la gente decide. Por eso recomiendo que el sistema sugiera y el residente tome, no que el sistema reparta por su cuenta (pregunta 1). |
| Solicitudes de estudios imprimibles (4-30-200, laboratorio, rayos X, 4-30-8): en papel, no van a ningún sistema, **en espera de plantillas** | Ronda de correcciones 2-dic, puntos 5–7 | «Entregar las solicitudes de laboratorio» será un paso natural de la ruta cuando existan; hoy no se puede saber qué solicitud está impresa y sin entregar. |
| «No adelantar nada de Quirófano» | ESTADO.md | Las propuestas funcionan sin Quirófano; digo qué mejoraría cuando exista. |
| El objetivo del sistema: «que no se escape nada» | Decisiones 1-dic | Es la vara para medir (sección 6). |

---

## 2. El problema bien planteado

### 2.1 Qué quiere decir «eficiente» en un piso de ortopedia

No es solo caminar menos. Son cinco cosas a la vez, y a veces chocan:

1. **Urgencia clínica.** Lo del paciente grave, la transfusión, la hemoglobina de control tras una cirugía grande van antes que un trámite, aunque queden lejos.
2. **Horarios que se cierran.** Hay tareas que solo se pueden hacer hasta cierta hora: la toma de muestras del laboratorio, la ventanilla donde se entregan solicitudes y envíos, el turno de rayos X, las altas «antes de las 10:00 y de las 18:00», la entrega de guardia a las 9:00. Una tarea poco grave pero cuya ventana cierra en 20 minutos va primero. *(Las horas exactas de su hospital no están en Argus; son la pregunta 3.)*
3. **Tareas que destraban otras.** Pedir laboratorios temprano importa porque el resultado tarda y sin él no hay valoración, y sin valoración no se programa. Lo que está al inicio de una cadena larga va antes que lo que no destraba nada. El caso extremo: el paciente que **se opera mañana** (ayuno, indicaciones, suspender anticoagulante, antibiótico).
4. **Juntar lo parecido.** Tomar seis laboratorios de un tirón cuesta menos que tomarlos de uno en uno entre otras cosas (un solo viaje por material, una sola entrega). Y si hay que ir a la 301, 302 y 305, conviene hacerlo en ese orden. Hay dos maneras de juntar, **por tipo de tarea** o **por cama**; ninguna gana siempre: los trámites y las tomas se prestan a tanda por tipo; lo que es a pie de cama (curación, revisar, preguntar) se presta a «ya que estoy aquí, hago todo lo de este paciente».
5. **No duplicar ni dejar huecos.** Con cuatro o cinco residentes en la guardia, que dos no vayan por los mismos laboratorios y que nadie dé por hecho que «alguien más» ya entregó los envíos.

A esto se suma una condición del terreno: **el piso interrumpe**. Llega un ingreso, llaman de urgencias, el paciente no está porque se lo llevaron a un estudio. Cualquier solución debe tolerar que el plan cambie cada media hora.

### 2.2 Qué dice la literatura y qué hacen otras herramientas

- **La priorización de tareas es la habilidad que más falta a los médicos recién egresados, y se entrena mal.** En un hospital universitario de Nottingham, un año de datos de su sistema electrónico de tareas mostró la necesidad de entrenar justo eso; en ese sistema cada tarea se etiqueta **verde, ámbar o rojo** según necesidad clínica y se despacha al médico adecuado ([Nottingham, sistema inalámbrico «Hospital at Night»](https://nottingham-repository.worktribe.com/file/786786/1/94.full.pdf); [Middleton y cols., 2019, factores que influyen en la priorización fuera de horario](https://www.pubmed.gov/31572921/)). Es exactamente el diagnóstico de Ángel.
- **Un sistema de tareas en computadora para médicos jóvenes en guardia** sustituyó los avisos sueltos por una lista con prioridad y permitió ver la carga y auditar el trabajo ([Medical Journal of Australia, 2014](https://www.mja.com.au/journal/2014/200/2/computer-based-task-management-system-junior-medical-officers-during-after-hours)).
- **Una lista de pase y entrega computarizada reduce lo que se escapa.** En un ensayo aleatorizado con 14 equipos de residentes (cirugía y medicina interna), el sistema redujo a la mitad los pacientes omitidos en el pase (2.5 contra 5 por equipo al mes). La ganancia de tiempo fue menos clara: apuntó a favor pero sin significancia estadística ([Van Eaton y cols., 2005, resumen en AHRQ PSNet](https://psnet.ahrq.gov/issue/randomized-controlled-trial-evaluating-impact-computerized-rounding-and-sign-out-system)). Lección honesta: lo demostrado es que **se escapa menos**; el ahorro de tiempo hay que medirlo aquí, no prometerlo.
- **Las interrupciones cuestan errores.** En enfermeras administrando medicamentos, cada interrupción se asoció con 12 % más fallas de procedimiento y 13 % más errores clínicos ([Westbrook y cols., 2010](https://pubmed.ncbi.nlm.nih.gov/20421552/)). Implica que la app no debe interrumpir una tarea en curso salvo por algo de verdad urgente (pregunta 5), y que juntar tareas en tandas tiene valor por sí mismo.
- **Armar rutas con horarios y repartirlas entre varias personas es un problema conocido y difícil.** Es el mismo de las enfermeras de atención a domicilio: visitas con ventana horaria, personal con distintas capacidades, continuidad ([revisión de 2025 del problema de rutas y horarios en atención domiciliaria](https://jyx.jyu.fi/jyx/Record/jyx_123456789_104915)). Se resuelve bien en computadora, pero necesita **duraciones y horarios confiables**, y sus planes envejecen rápido cuando hay imprevistos. Por eso en entornos cambiantes se prefieren reglas de despacho que deciden «lo siguiente» cada vez, en lugar de un plan fijo.
- De la teoría clásica de secuenciación de tareas (la cito de memoria, sin fuente en línea verificada en esta sesión): si lo que importa es no pasarse de la hora límite, se hace primero lo que vence antes; si importa el tiempo total ponderado, primero lo importante y corto. El puntaje del enfoque B es una mezcla sencilla de esas dos reglas.

### 2.3 Lo que hay hoy en Argus, con precisión

**Pendientes** (tabla `pendientes`, migraciones 0040, 0045, 0073, 0141):

| Dato | ¿Existe? | Comentario |
|---|---|---|
| Tipo de pendiente (27 tipos) | Sí | Laboratorios prequirúrgicos, «¿ya se tomaron?», electrocardiograma, radiografías (lesión, tórax, control), VPO, VPA, TSH, Hb posquirúrgica, actualizar laboratorios, donadores, transfundir, curación, traslado a otra unidad, a cargo de otro servicio, ambulancia, programar cirugía, preguntas del ingreso, laboratorio especial, «otro» con texto libre. |
| Grupo (14 grupos) | Sí | `app.grupo_pendiente`: laboratorios, rayos X, ECG, VPO, VPA, curaciones, tercer nivel, Hb posquirúrgica, sangre, preguntas, ambulancia, otro servicio, programar, otros. «Hoy en el piso» ya los muestra agrupados así, con ✓ de un toque. |
| Quién lo creó y cómo | Sí | Origen: regla (nace solo al ingresar), manual (ficha, burbuja, «Agregar pendiente») o cadena (nace al resolver otro). Marca «del jefe». |
| Hora de nacimiento y antigüedad | Sí | `nacio_en`, infalsificable; `proceso_desde` para la cadena completa. Alerta configurable (72 h de fábrica). |
| Cierre: quién, cuándo, con qué decisión | Sí | Hecho, no aplica (con motivo), consulta externa, anulado. Con esto **ya se puede medir cuánto tarda en cerrarse cada tipo, hoy mismo**. |
| Visto / nuevo por persona | Sí | `pendientes_vistos`. |
| **A quién está asignado** | **No** | No hay ninguna columna de responsable. Los pendientes son del paciente y del equipo. |
| **Alguien lo está haciendo ahora** | **No** | No hay estado «en curso» ni «lo tomo yo». |
| **Hora límite u horario en que se puede hacer** | **No** | Ni por pendiente ni por tipo. |
| **Cuánto tarda** | **No** | Nunca se ha medido la duración de la tarea (solo cuánto pasó entre nacer y cerrarse). |
| **Qué destraba a qué** | Parcial | Solo la cadena «pedir → ¿ya se tomaron?» y, por otro lado, la lista de faltantes de «Programar cirugía». No hay un mapa general. |
| **Pospuesto** | **No** | No existe; habría que crearlo aparte para no tocar la antigüedad. |

**Del paciente y su ubicación:**

| Dato | ¿Existe? | Comentario |
|---|---|---|
| Cama | Sí | Texto. El catálogo de camas (`camas`) tiene una columna **`orden`**: el jefe puede ordenar las camas en el orden en que se recorren. No hay ala, pasillo ni cubículo como dato aparte. |
| Cama prestada en otro servicio | Sí | `cama_ajena`: sirve para dejar esas camas en una tanda aparte (están lejos). |
| En urgencias sin cama | Sí | Con contador de espera y ubicación en texto libre («Pasillo 1»). |
| Fuera de la unidad | Sí | `salidas_de_unidad`: sus pendientes a pie de cama no se pueden hacer ahora; se apartan solos. |
| Grave (con motivo y desde cuándo) | Sí | |
| Estado (recién ingresado, programado, prealta, listo para alta…) | Sí | |
| Se opera mañana y qué le falta | Sí | `cirugia_preparacion`: fecha y cuatro tareas (ayuno, indicaciones, suspender anticoagulante, antibiótico). Es «Preparar para mañana». |
| Semáforo prequirúrgico y faltantes para programar | Sí | |
| Anticoagulante, alergias, Hb última | Sí | |
| Hora de la cirugía de hoy, sala, quién entra a operar | **No** | Llega con el módulo de Quirófano (planeado, sin construir). |

**Del equipo:**

| Dato | ¿Existe? | Comentario |
|---|---|---|
| Qué guardia está hoy, quién la integra, grado (R1–R8) | Sí | Rotación fija y `app.cobertura_personas`. |
| Quién está ausente hoy | Sí | Ausencias registradas. |
| **Quién está de verdad en piso en este momento** | **No** | Un residente de la guardia puede estar en quirófano, en urgencias o en clase. Tampoco se sabe qué residentes que no son de la guardia están en piso por la mañana. |
| Hora de corte de la entrega | Sí | Configurable (9:00 de fábrica). |

**Antecedentes que se reutilizan:** `siguiente-paso.ts` ya calcula **una** acción principal por paciente con un orden fijo (es la misma idea, a escala de un paciente); «Hoy en el piso» ya lista pendientes por tipo; el tablero del jefe ya tiene «pendientes más antiguos»; la entrega ya tendrá el concentrado de pendientes por tipo y por paciente (punto 28 de la ronda del 2-dic).

**Lo que viene en camino y afecta:**
- *Solicitudes imprimibles* (en espera de plantillas): cuando existan, «pedir laboratorios» dejará registro de qué se pidió y cuándo, y se podrá agregar el paso «entregar solicitudes» con hora límite. Mientras tanto ese paso solo puede existir como recordatorio general del momento del día, no ligado a hojas concretas.
- *Quirófano*: dará la hora de cada cirugía y quién está operando. Con eso la pendientera sabría que el preoperatorio de la cama 305 vence a las 7:30 y que dos residentes no están disponibles de 8 a 12. Sin Quirófano solo se sabe «se opera mañana».

### 2.4 Un hueco importante: las tareas que no son pendientes

En el ejemplo de Ángel aparecen «revisar al paciente» y «hacer la curación». La curación sí es un pendiente. **«Revisar al paciente» no existe hoy como pendiente**: lo más parecido es la «actualización diaria» de quien está en evolución o a cargo de otro servicio. Si la ruta debe incluir la rutina de todos los días (pasar a ver a cada paciente, nota de evolución, curaciones diarias), hace falta una pieza nueva: **rutinas diarias** que el jefe define una vez y que la app genera cada mañana. Es la pregunta 2 y cambia el tamaño de cualquiera de las opciones.

---

## 3. Los enfoques

En los tres, tocar ✓ hace exactamente lo mismo que hoy (misma operación, misma firma de quién lo hizo, mismas cadenas). La pendientera es una **manera de ordenar y presentar**, no un sistema paralelo de pendientes.

### Enfoque A — «Rutina del piso» (momentos del día que fija el jefe)

**Idea.** El jefe define en Configuración los momentos del día de su piso (por ejemplo: «Antes del pase», «Tomas y solicitudes», «Trámites de ventanilla», «A pie de cama», «Antes de entregar») con su hora de inicio y fin, y arrastra cada tipo de pendiente al momento que le toca. La app muestra el momento que corre ahora y su lista, ordenada por cama según el orden de recorrido. No calcula nada: es el orden de pensamiento del jefe, puesto en el celular de todos.

**Cómo lo vive el residente.**

```
┌──────────────────────────────┐
│ Pendientera          8:12 h  │
│ AHORA · Tomas y solicitudes  │
│ cierra 9:00 · faltan 6 de 9  │
├──────────────────────────────┤
│ Tomar laboratorios      (4)  │
│  301 García        hace 3 h ✓│
│  302 Pech   GRAVE  hace 1 h ✓│
│  305 Canul  se opera mañana ✓│
│  URG Pasillo 1     hace 5 h ✓│
│ Electrocardiograma      (2)  │
│  304 May           hace 9 h ✓│
│  …                           │
├──────────────────────────────┤
│ Después: Trámites (9–11) · 5 │
│ Atrasado de antes · 2      ▸ │
└──────────────────────────────┘
```

Abre, ve la lista del momento, va palomeando. Lo que quedó sin hacer de un momento anterior aparece arriba como «atrasado». Todo lo demás sigue visible abajo, plegado.

**Datos que necesita.** Ninguno nuevo sobre los pendientes. Solo configuración por servicio: los momentos (nombre, horas) y a cuál pertenece cada tipo. Usa el `orden` de camas que ya existe.

**Qué configura el jefe.** Los momentos y sus horas (vendría una plantilla de fábrica para ajustar); a qué momento va cada tipo; el orden de recorrido de las camas.

**Qué gana.** Barato y rápido. Totalmente predecible: el residente entiende por qué ve lo que ve, porque es la regla del jefe. Enseña el orden de pensamiento, que es el problema de fondo. Sirve de base para B.

**Riesgos.** No distingue lo urgente dentro de un momento más allá de «grave arriba». No reparte: si cinco abren la pantalla, los cinco ven la misma lista y pueden ir a lo mismo. Es rígido: lo que no cabe en un momento (un ingreso a media mañana) cae en «atrasado» o «todo el día». Se parece a lo que «Hoy en el piso» ya hace por tipo; el salto que percibe el residente es moderado.

**Tamaño: chico.** Toca: Configuración del servicio (pantalla nueva de momentos), una pantalla nueva que reutiliza las listas de «Hoy en el piso», una tabla de configuración con `unidad_id` y `servicio_id`.

### Enfoque B — «Siguiente mejor tarea» (puntaje, tandas y «Lo tomo»)

**Idea.** Cada vez que el residente pregunta, la app le pone puntos a cada pendiente abierto y arma **tandas**: grupos de la misma tarea en camas cercanas, o todo lo de un paciente cuando es a pie de cama. Le enseña **una sola tarjeta**: la mejor tanda para él en este momento. Al tocar «Lo tomo», los demás dejan de recibirla como sugerencia (la siguen viendo, con la marca «la tiene Dra. Pech»). Al terminar, la app recalcula y enseña la siguiente. No hay plan del día: hay una respuesta fresca cada vez.

**De dónde salen los puntos** (todo con datos que ya existen, salvo donde se indica):

| Suma puntos | Dato |
|---|---|
| Paciente grave | Ya existe |
| Transfundir, Hb posquirúrgica, ambulancia: tipos marcados «urgentes» por el jefe | Tipo (ya existe) + lista del jefe (nueva) |
| Se opera mañana y le falta preparación o protocolo | Ya existe |
| Su horario cierra pronto | Horarios por tipo (nuevo, opcional; los momentos de A sirven) |
| Destraba otra cosa (inicio de cadena; faltante de «Programar») | Ya existe en parte |
| Lo pidió el jefe (tarea normal «del jefe») | Ya existe |
| **Prioritario del jefe: no suma puntos, va antes que todo** (3 bis) | Nuevo |
| Antigüedad, y más al acercarse a las 72 h | Ya existe |
| Lleva horas en urgencias sin cama | Ya existe |
| **Resta:** paciente fuera de la unidad (no se puede hacer ahora); alguien ya lo tomó; yo lo pospuse | Fuera: ya existe. Tomas y pospuestos: nuevo |

Y un bono por juntar: si ya voy a la 301 por laboratorios, los laboratorios de la 302 y 303 se suman a la misma tanda aunque solos valgan menos.

**Cómo lo vive el residente.**

```
┌──────────────────────────────┐
│ ¿Ahora qué hago?     8:12 h  │
│ Piso: 23 pendientes · 4 tuyos│
├──────────────────────────────┤
│ AHORA                        │
│ Tomar laboratorios           │
│ 4 pacientes · camas 301–305  │
│ Por qué: el laboratorio      │
│ cierra a las 9:00 · una      │
│ paciente grave · uno se      │
│ opera mañana                 │
│                              │
│ [        LO TOMO         ]   │
│  Después      Ver todo       │
├──────────────────────────────┤
│ Luego: Entregar envíos (2)   │
│ Luego: Curaciones 307, 310   │
└──────────────────────────────┘

        tras «Lo tomo»
┌──────────────────────────────┐
│ Tomar laboratorios   1 de 4  │
│ 302 · Pech Uc, María  GRAVE  │
│ Prequirúrgicos               │
│ [         HECHO          ]   │
│  No se pudo    Saltar        │
└──────────────────────────────┘
```

Tres toques típicos por tanda: «Lo tomo», y un «Hecho» por paciente. «Después» manda la tanda al final sin tocar su antigüedad. «No se pudo» pide un motivo de un toque (paciente en estudio, sin material, sin vena, espera resultado) y es oro para el jefe: dice **por qué** se atoran las cosas. «Ver todo» abre la lista completa de siempre: nada está oculto.

**Datos que necesita (nuevos).**
- *Tomas*: quién tomó qué pendiente y cuándo; se sueltan solas si pasa un tiempo sin avance (propongo 45 minutos) o al bloquearse la sesión.
- *Pospuestos y «no se pudo»*: por persona, con hora y motivo. Tabla aparte; la fecha de nacimiento del pendiente no se toca.
- *Pesos y tipos urgentes* del servicio (con valores de fábrica).
- *Horarios por tipo* (opcional; sin ellos funciona, solo no sabe de ventanillas).
- *Registro de sugerencias* (qué se sugirió, si se siguió o se saltó): para medir y para ajustar los pesos con evidencia.

**Qué configura el jefe.** De fábrica, nada: funciona con un orden sensato. Si quiere: marcar qué tipos son urgentes, poner horarios, ordenar las camas, y elegir entre tres perfiles en lenguaje llano («primero lo clínico», «primero lo que cierra», «equilibrado») en lugar de mover números.

**Qué gana.** Es lo que Ángel describió: «¿ahora qué hago?» → una respuesta → hecho → la siguiente. Aguanta interrupciones porque nunca hay un plan que se rompa. Resuelve la duplicación con un toque. Explica el porqué de cada sugerencia, lo cual enseña a priorizar (el problema de formación de fondo). Deja datos nuevos y valiosos: motivos de atoro y cuánto tarda de verdad cada tanda (entre «Lo tomo» y el último «Hecho»), justo lo que C necesitaría.

**Riesgos.**
- *Que el puntaje se sienta arbitrario.* Se mitiga mostrando siempre el porqué y dejando «Ver todo» a un toque.
- *Tomas abandonadas* (lo tomé y me llamaron a urgencias). Se mitiga con liberación automática y con «Soltar».
- *Que sea mirada corta*: decide lo mejor ahora y podría dejar para tarde algo que debía empezarse temprano. Se mitiga con el punto «destraba otra cosa» y con los horarios.
- *Que se lea como vigilancia.* El jefe verá quién tomó qué; hay que decidirlo de frente (pregunta 8).

**Tamaño: mediano.** Toca: pantalla nueva; el cálculo vive como lógica pura y probada junto a `siguiente-paso.ts`; dos o tres tablas nuevas (tomas, pospuestos, registro) con `unidad_id` y `servicio_id`; una tarjeta en el tablero del jefe; un renglón en la entrega. No cambia la tabla de pendientes ni el ✓.

### Enfoque C — «Ruta del día repartida» (planificador con horarios y reparto)

**Idea.** A una hora fija (y cada vez que algo cambia) un planificador arma la **ruta completa del día** para cada residente presente: sabe cuánto tarda cada tarea, a qué hora cierra cada ventanilla, qué depende de qué, quién está en quirófano de 8 a 12 y qué grado tiene cada quien. Reparte para que nadie cargue de más y nadie duplique, y le entrega a cada uno su línea de tiempo.

**Cómo lo vive el residente.**

```
┌──────────────────────────────┐
│ Mi ruta de hoy   R2 · Gdia B │
│ 11 tareas · termina ~12:40   │
├──────────────────────────────┤
│ 7:00 ✓ Preparar 305 (cirugía)│
│ 7:20 ● Tomar labs 301–305    │
│        4 pac. · ~25 min      │
│        [ HECHO ]  No pude    │
│ 7:45 ○ Entregar solicitudes  │
│        ventanilla cierra 9:00│
│ 8:00 ○ Pase de visita        │
│ 9:30 ○ Envíos a otra unidad  │
│10:00 ○ Curaciones 307, 310   │
│ …                            │
├──────────────────────────────┤
│ Equipo: Pech 3/9 · May 5/10  │
│ ⚠ Ruta recalculada 7:18:     │
│   ingreso nuevo en URG       │
└──────────────────────────────┘
```

Ve su día entero con horas estimadas. Si entra un urgente o alguien se retrasa, la ruta se recalcula y avisa qué cambió.

**Datos que necesita (nuevos, además de los de B).**
- *Duración de cada tipo de tarea.* No existe. O la teclea el jefe a ojo, o se mide primero con B.
- *Horarios reales* de laboratorio, rayos X, ventanilla, pase, altas. Obligatorios aquí.
- *Dependencias declaradas* entre tipos (pedir → entregar solicitud → tomar → resultado → valoración).
- *Quién está en piso ahora y hasta cuándo.* Un «Estoy en piso / Me voy» de un toque, o tomarlo de Quirófano cuando exista.
- *Quién puede hacer qué* por grado, si el jefe quiere que el R1 no reciba ciertas cosas.
- *Rutinas diarias* (2.4), porque una ruta del día sin la revisión de pacientes queda coja.

**Qué configura el jefe.** Bastante: duraciones, horarios, dependencias, reglas por grado, hora del pase, cómo repartir (parejo, por grado, por zona de camas).

**Qué gana.** Es la versión literal de «la ruta más eficiente para completar todos los pendientes del piso en un día». Ve conflictos antes de que ocurran («con tres residentes hoy no se alcanza a todo antes de las 9»), que es información que hoy nadie tiene. Reparto parejo y visible.

**Riesgos.**
- *Se alimenta de datos que hoy no existen*; con duraciones inventadas las horas saldrán mal y el residente dejará de creerle en una semana.
- *El piso lo rompe.* Cada interrupción obliga a recalcular; una ruta que cambia seguido cansa y confunde (y cada aviso es una interrupción más, ver Westbrook).
- *Asignar por sistema puede caer mal*: «la app me dejó lo pesado». Y choca con el estilo de «el sistema informa, la gente decide».
- *Depende de saber quién está presente*, que es lo menos confiable de todo.
- *Es grande* y parte de su valor (cirugías del día, quién opera) llega con Quirófano, que aún no se construye.

**Tamaño: grande.** Toca: todo lo de B, más el planificador (no requiere programa matemático especializado para este tamaño: una guardia tiene 4–5 personas y 30–60 tareas; basta un método de «insertar la tarea donde menos estorba» y mejorar por intercambios, que corre en un instante), tablas de duraciones, horarios, dependencias y presencia, una tarea programada **servicio por servicio**, y configuración extensa.

### Complemento opcional — modelo de lenguaje (solo sobre B o C, nunca solo)

**Para qué sí serviría.** Los pendientes «Otro» son texto libre («Solicitar interconsulta a Hematología», «recabar consentimiento»). El puntaje no sabe qué son: no sabe si son trámite o a pie de cama, ni si urgen. Un modelo de lenguaje puede **clasificarlos al nacer** (tipo de tarea, si es a pie de cama, si parece urgente) para que entren bien a las tandas.

**Para qué no lo recomiendo.** Como motor que decide el orden: no se puede probar con pruebas automáticas, puede cambiar de respuesta con la misma entrada, depende de internet y de un proveedor, y no explica de forma verificable. Tampoco para redactar el «porqué»: una plantilla de texto lo hace igual y gratis.

**Qué datos saldrían de la plataforma.** Solo el texto del pendiente (máximo 300 caracteres) y la lista de categorías. **No** saldrían nombre, NSS, cama ni diagnóstico. Riesgo real: alguien puede escribir un nombre dentro del texto libre; habría que avisarlo en pantalla y, con datos reales, decidirlo con asesoría legal y con las condiciones de retención del proveedor. Es un servicio comercial externo, no un sistema del Instituto, así que no toca la frontera de PHEDS; aun así es un envío de datos fuera de Argus y debe ser decisión explícita de la jefatura, apagado de fábrica (como ya se hizo con el lector de cartilla).

**Costo** (precios de lista de Anthropic consultados el 2-dic-2026: Claude Haiku 5.5 a 0.10 USD por millón de tokens de entrada y 0.50 de salida; Claude Sonnet 5.5 a 2 y 10; Claude Opus 5.5 a 4 y 20):
- *Clasificar texto libre*: unas 300–500 unidades de entrada y 50 de salida por pendiente. Con 30 pendientes «Otro» al día: **centavos de dólar al mes** con el modelo económico.
- *Si se usara como motor* (no recomendado): cada «¿ahora qué hago?» mandaría unos 4,000 de entrada y recibiría 1,000. Con 5 residentes y 5 consultas al día: cerca de 0.02 USD al día con el económico (menos de 1 USD al mes), unos 14 USD al mes con el intermedio y unos 27 con el mayor. El costo no es el problema; lo son la confiabilidad y la salida de datos.

**Alternativa sin modelo (la recomendada de inicio).** Al crear un «Otro», un segundo toque opcional: «¿Qué es? Trámite · A pie de cama · Estudio · Llamada». Y sustituir los «Otro» más repetidos por tipos nuevos de un toque (la app ya sabe cuáles textos se repiten).

### 3 bis. El «pendiente prioritario» del jefe (vale para las tres opciones)

**Qué existe hoy.** Cuando el jefe agrega un pendiente desde la ficha, queda marcado como «del jefe» (`pendientes.del_jefe`, migración 0073). Esa marca es discreta: un texto gris «Del jefe» bajo el pendiente en la ficha y en las listas, y un conteo «1 del jefe» en «Hoy en el piso». También existe «nuevo» por persona (`pendientes_vistos`): se sabe quién ya lo vio. **No existe** ningún nivel de prioridad, ningún aviso, ni seguimiento de quién fue a hacerlo. Lo que sí se guarda ya es quién lo cerró y a qué hora.

**Qué se propone.** «Prioritario» es distinto de «del jefe»: el jefe puede dejar una tarea normal para el equipo (como hoy) o una prioritaria.

- **Cómo lo marca el jefe.** En la ficha, junto a «Agregar pendiente», un segundo botón **«Agregar pendiente prioritario»** (los mismos pasos, sin toques de más). Y en cualquier pendiente abierto, del tipo que sea y lo haya creado quien lo haya creado, la acción **«Marcar como prioritario»** (y «Quitar prioridad»). Conviene que se pueda sobre uno ya existente: el caso típico es «esa interconsulta lleva tres días; de ya». Nota opcional de una línea («antes del pase»).
- **Cómo se ve.** Franja de color con la leyenda **«El jefe marcó esto como prioritario»** y cuánto hace que lo marcó. Aparece: arriba de «Hoy en el piso» en una sección fija «Prioritario del jefe» (por encima del resumen), en la ficha del paciente como primer renglón de sus pendientes, en el censo como marca sobre la celda de pendientes, y al principio de la entrega de guardia. No se pliega ni se oculta con filtros.
- **Dos relojes.** La antigüedad del pendiente (su nacimiento) **no se toca**. La prioridad lleva su propio reloj: «prioritario desde hace 12 min». Por eso se guarda aparte (una tabla chica de priorizaciones: qué pendiente, quién la marcó, cuándo, cuándo se retiró), sin tocar la fila del pendiente, que hoy está protegida contra ediciones.
- **Aviso.** Hoy Argus no manda notificaciones al teléfono; Telegram está planeado para el final. Mientras tanto: la franja aparece **en cualquier pantalla de Piso que el residente tenga abierta**, en cuanto se marca, y se queda hasta que alguien lo tome. Cuando exista Telegram: mensaje a la guardia de hoy sin datos clínicos («Hay un pendiente prioritario del jefe en piso; ábrelo en Argus»), que respeta la regla de que el bot nunca manda detalles clínicos.
- **A quién le toca con varios residentes.** Por omisión, a todos los que estén en piso: lo ven todos, y el primero que toca **«Voy yo»** se lo queda; a los demás les cambia a «Lo tiene Dra. Cámara» y deja de interrumpirlos. El jefe puede, si quiere, **dirigirlo a una persona** de la guardia al marcarlo (opcional, un toque más). Si nadie lo toma en un plazo (propongo 15 min, ajustable), el jefe ve en su tablero «sin tomar».
- **No se pospone.** Un prioritario no tiene «Después». Solo «Hecho» o «No se pudo» con motivo de un toque, que le llega al jefe en el momento. Sigue sin bloquear nada: el residente puede terminar lo que tiene en las manos; la app no le impide otra cosa.
- **Qué ve el jefe.** Una tarjeta «Mis prioritarios» en su tablero, con cada uno en su estado: *sin ver* · *visto por 3* · *lo tomó Dra. Cámara hace 5 min* · *hecho por Dra. Cámara en 22 min* · *no se pudo: paciente en estudio*. Y un acumulado sencillo: cuántos marcó en el mes y cuánto tardaron en tomarse y en cerrarse.
- **Riesgo: que todo sea prioritario.** Si se marcan veinte, la marca deja de significar algo. La pantalla del jefe muestra cuántos tiene activos («3 prioritarios abiertos») antes de marcar otro. Solo el jefe (y su suplente) puede marcar; pregunta 11.
- **Frontera.** Es prioridad de organización del servicio: no sustituye la valoración clínica de quien está frente al paciente.

**Cómo entra en cada opción.**

| | A. Rutina del piso | B. Siguiente mejor tarea | C. Ruta del día repartida |
|---|---|---|---|
| Dónde aparece | Franja fija arriba de la lista, sea cual sea el momento del día | Sustituye en el acto la tarjeta «Ahora» | Se inserta al frente de una ruta |
| ¿Interrumpe? | No hay ruta que interrumpir; la franja queda encima hasta que alguien lo toma | Sí: es el único caso en que la app cambia la tarjeta sin que el residente pregunte. La tanda que llevaba queda en pausa y se retoma con un toque | Sí: aviso «El jefe marcó un prioritario» y la ruta se recalcula |
| A quién | A todos; «Voy yo» (la opción A necesita esta toma mínima solo para prioritarios) | A todos los que tienen la app abierta hasta que uno toca «Voy yo»; o a quien el jefe elija | El planificador lo da al residente con menos carga o más cerca, o a quien el jefe elija; a los demás no les mueve nada |
| Qué ve el jefe | Visto por, quién lo tomó, cuánto tardó | Lo mismo, más qué dejó en pausa | Lo mismo, más cuánto se recorrió la ruta de esa persona |

**Tamaño: chico, y no depende de la pendientera.** La marca destacada en las listas, «Voy yo», el reloj propio y la tarjeta del jefe se pueden construir primero, sobre «Hoy en el piso» y la ficha tal como están hoy. Por eso lo pongo en la etapa 1 de la recomendación.

```
┌──────────────────────────────┐
│ ▌EL JEFE MARCÓ ESTO COMO     │
│ ▌PRIORITARIO · hace 4 min    │
│ ▌308 · Ku Canché, Pedro      │
│ ▌Interconsulta a Hematología │
│ ▌«antes del pase»            │
│ ▌[        VOY YO         ]   │
├──────────────────────────────┤
│ En pausa: Tomar laboratorios │
│ 2 de 4 · retomar ▸           │
└──────────────────────────────┘
```

### Comparación

| | A. Rutina del piso | B. Siguiente mejor tarea | C. Ruta del día repartida |
|---|---|---|---|
| Qué ve el residente | La lista del momento del día | Una tarjeta: «Ahora: esto» | Su línea de tiempo del día |
| Quién decide el orden | El jefe, una vez | La app, cada vez, con reglas del jefe | La app, para todo el día |
| Urgente a media mañana | Sube en la lista | Pasa a ser la siguiente tarjeta | Recalcula la ruta de todos |
| Prioritario del jefe | Franja fija arriba; «Voy yo» | Cambia la tarjeta en el acto; «Voy yo» | Se inserta al frente de una ruta |
| Evita duplicar | No | Sí, con «Lo tomo» | Sí, porque reparte |
| Datos nuevos | Momentos del día | Tomas, pospuestos, pesos | Duraciones, horarios, dependencias, presencia |
| Trabajo del jefe para echarlo a andar | 15 min | Nada (ajustes opcionales) | Varias horas y afinarlo |
| Aguanta interrupciones | Bien | Muy bien | Regular |
| Tamaño | Chico | Mediano | Grande |
| Depende de Quirófano | No | No (mejora con él) | Bastante |

---

## 4. Cuestiones transversales

**Varios residentes a la vez.** Tres maneras: (1) todos ven lo mismo y se coordinan de palabra, como hoy (A); (2) el sistema sugiere y cada quien **toma** (B): la tanda tomada deja de sugerirse a los demás y a cada uno se le sugiere algo distinto según lo que ya está tomado y por dónde anda; (3) el sistema **reparte** (C). Recomiendo (2): evita duplicar con un toque, no necesita saber quién está presente (quien abre la app, está) y respeta que el equipo se organiza solo. Una toma sin avance se libera sola y cualquiera puede hacer un pendiente tomado por otro (aparece avisado, no bloqueado): la app **nunca impide**.

**Entra un urgente a media ruta.** Dos niveles. El **prioritario del jefe** (3 bis) sí cambia la pantalla en el acto, porque para eso existe. Para lo demás, regla propuesta: no interrumpir la tarea en curso; aparece una franja arriba («Nuevo urgente: transfundir · 302») y, al terminar el paciente actual, la siguiente tarjeta es esa. Interrupción de pantalla completa solo para el prioritario del jefe (pregunta 5). En C además se recalculan las rutas de los demás.

**Saltar y posponer.** Siempre con un toque, sin justificar: «Después» (al final de mi fila), «Saltar» (solo este paciente). «No se pudo» sí pide motivo de un toque porque el pendiente sigue vivo y alguien debe saber por qué. Ninguno toca la antigüedad ni cierra nada. Lo pospuesto tres veces o por tres personas se marca como **atorado** para el jefe.

**Nunca ocultar.** «Ver todo» está en cada pantalla y lleva a la lista completa. La ficha del paciente, el censo y «Hoy en el piso» siguen igual. Leyenda fija y discreta: «Sugerencia de organización. La decisión clínica es del médico.»

**Qué ve el jefe.** Sus prioritarios con estado y tiempos (3 bis), y una tarjeta en su tablero: avance del día (cerrados contra abiertos, por grupo), **atorados** con su motivo, lo que nadie ha tomado y ya está cerca de su hora límite, y los más antiguos (ya existe). Con B, además, quién tiene qué; con C, la carga por residente. Decidir si lleva nombres (pregunta 8).

**Entrega de guardia.** Los prioritarios sin cerrar van al principio de la entrega, con quién lo tenía y por qué no se pudo. Al abrir la entrega, la pendientera aporta un renglón: «Hoy: 31 cerrados, 6 quedan; 2 atorados (motivo)». Las tomas se sueltan al cerrar la entrega; lo que queda pasa a la guardia que recibe con su antigüedad intacta y la marca «viene de la guardia anterior». No cambia quién entrega ni quién cierra.

**Medición (¿sirve?).** Hay línea base desde hoy porque nacimiento y cierre ya se guardan. Antes y después de encender la pendientera, por servicio:
0. Prioritarios del jefe: minutos de marcado a tomado y de marcado a hecho.
1. Horas de nacimiento a cierre, por tipo de pendiente (mediana).
2. Pendientes que pasan de 72 h.
3. Pendientes abiertos a la hora de corte de la entrega, y cuántos se heredan dos guardias seguidas.
4. Preparaciones de «se opera mañana» completas antes de la medianoche.
5. Con B: porcentaje de sugerencias seguidas contra saltadas (si se saltan mucho, el orden está mal y se corrige) y motivos de «no se pudo».
Honestidad: la literatura respalda que se escapa menos; el ahorro de tiempo hay que demostrarlo con estos números. Propongo encenderlo primero con una guardia o por dos semanas alternas para comparar.

---

## 5. Restricciones que se respetan

- **Frontera legal.** Nada se lee, envía ni copia hacia PHEDS ni hacia ningún sistema del Instituto. «Entregar solicitudes» y «hacer envíos» son recordatorios de trabajo en papel; la app solo registra que la persona dijo «hecho».
- **Datos.** Maquetas, pruebas y demostración solo con pacientes ficticios.
- **Apoyo, no decisión clínica.** La sugerencia no oculta pendientes, no bloquea, no cierra nada sola y se puede ignorar con un toque. «Urgente» es una regla de organización del servicio, no un triaje clínico.
- **Antigüedad infalsificable.** Posponer, saltar, tomar y soltar viven en tablas aparte.
- **Varias unidades** (reglas de `CLAUDE.md`): toda tabla nueva con `unidad_id` y `servicio_id` y llave compuesta; políticas filtradas por el servicio de la sesión; horarios y momentos **por servicio** y en la zona horaria de la unidad (sin `'America/Merida'`); nada de configuración de una sola fila ni «el único servicio»; tareas programadas servicio por servicio; cálculo siempre fresco (sin caché de datos); pruebas SQL con dos unidades donde la vecina no ve ni toca tomas ni rutas.
- **Sin borrar.** Tomas y pospuestos se cierran, no se borran.
- **Fricción mínima.** El residente no configura nada. Meta: de abrir la app a la primera tarea, dos toques.

---

## 6. Recomendación

**Enfoque B, por etapas.**

- **Etapa 1 (chica): el prioritario del jefe y la base de A.** «Agregar pendiente prioritario» y «Marcar como prioritario», la franja destacada en ficha, «Hoy en el piso», censo y entrega, «Voy yo» y la tarjeta «Mis prioritarios» del jefe; sirve desde el primer día, aun sin pendientera. Además, momentos del día y orden de camas en Configuración, y la pantalla «Pendientera» con la lista del momento. Ya ordena el pensamiento y se prueba en una semana. Se enciende la medición de línea base.
- **Etapa 2 (mediana): el corazón de B.** Tarjeta «Ahora» con su porqué, tandas, «Lo tomo», «Después», «No se pudo», atorados en el tablero del jefe y renglón en la entrega. Los momentos de la etapa 1 pasan a ser las horas límite del puntaje.
- **Etapa 3 (según datos):** rutinas diarias (revisar pacientes) si Ángel las quiere en la ruta; y, cuando existan, el paso «entregar solicitudes» ligado a las hojas impresas y las horas de cirugía de Quirófano.
- **Etapa 4 (solo si hace falta): piezas de C.** Con duraciones reales medidas en la etapa 2, un aviso de capacidad («hoy no se alcanza antes de las 9 con tres residentes») y, si el equipo lo pide, reparto sugerido. No recomiendo la línea de tiempo con horas por persona hasta tener esos datos.
- **Modelo de lenguaje:** no por ahora. Primero el segundo toque «¿qué es?» en los «Otro»; revalorar con datos reales de cuántos quedan sin clasificar.

Por qué B y no C de entrada: C es lo que la frase de Ángel describe al pie de la letra, pero necesita cuatro datos que hoy no existen y el piso lo rompe varias veces al día. B da la experiencia que él narró («¿ahora qué hago?» → hecho → lo siguiente), funciona con lo que Argus ya sabe y de paso junta los datos que harían posible un C honesto. Por qué no quedarse en A: no resuelve que dos hagan lo mismo ni distingue lo urgente, que son dos de las cinco cosas que hacen «eficiente» a un piso.

---

## 7. Preguntas para Ángel

La opción recomendada va primero.

1. **Cuando hay varios residentes en piso, ¿quién decide quién hace qué?**
   a) La app sugiere y cada quien toca «Lo tomo»; a los demás se les sugiere otra cosa. b) La app reparte sola entre los presentes. c) Todos ven la misma lista y se ponen de acuerdo de palabra.
2. **¿La ruta incluye la rutina diaria que hoy no es pendiente (pasar a revisar a cada paciente, nota de evolución, curaciones de todos los días)?**
   a) Sí, pero en una segunda etapa: usted define las rutinas una vez y la app las genera cada mañana. b) Sí, desde el primer día. c) No: solo pendientes.
3. **Horarios que se cierran (toma de laboratorio, ventanilla de solicitudes y envíos, rayos X, pase de visita, altas): ¿cómo entran?**
   a) Vienen de fábrica con horas típicas y usted las corrige en Configuración. b) Usted las captura desde cero. c) Sin horarios al inicio; solo urgencia y antigüedad. *(En cualquier caso necesito que me dicte las de su hospital.)*
4. **¿Cómo conviene juntar las tareas?**
   a) Mixto: trámites y tomas por tipo de tarea (todos los laboratorios de un tirón); lo de pie de cama, por paciente. b) Siempre por tipo de tarea. c) Siempre por cama, recorriendo el piso en orden.
5. **Entra algo mientras el residente está en otra tarea:**
   a) El prioritario del jefe cambia la pantalla en el acto; lo demás urgente solo avisa arriba y pasa a ser lo siguiente al terminar con el paciente actual. b) Todo lo urgente interrumpe igual que un prioritario. c) Nada interrumpe: también el prioritario espera a que el residente termine.
6. **¿Qué cuenta como urgente y sube al primer lugar?**
   a) Lo propuesto: paciente grave, transfundir, Hb posquirúrgica, ambulancia, lo que falta a quien se opera mañana y lo que usted asigne; usted puede agregar o quitar tipos. b) Solo lo que usted marque, tipo por tipo. c) Además, que cualquier médico pueda marcar un pendiente como urgente al crearlo.
7. **Posponer:**
   a) «Después» libre con un toque; «No se pudo» con motivo de un toque; a la tercera vez queda como atorado para usted. b) Todo posponer pide motivo. c) Posponer libre, sin motivos ni conteo.
8. **¿Qué ve usted en su tablero?**
   a) Avance del día, atorados con motivo y quién tomó qué, con nombres. b) Lo mismo, por guardia, sin nombres. c) Nada nuevo: solo los pendientes más antiguos que ya tiene.
9. **Prioritario del jefe con varios residentes en piso: ¿a quién le toca?**
   a) A todos; el primero que toca «Voy yo» se lo queda, y usted puede dirigirlo a una persona si quiere. Si nadie lo toma en 15 minutos, se le avisa a usted. b) Siempre elige usted a quién. c) Al residente de mayor grado presente.
10. **¿Quién puede usarla?**
    a) Todo residente con acceso, sea o no de la guardia de hoy; quien la abre cuenta como presente. b) Solo la guardia de hoy. c) También médicos de base.
11. **¿Qué se puede marcar como prioritario y quién puede?**
    a) Pendientes nuevos y también los ya existentes; solo usted y su suplente; la pantalla le recuerda cuántos tiene activos. b) Solo pendientes nuevos que usted crea. c) También los médicos de base pueden marcar prioritario.
12. **Modelo de lenguaje para entender los pendientes escritos a mano:**
    a) No por ahora: un segundo toque «¿qué es?» al crear un «Otro». b) Sí, solo para clasificar ese texto, apagado de fábrica y con aviso de no escribir nombres. c) Sí, también para decidir el orden.

Criterios que tomo por omisión si no dice otra cosa: una tanda tomada sin avance se suelta sola a los 45 minutos o al bloquearse la sesión; el nombre en la app sería «¿Ahora qué hago?» (se confirma al ver la maqueta); el aviso por Telegram del prioritario espera a que Telegram exista.

---

## Fuentes

- Plan maestro §2, §4.4, §4.10; especificación del censo §7 y §13; decisiones del 29-nov (ronda nocturna), 30-nov (historial de pendientes; residentes y guardias), 1-dic (urgencias sin cama y entrega; entrevista 4) y 2-dic (ronda de correcciones de Piso). Añadido de Ángel del 2-dic sobre el pendiente prioritario. Migraciones 0013, 0040, 0045, 0073 (marca «del jefe»), 0090 (visto por persona), 0141, 0142, 0153, 0166, 0172, 0174, 0193, 0270. Código: `src/lib/dominio/censo/siguiente-paso.ts`, `etiquetas.ts`, `src/app/(personal)/hoy/HoyEnElPiso.tsx`.
- [Sistema inalámbrico «Hospital at Night», Nottingham](https://nottingham-repository.worktribe.com/file/786786/1/94.full.pdf)
- [Middleton y cols., 2019. Factors influencing task prioritisation by clinicians in hospital during out-of-hours periods](https://www.pubmed.gov/31572921/)
- [A computer-based task management system for junior medical officers during after-hours shifts, MJA 2014](https://www.mja.com.au/journal/2014/200/2/computer-based-task-management-system-junior-medical-officers-during-after-hours)
- [Van Eaton y cols., 2005. Ensayo aleatorizado de un sistema computarizado de pase y entrega (AHRQ PSNet)](https://psnet.ahrq.gov/issue/randomized-controlled-trial-evaluating-impact-computerized-rounding-and-sign-out-system)
- [Westbrook y cols., 2010. Association of interruptions with an increased risk and severity of medication administration errors](https://pubmed.ncbi.nlm.nih.gov/20421552/)
- [A Concise Review of the Home Health Care Routing and Scheduling Problem, 2025](https://jyx.jyu.fi/jyx/Record/jyx_123456789_104915)
- Precios de modelos: tabla de precios de lista de Anthropic, consultada el 2-dic-2026 (copia fechada 3-nov-2026).

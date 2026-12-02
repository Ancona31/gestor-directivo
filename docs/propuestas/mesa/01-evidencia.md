# Mesa de trabajo · 01 · La voz de la evidencia

Auditoría de lo construido en Piso contra los 14 principios de `docs/referencias/servicios-quirurgicos-mexico.md` (§7). 2 de diciembre de 2026, sobre `origin/foundation` en 7c764a3.

**Son propuestas, no decisiones.** Lo que Ángel ya dijo manda. Donde una propuesta toca algo que él dictó, o algo que no se habló, lo digo y queda como pregunta para él.

## Qué revisé y qué no

- Leído: la investigación completa, el principio del servicio, la ronda de correcciones, el reporte de integración, la especificación y las decisiones de la pendientera.
- Capturas vistas: `docs/capturas/integracion-correcciones-piso/` (censo, ficha, ingreso, entrega, tablero, a 390 y 1280) y `docs/capturas/c3-entrega-correcciones/` (Hoy en el piso, tarjeta de paciente grave).
- Código consultado para confirmar: `src/app/(personal)/hoy/HoyEnElPiso.tsx`, `censo/Censo.tsx`, `_piso/Ficha.tsx`, `jefatura/Tablero.tsx`, `src/componentes/censo/salidas/` (entrega), `src/lib/dominio/censo/` (reglas, siguiente paso, etiquetas) y la migración 0042.
- **No corrí la aplicación.** Todo sale de capturas y de lectura de código.
- **«Hoy en el piso» se auditó como está hoy**, antes de la opción B. La maqueta `docs/maquetas/hoy-en-el-piso.html` no está en `foundation` (vive en el commit 5369184, rama `c5-maquetas-hoy`) y la versión 2 que pidió Ángel todavía no existe. Varias fallas de abajo las corrige la opción B; lo marco.
- La pendientera no está construida: la juzgo por su especificación.

Los números de las capturas son de la demo sembrada (ficticia): 44 pacientes, 121 pendientes abiertos, 8 caderas con reloj.

---

## 1. Tabla: principio × cumplimiento

| # | Principio | Hoy | Evidencia en la app |
|---|---|---|---|
| 1 | Primero lo que acerca a quirófano o a casa | **A medias** | La ficha sí: un solo botón grande «Completar protocolo · faltan 4» (`siguiente-paso.ts`). Hoy en el piso no: «Pendientes del piso» son 15 renglones por tipo ordenados por cantidad (Rayos X 28, ECG 13, VPA 12…); nada dice cuál deja listo a un paciente. Lo cubre el puntaje de la pendientera (§3.3). |
| 2 | Reloj del adulto mayor con fractura a la vista | **A medias** | Existe (decisión del 1-dic): marca en el censo (`MarcaCadera`), reloj en la ficha y cifra en el tablero del jefe («8 caderas con reloj · 3 pasadas de 48 h»). **No está en Hoy en el piso**, que es adonde llega el personal, **ni en la tarjeta de la entrega**: la paciente de 86 años con pertrocantérea muestra «Espera cama · 8 h» pero no su reloj. En el censo es un reloj de 12 px, gris hasta las 24 h. En el censo de teléfono (390-01) la paciente de 88 años con S72.0 y 3 días no muestra reloj en el renglón. |
| 3 | Nada depende de la memoria | **A medias** | Bien: los pendientes de protocolo nacen solos al ingresar, lo no hecho se hereda, la antigüedad no se falsea, «Preparar para mañana» tiene sus casillas. Falta: el pendiente no tiene dueño ni hora (lo cubre la pendientera: tomas y momentos); lo diario (nota, curación, vigilancia del adulto mayor) no existe; «Listo hace 5 días» no le toca a nadie. |
| 4 | Todo lo que se pide se cierra | **A medias** | Laboratorios sí cierran el ciclo: «Pedir» → «¿Ya se tomaron?» → se cierra al capturar valores, y los valores fuera de rango mueven el semáforo (0042, `reglas.ts`). ECG, tele de tórax, radiografías, VPO y VPA son una sola casilla: no distingue pedido, hecho y visto. **No hay interconsulta como pendiente**: vive como «Otro» o como condición de programar («Valoración por otro servicio · pidió Cardiología»), sin «pedida / contestada». Lo viejo sí sube: alerta de 72 h al jefe. |
| 5 | Pocos avisos, cada uno pide algo concreto | **No** | Hoy en el piso a 390 px: antes de la primera cosa que se puede tocar hay tres textos en naranja (sobreocupación, esperando cama, fuera de la unidad), cinco nombres de la guardia y el estado de la entrega; ninguno pide una acción. Tarjeta «Ocupación» del tablero: seis textos naranjas. Renglón del censo: hasta cuatro marcas junto al nombre, más semáforo, chip de estado y chips de pendientes. Y la etapa 1 de la pendientera agrega un aviso que tapa la pantalla, a todos los residentes, cada hora, de día y de noche (§2.4). |
| 6 | No interrumpir: ordenar | **A medias** | Hoy nada interrumpe: no hay ventanas ni notificaciones. Pero tampoco ordena: las listas van por tipo y por cantidad. El aviso del prioritario será la primera interrupción de la app. |
| 7 | La prioridad la calcula el sistema | **Sí** | Quien captura no elige prioridad; «Del jefe» solo lo pone el jefe. Riesgo futuro: el prioritario no tiene tope («No hay tope duro», §2.3). |
| 8 | Mostrar poco a la vez | **No** | Hoy en el piso: cinco secciones y 15 tipos. Concentrado de la entrega: 76 pendientes en una sola lista. Censo de teléfono: pestañas, buscador, cinco filtros y tres tarjetas de números antes del primer paciente, que empieza a media pantalla. La ficha sí cumple. Lo cubren la tarjeta «Ahora» y la opción B. |
| 9 | Lo correcto, lo más fácil a las 4 a. m. | **A medias** | Bien: casillas de un toque, un botón principal, embudos de opciones cerradas, «Faltan 7 · Ir al resumen» en el ingreso. Mal: el ingreso son 15 preguntas; ignorar un pendiente no cuesta nada ni pide motivo (lo cubre «Después / No se pudo»). |
| 10 | Capturar una vez y reutilizar | **Sí** | Lo capturado al ingresar arma el censo, la ficha, el texto de la entrega («Femenino de 84 años. Ingresó… Tiene… Le falta…») y el tablero. Único hueco: la hora de llegada a urgencias solo se pregunta si queda sin cama, y de ella sale el reloj de cadera (pregunta abierta desde el 1-dic). |
| 11 | Entrega que se arma sola, con estructura fija | **A medias** | Se arma sola y bien. La estructura es administrativa: ingresos, posoperados, altas, prealtas, detenidos, fuera, laboratorios (`EntregaGuardia.tsx`). **No hay sección de graves** ni van primero; no existe «qué puede pasar y qué hacer»; **quien recibe no confirma** (cierra la guardia que entrega). La entrega recorre 20 de 44 pacientes. |
| 12 | Paquete diario del adulto mayor | **No** | No hay nada de dolor, movilización, estado mental, piel, tromboprofilaxis ni alimentación. Lo único diario es «Actualizar hoy» (sigue igual / mejoró / empeoró / ya puede irse) para pacientes en evolución o en otro servicio. |
| 13 | Cada paciente muestra qué le falta y por qué espera | **A medias** (lo mejor logrado) | Qué le falta: ficha, tarjeta de entrega («Le falta: VPA, ECG…») y tablero. Por qué espera: «Programación condicionada · Falta: Material no disponible», y alta demorada con causa de un toque. Falta: «Listo hace 5 días» sin motivo (sala, tiempo quirúrgico); las causas no siguen el catálogo oficial; y «Por programar · 11» aparece en la lista de pendientes de un R1, que no programa. |
| 14 | Lista corta, en el momento y medida | **A medias** | «Preparar para mañana» es corta (3–4 casillas) y aparece cuando toca. No se mide si se usa nada, ni se le devuelve al equipo (la medición de §3.9 es para el jefe y aún no existe). |

Resumen: **2 sí, 9 a medias, 3 no** (avisos, mostrar poco, paquete del adulto mayor).

---

## 2. Propuestas, por prioridad

Tamaño: chico (días), mediano (una entrega), grande (varias). «Cubierta» = ya decidida; solo se anota el ajuste.

### Las cinco principales

**1. Presupuesto de avisos: tres señales de color por pantalla, y el prioritario sin ventana cada hora.**
- Problema: cada aviso adicional baja 30 % el caso que se le hace a todos (Ancker 2017); se descarta del 49 al 96 % (van der Sijs 2006); un recordatorio en pantalla mejora la conducta 4.2 % (Shojania 2009). Hoy la portada del piso abre con tres naranjas que no piden nada.
- Qué cambia: el color (rojo o naranja) queda solo para lo que pide una acción ahora; el resto va en gris. Del prioritario se conserva lo que dijo Ángel (aviso a todos y realerta a la hora), pero la repetición de cada hora deja de tapar la pantalla: la franja fija cambia a «lleva 2 h sin resolver».
- A quién: residentes e internos sobre todo.
- Tamaño: chico. Es regla de diseño más un ajuste a §2.4 antes de construirla.
- Riesgo: **toca palabras de Ángel.** Él dijo «en una hora, volver a soltar la alerta»; que se repita cada hora, de día y de noche, es criterio sin confirmar (pregunta 6 de §12). Hay que preguntarle; no se cambia sin él. Añadir un tope suave al número de prioritarios abiertos (el contador ya está previsto): cuando se deja elegir, 77 % termina en «alta prioridad» (Cheng 2020).

**2. El reloj de cadera en Hoy en el piso y en la entrega, con nombres.**
- Problema: operar después de 48 h duplica las complicaciones (GPC IMSS-236-14); México está en 116–144 h (Viveros-García); lo que movió la cifra en Inglaterra fue medirla y enseñarla (Neuburger 2015). El dato ya existe en la app, pero donde llega el residente no se ve.
- Qué cambia: en «Requiere atención» de Hoy, un renglón «Caderas sin operar: 8 · 3 pasaron de 48 h» que abre la lista por horas con lo que le falta a cada una; y el reloj como chip en la tarjeta de la entrega y en el renglón del censo de teléfono.
- A quién: residentes, médicos de base y jefe.
- Tamaño: chico a mediano (el cálculo existe: `relojMeta`).
- Riesgo: un rojo más. Debe entrar dentro del presupuesto de la propuesta 1, no sumarse. Si la cadera espera por material o sala, decirlo junto al reloj, o la lista reprocha lo que no está en manos del residente. Pedir que la maqueta v2 de la opción B lo incluya.

**3. Entrega con estructura clínica: graves primero, «qué vigilar» y «recibido».**
- Problema: la entrega estructurada bajó 23 % los errores sin alargarse (Starmer 2014); lo que más se omite son tareas pendientes y qué esperar (Horwitz 2008; Arora 2005); SAER es obligatorio (Acción Esencial 2); con el descanso posguardia hay más relevos (boletín IMSS 087/2026). Hoy un paciente grave no tiene sección propia y la guardia que recibe no deja constancia.
- Qué cambia: la entrega abre con «Graves» (después de los prioritarios del jefe, ya decididos); cada tarjeta de grave o posoperado ofrece un toque opcional «Qué vigilar» con opciones cerradas; el concentrado enseña primero lo que cierra pronto o deja listo a alguien, y «ver los 76» debajo; alguien de la guardia que recibe toca «Recibido».
- A quién: residentes de las dos guardias; el jefe gana trazabilidad.
- Tamaño: mediano.
- Riesgo: alargar la entrega. «Qué vigilar» tiene que ser opcional y de un toque. Cambia el orden que Ángel aprobó el 29-nov y la regla «cierra la guardia que entrega»: «Recibido» sería un paso aparte que no cierra nada. **Preguntarle.**

**4. Cerrar el ciclo de lo que se pide: interconsulta «pedida → contestada».**
- Problema: del 20 al 62 % de los resultados de hospitalizados quedan sin seguimiento (Callen 2011); 29.8 % de las suspensiones fueron por el médico: valoración no pedida, laboratorio sin interpretar, sangre no solicitada (Aguirre-Córdova 2003); el caso de la CNDH empezó con un laboratorio que nadie comentó. Ángel: el piso se atora «con interconsultas pendientes».
- Qué cambia: «Interconsulta a…» pasa a ser un pendiente rápido con dos pasos, como ya hacen los laboratorios (al marcar «pedida» nace «¿ya contestaron?»); VPO y VPA usan el mismo mecanismo.
- A quién: residentes e internos (dejan de recordar a quién se le pidió qué); jefe (ve qué servicio tarda).
- Tamaño: mediano. Reutiliza el encadenado existente.
- Riesgo: más toques. Solo para lo que depende de un tercero; ECG y radiografías se quedan en una casilla. La pendientera ya prevé los relevos pedir → tomar; esto lo extiende, no lo duplica.

**5. Paquete diario del adulto mayor con fractura: seis toques, una vez al día.**
- Problema: 47 % de delirium y 18–34 % de úlceras por presión en un hospital público mexicano (Viveros-García 2021); el paquete diario reduce el delirium cerca de la mitad (Hshieh 2015; Marcantonio 2001) y lo pide la GPC IMSS-236-14; en el caso de la CNDH enfermería anotó confusión durante días y nadie actuó.
- Qué cambia: los pacientes con reloj de cadera llevan un renglón «Revisión del día · 0 de 6» (dolor, se movilizó, despierto y orientado o «apagado», piel, tromboprofilaxis, comió o está en ayuno); lo marcado «confundido» o «apagado» sale en la entrega.
- A quién: el paciente; residentes e internos; médicos de base.
- Tamaño: mediano a grande.
- Riesgo: el más alto de la lista. Una lista impuesta se palomea sin hacer y no sirve (Urbach 2014; Bergs 2014). **No se habló con Ángel**: es decisión suya si existe, qué seis cosas y quién la llena. Si acepta, que sea la primera «rutina diaria» de la etapa 3 de la pendientera (ya aceptada, 2a), no una función aparte, y que se mida si se usa.

### Las demás

**6. «A un paso de estar listos», para el residente.** La cuenta «listos / no listos y qué les falta» está decidida para el tablero del jefe (§3.8). Propuesta: que el residente vea en Hoy el renglón «A un paso: 4 pacientes», que es lo que más mueve el servicio según Ángel. Beneficia a residentes. Chico (misma lectura). Riesgo: bajo; **parcialmente cubierta** por la pendientera y «Listos para programar».

**7. Lo que no está en manos del residente sale de su lista.** «Por programar · 11» y lo condicionado por material aparecen entre los pendientes de un R1. La causa más frecuente de suspensión es falta de tiempo quirúrgico (24.7 %, Vázquez-Espinoza 2026) y el IMSS tiene catálogo oficial de motivos (2430-003-006). En pantalla: esos renglones pasan a una línea gris «Esperan por: sala 7 · material 1 · otro servicio 2», y el jefe pone el motivo de un toque a quien lleva días listo. Beneficia a residentes (lista creíble) y jefe (causas medibles). Mediano. Riesgo: roza Quirófano, que está en espera; aquí solo es el motivo de la espera, no la agenda.

**8. Ingreso corto de madrugada.** Son 15 preguntas; el cansado pospone y elige lo que cuesta menos (Persson 2019; Hsiang 2019). «Ir al resumen» y «Preguntas pendientes del ingreso» ya existen. Propuesta: que lo no indispensable para crear al paciente y su protocolo vaya después del resumen por omisión. Beneficia a residentes e internos. Chico a mediano. Riesgo: edad y comorbilidades disparan reglas (valoraciones); no pueden diferirse.

**9. Hora de llegada a urgencias en todo ingreso por urgencias.** Hoy solo se pregunta si queda sin cama, y el reloj de cadera cuenta desde la llegada (decisión del 1-dic): sin ella el reloj marca de menos. Un toque: «Acaba de llegar» o poner la hora. Beneficia a jefe y paciente. Chico. Riesgo: una pregunta más (choca con la 8); es pregunta abierta desde el 1-dic.

**10. Ayuno que no se queda puesto.** La GPC señala el ayuno prolongado como causa de desnutrición; cada cirugía diferida suele ser otro ayuno. Propuesta: cuando una cirugía con «Indicar ayuno» marcado se suspende o cambia de fecha, nace solo el pendiente «Retirar ayuno». Beneficia al paciente y a residentes. Chico. Riesgo: depende de cómo quede registrada la suspensión cuando exista Quirófano; hoy solo con lo que Piso ya guarda.

**11. Larga estancia aparte, con su nota de revisión.** El procedimiento 2660-003-056 pide nota de revisión cada 5 días y análisis del jefe; Ángel pidió que no dominen la prioridad ni los promedios. Propuesta: marca «Larga estancia» y un pendiente automático cada 5 días. Beneficia a médicos de base y jefe. Chico a mediano. **Parcialmente cubierta** (§3.8 los separa en el tablero; el puntaje no da puntos por estancia).

**12. Devolverle el resultado al equipo.** Nadie mide si las listas se usan, y sin eso fracasan (Catchpole y Russ 2015; Pronovost 2006). Propuesta: una pantalla semanal para todos, por guardia y no por persona: caderas operadas antes de 48 h, pendientes cerrados antes del corte, entregas cerradas. Beneficia a todos. Chico a mediano, encima de la medición de §3.9. Riesgo: que se sienta vigilancia; por eso por guardia.

Total: 12 propuestas.

---

## 3. Qué quitar o esconder

Simplificar es la mejora más barata. Por pantalla:

**Hoy en el piso**
- Los cinco nombres de la guardia en el encabezado (tres líneas en el teléfono): dejar «Guardia B» y los nombres al tocar.
- «Entrega de hoy: pendiente · la cierra la Guardia B» fuera de la ventana de entrega, si se sigue mostrando: el botón ya se esconde, el texto también.
- «Cómo va la guardia» (siete contadores): ninguno se puede tocar para hacer algo. Va en la entrega y en el tablero. No está en la lista de lo que Ángel quiere ver de primera instancia.
- Los tipos con 0 pendientes: **ya decidido**.
- Las marcas azules «17 nuevos», «10 nuevos»: lo nuevo no es lo urgente; sobran en cuanto la lista esté ordenada.
- «Por programar» y «A cargo de otro servicio» dentro de los pendientes del residente (propuesta 7).

**Censo en el teléfono**
- Las tres tarjetas de números (44 / 12 / 2): repiten el encabezado y empujan al primer paciente a media pantalla.
- El filtro «Sin act.»: ya está en Hoy como «Sin actualizar hoy».
- Marcas junto al nombre: tope de tres.

**Entrega de guardia**
- Portadas de secciones vacías: hoy se muestran «aunque esté vacía»; cada una es un «Siguiente» de más.
- El concentrado como lista completa de 76: primero lo importante, el resto plegado.

**Tablero del jefe** (fuera de piso, lo anoto por coherencia)
- Seis textos naranjas en «Ocupación»: tres como máximo.

**Pendientera, antes de construirla**
- La realerta que tapa la pantalla cada hora, sobre todo de noche (propuesta 1).
- En el teléfono, el registro de relevos y la línea del equipo ya van plegados: que sigan así; una sola tarjeta a la vista.

No propongo quitar nada de lo que Ángel pidió expresamente: columnas colapsables, filtros por columna y «Mi vista» ya están confinados a quien los busca.

---

## 4. Lo que ya está cubierto por decisiones tomadas

| Necesidad | Dónde está decidida |
|---|---|
| Ordenar por lo que acerca a cirugía o a egreso; el porqué en una línea | Pendientera opción B, puntaje y razones (§3.3) |
| Una cosa a la vez | Tarjeta «Ahora» (§3.5) |
| Dueño y hora de cada pendiente | Tomas y momentos del día (§2.1, §3.4) |
| Posponer con motivo; lo atorado sube al jefe | «Después», «No se pudo», atorado (§3.4) |
| Lo urgente arriba; quitar los tipos en 0; listos sin fecha a la vista | Hoy en el piso opción B y «Listos para programar» |
| Prioridad que no elige quien captura | Prioritario solo del jefe o suplente (§2.3) |
| Prioritarios al principio de la entrega | §2.3, punto 8 |
| Listos / no listos y qué les falta; larga estancia aparte | Tablero (§3.8) |
| Medición con línea base | §3.9 (solo para el jefe) |
| Rutinas diarias | Etapa 3, aceptada (2a) |
| Imprimir la solicitud con lo ya capturado | Formatos imprimibles (los siete) |

## 5. Para preguntarle a Ángel

1. La realerta del prioritario: ¿ventana cada hora de día y de noche, o una vez a la hora y después solo la franja? (propuesta 1; es la pregunta 6 de §12).
2. ¿La entrega abre con los graves, y la guardia que recibe toca «Recibido»? (propuesta 3).
3. ¿Quiere una revisión diaria del adulto mayor con fractura? ¿Qué seis cosas y quién la llena? (propuesta 5; no se habló).
4. ¿La hora de llegada a urgencias en todo ingreso por urgencias? (propuesta 9; abierta desde el 1-dic).
5. ¿Los motivos de espera con el catálogo oficial de suspensión del IMSS, o con sus propias palabras? (propuesta 7).

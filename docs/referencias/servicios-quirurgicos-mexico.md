# Cómo funciona un servicio quirúrgico hospitalario en México — contexto para quien diseña Argus

Investigación documental en fuentes públicas abiertas, consultadas el **2 de diciembre de 2026**. No se entró a ningún sistema, intranet ni portal con usuario del IMSS ni de otra institución; solo se leyeron normas, guías, boletines y artículos publicados. No contiene datos de pacientes.

**Esto es contexto, no decisiones.** Sirve para que quien diseña (sobre todo la pendientera inteligente) entienda el terreno. Qué se construye y cómo lo decide el Dr. Ángel. Lo que él ya explicó sobre qué mueve al servicio está en [`principio-del-servicio-quirurgico.md`](../especificacion/origen/principio-del-servicio-quirurgico.md) y manda sobre este documento.

Cómo leer las etiquetas:

- **[MX]** evidencia o norma de México. **[LATAM]** de Latinoamérica. **[INT]** internacional (casi siempre Estados Unidos, Canadá, Reino Unido, Europa o Australia: hospitales con más recursos; se traslada con cuidado).
- **[Inferencia]** conclusión de quien redactó, no dicha por la fuente.
- **[Práctica]** descripción general de cómo suele trabajarse, sin fuente escrita encontrada: **Ángel la corrige**.

Los indicadores institucionales (CAISN, CUMAE, infecciones) ya están procesados en [`docs/indicadores/`](../indicadores/README.md); aquí solo se enlazan.

---

## Resumen de una página (para leer en cinco minutos y corregir)

**Dr. Ángel: esto es lo que encontramos. Tache lo que no sea cierto en su servicio.**

1. **Lo que mueve al servicio es operar.** La literatura mexicana coincide con lo que usted dijo: cuando la cirugía se retrasa, casi nunca es por el estado del paciente. En el único estudio multicéntrico mexicano de fractura de cadera que encontramos, la espera fue de **140 a 144 horas (casi seis días)** y las causas principales fueron **falta de material y falta de espacio en quirófano**; otra causa evitable fue pedir estudios que no cambian la conducta (ecocardiograma de rutina, esperar por aspirina).
2. **La meta que todos reconocen para la cadera del adulto mayor es operar en 24 a 48 horas.** Lo dice la guía del IMSS (IMSS-236-14), la guía inglesa y la estadounidense. Pasar de 48 horas se asocia con más del doble de complicaciones (úlceras, neumonía, infección urinaria, trombosis) y con más muertes al año. Operar todavía más rápido (6 horas) no baja la mortalidad, pero sí el delirium.
3. **El adulto mayor «se queda» por omisiones pequeñas que se suman:** nadie revisó el laboratorio, faltó una nota, enfermería anotó que estaba confundido y nadie actuó, no se movilizó, no se habló con la familia del egreso. En un hospital público mexicano, **47 % de los pacientes con fractura de cadera tuvieron delirium y 18 a 34 % úlceras por presión**. Lo que funciona en el mundo es un paquete fijo que se revisa diario (dolor, movilización, mente, piel, trombosis, alimentación, plan de egreso) y medirlo.
4. **La mayoría de los errores en piso son cosas que no se hicieron**, no cosas mal hechas. Entre 20 y 62 % de los resultados de estudios de pacientes hospitalizados se quedan sin que nadie les dé seguimiento, según una revisión internacional. La entrega de guardia es el momento donde más se pierde información.
5. **El cansancio sí cambia lo que el médico decide.** Con guardias de 24 horas o más los internos cometieron 36 % más errores graves; al final del turno, cirujanos ortopedistas suecos programaron cerca de la mitad de cirugías que al inicio. Acortar horarios por sí solo no ha mejorado los resultados: lo que ayuda es que el sistema sostenga lo que la memoria cansada ya no sostiene. La norma mexicana (NOM-001-SSA-2023) permite hasta dos guardias por semana y 80 horas; el IMSS anunció en febrero de 2026 el descanso obligatorio después de la guardia.
6. **Qué herramientas sí tienen pruebas:** la entrega de guardia estructurada (I-PASS: 23 % menos errores sin alargar la entrega), la lista electrónica que arma sola el censo y la entrega (mitad de pacientes olvidados en el pase de visita), la hoja de «metas del día» por paciente, y las listas de verificación **cuando de verdad se usan**.
7. **Por qué fracasan:** demasiados avisos (cada aviso extra baja 30 % el caso que se le hace a todos; los médicos descartan entre la mitad y casi todos), tener que capturar lo mismo dos veces, e imponer la lista sin que el equipo la haga suya.

**Lo que no pudimos documentar** y solo usted sabe: quién hace qué por grado de residente en su servicio, los horarios reales del pase de visita y de la entrega, y qué tan seguido falta material, sangre o tiempo de quirófano. Las cifras mexicanas son de pocos hospitales; no hay un dato nacional de espera quirúrgica.

Al final hay **14 principios de diseño** derivados de todo esto. Son propuestas con su fuente; usted decide cuáles aplican.

---

## 1. Cómo se mueve un servicio quirúrgico hospitalario en México

### 1.1 El camino del paciente

[Práctica + normas citadas] En traumatología y ortopedia de un hospital público, el recorrido típico es:

1. **Urgencias.** Llega, se clasifica, se diagnostica y se inmoviliza. La norma dice que el paciente **no debe permanecer más de 12 horas en urgencias por causas atribuibles a la atención médica**, y en ese lapso debe tener diagnóstico presuntivo, manejo y pronóstico ([NOM-027-SSA3-2013, numeral 5.6](https://dof.gob.mx/nota_detalle_popup.php?codigo=5312893)) [MX]. El indicador institucional equivalente (más de 12 h en segundo nivel, más de 8 h en tercer nivel) está en [`fichas/CAISN-01.md`](../indicadores/fichas/CAISN-01.md) y [`fichas/CUMAE-02.md`](../indicadores/fichas/CUMAE-02.md).
2. **Hospitalización (piso)** cuando hay cama. Si no hay, el paciente queda a cargo del servicio pero físicamente en urgencias, y su protocolo avanza más lento (la «bola de nieve» que describió Ángel).
3. **Protocolo prequirúrgico:** laboratorios, radiografías, electrocardiograma, valoración preoperatoria de medicina interna y valoración preanestésica, sangre disponible, consentimiento, material solicitado. Para mayores de 60 años, la guía mexicana de valoración preoperatoria considera indispensables hemoglobina, tiempos de coagulación, glucosa, urea, creatinina, química sanguínea, tele de tórax y electrocardiograma (así la cita la [Recomendación 122/2023 de la CNDH](https://www.cndh.org.mx/sites/default/files/documentos/2023-08/REC_2023_122.pdf), párrafo 46) [MX].
4. **Programación.** En el IMSS es un acto formal y colegiado: la «programación quirúrgica (colegiada)» organiza las cirugías electivas en las salas disponibles «minimizando el riesgo de cancelación o suspensión, tomando en cuenta el tiempo promedio por tipo de cirugía y la lista de espera», y de ahí sale el «programa diario de operaciones» ([Procedimiento IMSS 2430-003-006](https://www.imss.gob.mx/sites/all/statics/pdf/procedimientos/2430-003-006.pdf), definición 4.80 y Etapa IV; es el de tercer nivel) [MX].
5. **Quirófano**, con la Lista de Verificación para la Seguridad de la Cirugía en sus tres fases (entrada, pausa quirúrgica, salida), obligatoria por las [Acciones Esenciales para la Seguridad del Paciente, Acción 4](https://dof.gob.mx/nota_detalle_popup.php?codigo=5692439) [MX].
6. **Posoperatorio** en piso: dolor, herida, movilización, tromboprofilaxis, rehabilitación.
7. **Egreso**, con un documento que por norma lleva diagnósticos, resumen, medicación, **pendientes**, plan y pronóstico (Acciones Esenciales, Acción 2) [MX]. El procedimiento de hospitalización del IMSS habla de **prealta** y pide al jefe de servicio supervisarla «a fin de dotar de unidades a los servicios con mayor demanda» ([2660-003-056](https://www.imss.gob.mx/sites/all/statics/pdf/procedimientos/2660-003-056.pdf), política 5.2.25) [MX].

En palabras del glosario institucional, casi toda la cirugía de trauma de piso es «cirugía no concertada programada»: no se agenda con antelación, pero se programa lo antes posible (ver [`docs/indicadores/README.md`](../indicadores/README.md)).

### 1.2 Quién hace qué

Lo que sí está escrito en el procedimiento de hospitalización de segundo nivel del IMSS ([2660-003-056](https://www.imss.gob.mx/sites/all/statics/pdf/procedimientos/2660-003-056.pdf), políticas 5.2.22 a 5.2.48) [MX]:

| Quién | Qué le toca según el procedimiento |
|---|---|
| **Jefe de servicio** | Coordina el proceso de hospitalización; supervisa prealta y alta; hace **pase de visita conjunta** «con la periodicidad que considere necesaria»; **analiza los casos de estancia prolongada** y gestiona su solución. |
| **Médico de base** (médico no familiar) | Atención integral; **nota médica al menos una vez por jornada** y **nota de revisión cada 5 días** en estancia prolongada; indicaciones legibles y firmadas; **contesta las interconsultas dentro del turno** en que se le asignan; participa en el pase de visita conjunta. |
| **Equipo de salud** (medicina, enfermería, trabajo social, nutrición, administrativos) | Ejecuta las indicaciones de prealta; integra el expediente; hace **enlace de turno** «para verificar la calidad de atención e información relevante para su seguimiento». |
| **Enfermería** | La jefe de piso participa en mantener al día el listado de pacientes; registros clínicos por turno y entrega de turno (anexos de registros de enfermería del procedimiento). |
| **Dirección / subdirección** | Pase de visita conjunta al menos una vez por semana; gestiones para casos de estancia prolongada. |

«Estancia prolongada» se define ahí como la que supera el valor de referencia del Manual Metodológico de Indicadores Médicos para ese tipo de hospital (definición 4.8).

**Residentes e internos.** La [NOM-001-SSA-2023](https://dof.gob.mx/nota_detalle_popup.php?codigo=5720561) [MX] dice que el residente trabaja bajo «dirección, asesoría y supervisión» del profesor titular, el jefe de servicio y los médicos adscritos (9.1), con asesoría permanente también durante las guardias (9.3), y que el programa operativo de cada sede debe describir la «recepción y entrega de servicios» y el horario de guardias (Apéndice A, A.10). **La norma no reparte tareas por grado.** [Práctica, a corregir por Ángel] Lo habitual es una escalera: el interno y el R1 cargan con el trabajo de piso (notas, solicitudes, recoger resultados, curaciones, tramitar interconsultas y estudios), el R2–R3 resuelve urgencias y ayuda o hace cirugía de complejidad media, y el R4 coordina al equipo, arma la propuesta de programación y responde ante los adscritos. No encontramos un documento público que lo fije para ortopedia.

**Trabajo social** aparece en el equipo de salud y en las jornadas quirúrgicas del IMSS ([boletín 595/2026](https://www.imss.gob.mx/sites/all/statics/i2f_news/IMSS.%20Bolet%C3%ADn.%20595.pdf)) [MX]. Su papel con el adulto mayor (localizar a la familia, red de apoyo, egreso) es práctica conocida; no hallamos un estudio mexicano que mida cuánto retrasa el egreso la falta de red familiar, solo notas de prensa y tesis.

### 1.3 Turnos, guardias, pase de visita y entrega

- **Turnos:** matutino, vespertino, nocturno y jornada acumulada; los detalles del IMSS están en [`imss-festivos-y-jornada-acumulada.md`](imss-festivos-y-jornada-acumulada.md).
- **Guardias de residentes** ([NOM-001-SSA-2023, numeral 7](https://dof.gob.mx/nota_detalle_popup.php?codigo=5720561)) [MX]: máximo **dos por semana**, con al menos **tres días** entre una y otra; si se usa otro esquema, el promedio anual no puede pasar de **80 horas semanales** incluida la jornada. En días hábiles la guardia empieza al terminar el turno matutino y acaba al iniciar el siguiente; en sábado, domingo y festivo dura 24 horas. El numeral 7.3 dice que quien termina guardia en día hábil **continúa con las actividades del turno matutino**. El residente puede usar el área de descanso «cuando la carga de trabajo lo permita» (7.5) y tiene derecho a alimentación en jornada y guardias (9.13). La página del DOF que abrimos no muestra la fecha de publicación; otras fuentes la dan en marzo de 2024.
- **Cambio reciente en el IMSS:** el [boletín 087/2026](https://www.imss.gob.mx/sites/all/statics/i2f_news/IMSS.%20Boletin%20087.%20IMSS%20protege%20la%20salud%20f%C3%ADsica%20y%20mental%20de%20residentes%20con%20descanso%20obligatorio%20de%2024%20horas%2C%20Zo%C3%A9%20Robledo.pdf) (17 de febrero de 2026) anuncia que se eliminaron las guardias mayores de 24 horas y la posguardia, con descanso obligatorio de 24 horas para internos y residentes [MX]. No encontramos el lineamiento escrito, solo el boletín y notas de prensa. [Inferencia] Si se cumple, hay **más relevos** entre médicos, y por tanto la entrega de guardia pesa más que antes.
- **Pase de visita:** el procedimiento solo regula la «visita conjunta» de directivos. [Práctica] El pase de visita diario del servicio (temprano, con residentes y adscritos, donde se decide el plan del día y de donde salen los pendientes) no está descrito en una fuente pública.
- **Entrega de guardia:** es obligatoria y debe ser **estructurada** por las Acciones Esenciales (Acción 2), que nombran la técnica SAER (Situación, Antecedentes, Evaluación, Recomendación; SBAR en inglés) para cambios de turno y traslados ([DOF, acuerdo de 2023](https://dof.gob.mx/nota_detalle_popup.php?codigo=5692439)) [MX].

---

## 2. Objetivos y metas reconocidos

### 2.1 Oportunidad quirúrgica en fractura de cadera del adulto mayor

| Fuente | Qué dice | Tipo |
|---|---|---|
| [GPC IMSS-236-14, guía de referencia rápida](https://www.imss.gob.mx/sites/all/statics/guiasclinicas/236GRR.pdf) (guía completa: [236GER](https://www.imss.gob.mx/sites/all/statics/guiasclinicas/236GER.pdf)) | «El retraso de la cirugía más de 48 horas se ha demostrado que se asocia con más del doble el número de complicaciones postoperatorias» (úlceras por presión, neumonía, infección urinaria, trombosis, embolia), frente a la cirugía temprana «entre las 24 a 36 horas del trauma», que se asocia a menor mortalidad a 30 días, **siempre que el paciente esté estabilizado**. | [MX] guía |
| [NICE CG124](https://www.nice.org.uk/guidance/cg124/chapter/1-Guidance), recomendación 1.2.1 | Operar **el día del ingreso o al día siguiente**, en lista de trauma programada. (La página bloqueó la descarga; el texto se leyó en el resultado del buscador.) | [INT] guía, Reino Unido |
| [AAOS 2021](https://aaos.org/aaos-home/newsroom/press-releases/aaos-updates-guideline-management-hip-fractures-in-older-adults) | Cirugía **dentro de 24 a 48 horas** del ingreso. (Leído en el comunicado, no en la guía completa.) | [INT] guía, EE. UU. |
| [Klestil 2018](https://pubmed.ncbi.nlm.nih.gov/30224765/) | 28 estudios, 31,242 pacientes: operar **antes de 48 h** se asocia con 20 % menos riesgo de morir en 12 meses (RR 0.80). Con corte de 24 h la diferencia no alcanzó significancia. Menos complicaciones (8 % contra 17 %). | [INT] metaanálisis de estudios observacionales |
| [Moja 2012](https://pubmed.ncbi.nlm.nih.gov/23056256/) | 35 estudios, 191,873 pacientes: cirugía temprana, menos muerte (OR 0.74) y **la mitad de úlceras por presión** (OR 0.48). | [INT] metaanálisis |
| [Pincus 2017](https://pubmed.ncbi.nlm.nih.gov/29183076/) | 42,230 pacientes en Ontario: esperar **más de 24 h** se asocia con más mortalidad a 30 días (6.5 % contra 5.8 %) y más complicaciones. | [INT] cohorte |
| [HIP ATTACK, 2020](https://pubmed.ncbi.nlm.nih.gov/32050090/) | Ensayo con 2,970 pacientes: operar en 6 h contra 24 h **no cambió la mortalidad** (9 % contra 10 %) ni las complicaciones mayores; hubo menos delirium (9 % contra 12 %, según resúmenes del ensayo). | [INT] ensayo aleatorizado |
| [Al-Ani 2008](https://pubmed.ncbi.nlm.nih.gov/18594090/) | Operar después de 36–48 h reduce la probabilidad de volver a vivir de forma independiente (OR 0.44 y 0.33); las úlceras por presión aumentan con cada corte de espera (OR 2.2, 3.4 y 4.3 a las 24, 36 y 48 h). | [INT] cohorte, Suecia |

**Lectura honesta:** casi toda la evidencia es observacional (los pacientes que esperan más suelen estar más enfermos). El único ensayo grande muestra que correr a 6 horas no salva vidas frente a 24 horas. Lo que la evidencia sostiene con firmeza es **no pasar de 48 horas sin motivo médico**. Un estudio mexicano pequeño no encontró relación entre días de espera y mortalidad ([Rivera-Zarazúa 2021](https://www.scielo.org.mx/pdf/aom/v35n2/2306-4102-aom-35-02-193.pdf), 96 pacientes) [MX]; por tamaño no contradice lo anterior.

**Dónde está México** [MX]:

- [Viveros-García 2022, editorial](https://www.medigraphic.com/pdfs/orthotips/ot-2022/ot224a.pdf): un estudio multicéntrico mexicano en dos etapas (2018 y 2019) reportó demora quirúrgica de **140 y 144 horas**, «siendo las principales causas ajenas al estado del paciente (falta de material o de espacio disponible en quirófano)». Señala como demoras innecesarias el ecocardiograma de rutina y esperar por aspirina o clopidogrel.
- [Viveros-García 2021](https://www.scielo.org.mx/pdf/aom/v35n2/2306-4102-aom-35-02-181.pdf) (Hospital Regional ISSSTE León, 83 pacientes): con un equipo de ortogeriatría la demora bajó de **144 a 116 horas**; los operados en menos de 48 h pasaron de 7.9 a 18 %. Delirium 47 % contra 40 %; úlceras por presión 18 % contra 34 % (los autores atribuyen el aumento a que se buscaron sistemáticamente). El clavo centromedular no estaba licitado y requería compra extraordinaria.
- [Viveros-García 2021, costos](https://www.medigraphic.com/pdfs/orthotips/ot-2021/ot214c.pdf): operar después de 48 h costó **25,539 pesos más por paciente** (sobre un costo total de 124,956).
- [Ramírez-García 2024](https://scielo.org.mx/pdf/gmm/v160n3/2696-1288-gmm-160-3-327.pdf): 230,060 egresos por fractura de cadera en mayores de 60 años en el sector público, 2013–2022; el IMSS concentra más de la mitad (126,093). **48.5 % egresó en siete días o menos** y 35.7 % entre 8 y 14 días. Defunción hospitalaria 1.7 %.
- [Boletín IMSS 644/2022](https://www.imss.gob.mx/sites/all/statics/i2f_news/IMSS.%20Bolet%C3%ADn.%20644.pdf): la estrategia nacional **OrtoGeriatrIMSS** busca reducir tiempos de programación y días de estancia; arrancó con 33 hospitales que hacen el 80 % de la cirugía de cadera del IMSS. No encontramos resultados publicados.

No hay registro nacional con el tiempo a cirugía; todas las cifras son de pocos hospitales.

### 2.2 El resto de las metas

Ya están procesadas en el repositorio; no se repiten. Las que más tocan a la pendientera:

| Meta | Valor institucional | Dónde está |
|---|---|---|
| Suspensión de cirugía electiva programada | menos de 5 % (tercer nivel) | [`CUMAE-14`](../indicadores/fichas/CUMAE-14.md) |
| Oportunidad quirúrgica electiva (20 días hábiles) | ≥ 80 % / ≥ 92 % | [`CAISN-11`](../indicadores/fichas/CAISN-11.md), [`CUMAE-11`](../indicadores/fichas/CUMAE-11.md) |
| Promedio de días estancia | ≤ 7 en hospitales de traumatología | [`CUMAE-06`](../indicadores/fichas/CUMAE-06.md), [`CAISN-07`](../indicadores/fichas/CAISN-07.md) |
| Ocupación hospitalaria | 80–90 % / 85–95 % | [`CAISN-06`](../indicadores/fichas/CAISN-06.md), [`CUMAE-07`](../indicadores/fichas/CUMAE-07.md) |
| Intervalo de sustitución de camas | menos de 0.5 día | [`CUMAE-10`](../indicadores/fichas/CUMAE-10.md) |
| Uso de salas | ≥ 75 % | [`CAISN-09`](../indicadores/fichas/CAISN-09.md), [`CUMAE-15`](../indicadores/fichas/CUMAE-15.md) |
| Mortalidad hospitalaria | ≤ 4.8 % / ≤ 2 % | [`CAISN-08`](../indicadores/fichas/CAISN-08.md), [`CUMAE-08`](../indicadores/fichas/CUMAE-08.md) |
| Infección de sitio quirúrgico en cirugía limpia | 1.5–3.5 por 100 | [`IN_AAS-02`](../indicadores/fichas/IN_AAS-02.md) |
| Espera prolongada en urgencias | ≤ 35 % (> 12 h) / ≤ 28 % (> 8 h) | [`CAISN-01`](../indicadores/fichas/CAISN-01.md), [`CUMAE-02`](../indicadores/fichas/CUMAE-02.md) |

Notas que añade esta investigación:

- **Reingresos y satisfacción:** el reingreso solo está en el glosario del manual institucional, sin ficha de indicador; la satisfacción no aparece entre los indicadores ya procesados. No encontramos una meta numérica mexicana para ninguno de los dos.
- **Infección de sitio quirúrgico:** un hospital de traumatología del IMSS reportó 19.1 % de infección tras cirugía de fracturas cerradas en una muestra retrospectiva de 131 pacientes ([Quiroz-Williams 2024](https://www.scielo.org.mx/pdf/aom/v38n6/2306-4102-aom-38-06-383.pdf)) [MX]. Es una muestra pequeña de un solo año y no es comparable con la meta institucional; sirve para recordar que la cifra real puede estar lejos de la meta. Factor de riesgo señalado: glucosa mayor de 120 mg/dl en las 24–48 h previas.
- **Indicadores de proceso para cadera** que usa el registro inglés (NHFD) y que no existen en el manual mexicano: valoración geriátrica pronta, cirugía pronta, movilización al día siguiente, paciente sin delirium, regreso a casa ([NHFD](https://www.nhfd.co.uk/20/hipfractureR.nsf/docs/2020Report)) [INT]. Cuando Inglaterra empezó a medirlos y devolverlos a cada hospital, la cirugía temprana subió de 54.5 a 71.3 % y la mortalidad a 30 días bajó de 10.9 a 8.5 % ([Neuburger 2015](https://pubmed.ncbi.nlm.nih.gov/26172938/)) [INT].
- **Camas:** México está entre los países de la OCDE con menos camas por habitante (promedio OCDE 4.2 por mil; [Health at a Glance 2025](https://www.oecd.org/en/publications/health-at-a-glance-2025_8f9e3f98-en/full-report/hospital-beds-and-occupancy_152d839e.html), leído en el buscador porque la página bloqueó la descarga) [INT]. Por eso cada cama liberada pesa tanto.

---

## 3. Fortalezas y debilidades documentadas

### 3.1 Por qué se suspende o se retrasa una cirugía

El propio IMSS tiene un **catálogo oficial de motivos de suspensión** ([2430-003-006](https://www.imss.gob.mx/sites/all/statics/pdf/procedimientos/2430-003-006.pdf), política 5.2.12) [MX]: falta de personal, de camas, de equipamiento, de instrumental, de insumos, de **material de osteosíntesis y endoprótesis**, de **hemocomponentes**, de servicios integrales, de **tiempo quirúrgico**; mal programado; no se presentó el paciente; patología agregada; por indicación médica; por urgencia; **preparación inadecuada**; **protocolo administrativo incompleto**; remodelación; sin vigencia de derechos; quirófano no funcional. El procedimiento pide además un «control estricto nominal» de los pacientes para evitar la suspensión y dar **prioridad a la cirugía suspendida** al reprogramar.

Lo que midieron los estudios:

| Estudio | Hallazgo |
|---|---|
| [Aguirre-Córdova 2003](https://www.medigraphic.com/pdfs/gaceta/gm-2003/gm036d.pdf), hospital general del ISSSTE [MX] | Se suspendió **23.79 %** de la cirugía programada (863 casos en un año). **Ortopedia fue la especialidad con más suspensiones (25.6 %)**. Causas: 40.1 % del paciente, 30.1 % del hospital, **29.8 % del médico** («no solicitar valoración preoperatoria, no pedir completos los exámenes de laboratorio o no tener su interpretación y por no haber requerido de sangre con anticipación»). Estudio antiguo. |
| [Vázquez-Espinoza y López-Hernández 2026](https://doi.org/10.37811/cl_rcm.v10i4.25163), HGZ 20 del IMSS, Puebla [MX] | 405 suspensiones en 2024: **falta de tiempo quirúrgico 24.7 %**, patología agregada 22.0 %, indicación médica 10.1 %. Tras suspenderse, la mediana hasta operarse fue de **11 días** (rango 0–199). No reporta la tasa sobre el total programado. |
| [Díaz-Pérez 2020](https://www.scielo.org.mx/pdf/cicr/v88n4/0009-7411-cir-88-4-489.pdf), hospital de tercer nivel, Colombia [LATAM] | Suspensión de 3–4 %; la causa principal fueron condiciones adversas del paciente (38–46 %). |

[Inferencia] Hay dos familias de causas. Unas **no dependen del residente** (tiempo de quirófano, material licitado, camas). Otras son exactamente **pendientes de piso omitidos o tardíos**: laboratorio incompleto o sin interpretar, valoración no pedida, sangre no solicitada, preparación inadecuada, protocolo administrativo incompleto. La pendientera solo puede mover las segundas, y son las que más cuestan cuando la sala sí estaba disponible.

### 3.2 Estancia prolongada

- En medicina interna de dos hospitales del IMSS en Tijuana, la causa principal de estancia prolongada **no médica** fue el **retraso en la realización de procedimientos**. El hospital con un médico dedicado al piso (hospitalista) tuvo menos estancia prolongada (26 % contra 34 %), más altas en fin de semana (35 % contra 21 %) y menos días (6.3 contra 8.0) ([Zonana-Nacach, Rev Med IMSS](https://revistamedica.imss.gob.mx/index.php/revista_medica/article/download/1726/2274/8198)) [MX]. No es ortopedia, pero el mecanismo es el mismo: alguien cuya tarea es empujar lo pendiente acorta la estancia.
- El procedimiento del IMSS ya obliga a revisar estos casos: nota de revisión cada 5 días y análisis por el jefe de servicio (ver 1.2).

### 3.3 Urgencias saturadas y pacientes sin cama

- La saturación de urgencias se define como demanda mayor que los recursos del servicio, del hospital o de ambos; uno de sus motores es **no poder subir a piso a los pacientes ya ingresados** ([Polanco-González 2013](https://www.medigraphic.com/pdfs/gaceta/gm-2013/gm134e.pdf); [Castañón-González, Rev Med IMSS](https://revistamedica.imss.gob.mx/index.php/revista_medica/article/download/344/820/2192), artículo de opinión) [MX].
- No encontramos un dato nacional de cuánto espera cama un paciente de ortopedia. El contador propio de Argus (pacientes a cargo sin cama y sus horas) está descrito en [`mapa-argus.md`](../indicadores/mapa-argus.md).

### 3.4 Carga de trabajo de residentes

- Evidencia mexicana débil: encuestas de un solo hospital. En un hospital de segundo nivel del IMSS, 141 médicos en formación calificaron su carga de trabajo en 6.9 de 10 y el apoyo directivo en 4.59 ([Vilchis-Chaparro 2025](https://www.medigraphic.com/pdfs/medintmex/mim-2025/mim252b.pdf)) [MX]. Las prevalencias de desgaste en residentes mexicanos varían tanto entre estudios (de 19 % a casi 90 %, según los resúmenes que mostró el buscador) que no dan una cifra confiable.
- No hallamos un estudio publicado que mida horas reales de trabajo o de sueño de residentes de ortopedia en México.

### 3.5 Fortalezas

[Inferencia, apoyada en las fuentes anteriores] El sistema ya tiene: un catálogo oficial de causas de suspensión, la obligación de analizarlas, la programación colegiada, la revisión de estancias prolongadas, la entrega estructurada por norma, una guía nacional de cadera y una estrategia de ortogeriatría. Lo que falta no es norma: es **que el trabajo diario de piso las cumpla sin depender de la memoria de alguien**.

---

## 4. El adulto mayor hospitalizado con fractura

### 4.1 Qué le pasa mientras espera

- **Complicaciones de la espera** (GPC IMSS-236-14, citada en 2.1): úlceras por presión, neumonía, infección urinaria, trombosis venosa y embolia [MX].
- **Delirium:** complicación neurológica más frecuente del adulto mayor operado; incidencia de 15 a 80 %, cerca de 50 % en cirugía urgente de cadera. Empieza a las 24–48 h del posoperatorio y empeora de noche. La forma **hipoactiva** (paciente apagado, quieto) es la más frecuente (67.6 %) y la de peor pronóstico **porque se diagnostica tarde** ([GPC IMSS-236-14](https://www.imss.gob.mx/sites/all/statics/guiasclinicas/236GRR.pdf)) [MX]. En León: 47 % [MX].
- **Úlceras por presión:** hasta 40 % de los hospitalizados por fractura de cadera según la GPC [MX]; 36 % a los 32 días en una cohorte estadounidense, con el riesgo más alto durante la hospitalización aguda ([Baumgarten 2009](https://pubmed.ncbi.nlm.nih.gov/19484841/)) [INT]. Prevalencia nacional en hospitales de segundo nivel de México: 12.92 % de 13,137 pacientes ([Vela-Anaya 2013](https://revistaenfermeria.imss.gob.mx/index.php/revista_enfermeria/article/view/168/256), leído en el buscador) [MX].
- **Inmovilidad:** el adulto mayor pierde masa muscular por cada semana en cama (Viveros-García 2022) [MX]. Cada día de inmovilidad cuenta: los pacientes con menos días inmóviles tuvieron menor mortalidad a 6 meses ([Siu 2006](https://pubmed.ncbi.nlm.nih.gov/16606814/); promedio 5.2 días de inmovilidad) [INT].
- **Desnutrición y ayuno:** la GPC señala el **ayuno prolongado** y las «largas demoras para realizar la cirugía» como causas de semi-inanición [MX]. [Inferencia] Cada cirugía diferida el mismo día suele significar otro ayuno.
- **Mortalidad** al año de 14 a 47 % según la literatura que resume Rivera-Zarazúa; 16.6 % en su serie de Monterrey [MX].

### 4.2 Cómo se «queda abandonado»: un caso público

La [Recomendación 122/2023 de la CNDH](https://www.cndh.org.mx/sites/default/files/documentos/2023-08/REC_2023_122.pdf) [MX] describe a una persona adulta mayor con fractura de cadera que falleció tras ocho días sin operarse y sin subir a piso. Es un solo caso y no mide frecuencia, pero muestra el mecanismo, y todo son **omisiones**:

- una nota médica que no mencionó laboratorios que ya mostraban deterioro renal;
- **dos días sin nota de evolución**, sin ajustes ni estudios;
- enfermería registró confusión y desorientación durante días y **nadie actuó sobre ese registro**;
- la CNDH recuerda que la cirugía temprana era lo indicado.

[Inferencia] Ningún paso aislado fue dramático. El paciente se perdió entre turnos porque nada obligaba a mirar lo que ya estaba anotado.

### 4.3 Qué lo evita

| Intervención | Resultado | Tipo |
|---|---|---|
| Atención conjunta ortopedia–geriatría | Mortalidad hospitalaria 40 % menor (RR 0.60) y a largo plazo 17 % menor (RR 0.83); estancia más corta ([Grigoryan 2014](https://pubmed.ncbi.nlm.nih.gov/23912859/)) | [INT] metaanálisis |
| Consulta geriátrica proactiva en fractura de cadera | Delirium 32 % contra 50 %; el geriatra hizo en promedio 10 recomendaciones y el equipo de ortopedia cumplió 77 % ([Marcantonio 2001](https://pubmed.ncbi.nlm.nih.gov/11380742/)) | [INT] ensayo |
| Paquete no farmacológico (orientación, sueño, movilización, vista y oído, hidratación) | Delirium 9.9 % contra 15.0 % ([Inouye 1999](https://pubmed.ncbi.nlm.nih.gov/10053175/)); en conjunto, cerca de la mitad de delirium y menos caídas ([Hshieh 2015](https://pubmed.ncbi.nlm.nih.gov/25643002/)) | [INT] ensayo y metaanálisis |
| Equipo de ortogeriatría en hospital público mexicano | Demora de 144 a 116 h; tratamiento de osteoporosis al egreso de 0 a 40 % (Viveros-García 2021) | [MX] antes y después, 83 pacientes |
| Medir y devolver indicadores de proceso a cada hospital | Más cirugía temprana y menos mortalidad (Neuburger 2015) | [INT] |
| Vía rápida desde urgencias (radiografía e ingreso directos) | Acorta urgencias y baja delirium; **no** cambia de forma consistente tiempo a cirugía ni mortalidad ([revisión sistemática 2022](https://link.springer.com/10.1007/s00402-021-04248-6), leída en resumen; cohorte noruega: [PMC6533651](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC6533651/)) | [INT] |

La GPC IMSS-236-14 pide lo mismo: valoración geriátrica integral, rehabilitación desde las primeras 24–48 h del ingreso, deambulación asistida dentro de las 48 h de la cirugía, tromboprofilaxis, prevención de úlceras, y considerar **redes de apoyo y soporte social** desde el principio [MX]. Existe además una guía de intervenciones de enfermería para estos pacientes (IMSS-603-13) que no pudimos abrir.

[Inferencia] Lo que tienen en común las intervenciones que funcionan: un conjunto corto y fijo de cosas que se revisan **cada día en cada paciente**, alguien responsable de que ocurran, y una medición que regresa al equipo. La vía rápida que solo acelera la entrada, sin tocar quirófano, no basta.

---

## 5. Errores por omisión, entrega de guardia y fatiga

### 5.1 Lo que no se hizo

- En una revisión de expedientes, **95.7 % de los errores detectados fueron de omisión** (atención que faltó), no de comisión ([Hayward 2005](https://pubmed.ncbi.nlm.nih.gov/16050875/); atención ambulatoria y hospitalaria de veteranos) [INT].
- **Resultados sin seguimiento:** entre 20 y 62 % de los estudios de pacientes hospitalizados no reciben seguimiento, sobre todo resultados críticos y pacientes que cambian de área ([Callen 2011](https://pubmed.ncbi.nlm.nih.gov/21300992/), 12 estudios) [INT]. 41 % de los pacientes egresó con resultados aún pendientes; los médicos desconocían 62 % de los resultados potencialmente relevantes sobre los que se les preguntó ([Roy 2005](https://pubmed.ncbi.nlm.nih.gov/16027454/)) [INT].
- **Cuidado de enfermería perdido:** 86 % de las enfermeras inglesas dejó al menos una actividad sin hacer en su último turno por falta de tiempo; a más pacientes por enfermera, más omisiones ([Ball 2014](https://pubmed.ncbi.nlm.nih.gov/23898215/)). Las causas que ellas mismas dan: personal (85 %), material (56 %) y **comunicación (38 %)** ([Kalisch 2009](https://pubmed.ncbi.nlm.nih.gov/19150261/)) [INT]. Hay estudios mexicanos con el mismo instrumento que también lo atribuyen al recurso humano; no obtuvimos sus cifras por actividad.
- **Eventos adversos en hospitales latinoamericanos:** 10.5 % de los pacientes hospitalizados tenía al menos uno; casi 60 % se consideraron prevenibles (estudio IBEAS, cinco países, México incluido; [Aranaz-Andrés 2011](https://pubmed.ncbi.nlm.nih.gov/21712370/)) [LATAM].

### 5.2 La entrega de guardia

- Los eventos adversos prevenibles fueron mucho más probables cuando al paciente lo cubría un médico de otro equipo (OR 6.1) ([Petersen 1994](https://pubmed.ncbi.nlm.nih.gov/7978700/)) [INT].
- Las entregas omiten justo lo que hace falta de noche: estado clínico, eventos recientes o programados, **tareas por completar**, qué esperar y qué hacer si pasa ([Horwitz 2008](https://pubmed.ncbi.nlm.nih.gov/18779462/)); medicamentos, problemas activos y **estudios pendientes** ([Arora 2005](https://pubmed.ncbi.nlm.nih.gov/16326783/)) [INT].
- En Argentina, capacitar en I-PASS mejoró la inclusión de datos clave **sin alargar la entrega** (199 contra 210 segundos) ([García Roig 2020](https://www.sap.org.ar/docs/publicaciones/archivosarg/2020/v118n3a10.pdf)) [LATAM]. En México solo hallamos tesis y estudios de un hospital.

### 5.3 Interrupciones

- Cada interrupción a una enfermera que administra medicamentos se asoció con 12.1 % más fallas de procedimiento y 12.7 % más errores clínicos; ocurrieron en 53 % de las administraciones ([Westbrook 2010](https://pubmed.ncbi.nlm.nih.gov/20421552/)) [INT].
- Interrupciones de segundos bastan para perder el hilo de una tarea en secuencia ([Altmann 2014](https://pubmed.ncbi.nlm.nih.gov/23294345/), experimento de laboratorio) [INT].

### 5.4 Fatiga, sueño y hambre

- **Guardias largas:** internos con turnos de 24 h o más cometieron **35.9 % más errores médicos graves** y 5.6 veces más errores diagnósticos graves que con turnos cortos ([Landrigan 2004](https://pubmed.ncbi.nlm.nih.gov/15509817/), ensayo en terapia intensiva); con el horario corto durmieron 5.8 h más por semana y tuvieron menos de la mitad de fallas de atención en la noche ([Lockley 2004](https://pubmed.ncbi.nlm.nih.gov/15509816/)) [INT].
- En los meses con cinco o más guardias prolongadas, los internos tuvieron 7.5 veces más probabilidad de reportar un error significativo por fatiga ([Barger 2006](https://pubmed.ncbi.nlm.nih.gov/17194188/), encuesta) [INT].
- Menos de 30 horas sin dormir reducen el desempeño clínico del médico en más de 1.5 desviaciones estándar ([Philibert 2005](https://pubmed.ncbi.nlm.nih.gov/16335329/), metaanálisis) [INT].
- **El cansancio cambia decisiones, no solo la destreza.** En una clínica de ortopedia sueca, los pacientes vistos al final del turno tuvieron **33 puntos porcentuales menos** de probabilidad de ser programados para cirugía que los primeros ([Persson 2019](https://pubmed.ncbi.nlm.nih.gov/31344303/)). Las órdenes de tamizaje bajaron de 63.7 % a las 8 de la mañana a 47.8 % a las 5 de la tarde ([Hsiang 2019](https://pubmed.ncbi.nlm.nih.gov/31074811/)). La prescripción innecesaria de antibióticos aumenta conforme avanza la jornada ([Linder 2014](https://pubmed.ncbi.nlm.nih.gov/25286067/), carta de investigación; no abrimos el texto completo) [INT]. [Inferencia] El patrón común: al cansarse, el médico **pospone o toma la opción que exige menos esfuerzo**.
- **Hambre:** evidencia escasa. En un estudio pequeño, médicos con comidas y líquidos programados durante la jornada rindieron mejor en pruebas de velocidad y precisión que en su día habitual ([Lemaire 2010](https://pubmed.ncbi.nlm.nih.gov/20712911/)) [INT]. El estudio famoso de jueces cuyas resoluciones favorables caían de 65 % a casi cero antes del descanso para comer ([Danziger 2011](https://pubmed.ncbi.nlm.nih.gov/21482790/)) no es de médicos y ha recibido críticas metodológicas (no revisadas aquí); se cita como ilustración, no como prueba.
- **Recortar horas no basta.** Flexibilizar o restringir horarios no cambió mortalidad ni complicaciones en ensayos grandes ([Bilimoria 2016](https://pubmed.ncbi.nlm.nih.gov/26836220/); [Silber 2019](https://pubmed.ncbi.nlm.nih.gov/30855740/)), y una revisión de 27 estudios concluye que concentrarse solo en las horas no mejoró la atención ni el bienestar ([Bolster 2015](https://pubmed.ncbi.nlm.nih.gov/26457139/)) [INT]. [Inferencia] Menos horas traen más relevos; si la entrega es mala, se cambia un riesgo por otro. Coincide con lo que dijo Ángel: el hambre y el cansancio no los resuelve Argus; lo que sí puede es sostener lo que la memoria cansada deja caer.

### 5.5 Marco de seguridad del paciente

- **México:** ocho [Acciones Esenciales para la Seguridad del Paciente](https://dof.gob.mx/nota_detalle_popup.php?codigo=5692439) (acuerdo del Consejo de Salubridad General, 2017, actualizado en 2023) [MX]: 1) identificación correcta; 2) comunicación efectiva; 3) seguridad en la medicación; 4) seguridad en los procedimientos; 5) reducción de infecciones asociadas a la atención; 6) reducción del daño por caídas; 7) prevención, notificación, registro y análisis de eventos adversos; 8) cultura de seguridad. La Acción 2 exige: escuchar–escribir–leer–confirmar en órdenes verbales, SAER en cambios de turno y traslados, **aviso inmediato de resultados críticos** y documento de egreso con pendientes. La Acción 6 pide revalorar el riesgo de caídas en cada cambio de turno o de área. La guía de implementación del IMSS es el Anexo 1 del procedimiento 2660-003-056.
- **Internacional:** las seis [Metas Internacionales de Seguridad del Paciente](https://jointcommissioninternational.org/improve/international-patient-safety-goals) corresponden a las acciones 1 a 6 [INT].

---

## 6. Qué herramientas tienen evidencia

### 6.1 Lo que funcionó

| Herramienta | Resultado | Fuente y tipo |
|---|---|---|
| **Entrega estructurada I-PASS** (gravedad, resumen, lista de acciones, plan de contingencia, síntesis de quien recibe) con capacitación y documento escrito | Errores médicos −23 % (24.5 a 18.8 por 100 ingresos) y eventos adversos prevenibles −30 %; **la entrega no se alargó** (2.4 contra 2.5 min por paciente) | [Starmer 2014](https://pubmed.ncbi.nlm.nih.gov/25372088/); 9 hospitales pediátricos, antes y después [INT] |
| **SAER / SBAR** | Evidencia moderada: de 26 desenlaces medidos, 8 mejoraron con significancia | [Müller 2018](https://pubmed.ncbi.nlm.nih.gov/30139905/), revisión [INT] |
| **Sistema electrónico de censo y entrega** que se llena con datos ya capturados (UWCores) | **Mitad de pacientes olvidados** en el pase de visita (2.5 contra 5 por equipo al mes); mitad del tiempo copiando datos a mano; pase 1.5 min más corto por paciente | [Van Eaton 2005](https://pubmed.ncbi.nlm.nih.gov/15804467/), ensayo aleatorizado con residentes de cirugía y medicina [INT] |
| **Lista electrónica de tareas** para el médico de guardia, en lugar de voceo | Voceos −46 %, solicitudes cara a cara −53 %, menos tiempo caminando entre pisos | [Whitehead 2014](https://www.mja.com.au/journal/2014/200/2/computer-based-task-management-system-junior-medical-officers-during-after-hours), carta, un hospital, 8 turnos observados [INT] |
| Lista de tareas integrada al expediente, con plazo (2, 4 u 8 h) y cierre | 136,481 tareas en 3 años; 98.8 % marcadas como terminadas; 77.4 % a tiempo. **77 % se pedían como «alta prioridad»** | [Cheng 2020](https://pmc.ncbi.nlm.nih.gov/articles/PMC7744248), auditoría [INT] |
| **Hoja de metas del día** por paciente | Residentes y enfermeras que entendían el plan del día: de menos de 10 % a más de 95 %; estancia en terapia intensiva de 2.2 a 1.1 días | [Pronovost 2003](https://pubmed.ncbi.nlm.nih.gov/12800116/), un servicio [INT] |
| **Lista de verificación de cirugía segura (OMS)** | Muerte de 1.5 a 0.8 % y complicaciones de 11.0 a 7.0 % | [Haynes 2009](https://pubmed.ncbi.nlm.nih.gov/19144931/), 8 hospitales [INT] |
| Listas a lo largo de todo el proceso quirúrgico, del ingreso al egreso (SURPASS) | Complicaciones de 27.3 a 16.7 por 100 pacientes; mortalidad de 1.5 a 0.8 % | [de Vries 2010](https://pubmed.ncbi.nlm.nih.gov/21067384/), con hospitales de control [INT] |
| Listas para crisis en quirófano | Pasos críticos omitidos: 6 % con lista contra 23 % sin ella | [Arriaga 2013](https://pubmed.ncbi.nlm.nih.gov/23323901/), simulación [INT] |
| Lista corta + medición + autoridad para detener | Infecciones por catéter de 2.7 a 0 (mediana) por mil días-catéter | [Pronovost 2006](https://pubmed.ncbi.nlm.nih.gov/17192537/), 103 terapias intensivas [INT] |

### 6.2 Lo que no funcionó o rinde poco

- **La misma lista, impuesta, sin efecto.** Al hacerla obligatoria en 101 hospitales de Ontario no cambió la mortalidad ni las complicaciones ([Urbach 2014](https://pubmed.ncbi.nlm.nih.gov/24620866/)) [INT]. El metaanálisis encuentra que el beneficio va de la mano de la **adhesión real** ([Bergs 2014](https://pubmed.ncbi.nlm.nih.gov/24469615/)) [INT]. En México, las tesis que revisan hojas de cirugía segura reportan llenado incompleto; no hay cifra nacional [MX].
- **Recordatorios en pantalla:** mejoran la conducta una mediana de solo **4.2 %** ([Shojania 2009](https://pubmed.ncbi.nlm.nih.gov/19588323/), revisión Cochrane, 28 estudios) [INT].
- **Fatiga de alertas:** los médicos descartan entre **49 y 96 %** de las alertas de seguridad de medicamentos ([van der Sijs 2006](https://pubmed.ncbi.nlm.nih.gov/16357358/)). La probabilidad de aceptar un recordatorio **baja 30 % por cada recordatorio adicional** en la misma consulta; una cuarta parte de las alertas eran repeticiones para el mismo paciente. Lo que pesa es el número de avisos por paciente, no la cantidad de trabajo ([Ancker 2017](https://pubmed.ncbi.nlm.nih.gov/28395667/)) [INT].
- **Todo es urgente:** cuando el sistema deja elegir prioridad, 77 % de las tareas se marcan como alta (Cheng 2020) [INT]. [Inferencia] Si quien pide decide la urgencia, la prioridad deja de informar.
- **Doble captura:** por cada hora con pacientes, los médicos pasan casi dos en el expediente electrónico y escritorio ([Sinsky 2016](https://pubmed.ncbi.nlm.nih.gov/27595430/), consulta externa en EE. UU.) [INT]. La herramienta de Van Eaton funcionó justamente porque **quitó** copiado a mano.
- **Reducir interrupciones con chalecos o zonas de silencio:** evidencia débil ([Raban y Westbrook 2014](https://pubmed.ncbi.nlm.nih.gov/23980188/)) [INT].
- **Tableros de flujo y «días rojos y verdes»** (cada día sin una acción que acerque al egreso se marca en rojo; fecha esperada de egreso desde el ingreso): solo hallamos guías del servicio de salud inglés y reportes de un hospital, sin estudios controlados ([guía NHS](https://www.england.nhs.uk/south/wp-content/uploads/sites/6/2016/12/rig-red-green-bed-days.pdf)) [INT]. La idea es razonable; no está probada.
- **Vía rápida de cadera** que solo acelera urgencias: ver 4.3.

### 6.3 Por qué fracasan

Según el análisis de [Catchpole y Russ 2015](https://pubmed.ncbi.nlm.nih.gov/26089207/) («The problem with checklists», artículo de opinión) y los estudios anteriores [INT, con inferencia]:

1. Se trata la lista como un papel que llenar y no como un cambio en la forma de trabajar: se palomea sin hacer.
2. Se agregan renglones hasta que nadie la lee.
3. Pide capturar lo que ya está escrito en otro lado.
4. Interrumpe en mal momento o avisa de lo que no importa, y el usuario aprende a descartar todo.
5. La impone alguien de fuera; el equipo no la siente suya.
6. Nadie mide si se usa ni devuelve el resultado.

---

## 7. Lo que esto significa para quien diseña Argus

> **Contexto, no decisiones.** Son principios derivados de la evidencia de arriba y de lo que dijo Ángel. Cuáles se aplican, cómo y cuándo lo decide Ángel. Nada aquí cambia funcionalidades ni especificaciones.

1. **Primero lo que acerca a un paciente a quirófano o a su casa; y de eso, primero lo que destraba a otra cosa.** El laboratorio que falta para la valoración va antes que la valoración. Las causas de suspensión atribuibles al médico son justo esas (laboratorio incompleto, valoración no pedida, sangre no solicitada: Aguirre-Córdova 2003; catálogo del IMSS 2430-003-006). Coincide con el [principio de Ángel](../especificacion/origen/principio-del-servicio-quirurgico.md).

2. **El reloj del adulto mayor con fractura siempre a la vista**, en horas desde el ingreso, con el umbral de 48 horas. Es la meta de la GPC IMSS-236-14, NICE y AAOS, y México está en 116–144 h (Viveros-García). Un contador visible es lo que cambió la conducta en Inglaterra (Neuburger 2015).

3. **Nada que importe depende de la memoria de alguien.** Todo pendiente vive en el sistema con paciente, dueño y momento. 95.7 % de los errores son omisiones (Hayward 2005); con lista se omite 6 % de los pasos críticos y sin ella 23 % (Arriaga 2013).

4. **Todo lo que se pide se cierra: resultado visto, interconsulta contestada.** Lo que no se cierra no desaparece; sube. Entre 20 y 62 % de los resultados de hospitalizados quedan sin seguimiento (Callen 2011); las Acciones Esenciales exigen avisar los resultados críticos; el caso de la CNDH empezó con un laboratorio que nadie comentó.

5. **Pocos avisos, y cada uno pide algo concreto.** Cada aviso adicional baja 30 % el caso que se le hace a todos (Ancker 2017) y se descarta entre 49 y 96 % (van der Sijs 2006). No hay un número probado de «cuántas alertas tolera alguien cansado». [Inferencia] La regla prudente es: interrumpir solo por riesgo inmediato para el paciente; todo lo demás espera en la lista, ordenado.

6. **No interrumpir: ordenar.** La prioridad se comunica con la posición en la lista, no con ventanas que saltan. Cada interrupción suma 12 % de errores (Westbrook 2010); una lista de tareas en lugar de voceo redujo las interrupciones a la mitad (Whitehead 2014).

7. **La prioridad la calcula el sistema con reglas que Ángel aprueba; no la elige quien captura.** Cuando se deja elegir, 77 % de las tareas resultan «alta prioridad» (Cheng 2020) y la etiqueta deja de servir.

8. **Mostrar poco a la vez: lo siguiente y unas cuantas más.** La memoria de trabajo maneja alrededor de cuatro elementos ([Cowan 2001](https://pubmed.ncbi.nlm.nih.gov/11515286/)), y menos con sueño (Philibert 2005). [Inferencia] Una lista de cuarenta renglones obliga al residente a priorizar él mismo, que es justo lo que la fatiga deteriora.

9. **Que lo correcto sea lo más fácil a las 4 de la mañana.** El médico cansado pospone y elige lo que cuesta menos esfuerzo (Persson 2019; Hsiang 2019; Landrigan 2004). Un toque para cumplir, valores por omisión sensatos, y que posponer exija decir por qué. Coincide con la regla de fricción mínima del proyecto.

10. **Capturar una vez y reutilizar.** El mismo dato alimenta censo, pendientes, entrega de guardia e indicadores. La herramienta con mejor evidencia en residentes de cirugía funcionó porque quitó copiado a mano (Van Eaton 2005); la doble captura es la queja central contra los sistemas clínicos (Sinsky 2016; Catchpole y Russ 2015).

11. **La entrega de guardia se arma sola con lo ya capturado y sigue una estructura fija**: quién está grave, resumen, lista de pendientes, qué puede pasar y qué hacer, y confirmación de quien recibe. I-PASS bajó 23 % los errores sin alargar la entrega (Starmer 2014); lo que más se omite son tareas pendientes y estudios por llegar (Horwitz 2008; Arora 2005); SAER es obligatorio en México (Acción Esencial 2). Con el descanso posguardia del IMSS habrá más relevos.

12. **Cada adulto mayor con fractura lleva un paquete diario visible:** dolor, movilización, estado mental (incluido el paciente «apagado»), piel, tromboprofilaxis, alimentación y ayuno, y plan de egreso con red de apoyo desde el primer día. Es lo que pide la GPC IMSS-236-14, y lo que redujo el delirium a la mitad (Hshieh 2015; Marcantonio 2001) y la mortalidad hospitalaria 40 % (Grigoryan 2014).

13. **Cada paciente muestra qué le falta y por qué espera.** «¿Qué le falta para operarse? ¿Qué le falta para irse?», con el motivo cuando la espera no depende del servicio (material, sala, sangre, cama), tomado del catálogo oficial de causas del IMSS. La hoja de metas del día llevó la comprensión del plan de 10 a 95 % (Pronovost 2003); el retraso de procedimientos es la primera causa no médica de estancia prolongada (Zonana-Nacach); registrar la causa es lo que permite al jefe gestionarla (2660-003-056, política 5.2.27).

14. **Una lista de verificación solo sirve si es corta, se usa en el momento y se mide si se usa.** La misma lista bajó la mortalidad a la mitad donde el equipo la adoptó (Haynes 2009) y no hizo nada donde se impuso (Urbach 2014); el beneficio sigue a la adhesión (Bergs 2014). [Inferencia] Antes de agregar un renglón conviene preguntar qué se quita.

Dos notas que no son principios pero conviene tener presentes:

- **El paciente de larga estancia se separa**, como pidió Ángel: la norma ya le da un ritmo propio (nota de revisión cada 5 días, análisis del jefe) y no debe dominar la lista diaria ni los promedios.
- **Lo que la pendientera no puede mover** (tiempo de quirófano, material licitado, camas) debe verse como causa, no como pendiente del residente: de lo contrario la lista le reprocha lo que no está en sus manos y pierde credibilidad. [Inferencia]

---

## 8. Límites de esta investigación

- **No hay dato nacional** de tiempo a cirugía, de espera de cama por servicio ni de carga horaria real de residentes. Las cifras mexicanas son de uno o pocos hospitales, varias del ISSSTE y no del IMSS.
- **Casi toda la evidencia sobre herramientas es de países con más recursos** y de especialidades distintas (pediatría, medicina interna, terapia intensiva). Ningún estudio encontrado evalúa una lista de pendientes en un servicio de ortopedia mexicano.
- **No encontramos estudios que midan «pendientes omitidos» de médicos en piso** como tal; se aproximó con resultados sin seguimiento, entregas de guardia y cuidado de enfermería perdido.
- **Sobre el hambre** hay muy poco y de mala calidad.
- **Fuentes que no se pudieron abrir** y se leyeron solo en el resumen del buscador: NICE CG124, OCDE Health at a Glance 2025, Vela-Anaya 2013, guía completa de la AAOS, revisión sistemática de vía rápida (2022). La carta de Linder 2014 se cita sin cifras por no tener resumen. De la NOM-004 (expediente clínico) y la NOM-006 (anestesiología) solo se cita lo que retoman otros documentos.
- **Lo marcado [Práctica]** (reparto por grado de residente, horarios del pase de visita, papel de trabajo social) no tiene fuente escrita: lo corrige Ángel.
- Los artículos internacionales se verificaron contra su resumen en PubMed, no contra el texto completo.

---

## 9. Fuentes

### México — normas, guías y documentos institucionales

- NOM-001-SSA-2023, Educación en salud. Para la organización y funcionamiento de residencias médicas. <https://dof.gob.mx/nota_detalle_popup.php?codigo=5720561>
- NOM-027-SSA3-2013, servicios de urgencias. <https://dof.gob.mx/nota_detalle_popup.php?codigo=5312893>
- Acuerdo del Consejo de Salubridad General, Acciones Esenciales para la Seguridad del Paciente (modificación de 2023). <https://dof.gob.mx/nota_detalle_popup.php?codigo=5692439>
- IMSS. Procedimiento para la atención médica en el proceso de hospitalización en las unidades médicas hospitalarias de segundo nivel, 2660-003-056. <https://www.imss.gob.mx/sites/all/statics/pdf/procedimientos/2660-003-056.pdf>
- IMSS. Procedimiento para la planeación, programación y atención preoperatoria, transoperatoria y postoperatoria en las unidades médicas de tercer nivel, 2430-003-006. <https://www.imss.gob.mx/sites/all/statics/pdf/procedimientos/2430-003-006.pdf>
- IMSS. GPC IMSS-236-14, Manejo médico integral de fractura de cadera en el adulto mayor. Evidencias y recomendaciones: <https://www.imss.gob.mx/sites/all/statics/guiasclinicas/236GER.pdf>. Referencia rápida: <https://www.imss.gob.mx/sites/all/statics/guiasclinicas/236GRR.pdf>
- IMSS. Boletín 644/2022, estrategia OrtoGeriatrIMSS. <https://www.imss.gob.mx/sites/all/statics/i2f_news/IMSS.%20Bolet%C3%ADn.%20644.pdf>
- IMSS. Boletín 087/2026, descanso obligatorio de 24 horas para residentes. <https://www.imss.gob.mx/sites/all/statics/i2f_news/IMSS.%20Boletin%20087.%20IMSS%20protege%20la%20salud%20f%C3%ADsica%20y%20mental%20de%20residentes%20con%20descanso%20obligatorio%20de%2024%20horas%2C%20Zo%C3%A9%20Robledo.pdf>
- IMSS. Boletín 595/2026, jornadas quirúrgicas y rezago. <https://www.imss.gob.mx/sites/all/statics/i2f_news/IMSS.%20Bolet%C3%ADn.%20595.pdf>
- CNDH. Recomendación 122/2023. <https://www.cndh.org.mx/sites/default/files/documentos/2023-08/REC_2023_122.pdf>
- Manual Metodológico de Indicadores Médicos 2019–2024 del IMSS: resumido en [`docs/indicadores/`](../indicadores/README.md) (el PDF no está en el repositorio).

### México — estudios

- Viveros-García JC. Fractura de cadera y demora quirúrgica en México: ¿podemos hacerlo mejor? Orthotips 2022;18(4):282-283. <https://www.medigraphic.com/pdfs/orthotips/ot-2022/ot224a.pdf>
- Viveros-García JC y cols. Indicadores de calidad en atención a fractura de cadera tras la implementación de un equipo de ortogeriatría. Acta Ortop Mex 2021;35(2):181-187. <https://www.scielo.org.mx/pdf/aom/v35n2/2306-4102-aom-35-02-181.pdf>
- Viveros-García JC y cols. Costos por la demora quirúrgica en la fractura de cadera por fragilidad. Orthotips 2021. <https://www.medigraphic.com/pdfs/orthotips/ot-2021/ot214c.pdf>
- Rivera-Zarazúa S y cols. Tasa de mortalidad después de una fractura de cadera en población con bajos ingresos. Acta Ortop Mex 2021;35(2):193-196. <https://www.scielo.org.mx/pdf/aom/v35n2/2306-4102-aom-35-02-193.pdf>
- Ramírez-García E y cols. Egresos hospitalarios por fractura de cadera en personas mayores, México 2013-2022. Gac Med Mex 2024;160(3):327. <https://scielo.org.mx/pdf/gmm/v160n3/2696-1288-gmm-160-3-327.pdf>
- Aguirre-Córdova JF y cols. ¿Por qué se suspende una cirugía? Gac Med Mex 2003;139(6). <https://www.medigraphic.com/pdfs/gaceta/gm-2003/gm036d.pdf>
- Vázquez-Espinoza JL, López-Hernández H. Causas de suspensión de cirugías y tiempo hasta la intervención posterior en un hospital de segundo nivel de México. Ciencia Latina 2026. <https://doi.org/10.37811/cl_rcm.v10i4.25163>
- Zonana-Nacach A y cols. Tiempo de estancia en medicina interna. Función del médico hospitalista. Rev Med IMSS. <https://revistamedica.imss.gob.mx/index.php/revista_medica/article/download/1726/2274/8198>
- Polanco-González C y cols. Índice de saturación modificado en el servicio de urgencias médicas. Gac Med Mex 2013;149:417-24. <https://www.medigraphic.com/pdfs/gaceta/gm-2013/gm134e.pdf>
- Castañón-González JA y cols. Reflexiones sobre el proceso de atención en los servicios de urgencias. Rev Med IMSS. <https://revistamedica.imss.gob.mx/index.php/revista_medica/article/download/344/820/2192>
- Quiroz-Williams J y cols. Factores de riesgo para infecciones de heridas quirúrgicas en pacientes con fracturas cerradas. Acta Ortop Mex 2024;38(6):383-389. <https://www.scielo.org.mx/pdf/aom/v38n6/2306-4102-aom-38-06-383.pdf>
- Vela-Anaya G. Estudio nacional de prevalencia de úlceras por presión, Rev Enferm IMSS 2013 (título exacto no verificado). <https://revistaenfermeria.imss.gob.mx/index.php/revista_enfermeria/article/view/168/256>
- Vilchis-Chaparro E. Calidad de vida profesional del personal médico en formación. Med Int Mex 2025;41(2):62-71. <https://www.medigraphic.com/pdfs/medintmex/mim-2025/mim252b.pdf>

### Latinoamérica

- Aranaz-Andrés JM y cols. Prevalence of adverse events in the hospitals of five Latin American countries (IBEAS). BMJ Qual Saf 2011. <https://pubmed.ncbi.nlm.nih.gov/21712370/>
- Díaz-Pérez A y cols. Factores atribuibles a la cancelación de cirugías programadas. Cir Cir 2020;88(4):489. <https://www.scielo.org.mx/pdf/cicr/v88n4/0009-7411-cir-88-4-489.pdf>
- García Roig C y cols. Implementación de un pase estructurado de pacientes. Arch Argent Pediatr 2020;118(3):e234. <https://www.sap.org.ar/docs/publicaciones/archivosarg/2020/v118n3a10.pdf>

### Internacional

Fractura de cadera y adulto mayor: [Klestil 2018](https://pubmed.ncbi.nlm.nih.gov/30224765/) · [Moja 2012](https://pubmed.ncbi.nlm.nih.gov/23056256/) · [Simunovic 2010](https://pubmed.ncbi.nlm.nih.gov/20837683/) · [Pincus 2017](https://pubmed.ncbi.nlm.nih.gov/29183076/) · [HIP ATTACK 2020](https://pubmed.ncbi.nlm.nih.gov/32050090/) · [Al-Ani 2008](https://pubmed.ncbi.nlm.nih.gov/18594090/) · [Grigoryan 2014](https://pubmed.ncbi.nlm.nih.gov/23912859/) · [Marcantonio 2001](https://pubmed.ncbi.nlm.nih.gov/11380742/) · [Inouye 1999](https://pubmed.ncbi.nlm.nih.gov/10053175/) · [Hshieh 2015](https://pubmed.ncbi.nlm.nih.gov/25643002/) · [Baumgarten 2009](https://pubmed.ncbi.nlm.nih.gov/19484841/) · [Siu 2006](https://pubmed.ncbi.nlm.nih.gov/16606814/) · [Neuburger 2015](https://pubmed.ncbi.nlm.nih.gov/26172938/) · [NICE CG124](https://www.nice.org.uk/guidance/cg124/chapter/1-Guidance) · [AAOS 2021](https://aaos.org/aaos-home/newsroom/press-releases/aaos-updates-guideline-management-hip-fractures-in-older-adults) · [NHFD](https://www.nhfd.co.uk/20/hipfractureR.nsf/docs/2020Report)

Omisiones, entrega e interrupciones: [Hayward 2005](https://pubmed.ncbi.nlm.nih.gov/16050875/) · [Callen 2011](https://pubmed.ncbi.nlm.nih.gov/21300992/) · [Roy 2005](https://pubmed.ncbi.nlm.nih.gov/16027454/) · [Ball 2014](https://pubmed.ncbi.nlm.nih.gov/23898215/) · [Kalisch 2009](https://pubmed.ncbi.nlm.nih.gov/19150261/) · [Petersen 1994](https://pubmed.ncbi.nlm.nih.gov/7978700/) · [Horwitz 2008](https://pubmed.ncbi.nlm.nih.gov/18779462/) · [Arora 2005](https://pubmed.ncbi.nlm.nih.gov/16326783/) · [Westbrook 2010](https://pubmed.ncbi.nlm.nih.gov/20421552/) · [Altmann 2014](https://pubmed.ncbi.nlm.nih.gov/23294345/) · [Raban y Westbrook 2014](https://pubmed.ncbi.nlm.nih.gov/23980188/)

Fatiga y decisiones: [Landrigan 2004](https://pubmed.ncbi.nlm.nih.gov/15509817/) · [Lockley 2004](https://pubmed.ncbi.nlm.nih.gov/15509816/) · [Barger 2006](https://pubmed.ncbi.nlm.nih.gov/17194188/) · [Philibert 2005](https://pubmed.ncbi.nlm.nih.gov/16335329/) · [Persson 2019](https://pubmed.ncbi.nlm.nih.gov/31344303/) · [Hsiang 2019](https://pubmed.ncbi.nlm.nih.gov/31074811/) · [Linder 2014](https://pubmed.ncbi.nlm.nih.gov/25286067/) · [Lemaire 2010](https://pubmed.ncbi.nlm.nih.gov/20712911/) · [Danziger 2011](https://pubmed.ncbi.nlm.nih.gov/21482790/) · [Bilimoria 2016](https://pubmed.ncbi.nlm.nih.gov/26836220/) · [Silber 2019](https://pubmed.ncbi.nlm.nih.gov/30855740/) · [Bolster 2015](https://pubmed.ncbi.nlm.nih.gov/26457139/) · [Cowan 2001](https://pubmed.ncbi.nlm.nih.gov/11515286/)

Herramientas: [Starmer 2014](https://pubmed.ncbi.nlm.nih.gov/25372088/) · [Müller 2018](https://pubmed.ncbi.nlm.nih.gov/30139905/) · [Van Eaton 2005](https://pubmed.ncbi.nlm.nih.gov/15804467/) · [Whitehead 2014](https://www.mja.com.au/journal/2014/200/2/computer-based-task-management-system-junior-medical-officers-during-after-hours) · [Cheng 2020](https://pmc.ncbi.nlm.nih.gov/articles/PMC7744248) · [Pronovost 2003](https://pubmed.ncbi.nlm.nih.gov/12800116/) · [Pronovost 2006](https://pubmed.ncbi.nlm.nih.gov/17192537/) · [Haynes 2009](https://pubmed.ncbi.nlm.nih.gov/19144931/) · [Urbach 2014](https://pubmed.ncbi.nlm.nih.gov/24620866/) · [Bergs 2014](https://pubmed.ncbi.nlm.nih.gov/24469615/) · [de Vries 2010](https://pubmed.ncbi.nlm.nih.gov/21067384/) · [Arriaga 2013](https://pubmed.ncbi.nlm.nih.gov/23323901/) · [Shojania 2009](https://pubmed.ncbi.nlm.nih.gov/19588323/) · [van der Sijs 2006](https://pubmed.ncbi.nlm.nih.gov/16357358/) · [Ancker 2017](https://pubmed.ncbi.nlm.nih.gov/28395667/) · [Sinsky 2016](https://pubmed.ncbi.nlm.nih.gov/27595430/) · [Catchpole y Russ 2015](https://pubmed.ncbi.nlm.nih.gov/26089207/) · [Metas internacionales JCI](https://jointcommissioninternational.org/improve/international-patient-safety-goals) · [OCDE 2025](https://www.oecd.org/en/publications/health-at-a-glance-2025_8f9e3f98-en/full-report/hospital-beds-and-occupancy_152d839e.html) · [Guía NHS de días rojos y verdes](https://www.england.nhs.uk/south/wp-content/uploads/sites/6/2016/12/rig-red-green-bed-days.pdf)

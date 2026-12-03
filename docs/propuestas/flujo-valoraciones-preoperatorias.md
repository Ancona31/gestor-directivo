# Flujo de las valoraciones preoperatoria (VPO) y preanestésica (VPA)

Propuesta para Ángel · 3 de diciembre de 2026 · nada de esto se construye hasta que la apruebe.
Maqueta: [`docs/maquetas/flujo-valoraciones.html`](../maquetas/flujo-valoraciones.html).
Origen: [`docs/especificacion/origen/valoraciones-preoperatorias.md`](../especificacion/origen/valoraciones-preoperatorias.md) (incluye el «Criterio de diseño» del 3 dic).

## 0. La idea en una página

1. **La valoración es un hilo que no se suelta hasta que el paciente sale apto.** Hoy, al capturar «no apto», el pendiente se cierra y nada vuelve a pedir la revaloración: depende de la memoria del residente. En la propuesta el pendiente de la valoración (la «madre») sigue abierto, cambia de texto según en qué va, y Argus decide solo el paso siguiente.
2. **Argus pregunta, el residente contesta.** Una pregunta por pantalla, con opciones grandes: ¿cómo salió?, ¿por qué?, ¿qué sigue?, ¿qué pidió? Con las respuestas, Argus hace nacer los pendientes que tocan (cada uno con su formato: laboratorio, 4-30-200, 4-30-8), deja la valoración «en espera de…» y, cuando todo lo pedido está, pone él solo «Pedir revaloración a …» con la 4-30-200 ya redactada.
3. **Las reglas de quién revalora las sabe Argus, no el residente.** Anestesiología siempre se revalora con anestesiología. Medicina interna: si pidió corregir algo, vuelve a interna; si pidió otro servicio (cardiología), la valoración pasa a ser de ese servicio y ya no vuelve a interna.
4. **«Programar con recomendaciones»** es un paciente apto y listo, con un texto escrito a mano. El texto se escribe una vez (al capturar la valoración) y se lee en la ficha, en «Listos para programar», en el censo impreso y en la entrega. La palabra «condicionado» desaparece.
5. **El botón de programar ya no pregunta nada.** Si el paciente aparece en «Listos para programar» es porque los datos dicen que tiene todo.
6. **El retraso tiene nombre.** En cada momento la valoración dice quién tiene la pelota (el residente, medicina interna, laboratorio, cardiología, el paciente que debe mejorar, la jefatura) y cuánto lleva ahí. Eso se ve con lo que ya existe: pendientes más antiguos, «Ahora» del jefe, prioritarios y Resumen de piso.

---

## 1. Cómo funciona hoy (leído en el código)

### 1.1 Capturar la valoración
- **Dónde:** el pendiente «Pedir valoración (VPO/VPA)» tiene dos tiempos (migración `0401`): se imprime la 4-30-200 o se toca «Ya la entregué sin imprimir», y el mismo pendiente pasa a «Revisar si ya está la valoración (VPO)» (`src/lib/dominio/censo/ciclo.ts`).
- **La hoja de cierre** (`src/app/(personal)/_piso/CicloPendiente.tsx`, `HojaCierre`): pregunta «¿Cómo salió?» con tres opciones —Apto · Apto con recomendación · No apto— y un campo «Comentario (opcional)» de hasta 200 letras. Botón «Guardar valoración». Son 3 toques. No se puede deshacer (la hoja avisa `deshacible = false`; la función para anular existe en la base, `fn_anular_valoracion`, pero ninguna pantalla la usa).
- **Qué guarda** (`acciones-ciclo.ts` → `fn_capturar_valoracion`, migración `0042`): una fila en `valoraciones` con el resultado (`apto`, `condicionada`, `no_apto`) y la nota. **Cierra el pendiente de la valoración sea cual sea el resultado**, también con «no apto». El comentario del código lo dice tal cual: «Lo que pida el valorador va como pendiente manual aparte».

### 1.2 Qué pasa después de un «no apto»
- El semáforo se pone rojo: «VPO: no apto · <comentario>» (`semaforo.ts`). El paso siguiente de la ficha dice «Resolver lo que impide operar» (`siguiente-paso.ts`).
- **No queda ningún pendiente abierto.** Nadie pregunta por qué ni qué pidieron; no nace la interconsulta ni los laboratorios; nada recuerda revalorar. Para revalorar hay que acordarse de agregar a mano un pendiente rápido de valoración.
- Riesgo visto al leer (no lo probé en staging): el candado «¿por qué se va sin operarse?» (`0421`) solo se activa si hay un pendiente de protocolo **abierto**. Como el «no apto» cierra el de la valoración, un paciente no apto y sin más pendientes de protocolo podría marcarse «Ya puede irse» sin que el candado pregunte.

### 1.3 Qué pasa con «apto con recomendación»
- En la base se llama `condicionada`; en pantalla «Apto con recomendación» (`etiquetas.ts`). Cuenta como valoración hecha: el semáforo queda verde.
- **La recomendación casi no se ve.** El comentario es opcional. Solo aparece en la ficha, dentro del bloque plegado «Más», en la tarjeta «Valoraciones» (`Ficha.tsx`, función `Valoraciones`). La base y la app sí calculan la lista de «avisos para la programación» (`avisosProgramacion` en `reglas.ts`, `app.avisos_programacion` en `0075`/`0230`), y llega hasta `lectura.ts`, pero **ninguna pantalla la pinta**: ni Resumen de piso, ni «Listos para programar», ni el tablero, ni el impreso (el impreso y el censo solo dicen «Apto c/rec.»). Es el defecto que vio Ángel con «agregar medias compresivas».

### 1.4 Qué es hoy «condicionado»
- Es un estado del pendiente «Programar cirugía» (migración `0152`), no de la valoración. Ese pendiente nace solo cuando el semáforo está verde, y vale «listo» o «condicionado».
- **La pregunta:** al abrirlo, `EmbudoProgramar.tsx` pregunta «¿El protocolo está completo y el paciente es apto?» → «Sí, está listo» / «No, hizo falta algo». Con «No» se elige qué hizo falta (`flujo-salidas.ts`, `FALTANTES_PROGRAMAR`): más laboratorios · valoración por otro servicio · control metabólico o de presión · suspender anticoagulante · material no disponible · sin tiempo quirúrgico · condición de piel o infección · otro; y quién lo pidió. Cada faltante nace como pendiente suelto de texto («Para programar: …») y «Programar» queda **condicionado**.
- También se condiciona solo si algo deja de cumplirse (laboratorios vencidos, se marca grave…), con `app.programar_condicion_viva` (`0156`).
- En pantalla: «Programar: condicionado» (ficha), «Les falta algo» (Resumen de piso), «Programación condicionada» (`programacion.ts`), «Historial · condicionado N veces».
- Es decir: lo que Ángel llama **protocolo incompleto** hoy se llama «condicionado», y lo que él llama «programar condicionado» (apto con una indicación menor) casi no existe en pantalla.

### 1.5 Estados
- Todos automáticos (`0420`–`0422`, `estadoDelPaciente` en `reglas.ts`, `app.estado_vigente`). Un paciente con valoración no apta se queda en «Completar protocolo» (por dentro, `recien_ingresado` con semáforo rojo). «En evolución» hoy solo significa operado o manejo conservador.

### 1.6 Límites del modelo que la propuesta toca
- Solo puede haber **un pendiente abierto por tipo** y paciente, salvo «Otro» y «Laboratorio especial», que van por texto (`pendientes_uno_abierto`, `0045`). Hoy no caben dos interconsultas abiertas a la vez (neumología y cardiología) ni dos estudios de imagen.
- Los pendientes ya guardan su linaje y su antigüedad sin reinicio (`nacio_en`, `nacio_de`, `0141`); eso se aprovecha.

---

## 2. Vocabulario

| Hoy | Propuesta |
|---|---|
| «Apto con recomendación» (comentario opcional) | **«Apto con recomendaciones»**; el texto es obligatorio |
| «Programar: condicionado» | Desaparece. El paciente o está **listo para programar** o **le falta algo** (y se dice qué) |
| «Programación condicionada» | «Les falta algo» (ya se llama así en Resumen de piso) |
| «Queda condicionado; no se pierde» | No hay pregunta, así que el texto desaparece |
| — | **«Listo para programar · con recomendaciones»** |
| — | **«No apto por ahora»** (pidió algo) y **«No es candidato a cirugía»** (definitivo) |
| — | **«En espera de…»**, **«Pedir revaloración a…»** |

La palabra «condicionado» no vuelve a aparecer en ninguna pantalla ni papel. Por dentro, el valor `condicionada` de la base puede quedarse como está (cambiarlo no aporta); solo cambia cómo se lee.

---

## 3. El flujo propuesto

### 3.1 Los estados de una valoración

Cada paciente que requiere valoraciones tiene dos hilos independientes: VPO y VPA. Cada uno pasa por estos estados, y **cada estado dice quién tiene la pelota**:

| Estado | Cómo se lee el pendiente | Pelota |
|---|---|---|
| Por pedir | «Pedir valoración preoperatoria a Medicina interna» | Residente |
| Pedida | «Revisar si ya valoró Medicina interna» | El servicio que valora |
| En espera de lo pedido | «VPO en espera de: laboratorios, indicaciones (1 de 2)» | Quien tenga cada pendiente hijo |
| Por pedir revaloración | «Pedir revaloración a Medicina interna» | Residente |
| Decisión de jefatura | «No es candidato a cirugía · decisión de jefatura» | Jefe |
| Cerrada: apto / apto con recomendaciones | (desaparece de pendientes; queda en la ficha) | — |
| Cerrada sin valorar | «Se operó de urgencia» · «Se va sin operarse» | — |

```mermaid
stateDiagram-v2
    [*] --> PorPedir: nace con el protocolo
    PorPedir --> Pedida: imprime 4-30-200 / «ya la entregué»
    Pedida --> Apta: Apto
    Pedida --> AptaConRec: Apto con recomendaciones (texto)
    Pedida --> EnEspera: No apto · pidió algo
    Pedida --> PorPedir: No apto · pasa a otro servicio (solo VPO)
    Pedida --> DecisionJefatura: No apto · no es candidato a cirugía
    EnEspera --> EnEspera: un hijo contesta y pide más (nietos)
    EnEspera --> PorPedirRevaloracion: todo lo pedido está (solo)
    PorPedirRevaloracion --> Pedida: imprime 4-30-200 de revaloración
    PorPedirRevaloracion --> EnEspera: «Todavía no está en condiciones»
    DecisionJefatura --> SinValorar: Se va sin operarse (candado existente)
    DecisionJefatura --> PorPedirRevaloracion: Pedir otra opinión
    Apta --> PorPedirRevaloracion: «Pedir revaloración» (cambió algo)
    AptaConRec --> PorPedirRevaloracion: «Pedir revaloración» (cambió algo)
    PorPedir --> SinValorar: se operó de urgencia
    Pedida --> SinValorar: se operó de urgencia
    EnEspera --> SinValorar: se operó de urgencia
    Apta --> [*]
    AptaConRec --> [*]
    SinValorar --> [*]
```

«Pasa a otro servicio» vuelve a «Por pedir» porque es el mismo hilo con otro dueño: ahora dice «Pedir valoración preoperatoria a Cardiología».

### 3.2 Capturar el resultado: una pregunta por pantalla

Se abre desde el pendiente «Revisar si ya valoró …» (ficha, Resumen de piso o pendientera). Usa el mismo embudo de pasos que ya existe para las salidas (`EmbudoPasos`): barra de avance, una pregunta, opciones grandes, «Atrás».

**Pregunta 1 · «¿Cómo salió la valoración preoperatoria?»** (subtítulo: «Medicina interna · pedida hace 2 d · folio 000123»)
- **Apto** — «Sin indicaciones» → guarda en ese toque y deja «Deshacer».
- **Apto con recomendaciones** — «Puede operarse; dejó indicaciones» → pregunta 2a.
- **No apto** — «Pidió algo o no puede operarse» → pregunta 2b.
- Abajo, discreto: «Todavía no contesta» (cierra sin guardar; el reloj sigue).

**Pregunta 2a · «¿Qué recomendaciones dejó?»** Campo de texto grande, obligatorio. Ayuda: «Escríbelas como vienen en la nota. Se verán al programar y en la entrega.» Ejemplo en gris: «Tomar antihipertensivo la mañana de la cirugía. Medias compresivas. 2 paquetes globulares disponibles.» Botón secundario: «Agregar foto de la valoración» (ya existe la foto ligada al pendiente). «Guardar» → cierra el hilo. Nunca hay catálogo de recomendaciones.

**Pregunta 2b · «¿Por qué no es apto?»** Texto obligatorio. Arriba, frases que solo ahorran teclear y se pueden editar: «Descontrol de glucosa», «Descontrol de presión», «Desequilibrio hidroelectrolítico», «Antecedente cardiaco», «Infección de vías aéreas». Se guarda como texto.

**Pregunta 3 · «¿Qué sigue?»** Aquí Argus aplica la regla del servicio; las opciones cambian según quién valoró:

| Quién valoró | Opciones |
|---|---|
| **Anestesiología (VPA)** | «Pidió algo y vuelve a valorar» · «No es candidato a cirugía» |
| **Medicina interna (VPO)** | «Pidió corregir algo y vuelve a valorar» · «Pidió valoración por otro servicio» · «No es candidato a cirugía» |
| **Otro servicio que ya es dueño de la VPO (cardiología)** | «Pidió estudios y vuelve a valorar» · «Pidió valoración por otro servicio» · «No es candidato a cirugía» |

- En la VPA **no existe** la opción de pasar la valoración a otro servicio: si anestesia quiere a neumología, eso es una interconsulta hija y la revaloración vuelve a anestesia.
- «Pidió valoración por otro servicio» → **Pregunta 3b · «¿A qué servicio?»**: «Cardiología» (grande, primera) · «Neumología» · «Nefrología» · «Otro» (texto). Subtítulo fijo: «La valoración preoperatoria pasa a ser de ese servicio. Ya no se reinterconsulta a Medicina interna.» → resumen.

**Pregunta 4 · «¿Qué pidió?»** Se pueden marcar varias; cada una nace como pendiente propio con su formato:

| Opción | Pendiente que nace (ya existen) | Formato y segundo tiempo |
|---|---|---|
| Laboratorios | «Laboratorios» / «Laboratorio especial» | Solicitud de laboratorio → «Recabar laboratorios» |
| Estudio de imagen o gabinete | «Estudio de imagen» con texto | Solicitud de rayos X o 4-30-200 → «Recabar estudio» |
| Interconsulta a otro servicio | «Valoración o interconsulta» con el servicio | 4-30-200 → «Revisar si ya contestó» |
| Estudio o consulta en otra unidad | «Envío a otra unidad» | 4-30-8 → «Esperar respuesta de la unidad» |
| Cambiar indicaciones | «Otro»: «Actualizar indicaciones: …» | Sin formato; se cierra diciendo cómo |
| Esperar a que mejore | «Revisar si ya está en condiciones» | Sin formato; lo pregunta «Actualizar hoy» cada día |
| Otro | «Otro» con texto | Se cierra diciendo cómo |

Después de marcar, **una pantalla por cada cosa marcada** con su detalle: «¿Qué laboratorios?» (texto; ej. «Glucosa en ayuno y HbA1c»), «¿Qué estudio?», «¿A qué servicio?», «¿Qué indicaciones?». Así cada pendiente nace con nombre y la solicitud impresa sale completa.

**Última pantalla · «Esto va a pasar»** (resumen que se lee, no se llena):
> **VPO · no apto por ahora** — Descontrol de glucosa
> Nacen 2 pendientes: «Pedir laboratorios: glucosa en ayuno y HbA1c» · «Actualizar indicaciones: ajustar insulina»
> La valoración queda **en espera**. Cuando los dos estén, Argus te pedirá **la revaloración a Medicina interna**.
> El paciente pasa a **En evolución · no apto (VPO)**.

Botón: «Guardar». Después, 10 minutos de «Deshacer».

### 3.3 Mientras está «en espera de…»

- El pendiente madre **no se palomea**. Al tocarlo abre el hilo: qué se pidió, quién lo tiene, cuánto lleva cada cosa, y dos acciones: «Agregar algo que pidieron» y «Ver valoraciones anteriores».
- Cada hijo sigue el ciclo de dos tiempos de siempre (pedir → recabar) y aparece en la pendientera como cualquier pendiente, con una leyenda: «Para la VPO». Por el principio del servicio (lo que destraba va primero), **los hijos de una valoración suben en el orden sugerido**.
- **Ramas de varios niveles.** Cuando el hijo es una interconsulta y se cierra, Argus pregunta **«¿Qué contestó Neumología?»**: «Sin pendientes» (cierra con una nota de lo que dijo) · «Pidió algo más» → la misma pregunta 4 («¿Qué pidió?»), y nacen nietos colgados de esa interconsulta. La madre sigue en espera hasta que no quede nada abierto en ningún nivel. En la ficha se ve como árbol sangrado.
- «Esperar a que mejore»: en «Actualizar hoy» del paciente aparece una opción más: **«Ya está en condiciones de revalorar»**. Un toque la cumple.

### 3.4 Regreso a «pedir revaloración»: solo

Cuando se cierra el último pendiente pedido, **la madre cambia sola** a «Pedir revaloración a Medicina interna» (o a Anestesiología, o a Cardiología: lo decide la regla, no el residente). No hay toque de confirmación intermedio: el toque es el trabajo mismo, imprimir la 4-30-200.

- La 4-30-200 de revaloración sale **ya redactada**: «Revaloración preoperatoria. Motivo previo: descontrol de glucosa (2 dic). Se realizó: glucosa 132 mg/dL (4 dic); se ajustó insulina.» El residente la revisa y la imprime.
- En la misma hoja hay una salida para el caso real en que lo pedido está pero el paciente no: **«Todavía no está en condiciones»** → pregunta «¿Qué falta?» (la misma pregunta 4) y la madre vuelve a «en espera».
- Por qué solo y no con un toque: el fallo que describe Ángel es justo el olvido entre «ya salieron los laboratorios» y «mandar la reinterconsulta». Un paso de confirmación es un lugar más donde olvidarse. El costo —que Argus pida revalorar con una glucosa todavía alta— se cubre mostrando el resultado en la hoja y con «Todavía no está en condiciones».

### 3.5 Las reglas por servicio (las aplica Argus)

1. **VPA:** siempre la revalora Anestesiología. Sin excepción.
2. **VPO, interna pide corregir:** revalora Medicina interna.
3. **VPO, interna pide otro servicio:** la valoración preoperatoria pasa a ser de ese servicio. Argus pone «Pedir valoración preoperatoria a Cardiología» (4-30-200 con el motivo ya escrito). Medicina interna sale del hilo: no se le vuelve a pedir nada.
4. **El nuevo dueño puede pedir estudios** (ecocardiograma, enzimas, péptido natriurético): rondas de «en espera → pedir revaloración a Cardiología», las que hagan falta. Puede a su vez pasarla a otro servicio.
5. **Dos finales:** «Apto con recomendaciones» (cierra) o «No es candidato a cirugía» (decisión de jefatura).

### 3.6 «No es candidato a cirugía»

- El residente captura lo que escribió el valorador (pregunta 2b + «No es candidato a cirugía»). La madre queda **«No es candidato a cirugía · decisión de jefatura»**; pelota: el jefe.
- Al jefe le aparece en «Solo tú lo resuelves» (una celda más: «Decisiones de cirugía · 1») y en su tarjeta «Ahora». Al abrirla, una pregunta: **«¿Qué se decide con este paciente?»**
  - **«Se va sin operarse»** → abre el candado que ya existe, con «Manejo conservador» ya elegido (`fn_se_va_sin_operarse`, `0421`): cierra el protocolo como «ya no aplica», el paciente queda En evolución y sigue el alta normal. Nota opcional: «Se habló con la familia».
  - **«Pedir otra opinión»** → «¿A qué servicio?» → la madre vuelve a «Pedir valoración a …».
  - (Si Ángel lo confirma, pregunta 3 del final) **«Se opera aceptando el riesgo»** → pide una nota obligatoria; la valoración se cierra como «No apta; se opera por decisión de jefatura» y el paciente aparece en «Listos para programar» con esa leyenda en rojo.
- El residente no puede tomar esta decisión; el médico de base tampoco.

### 3.7 «Programar con recomendaciones»

**Dónde se escriben:** solo en la pregunta 2a. Se pueden corregir después desde la ficha («Editar recomendaciones»; se guarda quién y cuándo, y la versión anterior no se borra).

**Dónde se leen:**

| Lugar | Cómo |
|---|---|
| **Ficha** | Arriba, junto al estado y fuera de «Más»: tarjeta «Con recomendaciones» con el texto completo, de quién es y la fecha: «VPO · Medicina interna · 3 dic» / «VPA · Anestesiología · 3 dic». |
| **Resumen de piso → Listos para programar** | El renglón lleva la marca «Con recomendaciones» y el texto debajo (dos líneas; se despliega al tocar). |
| **Preparar para mañana y Programados** | El texto completo, porque ahí es donde se cumple («tomar antihipertensivo 6:00»). |
| **Tablero del jefe** | Solo cifras, como se decidió: «Listos para programar 6 · 2 con recomendaciones». |
| **Censo impreso** | La columna VPO·VPA ya imprime «Apto c/rec.». Para no cambiar alturas ni pacientes por hoja, el texto va en un **anexo al final**: «Recomendaciones de listos y programados», una línea por paciente. Opción del modal de impresión, encendida de fábrica. |
| **Entrega de guardia** | En los programados para el día siguiente, el texto como «qué vigilar» ya escrito. |
| **Quirófano (enganche, no se construye)** | `rutaProgramar` y los «avisos de programación» que ya calcula la base llevan el texto a la solicitud y a la hoja de programación cuando exista el bloque. |

**No son pendientes y no bloquean nada**, como pidió Ángel. Dos apoyos opcionales, ninguno obligatorio:
- «Ya están en las indicaciones» — una marca de un toque en la ficha (quién y cuándo). No cambia ningún estado.
- «Convertir en pendiente» — para la recomendación que sí tiene logística (ver §7, riesgo 2).

**Al revalorar:** las recomendaciones pertenecen a la valoración vigente de cada tipo. Si se revalora, **las nuevas sustituyen a las anteriores**; las anteriores quedan en «Valoraciones anteriores» de la ficha, tachadas, nunca borradas. Mientras la revaloración está en curso, las viejas se muestran en gris con «en revaloración» y el paciente no aparece en «Listos». En la ruta de cardiología, lo que haya escrito interna queda en el historial; lo vigente es lo del cardiólogo. VPO y VPA llevan cada una las suyas y se muestran las dos.

### 3.8 El botón de programar ya no pregunta

- **Se elimina** la pregunta «¿El protocolo está completo y el paciente es apto?» y con ella «Sí, está listo» / «No, hizo falta algo». Lo que hoy es «listo sin confirmar» y «listo confirmado» pasa a ser un solo estado: **Listo para programar**.
- El renglón enseña la evidencia en una línea, para que el ojo humano siga revisando sin que nadie le pregunte: «VPO apto 2 dic · VPA apto c/rec. 3 dic · labs vigentes hasta el 28 dic».
- **Los faltantes que venían de una valoración** (más laboratorios, valoración por otro servicio, control metabólico, suspender anticoagulante) ya no se capturan aquí: se capturan al contestar la valoración (§3.2). Si aparecen después («anestesia lo vio otra vez y ahora pide…»), la entrada es **«Pedir revaloración»** o **«Capturar nueva valoración»** en la ficha.
- **Los que no vienen de una valoración** quedan en una acción secundaria del renglón y de la ficha, **«Algo lo detiene»**, que nadie está obligado a tocar. Una pregunta: «¿Qué lo detiene?»

| Opción | Qué hace Argus | ¿Sigue en «Listos»? |
|---|---|---|
| Material no disponible | Nace «Material de osteosíntesis» (vale de material, dos tiempos) | **Sí**, con leyenda «Espera material · 3 d» |
| Sin tiempo quirúrgico | Solo anota la leyenda y desde cuándo | **Sí**, «Sin tiempo quirúrgico · 2 d» |
| Piel o infección en el sitio | Pregunta «¿Qué se va a hacer?» (curaciones, antibiótico, interconsulta) y nacen esos pendientes | **No**: pasa a «Les falta algo» hasta que se cierren |
| Otro | Texto; nace como «Otro» | No |

  Material y tiempo quirúrgico no son protocolo: el paciente está listo y lo que falla es el hospital. Por eso se quedan en la lista, a la vista del que programa, y serán del bloque de Quirófano cuando exista.
- **Laboratorios vencidos:** sigue siendo automático y sin preguntar, como hoy: al vencer, el paciente sale de «Listos», nace «Actualizar laboratorios» y aparece en «Les falta algo: laboratorios vencidos». Se agrega un **aviso antes**: «Labs vencen en 3 días» en el renglón de «Listos», para programarlo o renovarlos a tiempo. Al capturar los nuevos en rango, vuelve solo a «Listos» con sus recomendaciones intactas.

### 3.9 Estado del paciente

Ángel dijo, en el ejemplo de anestesia: «el paciente pasa a evolución». La propuesta lo aplica a todo «no apto»: el paciente pasa a **En evolución · no apto (VPO)** con el motivo, y vuelve solo a «Listo para programar» o «Completar protocolo» cuando la revaloración sale apta. Ventajas: ya trae «Actualizar hoy» diario (donde vive «Ya está en condiciones de revalorar») y la alerta por días en evolución. Hay que confirmarlo (pregunta 1 del final) porque hoy «En evolución» significa operado o conservador, y habría que distinguirlos con la leyenda.

---

## 4. Los tres recorridos que contó Ángel

Paciente ficticio en los tres. «T» = toques del residente; teclear no se cuenta como toque.

### 4.1 Medicina interna pide corregir la glucosa
*Cama 12 · Rosa Canul Pech, 68 a · fractura de cadera · diabética.*

| # | Qué pasa | Quién | T | Pelota después |
|---|---|---|---|---|
| 1 | Nace «Pedir valoración preoperatoria a Medicina interna» con el protocolo | Argus | 0 | Residente |
| 2 | Abre el pendiente → «Imprimir solicitud» (4-30-200) | Residente | 2 | Medicina interna |
| 3 | Interna valora y escribe: no apto, glucosa 286; pide glucosa en ayuno, HbA1c y ajustar insulina | Medicina interna | — | Residente |
| 4 | Abre «Revisar si ya valoró» → **No apto** → por qué: «Descontrol de glucosa» → qué sigue: **«Pidió corregir algo y vuelve a valorar»** → qué pidió: **Laboratorios** + **Cambiar indicaciones** → «¿Qué laboratorios?» → «¿Qué indicaciones?» → **Guardar** | Residente | 9 | Residente (2 hijos por pedir) |
| 5 | La VPO dice «en espera de: laboratorios, indicaciones (0 de 2)». Paciente: En evolución · no apto (VPO) | Argus | 0 | |
| 6 | «Actualizar indicaciones: ajustar insulina» → «Hecho» → cómo: «Indicaciones actualizadas» | Residente | 3 | |
| 7 | «Pedir laboratorios: glucosa en ayuno, HbA1c» → «Imprimir solicitud» | Residente | 2 | Laboratorio |
| 8 | Salen los resultados → «Recabar laboratorios» → captura glucosa 132 | Residente | 2 + valores | |
| 9 | **La VPO cambia sola a «Pedir revaloración a Medicina interna»**; sube en la pendientera | Argus | 0 | Residente |
| 10 | La abre → 4-30-200 ya redactada → «Imprimir solicitud» | Residente | 2 | Medicina interna |
| 11 | Interna revalora: apto, «insulina NPH la noche previa; glucometría antes de pasar a quirófano» | Medicina interna | — | Residente |
| 12 | «Revisar si ya valoró» → **Apto con recomendaciones** → escribe → **Guardar** | Residente | 3 | — |
| 13 | Con la VPA apta: **Listo para programar · con recomendaciones**, sin preguntas | Argus | 0 | Quien programa |

Total del residente: 23 toques repartidos en 7 momentos. Hoy el paso 4 son 3 toques, pero los pasos 5, 9 y 10 dependen de que alguien se acuerde, y la recomendación del paso 12 no se ve.

### 4.2 Medicina interna pide cardiología; cardiología pide eco y enzimas
*Cama 7 · Manuel Dzul Chan, 74 a · fractura de fémur · infarto hace 3 años.*

| # | Qué pasa | Quién | T | Pelota después |
|---|---|---|---|---|
| 1–2 | Pide VPO a Medicina interna (4-30-200) | Residente | 2 | Medicina interna |
| 3 | Interna: no apto, antecedente cardiaco; pide valoración por cardiología | Medicina interna | — | Residente |
| 4 | **No apto** → «Antecedente cardiaco» → **«Pidió valoración por otro servicio»** → **Cardiología** → **Guardar** | Residente | 6 | Residente |
| 5 | La VPO se lee **«Pedir valoración preoperatoria a Cardiología»**. En la ficha: «La VPO ahora es de Cardiología (antes Medicina interna, 2 dic)» | Argus | 0 | |
| 6 | La abre → 4-30-200 a Cardiología con el motivo ya escrito → «Imprimir solicitud» | Residente | 2 | Cardiología |
| 7 | Cardiología ve al paciente: pide ecocardiograma, enzimas cardiacas y péptido natriurético | Cardiología | — | Residente |
| 8 | **No apto** → por qué: «Requiere estudios» → **«Pidió estudios y vuelve a valorar»** → **Laboratorios** + **Estudio de imagen o gabinete** → «¿Qué laboratorios?» «Enzimas cardiacas y BNP» → «¿Qué estudio?» «Ecocardiograma» → **Guardar** | Residente | 9 | Residente |
| 9 | Imprime la solicitud de laboratorio y la del ecocardiograma | Residente | 4 | Laboratorio · Gabinete |
| 10 | Recaba los laboratorios (captura); el eco tarda 3 días: la VPO dice «en espera de: ecocardiograma (1 de 2) · 3 d» y el eco sale en «Pendientes más antiguos» | Residente | 2 + valores | Gabinete |
| 11 | «Recabar estudio: ecocardiograma» → «Ya está» (nota: «FEVI 45 %») | Residente | 3 | |
| 12 | **La VPO cambia sola a «Pedir revaloración a Cardiología»** (no a interna) | Argus | 0 | Residente |
| 13 | 4-30-200 redactada → «Imprimir solicitud» | Residente | 2 | Cardiología |
| 14a | Cardiología: **apto con recomendaciones** («continuar betabloqueador; agregar amiodarona; monitoreo posquirúrgico 24 h») → captura | Residente | 3 | — |
| 14b | O bien: **no es candidato a cirugía** («FEVI 20 %, riesgo inminente») → **No apto** → por qué → **«No es candidato a cirugía»** → Guardar | Residente | 5 | **Jefe** |
| 15b | Jefe, desde «Solo tú lo resuelves»: «¿Qué se decide?» → **«Se va sin operarse»** → «Manejo conservador» ya marcado → Guardar | Jefe | 3 | — |

Camino 14a: 33 toques del residente en 9 momentos, a lo largo de unos 6 días. En ningún momento tuvo que recordar a quién le tocaba.

### 4.3 Anestesiología: no apto por infección de vías aéreas
*Cama 21 · Luis Uc May, 9 a · fractura supracondílea · VPO no requerida.*

| # | Qué pasa | Quién | T | Pelota después |
|---|---|---|---|---|
| 1–2 | Pide VPA (4-30-200) | Residente | 2 | Anestesiología |
| 3 | Anestesia: no apto, infección de vías aéreas superiores; pide valoración por neumología (o pediatría) y esperar | Anestesiología | — | Residente |
| 4 | **No apto** → «Infección de vías aéreas» → **«Pidió algo y vuelve a valorar»** (única opción además de «no es candidato») → **Interconsulta a otro servicio** + **Esperar a que mejore** → «¿A qué servicio?» «Neumología» → **Guardar** | Residente | 8 | Residente |
| 5 | Paciente: **En evolución · no apto (VPA): infección de vías aéreas**. VPA «en espera de: Neumología, mejoría (0 de 2)» | Argus | 0 | |
| 6 | «Pedir interconsulta a Neumología» → «Imprimir solicitud» | Residente | 2 | Neumología |
| 7 | Neumología contesta y deja tratamiento. «Revisar si ya contestó» → **«¿Qué contestó Neumología?»** → «Pidió algo más» → **Cambiar indicaciones** → «Amoxicilina 7 días» → Guardar | Residente | 6 | Residente |
| 8 | «Actualizar indicaciones: amoxicilina 7 días» → Hecho → «Indicaciones actualizadas» | Residente | 3 | Paciente |
| 9 | Cada día, «Actualizar hoy»: «Sigue igual» (1 toque). El día 5: **«Ya está en condiciones de revalorar»** | Residente | 1 por día | |
| 10 | **La VPA cambia sola a «Pedir revaloración a Anestesiología»** (nunca a neumología) | Argus | 0 | Residente |
| 11 | 4-30-200 redactada → «Imprimir solicitud» | Residente | 2 | Anestesiología |
| 12 | Anestesia: apto → **Apto** (guarda en ese toque) | Residente | 2 | — |
| 13 | **Listo para programar**, sin preguntas | Argus | 0 | Quien programa |

---

## 5. Que el retraso se vea

Sin notificaciones nuevas. Todo sale de dos relojes que ya existen en los pendientes: **desde que nació la valoración** (nunca se reinicia) y **desde que está en el paso actual**.

**La línea de la pelota**, igual en todos lados:
> **VPO · en espera de Cardiología · 3 d** — lleva 9 d en total · 3.ª vuelta

| Lugar (ya existe) | Qué se agrega |
|---|---|
| **Ficha** | El hilo completo: cada vuelta, quién valoró, qué pidió, árbol de hijos con su pelota y sus días. |
| **Pendientera / «Ahora» del residente** | Los pasos donde la pelota es suya («Pedir revaloración…», hijos por pedir) suben por la regla «lo que destraba va primero». |
| **Pendientes más antiguos** (Resumen de piso) | La madre nunca se cierra hasta salir apto, así que su antigüedad real aparece sola. Texto del paso actual, no «VPO» a secas. |
| **«Les falta algo»** (Resumen de piso) | Cada renglón agrupa por pelota: **Falta que pidamos** · **Esperando interconsultante** · **Esperando estudio** · **Esperando al paciente** · **Decisión de jefatura**. Es la lista que contesta «¿por qué no está listo y de quién depende?». |
| **«Ahora» del jefe** | Ya muestra lo atorado (solicitud sin recabar > 12 h). Se suma: valoración con pelota del residente > 12 h («no ha mandado la reinterconsulta»), y segunda vuelta no apta. |
| **Prioritarios del jefe** | Sin cambio: el jefe marca prioritario la madre o un hijo y entra a la realerta de siempre. |
| **«Solo tú lo resuelves»** | Celda nueva solo cuando hay «No es candidato a cirugía». |
| **Tablero, bloque Piso** | Dos cifras: «Listos 6 · 2 con recomendaciones» y «Valoraciones detenidas 4 · la más antigua 9 d». |
| **Indicadores (después)** | Los tiempos quedan guardados desde el primer día: días por pelota y por servicio («Medicina interna tarda 1.8 d en contestar», «pedimos la revaloración 14 h después de tener todo»). Es el dato que explica las estancias largas. |

**Médico de base:** ve el hilo de sus pacientes y puede «Agregar algo que pidieron» y **asignar** la madre o cualquier hijo a un residente. No captura resultados ni completa hijos (decisión del 3 dic). **Jefe:** asigna, marca prioritario, decide el «no candidato»; completar es acción secundaria.

---

## 6. Casos límite

| Caso | Qué hace Argus |
|---|---|
| **VPO y VPA no aptas a la vez** | Dos hilos independientes, cada uno con su dueño y su revaloración. Si las dos piden lo mismo (control de glucosa), **el pendiente es uno solo** y cuenta para las dos; no se duplica. El paciente dice «En evolución · no apto (VPO y VPA)». Cada una pide su revaloración cuando lo suyo está. |
| **Un hijo «no se pudo»** (no hay ecocardiograma en la unidad) | El hijo se cierra con su motivo, como hoy. La madre **no avanza como si nada**: pregunta **«No se pudo: ecocardiograma. ¿Qué hacemos?»** → «Pedirlo de otra forma» (ofrece «Envío a otra unidad», 4-30-8) · «Pedir revaloración así» (la 4-30-200 dice qué no se pudo) · «Que decida el jefe» (entra a sus prioritarios). |
| **Se opera de urgencia sin valoración** | Al registrar la cirugía realizada, las valoraciones abiertas se cierran solas como «Se operó de urgencia sin valoración» (queda para indicadores). Los hijos que siguen abiertos dejan de ser «para la VPO» y quedan como pendientes normales; el egreso ya obliga a decidir cada uno. |
| **La revaloración vuelve a salir no apta** | Es otra vuelta del mismo hilo: mismas preguntas. La antigüedad no se reinicia. A la segunda vuelta no apta el caso aparece en «Ahora» del jefe. |
| **Valoración apta y vencen los laboratorios** | El paciente sale de «Listos» por los laboratorios (automático). La valoración y sus recomendaciones **siguen vigentes**; al capturar laboratorios nuevos en rango vuelve solo. Si la valoración tiene más de 30 días (configurable por servicio), el renglón avisa «VPO de hace 34 d» sin bloquear, con «Pedir revaloración» a un toque. Ver pregunta 5. |
| **Cambió algo después de salir apto** (fiebre, nueva arritmia, cirugía suspendida «por valoración») | «Pedir revaloración» en la ficha → «¿Por qué?» (texto) → la madre se reabre en «Pedir revaloración a …» y sale de «Listos». Enganche con Quirófano: una suspensión del grupo «Valoración» hará lo mismo sola. |
| **Reingreso** | Las valoraciones son de cada estancia: el reingreso empieza con hilos nuevos. En la primera pregunta se muestra como referencia «Estancia anterior (egresó 20 nov): VPO apto con recomendaciones: …». No cuenta para el protocolo. |
| **Llega con la valoración ya hecha** (consulta externa, ingreso) | El embudo de ingreso usa las mismas preguntas: «Apto con recomendaciones» pide el texto; «No apto» sigue con por qué → qué sigue → qué pidió. |
| **Deshacer** | 10 minutos, quien lo hizo o el jefe, como en el resto de Piso. Deshacer un resultado: la valoración queda anulada (no borrada), los hijos que nacieron y siguen «por pedir» se cancelan, los que ya se imprimieron se quedan y se avisa cuáles, y la madre regresa a «Revisar si ya valoró». Pasado el plazo: «Corregir valoración» en la ficha (anula y captura de nuevo; queda el rastro). |
| **Se agrega algo a medio camino** | «Agregar algo que pidieron» en el hilo: misma pregunta 4. Si la madre ya estaba en «Pedir revaloración», regresa a «en espera». |
| **Se va sin operarse a medio hilo** | El candado existente cierra madre e hijos de protocolo como «ya no aplica». Como ahora la madre sigue abierta tras un «no apto», **el candado sí pregunta** (se tapa el hueco de §1.2). |
| **Pasa a cargo de otro servicio o se traslada** | Los hilos siguen la suerte de los demás pendientes de protocolo (sin regla nueva). |
| **Dos personas capturan a la vez** | Clave de idempotencia y versión, como hoy: la segunda ve «Ya la capturó R2 Tun hace 1 min». |
| **Paciente que no requería valoración y anestesia la pide** | Pendiente rápido «Valoración» → nace el hilo en «Por pedir». |

---

## 7. Costos y riesgos (dicho sin adornos)

1. **Quitar la pregunta al programar quita el último filtro humano.** Hoy «Sí, está listo» obliga a alguien a mirar. Sin ella, «Listo» depende de que lo capturado sea cierto: si un residente toca «Apto» por error, el paciente baja a quirófano y lo suspenden. Mitigación: la línea de evidencia en el renglón, «Deshacer», «Algo lo detiene» a un toque y (recomendado) la foto de la valoración. No lo elimina.
2. **No toda «recomendación» es un plumazo.** «Contar con 2 paquetes globulares» necesita donadores y banco de sangre; «suspender anticoagulante 5 días» es en realidad esperar. Si todo va a texto libre, eso puede quedar sin hacer y aparecer el día de la cirugía. Propuesta: respetar que no bloquean, pero ofrecer «Convertir en pendiente» junto al texto y medir cuántas suspensiones traen una recomendación sin cumplir. Si son muchas, se revisa con Ángel.
3. **«Una pregunta por pantalla» son más toques** que la hoja actual (9 contra 3 en un «no apto»). Es lo que pide el criterio del 3 dic y es correcto: lo que se ahorra son los pendientes que hoy hay que inventar y recordar. Pero el embudo debe guardar borrador (ya existe) por si lo interrumpen a medio camino.
4. **El regreso automático puede pedir revalorar antes de tiempo** (lo pedido está, el paciente no). Cubierto con el resultado a la vista y «Todavía no está en condiciones»; el riesgo residual es una interconsulta de más, que cuesta menos que una olvidada.
5. **«En evolución» para los no aptos** mezcla operados con no operados si no se rotula bien, y obliga a «Actualizar hoy» diario en más pacientes (un toque: «Sigue igual»). A cambio da el reloj y la pregunta diaria gratis.
6. **Texto libre en motivos y en lo pedido** hace más pobres los indicadores («¿cuántos no aptos por glucosa?»). Las frases sugeridas ayudan a que el texto se parezca; aun así, la estadística fina por motivo no será exacta. Las recomendaciones no se tocan: siempre texto.
7. **Depende de que el residente capture la respuesta del interconsultante.** Si interna valoró y nadie lo captura, el reloj culpa a interna. La línea «pedida hace 2 d» en «Ahora» del jefe ayuda, pero Argus no puede saber que la nota ya está en el expediente.
8. **Es la pieza más grande de Piso hasta hoy** (reglas en la base, embudo nuevo, cambios en programar, estados y lecturas). Por eso se parte en entregas chicas (§10), y las dos primeras ya resuelven lo que Ángel vio en staging.

---

## 8. Alternativas

### 8.1 El modelo del flujo

| | A. Hilo vivo con árbol guiado por preguntas **(recomendada)** | B. Arreglo mínimo | C. Hilo vivo, lista plana por vueltas |
|---|---|---|---|
| Qué es | Lo descrito en §3: la madre no se cierra, hijos y nietos, reglas por servicio, regreso solo | Solo vocabulario, recomendaciones visibles y quitar la pregunta. El «no apto» sigue cerrando el pendiente, pero hace nacer «Revalorar VPO» y deja agregar pendientes a mano | Como A, pero todo lo pedido cuelga directo de la madre; lo que pida un interconsultante hijo se agrega a la misma lista |
| A favor | Cubre todas las ramas; el residente no recuerda nada; el retraso queda atribuido | Una o dos entregas; poco riesgo | Más simple de construir y de leer en el teléfono |
| En contra | La más cara | No dirige: el residente sigue decidiendo qué pedir, a quién y cuándo; el retraso no se atribuye; no resuelve cardiología | Pierde quién pidió qué; contradice «con todas sus ramificaciones» |

Recomendación: **A**, construida empezando por lo que contiene B (entregas 1 y 2), para que lo visible llegue pronto.

### 8.2 Regreso a «pedir revaloración»
- **Solo (recomendada):** al cerrarse lo último pedido. Con «Todavía no está en condiciones» como salida.
- **Con un toque:** Argus pregunta «Ya está todo. ¿Está en condiciones de revalorar?». Más seguro clínicamente, pero es un paso que se puede olvidar y alarga la estancia justo donde hoy se alarga.
- **Solo, e imprime sin revisar:** descartada; la 4-30-200 debe leerla quien la firma.

### 8.3 Estado del paciente con «no apto»
- **En evolución · no apto (recomendada, es lo que dijo Ángel):** reloj y pregunta diaria incluidos.
- **Se queda en «Completar protocolo»:** no toca estados; pero dice «completar» cuando no hay nada que completar sino esperar.
- **Estado nuevo «No apto»:** el más claro en el censo, pero es un estado más en todas las vistas, filtros e impreso.

---

## 9. Impacto en el modelo de datos (a grandes rasgos; sin migraciones)

Todo cumple las reglas de varias unidades de `CLAUDE.md`: tablas nuevas con `unidad_id` y `servicio_id` obligatorios y llave compuesta a `servicios` y a sus padres; RLS activo y forzado con políticas por `app.servicio_id()`; sin `delete`; funciones `security definer` que toman el servicio de la sesión en su primera línea (`app.exigir_captura()`) y buscan todo id dentro de él; `unique` y claves de idempotencia con servicio; ninguna zona horaria fija nueva (la fecha de la valoración se calcula con una función que recibe el servicio, no con `app.fecha_merida`); nada de caché sobre datos; cada prueba SQL siembra dos unidades y comprueba que la vecina no ve ni toca hilos, hijos ni recomendaciones.

1. **La madre es el pendiente `vpo`/`vpa` que ya existe.** Cambia la regla: `fn_capturar_valoracion` solo lo cierra con apto o apto con recomendaciones. Su estado se **deduce** (como la fase pedir/recabar de `0401`): solicitud vigente, última valoración, hijos abiertos. No se guarda un estado que pueda desfasarse.
2. **`valoraciones` (ya existe)** gana: quién valoró (servicio, texto), el motivo del no apto, qué sigue (`revalora` · `pasa_a_otro_servicio` · `no_candidato`), y a qué solicitud contesta (la vuelta). La nota pasa a ser obligatoria con `condicionada` (son las recomendaciones) y con `no_apto` (es el motivo); candado en la base. Ediciones de recomendaciones como versiones, sin pisar.
3. **Dueño actual de la valoración** (medicina interna / anestesiología / otro texto): un dato del hilo con historial (quién era antes y desde cuándo). Para la VPA la base rechaza cualquier dueño que no sea anestesiología.
4. **Tabla nueva de «lo pedido»**: liga un pendiente hijo con su padre (la madre u otro hijo), la valoración que lo originó y el servicio que lo pidió. Es una tabla y no una columna porque un mismo pendiente puede servir a la VPO y a la VPA a la vez. Único por (servicio, padre, hijo).
5. **Varios pendientes abiertos del mismo tipo:** el índice «uno abierto por tipo» debe admitir varios, distinguidos por texto, en interconsulta, estudio de imagen y envío a otra unidad (hoy solo «Otro» y «Laboratorio especial»).
6. **Tipo de pendiente nuevo** «revisar si ya está en condiciones» (se cumple desde «Actualizar hoy»).
7. **Solicitudes por vuelta:** `pendiente_solicitudes` ya admite una vigente por pendiente; cada revaloración es una solicitud nueva y la anterior queda «contestada» (no «deshecha»), con su folio.
8. **Programar:** se retiran `fn_confirmar_programar`, `fn_condicionar_programar` y los faltantes manuales; `programar_eventos` se conserva como historial. La condición viva queda «listo» o «le falta» (texto de pantalla; el valor guardado puede seguir igual). «Algo lo detiene» es un registro propio con motivo, desde cuándo y quién.
9. **Estados:** `app.recalcular_estado` y `estadoDelPaciente` suman la regla «no apto vigente → en evolución con motivo» y su regreso. `app.protocolo_pendiente` (candado) no cambia: ahora encuentra la madre abierta.
10. **Lecturas:** el censo en un paso (`0230`) entrega por paciente el hilo resumido (estado, pelota, desde cuándo, hijos) y las recomendaciones vigentes; `programacion_servicio` y Resumen de piso las pintan. La regla de la pelota vive una sola vez en SQL y su espejo en `src/lib/dominio/censo/`, con prueba de paridad como las demás.
11. **Tareas programadas:** ninguna nueva hace falta (todo se deduce al leer). Si se agrega alguna, va servicio por servicio.
12. **Datos existentes (staging):** valoraciones `no_apto` vigentes sin pendiente → se les abre la madre en «Pedir revaloración»; «Programar» condicionados a mano → sus faltantes quedan como pendientes normales; `condicionada` sin nota → «Apto con recomendaciones · sin texto capturado», con aviso para escribirlo.

Frontera legal: nada de esto envía ni lee de PHEDS ni de otro sistema del IMSS; los formatos se imprimen y se entregan en papel, como hoy.

---

## 10. Entregas chicas sugeridas

| # | Entrega | Qué ve Ángel al terminar | Toca base |
|---|---|---|---|
| 1 | **Recomendaciones que se ven** | «Apto con recomendaciones» pide el texto; aparece arriba en la ficha, en «Listos para programar», en Preparar para mañana, en la entrega y en el anexo del impreso. La palabra «condicionado» desaparece de las pantallas | Poco (nota obligatoria, lectura) |
| 2 | **Programar sin pregunta** | El botón ya no pregunta; renglón con evidencia; «Algo lo detiene»; aviso «labs vencen en N días» | Sí (retira confirmar/condicionar) |
| 3 | **El no apto ya no se pierde** | Embudo de una pregunta por pantalla; madre viva; hijos con formato; regreso solo a «Pedir revaloración» con 4-30-200 redactada; VPA siempre a anestesia, VPO de vuelta a interna; deshacer | Sí (la más grande) |
| 4 | **La valoración cambia de dueño** | «Pidió valoración por otro servicio» (cardiología); vueltas con el nuevo dueño; «¿Qué contestó?» con nietos | Sí |
| 5 | **No es candidato a cirugía** | Celda en «Solo tú lo resuelves»; decisión del jefe enlazada al candado «¿por qué se va sin operarse?» | Poco |
| 6 | **La pelota a la vista** | Línea de pelota y días en ficha, «Les falta algo» por pelota, «Ahora» del jefe, cifras del tablero; estado «En evolución · no apto» y «Ya está en condiciones» en Actualizar hoy | Lectura y estados |
| 7 | **Bordes** | Urgencia sin valoración, hijo que no se pudo, pedido compartido VPO/VPA, referencia de la estancia anterior, aviso de valoración antigua, ingreso con las mismas preguntas | Sí |

Cada entrega pasa `lint`, `tipos`, `pruebas`, `build` y `bd:todo`, con su prueba SQL de dos unidades. Los tiempos por pelota se guardan desde la entrega 3 aunque los indicadores se construyan después.

---

## 11. Textos exactos de interfaz

**Pendiente madre, según el paso**
- «Pedir valoración preoperatoria a Medicina interna» · «Pedir valoración preanestésica a Anestesiología»
- «Revisar si ya valoró Medicina interna» — «Pedida hace 2 d · folio 000123 · R2 Tun»
- «VPO en espera de: laboratorios, indicaciones» — «1 de 2 listo · lleva 3 d»
- «Pedir revaloración a Medicina interna» — «Ya está todo lo que pidió»
- «Pedir valoración preoperatoria a Cardiología» — «La VPO ahora es de Cardiología»
- «No es candidato a cirugía · decisión de jefatura»

**Embudo**
- «¿Cómo salió la valoración preoperatoria?» · «Apto — Sin indicaciones» · «Apto con recomendaciones — Puede operarse; dejó indicaciones» · «No apto — Pidió algo o no puede operarse» · «Todavía no contesta»
- «¿Qué recomendaciones dejó?» · «Escríbelas como vienen en la nota. Se verán al programar y en la entrega.» · «Agregar foto de la valoración»
- «¿Por qué no es apto?»
- «¿Qué sigue?» · «Pidió corregir algo y vuelve a valorar» · «Pidió valoración por otro servicio — La valoración pasa a ser de ese servicio» · «No es candidato a cirugía — Lo decide la jefatura»
- «¿A qué servicio pasa la valoración?» · «Ya no se reinterconsulta a Medicina interna.»
- «¿Qué pidió?» · «Marca todo lo que pidió. Cada cosa nace como pendiente con su formato.»
- «¿Qué laboratorios?» · «¿Qué estudio?» · «¿A qué servicio?» · «¿Qué indicaciones?»
- «Esto va a pasar» · «Nacen 2 pendientes» · «La valoración queda en espera. Cuando estén, Argus te pedirá la revaloración a Medicina interna.»
- Aviso al guardar: «VPO: no apto por ahora · nacieron 2 pendientes» · «Deshacer»

**Hilo y revaloración**
- «Para la VPO» (leyenda del hijo) · «Agregar algo que pidieron» · «Valoraciones anteriores»
- «¿Qué contestó Neumología?» · «Sin pendientes» · «Pidió algo más»
- «Revaloración preoperatoria. Motivo previo: … Se realizó: …» · «Todavía no está en condiciones»
- «No se pudo: ecocardiograma. ¿Qué hacemos?» · «Pedirlo de otra forma» · «Pedir revaloración así» · «Que decida el jefe»
- Actualizar hoy: «Ya está en condiciones de revalorar»

**Listo y recomendaciones**
- «Listo para programar» · «Con recomendaciones» · «VPO apto 2 dic · VPA apto c/rec. 3 dic · labs vigentes hasta el 28 dic» · «Labs vencen en 3 días»
- «Algo lo detiene» · «¿Qué lo detiene?» · «Material no disponible» · «Sin tiempo quirúrgico» · «Piel o infección en el sitio» · «Otro» · «Espera material · 3 d»
- Ficha: «Con recomendaciones» · «VPO · Medicina interna · 3 dic» · «Ya están en las indicaciones» · «Convertir en pendiente» · «Editar recomendaciones» · «Pedir revaloración»
- Estado: «En evolución · no apto (VPO)» · «Les falta algo» · grupos: «Falta que pidamos» · «Esperando interconsultante» · «Esperando estudio» · «Esperando al paciente» · «Decisión de jefatura»

**Jefe**
- «Decisiones de cirugía» · «¿Qué se decide con este paciente?» · «Se va sin operarse» · «Pedir otra opinión»

---

## 12. Preguntas que solo Ángel puede contestar

La opción recomendada va primero.

1. **«El paciente pasa a evolución»: ¿aplica a todo «no apto»?**
   a) Sí: todo no apto pasa a «En evolución · no apto (VPO/VPA)» con su motivo y vuelve solo al salir apto. b) Solo cuando hay que esperar al paciente (infección); si solo hay que corregir y recabar, sigue en «Completar protocolo». c) Nunca cambia de estado; solo se ve la leyenda.
2. **Cuando ya está todo lo que pidieron, ¿la revaloración aparece sola?**
   a) Sola, con «Todavía no está en condiciones» como salida. b) Argus pregunta primero «¿Ya está en condiciones?».
3. **«No es candidato a cirugía»: ¿qué puede decidir la jefatura?**
   a) «Se va sin operarse» o «Pedir otra opinión». b) Además, «Se opera aceptando el riesgo» (con nota obligatoria). ¿Existe ese tercer camino en tu servicio?
4. **¿Qué servicios pueden quedarse con la valoración preoperatoria además de cardiología?**
   a) Cualquiera (cardiología a un toque; los demás se escriben). b) Solo cardiología.
5. **¿La valoración caduca?**
   a) No bloquea; pasados 30 días avisa «VPO de hace 34 d» y deja «Pedir revaloración» a un toque. b) Caduca sola a los N días y vuelve a pedirse. c) No caduca ni avisa.
6. **Material no disponible y sin tiempo quirúrgico: ¿el paciente sigue en «Listos para programar»?**
   a) Sí, con la leyenda «Espera material · 3 d». b) No: pasa a «Les falta algo».
7. **¿Con qué papel se piden el ecocardiograma y otros estudios de gabinete?**
   a) 4-30-200 al servicio que lo hace (y 4-30-8 si es en otra unidad). b) Solicitud de rayos X. c) Otro formato que falta ligar.

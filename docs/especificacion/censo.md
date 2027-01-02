# Especificación estandarizada del censo

Fuente única para el equipo del censo. Consolida la especificación original (27-nov-2026), las decisiones del 28-nov-2026 (`docs/decisiones/2026-11-28-censo.md`) y la bitácora de referencia (`docs/referencias/censo-impreso.md`). Si algo choca con el plan maestro o la auditoría, **manda este documento**.

Principio rector: todo lo que capture un residente o médico debe poder hacerlo "un niño de 7 años". Nada clínico es bloqueante. Se capturan hechos; el sistema deduce.

## 1. Qué es

Censo clínico del servicio, paralelo al de PHEDS. Uno solo, vivo y continuo; cada día a las 07:00 (Mérida) se guarda un snapshot inmutable ("bitácora del día X al X+1", de 07:00 a 06:59), reimprimible y con valor legal. Lo usan a la vez el jefe, residentes y médicos de base, en celular y escritorio; se identifican eligiendo su nombre.

## 2. Vías de ingreso al censo

| Vía | Descripción |
|---|---|
| Posquirúrgico | Viene de cirugía, de urgencia o programada |
| Urgencias | Lesión de manejo quirúrgico, o complicación asociada a cirugía (infección, dehiscencia), o ingreso para antibiótico intravenoso |
| De otro servicio | Paciente ya hospitalizado en otro servicio con patología ortopédica; se agrega al censo porque también queda a cargo de ortopedia |
| Consulta externa | El médico de base lo ingresa para programación oportuna o toma de estudios (la menos frecuente) |

El reingreso lo detecta el sistema por afiliación; no es una vía que se elija.

## 3. Embudo de ingreso

Obligatorios para guardar: **nombre, diagnóstico, NSS y agregado**. Todo lo demás es opcional y se completa después desde el censo.

1. **El NSS primero** (decisión del 3 de diciembre de 2026). Si el paciente ya existe en el servicio, se elige de la lista de ese número (titular y beneficiarios: uno por agregado) y se cargan solos nombre, agregado, sexo y edad; se marca «Reingreso» si egresó antes. Su nombre guardado no lo pisa uno mal tecleado: solo cambia con «Corregir el nombre» desde el resumen. Si no existe, siguen el agregado y el nombre. **El NSS es por familia** (5 a 8 personas pueden compartirlo; decisión del 3 de diciembre): tras «Es otro paciente con este número», el paso del agregado muestra quiénes ya tienen ese número (agregado y nombre); si el agregado escrito se parece mucho al de alguien guardado (mismo sexo y año, un carácter distinto o dos vecinos invertidos), pregunta «¿Es la misma persona?» en lugar de «Continuar»: sí → su registro guardado; no → paciente nuevo. **Cambio de régimen** (muy raro): con un paciente que ya existe, el renglón Agregado del resumen abre «Actualizar el agregado»; solo «Guardar el agregado nuevo» lo cambia (nunca al de otro familiar; si no se puede, pide revisar el NSS y el agregado en su credencial y lo escrito se queda) y queda quién y cuándo (`pacientes_agregados_cambiados`, 0445). En el mismo paso, la foto de la cartilla (OCR) llena NSS, agregado y nombre; el residente siempre revisa y corrige.
2. **NSS:** 10 dígitos, con o sin el dígito verificador (11.º). **Agregado:** un dígito del 1 al 6, una letra M o F, el año de nacimiento en 4 dígitos y dos letras (OR, ES o PE); ejemplo `1M1990OR`. Son dos datos y dos columnas distintas. Sexo y año de nacimiento (y por tanto la edad aproximada) se proponen a partir del agregado.
3. Vía de ingreso (un toque).
4. Cama: opcional. Si no se sabe, el paciente aparece con un ícono de "en espera de asignación".
5. Diagnóstico: CIE-10 por autocompletar + texto libre opcional.
6. ¿Enfermedades crónicas? No / Sí → opciones rápidas: hipertenso, diabético, tiroides, cardiaca (y otra). Concatenado: diabético → última glucosa; tiroides → última TSH (sin dato → pendiente "tomar TSH").
7. Alergias: opciones rápidas (penicilina, sulfas, AINE, látex, otra) o "sin alergias conocidas". ¿Anticoagulante?
   - **Después del ingreso** (Ángel, 25 y 26-dic; 1345), alergias, crónicas y anticoagulante se contestan en su renglón, en la ficha («Antecedentes») y en Pendientes: «Ninguna» o «No» con un toque; «Sí» abre las opciones y cada una se guarda al tocarla. En Hoy, el pase y «uno por uno», la hoja de siempre, que ya abre con lo anotado.
     - Lo elegido se ve desde el primer momento y las opciones no se mueven al guardarse. Mientras se guarda, nunca dice «Ninguna» ni «No toma» si no es la respuesta.
     - Si algo no se pudo guardar, se detiene y lo dice por su nombre: «Falta guardar: Penicilina, Látex», con «Guardar otra vez» y «Descartar». Mientras tanto no se enseña como anotado. **Si se cambia de pantalla, sigue a la vista en un aviso con el nombre de su paciente** y se guarda desde ahí, sin repetirse. Si la sesión se bloquea o entra otra persona, se suelta y solo se dice que algo no terminó de guardarse; nada del paciente queda en el navegador. El aviso va abajo, para no tapar el nombre del paciente que está abierto.
     - **La cuenta de «Pendientes» en la ficha es la del censo:** todos los abiertos. Los que se enseñan en otra sección se dicen aparte: «En su sección: 3 de protocolo y 2 de antecedentes».
     - Si al reintentar otra persona ya lo cambió, el aviso dice qué quedó: «Ya cambió. Alergias: Sin alergias conocidas».
     - Una pregunta cerrada con «No aplica» dice **«Sin contestar»**, no «Ninguna» ni «No toma», y se puede contestar ahí mismo. «Deshacer» esa respuesta regresa a «No aplica».
     - **Al quitar la última alergia o la última crónica, vuelve a «Sin preguntar»** y su pendiente se abre otra vez (Ángel, 26-dic); se avisa al confirmar. «Sin alergias conocidas» y «Ninguna» solo quedan al tocar «Ninguna». En el ingreso tras una cirugía, lo que nadie contestó en el internamiento anterior se pregunta; no se da por «Ninguna».
   - **Agregar suma** siempre a lo que haya anotado otra persona y no pide confirmar. **Quitar** una alergia o una crónica, o decir «Ninguna» cuando ya hay algo, confirma y enseña lo que hay; si otra persona lo cambió, se pregunta otra vez con la lista nueva. El anticoagulante es uno: si otra persona ya contestó otra cosa, se dice quién y se elige: «Poner…» guarda lo mío, «Dejar…» deja lo que está y quita solo lo que no se guardó, y la X cierra y lo conserva como «Falta guardar». Con la protección apagada, quitar o cambiar lo que sí se veía no se pregunta otra vez.
   - **Nada quita lo que otra persona anotó y quien toca no vio** (26-dic), tampoco con la protección apagada ni desde una versión vieja de la app que no dice lo que veía: «Ninguna», «No» u otro anticoagulante se rechazan en la base, se enseña lo que hay, con quién y cuándo, y se pregunta. Una pantalla abierta de la versión anterior avisa que hay una versión nueva y se recarga.
   - **Lo que se lee es siempre lo vigente.** El pendiente «Preguntar alergias» ya hecho no guarda la respuesta: dice «Ahora: …» con lo que hay al leerlo, en Pendientes, la ficha, el historial, el pase, la entrega y los impresos. Quién lo contestó y cuándo no cambia; lo que se dijo entonces queda en la bitácora.
   - **«Deshacer»** regresa lo que ese guardado reemplazó, en su mismo lugar de la lista, y conserva lo demás que otra persona anotó en medio. **Solo si lo que se puso o se quitó sigue siendo de ese guardado:** si alguien lo tocó después (lo quitó y lo volvió a poner, por ejemplo), no se toca y se dice quién. No se ofrece si ya estaba igual y no se cambió nada.
     - Las valoraciones y la TSH que nacieron con una crónica se quitan al deshacerla solo si nadie las ha tocado: con una foto, documento, nota, resultado, asignación, «no se pudo» o si alguien las completó y las reabrió, se quedan, aunque eso después se retire.
8. Laboratorios si ya los tiene (ver §6). Hemoglobina actual opcional.
9. Estudios de imagen de la lesión que ya tiene: radiografía, TAC, RM.
10. Lo que ya tiene o le falta del protocolo (labs, ECG, tele de tórax).

Con eso el censo agrupa solo al paciente en "pendiente protocolo" o "listo para programar". Médico tratante: lo asigna el sistema por rol (§5).

## 4. Estados

`recién ingresado` → `completar protocolo` → `listo para programar` → `programado` → tras la cirugía, una de tres salidas → `listo para alta` → (24 h) `alta demorada`.

**Todos los estados cambian solos** (Ángel, 3 dic 2026; 0420–0422): ya no existe «Cambiar estado a mano». Cada estado nace de una acción (completar protocolo, programar, salida del operado, «Actualizar hoy», egreso) o se deduce al leer con el reloj; nada lo cambia una tarea programada salvo la de prealta que ya existía (y la vista no la espera).

| Estado | Qué lo dispara |
|---|---|
| Recién ingresado | Protocolo prequirúrgico incompleto y **menos de 12 h** desde el ingreso (`recien_ingresado_horas`, por servicio; de fábrica 12) |
| Completar protocolo | Lo mismo con **12 h o más** desde el ingreso. Se deduce al leer (no se guarda; en la base sigue `recien_ingresado`). Chip amarillo con portapapeles; nombre corto «En protocolo» |
| Listo para programar | Protocolo completo y sin fecha, según **un solo juez** en la base (`app.protocolo_juicio`, 0640). No listo si falta algo del protocolo (no hecho, vencido o por recabar), VPO/VPA «no apto», una valoración de otra especialidad abierta (§8), grave, o lo que detiene «Programar» (piel o infección, otro). Las analíticas fuera de rango solo **avisan** (§ «Protocolo: un juez», abajo) |
| Programado | Tiene fecha de cirugía (calendario del jefe). Es un hecho: ningún laboratorio, valoración ni bandera de grave lo regresa; si después sale algo serio, «Se sugiere reprogramar» (abajo) |
| **Alta** (salida 1) | Salida del operado: cirugía pequeña o ambulatoria; pasa a listo para alta |
| **Prealta** (salida 2) | Salida del operado: a las 24 h de la salida de quirófano es listo para alta (al leer, y la tarea de cada 15 min lo guarda) |
| **En evolución** (salida 3) | Ya se operó y sigue (salida del operado, con motivo) o es de manejo conservador: ingresó sin protocolo, «Sin protocolo» o «se va sin operarse». Entre las razones, «Por petición del médico de base» (`origen/estado-en-la-tarjeta.md`) obliga a escribir por qué, en «Salida del operado» y al ingresar a quien llega ya operado, con la misma frase que el cierre; en ese ingreso, sin la razón no sale «Ir al resumen» ni se puede ingresar |
| Listo para alta | Alguien contestó «Ya puede irse» en «Actualizar hoy» (o la salida del operado «alta»). Con el protocolo abierto y sin operarse, primero «¿Por qué se va sin operarse?» (candado, abajo) |
| Alta demorada | Listo para alta por más de `alerta_listo_alta_dias` (de fábrica 1 día = **24 h**) sin egresar: se deduce al leer. La causa se anota aparte («¿Por qué no se ha ido?», «¿No puede irse aún?», o «Sin ambulancia» del egreso) y da los días-cama perdidos |

**El estado a la vista** (Ángel, 26-dic): en la tarjeta del paciente, su chip de color, quién y debajo el motivo completo, nunca con «…». El mismo orden en «Sin actualizar hoy» del Resumen de piso y en la franja «Sigue» del pase. Una pieza (`componentes/censo/EstadoConMotivo.tsx`) y una regla que separa quién y motivo (`dominio/censo/motivo-del-estado.ts`); un inicio desconocido va entero. En «Sin actualizar hoy» cada paciente abre también «Actualizar hoy», el mismo flujo de la ficha; ahí el motivo sale escrito y se puede corregir (1431). Origen: `origen/estado-en-la-tarjeta.md`.

Reversa natural: «Actualizar hoy» sigue para quien ya puede irse; «Empeoró» lo regresa a en evolución. Deshacer una actualización (10 min) devuelve el estado que tenía. Si después alguien corrigió el motivo, no se deshace y se dice (1431).

**Candado de alta** (0421): con el protocolo prequirúrgico abierto y sin cirugía realizada, ningún camino entra a listo para alta, prealta o alta demorada sin elegir por qué se va sin operarse: «Manejo conservador (no se opera)», «Alta voluntaria» o «Traslado a otra unidad». Al elegir, los pendientes del protocolo se cierran como «ya no aplica» con ese motivo (quién y cuándo; se puede deshacer); alta voluntaria y traslado siguen al embudo de egreso con ese tipo. La base lo exige (disparador), no solo la pantalla. «Alta voluntaria» también está directa en «Más» de la ficha.

Semáforo de "listo para programar": verde (listo), amarillo (le falta algo), rojo (no operable). Requiere: valoraciones que apliquen (§7) sin «no apto», laboratorios capturados y vigentes, y que no esté grave. Un laboratorio capturado fuera de rango **no** lo detiene: avisa con su número y su umbral (6 dic 2026, 0640). Turno, cirujano y material son de la programación, no del censo.

## 5. Médico tratante por rol

Asignación automática al ingresar, en orden rotativo entre los médicos de base activos (orden fijado en la plantilla). Un solo rol para el servicio. El ausente se salta. El reingreso se asigna igual que cualquier ingreso de su vía (por rol) y solo se marca «Reingreso» (decisión del 3 de diciembre de 2026, `docs/decisiones/2026-12-03-reingreso-y-cuelgue-del-ingreso.md`). El de consulta externa conserva al médico que lo ingresó. El jefe puede reasignar; el cambio manual no mueve el rol.

**Traía suspendida su cirugía de consulta externa (Ángel, 30-dic; 1528).** Al ingresar **por cualquier vía** se pregunta «¿Cuál es su cirugía?», con su día, su causa y su cirujano. Ligada, se reprograma **esa misma**: no nace otra. Quien no trae una no ve la pregunta.

- No viene elegida: se toca, o «Ninguna de estas» y se queda pendiente, sin ligar. Sin contestarlo no se puede ingresar. Si no se alcanzó a consultar, se vuelve a pedir al confirmar y, si trae una, se pregunta; si tampoco responde, el ingreso no se detiene.
- Al cambiar de paciente (NSS o agregado) no se hereda lo contestado.
- En «Se interna para operarse» sale junto con las programadas; la programada va primero y conserva su preselección. En las otras vías se ofrecen solo las suspendidas.
- A quien llega **ya operado** se le ofrece solo si es otra operación u otro lado de lo que le hicieron. Si es la misma, o no se sabe qué le hicieron, no se pregunta y sigue pendiente.
- «¿Requiere material?» solo se vuelve a preguntar si lo llevaba y su pedido ya no existe. Ese «No» queda también en su cirugía.
- Mientras el internamiento tenga una suspendida por reprogramar, programarlo por el paciente no crea otra: «Ya tiene una cirugía suspendida: reprográmala en Suspendidas». Si necesita una operación distinta, primero se cancela la suspendida.
- Si se dejó sin ligar, tampoco se puede programar otra igual: mismo código (sin código, mismo diagnóstico) y sin decir el otro lado. Vale también ya reprogramada o de vuelta en la cola. Una distinta sí.

- **Suplente de fuera** (27-dic; 1464): se ofrece y se acepta como médico tratante solo del primer al último día de la ausencia que suple, con el día de su servicio. No entra al rol.
- **Al terminar, igual que una baja:** sus pacientes siguen a su nombre, a la vista de todos, hasta que el jefe los reasigne; sus pendientes siguen abiertos. En «¿Quién lo operó?» de una urgencia sin programar sale también al día siguiente de su último día, con la nota «Ya no está en el servicio» (30-dic; 1500): pudo operar esa noche. Después ya no. En Atención a pacientes tampoco se puede elegir; lo que el paciente ya había pedido con él conserva su nombre.
- **El cirujano de una urgencia debe suplir el día de la entrada** (30-dic; 1473) o, si llegó ya operado, el día anterior. Si la base no lo acepta al ingresar a un operado, el embudo regresa a «¿Quién lo operó?» con el aviso y lo demás como estaba.
- **«Carga por médico»** (Jefatura) también cuenta a quien ya no está, solo si aún lleva pacientes, con la nota «Ya no está en el servicio». Al reasignar no se ofrece.

## 6. Laboratorios

Todos opcionales, capturables al ingreso y después desde el censo, siempre con fecha. Solo de referencia; nunca bloquean.

| Estudio | Se marca en rojo |
|---|---|
| Hemoglobina | < 10 g/dL |
| Tiempo de protrombina | > 15 s (bajo no es problema) |
| Plaquetas | < 150,000 |
| Glucosa | > 190 («descontrol metabólico, no operable»: aviso, no bloquea; 0640; corte 200 → 190 por Ángel el 9 dic, 0711). 126–190 alerta amarilla sin efecto; < 60 hipoglucemia en rojo, sin efecto en el semáforo |
| TSH | Solo si hay enfermedad tiroidea; sin corte |

**Qué día es «Hoy»** (dic 2026; vale también para egreso, salida de la unidad, espera de cama, alta y traslado): «Hoy», «Ayer», «Antier» y «Mañana» son los del hospital, con la hora del servidor y la zona de la unidad; nunca el reloj del aparato. Cambian solos a la medianoche con la pantalla abierta, y un día ya elegido no se mueve. El día de guardia sigue cambiando a las 07:00. En código: `useReloj` (`src/componentes/RelojDelHospital.tsx`).

- **Si la hora del aparato salta** (se la mueven, o durmió) con la pantalla abierta, la app confirma la hora con el servidor antes de dejar elegir o guardar un día; también la pregunta al volver a la app. Es el mismo toque: corre solo en cuanto responde. Si al confirmar resulta que ya es otro día, no guarda y pide revisar la fecha. Cuando nada saltó no se nota.
- **Sin conexión y con la hora en duda** no se elige ni se guarda ningún día: se dice «No se pudo confirmar la hora del hospital» y lo escrito sigue ahí. Al volver la red se confirma sola.
- **Al pasar la medianoche con un embudo abierto**, el resumen dice el día en palabras («Ayer», «Antier» o la fecha escrita), la hora ya escrita del egreso se queda con su día (si serviría para dos días, se pregunta cuál) y «Alta para mañana» pasa a «Alta para hoy».
- **Una pantalla sin la zona del hospital** falla a la vista en desarrollo y en pruebas. En producción se puede leer, pero no deja guardar ningún día.

No se capturan INR ni TTPa. Hb posquirúrgica: < 10 solo rojo y una notificación breve; < 8 alerta "valorar transfusión". Se sugiere Hb posquirúrgica cuando el sangrado transquirúrgico fue > 100 ml.

### Lo que pide quien valora y lo escrito a mano (Ángel, 26-dic: «Sí, propuesta 3»; pedido 98)

- **Es un laboratorio, no un texto.** Lo que pide la VPO o la VPA y el «Laboratorio» escrito en «Agregar pendiente» se capturan en «Capturar laboratorios», con lo que falta ya puesto. Se ve en Laboratorios, histórico, pase, Censo y su hoja, protocolo y revaloración, y **detiene igual** (Hb y glucosa con los cortes del servicio). Cambia lo del 6-dic.
- **Tres toques:** abrir el pendiente, elegir el día y «Guardar». El día nunca viene puesto. La unidad, solo si no hay duda.
- **Lo que no está claro se pregunta:** «Hb pre» → ¿es la hemoglobina u otro estudio?; un número sin unidad → «¿En qué unidad?», con «Sin unidad».
- **Se reconoce con otras palabras:** «QS de 6 elementos», «Hemograma», «BH/QS», «tiempos» van a sus renglones; «prequirúrgicos» y «perfil preoperatorio» piden Hb, TP, plaquetas y glucosa. Lo que se parece («Azúcar en sangre») o no se reconoce se pregunta: «¿Qué resultado es?». La tabla de formas está en `supabase/tests/1418_resultado_del_valorador.sql` y se comprueba igual en la base y en la pantalla.
- **Un «Hb 8.5» escrito como resultado de otro estudio** no se guarda en texto: pasa a su renglón y la persona lo revisa antes de guardar. La base también lo rechaza. La hora («a las 10:30»), una dilución (1:80) y lo que es de orina, LCR o capilar solo quitan su tramo: el resto se sigue leyendo y lo demás se queda con su nombre.
- **Corregir un estudio agregado sigue la misma regla que capturarlo** (1430): el que tiene su renglón va en su renglón, con cualquiera de sus nombres. Lo ya guardado conserva su nombre y se le puede corregir el valor, la unidad y la fecha. Si se rechaza, lo escrito se queda en pantalla.
- **Dos muestras son dos estudios:** «glucosa capilar y central» o «glucosa en orina y sangre» piden también la de laboratorio. La biometría nunca es de orina: «BH orina» pide la Hb y, aparte, la orina.
- **Glucosa capilar: solo avisa** (Ángel, 26-dic). Con el mismo corte del servicio que la de laboratorio sale el aviso que ya existe, al tratante y al jefe, y pide confirmarla con una glucosa de laboratorio. También si se escribe como resultado de otro («Laboratorios de control»: «glucosa capilar 400»). No detiene ni saca de «Listo para programar»; corregida o anulada, el aviso se retira.
- **Fuera del catálogo** (proBNP) también se ve y cierra su pendiente; sin rango, no se juzga: el Censo nunca dice «En rango» por él. «Sin laboratorios» solo sale si no hay ninguno.
- **Solo la foto:** «Solo tengo la foto» lo cierra y dice «Solo foto: no cuenta para los avisos». Lo marcado con botón sigue pidiendo su número.
- **Un solo guardado** cierra el pendiente y crea el laboratorio; «Deshacer» regresa las dos cosas y el «Corregir…» que nació.
- **Los que ya estaban abiertos** se cierran igual. Lo cerrado antes como texto no se convirtió solo: se pasa a mano (abajo).

#### «Pasar a laboratorios»: lo que ya se había cerrado como texto (1433)

- **Se ve donde se buscan los laboratorios:** ficha, Resultados del pase, histórico y su PDF, con el título «Anotados como texto», el día en que se anotó y quién. Dice «No cuentan para los avisos hasta pasarlos a laboratorios». El Censo no lo enseña.
- **Lo pasa una persona, en la ficha o en el pase.** Tres toques: «Pasar a laboratorios», el día y «Guardar». Se revisan el estudio, el número y la unidad.
- **El día de la toma se elige siempre.** Se ofrecen, por su fecha, el día en que se anotó y los dos anteriores, y «Otra fecha». No puede ser posterior al día en que se anotó.
- **Varios estudios en un texto** salen separados y se confirma cada uno; lo que no se confirme se queda como texto. El mismo estudio dos veces se pasa por separado, cada uno con su día.
- **Al pasarlo cuenta como uno nuevo:** los mismos avisos, el mismo «Corregir…» y detiene igual. El pendiente ya cerrado no cambia.
- **«Deshacer», o anular ese laboratorio,** lo regresa a como estaba. Repetir no duplica, y si dos personas pasan lo mismo a la vez, solo entra uno.
- **Si se pierde la respuesta:** repetir lo mismo contesta que ya está solo si sigue como se guardó; si ya se deshizo, se anuló o se corrigió, lo dice. Si se corrige algo en la hoja y se vuelve a guardar, dice cuál ya había quedado y no guarda nada a medias. Lo escrito sigue ahí.
- **El mismo texto anotado en dos momentos son dos resultados:** se ven en dos renglones y se pasa cada uno con su día.
- **Con pura foto:** se abre con «Ver foto» y se escribe a mano.
- **Egresados:** solo se ve; no se puede pasar.
- **Nada se convierte solo ni en masa.**

**Antes del piloto**, por cada servicio, se corre esta consulta de solo lectura para saber qué quedó cerrado como texto. No trae nombres ni resultados. En pruebas no la corre nadie.

```sql
select p.estancia_id, p.id, p.cerrado_en
  from public.pendientes p
 where p.servicio_id = :servicio
   and p.tipo = 'lab_especial'
   and p.estado = 'resuelto'
   and p.cierre_decision = 'hecho'
   and not app.pendiente_se_deshizo(p)
 order by p.cerrado_en;
```

Trae todo laboratorio pedido que se cerró, también el que ya entró a Laboratorios: es la lista por revisar. Lo de cada paciente se pasa en su ficha.

## 7. Pendientes

- **Automáticos al ingresar:** laboratorios prequirúrgicos, electrocardiograma, tele de tórax. Si tiene más de 45 años o alguna comorbilidad: valoraciones.
- **Dos valoraciones separadas:** preoperatoria de medicina interna (VPO) y preanestésica (VPA); cada una con fecha, resultado (apto / no apto / condicionada) y clase de riesgo opcional. Lo que pida el valorador (p. ej. ecocardiograma, cardiología) es un pendiente manual aparte.
- **Encadenados:** resolver "pedir laboratorios" abre "¿ya se tomaron?"; el sistema recuerda hasta cerrar el ciclo.
- **Manuales rápidos:** radiografía de control posquirúrgica, actualizar laboratorios, donadores de sangre, transfundir, curación, envío a tercer nivel (fecha, hora, folio), y texto libre.
- **Burbuja** con número sobre cada paciente; al tocarla se resuelven con un toque.
- **A cargo de otro servicio / fuera de la unidad:** pendiente con motivo obligatorio; queda en evolución y exige **actualización diaria**.

### Completar en Pendientes: el círculo (Ángel, 26-dic, opción A; 1386)

Igual para el residente, el jefe y el médico de base.

- **El círculo hace lo que sigue, en un toque:** completa; si pide foto, abre la cámara y al guardarla queda hecho; si falta pedirlo, lleva a Imprimir; si falta su resultado, a Capturar; si es una imagen por recabar, abre su hoja de fotos. Lo que tiene su pantalla (programar, cerrar la cirugía) lleva ahí.
- **Tocar la tarjeta la abre ahí mismo**, una a la vez, con sus fotos y tres botones: **Completar** (o Imprimir, o Capturar) · **Foto** · **Asignar**. Elegir a quién ya lo asigna. Debajo, discreto: la foto de la galería y la nota.
- **Lo hecho se queda un momento en su lugar** (1.6 s desde el último que se completó): un segundo toque en el mismo punto no completa al paciente siguiente, y quien completa varios seguidos los encuentra donde los vio. Al asentarse la lista, por 0.6 s no cuenta el toque donde quedó otro pendiente. Con teclado, el foco pasa al pendiente que sigue; si lo cerró otra persona, solo a otro del mismo paciente. Dejar apretada una tecla no completa uno tras otro. **Igual en el pase de visita:** un segundo toque no completa otro pendiente del mismo paciente; lo que cerró otra persona espera también, sin decir «Hecho».
- **Todo con «Deshacer», 10 minutos y solo lo propio:** completar, capturar (anula esos números y su hoja), asignar (regresa a quien lo tenía) y la foto (se anula). Está en el aviso y, al completar varios, en cada hecho reciente de la lista («N hechos»). Deshacer un pendiente cualquiera que pedía foto no la borra: el círculo ya no pide otra. **En las imágenes, la foto y el pendiente regresan juntos** (abajo).
- **La regla de todo «Deshacer»: regresa exactamente lo que cambió ese toque**, y lo que cambió solo por él: el permiso de programar, lo que lo detenía, la foto, la solicitud, la vuelta de una serie. Cuenta lo que había en la base, no lo que se veía al abrir la pantalla. **No se ofrece si el guardado no cambió nada** (ya lo tenía esa persona, ya estaba hecho).
- **Si algo de eso cambió después, no toca nada: dice qué cambió y quién**, y nunca «Se deshizo». Cuenta como cambio que otra persona:
  - lo volvió a completar, a abrir o a pedir, o **agregó otro igual que sigue abierto** (los dos se siguen viendo, cada uno como está);
  - anuló o corrigió esos números, esa valoración o esa foto, o capturó otra valoración después;
  - le puso una nota, una foto o la hoja a lo ya hecho, o terminó algo con esos números;
  - cambió a quién le toca, dijo «Voy yo» o «No se pudo» por esa asignación;
  - lo volvió a detener para programar, siguió con la cirugía, decidió en Jefatura o cambió cómo se repite;
  - hizo o le puso algo a lo que pidió una respuesta de valoración.
- **Vale igual en todas las formas:** el pendiente, la captura, la foto, pedir, asignar, anular, la valoración y su respuesta, la decisión de Jefatura, «ya está en condiciones» y «se va sin operarse». Lo comprueba una tabla de cada guardado contra cada forma y lo que pudo pasar en medio (`supabase/tests/1386_tabla_de_deshacer.sh`).
- **Es el mismo pendiente:** la fila nueva conserva quién lo pidió, cuándo, si es del jefe, su guardia, la foto que exige, a quién está asignado, su prioridad, su solicitud, y quién dijo «Voy yo» o «No se pudo» (también en el modo pendientes). Quien lo escribió lo puede anular igual que antes, y quien lo asignó puede deshacer su asignación. Quién deshizo y cuándo queda en su historial («Se deshizo»). Vale también al deshacer una valoración o un egreso.
- **Un equipo con la lista vieja** que completa, pide, captura, asigna o anula lo que ya se deshizo lo hace en el que sigue abierto. A quien lo había completado, el reintento de aquel toque no se lo cierra otra vez: se le dice que se deshizo y sigue abierto.
- **Quien deshizo puede actuar en el acto,** aunque su lista aún no se haya releído: la app ya sabe cuál quedó abierto, y completar, «Foto» y la nota van a ese. Si tenía su tarjeta abierta, sigue abierta al llegar la lectura. Si no alcanzó a saber cuál es, no actúa con el de antes: dice «Se está poniendo al día» y pide la lectura.
- **Dos personas a la vez:** queda una vez; a la segunda se le dice quién y cuándo. «Deshacer» nunca reabre lo que otra persona volvió a completar ni esconde lo que ya le puso.

- **Regresa también lo que cerrar cambió solo:** lo que lo detenía para programar (salvo que alguien lo haya quitado a mano antes), el permiso de programar sin protocolo completo o con laboratorios alterados, aunque ese guardado no haya cerrado ningún pendiente, lo que esperaba una valoración y, tras un egreso, el «Voy yo» y el «No se pudo». «Desde cuándo está listo» no cuenta el ir y venir. Si el guardado no cerró ningún pendiente, deshacerlo no abre ninguno.
- **Lo deshecho ya no se dice como hecho en ningún lado:** ni en completados, «N hechos», «Lo último», novedades, el avance del riel, el registro de la ficha, sus fotos ni «Iniciar protocolo», ni en lo que se imprime. En el historial del pase queda **«Se hizo y se deshizo»**, con quién y cuándo, sin su nota, su número ni «Deshacer».
- **«Corregir Hb…» nació de un número:** si ese número se deshace, se cierra como **anulado** y dice por qué («Se deshizo la captura: ese número ya no vale»), a la vista de quien lo tenía asignado; también si era prioritario o alguien dijo «Voy yo». Si alguien ya lo atendió o le puso algo (foto, solicitud, por qué no se pudo, que por eso no se programe), **los números se quedan** y se dice quién: se corrigen en Laboratorios. Los avisos con ese número se retiran.
- **El aviso siempre dice de qué paciente es**, en su propio renglón y completo, también con letra grande; el texto del pendiente es el que cede. Con dos botones van abajo.
- **«No sabemos si se guardó» va abajo**, sobre las pestañas, como «Falta guardar» (que queda encima), y dice de qué paciente es: no tapa el nombre de otro al abrir su ficha. Dentro de una hoja va arriba, porque sus botones están abajo.
- **«No se pudo» no se pierde** (Ángel, pedido 157), de un pendiente o de un prioritario del jefe: lo que cierra un pendiente espera al «No se pudo» de **ese** pendiente si va en camino (20 segundos a lo más; si falla, sigue). Los demás no esperan. Vale también con foto, «No aplica», anular, captura de laboratorios o de valoración, corregir el diagnóstico y el egreso, que espera a los de ese paciente. Entregar la guardia espera a los de quien entrega. Mientras uno va en camino se puede cambiar de pantalla; en esa misma pantalla, lo que se guarde después sale cuando ese termina, como cualquier guardado. Si no se guardó, sale «No se guardó tu «No se pudo» de la 301» con su motivo en cualquier pantalla: con «Reintentar» si sigue abierto, sin él si ya se cerró o el jefe quitó la prioridad. Sin cama dice el nombre o dónde espera. Con su hoja abierta se dice en ella. Reintentar no lo guarda dos veces: el común va con su clave; el prioritario mira antes si esa persona ya lo dijo (`src/lib/datos/pendientera/no-se-pudo.ts`). Al cerrarse la sesión se suelta (`_piso/cola-de-no-se-pudo.ts`).
- **Un PDF abierto (censo o pendientes) se vuelve a generar** si alguien completa, deshace o captura algo.

**Decisiones de Ángel, 26-dic-2026:**

1. **Asignar es del jefe y del médico de base**, como antes. Al residente no se le enseña «Asignar».
2. **En la ficha, en Resumen de piso y en el pase tampoco les sale primero «Asignar»:** tocar un pendiente hace lo que sigue (completar, imprimir, capturar) y asignar es su botón aparte.
3. **Recabar algo sin números y que no es una imagen** (la firma, una interconsulta): el círculo lo completa directo, con «Deshacer» y «Agregar comentario», sin abrir hoja; la nota queda también al abrir la tarjeta. Los donadores preguntan cuántos llegaron (ver «Donadores»). Si pide foto o números sigue como estaba: también los paquetes de «Transfundir», la valoración y el laboratorio especial, que pide su resultado. **Las imágenes abren su hoja de fotos** (Ángel, el mismo 26-dic: «aquí debe de darse una opción de tomar foto o selección de foto de galería para que la imagen quede guardada»; ver «Recabar una imagen»).
4. **Quien tomó una foto la deshace en 10 minutos**, solo la suya y si el pendiente no quedó hecho con ella. Se anula, no se borra, y queda quién y cuándo. Lo limita la base (app.fn_deshacer_foto).

Alergias, crónicas y anticoagulante se contestan en su renglón (§1).

### Donadores: cuántos llegaron (Ángel, 29-dic; 1501)

- **Completar «Donadores» siempre pregunta «¿Cuántos paquetes llegaron?»**, desde cualquier lugar: el círculo, la ficha, el pase, el modo pendientes. Tres toques: círculo, número y Guardar. El comentario es opcional y empieza vacío. Hasta 20 paquetes.
- **Con 0 no se completa:** se guarda la cuenta con su comentario y el pendiente sigue abierto. «Deshacer» la quita en 10 minutos, solo la propia.
- **Con 1 o más se completa, aunque falten.** «Deshacer» lo reabre como a cualquier otro; lo que llegó en él deja de contar.
- **La ficha lo dice bajo el estado:** «Donadores: 0 de 2», «1 de 2», «2 de 2». Si, ya completado, se piden los que faltaron y llegan, los cubren: «2 de 2». Lo que se pide mientras otro sigue abierto es aparte y se suma: dos abiertos de 2 son «0 de 4», y sale verde hasta que lleguen los 4. Con 0 se ve también el comentario. Mientras nadie conteste, no sale nada. Si no se dijo cuántos se pidieron, dice solo cuántos llegaron.
- **En Completados el nombre lleva la cuenta** («Donadores · 1 de 2») y debajo sus comentarios. Es la cuenta del paciente al completarlo y no cambia con lo que llegue después. Los que se completaron antes de esta regla dicen «confirmados, sin número».
- **Al egresar no se pregunta, a propósito:** «Ya se resolvieron» cierra también los donadores, para no pedir más toques. Sin cuenta quedan «confirmados, sin número»; si se había anotado 0, siguen «0 de 2» en naranja, nunca completos.
- **Dos personas a la vez:** cada quien guarda diciendo qué veía. Si otra persona contestó antes, no se pisa: se le dice quién, cuántos y cuándo.
- **Al abrir la hoja se ve lo vigente, y se actualiza sola mientras haya avisos en vivo:** si otra persona contesta con la hoja abierta, aparece ahí sin tocar lo ya elegido ni lo escrito. Sin avisos en vivo, la hoja ya abierta no se entera, pero al guardar la base avisa y no se pisa nada. Lo que se compara al guardar es lo que se veía al elegir el número. Lo que uno mismo deshace deja de verse desde el toque.
- **Recién impresa su solicitud (10 minutos), primero se pregunta si salió la hoja** («Ya lo recabé», «No se imprimió», «Dejar pendiente»; 1527) y, con «Ya lo recabé», cuántos llegaron. Después va directo a la cuenta, con «¿No salió la hoja?» al pie. Con una cuenta ya anotada, aunque sea 0, no se pregunta por la hoja.
- La cuenta vive en `public.pendiente_donadores` y se lee con `leerDonadores` (`src/lib/datos/censo/donadores.ts`), por paciente; Quirófano usa la misma con sus pacientes.
- **Los demás se completan de un toque** y su aviso ofrece «Agregar comentario»: se abre vacío, guarda con quién y cuándo, y deja agregar una foto. El cierre no se reescribe.

### Recabar una imagen (Ángel, 26-dic)

Vale para la radiografía de control (también la que nace de la cirugía, la tomografía o radiografía escrita a mano y la que pide el valorador), la de la lesión, la tele de tórax, el electrocardiograma y el estudio de gabinete, también en cada vuelta de una serie.

- **Ya solicitada, tocarla abre su hoja de fotos** desde cualquier lugar: el círculo y «Completar» en Pendientes, el pase, Resumen de piso, la ficha, Prioritarios, el modo pendientes («Tomar foto») y «Completarlo yo». Cámara o galería; **al guardar queda hecha**. La lesión y el control llevan AP, lateral o cortes, y abren en el tipo que se pidió (un «TAC de tobillo», en TAC); las demás, una foto.
- **La foto no es obligatoria.** Abajo, discretas: **«Ya está, sin foto»**, **«No aplica…»** (a quien puede) y «Reimprimir solicitud» si se imprimió. Con una foto ya elegida se apagan. Si se pidió «Con foto», no se ofrece «Ya está, sin foto» y la hoja lo dice. **Si ya tiene foto** (otro aparato, o se cayó la red antes de cerrar), la hoja dice «Ya tiene 1 foto guardada» y lo primero es **«Ya está, con su foto»**: no invita a tomarla otra vez ni a cerrar sin ella. «Sin foto, con nota» queda al abrir la tarjeta.
- **La hoja y el aviso llevan el nombre del pendiente** («TAC de tobillo»), no «Fotos del control».
- **La cámara de la tarjeta hace lo mismo:** la foto de una radiografía la deja hecha; la del electrocardiograma y la de gabinete, solo si ya se pidieron (antes puede ser la de su solicitud).
- **«Deshacer» regresa las dos cosas, la foto y el pendiente**, en el aviso, en la lista y en el historial: solo las fotos de ese guardado; las que ya tenía y las de otra persona se quedan. Si alguien cambió algo después (también si anuló o reclasificó la foto), no toca ninguna de las dos y dice qué y quién.
- **Cuáles son las fotos de ese guardado lo anota la base al cerrar** (1406, `datos.fotos_del_cierre`), no se deduce por la hora. Las dos cosas regresan en una sola operación, en los 10 minutos desde que se cerró. Lo que se cerró sin esa anotación (antes de la 1406, o con «Ya está, con su foto») se reabre y dice **«La foto se queda»**. Al reabrir, la anotación no se hereda.
- **Si se corta la red al cerrar o al deshacer,** queda el aviso «No sabemos si se guardó» con «Reintentar», que termina lo que falte sin repetir lo hecho.
- La foto queda donde se ven las del paciente: «Resultado de la cirugía» y Estudios y documentos.

### Las dos imágenes del operado (Ángel, 25-dic; 1314)

En un paciente ya operado (en Quirófano o ingresado como posquirúrgico, también de consulta externa) la radiografía de la lesión **sale del protocolo prequirúrgico**. En «Resultado de la cirugía» hay solo dos renglones de imagen:

- **«Lesión, antes»** y **«Control, después»**. Tocar el renglón abre la cámara o la galería con AP, lateral o cortes; **guardar la foto cierra su pendiente**. Agregar otra después es opcional.
- **«No aplica»**, de un toque, en los dos (p. ej. la resección de un ganglión). Con «No aplica» no se piden ni se enseñan fotos, y **«Cambiar»** regresa la respuesta. Las fotos ya guardadas no se borran: al volver, siguen ahí y no queda pendiente.
- **«Deshacer» regresa justo a lo que había:** sin contestar (no nace un pendiente), abierto con sus datos y su asignación, o la respuesta anterior («Hecho · sin foto»).
- **Si otra persona marca «No aplica» mientras alguien sube la foto**, la hoja lo dice: la foto quedó en Estudios y documentos, y con un toque se deja como el control o la lesión.
- **Plegada**, la sección nombra lo que falta, también lo que nadie ha contestado: «Faltan las fotos de la lesión y de control».
- Si otra persona cambió la respuesta mientras tanto, se dice y no se pisa.
- Un estudio de imagen pedido aparte (p. ej. «TAC de tobillo») sigue en «Pendientes», como cualquier otro.

### Evidencia e impresión de solicitudes (Ángel, 25-dic)

- **El clip de evidencia está fijo** en cada renglón de la ficha, antes de completar y después (completados y protocolo), como en Pendientes.
- **«¿Quedó hecho?» cuenta la foto ya guardada**, aunque se haya cerrado la hoja o se tomara en otro aparato.
- **«No se imprimió»** (Ángel, 26-dic, opción A; 1527). El navegador avisa que abrió la impresión, no si se canceló: la solicitud se da por impresa y se puede regresar.
  - **«No se imprimió»** la regresa a «Falta pedir» y, en el mismo toque, vuelve a abrir la impresión con la misma hoja y el mismo folio. **«Dejar pendiente»** solo la regresa. Los dos salen desde el primer aviso. Desde la segunda vez, también «Abrir el documento» (Safari de Mac puede enseñar la impresión en blanco después de cancelarla).
  - **Si la hoja ya no dice lo de hoy** (Ángel, 30-dic: «Sí, que avise»), no sale sin avisar. En «Imprimir todas» las demás salen y esa queda aparte: «Falta revisar 1: cama 301, Interconsulta», con «Revisar». «No se imprimió» pasados 10 minutos abre directo la revisión. Ahí se ve la hoja, dice qué es distinto y se elige «Usar los datos de hoy» (folio nuevo) o «Imprimir así» (mismo folio). Si nada cambió, sale igual y sin toques de más. Lo decide el servidor (`queCambioEnLaHoja`): solo lo que se imprime, sin contar espacios ni orden. La que se editó a mano también pide revisarse, y antes de tocar «Usar los datos de hoy» se dice qué de lo puesto a mano no se conserva (las impresas antes de la 1527 no lo guardaron y no lo dicen). Si entre una hoja y la otra el pendiente se dio por hecho y se deshizo, sigue siendo el mismo: se ofrece la misma hoja con su folio. Al salir la nueva, la de antes deja de valer: no se marca ni se reimprime, y «Formatos» dice cuál la reemplazó. El aviso de las que sí salieron no tapa nada de esto: en «Imprimir solicitudes» va abajo, en su propio espacio, y al abrir otra hoja se quita. «Ninguna se imprimió» sigue en «impresas juntas», y «No se imprimió», en cada renglón.
  - **Después del aviso**, en la tarjeta del pendiente: quien la imprimió y el jefe, sin límite de tiempo. **Los primeros 10 minutos el círculo pregunta** («Ya lo recabé», «No se imprimió», «Dejar pendiente») antes de dar por recabado; en la ficha, el pase, Resumen de piso y «Uno por uno», la misma pregunta. Se contesta una vez: «Ya está, sin foto» y la foto obligatoria del laboratorio no la repiten.
  - **«Imprimir todas»:** ninguna se imprimió, o elegir cuáles.
  - **Si algo cambió después** (una foto, resultados, otra persona a cargo, «No se pudo»), no se toca ni se imprime nada: dice qué y quién. El historial guarda quién dijo que no se imprimió y cuándo.
  - La que regresó dice «la hoja ya tiene folio…» y sale con esa misma; «Cambiar lo que se pide» hace otra con folio nuevo.
- **«Ya la entregué sin imprimir»** está en la hoja de cada solicitud que se abre desde su pendiente (también si ya tiene folio) y en «Imprimir todas». En «Formatos» no: ahí no hay pendiente que mover. En el vale de material no: ahí, por 10 minutos y a quien lo imprimió, el renglón ya hecho trae «No se imprimió» y «Dejar sin imprimir», que no reabren el pendiente.
- **«Formatos» solo imprime** (Ángel, 30-dic: «No, que solo imprima»): ni imprimir ni reimprimir ahí mueve un pendiente, aunque la hoja sea la que pide; sigue en «Falta pedir» hasta que se imprima desde él o se marque a mano. El aviso dice «Solicitud impresa» con la hoja, su folio y el paciente, sin «ahora a recabar», «No se imprimió» ni «Dejar pendiente».
- **Cerrar una hoja de imprimir mientras se prepara la cancela:** no abre la impresión ni marca nada. Lo que ya llegó a la impresión salió, y se marca aunque la hoja se haya cerrado.
- **«Imprimir todas» y cada «Imprimir» de esa hoja** pasan la solicitud a «recabar», la imprima quien la imprima. Si una no se pudo marcar, las demás siguen, se dice cuál faltó y «Marcar las que faltaron» lo intenta sin volver a imprimir. Con más de 40 salen por tandas, una tras otra: en Chrome y Edge sin tocar nada más; en Safari, Firefox y el teléfono, un toque por tanda.

## 8. Interconsultas

Registro para control y estadística (la solicitud oficial sigue en PHEDS): especialidad y motivo breve opcional. Contador de días. Cada día la bitácora pregunta "¿vino?": sí / no / no y por qué. Sin respuesta ese día = sigue abierta.

**Abierta, quita «Listo para programar»** (Ángel, pedido 141; 1507). Cada servicio que falta por valorar es un motivo del juez: «Falta valoración de Cardiología», con acceso directo a esa interconsulta.

- Cuenta **toda** interconsulta abierta, también la que pidió una VPO o una VPA (esté abierta o ya apta) y la que no es para la cirugía. Con la VPO abierta se ven los dos faltantes: son distintos. Dos al mismo servicio se dicen una vez.
- **No cuentan** las de seguimiento que se repiten ni el pendiente escrito a mano sin categoría («Otro»). El manejo conjunto no es un pendiente y no cambia.
- Al contestarla, cancelarla, anularla o cerrarla con «Ya está», el paciente regresa solo al estado que le toca; con «Deshacer» vuelve a faltar. Si pidió algo y va a volver, sigue abierta y sigue faltando.
- **Solo antes de programar.** Un programado no se mueve ni se le estorba; el operado y el de manejo conservador, igual. «Se opera aceptando el riesgo» la deja pasar.
- **«Sin protocolo completo»** sirve igual. Si ya estaba puesta y después se pide otra, sigue pasando: se agrega a lo que le falta y la marca no termina sola hasta que se cierre.

## 9. Graves, urgencias y complicaciones

- **Grave:** bandera con motivo; sección propia arriba; siempre en la entrega de guardia; nunca verde.
- **Urgencias:** registro rápido opcional de cada atención (diagnóstico y destino), para el conteo por día y turno.
- **Complicaciones en piso:** evento sobre el paciente (infección de sitio quirúrgico, reintervención, trombosis, otra); alimenta el censo de infecciones nosocomiales.

## 10. Egreso

Botón de egreso con tipo: alta, defunción, traslado a otra unidad, alta voluntaria. Sale del censo y cuenta como egreso. Deshacer: cualquiera hasta el siguiente corte; después solo el jefe.

- **El egreso dice lo que quedó** (1376): si otra persona ya lo egresó, no contesta «Egresado»; dice quién, cuándo y qué quedó. Repetir la misma persona lo mismo sigue contestando bien.
- **Reintentar un egreso no vuelve a sacar a nadie** (1376): el egreso lleva clave contra repetidos y «Reintentar» manda la misma. Si se guardó y otra persona ya lo regresó, no lo egresa otra vez: dice quién lo regresó, a qué hora y dónde está. Para egresarlo de verdad se abre de nuevo desde su ficha.
- **«Deshacer» un egreso deshace solo ese egreso** (1376): si ya volvió al censo, hay uno nuevo o el paciente volvió a ingresar, no toca nada y dice lo que hay ahora.
  - **En el aviso, al egresar:** solo quien lo egresó, de un toque y sin confirmar.
  - **En «Egresos de hoy»:** cualquiera que captura en el servicio, hasta el corte de las 07:00. El suyo, de un toque. El de otra persona, dos: «Deshacer» enseña quién lo egresó y a qué hora, y «Regresar» lo confirma.
  - **Pasado el corte:** solo el jefe, ahí mismo, en «Antes del corte de las 07:00» (la guardia anterior; no se cuenta), y con motivo («Se egresó por error», «No se fue» u «Otro»). Si cierra la hoja, lo escrito en «Otro» sigue ahí. A los demás se les dice la regla: ya pasó el corte.
  - **«Egresos de hoy» va desde el último corte** (1376): de las 07:00 a las 07:00 del día siguiente, en la hora del hospital, no desde las 00:00. De madrugada sigue lo de anoche («ayer 21:10»). El número «Egresos» al pie del censo cuenta esa misma lista. Al jefe le sale además, aparte y sin contarse, la guardia anterior, para que pueda regresar algo pasado el corte (26-dic).
  - **Lo que vuelve:** todo lo que cambió ese toque. Su cama y su estado; los pendientes que cerró el egreso, con quién los pidió, a quién se asignaron y quién los tenía; las series, los prioritarios, lo que detenía la programación y los permisos. Cada pendiente vuelve idéntico: la hora en que se pidió, si es nuevo, «Más tarde» y «No se pudo», su solicitud, sus fotos y hojas, y lo que ya contestó quien valora. Lo único que cambia es la constancia de quién deshizo y cuándo; las series corren desde ese momento. También el protocolo de quien se va sin operarse (manejo conservador, alta voluntaria o traslado): se cierra en el mismo guardado del egreso y vuelve con él. Si su cama ya la ocupa otro paciente, a ese no se le mueve: el que regresa queda en espera de cama y se dice.
  - La base lo decide y lo vuelve a comprobar: el de otra persona no se deshace si no viene confirmado, tampoco desde una pantalla de la versión anterior.
- **Si tiene cirugía programada** (Ángel, 26-dic; 1475; todo en `egresar-con-cirugia.md`): una alerta dice el día y pide el motivo, y la hoja «Egreso» dice qué se cancela antes de confirmar. Sin cirugía, el egreso es el de siempre, sin un toque más.
  - **El motivo dice qué egreso es** y no se vuelve a preguntar, tampoco para cerrar su protocolo: «Ya no se quiere operar» y «Ya no necesita cirugía» son alta; «Otra causa» se escribe, o pasa a otro servicio.
  - **Al egresar, su cirugía se cancela en el mismo guardado**, todo o nada. Todo «Deshacer» la regresa a su lugar si sigue libre; si otra persona ya lo ocupó, queda por programar.
  - **También la que espera fecha** (27-dic): pide motivo, sale de la lista de espera y al deshacer vuelve a ella. Tuviera sala y hora o no, queda «cancelada», no «suspendida», y no cuenta (30-dic; 1529).
  - **No se guarda, y se dice,** si otra persona movió, quitó o programó su cirugía mientras se egresaba. Si su hora ya pasó y nadie la cerró, primero se cierra.
  - **Lo visto es lo que se tenía enfrente al contestar,** no lo último que leyó la pantalla, y va en el borrador. Si otra persona mueve su cirugía, le cambia el material o anota otro motivo, se avisa en el paso donde se esté (también en la hoja, y al volver de una recarga), lo contestado sigue y el primer toque no guarda; ya visto el aviso, el siguiente sí. Sin cambios, ni un toque más.
  - **En ambulancia que todavía no está,** no se cancela nada, pero el motivo queda anotado: al irse se abre directo la hoja, con el motivo puesto y «Cambiar». Si su cirugía cambió desde entonces, se avisa y se vuelve a preguntar. «Deshacer» la alta demorada, cancelar el alta o cambiar de estado lo quita. Si se deshace el egreso, vuelve a su alta demorada con el motivo que tenía. Si otra persona lo corrige mientras alguien egresa con el de antes, no se guarda y se dice.
  - **Desde su ficha, la alerta sale sobre ella** y «Cancelar» la deja como estaba. Desde Resumen de piso, Pendientes, la barra «Sigue», otro embudo o un enlace directo, sale sobre la pantalla del egreso: ahí no hay una ficha abierta detrás.
- **«Retirar por error» y «Anular ingreso» también quitan su cirugía** (Ángel, 27-dic; 1497), en el mismo guardado y todo o nada. No son un egreso: no cuentan en ninguna estadística.
  - **La que se pidió en ese ingreso, de Piso o de urgencia, se cancela** con el motivo «Registro por error»: deja libre la sala, cancela el material y no cuenta como suspendida. También la que espera fecha.
  - **La que ya venía de consulta externa conserva fecha, sala y material:** solo se separa del ingreso. La tarjeta y el aviso lo dicen. Esto vale solo aquí; todo egreso de verdad la cancela.
  - **Antes de confirmar, la misma tarjeta del egreso** dice qué se cancela. En «Retirar por error», el motivo se escribe ahí mismo: los mismos toques. En «Anular ingreso», uno más, solo si hay cirugía. Sin cirugía, todo sigue igual. «Cancelar» no cambia nada.
  - **No se guarda, y se dice,** si la cirugía cambió mientras se veía. Si su hora ya pasó y nadie la cerró, no se pide cerrarla (al egresar, sí): la tarjeta advierte que, si sí lo operaron, primero se cierre.
  - **«Deshacer», en el aviso o en la tarjeta «Se canceló»:** el jefe, en los dos casos (después, con «Restituir» en Jefatura); quien anuló, solo lo suyo y durante el mismo plazo de anular, contado desde que anuló. La cirugía regresa si su lugar sigue libre; si no, queda por programar. La de consulta externa se vuelve a ligar si nadie la cambió. Lo que otra persona cambió después no se toca.
  - **La que ya estaba suspendida** deja de esperar fecha; su registro no cambia, y al deshacer vuelve a esperar.
  - **El pendiente «Cerrar la cirugía»** se cancela con los demás; al deshacer se vuelve a pedir, una sola vez, si sigue sin cerrarse.

## 11. Columnas

Número, cama, **NSS**, **agregado**, nombre, edad, género, ingreso, días de estancia (obligatoria; resaltada si > 7), diagnóstico, médico tratante, estado, hemoglobina y laboratorios, pendientes, valoraciones. Disponibles: tipo de sangre, estudios de imagen. Alergias y anticoagulante: ícono rojo siempre visible aunque se oculten columnas. Traslado a otra unidad (antes «envío a tercer nivel», 1 dic): indicador propio.

Personalización: mostrar/ocultar columnas con casillas, filtrar (sexo, edad, mayor estancia), ordenar, y vistas guardadas con nombre.

**Orden de las columnas (1 dic):** lo dicta solo el jefe, uno para todo el servicio, el mismo en pantalla y en el impreso. La cama va fija al inicio. De fábrica: cama, NSS, agregado, nombre, edad y género, y lo demás como estaba. El jefe arrastra los encabezados (o usa ← →) o lo ordena desde el panel «Columnas»; se guarda al soltar, con deshacer. Mostrar u ocultar sigue siendo de cada usuario (0206; `docs/estado/reportes/f1-columnas-tipo-hospital.md`).

## 12. Apartado "Cirugías realizadas"

El censo de cada día muestra las cirugías de la bitácora previa: planeada vs realizada, quién operó, sangrado, complicaciones, material. Desde ahí se marca la salida del operado (alta / prealta / en evolución). Se imprime con el censo.

## 13. Pase de visita y entrega de guardia

Orden del pase: 1) programación quirúrgica del día; 2) pendientes del piso; 3) graves; 4) urgencias (ingresos y egresos); 5) altas efectivas (antes de las 10:00 y de las 18:00); 6) eventualidades de la guardia.

**Nadie cambia de paciente sin escogerlo** (pedido 115, 26-dic). Lo que se teclea, se toca o se guarda en el pase cae siempre en el paciente que se está viendo:
- Si otra persona lo egresa (o lo saca del filtro), su tarjeta y la hoja abierta se quedan con lo escrito; al egresado se le dice «ya egresó» y no se guarda nada en otro.
- Mientras se ve a un egresado, los atajos no hacen nada; solo las flechas, que son escoger. Tocar la pantalla no basta. «Visto» dice «Siguiente» y no marca. Al escoger a otro, el egresado sale de la lista y lo escrito se va con él.
- Una tecla sostenida no completa pendientes uno tras otro.
- Al deslizar en el teléfono, los ingresos y egresos de otros entran cuando la tarjeta se detiene.

- Con la ficha abierta encima del pase, si egresan a ese paciente la ficha lo dice, quita sus acciones y nada de ella actúa; lo escrito se puede leer. El egresado ya no cuenta en «N de N vistos» y su tarjeta dice «Egresó».

Lo mismo fuera del pase:
- **Censo del jefe:** «Agregar pendiente» se queda en el paciente con el que se abrió; si egresó, lo dice, no guarda y conserva lo escrito.
- **Modo pendientes** (computadora, iPad y teléfono): lo elegido va por paciente, no por lugar. Una sola regla para todas las acciones:
  - Si la acción no se completó (se canceló, no hubo red o la base la rechazó), lo elegido vuelve al mismo pendiente.
  - Si lo elegido cambió sin que la persona lo tocara, el siguiente Enter, Espacio o toque no actúa hasta que ella elija: en teléfono e iPad, «Seguir con la 302»; en computadora, un renglón o las flechas.
  - Su propio «Hecho» guardado sí avanza solo, igual que «Más tarde» y «No se pudo». Cuenta como propio lo que se tocó en esa pantalla y quedó guardado.
  - **La misma persona con dos aparatos:** lo que hace en uno cuenta en el otro como cambio ajeno, también si solo pasa de «Empezar» a «Hecho» en el mismo paciente. Nada actúa ahí hasta que elija.
  - **«Empezar» abre en el primero de lo que se tocó.** Si alguien lo cierra en ese momento, la tanda abre en otro paciente y también espera a que elija.
- **En la lista de Pendientes y en el pase,** un pendiente que vuelve porque no se guardó recupera el foco del teclado, y por 0.6 s no cuenta el toque donde quedó otro pendiente.
- **En las listas** (modo pendientes, Pendientes, el pase, Censo y las del Resumen de piso, también «Sin actualizar hoy»), cuando un renglón cambia de lugar o de alto, por 0.6 s un toque cuenta solo si ese punto era del mismo pendiente antes y después. Los 0.6 s, y los 0.3 s de lo propio, se cuentan desde que el cambio se ve, no desde que la app lo recibe: un teléfono lento tarda en pintarlo. Vale igual en la mesa, en la franja y con teclado. Da igual qué lo movió: datos nuevos, una foto que se agrega o se quita, algo que se vuelve a leer aparte, un error, algo que aparece arriba, girar, la letra o una imagen que llegan tarde, o que la lista se acorte estando hasta abajo y el navegador la regrese. También en la lista de camas de Pendientes en iPad. En una tarjeta abierta que cambió de lugar, además, solo cuenta si ese punto ya era del mismo botón. Al cargar la pantalla, acomodarse a teléfono o computadora es parte del primer pintado y no frena. Lo que se mueve porque la persona abrió una tarjeta, plegó o filtró espera 0.3 s, y solo donde quedó otro pendiente bajo el dedo: antes de eso nadie alcanza a leerlo. Igual si al plegar «N hechos» estando hasta abajo la lista se acorta y el navegador la regresa. Si en ese momento llegó algo de otra persona, son 0.6 s. La lista de camas, que se queda pegada a la pantalla, no cuenta como movida al deslizar la página. El pendiente que regresa con el «Deshacer» propio sí recibe el toque en el acto; los que ese «Deshacer» recorrió, no. Cuando la base solo confirma lo que uno mismo completó (su renglón crece con quién y a qué hora), los que se recorren sí reciben los toques que ya caían en ellos; si en esa misma lectura viene algo ajeno, no. En «Egresos de hoy», lo que se recorre porque quien mira regresó a uno espera 0.3 s; si con eso cambió algo de otra persona, 0.6 s. Mientras el toque no cuenta, «Deshacer» del renglón que se movió se ve apagado, lo haya movido quien sea.
- **En la mesa de la computadora y la franja de prioritarios**, un clic solo cuenta si su botón ya llevaba 0.6 s en ese punto, sin importar qué lo movió: la franja de la entrega que pide el jefe, un título que creció o la lista. Lo que mueve la propia persona no frena su siguiente toque (salvo el doble toque, abajo): deslizar, abrir la cola o «Ver todos», girar, el teclado o cambiar el tamaño. Si en ese momento también llegó algo de otra persona, sí. «Voy yo» que no se guardó no cuenta como tomado aquí.
- **Lo propio se cuenta por cambio, no por pendiente.** Cada acto de la pantalla (Empezar, Hecho, Más tarde, No se pudo, «Voy yo», imprimir, Deshacer) explica un solo cambio: el que él produce en ese pendiente. Al verse en los datos, se gasta. Si después el jefe marca ese mismo pendiente, un compañero lo mueve o la misma persona lo cambia en su otro aparato, es ajeno y frena. Si llegan juntos algo propio y algo ajeno, frena: repetir un toque es aceptable; tocar a otro paciente, no. **Una tarjeta que crece con una foto** frena igual sea de quien sea: por 0.6 s, un toque cuenta solo si ese punto ya era del mismo pendiente. Lo de la tarjeta que no se movió responde en el acto.
- **Dos toques seguidos de la misma persona nunca caen en otro paciente** (modo pendientes y franja de prioritarios, también en Resumen y en la ficha). Lo que trae el toque propio, sea el siguiente paciente u otro botón del mismo («Hecho» donde estaba «Voy yo», «Empezar» o «Seguir con»), recibe toques y teclas a los 0.8 s de verse. Vale la hora en que se tocó, no la hora en que el aparato lo procesó; igual en las listas, la mesa y la franja de arriba. Escoger otro con las flechas o en su renglón quita la espera. Igual «No ahora» en los pasos que no son pendientes y «Empezar» en «Lo que sigue». No cambia nada a la vista. Quien completa varios mirando cada uno no pierde toques. Regla: `pendientera/toque-propio.ts`.
- **En la ficha del que egresó** se puede leer, plegar y copiar. «¿Para cuándo?» y «Diagnóstico», si ya estaban abiertas, lo dicen y no guardan; lo escrito sigue a la vista.
- **Pendientes en teléfono:** quien entra o sale espera a que la tarjeta se detenga; al deslizar no se salta a nadie.
- **Pendientes en iPad:** si la cama que se ve se queda sin pendientes por otra persona, el panel lo dice y no pasa a otra cama.
- **«Qué vigilar» en la entrega:** lo escrito justo antes de «Siguiente» se guarda en su paciente.
- **Imprimir (censo, solicitud y todas las solicitudes):** cerrar mientras se prepara cancela: lo que llegue tarde no se imprime, no marca el pendiente ni aparece en la hoja de otro. Si el servidor ya había apartado el folio, ese folio queda sin usar.

Entrega de guardia guiada: recorre ingresos, listos para egreso, egresados, cirugías realizadas y suspendidas (verificar que estén registradas), pendientes prioritarios y actualizaciones diarias faltantes; ayuda a marcar egresables (posoperados de más de 24 h en buenas condiciones). Vista tarjeta en celular, un paciente a la vez.

### 13 bis. Los números de «Cómo va la guardia» (Ángel, 25-dic; 1312)

Una guardia va de 07:00 a 07:00, en la hora de la unidad. Mientras la pasada no se entregue, el cuadro enseña la pasada.

- **Cirugías: un solo conjunto. Total = realizadas + por operar.** Una cirugía hecha sin estar programada para ese día dice 1 de 1, no «1 de 0». Cada una cuenta en una sola guardia:
  - realizada: la guardia en que entró a quirófano, salga cuando salga;
  - urgencia sin cerrar: la de su lugar en quirófano y, si no tiene, la de su hora de entrada, como «por operar». Si se suspendió, su entrada ya no cuenta: vuelve a «por operar» en la guardia de su lugar nuevo;
  - programada, también la externa sin internamiento: la de la hora de su lugar en quirófano; sin lugar, la de su fecha. La desprogramada no cuenta en ningún día hasta tener lugar nuevo.
- **Suspendidas:** aparte, no entran en el total. Cuentan las que se cayeron en su día o después, también las canceladas, en la guardia del día que tenían, aunque después se reprogramen; no, las que quitó un egreso, la defunción ni las urgencias (1529; `quirofano.md`, «Qué cuenta como suspendida»). Si se operó o quedó programada en esa misma guardia, ya está en el total y no se repite.
- **Ingresos y egresos:** los que entraron o salieron en la guardia. «Con pendientes» y «sin cama» son de este momento, y la pantalla lo dice («ahora»).
- **Pase de hoy:** vistos hoy, de los internados ahora; «pendientes nuevos» son los agregados a mano hoy, sin los anulados.
- **De este momento, y así se rotulan:** Ocupación, Salidas y Pendientes.

### 13 ter. La entrega enseña todo lo que se operó (Ángel, 26-dic; 1403)

«debe mostrar todo, a final de cuentas es una cirugía. No es como que esté limitado a un paciente. Te tiene que mostrar todo lo que se hizo pues en la guardia.»

- **Un solo conjunto:** el de 13 bis. La entrega toma de ahí lo que ya entró a quirófano: lo realizado y la urgencia sin cerrar. La cuenta sale en la revisión final («Cirugías · 5 realizadas · 1 por operar») y es la misma, con las mismas palabras, de «Cómo va la guardia» y de «Cirugías hoy» del tablero del jefe. Cuenta también lo programado que no ha entrado; eso no trae renglón. La realizada sin ninguna hora se cuenta, pero tampoco trae renglón. Solo cuando hay diferencia, debajo de la cuenta dice por qué: «2 sin renglón: 1 programada que no ha entrado y 1 sin hora».
- **La urgencia sin cerrar es «por operar» en las tres pantallas, nunca operada** (26-dic). Sigue saliendo: su tarjeta va en «Por operar», no en «Posoperados», y dice a qué hora entró y que falta registrar cómo terminó. La de quien no se internó, en «Por operar, sin internarse».
- **En la tarjeta del paciente**, todas sus cirugías de la guardia, en orden de entrada. Cada una dice cuándo entró, la sala si tuvo, cuál fue, quién operó, si hubo complicaciones (y cuál) y cuánto sangró. Si la urgencia no se ha cerrado, lo dice. La que nunca se ligó a su ingreso sale en la tarjeta de ese paciente.
- **En la revisión final, sin agregar toques:**
  - «Operados sin internarse»: con los mismos datos de su cirugía.
  - «De guardias anteriores»: cada una dice de qué guardia es y no cuenta otra vez.
    - Si su guardia ya había entregado, la que se cerró después.
    - Si su guardia nunca entregó, o el jefe la dio por entregada, **todas** sus cirugías, también las que cerró a tiempo (26-dic). Salen en la siguiente entrega que se haga. Con varias guardias seguidas sin entregar salen todas, cada una con el nombre de la suya. Mientras esa guardia todavía pueda entregar, las enseña ella.
    - Cada una sale una sola vez y no se pierde; lo que ya dijo una entrega hecha no cambia. La que se dijo sin cerrar vuelve a salir cuando se cierra.
    - En un servicio que nunca ha entregado, lo de la última semana.
  - **Cierre anulado y vuelto a cerrar** (26-dic): si dice lo mismo que ya se entregó, no sale. Si algo cambió, sale una vez en la siguiente entrega como «Corregida después de entregarse». Quién lo cerró y a qué hora se capturó no cuentan como cambio.
- **Ingreso posquirúrgico sin su cirugía registrada:** sale operado en la guardia en que ingresó, aunque se capture cuando el paciente ya entró a otra cirugía.
- **Las horas** son las del hospital. Los datos del paciente son los de ahora. De una entrega ya cerrada se guarda lo de siempre (cuántos pacientes, cuántos por sección y los pendientes que quedaron) y no cambia.
- **«Cirugías hoy» del jefe:** las de la guardia en curso, de 07:00 a 07:00. Las suspendidas se dicen aparte y no suman. El calendario de abajo sigue siendo la programación del día.

## 14. Encabezado y estadística del día

Ingresos, egresos, cirugías realizadas, altas pendientes, estancia prolongada (número y %), ocupación; y lo urgente: cirugías de hoy, cuántas listas y cuántas en riesgo.

### Lo que hacen los demás llega solo (176)

- Cuando otra persona ingresa, egresa, deshace, reingresa, cambia de cama o de tratante a un paciente, el Censo, el Resumen de piso, el Pase y los Pendientes lo enseñan sin volver a leer a todos: llega solo él, en su lugar. Se ve igual que con la lectura completa.
- El aviso del jefe sale igual y se quita al decir «Enterado» en otra ventana, sin releer la lista.
- Cómo se decide y cuándo sí se relee todo: `docs/propuestas/fase-3-registro-de-cambios.md` §4.

## 15. Impresión

PDF vectorial horizontal, denso y legible, con membrete editable y diseño cuidado; columnas configurables; secciones de graves, pacientes y cirugías del día previo. Sin QR ni código de barras (esos van en la hoja de programación quirúrgica).

## 16. Alertas de tiempo

Parpadeo por demasiados días en "listo para alta" (> 1) o "en evolución" (> 3); estancia comparada contra lo esperado por diagnóstico; reloj de fractura de cadera desde el ingreso a piso (amarillo 24 h, rojo 48 h). Valores de fábrica editables.

## 17. Fuera de alcance

Captura sin conexión; modo pizarrón.

### Precisión de impresión (28-nov-2026)

El censo impreso va en **carta horizontal** y en **densidad compacta de fábrica**: debe caber la mayor cantidad de pacientes por hoja (objetivo: 24 o más, como la bitácora de referencia impresa al 50 %), aunque la letra sea pequeña. Ahorrar papel pesa más que la comodidad de lectura. Se conserva una densidad "cómoda" como opción.

### Camas censables y ocupación (28-nov-2026)

El número de camas censables del servicio lo captura el jefe en la configuración del servicio (cada servicio y hospital tiene las suyas; la plataforma está pensada para varias especialidades). Ocupación = pacientes internados del servicio ÷ camas censables. Los pacientes a cargo que están en cama de otro servicio se cuentan aparte y no suman a la ocupación.

- **Una cama, un paciente** (1376): a quien está en otro servicio no se le pone una cama de este; para eso está «Regresa a Ortopedia». Si dos ya la tenían anotada, se ven los dos («Comparte la S6 con…») y se corrige cambiando de cama a uno; en cuanto cambia de cama, regresa o egresa, deja de contar.
- **«S 6» y «S6» son la misma cama** (1376): al comparar no cuentan mayúsculas ni espacios de ningún tipo; se sigue viendo como se escribió. Si el catálogo tiene «1 A» y «1A», son dos.
- **Ningún «Deshacer» deja a dos en una cama** (1376): si la suya ya es de otro, a ese no se le mueve y el que regresa queda en espera de cama, con aviso. Vale para el egreso y para «Pasa a otro servicio» y «Regresa a Ortopedia». Decidido el 26-dic: antes, deshacer «Pasa a otro servicio» con la cama tomada se rechazaba.
- **«Liberar la S6» solo libera la S6** (1376): si el paciente ya está en otra cama, no cambia nada y lo dice. En «Liberar y usar», si esa cama quedó libre, el aviso ofrece usarla.
- **Al deshacer un egreso, los pendientes vuelven en el orden que tenían** (1419). Pasado el corte, el motivo se elige siempre desde la lista; lo escrito en «Otro» no se pierde al cerrar.
- **Si dos personas cambian lo mismo** (1419; siempre, con la protección encendida o apagada): al cambiar de cama, liberar, «Sale de la unidad», «Regresó», «Cambiar dónde espera», «Alta demorada», «Traslado a otra unidad» (su estado) y grave en la salida del operado, quien llega después ve qué hay, quién lo puso y a qué hora, y elige. Se compara solo lo que ese guardado cambia, con lo que se veía al abrir, también si se retoma tras un bloqueo. Lo que cambió uno mismo, el protocolo que avanza y la prealta que cumple su hora no se preguntan. Una pantalla de la versión anterior guarda como antes. A quien ya está en otro servicio no se le ofrece una cama de aquí, sino «Regresarlo a Ortopedia».
- **Al regresar con «atrás» a un embudo**, «Ahora» y la pregunta son con lo que hay en ese momento, igual que lo que se compara al guardar. Si la cama, el estado, si está grave o (en los que no comparan nada, como el egreso) sus pendientes cambiaron, se dice arriba con «Ahora: …», sin toques de más. Un cambio cuenta como visto tras un segundo en la pantalla sin haber contestado nada; si no, al guardar sale la tarjeta de choque, o se dice y no se guarda. Si se toca mientras se lee lo de ahora, se espera; si no se pudo leer, se dice y no se guarda.
- **Un embudo a medias que se retoma tras recargar** se compara con lo que se veía al empezarlo, que se guarda con el borrador: si otra persona cambió algo, se dice arriba con «Ahora: …», lo escrito sigue ahí y el primer guardado no pasa; con otro toque, sí. Un borrador que no dice qué se veía avisa igual. Lo que venía puesto por cómo estaba el paciente y ya no aplica se vuelve a preguntar; lo que la persona contestó se conserva.
- **Salir de un embudo sin guardar no borra lo escrito**: al volver con «atrás», o al abrirlo otra vez desde la ficha, sigue en el mismo paso y se compara como arriba. Vale para todos los pasos de salida, «Iniciar protocolo», «Completar ingreso» y «Algo lo detiene», hasta media hora después; más tarde empieza en blanco y lo de antes se retoma en «Continuar» del Resumen de piso. Guardar o cerrar con ✕ lo borra. Es de ese paciente y de esa persona: si entra otra, se vacía; tras un bloqueo, solo lo retoma la misma con su PIN. Las fotos sin subir no se conservan.
- **Donde no sale la tarjeta de choque**, el embudo lee cómo está el paciente justo antes de guardar: el egreso y «otro servicio», todo (si los pendientes se deciden uno por uno, la base dice cuál falta); grave, si está grave; «Actualizar», su estado, sus pendientes y lo que ya se anotó de él; una valoración, si ya la contestaron, lo que se decidió y sus pendientes. Si no se pudo leer, lo dice y no guarda. El permiso para guardar tras un aviso vale solo para lo que se avisó: si vuelve a cambiar, avisa otra vez.
- **El toque que guarda tras un aviso cuenta cuando el aviso ya se vio:** cerca de un segundo dentro de la pantalla. Los toques de antes no guardan ni se quedan en espera. Si el aviso quedó fuera de la vista, la pantalla lo trae; si cambia otra cosa, el segundo empieza de nuevo. Igual si quien dice que no es la base («Ya lo cerró…», «No se pudo», «No es candidato») y en la tarjeta de choque. Sin cambio ajeno no hay toques ni esperas de más.
- **Lo propio nunca se avisa como de otra persona.** Si un envío quedó sin respuesta y sí se guardó, «Actualizar hoy» lo reconoce: repetir lo mismo termina, y si se escribió otra cosa dice «Lo que tocaste antes sí se guardó…» con lo que hay. En los demás embudos, al repetir dice que no llegó la respuesta, que pudo guardarse y cómo está ahora; con otro toque se guarda.
- **Un cambio en el instante de guardar** (1459): egreso, pasar a otro servicio, «Actualizar hoy», «Ya está en condiciones», la valoración no apta y «Agregar» mandan lo que enseñaba la pantalla, y la base no guarda si otra persona lo cambió. Se ve el mismo aviso, lo escrito sigue ahí y con otro toque se guarda. «Ya no aplican» y «Ya se resolvieron» nunca se llevan un pendiente que no se vio. Una versión anterior de la pantalla guarda como antes. También la salida del operado (1473): si otra persona ya le cambió el estado, no se guarda; lo grave que se marca ahí va en el mismo guardado (quedan los dos o ninguno), y repetir el envío no la dice dos veces.
- **Quién operó, al ingresar a un operado** (1473): un médico de fuera se guarda como cirujano solo si suplía el día de la cirugía. Capturarla tarde, cuando ya terminó, se puede.
- **Lo contestado para una pregunta nunca pasa a otra.** Si dos estudios de una valoración no se pudieron y otra persona ya decidió el primero, se dice, lo contestado no se guarda y se pregunta por el segundo sin contestar. Lo de una valoración o interconsulta tampoco aparece en otra del mismo paciente. La base tampoco lo guarda (1459): recibe cuál decisión se vio y, si ya se decidió o la que sigue es otra, contesta qué se decidió, quién y cuándo; también en «no es candidato».
- **«Completar protocolo»** sigue la misma regla con la VPO, la VPA, los laboratorios y los estudios. Lo contestado sigue a la vista aunque otra persona ya lo haya capturado, también si con eso el protocolo quedó completo: se guarda con otro toque, o se deja como está con «Aún no». Se compara tres veces: en la pantalla, al llegar al servidor (quien guarda dice qué se veía) y en la base, con el paciente ya apartado (1502). Un «No apto» que no se vio nunca queda tapado, ni si la valoración no tenía pendiente abierto; otra toma de laboratorio se dice antes de agregar la suya (dos tomas del mismo día son válidas), y «Se tomaron» o «Ya está» no cierran lo que otra persona apenas pidió. Lo propio no se pregunta, pero no esconde lo ajeno; repetir un envío del que no llegó respuesta no cuenta como cambio de otra persona. Si el cambio llega a la mitad del guardado, dice que una parte sí quedó; al volver a tocar no se duplica.
- **La hoja que contesta una VPO o VPA desde su pendiente** (lista, pase, uno por uno, ficha y Resumen) enseña la última respuesta y tampoco tapa la que no se vio: avisa y pide otro toque; si no hay respuesta previa, «Apto» sigue guardando en un toque. Un ingreso que se reintenta tampoco: deja la que ya está y lo avisa. Los laboratorios y los demás pendientes que se cierran fuera de aquí guardan como antes.
- **«Deshacer» una cama** (1419, siempre): regresa la que ese guardado reemplazó y, si era la primera, también su médico tratante del rol. Si algo cambió después, o esa cama ya es de otro, no toca nada y enseña qué y quién. Si no cambió nada, no se ofrece. 10 minutos; el propio, o el jefe.
- **Repetir un guardado del que no llegó respuesta** (1367 y 1419): si lo suyo sigue, contesta como la primera vez; si otra persona ya lo cambió, enseña lo que hay, quién y cuándo. Vale para la cama y su «Deshacer», liberar, salir, regresar y dónde espera.
- **«Liberar y usar»** (1419): cambian los dos pacientes o ninguno, también al deshacer.
- **Dónde espera cama** (1419): lugar y detalle son un solo dato. Quien solo anota la hora no borra lo que otra persona puso.
- **«¿Va a requerir cirugía?», «Iniciar protocolo quirúrgico» y «¿Requiere material?»** (1474; siempre, con la protección encendida o apagada): si otra persona ya contestó otra cosa, quien llega después ve qué hay, quién y a qué hora, y elige. Se compara si requiere cirugía, si requiere material y el estado que se quitaría. Contestar lo mismo que ya está no pregunta. Al volver con «atrás» o retomar un borrador, «¿Va a requerir cirugía?» dice arriba qué hay ahora.
- **La respuesta de material va en el mismo guardado** que la de cirugía o el inicio del protocolo (1474): se guarda todo o nada. «No» se lleva el pendiente de material abierto; si el material ya se pidió, no se guarda y se dice.
- **Al ingresar** (1474): el material se guarda como recién contestado. Si al reintentar otra persona ya puso otra cosa, se queda la suya y el ingreso lo avisa.
- **«Deshacer» el inicio del protocolo** (0510 y 1474): regresa el estado, si requería protocolo, la pregunta de cirugía, la respuesta de material y las horas que le quedaban de prealta. Si otra persona cambió algo de eso o ya atendió algo de lo pedido, no toca nada y dice quién. 10 minutos; quien lo inició, o el jefe.

### Dirección del censo impreso (28-nov-2026, sustituye las precisiones anteriores de tinta)

- **A color de fábrica** (también se envía como archivo); debe degradar bien a blanco y negro. Monocromo queda como opción.
- **Membrete institucional editable** arriba: espacio para una o dos imágenes (logos), leyendas de institución y unidad, y datos del servicio. Los directivos cambian estos formatos; por eso el layout es editable.
- **Legibilidad tipo hoja de cálculo:** la bitácora de referencia se lee con más facilidad pese a su densidad; el impreso debe igualarla (rejilla de celdas, tipografía uniforme, poco ornamento).
- **Color solo con significado** (p. ej. listo para alta, programado con fecha, laboratorio de alarma), con leyenda. Sin tintes decorativos.
- **Sin** columna "Plan del médico de base" y **sin** tabla de pacientes de otra sede. En ese lugar va el apartado de cirugías realizadas el día previo.
- La bitácora de Excel es referencia estética, no plantilla: columnas y contenido salen de esta especificación.
- Carta horizontal, densidad compacta, 24 o más pacientes por hoja.

### El censo en escritorio (28-nov-2026)

- En escritorio y tableta horizontal la vista por defecto es la **tabla densa**: debe aprovechar la pantalla y mostrar muchos pacientes sin desplazar (objetivo: 18 a 22 a 1440×900), con densidad compacta de fábrica y opción cómoda. Una lista de pocas filas con solo la hemoglobina no le sirve al jefe.
- **Nombre y NSS siempre visibles**, fijos a la izquierda y sin posibilidad de ocultarlos.
- **Copiar es función de primera clase** (práctica diaria: pegar en hojas de cálculo, interconsultas y notas): el texto se selecciona con normalidad; botón de copiar en nombre y NSS; "Copiar datos" por fila (nombre, NSS, agregado, edad, género, cama, diagnóstico); y selección de varias filas que se copia separada por tabuladores, lista para pegar en una hoja de cálculo.
- **Copiar desde el encabezado de la ficha (30-dic-2026).** El nombre y, debajo, el número de afiliación están siempre a la vista en el encabezado, en teléfono y en computadora. Cada uno se copia al tocarlo, por separado: el nombre solo; del NSS, **solo el número** (con su dígito verificador), sin espacios ni agregado. Lo mismo copia todo botón de copiar el NSS en el Censo (la fila de «Datos del paciente» y las tablas). El NSS se ve separado por partes para leerlo, pero se copia corrido. El aviso dice qué quedó copiado y enseña el dato. Sin NSS dice «Provisional» y no hay qué copiar. «Copiar datos» sigue igual.
- La ficha del paciente en escritorio se abre como panel lateral, con la tabla visible.
- Barra de herramientas del jefe: búsqueda, filtros, orden, columnas, densidad, vistas guardadas e impresión.

### Protocolo: un juez, avisos, «Se sugiere reprogramar» y camino 2 (6-dic-2026)

Origen y citas: `docs/especificacion/origen/fallas-de-fondo-6-dic.md`. Migraciones 0640–0642.

- **Un solo juez.** La base decide qué le falta al protocolo (`app.protocolo_juicio`): el estado
  «Listo para programar», «Programar» en la ficha y la página «Completar protocolo» leen la misma
  lista. La app no recalcula: muestra lo que trae la fila (`protocolo.motivos` y `protocolo.avisos`).
- **Falta o aviso, en una sola lista** (`app.protocolo_es_aviso`; espejo en
  `AVISOS_DEL_PROTOCOLO`, con prueba que los compara). **Bloquean** el camino normal: lo que
  falta, está vencido o por recabar; VPO o VPA «no apto»; la valoración de otra especialidad
  abierta (1507, §8); grave; y las detenciones de «Programar».
  **Avisan** (no bloquean): Hb baja, TP prolongado, plaquetas bajas, glucosa no operable, TSH
  elevada, baja o crítica. El aviso se ve con su número y su umbral («Plaquetas 132 mil, menor de
  150 mil») en la ficha, en «Completar protocolo» y en el paso de programar. Los avisos se calculan
  al leer; no se guardan.
- **Programado es un hecho.** Si a un programado le aparece algo serio (grave, VPO/VPA «no apto»,
  glucosa no operable o TSH crítica), arriba de su tarjeta sale la burbuja **«Se sugiere
  reprogramar: <motivo>»**, que cada quien cierra; queda una marca discreta «Reprogramar» en la
  fila. Si el motivo cambia, la burbuja vuelve. No crea pendientes ni cambia el estado. (El cierre
  se recuerda por dispositivo.)
- **«Programar sin protocolo», directo a Quirófano** (1509, 30-dic-2026; cambia el camino 2 del
  6-dic). Solo jefe y médicos de base (lo comprueba la base). Sin paso de motivo.
  - **Grave**, en cualquier estado, también operado: «Programar sin protocolo» abre «Solicitar
    urgencia» de Quirófano con el paciente ya puesto (`/quirofano/urgencia?paciente=<estancia>`). La
    urgencia conserva su motivo y guarda lo suyo; Piso no guarda nada más.
  - **Sin estar grave**: en «Acciones», «Programar sin protocolo quirúrgico». Una advertencia dice
    que no tiene protocolo completo y lo que falta, también el material sin elegir, o «Falta decir si
    lleva material» si nadie lo ha contestado para esta cirugía (lo dicho para la primera no cuenta);
    «Continuar» sigue a «Mi servicio» con el paciente puesto (`/quirofano?programar=<estancia>`) para
    darle día y sala. El médico de base no da día: se le dice que quedó en «Por programar» y que la jefatura le da día
    y sala. Vale también para el operado en evolución, sin iniciar otra vez el protocolo.
  - En quien ya se operó, la lista es la de la cirugía que sigue: la valoración, los laboratorios y el
    «Se opera aceptando el riesgo» de la anterior no cuentan («No hay valoración para esta cirugía»,
    «Laboratorios de antes de la última cirugía»). Nunca sale ni se guarda vacía: si todo está, dice
    que no está «Listo para programar».
  - Si se pone grave con esto puesto, la ficha enseña solo su urgencia, sin «Darle día y sala»; al
    dejar de estar grave, vuelve.
  - Se guarda quién, cuándo y qué faltaba (`public.programaciones_directas`). Tocar el botón no
    cambia el estado, los pendientes ni la primera cirugía. La ficha lo dice, con «Deshacer» para
    quien lo puso o el jefe mientras no esté programado. Sigue vigente si la cirugía regresa a la
    cola o se suspende; termina cuando se realiza o se cancela, y no cuenta al egresar.
  - No salta lo que lo detiene (piel o infección, otro). Con hemoglobina para transfundir o glucosa
    no operable, quien está en protocolo sigue por «Programar de todos modos», con su motivo (0960);
    en los demás, el valor se dice en la advertencia.
  - Quirófano pregunta `app.programar_directo_vigente(estancia)`: quién, cuándo y qué faltaba, o nulo.
  - Las marcas «Sin protocolo completo» (0641) ya puestas siguen como estaban: se ven en la ficha, el
    censo y el pase, terminan solas al completarse el protocolo y las deshace quien la puso o el jefe.
    La urgencia aceptada (0467) se lee como la misma excepción.
- **Material de osteosíntesis** (0642): termina al imprimir la hoja o al entregarla sin imprimir
  (lo primero), como «Material solicitado» con quién y cuándo; sin recabar. El dato queda para
  Quirófano (`app.material_solicitado_de`); el flujo de Quirófano no se construye aquí.

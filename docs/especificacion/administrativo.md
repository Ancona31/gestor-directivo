# Administrativo · especificación

26-dic-2026. La parte 1 junta lo confirmado por Ángel. La parte 2 es lo que decidió el Project Manager y se puede deshacer. La parte 3 es lo que Ángel nunca dijo: no se construye sin preguntarle. La maqueta del calendario está aprobada por Ángel (26-dic-2026): https://claude.ai/artifact/XHhC9EPLUgpdMUkiKBBzfX, copia en `origen/maquetas/administrativo-calendario.html`. Las demás partes no tienen maqueta.

Origen de cada punto: `docs/especificacion/origen/administrativo.md` (**O**), `docs/decisiones/2026-12-01-vacaciones-quirofano-configuracion.md` (**V**), `docs/decisiones/2026-12-01-quirofano-y-agenda-rondas-1-6.md` (**R**), `docs/decisiones/2026-11-30-residentes-y-guardias.md` (**G**), `docs/planes/plan-maestro.md` (**P**) y las siete respuestas del 26-dic (**26-dic**).

## 1. Confirmado

### Calendario (fase 11)
- Un calendario completo del servicio, donde se ponen festivos y eventos y salen las vacaciones. Una sola agenda con capas: festivos, eventos, guardias, cirugías y ausencias. (R, `DECISIONES.md` de `mando`)
- Todos ven cirugías y guardias. De las ausencias ajenas, los demás solo ven «ausente», sin motivo; el jefe ve todo. (R)
- Avisa si alguien ausente tiene cirugía. (Plan, fase 11)
- Los avisos no impiden guardar ni programar. (R)
- Cada hospital usa su propia hora.
- Aprobado con la maqueta: avisa si falta gente en una guardia; en el mes, las cirugías van juntas («3 cx») y la de un ausente sale aparte, en rojo; los residentes ven quién suple a un ausente, sin el motivo.

### Festivos
- Solo los del contrato: «Ninguno más». El jefe agrega o quita. (26-dic, R)
- Un festivo no impide programar: pregunta «¿seguro que quieres programar aquí?». (`origen/dia-de-quirofano.md`)

### Médicos de base
- El jefe captura a mano las fechas que da Personal, de qué día a qué día. Máximo cuatro periodos al año. (O §2, V)
- El suplente es «Siempre uno solo», para consulta y quirófano. Puede quedar sin suplente todavía, y se nota. (26-dic)
- El suplente «A veces es de fuera»: se da de alta como médico de base solo por esas fechas, se le puede programar, y al terminar su acceso se cierra solo sin borrar lo que hizo. (26-dic) La matrícula es única en todo el hospital (decisión de Ángel, 29-dic).
- Quien está ausente sale del rol de tratante y al volver retoma su lugar. (`docs/decisiones/2026-11-28-censo.md`)
- Avisos como «la siguiente quincena sale de vacaciones el doctor fulano» y «buscar suplencia para tal periodo». El servicio «se rige por quincenas». (O §2 y §3)

### Residentes
- El jefe reparte las vacaciones: 2 periodos de 10 días hábiles, configurable. Los rotantes quedan fuera. Los choques de fechas se resuelven por sorteo. (V)
- En toda guardia, al menos 2 presentes y al menos uno de grado alto, configurable. Bajo eso, avisa. (V)
- Cualquier ausencia cuenta: «Sí, cuenta que falta». Se puede marcar con un toque que sí cubre su guardia. (26-dic)
- Fechas en que ningún residente sale de vacaciones: «Sí, yo las marco». Ninguna viene marcada; si alguien queda ahí, avisa sin impedirlo. (26-dic)
- Fin de semana pegado a las vacaciones: «No, cubre su guardia». (26-dic)
- Suplencia de guardia: solo como remedio y con autorización del jefe. (V)
- Solo suple quien ese día está dentro de su rotación. Si después se la acortan, deja de contar y sale el aviso de que falta gente en la guardia. (PM, 27-dic)
- Si el jefe quita o acorta la ausencia cuando esa guardia ya empezó, el suplente la termina y la entrega: conserva su acceso hasta la hora de corte. (PM, 27-dic)
- Guardias en rotación fija, una por día, de 07:00 a 07:00. (G)
- Al entrar los R1: «Yo decido cada año» si se rearman las guardias o solo cambia quien entra y sale. La agenda lo recuerda antes. (26-dic)

### Atención a pacientes: turnos, conflictos y autoconsulta (fase 12)
- Maqueta aprobada por Ángel el 27-dic-2026. Todo lo aprobado está en `atencion-a-pacientes.md`, que manda sobre lo que se dijo antes de turnos, conflictos y autoconsulta, también en la parte 3 de este documento.

### Incapacidades y COCOIT (fase 12)
- Días naturales desde la fecha de inicio. Un apartado para quienes esperan cirugía y se acercan a los 100 días; aviso a los 80 y a los 90. (O §1, P Parte XI)
- El COCOIT no lleva registro de sesiones; esto reemplaza la bitácora de acuerdos de O §1. (26-dic) Lo que sí conviene tener está en `docs/propuestas/administrativo-cocoit-y-reportes.md`, sin aprobar.

### Reportes (177, maqueta aprobada por Ángel el 2-ene-2027)
- Tercera pestaña de Administrativo, solo para el jefe y su suplente. Cuatro reportes, a un toque y con su cuenta: estancia prolongada, en espera de cirugía, procedimientos del mes y suspendidas.
- Arriba va el resumen: cuántos llevan más de 7 días en piso, cuántos llevan más de 20 días esperando cirugía y la primera causa de suspensión. Los 7 días se cambian en Configuración.
- **Estancia prolongada:** quien sigue internado y pasó el límite, con lo que lo detiene, en las palabras del Censo.
- **En espera de cirugía:** solo quien no tiene fecha, también la urgencia que se suspendió sin estar internada («Urgencias», desde que se solicitó). Son días **naturales**; Solicitudes sigue contando hábiles. En piso se cuenta desde el ingreso y, si ya se operó en ese internamiento, desde esa cirugía; en consulta externa, desde que se envió la solicitud. Quien espera internado sale una sola vez.
- **Procedimientos del mes:** el mes es el del día en que se operó. Separa programadas y urgencias.
- **Suspendidas:** las del mes que cuentan para la estadística (regla del 30-dic), por el día que tenían. Nueva fecha: la de su reprogramación, «Sin fecha» o «Cancelada». Si dos causas empatan en primer lugar se dicen las dos; con más, ninguna.
- «Bajar en Excel» baja las mismas columnas y renglones. El archivo no se guarda; queda anotado quién lo bajó.
- No lleva reportes propios, columnas a mano, gráficas ni porcentajes. En espera: reportes para directivos y tablero del mes.
- Código: `app.reportes_del_jefe` (1575), `src/lib/dominio/reportes-del-jefe.ts`, `src/lib/datos/reportes-del-jefe.ts`, `src/lib/servidor/reportes-del-jefe-excel.ts`.

### Reportes, respaldo y expediente del médico (fase 12)
- Concentrados en la plantilla de Excel que pide la autoridad: estancia de más de 7 días, infecciones, productividad y procedimientos del mes. Se agregan poco a poco. (O §7)
- Expediente del médico: días de quirófano, vacaciones y su estadística. (O §2)
- Carpeta de respaldo por caso, junta rápida y entrega de jefatura. (O §10)

### Descartado: no se construye
- Impedir que se programe en festivo o con el médico ausente; intercambio libre de guardias; tope de residentes fuera por servicio o grado; lista de espera de turnos; plantillas de oficios; ver los correos de Outlook.
- Nada se conecta con sistemas del IMSS, y nada se decide ni se envía solo.

## 2. Decidido por el Project Manager (se puede deshacer)
- Al tocar una guardia sale quién la integra y quién falta.
- En un día que ya pasó salen quienes estaban entonces y, al final, quien entró después: «Entró a la guardia el 26 dic». No cuenta como integrante de ese día. (120)
- Tipos de ausencia: vacaciones, incapacidad, permiso, comisión, curso o congreso, y otro. Las captura el jefe; nadie pide permiso en la app.
- Al guardar una ausencia sale la lista de sus cirugías, y el jefe cambia cirujano o fecha una por una.
- El aviso de buscar suplente sale una quincena antes.
- Los eventos los captura el jefe o su suplente y pueden repetirse cada semana.
- Un evento lleva nombre, hora en que empieza y cuánto dura. «se pueden crear eventos pero no se puede agregar duracion, ni se puede cambiar el nombre al evento». (Á, 29-dic) El nombre es opcional: sin él se llama como su tipo; en «Otro» es obligatorio. Dura 1 hora si no se cambia, de media en media hora, y termina el mismo día. (Maqueta aprobada por Ángel, 29-dic)

## 3. Lo que Ángel nunca dijo (confirmar con él antes de construir)

### Lo agregó Claude (origen §11)
1. Turnos: aviso a los 20 minutos, cierre solo del turno anterior, hora estimada, marcar resuelto, pendiente o canalizado, «no atendido por cierre» y estadística de espera. Parte de esto quedó escrito en la Parte XI del plan, pero no salió de él.
2. Que el documento de conflicto diga «registrado y en seguimiento», sin prometer resultados.
3. Estadística de conflictos por médico (después dijo que solo la ve el jefe).
4. Que el jefe arme sus propios reportes en lugar de tenerlos fijos.
5. Proyecciones apagadas hasta tener de 6 a 12 meses de datos.
6. Alerta de cirugía sin cierre a las 24 horas. La lleva Quirófano, que hoy usa otro plazo.

### No se habló (origen §12)
1. La lista completa de avisos, quién recibe cada uno y con cuánta anticipación.
2. El texto del documento de conflicto, quién lo imprime y cuándo.
3. Turnos: horario y cupo concretos, y dónde va la tablet.
4. Columnas, plantillas oficiales y cada cuándo de cada reporte.
5. Cada cuánto se respalda y qué lleva la entrega de jefatura.
6. Los contratos, la hoja de consumo y cómo se comparan la captura del médico y la de enfermería: son de Material.

### Quedó abierto
1. Cómo se hace el sorteo entre residentes y cómo se piden las fechas preferidas.
2. Con cuánto tiempo se recuerda lo de las guardias antes de que entren los R1.
3. Si en un festivo que cae en sábado o domingo se opera con los turnos del fin de semana.
4. **Sin verificar**, de una llamada de voz del 18-dic: un director que ve todos los servicios del hospital y un coordinador de especialidades quirúrgicas que solo ve lo quirúrgico. Define quién vería los tableros y reportes de la fase 12, no la agenda.

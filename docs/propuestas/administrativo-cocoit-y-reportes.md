# COCOIT y reportes del jefe · investigación del 26-dic-2026

Pedido 116. Propuesta sin aprobar. **[C]** comprobado en la fuente; **[S]** lo supongo. Lo de Argus se leyó en el código y en documentos; no se abrió la app.

## 1. COCOIT

**Recomendación: no construir un módulo.** Sí un botón, «Resumen del caso», y una lista de incapacidades que se acercan al límite. Si solo se quiere uno, el botón.

**Qué es**
- [C] Comité para el Control de la Incapacidad Temporal para el Trabajo. Creado en 2008; desde 2012 también en hospitales de zona. (Manual 2000-021-004, 2012, p. 3)
- [C] Lo preside el director del hospital sede de la zona. El jefe de Traumatología y Ortopedia es vocal, si el hospital tiene ese cargo. (p. 11)
- [C] Sesiona por lo menos cada 30 días. (numeral 9.6)

**Qué revisa**
- [C] Analiza los casos de más de 200 días. (numeral 9.27)
- [C] Los vocales médicos llevan los casos que pasan del tiempo probable de recuperación, con sus causas médicas y no médicas. (p. 17)
- [C] Columnas del reporte: afiliación, unidad, diagnóstico, días acumulados, ramo, comentarios del tratante (daño, pronóstico, tratamientos hechos y pendientes, tiempo probable), causas y acciones realizadas. (Apéndice 6)
- [C] La conclusión lleva diagnóstico, grado de funcionalidad, puesto de trabajo y pronóstico. (numeral 9.26)
- El límite de 100 días es de Ángel; en este manual no lo encontré. Puede ser regla local o posterior [S].

**Qué ya sabe Argus de esas columnas**
- Sí: afiliación, diagnóstico, tipo de incapacidad, inicio y días, si está en espera, programado, suspendido y por qué causa, y qué le falta del protocolo.
- No: puesto de trabajo, grado de funcionalidad, pronóstico, rehabilitación y el historial de certificados.
- El tipo y el inicio solo se capturan en consulta externa. En piso se quitaron por decisión de Ángel (30-nov).

**Lo mínimo que ahorra trabajo**
1. En el paciente, «Resumen del caso»: media hoja con lo que Argus sabe, y en blanco lo que falta. Contesta «por qué sigue incapacitado y qué se está haciendo». Se copia o se imprime.
2. Lista de quienes esperan cirugía y pasan de 80, 90 o 100 días, con lo que los detiene.

**Con franqueza:** muchos casos que le manden no habrán pasado por Argus, porque los llevan medicina familiar o rehabilitación [S]. Para esos no ayuda. Por eso no conviene una pantalla de COCOIT, ni sesiones, ni acuerdos.

## 2. Reportes

Ordenados por utilidad [S]. Las columnas son propuesta mía, salvo donde se cita fuente.

| # | Reporte y qué contesta | A quién y cada cuándo | Columnas | ¿Argus tiene los datos? |
|---|---|---|---|---|
| 1 | **Estancia prolongada:** ¿quién lleva mucho y qué lo detiene? | Dirección; semanal o cuando lo pidan | Cama, paciente, afiliación, edad, diagnóstico, ingreso, días, tratante, qué lo detiene, plan | Sí. El plan se escribe a mano |
| 2 | **En espera de cirugía:** ¿cuántos esperan, desde cuándo y qué les falta? | Dirección y quirófano; semanal | Paciente, diagnóstico, cirugía, piso o externa, desde cuándo, días, qué falta, incapacidad | Sí |
| 3 | **Procedimientos del mes:** ¿qué se operó? | Dirección; mensual | Fecha, paciente, diagnóstico, cirugía, cirujano, sala, turno, programada o urgencia | Sí, de las cirugías cerradas |
| 4 | **Suspendidas y canceladas:** ¿por qué no se operó? | Dirección y quirófano; mensual | Fecha, paciente, cirugía, cirujano, causa, qué faltó, nueva fecha | Sí, con causas de lista |
| 5 | **Productividad del servicio:** ¿cuánto trabajo se hizo? | Dirección; mensual | Por médico: cirugías, suspendidas; por servicio: ingresos, egresos | En parte. Falta la consulta: Argus no la cuenta |
| 6 | **Infecciones:** ¿quién se infectó, de qué y después de qué cirugía? | Epidemiología; mensual | Paciente, cirugía y fecha, implante, tipo, fecha en que se detectó, cultivo, germen, tratamiento | No. Falta el registro de Piso (fase 11 B) |
| 7 | **Programación próxima:** ¿qué hay en los siguientes días? | Dirección y quirófano; semanal | Fecha, turno, sala, paciente, afiliación, cirugía, cirujano, material listo | Sí |
| 8 | **Reingresos:** ¿quién volvió, a los cuántos días y por qué? | Dirección o calidad; mensual | Paciente, egreso anterior, reingreso, días, diagnóstico de ambos | Sí, solo si estuvo antes en el servicio |

**Lo que dicen las fuentes**
- [C] Estancia prolongada es la que pasa del valor de referencia según tipo de hospital y división; no fija 7 días. Al jefe le toca analizar esos casos, y hay nota de revisión cada 5 días. (Procedimiento 2660-003-056, 4.8, 5.2.27 y 5.2.45). Por eso el número de días debe poder cambiarse; de fábrica, los 7 que usa Ángel.
- [C] Infecciones: el área de vigilancia hace un panorama mensual y anual, separado por servicio. (NOM-045-SSA-2026, numeral 8.15)
- [C] Esa norma está firmada el 25-nov-2026, entra en vigor 180 días después de publicarse y deja sin efecto la de 2005. No confirmé el día de publicación; la página muestra el 18-dic-2026.
- Del reporte de infecciones, la cifra oficial es de epidemiología; el de Argus es para el servicio [S].

**Cómo cambiar columnas sin programar**
1. Elegir un reporte de la lista y las fechas: este mes, el pasado u otras.
2. Prender, apagar y acomodar columnas, como ya se hace con las del censo.
3. Agregar una columna vacía con nombre propio, para lo que pidan y Argus no tenga.
4. «Guardar como…», por ejemplo «El de la dirección». La siguiente vez son dos toques: elegirlo y bajarlo.
5. Bajar en Excel, con el nombre del servicio y las fechas. Se guarda copia de lo que se entregó, para poder enseñar después qué se reportó.

Las tasas, porcentajes y gráficas quedan fuera: son de Indicadores (fase 14). El PDF del piso ya existe y no se repite.

**Empezaría por** 1, 2, 3 y 4: ya hay datos. 6 espera a Piso. La columna de consulta del 5 se deja vacía para llenarla a mano.

## Fuentes
- Manual de integración y funcionamiento de los COCOITT, clave 2000-021-004 (2012): https://www.imss.gob.mx/sites/all/statics/pdf/manualesynormas/2000-021-004.pdf. No comprobé si hay una versión más nueva.
- Procedimiento de atención en hospitalización, clave 2660-003-056: https://www.imss.gob.mx/sites/all/statics/pdf/procedimientos/2660-003-056.pdf
- NOM-045-SSA-2026: https://sidof.segob.gob.mx/notas/docFuente/5808136
- Lo que dijo Ángel: `docs/especificacion/origen/administrativo.md`, §1 y §7.
- No encontré en estas búsquedas una lista oficial de los reportes que un director le pide a un jefe de servicio.

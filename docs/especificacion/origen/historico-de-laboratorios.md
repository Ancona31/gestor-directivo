# Histórico de laboratorios (9 dic 2026)

Lo que Ángel pidió el 9 de diciembre: ver cómo van los laboratorios de cada paciente a lo largo
del internamiento, en gráfica y en tabla, con los parámetros normales. Maqueta aprobada:
`docs/especificacion/origen/maquetas/historico-de-laboratorios.html`. Construido en r3: migración
`supabase/migrations/0710_historico_de_laboratorios.sql`, reporte
`docs/estado/reportes/r3-historico-de-laboratorios.md`.

Origen de cada punto: [Ángel] lo dijo él; [Aceptada] está en la maqueta aprobada o en las
decisiones que Ángel tomó al verla; [Claude] lo decidió el escritor por ser lo más conservador (a
confirmar); [No se habló].

## Lo que dijo

- [Ángel] «no tenemos histórico de los laboratorios ni alguna tabla para ver cómo se van
  desarrollando… necesito… una gráfica de cómo van aumentando o disminuyendo los valores, una
  gráfica histórica, y también la tabla de los laboratorios en histórico… con los parámetros
  normales… solamente vamos a graficar [con parámetros] hemoglobina, tiempos de coagulación,
  glucosa, creatinina, plaquetas, la PCR… y la procalcitonina… Los demás… con una gráfica simple,
  nada más con los valores que introduzca el usuario».
- [Ángel] Hemoglobina: «toda hemoglobina menor de 10… fuera del rango… De 10 para abajo, anemia,
  y de 8 para abajo, anemia severa».
- [Ángel] PCR: «pon las unidades, ambas opciones, pero inicia con la más común… pon el rango por
  default y que la jefatura la pueda cambiar».
- [Ángel] Rangos: «todos los laboratorios… se puedan editar los límites, pero ya tienen que venir
  marcados con un default».
- [Ángel] Tarjeta del pase: entra la creatinina, «ver la falla renal es importante»; TSH y PCR
  «regularmente ya se piden en piso».
- [Ángel] Eventos en la gráfica: «con los menos eventos posibles».

## Decisiones (mandan sobre la maqueta donde difieren)

1. [Aceptada, cambiada por Ángel el 9 dic] **Glucosa en tres bandas.** Sustituye a la decisión
   original («normal 100–180 mg/dL, meta hospitalaria; el corte no operable 200 se queda»).
   Motivo: con 100–180, una glucosa de 86 salía marcada como baja. Desde el 9 dic, de fábrica:
   - menos de 60: rojo, «hipoglucemia»;
   - 60–125: verde, normal (los extremos cuentan como normales);
   - 126–190: amarillo, alerta; no bloquea la cirugía ni genera pendiente;
   - más de 190: rojo, «descontrol metabólico», no operable. El corte de no operable baja de 200
     a 190 y es el mismo número para el rojo de la gráfica y para no operable (no son dos cortes
     que el jefe pueda desalinear).
   El jefe edita el normal (60–125) y el corte (190) en «Rangos de laboratorio»; el máximo del
   normal va siempre debajo del corte. «Restaurar valores de fábrica» devuelve estos valores. El
   amarillo se ve en la gráfica (banda amarilla además de la verde), la tabla, la hoja impresa
   (distinguible en blanco y negro), los mosaicos de la ficha, la columna de laboratorios del
   censo, el censo impreso y la tarjeta del pase. Solo la glucosa: los demás laboratorios siguen
   con dos estados. Construido en s1 (`0711_glucosa_tres_bandas`;
   `docs/estado/reportes/s1-glucosa-tres-bandas.md`).
2. [Aceptada] **Hemoglobina:** sin rango por sexo. Normal de 10 hacia arriba, sin tope rojo;
   menos de 10 en rojo «anemia»; menos de 8 «anemia severa». Son los cortes que ya existían
   (`hb_baja` 10, `hb_transfusion` 8): no se duplican.
3. [Aceptada] **PCR:** unidad por servicio, mg/L (de fábrica, normal < 5) o mg/dL (normal < 0.5).
   Al cambiar la unidad cambia su rango de fábrica. Lo capturado conserva su unidad y se convierte
   para la gráfica (1 mg/dL = 10 mg/L); la pantalla lo dice.
4. [Aceptada] **Todos los rangos** editables por el jefe en Jefatura → Servicio → «Rangos de
   laboratorio», con su valor de fábrica a la vista y «Restaurar valores de fábrica». De fábrica:
   TP 11–13.5 s; INR 0.8–1.1; TTPa 25–35 s; plaquetas 150–400 mil/µL; creatinina 0.7–1.3 mg/dL;
   procalcitonina < 0.1 ng/mL con cortes 0.25 / 0.5 / 2; TSH la de siempre (0.4–4.5 mUI/L, que son
   los cortes `tsh_baja`/`tsh_alta` del censo). Los cortes del censo (Hb baja, Hb para
   transfundir, TP prolongado, plaquetas bajas, glucosa no operable, TSH) se ven y se editan ahí
   mismo, en `configuracion_servicio`. Cambiar un rango no altera lo capturado.
5. [Aceptada] **Tarjeta del pase:** de fábrica Hb, TP, Plaquetas, Glucosa y Creatinina; el jefe
   elige los 5. La TSH se sigue capturando y cuenta para el protocolo igual que antes.
6. [Aceptada] **Eventos:** solo la cirugía. Sin transfusión, sin antibiótico, sin interruptor.
7. [Aceptada] **«Otros» de texto libre ya capturados** (PCR, procalcitonina, creatinina, INR,
   TTPa): se reconocen por nombre normalizado; si son número y la unidad coincide o se convierte,
   van a la gráfica marcados «capturado como otro»; si no, solo a la tabla. No se reescribe nada.
8. [Aceptada] **Los demás «otros»:** gráfica simple sin banda con sus valores numéricos, y siempre
   en la tabla.
9. [Aceptada] Como en la maqueta: «Histórico de laboratorios · N tomas» en la ficha; mosaicos de
   la ficha y labs del pase tocables (abren el parámetro, sin salir del pase); ▴▾ gris en el pase;
   hoja con Gráfica / Tabla; selector de parámetro; periodo Estancia / 7 días / 72 h; eje de tiempo
   real; banda normal; cortes punteados; fuera de rango con forma además de color; lectura al
   tocar (valor, fecha, estado, anterior); minigráficas; tabla con lo reciente a la izquierda,
   primera columna fija con el rango, ↑↓, ▴▾, anulado tachado, corregido marcado; impresión carta
   horizontal con el mecanismo de siempre. SVG propio, sin librería nueva.
10. [Aceptada] **Captura:** INR, TTPa, creatinina, PCR y procalcitonina como renglones numéricos
    opcionales de la misma batería, sin toques extra; se anulan como los fijos. No entran al
    protocolo ni bloquean nada.

## Lo que decidió el escritor (a confirmar)

- [Claude] **Creatinina sin sexo.** Un solo rango 0.7–1.3 mg/dL. Separarlo (mujer 0.5–0.95)
  pintaría en rojo menos creatininas de mujeres que el laboratorio del hospital, pondría dos
  bandas distintas en el mismo servicio y dos rangos más que editar; en ortopedia lo que avisa de
  falla renal es la subida entre tomas (la ▴ y la curva), no el límite exacto. Lo que se pierde:
  una mujer con 1.1 no sale en rojo. Si Ángel lo quiere por sexo, es un cambio acotado.
- [Claude] **TP e INR en chips separados** (la maqueta los juntaba en «TP / INR»): son dos escalas
  distintas y una gráfica con dos ejes se lee mal.
- [Claude] Los nuevos se guardan en un renglón aparte de la misma batería; así no tocan el
  protocolo, el semáforo ni los pendientes.
- [Claude] Un «otro» nuevo con el nombre de un laboratorio que ya tiene renglón (p. ej. «PCR»)
  con un número se rechaza y se pide capturarlo en su renglón (en el ingreso y el protocolo, que
  solo muestran los cinco de siempre, se pide hacerlo desde la ficha); un resultado que no es
  número («< 0.05») sí se queda como «otro». Los viejos se quedan como están y se reconocen.
- [Claude] Un «otro» reconocido sin unidad toma la del parámetro, salvo la PCR (sin unidad no se
  sabe si es mg/L o mg/dL): esa va solo a la tabla.
- [Claude] Los extremos del rango cuentan como normales (glucosa 125 está dentro; 190 es alerta,
  no rojo).
- [Claude] En el pase, el rojo de Hb, TP, plaquetas, glucosa y TSH sigue los cortes de siempre del
  censo; el de los nuevos, su rango normal.
- [Claude] Qué sigue la elección del jefe: la tarjeta del pase sí. Los mosaicos de la ficha siguen
  siendo los cinco de siempre más los nuevos que tengan dato. La columna del censo y el censo
  impreso no cambian.
- [Claude] «Restaurar valores de fábrica» devuelve rangos, cortes y unidad de la PCR; los 5 del
  pase tienen su propio «Volver a los de fábrica».
- [Claude] La cuenta de tomas no incluye una toma anulada entera (sigue tachada en la tabla).

## Fuentes de los rangos

| Parámetro | De fábrica | Fuente |
|---|---|---|
| Hemoglobina | ≥ 10 g/dL (cortes del servicio; Ángel) | [MedlinePlus, Hemoglobina](https://medlineplus.gov/ency/article/003645.htm) (referencia por sexo, no usada) |
| TP | 11–13.5 s | [MedlinePlus, TP](https://medlineplus.gov/ency/article/003652.htm) |
| INR | 0.8–1.1 | [MedlinePlus, TP/INR](https://medlineplus.gov/ency/article/003652.htm) |
| TTPa | 25–35 s | [MedlinePlus, TTP](https://medlineplus.gov/ency/article/003653.htm) |
| Plaquetas | 150–400 mil/µL | [MedlinePlus, Plaquetas](https://medlineplus.gov/ency/article/003647.htm) |
| Glucosa | 60–125 mg/dL normal; 126–190 alerta; > 190 no operable; < 60 hipoglucemia (Ángel, 9 dic) | Decisión de Ángel, 9 dic (antes 100–180, meta hospitalaria: [ADA, hospital](https://pmc.ncbi.nlm.nih.gov/articles/11635037); [ADA Standards 2025](https://doi.org/10.2337/dc25-S002)) |
| Creatinina | 0.7–1.3 mg/dL | [MedlinePlus, Creatinina](https://medlineplus.gov/ency/article/003475.htm) |
| PCR | < 5 mg/L (< 0.5 mg/dL) | [Mayo Clinic Labs, CRP](https://www.mayocliniclabs.com/test-catalog/overview/9731); [MedlinePlus, PCR](https://medlineplus.gov/ency/article/003356.htm) |
| Procalcitonina | < 0.1 ng/mL; 0.25 / 0.5 / 2 | [UNMC](https://www.unmc.edu/intmed/divisions/id/asp/procal.html); [U. Michigan](https://mlabs.umich.edu/tests/procalcitonin); [Labcorp](https://www.labcorp.com/test-menu/33581/procalcitonin) |
| TSH | 0.4–4.5 mUI/L (los cortes del censo) | Ya existía en el servicio |

Nota de las fuentes: después de una cirugía la PCR sube sola (pico hacia el día 3 en artroplastia
de cadera, basal hacia el día 14; [PMC4026950](https://pmc.ncbi.nlm.nih.gov/articles/PMC4026950/));
por eso en la PCR vale más la curva que la banda. No se revisaron normas mexicanas: si el jefe
quiere el rango de su laboratorio, lo cambia en Jefatura.

## No se habló

- [No se habló] Alertas por tendencia (p. ej. creatinina que sube ≥ 0.3 en 48 h): no se construyó;
  solo la ▴.
- [No se habló] Rangos por edad (niños, ancianos).
- [No se habló] Exportar el histórico a Excel: solo impresión / PDF.
- [No se habló] Que la columna de labs del censo o el censo impreso sigan la elección de los 5 del
  pase: se dejaron como estaban. (El 26 dic la columna y la hoja del censo ganaron, debajo de los
  básicos, los demás estudios capturados: `labs-por-pendiente-y-listo.md`, sección C.)

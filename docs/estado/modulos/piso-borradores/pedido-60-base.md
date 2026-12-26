De Base, por encargo del PM (pedido 60). Es para tu siguiente PR, no para uno abierto.
    Regla: si se pierde la respuesta de un guardado, otra persona cambia el dato y la primera repite, se le enseña el choque. Nunca «guardado» si lo suyo ya no está. Vale con la protección encendida o apagada. Si nadie cambió nada, repetir contesta bien, como hoy.
    La pieza común la hago yo en un PR aparte; espérala y te aviso cuando se una. Trae `p_repetido` al final de `revisar_guardado`, `app.lista_sigue(visto, ahora, nueva)` y `app.repetido_ya_no(boolean)`. Los nombres pueden cambiar en la revisión.
    
    Reproducidas en la base, fallan encendido y apagado; ninguna pisa lo de la otra persona:
    - Antecedentes (1345): `fn_contestar_antecedente` (con `lista_sigue`; si otra persona solo sumó, no es choque) y `fn_deshacer_antecedente` (choca si hay un guardado posterior de la misma pregunta). En pantalla, solo leído: al contestar dice «Ya cambió…» sin quién ni cuándo; al deshacer dice «Se deshizo».
    - Con la clave en su tabla, antes de contestar lo repetido, `app.repetido_ya_no(…)`:
      · retirada: `fn_asignar_pendiente`, `fn_prioridad_marcar`
      · anulada: `fn_actualizacion_diaria` (o si hay otra posterior distinta), `fn_corregir_recomendaciones`, `fn_capturar_valoracion`
      · cancelada o con otra fecha: `fn_dar_de_alta`
      · deshecha: `fn_diferir_alta`, `fn_programar_sin_protocolo`, `fn_iniciar_protocolo`
      · concluido: `fn_manejo_conjunto`
      · cierre: `fn_sale_de_unidad` (ya cerró); `fn_regreso_a_unidad` (se reabrió o hay otra salida abierta)
      · la serie ya no está como la dejó: `fn_serie_cambiar`
      · cancelado: `fn_pedir_revaloracion`
    - `fn_crear_pendiente` contesta con el pendiente que sí creó aunque otra persona ya lo resolvió. Me parece correcto así.
    
    Mismo patrón, solo leído; compruébalas: `fn_contestar_interconsulta`, `fn_valoracion_no_apta`, `fn_decidir_no_candidato`, `fn_decidir_no_se_pudo`, `fn_detener_programar`, `fn_liberar_cama_fuera`, `fn_regresa_ortopedia`, `fn_programar_con_labs_alterados`, `fn_ya_en_condiciones`, `fn_concluir_manejo_conjunto`, `fn_actualizar_agregado`.
    Sin revisar: laboratorios, ingreso, impresos, adjuntos y los guardados sin clave.
    Con `repetido_ya_no` el choque sale sin quién ni cuándo; si la pantalla debe decirlo, hay que armarlo en la función. La prueba SQL 1345 exige hoy lo contrario y cambia con ellas. No contestes salvo que algo no cuadre.


## Segunda entrega (26-dic, 16:45 UTC)
Base, pedido 60: la pieza común para guardados repetidos está en el PR 290 (migración 1367, rama base/repetir-ensena-el-choque). Lo tuyo se construye sobre ella cuando se una.
    Un dato: app.revisar_repetido(tabla, registro, ahora, nuevo, columnas). Una lista: app.lista_sigue(visto, ahora, nueva). Algo que se canceló, retiró o deshizo: app.repetido_ya_no(ya_no, por, en); en la pantalla, quienLoCambio(error) dice quién y cuándo.
    
    Ejemplo probado con app.fn_dar_de_alta, justo antes de contestar «repetido»:
      perform app.repetido_ya_no(
        a.cancelada_en is not null
          or a.fecha <> app.alta_fecha_pedida(app.fecha_local(a.iniciada_en, v_zona), p_dias, p_fecha),
        coalesce(a.cancelada_por, a.fecha_cambiada_por), coalesce(a.cancelada_en, a.fecha_cambiada_en));
      return app.alta_iniciada_json(a, e, v_hoy) || jsonb_build_object('repetido', true);
    La fecha pedida se calcula con el día en que se inició: «hoy», repetido pasada la medianoche, sigue siendo ese día.
    
    Donde la tabla no guarda quién, por ejemplo un laboratorio:
      perform app.revisar_repetido('public.laboratorios', l.id, jsonb_build_object('anulado', l.anulado_en is not null),
        '{"anulado": false}', '{"anulado": ["anulado_en"]}');
    
    Con el ejemplo del alta pasan tus pruebas del alta. Con laboratorios también lo probé, y de adjuntos solo la comparación. Ingreso e impresos no los probé: revísalos en tu PR.


export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "app": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "abre_el_relevo_siguiente":
{ Args: { "p_dia": string,"p_servicio": string }; Returns: string
                           },
"abreviatura_libre":
{ Args: { "p_nombre": string,"p_unidad": string }; Returns: string
                           },
"accesos_del_servicio":
{ Args: Record<PropertyKey, never>; Returns: {
              "codigo_tipo": string,"codigo_vence_en": string,"codigo_vencio_en": string,"envio_canal": string,"envio_en": string,"envio_estado": string,"equipos": number,"estado": string,"falta_foto": boolean,"fin_acceso": string,"grupo": string,"nombre": string,"personal_id": string,"telefono_tapado": string,"tiene_pin": boolean,"tiene_telefono": boolean,"ultimo_ingreso": string
            }[]
                           },
"acomodo_excel_material":
{ Args: { "p_empresa": string }; Returns: Json
                           },
"acta_colegiada":
{ Args: { "p_accion"?: string,"p_acta": string }; Returns: Json
                           },
"actas_colegiada":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"actualizacion_repetida":
{ Args: { "p_clave": string,"p_en_condiciones": boolean,"p_estancia": string,"p_motivo": string,"p_nota": string,"p_origen": string,"p_valor": Database["public"]['Enums']["valor_actualizacion"] }; Returns: Database["public"]['Tables']["pendiente_actualizaciones"]['Row']
                          SetofOptions: {
        from: "*"
        to: "pendiente_actualizaciones"
        isOneToOne: true
        isSetofReturn: false
      } },
"adjunto_json":
{ Args: { "a": Omit<Database["public"]['Tables']["archivos"]['Row'], Database["public"]['Tables']["archivos"]['ComputedFields']>,"j": Omit<Database["public"]['Tables']["adjuntos"]['Row'], Database["public"]['Tables']["adjuntos"]['ComputedFields']> }; Returns: Json
                           },
"adjuntos_de_estancia":
{ Args: { "p_estancia": string }; Returns: Json
                           },
"adjuntos_de_paciente":
{ Args: { "p_paciente": string }; Returns: Json
                           },
"adjuntos_ocupacion":
{ Args: { "p_estancia": string }; Returns: {
              "archivos": number,"bytes": number
            }[]
                           },
"agenda_ausencia_datos":
{ Args: { "a": Omit<Database["public"]['Tables']["ausentismos"]['Row'], Database["public"]['Tables']["ausentismos"]['ComputedFields']> }; Returns: Json
                           },
"agenda_del_servicio":
{ Args: { "p_desde": string,"p_hasta": string }; Returns: Json
                           },
"agenda_entraron_despues":
{ Args: { "p_dia": string,"p_guardia": Json,"p_servicio": string }; Returns: Json
                           },
"agenda_evento_datos":
{ Args: { "e": Omit<Database["public"]['Tables']["eventos_servicio"]['Row'], Database["public"]['Tables']["eventos_servicio"]['ComputedFields']> }; Returns: Json
                           },
"agenda_evento_sin_dia":
{ Args: { "e": Omit<Database["public"]['Tables']["eventos_servicio"]['Row'], Database["public"]['Tables']["eventos_servicio"]['ComputedFields']>,"p_dia": string,"p_visto": Json }; Returns: undefined
                           },
"agenda_exigir_datos":
{ Args: { "p_datos": Json,"p_todos": boolean,"p_validos": (string)[] }; Returns: undefined
                           },
"agenda_guardia":
{ Args: { "p_dia": string,"p_jefe": boolean,"p_reglas": Json,"p_servicio": string }; Returns: Json
                           },
"agenda_poner_suplente_guardia":
{ Args: { "j": Omit<Database["public"]['Tables']["personal"]['Row'], Database["public"]['Tables']["personal"]['ComputedFields']>,"p_dia": string,"p_repetido": boolean,"p_residente": string,"p_visto": Json }; Returns: undefined
                           },
"agenda_revisar_quitar":
{ Args: { "p_ahora": Json,"p_columnas"?: Json,"p_registro": string,"p_tabla": string,"p_visto": Json }; Returns: undefined
                           },
"agenda_soltar_suplentes":
{ Args: { "j": Omit<Database["public"]['Tables']["personal"]['Row'], Database["public"]['Tables']["personal"]['ComputedFields']>,"p_desde": string,"p_hasta": string }; Returns: undefined
                           },
"agenda_visto_de_guardia":
{ Args: { "p_dia": string,"p_servicio": string,"p_visto": Json }; Returns: Json
                           },
"agregado_anio":
{ Args: { "t": string }; Returns: number
                           },
"agregado_sexo":
{ Args: { "t": string }; Returns: Database["public"]['Enums']["sexo_paciente"]
                           },
"agregado_valido":
{ Args: { "t": string }; Returns: boolean
                           },
"agregar_tipos_evento_acceso":
{ Args: { "p_tipos": (string)[] }; Returns: undefined
                           },
"al_corriente":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']> }; Returns: boolean
                           },
"almacenamiento_censos":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"alta_aplicar_fecha":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']>,"p_fecha": string,"p_hoy": string,"p_zona": string }; Returns: Database["public"]['Tables']["estancias"]['Row']
                          SetofOptions: {
        from: "*"
        to: "estancias"
        isOneToOne: true
        isSetofReturn: false
      } },
"alta_bloqueos":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']> }; Returns: Json
                           },
"alta_demorada_desde":
{ Args: { "p_ahora": string,"p_desde": string,"p_estado": Database["public"]['Enums']["estado_estancia"],"p_horas": number,"p_prealta_hasta": string }; Returns: string
                           },
"alta_fecha_pedida":
{ Args: { "p_dias": number,"p_fecha": string,"p_hoy": string }; Returns: string
                           },
"alta_iniciada_json":
{ Args: { "a": Omit<Database["public"]['Tables']["altas_iniciadas"]['Row'], Database["public"]['Tables']["altas_iniciadas"]['ComputedFields']>,"e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']>,"p_hoy": string }; Returns: Json
                           },
"alta_tomar":
{ Args: { "p_alta": string }; Returns: Database["public"]['Tables']["altas_iniciadas"]['Row']
                          SetofOptions: {
        from: "*"
        to: "altas_iniciadas"
        isOneToOne: true
        isSetofReturn: false
      } },
"altas_iniciadas_vigentes":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"ambito":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"anfitrion_de":
{ Args: { "p_unidad": string }; Returns: string
                           },
"anfitrion_quirofano":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"anotar":
{ Args: { "p_alcance"?: string,"p_clase": string,"p_dia"?: string,"p_empresa"?: string,"p_servicio": string,"p_sujeto": string,"p_unidad": string }; Returns: undefined
                           },
"anotar_en_quirofano":
{ Args: { "p_estancias": (string)[] }; Returns: undefined
                           },
"anotar_lo_de_la_cirugia":
{ Args: { "p_cirugias": (string)[] }; Returns: undefined
                           },
"anotar_pedidos":
{ Args: { "p_solicitudes": (string)[] }; Returns: undefined
                           },
"anotar_pedidos_una_vez":
{ Args: { "p_servicio": string,"p_solicitudes": (string)[] }; Returns: undefined
                           },
"anotar_su_cuenta":
{ Args: { "p_persona": string,"p_servicio": string,"p_unidad": string }; Returns: undefined
                           },
"antecedente_abierto":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']>,"p_pregunta": string }; Returns: string
                           },
"antecedente_anotado":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']>,"p_pregunta": string }; Returns: Json
                           },
"antecedente_en_bitacora":
{ Args: { "p_lado": Json,"p_pregunta": string }; Returns: (string)[]
                           },
"antecedente_en_palabras":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']>,"p_pregunta": string }; Returns: string
                           },
"antecedente_escribir":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']>,"p_contestada"?: boolean,"p_lista": (string)[],"p_pregunta": string }; Returns: string
                           },
"antecedente_nacido_tocado":
{ Args: { "p": Omit<Database["public"]['Tables']["pendientes"]['Row'], Database["public"]['Tables']["pendientes"]['ComputedFields']> }; Returns: boolean
                           },
"antecedente_notas_sin_respuesta":
{ Args: { "p_servicio": string }; Returns: number
                           },
"antecedente_paciente":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']> }; Returns: Database["public"]['Tables']["pacientes"]['Row']
                          SetofOptions: {
        from: "estancias"
        to: "pacientes"
        isOneToOne: true
        isSetofReturn: false
      } },
"antecedente_preguntar":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']>,"p_pregunta": string }; Returns: string
                           },
"antecedente_respuesta":
{ Args: { "p_respuesta": (string)[] }; Returns: (string)[]
                           },
"antecedente_servicio":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']>,"p_pregunta": string }; Returns: string
                           },
"antecedente_sin_contestar":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']>,"p_pregunta": string }; Returns: string
                           },
"antecedente_tocado":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']>,"p_antes": (string)[],"p_desde": number,"p_pregunta": string,"p_quedo": (string)[] }; Returns: boolean
                           },
"antecedente_tomar":
{ Args: { "p_estancia": string,"p_pregunta": string }; Returns: Database["public"]['Tables']["estancias"]['Row']
                          SetofOptions: {
        from: "*"
        to: "estancias"
        isOneToOne: true
        isSetofReturn: false
      } },
"antecedente_ultimo_cambio":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']>,"p_desde"?: number,"p_pregunta": string }; Returns: number
                           },
"antecedente_volver_a_pedir":
{ Args: { "p_estancia": string }; Returns: undefined
                           },
"antecedentes_sin_contestar":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"apartar_guardias":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"apartar_internamiento":
{ Args: { "p_id": string,"p_servicio": string,"p_tipo": string,"p_unidad": string }; Returns: undefined
                           },
"apuntar_camas_por_aclarar":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"archivos_de_solicitud_externa":
{ Args: { "p_solicitud": string }; Returns: {
              "anterior": boolean,"anulado": boolean,"archivo_id": string,"bytes": number,"fecha": string,"mime": string,"punto": string,"subido_en": string
            }[]
                           },
"asegurar_pendientes_regla":
{ Args: { "al_ingresar": boolean,"e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']> }; Returns: number
                           },
"asignaciones_de_pendientes":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"asignar_medico_rol":
{ Args: { "fecha": string,"p_estancia": string,"servicio": string }; Returns: string
                           },
"atencion_apagada":
{ Args: { "p_servicio": string }; Returns: boolean
                           },
"atencion_cabe":
{ Args: { "p_clave": string,"p_intervalo": string,"p_maximo": number }; Returns: boolean
                           },
"atencion_cabe_hoy":
{ Args: { "p": Omit<Database["public"]['Tables']["atencion_personas"]['Row'], Database["public"]['Tables']["atencion_personas"]['ComputedFields']>,"p_ip": string,"p_que": string }; Returns: boolean
                           },
"atencion_calla_su_cirugia":
{ Args: { "p": Omit<Database["public"]['Tables']["atencion_personas"]['Row'], Database["public"]['Tables']["atencion_personas"]['ComputedFields']> }; Returns: boolean
                           },
"atencion_cambio_de_medico":
{ Args: { "p_canal": string,"p_hash": string,"p_motivo": string,"p_persona": string,"p_queja": string,"p_version": number }; Returns: Json
                           },
"atencion_canal":
{ Args: { "p_canal": string,"p_ip": string }; Returns: Json
                           },
"atencion_canal_de_la_tele":
{ Args: { "p_hash"?: string,"p_id"?: string,"p_tele": string,"p_version": number }; Returns: Json
                           },
"atencion_caso_json":
{ Args: { "c": Omit<Database["public"]['Tables']["atencion_casos"]['Row'], Database["public"]['Tables']["atencion_casos"]['ComputedFields']> }; Returns: Json
                           },
"atencion_cirugia_de":
{ Args: { "p": Omit<Database["public"]['Tables']["atencion_personas"]['Row'], Database["public"]['Tables']["atencion_personas"]['ComputedFields']>,"p_cirugia"?: string }; Returns: Json
                           },
"atencion_comprobante":
{ Args: { "p_a": string,"p_canal": string,"p_de": string,"p_detalle": string,"p_empresa": string,"p_hash": string,"p_id": string,"p_medico": string,"p_persona": string,"p_tipo": string,"p_version": number }; Returns: Json
                           },
"atencion_conocido":
{ Args: { "p_nombre": string,"p_nss": string,"p_servicio": string,"p_unidad": string }; Returns: boolean
                           },
"atencion_contacto":
{ Args: { "p_canal": string,"p_correo": string,"p_persona": string,"p_telefono": string }; Returns: Json
                           },
"atencion_decir_piso":
{ Args: { "p": Omit<Database["public"]['Tables']["atencion_personas"]['Row'], Database["public"]['Tables']["atencion_personas"]['ComputedFields']> }; Returns: Json
                           },
"atencion_defuncion":
{ Args: { "p_pacientes": (string)[],"p_unidad": string }; Returns: boolean
                           },
"atencion_del_dia":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"atencion_dice_su_cirugia":
{ Args: { "p": Omit<Database["public"]['Tables']["atencion_personas"]['Row'], Database["public"]['Tables']["atencion_personas"]['ComputedFields']>,"p_piso": Json }; Returns: boolean
                           },
"atencion_dicho_al_suspendido":
{ Args: { "c": Omit<Database["public"]['Tables']["cirugias"]['Row'], Database["public"]['Tables']["cirugias"]['ComputedFields']>,"p_persona": string }; Returns: string
                           },
"atencion_documento":
{ Args: { "p_hash": string,"p_ip": string }; Returns: Json
                           },
"atencion_en_piso":
{ Args: { "p": Omit<Database["public"]['Tables']["atencion_personas"]['Row'], Database["public"]['Tables']["atencion_personas"]['ComputedFields']> }; Returns: Json
                           },
"atencion_enlace_de":
{ Args: { "p_canal": string }; Returns: unknown
                          SetofOptions: {
        from: "*"
        to: "atencion_enlaces"
        isOneToOne: true
        isSetofReturn: false
      } },
"atencion_entrar":
{ Args: { "p_aparato"?: string,"p_canal": string,"p_curp": string,"p_ip": string,"p_nombre": string,"p_nss": string }; Returns: Json
                           },
"atencion_escribir":
{ Args: { "p_canal": string,"p_con_turno": boolean,"p_ip"?: string,"p_motivo": Database["public"]['Enums']["motivo_turno"],"p_persona": string,"p_texto": string }; Returns: Json
                           },
"atencion_fallecio":
{ Args: { "p": Omit<Database["public"]['Tables']["atencion_personas"]['Row'], Database["public"]['Tables']["atencion_personas"]['ComputedFields']> }; Returns: boolean
                           },
"atencion_grupo_de":
{ Args: { "p_clave": string }; Returns: string
                           },
"atencion_hoja":
{ Args: { "p_hash": string,"p_servicio": string }; Returns: Json
                           },
"atencion_identidad":
{ Args: { "p_servicio": string }; Returns: Json
                           },
"atencion_inicio":
{ Args: { "p_canal": string,"p_persona": string }; Returns: Json
                           },
"atencion_las_mismas":
{ Args: { "p": Omit<Database["public"]['Tables']["atencion_personas"]['Row'], Database["public"]['Tables']["atencion_personas"]['ComputedFields']> }; Returns: string[]
                           },
"atencion_lleno":
{ Args: { "p_clave": string,"p_intervalo": string,"p_maximo": number }; Returns: boolean
                           },
"atencion_motivos":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']>,"p_motivos": Json,"p_programada": boolean }; Returns: Json
                           },
"atencion_pacientes_de":
{ Args: { "p": Omit<Database["public"]['Tables']["atencion_personas"]['Row'], Database["public"]['Tables']["atencion_personas"]['ComputedFields']> }; Returns: string[]
                           },
"atencion_persona_de":
{ Args: { "p_canal": string,"p_persona": string }; Returns: Database["public"]['Tables']["atencion_personas"]['Row']
                          SetofOptions: {
        from: "*"
        to: "atencion_personas"
        isOneToOne: true
        isSetofReturn: false
      } },
"atencion_personas_suspendidas":
{ Args: { "c": Omit<Database["public"]['Tables']["cirugias"]['Row'], Database["public"]['Tables']["cirugias"]['ComputedFields']> }; Returns: Database["public"]['Tables']["atencion_personas"]['Row'][]
                          SetofOptions: {
        from: "cirugias"
        to: "atencion_personas"
        isOneToOne: false
        isSetofReturn: true
      } },
"atencion_pidio_hoy":
{ Args: { "p": Omit<Database["public"]['Tables']["atencion_personas"]['Row'], Database["public"]['Tables']["atencion_personas"]['ComputedFields']> }; Returns: boolean
                           },
"atencion_queja":
{ Args: { "p_canal": string,"p_dia": string,"p_ip"?: string,"p_medico": string,"p_persona": string,"p_texto": string }; Returns: Json
                           },
"atencion_quejas_del_mes":
{ Args: { "p_mes"?: string }; Returns: Json
                           },
"atencion_quiere_fecha":
{ Args: { "p_canal": string,"p_persona": string }; Returns: Json
                           },
"atencion_sin_turno":
{ Args: { "p": Omit<Database["public"]['Tables']["atencion_personas"]['Row'], Database["public"]['Tables']["atencion_personas"]['ComputedFields']> }; Returns: boolean
                           },
"atencion_su_queja":
{ Args: { "p_canal": string,"p_persona": string,"p_queja": string }; Returns: Json
                           },
"atencion_suspendidas":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"atencion_tomar_turno":
{ Args: { "p": Omit<Database["public"]['Tables']["atencion_personas"]['Row'], Database["public"]['Tables']["atencion_personas"]['ComputedFields']>,"p_motivo": Database["public"]['Enums']["motivo_turno"] }; Returns: Database["public"]['Tables']["turnos"]['Row']
                          SetofOptions: {
        from: "*"
        to: "turnos"
        isOneToOne: true
        isSetofReturn: false
      } },
"atencion_tratante":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']> }; Returns: string
                           },
"atencion_turno_incapacidad":
{ Args: { "p_canal": string,"p_opcion": string,"p_persona": string }; Returns: Json
                           },
"atencion_turno_para":
{ Args: { "p_motivo": Database["public"]['Enums']["motivo_turno"],"p_persona": string,"t": Omit<Database["public"]['Tables']["turnos"]['Row'], Database["public"]['Tables']["turnos"]['ComputedFields']> }; Returns: string
                           },
"atencion_turno_piso":
{ Args: { "p_canal": string,"p_persona": string }; Returns: Json
                           },
"atencion_turno_queja":
{ Args: { "p_canal": string,"p_persona": string,"p_queja": string }; Returns: Json
                           },
"atencion_valoraciones":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']>,"p_motivos": Json }; Returns: Json
                           },
"atencion_vio_fecha":
{ Args: { "p_canal": string,"p_persona": string }; Returns: Json
                           },
"ausencia_antes_de":
{ Args: { "p_ahora": string,"p_ausencia": string,"p_cambio": number,"p_campo": string,"p_servicio": string }; Returns: string
                           },
"ausentes":
{ Args: { "p_desde": string,"p_hasta": string }; Returns: {
              "desde": string,"hasta": string,"motivo": string,"nombre": string,"personal_id": string,"tipo_personal": string
            }[]
                           },
"autor_choque":
{ Args: { "p_ahora": Json,"p_autor": Omit<Database["public"]['Tables']["personal"]['Row'], Database["public"]['Tables']["personal"]['ComputedFields']>,"p_datos": (string)[],"p_donde": Json,"p_mostrar": Json,"p_registro": string }; Returns: undefined
                           },
"autor_del_cambio":
{ Args: { "p_cuenta": string,"p_en": string,"p_persona": string,"p_servicio": string,"p_unidad": string }; Returns: {
              "nombre": string,"propio": boolean
            }[]
                           },
"autor_listo":
{ Args: { "p_autor": Omit<Database["public"]['Tables']["personal"]['Row'], Database["public"]['Tables']["personal"]['ComputedFields']>,"p_clave": string,"p_resultado": Json }; Returns: undefined
                           },
"autor_quien":
{ Args: { "p_autor": Omit<Database["public"]['Tables']["personal"]['Row'], Database["public"]['Tables']["personal"]['ComputedFields']>,"p_personal": string }; Returns: Json
                           },
"autor_repetido":
{ Args: { "p_autor": Omit<Database["public"]['Tables']["personal"]['Row'], Database["public"]['Tables']["personal"]['ComputedFields']>,"p_clave": string,"p_datos": Json,"p_operacion": string }; Returns: Json
                           },
"autor_revisar":
{ Args: { "p_ahora": Json,"p_autor": Omit<Database["public"]['Tables']["personal"]['Row'], Database["public"]['Tables']["personal"]['ComputedFields']>,"p_donde": Json,"p_mostrar"?: Json,"p_nuevo": Json,"p_registro": string,"p_visto": Json }; Returns: string
                           },
"autor_revisar_repetido":
{ Args: { "p_ahora": Json,"p_autor": Omit<Database["public"]['Tables']["personal"]['Row'], Database["public"]['Tables']["personal"]['ComputedFields']>,"p_donde": Json,"p_mostrar"?: Json,"p_nuevo": Json,"p_registro": string }; Returns: undefined
                           },
"autor_ultimo_cambio":
{ Args: { "p_autor": Omit<Database["public"]['Tables']["personal"]['Row'], Database["public"]['Tables']["personal"]['ComputedFields']>,"p_columnas": (string)[],"p_registro": string,"p_tabla": string }; Returns: Json
                           },
"autoriza_de_formato":
{ Args: { "p_servicio": string }; Returns: Json
                           },
"autoriza_de_hoja":
{ Args: { "p_hoja": string,"p_servicio": string }; Returns: Json
                           },
"avanzar_prealtas":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"avanzar_prealtas_del_servicio":
{ Args: { "p_servicio": string }; Returns: number
                           },
"avisar_egreso":
{ Args: { "p_estancia": string }; Returns: undefined
                           },
"avisar_egreso_regresado":
{ Args: { "p_en": string,"p_estancia": string,"p_por": string }; Returns: undefined
                           },
"avisar_solicitudes":
{ Args: { "p_cambiadas": Json }; Returns: undefined
                           },
"avisar_ya_egresado":
{ Args: { "p_estancia": string }; Returns: undefined
                           },
"aviso_se_queda":
{ Args: { "p": Omit<Database["public"]['Tables']["programaciones_quirofano"]['Row'], Database["public"]['Tables']["programaciones_quirofano"]['ComputedFields']>,"p_codigos"?: Json,"p_duracion_min": number }; Returns: Json
                           },
"avisos_de":
{ Args: { "cfg": Json,"labs": Json,"p_vpa": Json,"p_vpo": Json }; Returns: Json
                           },
"avisos_de_la_colegiada":
{ Args: Record<PropertyKey, never>; Returns: {
              "creado_en": string,"cuerpo": string,"id": string,"leida_en": string,"recurso_id": string,"recurso_tipo": string,"severidad": string,"tipo": string,"titulo": string
            }[]
                           },
"avisos_del_proveedor":
{ Args: Record<PropertyKey, never>; Returns: {
              "creado_en": string,"cuerpo": string,"id": string,"leida_en": string,"recurso_id": string,"recurso_tipo": string,"severidad": string,"tipo": string,"titulo": string
            }[]
                           },
"avisos_programacion":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']> }; Returns: Json
                           },
"baja_regresa_pendientes":
{ Args: { "p_cambio": number,"p_persona": string }; Returns: undefined
                           },
"banderas_labs":
{ Args: { "b": Json,"parte"?: string }; Returns: Json
                           },
"bateria_resultado_con":
{ Args: { "b": Omit<Database["public"]['Tables']["baterias_laboratorio"]['Row'], Database["public"]['Tables']["baterias_laboratorio"]['ComputedFields']>,"p_cfg": Json }; Returns: Json
                           },
"bateria_resultado_json":
{ Args: { "b": Omit<Database["public"]['Tables']["baterias_laboratorio"]['Row'], Database["public"]['Tables']["baterias_laboratorio"]['ComputedFields']> }; Returns: Json
                           },
"bateria_sirve_a":
{ Args: { "b": Omit<Database["public"]['Tables']["baterias_laboratorio"]['Row'], Database["public"]['Tables']["baterias_laboratorio"]['ComputedFields']>,"t": Database["public"]['Enums']["tipo_pendiente"] }; Returns: boolean
                           },
"bateria_tiene_valores":
{ Args: { "p_bateria": string }; Returns: boolean
                           },
"baterias_de":
{ Args: { "p_estancia": string }; Returns: Json
                           },
"bucket_de_tipo_archivo":
{ Args: { "t": Database["public"]['Enums']["tipo_archivo"] }; Returns: string
                           },
"buscar_cie9":
{ Args: { "limite"?: number,"texto": string }; Returns: {
              "codigo": string,"del_servicio": boolean,"descripcion": string,"procedimiento_id": string,"relevancia": number
            }[]
                           },
"buscar_claves_material":
{ Args: { "p_categoria"?: string,"p_limite"?: number,"p_texto": string }; Returns: {
              "categoria": string,"clave": string,"descripcion": string,"excluida": boolean,"nombre_corto": string,"oculta": boolean,"otros_nombres": (string)[],"por_revisar": boolean,"region": string,"relevancia": number,"seccion": string,"tipo": string
            }[]
                           },
"buscar_diagnosticos":
{ Args: { "limite"?: number,"texto": string }; Returns: {
              "cie10": string,"descripcion": string,"region_anatomica": Database["public"]['Enums']["region_anatomica"],"relevancia": number
            }[]
                           },
"buscar_diagnosticos_ingreso":
{ Args: { "limite"?: number,"texto": string }; Returns: {
              "admite_lado": boolean,"cie10": string,"descripcion": string,"mayor": boolean
            }[]
                           },
"buscar_diagnosticos_orden":
{ Args: { "limite": number,"p_servicio": string,"texto": string }; Returns: {
              "cie10": string,"descripcion": string,"region_anatomica": Database["public"]['Enums']["region_anatomica"],"relevancia": number
            }[]
                           },
"buscar_en_piso":
{ Args: { "p_texto": string }; Returns: {
              "detalle": string,"grupo": string,"nombre": string,"ref": string
            }[]
                           },
"buscar_personas":
{ Args: { "p_equipo": string,"p_hospital": string,"p_texto": string }; Returns: {
              "detalle": string,"grupo": string,"nombre": string,"ref": string
            }[]
                           },
"buscar_procedimientos":
{ Args: { "limite"?: number,"servicio": string,"texto": string }; Returns: {
              "cie9mc": string,"complejidad": Database["public"]['Enums']["complejidad_procedimiento"],"duracion_estimada_min": number,"id": string,"nombre": string,"region_anatomica": Database["public"]['Enums']["region_anatomica"],"relevancia": number
            }[]
                           },
"bytes_de_censo":
{ Args: { "c": Omit<Database["public"]['Tables']["censos_diarios"]['Row'], Database["public"]['Tables']["censos_diarios"]['ComputedFields']> }; Returns: number
                           },
"cadena_de_estudio":
{ Args: { "p": Omit<Database["public"]['Tables']["pendientes"]['Row'], Database["public"]['Tables']["pendientes"]['ComputedFields']> }; Returns: (string)[]
                           },
"caducidad_enlace":
{ Args: { "servicio": string }; Returns: string
                           },
"calendario_guardias":
{ Args: { "desde": string,"hasta": string }; Returns: Json
                           },
"cama_censable":
{ Args: { "cama": string,"servicio": string }; Returns: boolean
                           },
"cama_como_dato":
{ Args: { "p_ajena": boolean,"p_cama": string }; Returns: Json
                           },
"cama_del_servicio":
{ Args: { "p_cama": string,"p_servicio": string }; Returns: boolean
                           },
"cama_por_aclarar":
{ Args: { "p_cama": string,"p_estancia": string,"p_servicio": string }; Returns: boolean
                           },
"cama_repetida":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']>,"p_ajena": boolean,"p_cama": string }; Returns: undefined
                           },
"cama_ultimo_cambio":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']> }; Returns: number
                           },
"camas_apartadas":
{ Args: { "servicio": string }; Returns: Json
                           },
"camas_censables_servicio":
{ Args: { "servicio": string }; Returns: {
              "camas": number,"fuente": string
            }[]
                           },
"camas_libres":
{ Args: { "servicio": string }; Returns: Json
                           },
"cambiar_epoca_del_registro":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"cambio_de_activo":
{ Args: { "p_persona": string }; Returns: number
                           },
"cambio_tras_la_baja":
{ Args: { "b": unknown,"p_pendiente": string }; Returns: boolean
                           },
"cambios_de_la_sesion":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"cambios_de_reparto_material":
{ Args: { "p_antes": Json,"p_despues": Json }; Returns: {
              "claves": (string)[],"empresa_anterior": string,"empresa_nueva": string,"vigente_desde": string,"vigente_hasta": string
            }[]
                           },
"cambios_del_servicio":
{ Args: { "desde"?: string,"hasta"?: string,"limite"?: number }; Returns: {
              "ambito": string,"antes": Json,"campos": (string)[],"despues": Json,"id": number,"ip": unknown,"navegador": string,"ocurrido_en": string,"operacion": string,"personal_declarado_id": string,"personal_nombre": string,"registro_id": string,"sesion_id": string,"tabla": string
            }[]
                           },
"cambios_desde":
{ Args: { "p_cursor"?: string }; Returns: Json
                           },
"cambios_proveedor_material":
{ Args: { "p_contrato"?: string }; Returns: {
              "anterior": string,"claves": Json,"creado_en": string,"empresa_anterior": string,"empresa_nueva": string,"motivo": string,"nueva": string,"quien": string,"vigente_desde": string,"vigente_hasta": string
            }[]
                           },
"cambios_tras_publicar":
{ Args: { "p_actual": Json,"p_desde": string,"p_publicado": Json,"p_servicio": string }; Returns: Json
                           },
"canal_de_cambios":
{ Args: { "p_alcance": string,"p_empresa": string,"p_persona": string,"p_servicio": string,"p_unidad": string }; Returns: string
                           },
"candado_publicar":
{ Args: { "p_fecha": string,"p_servicio": string }; Returns: number
                           },
"candidatos_a_moderador":
{ Args: { "p_texto": string }; Returns: {
              "grupo": string,"nombre": string,"personal_id": string,"servicio_id": string,"servicio_nombre": string,"tiene_cuenta": boolean
            }[]
                           },
"canjear_boleto":
{ Args: { "p_boleto": string,"p_equipo": string,"p_recordar": boolean,"p_usuario": string }; Returns: Database["public"]['Tables']["sesiones_dispositivo"]['Row']
                          SetofOptions: {
        from: "*"
        to: "sesiones_dispositivo"
        isOneToOne: true
        isSetofReturn: false
      } },
"canjear_codigo":
{ Args: { "p_equipo": string,"p_hospital": string,"p_huella": string,"p_ip": unknown,"p_navegador": string,"p_persona": string }; Returns: Record<string, unknown>
                           },
"canjear_enlace":
{ Args: { "ip": unknown,"navegador": string,"reemplaza"?: string,"token": string,"usuario": string }; Returns: Database["public"]['Tables']["sesiones_dispositivo"]['Row']
                          SetofOptions: {
        from: "*"
        to: "sesiones_dispositivo"
        isOneToOne: true
        isSetofReturn: false
      } },
"carga_excel_cambio":
{ Args: { "p_antes": Json,"p_despues": Json }; Returns: boolean
                           },
"carga_excel_material":
{ Args: { "p_id": string }; Returns: {
              "archivo": string,"cambio": boolean,"claves": number,"contrato_id": string,"creado_en": string,"discrepancias": number,"empresa_id": string,"estado": string,"fuera": number,"grupos": number,"id": string,"quien": string,"renglones": number,"sistemas": Json,"version": number
            }[]
                           },
"carga_por_medico":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"cargadores_de_tipo_archivo":
{ Args: { "t": Database["public"]['Enums']["tipo_archivo"] }; Returns: (string)[]
                           },
"cargas_excel_material":
{ Args: { "p_empresa": string }; Returns: {
              "archivo": string,"cambio": boolean,"claves": number,"contrato_id": string,"creado_en": string,"decisiones": Json,"discrepancias": number,"estado": string,"fuera": number,"grupos": number,"id": string,"quien": string,"version": number
            }[]
                           },
"cargo_colegiada":
{ Args: { "p": string,"p_quien": string }; Returns: string
                           },
"casillas_visto":
{ Args: { "p_casillas": (string)[] }; Returns: Json
                           },
"catalogo_material":
{ Args: { "p_servicio": string }; Returns: Database["public"]['Tables']["claves_material_nacional"]['Row'][]
                          SetofOptions: {
        from: "*"
        to: "claves_material_nacional"
        isOneToOne: false
        isSetofReturn: true
      } },
"categorias_claves_material":
{ Args: Record<PropertyKey, never>; Returns: {
              "categoria": string,"claves": number,"orden": number
            }[]
                           },
"causa_con_grupo":
{ Args: { "p_causa": string }; Returns: string
                           },
"causa_grupo":
{ Args: { "p_causa": string }; Returns: string
                           },
"causa_inherente":
{ Args: { "p_causa": string }; Returns: boolean
                           },
"causa_texto":
{ Args: { "p_causa": string }; Returns: string
                           },
"causas_de":
{ Args: { "p_tipo": string }; Returns: (string)[]
                           },
"causas_de_egreso":
{ Args: Record<PropertyKey, never>; Returns: {
              "clave": string,"texto": string
            }[]
                           },
"causas_oficiales":
{ Args: Record<PropertyKey, never>; Returns: {
              "clave": string,"grupo": string,"orden": number,"texto": string,"tipo": string
            }[]
                           },
"censo_actualizar_hb":
{ Args: { "estancia": string }; Returns: undefined
                           },
"censo_adjuntos_conteo":
{ Args: { "estancia": string }; Returns: Json
                           },
"censo_apartar":
{ Args: { "p_estancia": string,"p_version"?: number }; Returns: Database["public"]['Tables']["estancias"]['Row']
                          SetofOptions: {
        from: "*"
        to: "estancias"
        isOneToOne: true
        isSetofReturn: false
      } },
"censo_capturar_ampliados":
{ Args: { "b": Omit<Database["public"]['Tables']["baterias_laboratorio"]['Row'], Database["public"]['Tables']["baterias_laboratorio"]['ComputedFields']>,"e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']>,"f": Json }; Returns: string
                           },
"censo_capturar_fijos":
{ Args: { "b": Omit<Database["public"]['Tables']["baterias_laboratorio"]['Row'], Database["public"]['Tables']["baterias_laboratorio"]['ComputedFields']>,"e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']>,"p_clave": string,"p_glucosa": number,"p_hb": number,"p_hb_pendiente"?: string,"p_plaquetas": number,"p_tp_seg": number,"p_tsh": number }; Returns: Json
                           },
"censo_cerrar_pendientes":
{ Args: { "estado": Database["public"]['Enums']["estado_pendiente"],"estancia": string,"nota": string,"tipos": (Database["public"]['Enums']["tipo_pendiente"])[] }; Returns: number
                           },
"censo_contexto_de_toma":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']>,"p_cirugia": string,"p_contexto": Database["public"]['Enums']["contexto_laboratorio"],"p_tomado_en": string }; Returns: Record<string, unknown>
                           },
"censo_del_dia":
{ Args: { "p_estancias"?: (string)[] }; Returns: Json
                           },
"censo_fila":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']> }; Returns: Json
                           },
"censo_filas":
{ Args: { "p_estancias"?: (string)[] }; Returns: {
              "estancia_id": string,"fila": Json
            }[]
                           },
"censo_labs_personalizados":
{ Args: { "estancia": string }; Returns: Json
                           },
"censo_labs_vigentes":
{ Args: { "estancia": string }; Returns: Json
                           },
"censo_nueva_bateria":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']>,"p_cirugia": string,"p_clave": string,"p_con_hora": boolean,"p_contexto": Database["public"]['Enums']["contexto_laboratorio"],"p_tomado_en": string }; Returns: Database["public"]['Tables']["baterias_laboratorio"]['Row']
                          SetofOptions: {
        from: "*"
        to: "baterias_laboratorio"
        isOneToOne: true
        isSetofReturn: false
      } },
"censo_reglas":
{ Args: { "p_estancias": (string)[] }; Returns: {
              "cfg": Json,"estancia_id": string,"hay_programar": boolean,"juicio": Json,"labs": Json,"prot": Json,"sem": Json,"urgencia": Json,"vig": Json,"vpa": Json,"vpo": Json
            }[]
                           },
"censo_tomar_estancia":
{ Args: { "estancia": string,"version_leida"?: number }; Returns: Database["public"]['Tables']["estancias"]['Row']
                          SetofOptions: {
        from: "*"
        to: "estancias"
        isOneToOne: true
        isSetofReturn: false
      } },
"censo_validar_toma":
{ Args: { "p_ingreso": string,"p_tomado_en": string }; Returns: undefined
                           },
"censo_valoracion_vigente":
{ Args: { "estancia": string,"tipo": Database["public"]['Enums']["tipo_valoracion"] }; Returns: Json
                           },
"censo_valores_de_fabrica":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"cerrar_prioritarios_al_salir":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']>,"p_nota": string }; Returns: number
                           },
"choque_de_dato":
{ Args: { "p_dato": Json }; Returns: undefined
                           },
"choque_de_renglones":
{ Args: { "p_datos": Json,"p_tabla": string }; Returns: undefined
                           },
"choque_si_es_ajeno":
{ Args: { "p_ahora": Json,"p_cambio": Json,"p_dato": string }; Returns: undefined
                           },
"choques_contrato_material":
{ Args: { "p_claves": (string)[],"p_contrato": string,"p_desde": string,"p_hasta": string,"p_nombres": (string)[],"p_servicio": string,"p_unidad": string }; Returns: {
              "anio": number,"clave": string,"contrato_id": string,"empresa": string,"fila_id": string,"grupo_id": string,"nombre": string,"numero": string,"otro_desde": string,"tipo": string
            }[]
                           },
"cie10_empieza_con":
{ Args: { "codigo": string,"prefijo": string }; Returns: boolean
                           },
"cie10_en_lista":
{ Args: { "cie10": string,"lista": Json }; Returns: boolean
                           },
"cie9_de_cirugia":
{ Args: { "p_cie9": string,"p_procedimiento_id": string }; Returns: string
                           },
"cie9_de_cirugia_mostrada":
{ Args: { "p_plan_cie9": string,"p_plan_id": string,"p_real_cie9": string,"p_real_id": string,"p_real_texto": string }; Returns: string
                           },
"cie9_de_fabrica":
{ Args: { "p_sistema": string }; Returns: (string)[]
                           },
"cie9_quirurgico":
{ Args: { "p_codigo": string }; Returns: boolean
                           },
"cierre_de_cirugia":
{ Args: { "p_cirugia": string }; Returns: Json
                           },
"cierre_de_periodo":
{ Args: { "p_fin": string,"p_persona": string }; Returns: Record<string, unknown>
                           },
"cierre_de_rotacion":
{ Args: { "p_persona": string }; Returns: Record<string, unknown>
                           },
"cirugia_abierta":
{ Args: { "c": Omit<Database["public"]['Tables']["cirugias"]['Row'], Database["public"]['Tables']["cirugias"]['ComputedFields']> }; Returns: boolean
                           },
"cirugia_contestada":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']> }; Returns: Json
                           },
"cirugia_de_qr":
{ Args: { "p_codigo": string }; Returns: string
                           },
"cirugia_es_ligable":
{ Args: { "c": Omit<Database["public"]['Tables']["cirugias"]['Row'], Database["public"]['Tables']["cirugias"]['ComputedFields']> }; Returns: boolean
                           },
"cirugia_hb_control":
{ Args: { "c": Omit<Database["public"]['Tables']["cirugias"]['Row'], Database["public"]['Tables']["cirugias"]['ComputedFields']> }; Returns: boolean
                           },
"cirugia_hb_control_de":
{ Args: { "c": Omit<Database["public"]['Tables']["cirugias"]['Row'], Database["public"]['Tables']["cirugias"]['ComputedFields']>,"p_lista": Json }; Returns: boolean[]
                           },
"cirugia_ligable_json":
{ Args: { "c": Omit<Database["public"]['Tables']["cirugias"]['Row'], Database["public"]['Tables']["cirugias"]['ComputedFields']> }; Returns: Json
                           },
"cirugia_para_cerrar":
{ Args: { "p_cirugia": string,"p_servicio": string }; Returns: Database["public"]['Tables']["cirugias"]['Row']
                          SetofOptions: {
        from: "*"
        to: "cirugias"
        isOneToOne: true
        isSetofReturn: false
      } },
"cirugia_programada_de":
{ Args: { "p_estancia": string }; Returns: Json
                           },
"cirugia_tomar":
{ Args: { "p_cirugia": string,"p_version"?: number }; Returns: Database["public"]['Tables']["cirugias"]['Row']
                          SetofOptions: {
        from: "*"
        to: "cirugias"
        isOneToOne: true
        isSetofReturn: false
      } },
"cirugia_tope_cierre":
{ Args: { "c": Omit<Database["public"]['Tables']["cirugias"]['Row'], Database["public"]['Tables']["cirugias"]['ComputedFields']> }; Returns: string
                           },
"cirugia_urgencia_de":
{ Args: { "c": Omit<Database["public"]['Tables']["cirugias"]['Row'], Database["public"]['Tables']["cirugias"]['ComputedFields']> }; Returns: Database["public"]['Tables']["cirugia_urgencias"]['Row']
                          SetofOptions: {
        from: "cirugias"
        to: "cirugia_urgencias"
        isOneToOne: true
        isSetofReturn: false
      } },
"cirugias_canceladas_del_proveedor":
{ Args: Record<PropertyKey, never>; Returns: {
              "fecha": string,"paciente": string,"solicitud_id": string,"turno": Database["public"]['Enums']["turno_quirurgico"],"urgencia": boolean
            }[]
                           },
"cirugias_de_la_entrega":
{ Args: { "p_corte": string }; Returns: {
              "anterior": boolean,"cirugia_id": string,"datos": Json,"entro": string,"estancia_id": string,"quien": Json
            }[]
                           },
"cirugias_de_la_guardia":
{ Args: { "p_dia": string }; Returns: Json
                           },
"cirugias_futuras_en_sala":
{ Args: { "p_sala": string }; Returns: number
                           },
"cirugias_ligables":
{ Args: { "p_agregado"?: string,"p_nss": string }; Returns: Json
                           },
"cirugias_para_egreso":
{ Args: { "p_estancia": string }; Returns: Json
                           },
"cirugias_para_retirar":
{ Args: { "p_estancia": string }; Returns: Json
                           },
"cirugias_previas":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']> }; Returns: number
                           },
"cirugias_sin_codigo":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"cirujano_para_elegir":
{ Args: { "x": Omit<Database["public"]['Tables']["personal"]['Row'], Database["public"]['Tables']["personal"]['ComputedFields']> }; Returns: Json
                           },
"clase_del_pendiente":
{ Args: { "p_tipo": Database["public"]['Enums']["tipo_pendiente"] }; Returns: string
                           },
"clave_de_cama":
{ Args: { "p_cama": string,"p_servicio": string }; Returns: string
                           },
"clave_de_contrato_repetida":
{ Args: { "k": Omit<Database["public"]['Tables']["contrato_claves"]['Row'], Database["public"]['Tables']["contrato_claves"]['ComputedFields']>,"p_dejo": Json,"p_en_contrato": boolean,"p_hoy": string,"p_version": number,"p_visto": Json }; Returns: undefined
                           },
"clave_de_material":
{ Args: { "t": string }; Returns: string
                           },
"clave_material":
{ Args: { "p_clave": string }; Returns: {
              "categoria": string,"clave": string,"descripcion": string,"descripcion_completa": string,"distintas": (string)[],"edicion": string,"equivalentes": Json,"excluida_en": string,"nombre_corto": string,"nombre_corto_fabrica": string,"nombre_propio": boolean,"nota_nombre": string,"oculta": boolean,"otros_nombres": (string)[],"otros_nombres_fabrica": (string)[],"otros_propios": boolean,"pagina": number,"por_revisar": boolean,"region": string,"seccion": string,"subgrupo": string,"tipo": string,"tornilleria": string,"unidad_medida": string,"version": number
            }[]
                           },
"clave_material_canonica":
{ Args: { "t": string }; Returns: string
                           },
"clave_material_comparable":
{ Args: { "t": string }; Returns: string
                           },
"clave_material_reemplazo":
{ Args: { "p_antes": Omit<Database["public"]['Tables']["claves_material"]['Row'], Database["public"]['Tables']["claves_material"]['ComputedFields']>,"p_clave": string,"p_servicio": string,"p_version": number }; Returns: Json
                           },
"clave_propia_material":
{ Args: { "p_clave": string }; Returns: {
              "agregada_en": string,"agregada_por": string
            }[]
                           },
"claves_contratadas_material":
{ Args: { "p_fecha"?: string }; Returns: {
              "anio": number,"clave": string,"contrato_clave_id": string,"contrato_id": string,"empresa": string,"empresa_id": string,"en_extension": boolean,"numero": string,"precio_unitario": number
            }[]
                           },
"claves_de_juego":
{ Args: { "p_juego": string,"p_servicio": string }; Returns: {
              "clave": string
            }[]
                           },
"claves_parecidas_material":
{ Args: { "p_clave": string,"p_descripcion": string }; Returns: {
              "clave": string,"motivo": string,"nombre": string,"oculta": boolean,"propia": boolean
            }[]
                           },
"claves_pedidas_material":
{ Args: { "p_claves": (string)[] }; Returns: {
              "clave": string,"orden": number
            }[]
                           },
"cobertura_censos":
{ Args: { "p_desde": string,"p_hasta": string,"p_servicio": string }; Returns: {
              "bytes": number,"copias": number,"exportadas": number,"ultima_exportacion": string
            }[]
                           },
"cobertura_guardia":
{ Args: { "dia": string,"servicio": string }; Returns: Json
                           },
"cobertura_personas":
{ Args: { "dia": string,"guardia": string,"servicio": string }; Returns: {
              "ausente": boolean,"ausente_hasta": string,"grado": string,"id": string,"motivo": string,"nombre": string
            }[]
                           },
"codigo_hospital_al_azar":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"codigo_visto":
{ Args: { "p_codigo": string,"p_texto": string }; Returns: Json
                           },
"cola_externa":
{ Args: Record<PropertyKey, never>; Returns: {
              "agregado": string,"archivos": number,"diagnostico": string,"diagnostico_cie10": string,"dias_incapacidad": number,"edad": number,"enviada_el": string,"enviada_en": string,"espera_dias_habiles": number,"espera_semaforo": string,"id": string,"incapacidad_inicio": string,"incapacidad_tipo": string,"laboratorios_fecha": string,"mandada_por": string,"mandada_por_id": string,"material_estado": Database["public"]['Enums']["estado_material"],"material_nombre": string,"nss": string,"orden_sugerido": number,"paciente": string,"paciente_id": string,"posicion": number,"prioritaria": boolean,"procedimiento": string,"procedimiento_cie9": string,"procedimiento_id": string,"prolongada": boolean,"requiere_material": boolean,"ruta": string,"sangre_paquetes": number,"sangre_tipo": string,"solicitud_id": string,"vence_el": string,"vence_en_dias": number,"vence_punto": string,"version": number,"vigencia": string,"vpa_fecha": string,"vpo_fecha": string
            }[]
                           },
"cola_piso":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"cola_piso_de":
{ Args: { "p_solo": (string)[] }; Returns: Json
                           },
"cola_suspendidas":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"colegiada_abrir_interna":
{ Args: { "p_carga": string,"p_junta": Omit<Database["public"]['Tables']["colegiada_juntas"]['Row'], Database["public"]['Tables']["colegiada_juntas"]['ComputedFields']>,"p_lunes": string,"p_por": string,"p_unidad": string }; Returns: Database["public"]['Tables']["colegiada_ciclos"]['Row']
                          SetofOptions: {
        from: "*"
        to: "colegiada_ciclos"
        isOneToOne: true
        isSetofReturn: false
      } },
"colegiada_acta_datos":
{ Args: { "p_ciclo": string }; Returns: Json
                           },
"colegiada_acta_del_moderador":
{ Args: { "p_acta": string }; Returns: Record<string, unknown>
                           },
"colegiada_al_dia":
{ Args: { "p_ahora": string,"p_unidad": string }; Returns: number
                           },
"colegiada_al_dia_todas":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"colegiada_anotar_lectura":
{ Args: { "p_accion": string,"p_id": string,"p_objeto": string,"p_unidad": string }; Returns: undefined
                           },
"colegiada_arranque":
{ Args: { "c": Omit<Database["public"]['Tables']["colegiada_ciclos"]['Row'], Database["public"]['Tables']["colegiada_ciclos"]['ComputedFields']> }; Returns: string
                           },
"colegiada_avisar_cambio":
{ Args: { "p": Omit<Database["public"]['Tables']["programaciones_quirofano"]['Row'], Database["public"]['Tables']["programaciones_quirofano"]['ComputedFields']>,"p_cuerpo": string,"p_lote": string,"p_quien": string,"p_titulo": string }; Returns: undefined
                           },
"colegiada_avisar_solicitante":
{ Args: { "p_cuerpo": string,"p_titulo": string,"s": Omit<Database["public"]['Tables']["colegiada_solicitudes_cambio"]['Row'], Database["public"]['Tables']["colegiada_solicitudes_cambio"]['ComputedFields']> }; Returns: undefined
                           },
"colegiada_cambios_posteriores":
{ Args: { "p_ciclo": string,"p_desde": string,"p_hasta": string,"p_unidad": string }; Returns: Json
                           },
"colegiada_canales_de":
{ Args: { "p_envio": string }; Returns: (string)[]
                           },
"colegiada_ciclo_json":
{ Args: { "c": Omit<Database["public"]['Tables']["colegiada_ciclos"]['Row'], Database["public"]['Tables']["colegiada_ciclos"]['ComputedFields']>,"p_ahora": string,"p_grupo": string,"p_moderador": boolean,"p_pausada": boolean,"p_servicio": string }; Returns: Json
                           },
"colegiada_ciclo_tomar":
{ Args: { "p_ciclo": string,"p_unidad": string,"p_version": number }; Returns: Database["public"]['Tables']["colegiada_ciclos"]['Row']
                          SetofOptions: {
        from: "*"
        to: "colegiada_ciclos"
        isOneToOne: true
        isSetofReturn: false
      } },
"colegiada_cirugia_capturada":
{ Args: { "p": Json }; Returns: Json
                           },
"colegiada_cirugia_corta":
{ Args: { "p": Json }; Returns: Json
                           },
"colegiada_cirugia_json":
{ Args: { "p": Omit<Database["public"]['Tables']["programaciones_quirofano"]['Row'], Database["public"]['Tables']["programaciones_quirofano"]['ComputedFields']> }; Returns: Json
                           },
"colegiada_cirugia_vista":
{ Args: { "p": Omit<Database["public"]['Tables']["programaciones_quirofano"]['Row'], Database["public"]['Tables']["programaciones_quirofano"]['ComputedFields']>,"p_moderador": boolean,"p_personal": string,"p_servicio_argus": string,"p_servicio_hospital": string }; Returns: Json
                           },
"colegiada_clave_publica":
{ Args: { "p_programacion": string,"p_token_hash": string }; Returns: string
                           },
"colegiada_compromiso_json":
{ Args: { "k": Omit<Database["public"]['Tables']["colegiada_compromisos"]['Row'], Database["public"]['Tables']["colegiada_compromisos"]['ComputedFields']> }; Returns: Json
                           },
"colegiada_compromiso_tomar":
{ Args: { "p_compromiso": string,"p_unidad": string,"p_version": number }; Returns: Database["public"]['Tables']["colegiada_compromisos"]['Row']
                          SetofOptions: {
        from: "*"
        to: "colegiada_compromisos"
        isOneToOne: true
        isSetofReturn: false
      } },
"colegiada_crear_corta":
{ Args: { "p_anfitrion": string,"p_clave": string,"p_datos": Json,"p_inicio": string,"p_lugar": Json,"p_motivo": string,"p_quien": string,"p_sala": string,"p_servicio_hospital": string,"p_unidad": string }; Returns: Database["public"]['Tables']["programaciones_quirofano"]['Row']
                          SetofOptions: {
        from: "*"
        to: "programaciones_quirofano"
        isOneToOne: true
        isSetofReturn: false
      } },
"colegiada_de_semana":
{ Args: { "p_lunes": string,"p_unidad": string }; Returns: Json
                           },
"colegiada_destinatarios_enlace":
{ Args: { "p_unidad": string }; Returns: Json
                           },
"colegiada_dias_semana":
{ Args: { "p": (number)[] }; Returns: (number)[]
                           },
"colegiada_directorio":
{ Args: { "p_unidad": string }; Returns: {
              "cargo": string,"grupo": string,"moderador": boolean,"nombre": string,"personal_id": string,"servicio_hospital_id": string,"servicio_nombre": string
            }[]
                           },
"colegiada_en_directorio":
{ Args: { "p_personal": string,"p_unidad": string }; Returns: boolean
                           },
"colegiada_encabezado_acta":
{ Args: { "c": Omit<Database["public"]['Tables']["colegiada_ciclos"]['Row'], Database["public"]['Tables']["colegiada_ciclos"]['ComputedFields']> }; Returns: Json
                           },
"colegiada_enlace_caduca":
{ Args: { "c": Omit<Database["public"]['Tables']["colegiada_ciclos"]['Row'], Database["public"]['Tables']["colegiada_ciclos"]['ComputedFields']> }; Returns: string
                           },
"colegiada_enlace_de":
{ Args: { "p_hash": string }; Returns: {
              "abre": boolean,"ciclo_id": string,"id": string,"servicio_id": string,"unidad_id": string
            }[]
                           },
"colegiada_enlace_huella":
{ Args: { "p_ciclo": string,"p_id": string,"p_servicio": string,"p_unidad": string }; Returns: string
                           },
"colegiada_enlace_semanas":
{ Args: { "p_ciclo": string,"p_servicio": string,"p_unidad": string }; Returns: Database["public"]['Tables']["colegiada_ciclos"]['Row'][]
                          SetofOptions: {
        from: "*"
        to: "colegiada_ciclos"
        isOneToOne: false
        isSetofReturn: true
      } },
"colegiada_envio_de":
{ Args: { "p_canales": (string)[] }; Returns: string
                           },
"colegiada_exigir":
{ Args: { "p_unidad": string }; Returns: string
                           },
"colegiada_ficha_de_registro":
{ Args: { "p_cargo": string,"p_personal": string,"p_servicio_hospital_id": string,"p_unidad": string }; Returns: string
                           },
"colegiada_foto_del_visto":
{ Args: { "p_visto": Json }; Returns: Json
                           },
"colegiada_foto_vista":
{ Args: { "a": Omit<Database["public"]['Tables']["colegiada_actas"]['Row'], Database["public"]['Tables']["colegiada_actas"]['ComputedFields']> }; Returns: Json
                           },
"colegiada_generar_acta":
{ Args: { "c": Omit<Database["public"]['Tables']["colegiada_ciclos"]['Row'], Database["public"]['Tables']["colegiada_ciclos"]['ComputedFields']> }; Returns: string
                           },
"colegiada_guardada":
{ Args: { "p_ciclo": string }; Returns: Json
                           },
"colegiada_horario":
{ Args: { "p_junta": Omit<Database["public"]['Tables']["colegiada_juntas"]['Row'], Database["public"]['Tables']["colegiada_juntas"]['ComputedFields']>,"p_lunes": string,"p_unidad": string }; Returns: {
              "carga_desde": string,"junta_en": string,"limite_en": string,"rango": unknown,"semana": string
            }[]
                           },
"colegiada_junta_tomar":
{ Args: { "p_junta": string,"p_unidad": string,"p_version": number }; Returns: Database["public"]['Tables']["colegiada_juntas"]['Row']
                          SetofOptions: {
        from: "*"
        to: "colegiada_juntas"
        isOneToOne: true
        isSetofReturn: false
      } },
"colegiada_junta_vista":
{ Args: { "j": Omit<Database["public"]['Tables']["colegiada_juntas"]['Row'], Database["public"]['Tables']["colegiada_juntas"]['ComputedFields']> }; Returns: Json
                           },
"colegiada_labs_de":
{ Args: { "c": Omit<Database["public"]['Tables']["cirugias"]['Row'], Database["public"]['Tables']["cirugias"]['ComputedFields']>,"e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']> }; Returns: Json
                           },
"colegiada_lugar":
{ Args: { "p_inicio": string,"p_moderador": boolean,"p_motivo": string,"p_piso": boolean,"p_sala": string,"p_servicio_hospital": string,"p_unidad": string }; Returns: Json
                           },
"colegiada_lugar_json":
{ Args: { "p_inicio": string,"p_sala": string,"p_unidad": string }; Returns: Json
                           },
"colegiada_mis_pendientes":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"colegiada_moderador_unidad":
{ Args: Record<PropertyKey, never>; Returns: Record<string, unknown>
                           },
"colegiada_moderadores_de":
{ Args: { "p_unidad": string }; Returns: {
              "de_fabrica": boolean,"nombre": string,"personal_id": string,"personal_servicio_id": string
            }[]
                           },
"colegiada_motivo_fase":
{ Args: { "p_fase": Database["public"]['Enums']["fase_ciclo"] }; Returns: string
                           },
"colegiada_numero_acta":
{ Args: { "p_junta_en": string,"p_unidad": string }; Returns: string
                           },
"colegiada_otro_servicio":
{ Args: { "p": Omit<Database["public"]['Tables']["programaciones_quirofano"]['Row'], Database["public"]['Tables']["programaciones_quirofano"]['ComputedFields']> }; Returns: undefined
                           },
"colegiada_pausada":
{ Args: { "p_unidad": string }; Returns: boolean
                           },
"colegiada_pendiente_corta":
{ Args: { "p_duracion": number,"x": Omit<Database["public"]['Tables']["colegiada_pendientes"]['Row'], Database["public"]['Tables']["colegiada_pendientes"]['ComputedFields']> }; Returns: Json
                           },
"colegiada_pendiente_json":
{ Args: { "x": Omit<Database["public"]['Tables']["colegiada_pendientes"]['Row'], Database["public"]['Tables']["colegiada_pendientes"]['ComputedFields']> }; Returns: Json
                           },
"colegiada_pendiente_libre":
{ Args: { "x": Omit<Database["public"]['Tables']["colegiada_pendientes"]['Row'], Database["public"]['Tables']["colegiada_pendientes"]['ComputedFields']> }; Returns: undefined
                           },
"colegiada_pendiente_tomar":
{ Args: { "p_pendiente": string,"p_servicio_hospital": string,"p_unidad": string,"p_version": number }; Returns: Database["public"]['Tables']["colegiada_pendientes"]['Row']
                          SetofOptions: {
        from: "*"
        to: "colegiada_pendientes"
        isOneToOne: true
        isSetofReturn: false
      } },
"colegiada_pendiente_vista":
{ Args: { "x": Omit<Database["public"]['Tables']["colegiada_pendientes"]['Row'], Database["public"]['Tables']["colegiada_pendientes"]['ComputedFields']> }; Returns: Json
                           },
"colegiada_pendientes_de_todos":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"colegiada_pendientes_quien":
{ Args: Record<PropertyKey, never>; Returns: {
              "anfitrion": string,"personal_id": string,"servicio_hospital": string,"unidad": string
            }[]
                           },
"colegiada_permisos_de":
{ Args: { "p_fase": Database["public"]['Enums']["fase_ciclo"],"p_grupo": string,"p_moderador": boolean,"p_servicio": string }; Returns: Json
                           },
"colegiada_persona_del_panel":
{ Args: { "p_personal": string,"p_unidad": string }; Returns: Record<string, unknown>
                           },
"colegiada_persona_json":
{ Args: { "p": Omit<Database["public"]['Tables']["personal"]['Row'], Database["public"]['Tables']["personal"]['ComputedFields']>,"p_acceso": Json,"p_de_fabrica": boolean,"p_papel": string,"p_unidad": string }; Returns: Json
                           },
"colegiada_programar_cirugia":
{ Args: { "p_cirugia": string,"p_duracion_min": number,"p_inicio": string,"p_motivo": string,"p_quien": string,"p_sala": string,"p_unidad": string }; Returns: Database["public"]['Tables']["programaciones_quirofano"]['Row']
                          SetofOptions: {
        from: "*"
        to: "programaciones_quirofano"
        isOneToOne: true
        isSetofReturn: false
      } },
"colegiada_proximo":
{ Args: { "p_ahora": string,"p_junta": string,"p_unidad": string }; Returns: {
              "carga_desde": string,"junta_en": string,"junta_id": string,"limite_en": string,"lunes": string,"rango": unknown,"semana": string
            }[]
                           },
"colegiada_proximo_de":
{ Args: { "p_ahora": string,"p_junta": Omit<Database["public"]['Tables']["colegiada_juntas"]['Row'], Database["public"]['Tables']["colegiada_juntas"]['ComputedFields']>,"p_unidad": string }; Returns: {
              "carga_desde": string,"junta_en": string,"junta_id": string,"limite_en": string,"lunes": string,"rango": unknown,"semana": string
            }[]
                           },
"colegiada_puede_tocar":
{ Args: { "p": Omit<Database["public"]['Tables']["programaciones_quirofano"]['Row'], Database["public"]['Tables']["programaciones_quirofano"]['ComputedFields']>,"p_moderador": boolean }; Returns: undefined
                           },
"colegiada_rango_libre":
{ Args: { "p_dia_junta": string,"p_dias": (number)[],"p_rango": unknown,"p_unidad": string }; Returns: unknown
                           },
"colegiada_regla_carga":
{ Args: { "p_fecha": string,"p_moderador": boolean,"p_unidad": string }; Returns: Json
                           },
"colegiada_resumen_cierre":
{ Args: { "c": Omit<Database["public"]['Tables']["colegiada_ciclos"]['Row'], Database["public"]['Tables']["colegiada_ciclos"]['ComputedFields']> }; Returns: Json
                           },
"colegiada_sembrar":
{ Args: { "p_anfitrion": string,"p_unidad": string }; Returns: undefined
                           },
"colegiada_servicio_de_persona":
{ Args: { "p_personal": string,"p_unidad": string }; Returns: string
                           },
"colegiada_servicio_hospital":
{ Args: { "p_quien": string,"p_servicio": string,"p_unidad": string }; Returns: Database["public"]['Tables']["servicios_hospital"]['Row']
                          SetofOptions: {
        from: "*"
        to: "servicios_hospital"
        isOneToOne: true
        isSetofReturn: false
      } },
"colegiada_servicio_por_texto":
{ Args: { "p_texto": string,"p_unidad": string }; Returns: string
                           },
"colegiada_servicios_del_hospital":
{ Args: { "p_unidad": string }; Returns: {
              "abreviatura": string,"id": string,"nombre": string
            }[]
                           },
"colegiada_sesion":
{ Args: Record<PropertyKey, never>; Returns: {
              "anfitrion": string,"grupo": string,"moderador": boolean,"personal_id": string,"servicio_argus": string,"servicio_hospital": string,"unidad": string
            }[]
                           },
"colegiada_siete_que_siguen":
{ Args: { "p_dia": number }; Returns: (number)[]
                           },
"colegiada_sin_huecos":
{ Args: { "p_ahora": string,"p_antes": Omit<Database["public"]['Tables']["colegiada_juntas"]['Row'], Database["public"]['Tables']["colegiada_juntas"]['ComputedFields']>,"p_unidad": string }; Returns: Database["public"]['Tables']["colegiada_ciclos"]['Row']
                          SetofOptions: {
        from: "*"
        to: "colegiada_ciclos"
        isOneToOne: true
        isSetofReturn: false
      } },
"colegiada_tablero_semana":
{ Args: { "p_desde": string,"p_hasta": string,"p_liberadas_desde"?: string,"p_unidad": string }; Returns: Json
                           },
"colegiada_tomar":
{ Args: { "p_moderador": boolean,"p_programacion": string,"p_servicio_argus": string,"p_servicio_hospital": string,"p_unidad": string,"p_version": number }; Returns: Database["public"]['Tables']["programaciones_quirofano"]['Row']
                          SetofOptions: {
        from: "*"
        to: "programaciones_quirofano"
        isOneToOne: true
        isSetofReturn: false
      } },
"colegiada_tramo_de":
{ Args: { "p": Omit<Database["public"]['Tables']["programaciones_quirofano"]['Row'], Database["public"]['Tables']["programaciones_quirofano"]['ComputedFields']> }; Returns: string
                           },
"colegiada_tras_cierre":
{ Args: { "p": Omit<Database["public"]['Tables']["programaciones_quirofano"]['Row'], Database["public"]['Tables']["programaciones_quirofano"]['ComputedFields']> }; Returns: boolean
                           },
"colegiada_unidad_que_ve":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"color_libre":
{ Args: { "p_unidad": string }; Returns: number
                           },
"columnas_censo_apagadas_fabrica":
{ Args: Record<PropertyKey, never>; Returns: (string)[]
                           },
"columnas_censo_fabrica":
{ Args: Record<PropertyKey, never>; Returns: (string)[]
                           },
"complemento_limpio":
{ Args: { "p_nombres": (string)[],"p_texto": string }; Returns: string
                           },
"complemento_sirve_para_ingresar":
{ Args: { "p_cie10": string,"p_texto": string }; Returns: boolean
                           },
"comprobar_codigo":
{ Args: { "p_huella": string,"p_persona": string,"p_unidad": string }; Returns: Record<string, unknown>
                           },
"comprobar_pin":
{ Args: { "p_clase": string,"p_origen_frenado"?: boolean,"p_persona": string,"p_pin_v1"?: string,"p_prehash": string }; Returns: string
                           },
"con_su_avance":
{ Args: { "p_lista": Json }; Returns: Json
                           },
"concentrado_buscar":
{ Args: { "p_meses": number,"p_mias"?: boolean,"p_texto": string }; Returns: Json
                           },
"concentrado_material_proveedor":
{ Args: { "p_hasta"?: string }; Returns: {
              "cantidad": number,"cirugias": number,"clave": string,"claves": (string)[],"complementos": (string)[],"nombre": string,"sin_numero": number,"tipo": string
            }[]
                           },
"concentrado_solicitudes":
{ Args: { "p_meses"?: number,"p_mias"?: boolean }; Returns: Json
                           },
"config_censo":
{ Args: { "servicio": string }; Returns: Json
                           },
"config_externa":
{ Args: { "p_servicio": string }; Returns: {
              "espera": number,"laboratorios": number,"prolongada": number,"vpa": number,"vpo": number
            }[]
                           },
"config_labs":
{ Args: { "p_servicio": string }; Returns: Json
                           },
"config_labs_con":
{ Args: { "c": Json,"p_banderas": Json }; Returns: Json
                           },
"config_labs_de_sesion":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"configuracion_quirofano":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"congelar_censo":
{ Args: { "p_servicio": string }; Returns: Json
                           },
"consumir_instalacion_cuenta":
{ Args: { "token": string }; Returns: {
              "auth_user_id": string,"nombre": string,"personal_id": string
            }[]
                           },
"consumir_tokens_cierre":
{ Args: { "p_cirugia": string,"p_servicio": string }; Returns: number
                           },
"contar_desde_el_primero":
{ Args: { "p_clave": string,"p_dura": string }; Returns: number
                           },
"contenido_formato_valido":
{ Args: { "p": Json,"p_formato": string }; Returns: boolean
                           },
"contexto_acceso":
{ Args: Record<PropertyKey, never>; Returns: {
              "empresa": string,"es_moderador": boolean,"grupo": string,"nombre": string,"personal_id": string,"referencia": string,"servicio_anfitrion_id": string,"servicio_id": string,"servicio_origen_nombre": string,"unidad_id": string,"via": string,"zona_horaria": string
            }[]
                           },
"continuar_rotacion":
{ Args: { "p_orden": (string)[],"servicio": string }; Returns: undefined
                           },
"contrato_apartado":
{ Args: { "j": Omit<Database["public"]['Tables']["personal"]['Row'], Database["public"]['Tables']["personal"]['ComputedFields']>,"p_id": string,"p_por_dato": boolean,"p_version": number }; Returns: Database["public"]['Tables']["contratos_material"]['Row']
                          SetofOptions: {
        from: "*"
        to: "contratos_material"
        isOneToOne: true
        isSetofReturn: false
      } },
"contrato_para_cambiar":
{ Args: { "j": Omit<Database["public"]['Tables']["personal"]['Row'], Database["public"]['Tables']["personal"]['ComputedFields']>,"p_id": string,"p_version": number }; Returns: Database["public"]['Tables']["contratos_material"]['Row']
                          SetofOptions: {
        from: "*"
        to: "contratos_material"
        isOneToOne: true
        isSetofReturn: false
      } },
"contratos_de_claves_en":
{ Args: { "p_fecha": string,"p_servicio": string }; Returns: {
              "clave": string,"contrato_clave_id": string,"contrato_id": string,"empresa_id": string,"en_extension": boolean
            }[]
                           },
"copia_alergias":
{ Args: { "p_programaciones": (string)[],"p_unidad": string }; Returns: Json
                           },
"copia_cirugias":
{ Args: { "p_lectura": Json }; Returns: Json[]
                           },
"copia_contexto":
{ Args: { "p_servicio": string,"p_unidad": string }; Returns: undefined
                           },
"copia_ve":
{ Args: { "p_cirugia": Json,"s": Json }; Returns: boolean
                           },
"corregir_procedimiento":
{ Args: { "p_cie9": string,"p_clave": string,"p_programacion": string,"p_quien": string,"p_texto": string,"p_unidad": string,"p_visto": Json }; Returns: Json
                           },
"correo_colegiada":
{ Args: { "p": string,"p_quien": string }; Returns: string
                           },
"cotejar_excel_material":
{ Args: { "c": Omit<Database["public"]['Tables']["contratos_material"]['Row'], Database["public"]['Tables']["contratos_material"]['ComputedFields']>,"j": Omit<Database["public"]['Tables']["personal"]['Row'], Database["public"]['Tables']["personal"]['ComputedFields']>,"p_decisiones": Json,"p_renglones": Json }; Returns: undefined
                           },
"cotejo_excel_material":
{ Args: { "p_contrato": string,"p_decisiones"?: Json,"p_renglones": Json }; Returns: {
              "catalogo": Json,"clave": string,"clave_excel": string,"clave_final": string,"decision": Json,"descripcion": string,"dueno": Json,"fila": number,"filas": number,"fuera": boolean,"grupo": string,"id": string,"parecido": number,"pendiente": boolean,"precio": number,"referencia": Json,"region": string,"sugerencia": Json,"tipo": string
            }[]
                           },
"crear_codigo_hospital":
{ Args: { "p_unidad": string }; Returns: string
                           },
"crear_enlace_persona":
{ Args: { "persona": string }; Returns: string
                           },
"crear_enlace_piso":
{ Args: { "servicio": string }; Returns: string
                           },
"crear_instalacion_cuenta":
{ Args: { "persona": string }; Returns: string
                           },
"crear_invitacion_registro":
{ Args: { "p_por"?: string,"p_servicio": string }; Returns: string
                           },
"crear_pendiente_manual":
{ Args: { "p_clave"?: string,"p_datos": Json,"p_descripcion": string,"p_estancia": string,"p_tipo": Database["public"]['Enums']["tipo_pendiente"] }; Returns: Database["public"]['Tables']["pendientes"]['Row']
                          SetofOptions: {
        from: "*"
        to: "pendientes"
        isOneToOne: true
        isSetofReturn: false
      } },
"cuenta_con_contrasena":
{ Args: { "usuario": string }; Returns: Database["public"]['Tables']["personal"]['Row']
                          SetofOptions: {
        from: "*"
        to: "personal"
        isOneToOne: true
        isSetofReturn: false
      } },
"cuenta_con_passkey":
{ Args: { "sesion_auth": string,"usuario": string }; Returns: Database["public"]['Tables']["personal"]['Row']
                          SetofOptions: {
        from: "*"
        to: "personal"
        isOneToOne: true
        isSetofReturn: false
      } },
"cuenta_reciente":
{ Args: { "p_clave": string,"p_intervalo": string }; Returns: number
                           },
"cuota_de_fabrica_al_dia":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"curp_fecha_nacimiento":
{ Args: { "t": string }; Returns: string
                           },
"curp_valida":
{ Args: { "t": string }; Returns: boolean
                           },
"dar_alta_solicitud":
{ Args: { "p_por": string,"s": unknown }; Returns: undefined
                           },
"datos_para_ingreso":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"datos_por_recibir":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"datos_que_ya_no":
{ Args: { "p_ahora": Json,"p_nuevo": Json }; Returns: (string)[]
                           },
"datos_tocados":
{ Args: { "p_datos": Json,"p_visto": Json }; Returns: Json
                           },
"declarar_personal":
{ Args: { "personal": string }; Returns: undefined
                           },
"demoras_de_alta":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"dentro_de_su_rotacion":
{ Args: { "persona": string }; Returns: boolean
                           },
"depuracion_censos_posible":
{ Args: { "p_anio": number,"p_mes": number }; Returns: Json
                           },
"deshacer_visto":
{ Args: { "p_deshacer": Json,"p_protegido": boolean }; Returns: Json
                           },
"detalle_persona":
{ Args: { "dia"?: string,"persona": string }; Returns: string
                           },
"dia_de_guardia":
{ Args: { "instante": string }; Returns: string
                           },
"dia_de_guardia_de":
{ Args: { "p_instante": string,"p_servicio": string }; Returns: string
                           },
"dia_del_proveedor":
{ Args: Record<PropertyKey, never>; Returns: {
              "hoy": string,"tope": string,"zona": string
            }[]
                           },
"diagnostico_capturado":
{ Args: { "p_cie10": string,"p_texto": string }; Returns: Json
                           },
"diagnostico_de_cirugia":
{ Args: { "p_cie10": string,"p_texto": string }; Returns: string
                           },
"diagnosticos_frecuentes_ingreso":
{ Args: Record<PropertyKey, never>; Returns: {
              "admite_lado": boolean,"cie10": string,"descripcion": string,"mayor": boolean
            }[]
                           },
"dias_de_incapacidad":
{ Args: { "p_hoy": string,"p_inicio": string }; Returns: number
                           },
"dias_estancia":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']> }; Returns: number
                           } |
{ Args: { "estancia": string }; Returns: number
                           },
"dias_estancia_en":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']>,"p_zona": string }; Returns: number
                           },
"dias_estancia_esperados":
{ Args: { "cie10": string,"servicio": string }; Returns: number
                           },
"dias_habiles_entre":
{ Args: { "p_desde": string,"p_hasta": string }; Returns: number
                           },
"dias_habiles_entre_unidad":
{ Args: { "p_desde": string,"p_hasta": string,"p_unidad": string }; Returns: number
                           },
"digito_verificador_curp":
{ Args: { "diecisiete": string }; Returns: number
                           },
"digito_verificador_nss":
{ Args: { "diez": string }; Returns: number
                           },
"direccion_del_hospital":
{ Args: Record<PropertyKey, never>; Returns: {
              "codigo": string,"hospital": string,"servicio": string
            }[]
                           },
"directorio_colegiada":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"domingo_de_pascua":
{ Args: { "p_anio": number }; Returns: string
                           },
"donadores_con_hoja":
{ Args: { "p_solo"?: string,"s": Omit<Database["public"]['Tables']["pendiente_solicitudes"]['Row'], Database["public"]['Tables']["pendiente_solicitudes"]['ComputedFields']> }; Returns: number
                           },
"donadores_cuenta":
{ Args: { "p_estancia": string,"p_servicio": string }; Returns: {
              "abierto": boolean,"contestado": boolean,"cuentas": Json,"llegaron": number,"pedidos": number,"pendiente_id": string,"sin_numero": boolean
            }[]
                           },
"donadores_de_pacientes":
{ Args: { "p_estancias"?: (string)[] }; Returns: Json
                           },
"dueno_del_tramo":
{ Args: { "p_fecha": string,"p_sala": string,"p_turno": Database["public"]['Enums']["turno_quirurgico"] }; Returns: {
              "asignacion": Database["public"]['Enums']["asignacion_tramo"],"ofrecido": boolean,"servicio_hospital_id": string
            }[]
                           },
"egreso_aviso_texto":
{ Args: { "p_estancia": string,"p_servicio": string }; Returns: Record<string, unknown>
                           },
"egreso_cirugia_json":
{ Args: { "c": Omit<Database["public"]['Tables']["cirugias"]['Row'], Database["public"]['Tables']["cirugias"]['ComputedFields']>,"p": Omit<Database["public"]['Tables']["programaciones_quirofano"]['Row'], Database["public"]['Tables']["programaciones_quirofano"]['ComputedFields']> }; Returns: Json
                           },
"egreso_cirugias":
{ Args: { "p_estancia": string }; Returns: Json
                           },
"egreso_guardar_motivo":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']>,"p_destino": string,"p_detalle": string,"p_motivo": string }; Returns: undefined
                           },
"egreso_material":
{ Args: { "c": Omit<Database["public"]['Tables']["cirugias"]['Row'], Database["public"]['Tables']["cirugias"]['ComputedFields']> }; Returns: Database["public"]['Tables']["solicitudes_material"]['Row']
                          SetofOptions: {
        from: "cirugias"
        to: "solicitudes_material"
        isOneToOne: true
        isSetofReturn: false
      } },
"egreso_motivo_cirugia":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']>,"p_cirugia": Json,"p_tipo": Database["public"]['Enums']["tipo_egreso"] }; Returns: string
                           },
"egreso_por_cerrar":
{ Args: { "c": Omit<Database["public"]['Tables']["cirugias"]['Row'], Database["public"]['Tables']["cirugias"]['ComputedFields']>,"p": Omit<Database["public"]['Tables']["programaciones_quirofano"]['Row'], Database["public"]['Tables']["programaciones_quirofano"]['ComputedFields']> }; Returns: boolean
                           },
"egreso_previsto":
{ Args: { "p_estancia": string }; Returns: Json
                           },
"egreso_quitar_cirugias":
{ Args: { "p_detalle"?: string,"p_estancia": string,"p_motivo": string }; Returns: Json
                           },
"egreso_regresar_cirugias":
{ Args: { "p_estancia": string }; Returns: Json
                           },
"egreso_revisar_vistas":
{ Args: { "p_cirugia": Json,"p_cirugias": Json }; Returns: undefined
                           },
"egreso_vistas":
{ Args: { "p_cirugias": Json }; Returns: Json
                           },
"egreso_volver_al_lugar":
{ Args: { "p": Omit<Database["public"]['Tables']["programaciones_quirofano"]['Row'], Database["public"]['Tables']["programaciones_quirofano"]['ComputedFields']>,"p_quien": string }; Returns: string
                           },
"egreso_ya_suspendidas":
{ Args: { "p_estancia": string,"p_material": Json,"p_resultado": string,"p_servicio": string }; Returns: Json
                           },
"egresos_de_hoy":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"egresos_de_la_guardia":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"egresos_entre":
{ Args: { "p_desde": string,"p_hasta": string,"p_servicio": string }; Returns: Json
                           },
"elementos_cotejo_excel":
{ Args: { "c": Omit<Database["public"]['Tables']["contratos_material"]['Row'], Database["public"]['Tables']["contratos_material"]['ComputedFields']> }; Returns: {
              "catalogo": Json,"clave": string,"clave_excel": string,"clave_final": string,"decision": Json,"descripcion": string,"dueno": Json,"fila": number,"filas": number,"fuera": boolean,"grupo": string,"id": string,"orden": number,"parecido": number,"pendiente": boolean,"precio": number,"referencia": Json,"region": string,"sugerencia": Json,"tipo": string
            }[]
                           },
"emitir_boleto":
{ Args: { "p_codigo"?: string,"p_equipo": string,"p_ip": unknown,"p_navegador": string,"p_origen": string,"p_persona": string }; Returns: string
                           },
"empresa_proveedora":
{ Args: { "p_id": string }; Returns: {
              "activo": boolean,"contacto": string,"contratos": Json,"correo": string,"id": string,"nombre": string,"personas": Json,"telefono": string,"version": number
            }[]
                           },
"empresas_proveedoras":
{ Args: Record<PropertyKey, never>; Returns: {
              "activo": boolean,"anio": number,"claves": number,"contacto": string,"contrato_id": string,"contratos": number,"correo": string,"estado": string,"extension_desde": string,"grupos": number,"id": string,"nombre": string,"numero": string,"telefono": string,"version": number
            }[]
                           },
"en_vivo_canal":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"en_vivo_enviar":
{ Args: { "p_estancia": string,"p_servicio": string }; Returns: undefined
                           },
"en_vivo_version":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"enlace_apagado":
{ Args: { "p_token": string }; Returns: {
              "enlaces_hasta": string,"hospital": string
            }[]
                           },
"enlaces_del_personal":
{ Args: Record<PropertyKey, never>; Returns: {
              "agotado": boolean,"creado_en": string,"dispositivos": number,"personal_id": string
            }[]
                           },
"enlaces_hasta":
{ Args: { "p_servicio": string }; Returns: string
                           },
"entero_en_rango":
{ Args: { "p_defecto": number,"p_max": number,"p_min": number,"p_valor": Json }; Returns: number
                           },
"entradas_de_estancia":
{ Args: { "p_contar"?: boolean,"p_desde"?: string,"p_estancia": string }; Returns: {
              "clave": string,"dato": Json,"en": string
            }[]
                           },
"entrar_con_passkey":
{ Args: { "p_contador": number,"p_credencial": string,"p_equipo": string,"p_hospital": string,"p_ip": unknown,"p_navegador": string }; Returns: Record<string, unknown>
                           },
"entrar_con_pin":
{ Args: { "p_equipo": string,"p_hospital": string,"p_ip": unknown,"p_navegador": string,"p_persona": string,"p_prehash": string }; Returns: Record<string, unknown>
                           },
"entrega_de_guardia":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"entrega_de_guardia_en":
{ Args: { "p_corte": string }; Returns: Json
                           },
"entrega_del_relevo":
{ Args: { "p_corte": string,"p_servicio": string }; Returns: Database["public"]['Tables']["entregas_guardia"]['Row']
                          SetofOptions: {
        from: "*"
        to: "entregas_guardia"
        isOneToOne: true
        isSetofReturn: false
      } },
"entrega_guardia_json":
{ Args: { "e": Omit<Database["public"]['Tables']["entregas_guardia"]['Row'], Database["public"]['Tables']["entregas_guardia"]['ComputedFields']> }; Returns: Json
                           },
"entrega_pedida_en":
{ Args: { "p_ahora": string,"p_servicio": string }; Returns: Json
                           },
"entrega_por_recibir":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"entrega_resuelta":
{ Args: { "p_corte": string,"p_instante": string,"p_servicio": string }; Returns: boolean
                           },
"entregas_no_hechas":
{ Args: { "p_desde": string,"p_hasta": string,"p_servicio": string }; Returns: {
              "guardia_id": string,"no_hechas": number,"nombre": string,"tardias": number
            }[]
                           },
"entregas_no_hechas_mes":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"envio_de":
{ Args: { "p_correo": boolean,"p_telegram": boolean }; Returns: string
                           },
"envios_de":
{ Args: { "p_colegiada": boolean,"p_limite": number,"p_servicio": string,"p_unidad": string }; Returns: {
              "actualizado_en": string,"canal": string,"creado_en": string,"estado": string,"id": string,"nombre": string,"pedido_por": string,"personal_id": string,"proveedor_id": string,"telefono_final": string,"tipo_codigo": string,"vigente": boolean
            }[]
                           },
"envios_de_la_colegiada":
{ Args: { "p_limite"?: number }; Returns: {
              "actualizado_en": string,"canal": string,"creado_en": string,"estado": string,"id": string,"nombre": string,"pedido_por": string,"personal_id": string,"proveedor_id": string,"telefono_final": string,"tipo_codigo": string,"vigente": boolean
            }[]
                           },
"envios_del_servicio":
{ Args: { "p_limite"?: number }; Returns: {
              "actualizado_en": string,"canal": string,"creado_en": string,"estado": string,"id": string,"nombre": string,"pedido_por": string,"personal_id": string,"proveedor_id": string,"telefono_final": string,"tipo_codigo": string,"vigente": boolean
            }[]
                           },
"equivalentes_contratadas":
{ Args: { "p_claves": (string)[],"p_fecha": string,"p_servicio": string }; Returns: {
              "clave": string,"contrato_id": string,"empresa": string,"empresa_id": string,"en_extension": boolean,"equivalente": string
            }[]
                           },
"es_de_fuera":
{ Args: { "p_persona": string }; Returns: boolean
                           },
"es_de_la_guardia":
{ Args: { "dia": string,"guardia": string,"persona": string,"servicio": string }; Returns: boolean
                           },
"es_jefe":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"es_mio_o_jefe":
{ Args: { "por": string }; Returns: boolean
                           },
"es_moderador":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"es_sin_ambulancia":
{ Args: { "p_motivo": string }; Returns: boolean
                           },
"es_zona_de_mexico":
{ Args: { "p_zona": string }; Returns: boolean
                           },
"especialidad_de":
{ Args: { "p_servicio": string,"p_texto": string }; Returns: string
                           },
"especialidades_conocidas":
{ Args: Record<PropertyKey, never>; Returns: {
              "nombre": string,"otras": (string)[]
            }[]
                           },
"espera_cama_abierta_json":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']> }; Returns: Json
                           },
"espera_cama_json":
{ Args: { "a": Omit<Database["public"]['Tables']["esperas_de_cama"]['Row'], Database["public"]['Tables']["esperas_de_cama"]['ComputedFields']> }; Returns: Json
                           },
"espera_duracion":
{ Args: { "a": Omit<Database["public"]['Tables']["esperas_de_cama"]['Row'], Database["public"]['Tables']["esperas_de_cama"]['ComputedFields']> }; Returns: string
                           },
"espera_inicio":
{ Args: { "a": Omit<Database["public"]['Tables']["esperas_de_cama"]['Row'], Database["public"]['Tables']["esperas_de_cama"]['ComputedFields']> }; Returns: Database["public"]['Tables']["esperas_de_cama"]['Row']
                          SetofOptions: {
        from: "esperas_de_cama"
        to: "esperas_de_cama"
        isOneToOne: true
        isSetofReturn: false
      } },
"espera_lista":
{ Args: { "a": Omit<Database["public"]['Tables']["esperas_de_cama"]['Row'], Database["public"]['Tables']["esperas_de_cama"]['ComputedFields']>,"p_clave": string }; Returns: Json
                           },
"espera_reintento":
{ Args: { "intentos": number }; Returns: string
                           },
"espera_tiempo_fuera":
{ Args: { "a": Omit<Database["public"]['Tables']["esperas_de_cama"]['Row'], Database["public"]['Tables']["esperas_de_cama"]['ComputedFields']> }; Returns: string
                           },
"estado_colegiada":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"estado_contrato_material":
{ Args: { "c": Omit<Database["public"]['Tables']["contratos_material"]['Row'], Database["public"]['Tables']["contratos_material"]['ComputedFields']>,"p_fecha": string }; Returns: string
                           },
"estado_de_mi_solicitud":
{ Args: { "p_codigo": string,"p_equipo": string }; Returns: {
              "categoria": string,"creada_en": string,"estado": string,"grado": string,"nombre": string,"persona": string,"persona_detalle": string,"persona_tipo": string,"resuelta_en": string,"rotante": boolean,"zona_horaria": string
            }[]
                           },
"estado_de_sesion":
{ Args: { "s": Omit<Database["public"]['Tables']["sesiones_dispositivo"]['Row'], Database["public"]['Tables']["sesiones_dispositivo"]['ComputedFields']> }; Returns: string
                           },
"estado_derivado":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']> }; Returns: Database["public"]['Enums']["estado_estancia"]
                           },
"estado_entrega":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"estado_por_recibir":
{ Args: { "p_instante": string,"p_persona": string,"p_servicio": string }; Returns: Json
                           },
"estado_vigencia":
{ Args: { "p_hoy": string,"p_vence": string }; Returns: string
                           },
"estado_vigente":
{ Args: { "p_ahora": string,"p_desde": string,"p_estado": Database["public"]['Enums']["estado_estancia"],"p_horas": number,"p_prealta_hasta": string }; Returns: Database["public"]['Enums']["estado_estancia"]
                           },
"estados_de_alta":
{ Args: Record<PropertyKey, never>; Returns: (Database["public"]['Enums']["estado_estancia"])[]
                           },
"estados_material":
{ Args: { "p_cirugias": (string)[],"p_estancias"?: (string)[] }; Returns: {
              "cirugia_id": string,"estado": string,"estancia_id": string,"nombre": string,"opcion": number,"sin_confirmar": boolean
            }[]
                           },
"estancia_de_externa":
{ Args: { "p_cirugia": string }; Returns: Database["public"]['Tables']["estancias"]['Row'][]
                          SetofOptions: {
        from: "*"
        to: "estancias"
        isOneToOne: false
        isSetofReturn: true
      } },
"estancia_operada":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']> }; Returns: boolean
                           },
"estancia_operada_fila":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']> }; Returns: boolean[]
                           },
"estancia_para_ligar":
{ Args: { "c": Omit<Database["public"]['Tables']["cirugias"]['Row'], Database["public"]['Tables']["cirugias"]['ComputedFields']>,"p_salida": string }; Returns: string
                           },
"estudio_de_nombre":
{ Args: { "p": string }; Returns: string
                           },
"estudio_etiqueta":
{ Args: { "p_clave": string }; Returns: string
                           },
"estudio_externa_desde":
{ Args: { "p_punto": string,"p_solicitud": string }; Returns: string
                           },
"estudio_valor":
{ Args: { "l": Omit<Database["public"]['Tables']["laboratorios"]['Row'], Database["public"]['Tables']["laboratorios"]['ComputedFields']>,"p_clave": string }; Returns: number
                           },
"estudio_vigente":
{ Args: { "p": Omit<Database["public"]['Tables']["pendientes"]['Row'], Database["public"]['Tables']["pendientes"]['ComputedFields']> }; Returns: Database["public"]['Tables']["pendientes"]['Row']
                          SetofOptions: {
        from: "pendientes"
        to: "pendientes"
        isOneToOne: true
        isSetofReturn: false
      } },
"estudios_de_externa":
{ Args: { "p_solicitud": string }; Returns: Json
                           },
"estudios_de_pendiente":
{ Args: Record<PropertyKey, never>; Returns: (string)[]
                           },
"estudios_faltantes":
{ Args: { "p_datos": Json }; Returns: (string)[]
                           },
"estudios_parecidos":
{ Args: { "p": string }; Returns: (string)[]
                           },
"estudios_resumen":
{ Args: { "p_datos": Json }; Returns: string
                           },
"evolucion_de_fotos":
{ Args: { "p_estancia": string }; Returns: Json
                           },
"exigir_captura":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"exigir_complemento":
{ Args: { "p_catalogo": string,"p_codigo": string,"p_hint"?: string,"p_texto": string }; Returns: undefined
                           },
"exigir_contrato_con":
{ Args: { "p_contrato": string,"p_grupos": Json,"p_servicio": string }; Returns: undefined
                           },
"exigir_hoja_que_vale":
{ Args: { "p_hoja": string,"p_servicio": string }; Returns: undefined
                           },
"exigir_jefatura_de_material":
{ Args: Record<PropertyKey, never>; Returns: Database["public"]['Tables']["personal"]['Row']
                          SetofOptions: {
        from: "*"
        to: "personal"
        isOneToOne: true
        isSetofReturn: false
      } },
"exigir_jefatura_de_proveedores":
{ Args: Record<PropertyKey, never>; Returns: Database["public"]['Tables']["personal"]['Row']
                          SetofOptions: {
        from: "*"
        to: "personal"
        isOneToOne: true
        isSetofReturn: false
      } },
"exigir_jefe_guardias":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"exigir_jefe_prioritarios":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"exigir_jefe_titular":
{ Args: Record<PropertyKey, never>; Returns: Database["public"]['Tables']["personal"]['Row']
                          SetofOptions: {
        from: "*"
        to: "personal"
        isOneToOne: true
        isSetofReturn: false
      } },
"exigir_matricula_sin_suplente":
{ Args: { "p_matricula": string,"p_persona": string,"p_servicio": string }; Returns: undefined
                           },
"exigir_moderador":
{ Args: Record<PropertyKey, never>; Returns: Database["public"]['Tables']["personal"]['Row']
                          SetofOptions: {
        from: "*"
        to: "personal"
        isOneToOne: true
        isSetofReturn: false
      } },
"exigir_quien_completa":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"exigir_sin_suspendida":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']>,"p_cie9"?: string,"p_texto"?: string }; Returns: undefined
                           },
"expandir_termino":
{ Args: { "p": string }; Returns: string
                           },
"extension_de_mime":
{ Args: { "mime": string }; Returns: string
                           },
"externa_solicitante":
{ Args: { "p_servicio": string }; Returns: string
                           },
"faltan_de_externa":
{ Args: { "p_solicitud": string }; Returns: (string)[]
                           },
"faltan_del_ingreso":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']> }; Returns: (string)[]
                           },
"falto_ese_dia":
{ Args: { "p_dia": string,"p_persona": string,"p_servicio": string }; Returns: boolean
                           },
"fase_ciclo":
{ Args: { "p_ahora": string,"p_carga_desde": string,"p_cerrada_en": string,"p_junta_en": string,"p_limite_en": string,"p_pausada": boolean }; Returns: Database["public"]['Enums']["fase_ciclo"]
                           },
"fecha_bitacora":
{ Args: { "instante": string }; Returns: string
                           },
"fecha_dia_mes":
{ Args: { "p_fecha": string }; Returns: string
                           },
"fecha_en_llano":
{ Args: { "p_fecha": string }; Returns: string
                           },
"fecha_local":
{ Args: { "instante": string,"zona": string }; Returns: string
                           },
"fecha_merida":
{ Args: { "instante": string }; Returns: string
                           },
"fechas_vistas":
{ Args: { "p_programaciones": (string)[] }; Returns: {
              "programacion_id": string,"vista_en": string
            }[]
                           },
"festivo_visto":
{ Args: { "f": Omit<Database["public"]['Tables']["festivos"]['Row'], Database["public"]['Tables']["festivos"]['ComputedFields']> }; Returns: Json
                           },
"festivos_de":
{ Args: { "p_desde": string,"p_hasta": string }; Returns: {
              "fecha": string,"nombre": string
            }[]
                           },
"festivos_de_fabrica":
{ Args: { "p_anio": number }; Returns: {
              "clave": string,"fecha": string,"nombre": string
            }[]
                           },
"festivos_de_unidad":
{ Args: { "p_desde": string,"p_hasta": string,"p_unidad": string }; Returns: {
              "fecha": string,"nombre": string
            }[]
                           },
"festivos_rango_valido":
{ Args: { "p_desde": string,"p_hasta": string }; Returns: undefined
                           },
"ficha_material":
{ Args: { "w": string }; Returns: string
                           },
"fichas_material":
{ Args: { "t": string }; Returns: (string)[]
                           },
"fin_de_acceso":
{ Args: { "persona": string }; Returns: string
                           },
"fin_de_la_entrega":
{ Args: { "p_corte": string,"p_servicio": string }; Returns: string
                           },
"firma_de_formato":
{ Args: { "p_cirugia": string,"p_estancia": string,"p_servicio": string }; Returns: Json
                           },
"firma_de_hoja":
{ Args: { "p_hoja": string,"p_servicio": string }; Returns: Json
                           },
"firma_ese_dia":
{ Args: { "p_dia": string,"p_persona": string,"p_servicio": string }; Returns: boolean
                           },
"fn_a_cargo_otro_servicio":
{ Args: { "p_estancia": string,"p_motivo": string,"p_servicio"?: string,"p_visto"?: Json }; Returns: Json
                           },
"fn_abrir_archivo":
{ Args: { "p_accion"?: string,"p_archivo": string }; Returns: {
              "bucket": string,"bytes": number,"mime": string,"ruta": string
            }[]
                           },
"fn_abrir_ciclo":
{ Args: { "p_junta"?: string,"p_semana"?: string }; Returns: Json
                           },
"fn_activar_cama":
{ Args: { "p_activa": boolean,"p_cama": string }; Returns: Database["public"]['Tables']["camas"]['Row']
                          SetofOptions: {
        from: "*"
        to: "camas"
        isOneToOne: true
        isSetofReturn: false
      } },
"fn_activar_contrato_material":
{ Args: { "p_activo": boolean,"p_clave"?: string,"p_id": string,"p_version": number,"p_visto"?: Json }; Returns: number
                           },
"fn_activar_empresa_proveedora":
{ Args: { "p_activo": boolean,"p_clave"?: string,"p_id": string,"p_version": number,"p_visto"?: Json }; Returns: number
                           },
"fn_activar_juego_material":
{ Args: { "p_activo": boolean,"p_clave"?: string,"p_id": string,"p_version": number,"p_visto"?: Json }; Returns: number
                           },
"fn_activar_sistema_material":
{ Args: { "p_activo": boolean,"p_clave"?: string,"p_id": string,"p_version": number,"p_visto"?: Json }; Returns: number
                           },
"fn_actualizacion_diaria":
{ Args: { "p_clave_idempotencia"?: string,"p_estancia": string,"p_motivo"?: string,"p_motivo_visto"?: string,"p_nota"?: string,"p_origen"?: string,"p_valor": Database["public"]['Enums']["valor_actualizacion"],"p_visto"?: Json }; Returns: Json
                           },
"fn_actualizar_agregado":
{ Args: { "p_agregado": string,"p_agregado_nuevo": string,"p_clave_idempotencia": string,"p_nss": string }; Returns: Json
                           },
"fn_actualizar_envio":
{ Args: { "p_envio": string,"p_estado": string }; Returns: boolean
                           },
"fn_acusar_entrega":
{ Args: { "p_entrega": string }; Returns: Json
                           },
"fn_agregar_clave_propia":
{ Args: { "p_clave": string,"p_descripcion": string,"p_guardado"?: string,"p_vistas"?: (string)[] }; Returns: Json
                           },
"fn_agregar_contrato_material":
{ Args: { "p_clave"?: string,"p_contrato": Json,"p_empresa": string,"p_grupos": Json,"p_proveedor": Json }; Returns: {
              "contrato_id": string,"empresa_id": string
            }[]
                           },
"fn_agregar_grupos_contrato":
{ Args: { "p_clave"?: string,"p_contrato": string,"p_grupos": Json,"p_version": number }; Returns: number
                           },
"fn_agregar_laboratorio":
{ Args: { "p_clave_idempotencia"?: string,"p_estancia": string,"p_nombre": string,"p_tomado_en"?: string,"p_unidad"?: string,"p_valor": string }; Returns: Database["public"]['Tables']["laboratorios_personalizados"]['Row']
                          SetofOptions: {
        from: "*"
        to: "laboratorios_personalizados"
        isOneToOne: true
        isSetofReturn: false
      } },
"fn_agregar_pedido":
{ Args: { "p_nodo": string,"p_pedidos": Json,"p_visto"?: Json }; Returns: Json
                           },
"fn_agregar_personas":
{ Args: { "p_fin": string,"p_grupo": string,"p_huellas": (string)[],"p_nombres": (string)[],"p_telefonos"?: (string)[] }; Returns: {
              "nombre": string,"orden": number,"persona": string,"vence_en": string,"ya_estaba": boolean
            }[]
                           },
"fn_agregar_personas_colegiada":
{ Args: { "p_personas": Json }; Returns: Json
                           },
"fn_agregar_resultado_pendiente":
{ Args: { "p_clave_idempotencia"?: string,"p_pendiente": string,"p_texto": string }; Returns: Json
                           },
"fn_alta_cama":
{ Args: { "p_identificador": string,"p_orden"?: number }; Returns: Database["public"]['Tables']["camas"]['Row']
                          SetofOptions: {
        from: "*"
        to: "camas"
        isOneToOne: true
        isSetofReturn: false
      } },
"fn_alta_camas":
{ Args: { "p_identificadores": (string)[] }; Returns: number
                           },
"fn_alta_colegiada_en_bloque":
{ Args: { "p_personas": Json }; Returns: {
              "personal_id": string,"referencia": string,"vence_en": string,"ya_existia": boolean
            }[]
                           },
"fn_alta_medico_base":
{ Args: { "p_clave"?: string,"p_entra_al_rol"?: boolean,"p_matricula": string,"p_nombre": string,"p_turno"?: Database["public"]['Enums']["turno_laboral"] }; Returns: string
                           },
"fn_alta_moderador":
{ Args: { "p_clave"?: string,"p_nombre": string }; Returns: string
                           },
"fn_alta_proveedores_en_bloque":
{ Args: { "p_personas": Json }; Returns: {
              "nombre": string,"orden": number,"personal_id": string,"vence_en": string,"ya_estaba": boolean
            }[]
                           },
"fn_alta_residente":
{ Args: { "p_clave"?: string,"p_fin_rotacion"?: string,"p_grado": string,"p_guardia": string,"p_matricula"?: string,"p_nombre": string,"p_rotante"?: boolean }; Returns: string
                           },
"fn_anotar_extension_contrato":
{ Args: { "p_clave"?: string,"p_contrato": string,"p_desde": string,"p_monto": number,"p_nota": string }; Returns: string
                           },
"fn_anotar_pendiente":
{ Args: { "p_clave"?: string,"p_datos": Json }; Returns: Json
                           },
"fn_anotar_suspendida":
{ Args: { "p_ciclo": string,"p_clave"?: string,"p_datos": Json }; Returns: string
                           },
"fn_anular_actualizacion":
{ Args: { "p_actualizacion": string }; Returns: Json
                           },
"fn_anular_archivo":
{ Args: { "p_archivo": string,"p_motivo": string }; Returns: Database["public"]['Tables']["archivos"]['Row']
                          SetofOptions: {
        from: "*"
        to: "archivos"
        isOneToOne: true
        isSetofReturn: false
      } },
"fn_anular_cierre":
{ Args: { "p_cirugia": string,"p_motivo": string }; Returns: Json
                           },
"fn_anular_codigo":
{ Args: { "p_persona": string }; Returns: number
                           },
"fn_anular_compromiso":
{ Args: { "p_clave"?: string,"p_compromiso": string,"p_version"?: number,"p_visto"?: Json }; Returns: undefined
                           },
"fn_anular_excepcion":
{ Args: { "p_excepcion": string }; Returns: undefined
                           },
"fn_anular_extension_contrato":
{ Args: { "p_id": string,"p_version": number }; Returns: undefined
                           },
"fn_anular_festivo":
{ Args: { "p_clave"?: string,"p_festivo": string,"p_version": number,"p_visto"?: Json }; Returns: undefined
                           },
"fn_anular_ingreso":
{ Args: { "p_cirugia"?: Json,"p_estancia": string,"p_motivo"?: string }; Returns: Json
                           },
"fn_anular_laboratorio":
{ Args: { "p_laboratorio": string,"p_motivo"?: string }; Returns: Database["public"]['Tables']["laboratorios"]['Row']
                          SetofOptions: {
        from: "*"
        to: "laboratorios"
        isOneToOne: true
        isSetofReturn: false
      } },
"fn_anular_laboratorio_personalizado":
{ Args: { "p_laboratorio": string,"p_motivo": string }; Returns: Database["public"]['Tables']["laboratorios_personalizados"]['Row']
                          SetofOptions: {
        from: "*"
        to: "laboratorios_personalizados"
        isOneToOne: true
        isSetofReturn: false
      } },
"fn_anular_pendiente":
{ Args: { "p_detalle"?: string,"p_motivo": string,"p_pendiente": string }; Returns: Json
                           },
"fn_anular_suplencia":
{ Args: { "p_id": string }; Returns: undefined
                           },
"fn_anular_suspendida":
{ Args: { "p_suspendida": string }; Returns: undefined
                           },
"fn_anular_valoracion":
{ Args: { "p_motivo"?: string,"p_valoracion": string }; Returns: Database["public"]['Tables']["valoraciones"]['Row']
                          SetofOptions: {
        from: "*"
        to: "valoraciones"
        isOneToOne: true
        isSetofReturn: false
      } },
"fn_anuncio":
{ Args: { "p_clave"?: string,"p_id": string,"p_nuevo": Json,"p_visto"?: Json }; Returns: Json
                           },
"fn_anuncio_del_dia":
{ Args: { "p_clave"?: string,"p_sale": boolean,"p_visto"?: Json }; Returns: Json
                           },
"fn_apagar_columnas_censo":
{ Args: { "p_apagadas": (string)[] }; Returns: Json
                           },
"fn_aplicar_excel_material":
{ Args: { "p_archivo": Json,"p_contrato": string,"p_decisiones": Json,"p_idempotencia": string,"p_renglones": Json,"p_version": number,"p_visto"?: Json }; Returns: {
              "contrato_version": number,"importacion_id": string,"repetido": boolean
            }[]
                           },
"fn_asignados_vistos":
{ Args: { "p_pendientes": (string)[] }; Returns: number
                           },
"fn_asignar_guardia":
{ Args: { "p_clave"?: string,"p_desde"?: string,"p_guardia": string,"p_residente": string,"p_visto"?: Json }; Returns: Json
                           },
"fn_asignar_pendiente":
{ Args: { "p_clave"?: string,"p_para"?: string,"p_pendiente": string }; Returns: Json
                           },
"fn_asignar_tratante_rol":
{ Args: { "p_estancia": string }; Returns: Database["public"]['Tables']["estancias"]['Row']
                          SetofOptions: {
        from: "*"
        to: "estancias"
        isOneToOne: true
        isSetofReturn: false
      } },
"fn_autoriza_de_hoja":
{ Args: { "p_formato_emitido": string }; Returns: Json
                           },
"fn_autorizar_residente":
{ Args: { "p_fin"?: string,"p_grado": string,"p_guardia"?: string,"p_id": string,"p_inicio"?: string,"p_visto"?: Json }; Returns: number
                           },
"fn_autorizar_solicitudes":
{ Args: { "p_ids": (string)[],"p_visto"?: Json }; Returns: number
                           },
"fn_autorizar_solicitudes_colegiada":
{ Args: { "p_ids": (string)[],"p_visto"?: Json }; Returns: number
                           },
"fn_baja_colegiada":
{ Args: { "p_persona": string }; Returns: undefined
                           },
"fn_baja_persona":
{ Args: { "p_cambio"?: number,"p_clave"?: string,"p_persona": string }; Returns: Json
                           },
"fn_baja_proveedor":
{ Args: { "p_persona": string }; Returns: undefined
                           },
"fn_bloquear_ahora":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"fn_cambiar_cama":
{ Args: { "p_cama": string,"p_clave"?: string,"p_de_otro_servicio"?: boolean,"p_estancia": string,"p_intercambiar"?: boolean,"p_version"?: number,"p_visto"?: Json }; Returns: Json
                           },
"fn_cambiar_datos_colegiada":
{ Args: { "p_clave"?: string,"p_grupo": string,"p_nombre": string,"p_persona": string,"p_servicio_origen_nombre": string,"p_visto"?: Json }; Returns: undefined
                           },
"fn_cambiar_datos_proveedor":
{ Args: { "p_clave"?: string,"p_empresa_nombre": string,"p_nombre": string,"p_persona": string,"p_referencia": string,"p_visto"?: Json }; Returns: undefined
                           },
"fn_cambiar_direccion_hospital":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"fn_cambiar_estado":
{ Args: { "p_estado": Database["public"]['Enums']["estado_estancia"],"p_estancia": string,"p_motivo"?: string,"p_sin_cirugia"?: string,"p_version"?: number,"p_visto"?: Json }; Returns: Database["public"]['Tables']["estancias"]['Row']
                          SetofOptions: {
        from: "*"
        to: "estancias"
        isOneToOne: true
        isSetofReturn: false
      } },
"fn_cambiar_fecha_alta":
{ Args: { "p_alta": string,"p_dias"?: number,"p_fecha"?: string }; Returns: Json
                           },
"fn_cambiar_guardia":
{ Args: { "p_clave"?: string,"p_deshace"?: string,"p_guardia": string,"p_residente": string,"p_visto"?: Json }; Returns: Json
                           },
"fn_cambiar_invitacion":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"fn_cambiar_periodo":
{ Args: { "p_clave"?: string,"p_fin": string,"p_inicio": string,"p_residente": string,"p_rotante": boolean,"p_visto"?: Json }; Returns: Json
                           },
"fn_cambiar_pin":
{ Args: { "p_actual": string,"p_nuevo": string }; Returns: Record<string, unknown>
                           },
"fn_cambiar_rotacion":
{ Args: { "p_clave"?: string,"p_fin": string,"p_residente": string,"p_rotante": boolean,"p_visto"?: Json }; Returns: Json
                           },
"fn_cancelar_alta":
{ Args: { "p_alta": string }; Returns: Json
                           },
"fn_cancelar_colegiada":
{ Args: { "p_motivo"?: string,"p_programacion": string,"p_version"?: number }; Returns: Json
                           },
"fn_cancelar_pendiente":
{ Args: { "p_motivo"?: string,"p_pendiente": string }; Returns: Database["public"]['Tables']["pendientes"]['Row']
                          SetofOptions: {
        from: "*"
        to: "pendientes"
        isOneToOne: true
        isSetofReturn: false
      } },
"fn_capturar_bateria":
{ Args: { "p_cirugia"?: string,"p_clave_idempotencia": string,"p_con_hora"?: boolean,"p_contexto"?: Database["public"]['Enums']["contexto_laboratorio"],"p_estancia": string,"p_fijos"?: Json,"p_otros"?: Json,"p_pendiente"?: string,"p_tomado_en": string,"p_visto"?: Json }; Returns: Json
                           },
"fn_capturar_laboratorios":
{ Args: { "p_cirugia"?: string,"p_clave_idempotencia"?: string,"p_contexto"?: Database["public"]['Enums']["contexto_laboratorio"],"p_estancia": string,"p_glucosa"?: number,"p_hb"?: number,"p_plaquetas"?: number,"p_tomado_en"?: string,"p_tp_seg"?: number,"p_tsh"?: number }; Returns: Json
                           },
"fn_capturar_valoracion":
{ Args: { "p_clave_idempotencia"?: string,"p_estancia": string,"p_fecha"?: string,"p_nota"?: string,"p_pendiente"?: string,"p_resultado": Database["public"]['Enums']["resultado_valoracion"],"p_riesgo"?: string,"p_tipo": Database["public"]['Enums']["tipo_valoracion"],"p_visto"?: Json }; Returns: Database["public"]['Tables']["valoraciones"]['Row']
                          SetofOptions: {
        from: "*"
        to: "valoraciones"
        isOneToOne: true
        isSetofReturn: false
      } },
"fn_cargar_colegiada":
{ Args: { "p_cirugia": Json,"p_clave"?: string,"p_inicio": string,"p_motivo"?: string,"p_sala": string }; Returns: Json
                           },
"fn_cerrar_cirugia":
{ Args: { "p_cirugia": string,"p_clave"?: string,"p_datos": Json,"p_via"?: string }; Returns: Json
                           },
"fn_cerrar_colegiada":
{ Args: { "p_ciclo": string,"p_version"?: number }; Returns: Json
                           },
"fn_cerrar_con_fotos":
{ Args: { "p_clave"?: string,"p_fotos": (string)[],"p_nota"?: string,"p_pendiente": string }; Returns: Json
                           },
"fn_cerrar_equipos_de":
{ Args: { "persona": string }; Returns: number
                           },
"fn_cerrar_estudio_de_imagen":
{ Args: { "p_decision": string,"p_motivo"?: string,"p_pendiente": string,"p_texto"?: string }; Returns: Json
                           },
"fn_cerrar_mi_dispositivo":
{ Args: { "sesion": string }; Returns: boolean
                           },
"fn_cerrar_mi_equipo":
{ Args: { "p_sesion": string }; Returns: boolean
                           },
"fn_cerrar_todos_mis_accesos":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"fn_como_sale":
{ Args: { "p_cirugia": string,"p_motivo"?: string,"p_salida": Database["public"]['Enums']["salida_operado"] }; Returns: Json
                           },
"fn_completar_codigo":
{ Args: { "p_cirugia": string,"p_clave"?: string,"p_diagnostico_cie10"?: string,"p_diagnostico_texto"?: string,"p_procedimiento_cie9"?: string,"p_procedimiento_texto"?: string,"p_visto"?: Json }; Returns: Json
                           },
"fn_completar_ingreso":
{ Args: { "p_estancia": string,"p_glucosa"?: number,"p_hb"?: number,"p_impedimentos"?: (string)[],"p_labs_especiales"?: (string)[],"p_labs_tomados_en"?: string,"p_pedir_hb_posquirurgica"?: boolean,"p_plaquetas"?: number,"p_protocolo"?: (string)[],"p_tp_seg"?: number,"p_tsh"?: number }; Returns: Json
                           },
"fn_comprobante_externa":
{ Args: { "p_solicitud": string }; Returns: Json
                           },
"fn_concluir_manejo_conjunto":
{ Args: { "p_clave"?: string,"p_estancia": string }; Returns: Json
                           },
"fn_configurar_alerta_espera_cama":
{ Args: { "p_horas": number }; Returns: number
                           },
"fn_configurar_alerta_fuera":
{ Args: { "p_horas": number }; Returns: number
                           },
"fn_configurar_alerta_pendientes":
{ Args: { "p_horas": number }; Returns: number
                           },
"fn_configurar_corte_entrega":
{ Args: { "p_hora": string }; Returns: string
                           },
"fn_configurar_corte_lab":
{ Args: { "p_clave": string,"p_valor": number }; Returns: Json
                           },
"fn_configurar_cuota_adjuntos":
{ Args: { "p_archivos": number,"p_mb": number }; Returns: Json
                           },
"fn_configurar_formatos":
{ Args: { "p_clave"?: string,"p_config": Json,"p_visto"?: Json }; Returns: Json
                           },
"fn_configurar_identidad":
{ Args: { "p_clave"?: string,"p_identidad": Json,"p_visto"?: Json }; Returns: Json
                           },
"fn_configurar_impreso_censo":
{ Args: { "p_impreso": Json }; Returns: Json
                           },
"fn_configurar_labs_del_pase":
{ Args: { "p_claves": (string)[] }; Returns: Json
                           },
"fn_configurar_limite_censos":
{ Args: { "p_mb": number }; Returns: number
                           },
"fn_configurar_rango_lab":
{ Args: { "p_clave": string,"p_maximo": number,"p_minimo": number }; Returns: Json
                           },
"fn_configurar_servicio":
{ Args: { "p_clave"?: string,"p_nuevo": Json,"p_visto"?: Json }; Returns: Json
                           },
"fn_configurar_tratante_modo":
{ Args: { "p_modo": string }; Returns: string
                           },
"fn_configurar_unidad_pcr":
{ Args: { "p_unidad": string }; Returns: Json
                           },
"fn_configurar_unidades_destino":
{ Args: { "p_unidades": (string)[] }; Returns: Json
                           },
"fn_configurar_vigencia_labs":
{ Args: { "p_dias": number }; Returns: number
                           },
"fn_configurar_vigencias_externa":
{ Args: { "p_clave"?: string,"p_espera": number,"p_laboratorios": number,"p_version"?: number,"p_visto"?: Json,"p_vpa": number,"p_vpo": number }; Returns: Json
                           },
"fn_confirmar_archivo":
{ Args: { "p_archivo": string,"p_sha256": string }; Returns: Database["public"]['Tables']["archivos"]['Row']
                          SetofOptions: {
        from: "*"
        to: "archivos"
        isOneToOne: true
        isSetofReturn: false
      } },
"fn_confirmar_foto":
{ Args: { "p_foto": string }; Returns: string
                           },
"fn_contestar_antecedente":
{ Args: { "p_clave"?: string,"p_confirmado"?: (string)[],"p_estancia": string,"p_ninguna"?: boolean,"p_pregunta": string,"p_respuesta": (string)[],"p_visto"?: Json }; Returns: Json
                           },
"fn_contestar_caso":
{ Args: { "p_caso": string,"p_clave"?: string,"p_texto": string,"p_visto"?: string }; Returns: Json
                           },
"fn_contestar_interconsulta":
{ Args: { "p_clave"?: string,"p_pedidos"?: Json,"p_pendiente": string,"p_respuesta": string,"p_texto"?: string }; Returns: Json
                           },
"fn_contestar_material":
{ Args: { "p_clave"?: string,"p_estancia": string,"p_material"?: string,"p_requiere": boolean,"p_visto"?: Json }; Returns: Json
                           },
"fn_contestar_suspendida":
{ Args: { "p_cirugia": string,"p_clave"?: string,"p_persona": string,"p_texto": string,"p_visto"?: string }; Returns: Json
                           },
"fn_corregir_diagnostico":
{ Args: { "p_complemento": string,"p_diagnostico_cie10": string,"p_estancia": string,"p_lado"?: Database["public"]['Enums']["lado_diagnostico"],"p_version"?: number }; Returns: Json
                           },
"fn_corregir_laboratorio_personalizado":
{ Args: { "p_laboratorio": string,"p_nombre": string,"p_tomado_en"?: string,"p_unidad"?: string,"p_valor": string,"p_version_leida"?: number }; Returns: Database["public"]['Tables']["laboratorios_personalizados"]['Row']
                          SetofOptions: {
        from: "*"
        to: "laboratorios_personalizados"
        isOneToOne: true
        isSetofReturn: false
      } },
"fn_corregir_procedimiento":
{ Args: { "p_clave"?: string,"p_procedimiento_cie9": string,"p_procedimiento_texto": string,"p_programacion": string,"p_visto": Json }; Returns: Json
                           },
"fn_corregir_recomendaciones":
{ Args: { "p_clave_idempotencia"?: string,"p_texto": string,"p_valoracion": string }; Returns: Database["public"]['Tables']["valoraciones"]['Row']
                          SetofOptions: {
        from: "*"
        to: "valoraciones"
        isOneToOne: true
        isSetofReturn: false
      } },
"fn_crear_enlace_persona":
{ Args: { "persona": string }; Returns: string
                           },
"fn_crear_enlace_piso":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"fn_crear_pendiente":
{ Args: { "p_clave"?: string,"p_datos"?: Json,"p_descripcion"?: string,"p_estancia": string,"p_tipo": Database["public"]['Enums']["tipo_pendiente"] }; Returns: Database["public"]['Tables']["pendientes"]['Row']
                          SetofOptions: {
        from: "*"
        to: "pendientes"
        isOneToOne: true
        isSetofReturn: false
      } },
"fn_dar_codigo_pin":
{ Args: { "p_huella": string,"p_persona": string }; Returns: string
                           },
"fn_dar_de_alta":
{ Args: { "p_clave"?: string,"p_dias"?: number,"p_estancia": string,"p_fecha"?: string }; Returns: Json
                           },
"fn_dar_por_entregada":
{ Args: { "p_clave_idempotencia": string }; Returns: Json
                           },
"fn_datos_formato":
{ Args: { "p_estancia": string }; Returns: Json
                           },
"fn_decidir_no_candidato":
{ Args: { "p_clave"?: string,"p_decision": string,"p_decision_vista"?: string,"p_nota"?: string,"p_pasa_a"?: string,"p_pendiente": string }; Returns: Json
                           },
"fn_decidir_no_se_pudo":
{ Args: { "p_clave"?: string,"p_decision": string,"p_decision_vista"?: string,"p_pendiente": string }; Returns: Json
                           },
"fn_decidir_pendiente":
{ Args: { "p_decision": Database["public"]['Enums']["decision_pendiente"],"p_nota"?: string,"p_pendiente": string,"p_visto"?: Json }; Returns: Json
                           },
"fn_decidir_r1":
{ Args: { "p_anio": number,"p_clave"?: string,"p_decision": string,"p_visto"?: Json }; Returns: Json
                           },
"fn_definir_pin":
{ Args: { "prehash": string }; Returns: undefined
                           },
"fn_depurar_censos":
{ Args: { "p_anio": number,"p_descripcion": string,"p_equipo": string,"p_mes": number,"p_palabra": string,"p_pin": string }; Returns: Json
                           },
"fn_desbloquear_con_pin":
{ Args: { "pin_v1"?: string,"prehash"?: string }; Returns: Record<string, unknown>
                           },
"fn_desbloquear_pin":
{ Args: { "persona": string }; Returns: undefined
                           },
"fn_desbloquear_piso":
{ Args: { "persona": string,"pin_v1"?: string,"prehash"?: string }; Returns: Record<string, unknown>
                           },
"fn_descartar_foto_acta":
{ Args: { "p_acta": string,"p_archivo": string }; Returns: undefined
                           },
"fn_descartar_queja":
{ Args: { "p_clave"?: string,"p_descartada": boolean,"p_queja": string,"p_visto"?: Json }; Returns: Json
                           },
"fn_deshacer_antecedente":
{ Args: { "p_clave"?: string,"p_deshace": string,"p_estancia": string,"p_pregunta": string }; Returns: Json
                           },
"fn_deshacer_asignacion":
{ Args: { "p_clave"?: string,"p_pendiente": string,"p_quedo"?: string }; Returns: Json
                           },
"fn_deshacer_bateria":
{ Args: { "p_bateria": string }; Returns: Json
                           },
"fn_deshacer_cambio":
{ Args: { "p_lote": string }; Returns: Json
                           },
"fn_deshacer_cambio_servicio":
{ Args: { "p_cambio": string }; Returns: Json
                           },
"fn_deshacer_clave_propia":
{ Args: { "p_clave": string }; Returns: undefined
                           },
"fn_deshacer_con_fotos":
{ Args: { "p_clave"?: string,"p_pendiente": string }; Returns: Json
                           },
"fn_deshacer_decision":
{ Args: { "p_decision": string }; Returns: Json
                           },
"fn_deshacer_diferir_alta":
{ Args: { "p_diferida": string }; Returns: Json
                           },
"fn_deshacer_donadores":
{ Args: { "p_registro": string }; Returns: undefined
                           },
"fn_deshacer_egreso":
{ Args: { "p_de_otra_persona"?: boolean,"p_egreso"?: string,"p_estancia": string,"p_motivo"?: string }; Returns: Database["public"]['Tables']["estancias"]['Row']
                          SetofOptions: {
        from: "*"
        to: "estancias"
        isOneToOne: true
        isSetofReturn: false
      } },
"fn_deshacer_en_censo":
{ Args: { "p_clave"?: string,"p_deshace": string,"p_estancia": string }; Returns: Json
                           },
"fn_deshacer_en_condiciones":
{ Args: { "p_actualizacion": string }; Returns: Json
                           },
"fn_deshacer_excel_material":
{ Args: { "p_importacion": string,"p_version": number }; Returns: number
                           },
"fn_deshacer_foto":
{ Args: { "p_archivo": string }; Returns: Json
                           },
"fn_deshacer_hecho":
{ Args: { "p_clave"?: string,"p_pendiente": string }; Returns: Json
                           },
"fn_deshacer_inicio_protocolo":
{ Args: { "p_inicio": string }; Returns: Json
                           },
"fn_deshacer_labs_alterados":
{ Args: { "p_excepcion": string }; Returns: Json
                           },
"fn_deshacer_liberar_cama":
{ Args: { "p_salida": string }; Returns: Json
                           },
"fn_deshacer_pedir_revaloracion":
{ Args: { "p_pendiente": string }; Returns: Json
                           },
"fn_deshacer_pendiente":
{ Args: { "p_clave"?: string,"p_pendiente": string }; Returns: Json
                           },
"fn_deshacer_programar_directo":
{ Args: { "p_directa": string }; Returns: Json
                           },
"fn_deshacer_reactivacion":
{ Args: { "p_anterior": string,"p_clave"?: string,"p_visto"?: Json }; Returns: Json
                           },
"fn_deshacer_registro_error":
{ Args: { "p_estancia": string,"p_registro"?: string }; Returns: Json
                           },
"fn_deshacer_respuesta_de_imagen":
{ Args: { "p_pendiente": string }; Returns: Json
                           },
"fn_deshacer_salida_unidad":
{ Args: { "p_que": string,"p_salida": string }; Returns: Json
                           },
"fn_deshacer_sin_operarse":
{ Args: { "p_estancia": string }; Returns: Json
                           },
"fn_deshacer_sin_protocolo":
{ Args: { "p_excepcion": string }; Returns: Json
                           },
"fn_deshacer_suspendida_operada":
{ Args: { "p_cirugia": string }; Returns: Json
                           },
"fn_deshacer_valoracion":
{ Args: { "p_valoracion": string }; Returns: Database["public"]['Tables']["valoraciones"]['Row']
                          SetofOptions: {
        from: "*"
        to: "valoraciones"
        isOneToOne: true
        isSetofReturn: false
      } },
"fn_deshacer_vuelta":
{ Args: { "p_vuelta": string }; Returns: Json
                           },
"fn_desprogramar":
{ Args: { "p_motivo"?: string,"p_programacion": string,"p_version"?: number }; Returns: Json
                           },
"fn_destino_tras_cirugia":
{ Args: { "p_cirugia": string,"p_complemento"?: string,"p_destino": string }; Returns: Json
                           },
"fn_detener_programar":
{ Args: { "p_clave_idempotencia"?: string,"p_motivo": string,"p_pendiente": string,"p_texto"?: string }; Returns: Json
                           },
"fn_diferir_alta":
{ Args: { "p_clave"?: string,"p_estancia": string,"p_grave": boolean,"p_motivo"?: string,"p_pendiente"?: string }; Returns: Json
                           },
"fn_direccion_para_el_paciente":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"fn_editar_adjunto":
{ Args: { "p_adjunto": string,"p_descripcion"?: string,"p_fecha"?: string,"p_modalidad"?: Database["public"]['Enums']["modalidad_estudio"],"p_titulo"?: string,"p_version_leida"?: number }; Returns: Database["public"]['Tables']["adjuntos"]['Row']
                          SetofOptions: {
        from: "*"
        to: "adjuntos"
        isOneToOne: true
        isSetofReturn: false
      } },
"fn_editar_cama":
{ Args: { "p_cama": string,"p_identificador": string,"p_orden"?: number }; Returns: Database["public"]['Tables']["camas"]['Row']
                          SetofOptions: {
        from: "*"
        to: "camas"
        isOneToOne: true
        isSetofReturn: false
      } },
"fn_editar_clave_material":
{ Args: { "p_clave": string,"p_guardado"?: string,"p_nombre_corto": string,"p_oculta": boolean,"p_otros_nombres": (string)[],"p_version": number,"p_visto"?: Json }; Returns: Json
                           },
"fn_editar_pendiente":
{ Args: { "p_clave"?: string,"p_datos": Json,"p_pendiente": string,"p_version"?: number,"p_visto"?: Json }; Returns: Json
                           },
"fn_editar_persona":
{ Args: { "p_campo": string,"p_clave"?: string,"p_persona": string,"p_valor": string,"p_visto"?: Json }; Returns: Json
                           },
"fn_egresar_cambio_servicio":
{ Args: { "p_cama"?: string,"p_cirugia"?: Json,"p_clave"?: string,"p_decisiones"?: Json,"p_egreso_en"?: string,"p_estancia": string,"p_pendientes"?: string,"p_servicio": string,"p_visto"?: Json }; Returns: Json
                           },
"fn_egresar_censo":
{ Args: { "p_ambulancia"?: string,"p_cirugia"?: Json,"p_clave"?: string,"p_decisiones"?: Json,"p_destino"?: string,"p_egreso_en"?: string,"p_estancia": string,"p_medio"?: Database["public"]['Enums']["medio_egreso"],"p_pendientes"?: string,"p_sin_cirugia"?: string,"p_tipo": Database["public"]['Enums']["tipo_egreso"],"p_visto"?: Json }; Returns: Json
                           },
"fn_elegir_servicios_hospital":
{ Args: { "p_clave"?: string,"p_marcados": (string)[],"p_visto"?: Json }; Returns: undefined
                           },
"fn_elegir_tipo_hospital":
{ Args: { "p_clave"?: string,"p_espera"?: number,"p_tipo": Database["public"]['Enums']["tipo_hospital"],"p_visto"?: Json }; Returns: Json
                           },
"fn_emitir_formato":
{ Args: { "p_clave": string,"p_contenido": Json,"p_estancia": string,"p_formato": string,"p_marcar_solicitud"?: boolean,"p_pendiente": string }; Returns: Database["public"]['Tables']["formatos_emitidos"]['Row']
                          SetofOptions: {
        from: "*"
        to: "formatos_emitidos"
        isOneToOne: true
        isSetofReturn: false
      } },
"fn_emitir_hoja_del_dia":
{ Args: { "p_clave"?: string,"p_fecha": string }; Returns: Json
                           },
"fn_emitir_hojas_quirurgicas":
{ Args: { "p_clave"?: string,"p_fecha": string,"p_programaciones"?: (string)[] }; Returns: Json
                           },
"fn_encolar_mensaje":
{ Args: { "p_canal": Database["public"]['Enums']["canal_mensaje"],"p_clave_idempotencia": string,"p_correo_destino"?: string,"p_destinatario_id": string,"p_destinatario_tipo": Database["public"]['Enums']["destinatario_mensaje"],"p_enviar_desde"?: string,"p_notificacion_id"?: string,"p_plantilla": string,"p_servicio_id": string,"p_variables": Json }; Returns: string
                           },
"fn_enlace_de_la_tele":
{ Args: { "p_accion": string,"p_hash"?: string,"p_id"?: string,"p_version"?: number,"p_visto"?: string }; Returns: Json
                           },
"fn_enlace_del_paciente":
{ Args: { "p_accion": string,"p_hash"?: string,"p_id"?: string,"p_version"?: number,"p_visto"?: string }; Returns: Json
                           },
"fn_enlace_envio_automatico":
{ Args: { "p_encendido": boolean }; Returns: boolean
                           },
"fn_entregar_guardia":
{ Args: { "p_clave_idempotencia": string,"p_entrega"?: string,"p_pacientes"?: number,"p_recibe"?: string,"p_secciones"?: Json }; Returns: Json
                           },
"fn_envio_tercer_nivel":
{ Args: { "p_destino"?: string,"p_enviar"?: boolean,"p_estancia": string,"p_fecha"?: string,"p_folio"?: string }; Returns: Database["public"]['Tables']["estancias"]['Row']
                          SetofOptions: {
        from: "*"
        to: "estancias"
        isOneToOne: true
        isSetofReturn: false
      } },
"fn_espera_cama":
{ Args: { "p_aproximada"?: boolean,"p_clave"?: string,"p_desde"?: string,"p_detalle"?: string,"p_estancia": string,"p_lugar"?: string,"p_visto"?: Json }; Returns: Json
                           },
"fn_estado_cuenta":
{ Args: Record<PropertyKey, never>; Returns: {
              "grupo": string,"nombre": string,"personal_id": string,"requiere_segundo_factor": boolean,"suplencia_vigente": boolean,"tiene_passkey": boolean,"titular": boolean,"verificada": boolean,"zona_horaria": string
            }[]
                           },
"fn_estado_de_hojas":
{ Args: { "p_hojas": (string)[] }; Returns: Json
                           },
"fn_estado_sesion":
{ Args: { "p_marcar"?: boolean }; Returns: {
              "ambito": string,"bloqueo_min": number,"compartida": boolean,"estado": string,"nombre_fijo": boolean,"personal_id": string,"personal_nombre": string,"por_persona": boolean,"recordado": boolean,"tiene_passkey": boolean,"tiene_pin": boolean,"tiene_pin_6": boolean,"zona_horaria": string
            }[]
                           },
"fn_estrenar_colegiada":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"fn_estrenar_quirofano":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"fn_fijar_rotacion":
{ Args: { "p_clave"?: string,"p_desde": string,"p_orden": (string)[],"p_visto"?: Json }; Returns: string
                           },
"fn_firma_de_hoja":
{ Args: { "p_formato_emitido": string }; Returns: Json
                           },
"fn_formatos_config":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"fn_formatos_de_estancia":
{ Args: { "p_estancia": string }; Returns: Json
                           },
"fn_generar_anexo":
{ Args: { "p_ciclo": string,"p_clave"?: string }; Returns: Json
                           },
"fn_guardar_apariencia":
{ Args: { "p_apariencia": string,"p_intensidad": number,"p_tema_claro": string }; Returns: {
              "apariencia": string,"intensidad": number,"tema_claro": string
            }[]
                           },
"fn_guardar_ausencia":
{ Args: { "p_clave"?: string,"p_datos": Json,"p_guardias"?: Json,"p_id": string,"p_persona": string,"p_visto"?: Json }; Returns: Json
                           },
"fn_guardar_compromiso":
{ Args: { "p_clave"?: string,"p_compromiso": string,"p_datos": Json,"p_version"?: number,"p_visto"?: Json }; Returns: Json
                           },
"fn_guardar_contrato_material":
{ Args: { "p_anio": number,"p_clave"?: string,"p_desde": string,"p_hasta": string,"p_id": string,"p_monto_maximo": number,"p_monto_minimo": number,"p_numero": string,"p_partida": string,"p_version": number,"p_visto"?: Json }; Returns: number
                           },
"fn_guardar_dias":
{ Args: { "p_actividad": Database["public"]['Enums']["actividad_semanal"],"p_clave"?: string,"p_dias": (number)[],"p_persona": string,"p_visto"?: Json }; Returns: Json
                           },
"fn_guardar_empresa_proveedora":
{ Args: { "p_clave"?: string,"p_contacto": string,"p_correo": string,"p_id": string,"p_nombre": string,"p_telefono": string,"p_version": number,"p_visto"?: Json }; Returns: number
                           },
"fn_guardar_evento":
{ Args: { "p_clave"?: string,"p_datos": Json,"p_id": string,"p_solo_dia"?: string,"p_visto"?: Json }; Returns: Json
                           },
"fn_guardar_excepcion":
{ Args: { "p_asignacion": Database["public"]['Enums']["asignacion_tramo"],"p_fecha": string,"p_motivo": string,"p_sala": string,"p_servicio_hospital": string,"p_turno": Database["public"]['Enums']["turno_quirurgico"] }; Returns: Json
                           },
"fn_guardar_festivo":
{ Args: { "p_cambio": string,"p_clave"?: string,"p_fecha": string,"p_nombre": string,"p_version"?: number,"p_visto"?: Json }; Returns: string
                           },
"fn_guardar_filas_impreso":
{ Args: { "p_filas": Json }; Returns: Json
                           },
"fn_guardar_impreso_censo":
{ Args: { "p_impreso": Json }; Returns: Json
                           },
"fn_guardar_juego_material":
{ Args: { "p_clave"?: string,"p_claves": (string)[],"p_id": string,"p_nombre": string,"p_version": number,"p_visto"?: Json }; Returns: string
                           },
"fn_guardar_junta":
{ Args: { "p_clave"?: string,"p_datos": Json,"p_junta": string,"p_version"?: number,"p_visto"?: Json }; Returns: string
                           },
"fn_guardar_material_usado":
{ Args: { "p_cirugia": string,"p_clave"?: string,"p_datos": Json,"p_version"?: number,"p_visto"?: Json }; Returns: Json
                           },
"fn_guardar_miniatura":
{ Args: { "p_archivo": string,"p_contenido": string }; Returns: undefined
                           },
"fn_guardar_persona_colegiada":
{ Args: { "p_clave"?: string,"p_datos": Json,"p_personal": string,"p_version"?: number,"p_visto"?: Json }; Returns: Json
                           },
"fn_guardar_pestana_censo":
{ Args: { "p_pestana": string }; Returns: string
                           },
"fn_guardar_reglas_residentes":
{ Args: { "p_clave"?: string,"p_datos": Json,"p_visto"?: Json }; Returns: Json
                           },
"fn_guardar_sala":
{ Args: { "p_clave"?: string,"p_datos": Json,"p_sala": string,"p_version": number,"p_visto"?: Json }; Returns: string
                           },
"fn_guardar_semana_tipo":
{ Args: { "p_casillas": Json,"p_sala": string,"p_version": number }; Returns: number
                           },
"fn_guardar_servicio_hospital":
{ Args: { "p_clave"?: string,"p_datos": Json,"p_servicio": string,"p_version": number,"p_visto"?: Json }; Returns: string
                           },
"fn_guardar_sistema_material":
{ Args: { "p_cie9_prefijos": (string)[],"p_clave"?: string,"p_id": string,"p_nombre": string,"p_para": string,"p_region": string,"p_renglones": Json,"p_version": number,"p_visto"?: Json }; Returns: string
                           },
"fn_guardar_turnos":
{ Args: { "p_preparacion": number,"p_turnos": Json,"p_version": number }; Returns: number
                           },
"fn_guardar_vigilar":
{ Args: { "p_estancia": string,"p_etiquetas": (string)[],"p_texto": string }; Returns: Json
                           },
"fn_guardar_vista_censo":
{ Args: { "p_vista": Json }; Returns: Json
                           },
"fn_guardia_activa":
{ Args: { "p_a_su_lugar"?: boolean,"p_activa": boolean,"p_clave"?: string,"p_guardia": string,"p_visto"?: Json }; Returns: Json
                           },
"fn_guardia_crear":
{ Args: { "p_clave"?: string,"p_nombre": string }; Returns: string
                           },
"fn_guardia_renombrar":
{ Args: { "p_clave"?: string,"p_guardia": string,"p_nombre": string,"p_visto"?: Json }; Returns: undefined
                           },
"fn_guardias_iniciar":
{ Args: { "nombres": (string)[],"p_clave"?: string,"p_visto"?: Json }; Returns: (string)[]
                           },
"fn_hoja_del_paciente":
{ Args: { "p_hash": string }; Returns: Json
                           },
"fn_identidad":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"fn_impreso_censo":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"fn_ingresar_paciente":
{ Args: { "p_agregado"?: string,"p_alergias"?: (string)[],"p_anticoagulante"?: boolean,"p_anticoagulante_detalle"?: string,"p_cama"?: string,"p_cama_propia"?: boolean,"p_cirugia_id"?: string,"p_cirujano_id"?: string,"p_clave_idempotencia": string,"p_comorbilidad_otra"?: string,"p_comorbilidades"?: (string)[],"p_corregir_nombre"?: boolean,"p_curp"?: string,"p_diagnostico_cie10"?: string,"p_diagnostico_texto"?: string,"p_edad_al_ingreso"?: number,"p_envio_tercer_nivel"?: boolean,"p_envio_tercer_nivel_en"?: string,"p_envio_tercer_nivel_folio"?: string,"p_estudios_imagen"?: (string)[],"p_fecha_nacimiento"?: string,"p_grave"?: boolean,"p_grave_motivo"?: string,"p_ingreso_en"?: string,"p_lado"?: Database["public"]['Enums']["lado_diagnostico"],"p_manejo_inicial"?: string,"p_medico_tratante_id"?: string,"p_nombre_completo": string,"p_nss"?: string,"p_requiere_protocolo"?: boolean,"p_sexo"?: Database["public"]['Enums']["sexo_paciente"],"p_sin_afiliacion"?: boolean,"p_sin_alergias_conocidas"?: boolean,"p_sin_contestar"?: (string)[],"p_telefono"?: string,"p_tipo_sangre"?: string,"p_tratamiento_requerido"?: string,"p_tratante_suplido"?: boolean,"p_via_ingreso": Database["public"]['Enums']["via_ingreso"],"p_via_ingreso_detalle"?: string }; Returns: Json
                           },
"fn_iniciar_junta":
{ Args: { "p_ciclo": string,"p_version"?: number }; Returns: Json
                           },
"fn_iniciar_protocolo":
{ Args: { "p_clave"?: string,"p_estancia": string,"p_material"?: string,"p_requiere_material"?: boolean,"p_tipos": (string)[],"p_visto"?: Json }; Returns: Json
                           },
"fn_intercambiar":
{ Args: { "p_a": string,"p_b": string,"p_version_a"?: number,"p_version_b"?: number }; Returns: Json
                           },
"fn_intercambiar_colegiada":
{ Args: { "p_a": string,"p_b": string,"p_motivo"?: string,"p_version_a"?: number,"p_version_b"?: number }; Returns: Json
                           },
"fn_invitacion_recibir":
{ Args: { "p_recibe": boolean }; Returns: boolean
                           },
"fn_liberar_cama_fuera":
{ Args: { "p_cama"?: string,"p_clave_idempotencia"?: string,"p_estancia": string,"p_visto"?: Json }; Returns: Json
                           },
"fn_ligar_cirugia":
{ Args: { "p_cirugia": string,"p_estancia": string,"p_version"?: number }; Returns: Json
                           },
"fn_ligar_proveedor_material":
{ Args: { "p_clave"?: string,"p_empresa": string,"p_persona": string,"p_visto"?: Json }; Returns: undefined
                           },
"fn_limite_de_turnos":
{ Args: { "p_clave"?: string,"p_cupo": number,"p_fecha": string,"p_visto"?: Json }; Returns: Json
                           },
"fn_lista_en_tele":
{ Args: { "p_clave"?: string,"p_sale": boolean,"p_visto"?: Json }; Returns: Json
                           },
"fn_manejo_conjunto":
{ Args: { "p_clave"?: string,"p_estancia": string,"p_motivo"?: string,"p_origen"?: string,"p_servicio": string,"p_visto"?: Json }; Returns: Json
                           },
"fn_marcar_actividad":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"fn_marcar_asistencia":
{ Args: { "p_ciclo": string,"p_personal": string,"p_presente": boolean }; Returns: Json
                           },
"fn_marcar_aviso_colegiada":
{ Args: { "p_aviso": string }; Returns: boolean
                           },
"fn_marcar_aviso_proveedor":
{ Args: { "p_aviso": string }; Returns: boolean
                           },
"fn_marcar_cirugia_mayor":
{ Args: { "p_cirugia": string,"p_mayor": boolean }; Returns: Database["public"]['Tables']["cirugias"]['Row']
                          SetofOptions: {
        from: "*"
        to: "cirugias"
        isOneToOne: true
        isSetofReturn: false
      } },
"fn_marcar_equivalencia":
{ Args: { "p_clave"?: string,"p_clave_a": string,"p_clave_b": string,"p_veredicto": string,"p_visto"?: Json }; Returns: Json
                           },
"fn_marcar_grave":
{ Args: { "p_estancia": string,"p_grave": boolean,"p_motivo"?: string,"p_version"?: number,"p_visto"?: Json }; Returns: Database["public"]['Tables']["estancias"]['Row']
                          SetofOptions: {
        from: "*"
        to: "estancias"
        isOneToOne: true
        isSetofReturn: false
      } },
"fn_marcar_impedimentos":
{ Args: { "p_estancia": string,"p_impedimentos": (string)[] }; Returns: Database["public"]['Tables']["estancias"]['Row']
                          SetofOptions: {
        from: "*"
        to: "estancias"
        isOneToOne: true
        isSetofReturn: false
      } },
"fn_marcar_material":
{ Args: { "p_cirugia": string,"p_estado": Database["public"]['Enums']["estado_material"],"p_estancia": string }; Returns: Json
                           },
"fn_marcar_opcion_material":
{ Args: { "p_clave"?: string,"p_estado": string,"p_opcion": string,"p_version"?: number,"p_visto"?: Json }; Returns: Json
                           },
"fn_marcar_pendientes_vistos":
{ Args: { "p_estancia": string }; Returns: number
                           },
"fn_marcar_preparacion":
{ Args: { "p_cirugia": string,"p_hecho"?: boolean,"p_tarea": Database["public"]['Enums']["tarea_preparacion"] }; Returns: Database["public"]['Tables']["cirugia_preparacion"]['Row']
                          SetofOptions: {
        from: "*"
        to: "cirugia_preparacion"
        isOneToOne: true
        isSetofReturn: false
      } },
"fn_marcar_sin_vacaciones":
{ Args: { "p_clave"?: string,"p_desde": string,"p_hasta": string,"p_motivo"?: string }; Returns: Json
                           },
"fn_marcar_solicitud_impresa":
{ Args: { "p_clave"?: string,"p_formato_emitido": string }; Returns: Json
                           },
"fn_marcar_vale_impreso":
{ Args: { "p_cirugia": string,"p_clave"?: string,"p_estancia": string,"p_visto"?: Json }; Returns: Json
                           },
"fn_material_no_requiere":
{ Args: { "p_clave"?: string,"p_estancia": string,"p_visto"?: Json }; Returns: Json
                           },
"fn_mensaje_de_turnos":
{ Args: { "p_clave"?: string,"p_mensaje": string,"p_visto"?: Json }; Returns: Json
                           },
"fn_mesa_adelantar":
{ Args: { "p_adelantar": boolean,"p_clave"?: string,"p_ref_id": string,"p_ref_tipo": string,"p_visto"?: Json }; Returns: Json
                           },
"fn_mesa_agregar_apoyo":
{ Args: { "p_abreviatura"?: string,"p_icono"?: string,"p_nombre": string }; Returns: Json
                           },
"fn_mesa_apartar":
{ Args: { "p_clave"?: string,"p_completo"?: boolean,"p_deshacer"?: Json,"p_duracion_min"?: number,"p_espacio": number,"p_fecha": string,"p_forzar"?: boolean,"p_ref_id": string,"p_ref_tipo": string,"p_sala": string,"p_turno": Database["public"]['Enums']["turno_quirurgico"],"p_visto"?: Json }; Returns: Json
                           },
"fn_mesa_apartar_lote":
{ Args: { "p_clave"?: string,"p_items": Json }; Returns: Json
                           },
"fn_mesa_autorizar":
{ Args: { "p_autorizar": boolean,"p_rechazo"?: string,"p_solicitud": string }; Returns: Json
                           },
"fn_mesa_avisos_vistos":
{ Args: { "p_avisos": (string)[] }; Returns: number
                           },
"fn_mesa_avisos_vistos_1175":
{ Args: { "p_avisos": (string)[] }; Returns: number
                           },
"fn_mesa_completar_codigo":
{ Args: { "p_clave"?: string,"p_diagnostico_cie10"?: string,"p_diagnostico_texto"?: string,"p_procedimiento_cie9"?: string,"p_procedimiento_texto"?: string,"p_ref_id": string,"p_ref_tipo": string,"p_visto"?: Json }; Returns: Json
                           },
"fn_mesa_corregir_procedimiento":
{ Args: { "p_clave"?: string,"p_procedimiento_cie9": string,"p_procedimiento_texto": string,"p_programacion": string,"p_visto": Json }; Returns: Json
                           },
"fn_mesa_decidir":
{ Args: { "p_programacion": string,"p_texto"?: string }; Returns: Json
                           },
"fn_mesa_devolver_tramos":
{ Args: { "p_devolver": Json,"p_sala": string }; Returns: Json
                           },
"fn_mesa_duracion":
{ Args: { "p_clave"?: string,"p_duracion_min": number,"p_forzar"?: boolean,"p_programacion": string,"p_version": number,"p_visto"?: Json }; Returns: Json
                           },
"fn_mesa_guardar_compromiso":
{ Args: { "p_clave"?: string,"p_compromiso": string,"p_datos": Json,"p_version"?: number,"p_visto"?: Json }; Returns: Json
                           },
"fn_mesa_guardar_dias_sala":
{ Args: { "p_abiertos": Json,"p_clave"?: string,"p_sala": string,"p_version"?: number,"p_visto"?: Json }; Returns: Json
                           },
"fn_mesa_guardar_horario":
{ Args: { "p_clave"?: string,"p_horarios": Json,"p_sala": string,"p_version"?: number,"p_visto"?: Json }; Returns: Json
                           },
"fn_mesa_guardar_permitidos":
{ Args: { "p_clave"?: string,"p_devolver"?: Json,"p_sala": string,"p_servicios": Json,"p_todos": boolean,"p_version"?: number,"p_visto"?: Json }; Returns: Json
                           },
"fn_mesa_guardar_permitidos_1187":
{ Args: { "p_sala": string,"p_servicios": Json,"p_todos": boolean,"p_version"?: number }; Returns: Json
                           },
"fn_mesa_guardar_reglas":
{ Args: { "p_clave"?: string,"p_espacios": number,"p_extra_min": number,"p_tiempo_sala"?: number,"p_version"?: number,"p_visto"?: Json }; Returns: Json
                           },
"fn_mesa_guardar_servicio":
{ Args: { "p_clave"?: string,"p_datos": Json,"p_servicio_hospital": string,"p_version"?: number,"p_visto"?: Json }; Returns: Json
                           },
"fn_mesa_liberar":
{ Args: { "p_clave"?: string,"p_deshacer"?: Json,"p_programacion": string,"p_version"?: number,"p_visto"?: Json }; Returns: Json
                           },
"fn_mesa_liberar_oficial":
{ Args: { "p_dias": (string)[] }; Returns: Json
                           },
"fn_mesa_llegue":
{ Args: { "p_ciclo": string }; Returns: Json
                           },
"fn_mesa_mover":
{ Args: { "p_clave"?: string,"p_completo"?: boolean,"p_deshacer"?: Json,"p_espacio": number,"p_fecha": string,"p_forzar"?: boolean,"p_programacion": string,"p_sala": string,"p_turno": Database["public"]['Enums']["turno_quirurgico"],"p_version": number,"p_visto"?: Json }; Returns: Json
                           },
"fn_mesa_no_listo":
{ Args: { "p_decision": string,"p_programacion": string,"p_ref_id"?: string,"p_ref_tipo"?: string,"p_visto"?: Json }; Returns: Json
                           },
"fn_mesa_papel_oficial":
{ Args: { "p_accion"?: string,"p_dias": (string)[],"p_version"?: number }; Returns: Json
                           },
"fn_mesa_pedir_lugar":
{ Args: { "p_clave"?: string,"p_programacion": string,"p_ref_id": string,"p_ref_tipo": string }; Returns: Json
                           },
"fn_mesa_poner_anestesiologo":
{ Args: { "p_clave"?: string,"p_fecha": string,"p_nombre": string,"p_programacion": string,"p_sala": string,"p_turno": Database["public"]['Enums']["turno_quirurgico"],"p_visto"?: Json }; Returns: Json
                           },
"fn_mesa_poner_procedencia":
{ Args: { "p_clave"?: string,"p_procedencia": string,"p_programacion": string,"p_visto"?: Json }; Returns: Json
                           },
"fn_mesa_presente":
{ Args: { "p_ciclo": string,"p_origen"?: string,"p_personal": string,"p_presente": boolean }; Returns: Json
                           },
"fn_mesa_requisitos":
{ Args: { "p_clave"?: string,"p_datos": Json,"p_ref_id": string,"p_ref_tipo": string,"p_version"?: number,"p_visto"?: Json }; Returns: Json
                           },
"fn_mesa_responder_peticion":
{ Args: { "p_acepta": boolean,"p_peticion": string }; Returns: Json
                           },
"fn_mesa_responder_propuesta":
{ Args: { "p_acepta": boolean,"p_programacion": string }; Returns: Json
                           },
"fn_mesa_servicio_otro":
{ Args: { "p_nombre": string }; Returns: Json
                           },
"fn_mesa_subir":
{ Args: { "p_clave"?: string,"p_ref_id": string,"p_ref_tipo": string,"p_subir": boolean,"p_visto"?: Json }; Returns: Json
                           },
"fn_mesa_version_oficial":
{ Args: { "p_dia": string,"p_version": number }; Returns: Json
                           },
"fn_mi_apariencia":
{ Args: Record<PropertyKey, never>; Returns: {
              "apariencia": string,"de_fabrica": boolean,"editable": boolean,"intensidad": number,"tema_claro": string
            }[]
                           },
"fn_mi_vista_censo":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"fn_migrar_mi_equipo":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"fn_modo_aplazar":
{ Args: { "p_clase": string,"p_clave"?: string,"p_motivo"?: string,"p_nota"?: string,"p_pendientes": (string)[] }; Returns: Json
                           },
"fn_modo_latido":
{ Args: { "p_dispositivo": string }; Returns: string
                           },
"fn_modo_soltar":
{ Args: { "p_pendientes": (string)[] }; Returns: number
                           },
"fn_modo_tomar":
{ Args: { "p_pendientes": (string)[],"p_tanda": string }; Returns: Json
                           },
"fn_mover_clave_contrato":
{ Args: { "p_clave"?: string,"p_fila": string,"p_grupo": string,"p_version": number,"p_visto"?: Json }; Returns: number
                           },
"fn_mover_colegiada":
{ Args: { "p_inicio": string,"p_motivo"?: string,"p_programacion": string,"p_sala": string,"p_version"?: number }; Returns: Json
                           },
"fn_mover_junta":
{ Args: { "p_ciclo": string,"p_clave"?: string,"p_junta_en": string,"p_version"?: number,"p_visto"?: Json }; Returns: Json
                           },
"fn_ms_cerrar_fecha":
{ Args: { "p_clave"?: string,"p_fecha": string,"p_motivo"?: string,"p_sala": string,"p_turno"?: Database["public"]['Enums']["turno_quirurgico"],"p_visto"?: Json }; Returns: Json
                           },
"fn_ms_datos":
{ Args: { "p_cirujano"?: string,"p_clave"?: string,"p_notas"?: string,"p_programacion": string,"p_sangre"?: Json,"p_version": number,"p_visto"?: Json }; Returns: Json
                           },
"fn_ms_desprogramar":
{ Args: { "p_clave"?: string,"p_deshacer"?: Json,"p_programacion": string,"p_version"?: number,"p_visto"?: Json }; Returns: Json
                           },
"fn_ms_duracion":
{ Args: { "p_clave"?: string,"p_duracion_min": number,"p_programacion": string,"p_version": number,"p_visto"?: Json }; Returns: Json
                           },
"fn_ms_mover":
{ Args: { "p_clave"?: string,"p_completo"?: boolean,"p_deshacer"?: Json,"p_espacio": number,"p_fecha": string,"p_festivo_ok"?: boolean,"p_programacion": string,"p_sala": string,"p_turno": Database["public"]['Enums']["turno_quirurgico"],"p_version": number,"p_visto"?: Json }; Returns: Json
                           },
"fn_ms_ofrecer":
{ Args: { "p_clave"?: string,"p_ofrecer": boolean,"p_sala": string,"p_version"?: number,"p_visto"?: Json }; Returns: Json
                           },
"fn_ms_ordenar_turno":
{ Args: { "p_clave"?: string,"p_fecha": string,"p_orden": Json,"p_sala": string,"p_turno": Database["public"]['Enums']["turno_quirurgico"],"p_version"?: Json,"p_visto"?: Json }; Returns: Json
                           },
"fn_ms_prestar":
{ Args: { "p_clave"?: string,"p_completo"?: boolean,"p_espacio"?: number,"p_fecha": string,"p_sala": string,"p_turno": Database["public"]['Enums']["turno_quirurgico"],"p_visto"?: Json }; Returns: Json
                           },
"fn_ms_programar":
{ Args: { "p_cirujano"?: string,"p_clave"?: string,"p_codigos"?: Json,"p_completo"?: boolean,"p_deshacer"?: Json,"p_duracion_min"?: number,"p_espacio": number,"p_fecha": string,"p_festivo_ok"?: boolean,"p_notas"?: string,"p_ref_id": string,"p_ref_tipo": string,"p_sala": string,"p_sangre"?: Json,"p_sin_protocolo"?: boolean,"p_turno": Database["public"]['Enums']["turno_quirurgico"],"p_visto"?: Json }; Returns: Json
                           },
"fn_ms_quitar_cierre":
{ Args: { "p_clave"?: string,"p_excepcion": string,"p_version"?: number,"p_visto"?: Json }; Returns: Json
                           },
"fn_ms_recuperar":
{ Args: { "p_clave"?: string,"p_prestamo": string,"p_version"?: number,"p_visto"?: Json }; Returns: Json
                           },
"fn_ms_reprogramar":
{ Args: { "p_cirugia": string,"p_clave"?: string,"p_completo"?: boolean,"p_duracion_min"?: number,"p_espacio": number,"p_fecha": string,"p_festivo_ok"?: boolean,"p_sala": string,"p_sin_protocolo"?: boolean,"p_turno": Database["public"]['Enums']["turno_quirurgico"],"p_visto"?: Json }; Returns: Json
                           },
"fn_ms_restaurar_sala":
{ Args: { "p_clave"?: string,"p_sala": string,"p_visto"?: Json }; Returns: Json
                           },
"fn_no_se_imprimio":
{ Args: { "p_clave": string,"p_solicitud": string }; Returns: Json
                           },
"fn_nombrar_moderador":
{ Args: { "p_persona": string,"p_servicio": string }; Returns: string
                           },
"fn_nombrar_suplente":
{ Args: { "p_clave"?: string,"p_desde": string,"p_hasta": string,"p_persona": string,"p_visto"?: Json }; Returns: Json
                           },
"fn_notificar":
{ Args: { "p_clave_dedupe": string,"p_cuerpo"?: string,"p_destinatario_id"?: string,"p_recurso_id"?: string,"p_recurso_tipo"?: string,"p_servicio_id": string,"p_severidad": Database["public"]['Enums']["severidad_notificacion"],"p_tipo": string,"p_titulo": string }; Returns: string
                           },
"fn_nuevo_codigo_alta":
{ Args: { "p_huella": string,"p_persona": string }; Returns: string
                           },
"fn_olvide_con_passkey":
{ Args: { "prehash": string }; Returns: undefined
                           },
"fn_ordenar_cola":
{ Args: { "p_clave"?: string,"p_cola": string,"p_ids": (string)[],"p_visto"?: Json }; Returns: number
                           },
"fn_ordenar_columnas_censo":
{ Args: { "p_orden": (string)[] }; Returns: Json
                           },
"fn_ordenar_rol":
{ Args: { "orden": (string)[],"p_clave"?: string,"p_visto"?: Json }; Returns: number
                           },
"fn_ordenar_rotacion":
{ Args: { "p_clave"?: string,"p_orden": (string)[],"p_visto"?: Json }; Returns: (string)[]
                           },
"fn_pagina_de_pacientes":
{ Args: { "p_clave"?: string,"p_encendida": boolean,"p_visto": number }; Returns: Json
                           },
"fn_paquete_urgencia":
{ Args: { "p_cirugia": string }; Returns: Json
                           },
"fn_pasa_a_otro_servicio":
{ Args: { "p_cama"?: string,"p_conserva"?: boolean,"p_estancia": string,"p_motivo": string,"p_servicio": string,"p_visto"?: Json }; Returns: Json
                           },
"fn_pasar_a_laboratorios":
{ Args: { "p_anotado_en": string,"p_clave_idempotencia": string,"p_fijos"?: Json,"p_otros"?: Json,"p_pendiente": string,"p_tomado_en": string }; Returns: Json
                           },
"fn_pasar_turno":
{ Args: { "p_clave"?: string,"p_turno"?: string,"p_visto"?: string }; Returns: Json
                           },
"fn_pase_anular_visto":
{ Args: { "p_visto": string }; Returns: Json
                           },
"fn_pase_visto":
{ Args: { "p_aparato"?: string,"p_clave_idempotencia"?: string,"p_estancia": string }; Returns: Json
                           },
"fn_paso_del_turno":
{ Args: { "p_clave"?: string,"p_paso": string,"p_turno": string }; Returns: Json
                           },
"fn_pausar_colegiada":
{ Args: { "p_pausar": boolean }; Returns: Json
                           },
"fn_pedir_entrega":
{ Args: { "p_clave_idempotencia": string,"p_nota": string }; Returns: Json
                           },
"fn_pedir_material":
{ Args: { "p_cirugia": string,"p_clave"?: string,"p_estancia": string,"p_observaciones"?: string,"p_opciones": Json,"p_version"?: number,"p_visto"?: Json }; Returns: Json
                           },
"fn_pedir_material_simple":
{ Args: { "p_clave"?: string,"p_estancia": string,"p_material": string }; Returns: Json
                           },
"fn_pedir_pendiente":
{ Args: { "p_clave"?: string,"p_datos"?: Json,"p_descripcion"?: string,"p_estancia": string,"p_para"?: string,"p_tipo": Database["public"]['Enums']["tipo_pendiente"] }; Returns: Json
                           },
"fn_pedir_revaloracion":
{ Args: { "p_clave"?: string,"p_estancia": string,"p_motivo"?: string,"p_tipo": Database["public"]['Enums']["tipo_valoracion"] }; Returns: Json
                           },
"fn_pendiente_prioritario_crear":
{ Args: { "p_clave"?: string,"p_datos"?: Json,"p_descripcion"?: string,"p_estancia": string,"p_nota"?: string,"p_para"?: string,"p_tipo": Database["public"]['Enums']["tipo_pendiente"] }; Returns: Json
                           },
"fn_pendiente_solicitar":
{ Args: { "p_clave"?: string,"p_pendiente": string }; Returns: Json
                           },
"fn_pendientes_diagnostico":
{ Args: { "p_estancia": string }; Returns: Json
                           },
"fn_poner_foto_acta":
{ Args: { "p_acta": string,"p_archivo": string,"p_clave"?: string,"p_visto"?: Json }; Returns: Json
                           },
"fn_poner_precio_contrato":
{ Args: { "p_clave"?: string,"p_fila": string,"p_precio": number,"p_version": number,"p_visto"?: Json }; Returns: number
                           },
"fn_poner_telefono":
{ Args: { "p_clave"?: string,"p_persona": string,"p_telefono": string,"p_visto"?: Json }; Returns: string
                           },
"fn_preparar_cirugia":
{ Args: { "p_cirugia": string,"p_fecha": string }; Returns: Database["public"]['Tables']["cirugia_preparacion"]['Row']
                          SetofOptions: {
        from: "*"
        to: "cirugia_preparacion"
        isOneToOne: true
        isSetofReturn: false
      } },
"fn_preparar_estudio_de_imagen":
{ Args: { "p_cirugia"?: string,"p_estancia"?: string,"p_tipo": Database["public"]['Enums']["tipo_pendiente"] }; Returns: Json
                           },
"fn_prioridad_dirigir":
{ Args: { "p_para"?: string,"p_prioridad": string }; Returns: Json
                           },
"fn_prioridad_enterado":
{ Args: { "p_avisos": Json }; Returns: number
                           },
"fn_prioridad_marcar":
{ Args: { "p_clave"?: string,"p_nota"?: string,"p_para"?: string,"p_pendiente": string }; Returns: Json
                           },
"fn_prioridad_no_se_pudo":
{ Args: { "p_motivo": string,"p_nota"?: string,"p_prioridad": string }; Returns: Json
                           },
"fn_prioridad_reintentar":
{ Args: { "p_prioridad": string }; Returns: Json
                           },
"fn_prioridad_retirar":
{ Args: { "p_prioridad": string }; Returns: Json
                           },
"fn_prioridad_tomar":
{ Args: { "p_prioridad": string }; Returns: Json
                           },
"fn_prioritaria_externa":
{ Args: { "p_cirugia": string,"p_prioritaria": boolean }; Returns: Json
                           },
"fn_programacion_enlace":
{ Args: { "p_accion": string,"p_hash"?: string,"p_id"?: string,"p_movimiento"?: number,"p_que"?: string,"p_version"?: number,"p_visto"?: string }; Returns: Json
                           },
"fn_programar_con_labs_alterados":
{ Args: { "p_clave_idempotencia"?: string,"p_estancia": string,"p_motivo": string,"p_nota"?: string }; Returns: Json
                           },
"fn_programar_directo":
{ Args: { "p_clave"?: string,"p_estancia": string }; Returns: Json
                           },
"fn_programar_pendiente":
{ Args: { "p_clave"?: string,"p_duracion_min"?: number,"p_inicio": string,"p_pendiente": string,"p_sala": string,"p_version"?: number }; Returns: Json
                           },
"fn_programar_sin_protocolo":
{ Args: { "p_clave_idempotencia"?: string,"p_estancia": string,"p_motivo": string,"p_nota"?: string }; Returns: Json
                           },
"fn_protocolo_propuesto":
{ Args: { "p_estancia": string }; Returns: Json
                           },
"fn_publicar_dia":
{ Args: { "p_fecha": string }; Returns: Json
                           },
"fn_puede_instalar_cuenta":
{ Args: { "persona": string }; Returns: boolean
                           },
"fn_puede_instalar_suplente":
{ Args: { "persona": string }; Returns: boolean
                           },
"fn_quitar_ausencia":
{ Args: { "p_clave"?: string,"p_id": string,"p_visto"?: Json }; Returns: Json
                           },
"fn_quitar_clave_contrato":
{ Args: { "p_clave"?: string,"p_fila": string,"p_version": number,"p_visto"?: Json }; Returns: number
                           },
"fn_quitar_detencion":
{ Args: { "p_detencion": string }; Returns: Json
                           },
"fn_quitar_espera_colegiada":
{ Args: { "persona": string }; Returns: undefined
                           },
"fn_quitar_evento":
{ Args: { "p_clave"?: string,"p_id": string,"p_solo_dia"?: string,"p_visto"?: Json }; Returns: Json
                           },
"fn_quitar_foto":
{ Args: { "p_persona": string }; Returns: boolean
                           },
"fn_quitar_foto_acta":
{ Args: { "p_acta": string,"p_clave"?: string,"p_visto"?: Json }; Returns: undefined
                           },
"fn_quitar_grupo_contrato":
{ Args: { "p_clave"?: string,"p_grupo": string,"p_version": number,"p_visto"?: Json }; Returns: number
                           },
"fn_quitar_huella_aqui":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"fn_quitar_junta":
{ Args: { "p_clave"?: string,"p_junta": string,"p_version"?: number,"p_visto"?: Json }; Returns: undefined
                           },
"fn_quitar_logo":
{ Args: { "p_ranura": string }; Returns: Json
                           },
"fn_quitar_mi_foto":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"fn_quitar_moderador":
{ Args: { "p_enlace"?: string,"p_hash"?: string,"p_id": string,"p_movimiento"?: number,"p_version"?: number,"p_visto"?: string }; Returns: Json
                           },
"fn_quitar_pendiente":
{ Args: { "p_clave"?: string,"p_pendiente": string,"p_version"?: number,"p_visto"?: Json }; Returns: Json
                           },
"fn_quitar_persona_colegiada":
{ Args: { "p_hash"?: string,"p_id"?: string,"p_movimiento"?: number,"p_personal": string,"p_version"?: number,"p_visto"?: string }; Returns: Json
                           },
"fn_quitar_sala":
{ Args: { "p_clave"?: string,"p_sala": string }; Returns: Json
                           },
"fn_quitar_servicio_hospital":
{ Args: { "p_clave"?: string,"p_servicio": string }; Returns: Json
                           },
"fn_quitar_sin_vacaciones":
{ Args: { "p_id": string }; Returns: undefined
                           },
"fn_quitar_turno":
{ Args: { "p_clave"?: string,"p_quitar": boolean,"p_turno": string }; Returns: Json
                           },
"fn_quitar_vale_impreso":
{ Args: { "p_clave": string }; Returns: Json
                           },
"fn_reabrir_manejo_conjunto":
{ Args: { "p_manejo": string }; Returns: Json
                           },
"fn_reactivar_persona":
{ Args: { "p_cambio"?: number,"p_clave"?: string,"p_lugar"?: number,"p_persona": string }; Returns: Json
                           },
"fn_reactivar_rotacion":
{ Args: { "p_clave"?: string,"p_fin": string,"p_guardia"?: string,"p_inicio": string,"p_residente": string,"p_visto"?: Json }; Returns: Json
                           },
"fn_reasignar_medico_tratante":
{ Args: { "p_estancia": string,"p_medico": string }; Returns: Database["public"]['Tables']["estancias"]['Row']
                          SetofOptions: {
        from: "*"
        to: "estancias"
        isOneToOne: true
        isSetofReturn: false
      } },
"fn_rechazar_solicitudes":
{ Args: { "p_ids": (string)[],"p_visto"?: Json }; Returns: number
                           },
"fn_rechazar_solicitudes_colegiada":
{ Args: { "p_ids": (string)[],"p_visto"?: Json }; Returns: number
                           },
"fn_reconstruir_fotos_ocupacion":
{ Args: { "p_desde": string,"p_hasta": string }; Returns: number
                           },
"fn_recordar_este_equipo":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"fn_recorrer":
{ Args: { "p_inicio": string,"p_programacion": string,"p_sala": string,"p_version"?: number }; Returns: Json
                           },
"fn_recorrer_colegiada":
{ Args: { "p_inicio": string,"p_motivo"?: string,"p_programacion": string,"p_sala": string,"p_version"?: number }; Returns: Json
                           },
"fn_registrar_compartido":
{ Args: { "p_archivo": string }; Returns: Json
                           },
"fn_registrar_donadores":
{ Args: { "p_clave"?: string,"p_comentario"?: string,"p_llegaron": number,"p_pendiente": string,"p_visto"?: string }; Returns: Json
                           },
"fn_registrar_envio":
{ Args: { "p_canal": string,"p_estado": string,"p_persona": string,"p_proveedor_id"?: string,"p_tipo": string }; Returns: string
                           },
"fn_registrar_exportacion_censos":
{ Args: { "p_desde": string,"p_hasta": string,"p_tomado_hasta": string }; Returns: Json
                           },
"fn_registrar_impreso":
{ Args: { "p_archivo": string }; Returns: Json
                           },
"fn_registrar_logo":
{ Args: { "p_ranura": string,"p_ruta": string }; Returns: Json
                           },
"fn_registrar_solicitud":
{ Args: { "p_categoria": string,"p_codigo": string,"p_equipo": string,"p_grado": string,"p_id": string,"p_matricula"?: string,"p_nombre": string,"p_prehash": string,"p_rotante": boolean,"p_servicio_hospital"?: string }; Returns: string
                           },
"fn_regresa_ortopedia":
{ Args: { "p_cama"?: string,"p_clave_idempotencia"?: string,"p_estancia": string,"p_misma"?: boolean,"p_nota"?: string }; Returns: Json
                           },
"fn_regresar_a_pendientes":
{ Args: { "p_programacion": string,"p_version"?: number }; Returns: Json
                           },
"fn_regresar_al_censo":
{ Args: { "p_de_otra_persona"?: boolean,"p_egreso"?: string,"p_estancia": string,"p_motivo"?: string }; Returns: Json
                           },
"fn_regresar_evento":
{ Args: { "p_aparte"?: string,"p_dia"?: string,"p_id": string,"p_visto"?: Json }; Returns: Json
                           },
"fn_regreso_a_unidad":
{ Args: { "p_cama"?: string,"p_clave_idempotencia"?: string,"p_en_espera"?: boolean,"p_estancia": string,"p_regreso_en"?: string,"p_visto"?: Json }; Returns: Json
                           },
"fn_reimprimir_formato":
{ Args: { "p_clave": string,"p_formato_emitido": string }; Returns: Database["public"]['Tables']["formatos_emitidos"]['Row']
                          SetofOptions: {
        from: "*"
        to: "formatos_emitidos"
        isOneToOne: true
        isSetofReturn: false
      } },
"fn_reimprimir_hoja_quirurgica":
{ Args: { "p_cirugia": string }; Returns: Json
                           },
"fn_renovar_estudios_externa":
{ Args: { "p_cirugia": string,"p_clave"?: string,"p_fechas": Json,"p_visto"?: Json }; Returns: Json
                           },
"fn_reponer_clave_contrato":
{ Args: { "p_clave"?: string,"p_fila": string,"p_version": number,"p_visto"?: Json }; Returns: number
                           },
"fn_requiere_material":
{ Args: { "p_clave"?: string,"p_estancia": string,"p_requiere": boolean,"p_visto": Json }; Returns: Json
                           },
"fn_requiere_protocolo":
{ Args: { "p_estancia": string,"p_requiere": boolean }; Returns: Database["public"]['Tables']["estancias"]['Row']
                          SetofOptions: {
        from: "*"
        to: "estancias"
        isOneToOne: true
        isSetofReturn: false
      } },
"fn_reservar_adjunto":
{ Args: { "p_bytes": number,"p_descripcion"?: string,"p_estancia": string,"p_fecha"?: string,"p_mime": string,"p_modalidad"?: Database["public"]['Enums']["modalidad_estudio"],"p_paginas"?: number,"p_pendiente"?: string,"p_tipo": Database["public"]['Enums']["tipo_archivo"],"p_titulo"?: string,"p_vista"?: string }; Returns: Json
                           },
"fn_reservar_archivo":
{ Args: { "p_bytes": number,"p_mime": string,"p_recurso_id"?: string,"p_recurso_tipo"?: string,"p_tipo": Database["public"]['Enums']["tipo_archivo"] }; Returns: Database["public"]['Tables']["archivos"]['Row']
                          SetofOptions: {
        from: "*"
        to: "archivos"
        isOneToOne: true
        isSetofReturn: false
      } },
"fn_reservar_archivo_externa":
{ Args: { "p_bytes": number,"p_mime": string,"p_punto": string,"p_solicitud": string }; Returns: Json
                           },
"fn_reservar_archivo_servidor":
{ Args: { "p_bytes": number,"p_mime": string,"p_recurso_id"?: string,"p_recurso_tipo"?: string,"p_servicio": string,"p_tipo": Database["public"]['Enums']["tipo_archivo"] }; Returns: Database["public"]['Tables']["archivos"]['Row']
                          SetofOptions: {
        from: "*"
        to: "archivos"
        isOneToOne: true
        isSetofReturn: false
      } },
"fn_reservar_foto":
{ Args: Record<PropertyKey, never>; Returns: {
              "id": string,"ruta": string
            }[]
                           },
"fn_reservar_foto_acta":
{ Args: { "p_acta": string,"p_bytes": number,"p_mime": string,"p_visto"?: Json }; Returns: Json
                           },
"fn_reservar_hoja_laboratorio":
{ Args: { "p_bateria": string,"p_bytes": number,"p_paginas"?: number }; Returns: Json
                           },
"fn_resolver_cambio":
{ Args: { "p_aprobar": boolean,"p_rechazo"?: string,"p_rechazo_texto"?: string,"p_solicitud": string,"p_version"?: number }; Returns: Json
                           },
"fn_resolver_pendiente":
{ Args: { "p_nota"?: string,"p_pendiente": string }; Returns: Json
                           },
"fn_responder_cirugia":
{ Args: { "p_clave"?: string,"p_estancia": string,"p_material"?: boolean,"p_requiere": boolean,"p_visto"?: Json }; Returns: Json
                           },
"fn_responder_estudio_de_imagen":
{ Args: { "p_aplica": boolean,"p_estado"?: Database["public"]['Enums']["estado_pendiente"],"p_estancia": string,"p_pendiente"?: string,"p_tipo": Database["public"]['Enums']["tipo_pendiente"] }; Returns: Json
                           },
"fn_responder_material":
{ Args: { "p_clave"?: string,"p_fecha": string,"p_no_tengo": (string)[],"p_nota"?: string,"p_solicitud": string,"p_tengo": (string)[],"p_visto"?: Json }; Returns: Json
                           },
"fn_respuestas_de_atencion":
{ Args: { "p_clave"?: string,"p_respuestas": Json,"p_visto"?: Json }; Returns: Json
                           },
"fn_restablecer_pin":
{ Args: { "persona": string }; Returns: undefined
                           },
"fn_restaurar_pendiente":
{ Args: { "p_clave"?: string,"p_pendiente": string,"p_visto"?: Json }; Returns: Json
                           },
"fn_restaurar_rangos_lab":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"fn_restituir_estancia":
{ Args: { "p_estancia": string,"p_motivo"?: string }; Returns: Database["public"]['Tables']["estancias"]['Row']
                          SetofOptions: {
        from: "*"
        to: "estancias"
        isOneToOne: true
        isSetofReturn: false
      } },
"fn_retirar_del_censo":
{ Args: { "p_cirugia"?: Json,"p_estancia": string,"p_motivo": string }; Returns: Json
                           },
"fn_retirar_externa":
{ Args: { "p_cirugia": string,"p_motivo": string,"p_version"?: number }; Returns: Json
                           },
"fn_retirar_por_error":
{ Args: { "p_estancia": string,"p_motivo": string }; Returns: Database["public"]['Tables']["estancias"]['Row']
                          SetofOptions: {
        from: "*"
        to: "estancias"
        isOneToOne: true
        isSetofReturn: false
      } },
"fn_retirar_solicitud":
{ Args: { "p_codigo": string,"p_equipo": string }; Returns: boolean
                           },
"fn_revisar_compromiso":
{ Args: { "p_clave"?: string,"p_compromiso": string,"p_estado": string,"p_version"?: number,"p_visto"?: Json }; Returns: Json
                           },
"fn_revocar_enlace_persona":
{ Args: { "persona": string }; Returns: number
                           },
"fn_sala_renombrar":
{ Args: { "p_clave"?: string,"p_nombre": string,"p_sala": string,"p_visto"?: Json }; Returns: Json
                           },
"fn_sale_de_unidad":
{ Args: { "p_cama"?: string,"p_clave_idempotencia"?: string,"p_destino": string,"p_estancia": string,"p_guarda_cama"?: boolean,"p_motivo": Database["public"]['Enums']["motivo_salida_unidad"],"p_motivo_texto"?: string,"p_salio_en"?: string,"p_visto"?: Json }; Returns: Json
                           },
"fn_salida_operado":
{ Args: { "p_cirugia"?: string,"p_clave"?: string,"p_estancia": string,"p_grave"?: string,"p_motivo"?: string,"p_salida": Database["public"]['Enums']["salida_operado"],"p_visto"?: Json }; Returns: Json
                           },
"fn_se_va_sin_operarse":
{ Args: { "p_estancia": string,"p_motivo": string }; Returns: Json
                           },
"fn_segundo_factor_uso":
{ Args: { "p_renovar"?: boolean }; Returns: {
              "por_tope": boolean,"requerido": boolean,"restante_s": number,"vence_en": string
            }[]
                           },
"fn_serie_cambiar":
{ Args: { "p_accion": string,"p_clave"?: string,"p_frecuencia"?: Database["public"]['Enums']["frecuencia_serie"],"p_serie": string }; Returns: Json
                           },
"fn_serie_crear":
{ Args: { "p_clave"?: string,"p_datos"?: Json,"p_descripcion"?: string,"p_estancia": string,"p_exige_foto"?: boolean,"p_frecuencia"?: Database["public"]['Enums']["frecuencia_serie"],"p_hasta"?: string,"p_hasta_fecha"?: string,"p_para"?: string,"p_prioritario"?: boolean,"p_tipo": Database["public"]['Enums']["tipo_pendiente"],"p_veces"?: number }; Returns: Json
                           },
"fn_series_al_dia":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"fn_solicitar_cambio":
{ Args: { "p_clave"?: string,"p_motivo": string,"p_programacion": string,"p_propuesta": Json,"p_tipo": string }; Returns: Json
                           },
"fn_solicitar_externa":
{ Args: { "p_cirugia": Json,"p_clave": string,"p_incapacidad": Json,"p_material": Json,"p_paciente": Json,"p_protocolo": Json }; Returns: string
                           },
"fn_solicitar_pendiente":
{ Args: { "p_clave"?: string,"p_duracion_min": number,"p_inicio": string,"p_motivo": string,"p_pendiente": string,"p_sala": string }; Returns: Json
                           },
"fn_solicitar_urgencia":
{ Args: { "p_clave": string,"p_datos": Json,"p_paciente": Json }; Returns: string
                           },
"fn_suplente_de_guardia":
{ Args: { "p_clave"?: string,"p_dia": string,"p_residente": string,"p_visto"?: Json }; Returns: Json
                           },
"fn_suspender":
{ Args: { "p_causa": string,"p_cirugia": string,"p_clave"?: string,"p_detalle"?: string,"p_faltan"?: (string)[],"p_que_falta"?: string,"p_tipo": string,"p_via"?: string }; Returns: Json
                           },
"fn_textos_de_incapacidad":
{ Args: { "p_clave"?: string,"p_nuevo": Json,"p_visto"?: Json }; Returns: Json
                           },
"fn_todavia_no_en_condiciones":
{ Args: { "p_pedidos": Json,"p_pendiente": string }; Returns: Json
                           },
"fn_tomar_turno":
{ Args: { "p_canal": Database["public"]['Enums']["canal_turno"],"p_curp": string,"p_motivo": Database["public"]['Enums']["motivo_turno"],"p_nombre": string,"p_nss": string }; Returns: {
              "fecha": string,"numero": number
            }[]
                           },
"fn_turno_jefe":
{ Args: { "p_clave"?: string,"p_curp"?: string,"p_motivo": Database["public"]['Enums']["motivo_turno"],"p_nombre": string,"p_nss"?: string }; Returns: Database["public"]['Tables']["turnos"]['Row']
                          SetofOptions: {
        from: "*"
        to: "turnos"
        isOneToOne: true
        isSetofReturn: false
      } },
"fn_urgencia_del_ingreso":
{ Args: { "p_clave": string,"p_datos": Json,"p_estancia": string }; Returns: Json
                           },
"fn_usar_cama_apartada":
{ Args: { "p_cama": string,"p_clave"?: string,"p_de": string,"p_estancia": string,"p_visto"?: Json }; Returns: Json
                           },
"fn_valoracion_no_apta":
{ Args: { "p_clave"?: string,"p_motivo": string,"p_pasa_a"?: string,"p_pedidos"?: Json,"p_pendiente": string,"p_siguiente": string,"p_visto"?: Json }; Returns: Json
                           },
"fn_ver_miniaturas":
{ Args: { "p_archivos": (string)[] }; Returns: {
              "archivo_id": string,"contenido": string,"falta": boolean,"mime": string
            }[]
                           },
"fn_verificada_con":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"fn_ya_en_condiciones":
{ Args: { "p_clave"?: string,"p_estancia": string,"p_motivo"?: string,"p_motivo_visto"?: string,"p_nota"?: string,"p_visto"?: Json }; Returns: Json
                           },
"formato_de_primer_tiempo":
{ Args: { "p": Omit<Database["public"]['Tables']["pendientes"]['Row'], Database["public"]['Tables']["pendientes"]['ComputedFields']> }; Returns: string
                           },
"formatos_config_fabrica":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"formatos_config_valida":
{ Args: { "p": Json }; Returns: boolean
                           },
"formatos_de_pendiente":
{ Args: { "t": Database["public"]['Enums']["tipo_pendiente"] }; Returns: (string)[]
                           },
"formatos_imprimibles":
{ Args: Record<PropertyKey, never>; Returns: (string)[]
                           },
"foto_acta":
{ Args: { "p_acta": string }; Returns: Json
                           },
"foto_obligatoria":
{ Args: { "p_tipo": Database["public"]['Enums']["tipo_personal"] }; Returns: boolean
                           },
"fotos_de":
{ Args: { "p_personas": (string)[] }; Returns: {
              "personal_id": string,"ruta": string
            }[]
                           },
"fotos_de_pendientes":
{ Args: { "p_estancia": string }; Returns: Json
                           },
"fotos_del_pendiente":
{ Args: { "p_pendiente": string }; Returns: Json
                           },
"fotos_guardadas":
{ Args: { "p_pendiente": string }; Returns: number
                           },
"freno_por_ip":
{ Args: { "p_clave": string,"p_maximo": number,"p_sumar": boolean,"p_ventana": string }; Returns: boolean
                           },
"fuera_de_unidad_json":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']> }; Returns: Json
                           },
"fuera_sin_cama":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']> }; Returns: boolean
                           },
"generar_codigo_telegram_jefe":
{ Args: { "personal": string }; Returns: string
                           },
"generar_codigo_vinculo_telegram":
{ Args: { "p_personal_id": string }; Returns: string
                           },
"glucosa_corte_guardado":
{ Args: { "b": Json }; Returns: number
                           },
"glucosa_de_fabrica_al_dia":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"glucosa_normal":
{ Args: { "p_servicio": string }; Returns: Json
                           },
"glucosa_rango_guardado":
{ Args: { "b": Json }; Returns: Json
                           },
"grupo_contrato_material":
{ Args: { "p_id": string }; Returns: {
              "claves": Json,"contrato_anio": number,"contrato_id": string,"contrato_numero": string,"contrato_version": number,"empresa": string,"empresa_id": string,"id": string,"nombre": string,"otros_grupos": Json,"pasa_en": string,"version": number
            }[]
                           },
"grupo_pendiente":
{ Args: { "tipo": Database["public"]['Enums']["tipo_pendiente"] }; Returns: string
                           },
"grupos_material_disponibles":
{ Args: { "p_contrato"?: string,"p_desde"?: string,"p_hasta"?: string }; Returns: {
              "claves": Json,"de_empresa": string,"duenos": Json,"en_contrato": boolean,"nombre": string
            }[]
                           },
"guardado_ambito":
{ Args: Record<PropertyKey, never>; Returns: Record<string, unknown>
                           },
"guardado_choque":
{ Args: { "p_ahora": Json,"p_columnas": Json,"p_datos": (string)[],"p_pista": string,"p_registro": string,"p_tabla": string }; Returns: undefined
                           },
"guardado_en_hoja":
{ Args: { "p_autoriza": boolean,"p_hoja": string,"p_servicio": string }; Returns: Json
                           },
"guardado_listo":
{ Args: { "p_clave": string,"p_resultado": Json }; Returns: Json
                           },
"guardado_quien":
{ Args: { "p_personal": string }; Returns: Json
                           },
"guardado_repetido":
{ Args: { "p_clave": string,"p_datos": Json,"p_operacion": string }; Returns: Json
                           },
"guardado_ultimo_cambio":
{ Args: { "p_columnas": (string)[],"p_registro": string,"p_tabla": string }; Returns: Json
                           },
"guardados_protegidos":
{ Args: { "p_modulo": string }; Returns: boolean
                           },
"guardar_clave_material":
{ Args: { "p_clave": string,"p_nombre_corto": string,"p_oculta": boolean,"p_otros_nombres": (string)[],"p_version": number }; Returns: number
                           },
"guardar_codigo":
{ Args: { "p": Omit<Database["public"]['Tables']["personal"]['Row'], Database["public"]['Tables']["personal"]['ComputedFields']>,"p_creado_por": string,"p_huella": string,"p_tipo": string }; Returns: string
                           },
"guardar_colegiada":
{ Args: { "p_ahora"?: string,"p_ciclo": string }; Returns: boolean
                           },
"guardar_colegiadas_de_la_unidad":
{ Args: { "p_ahora"?: string,"p_unidad": string }; Returns: number
                           },
"guardar_empresa_material":
{ Args: { "j": Omit<Database["public"]['Tables']["personal"]['Row'], Database["public"]['Tables']["personal"]['ComputedFields']>,"p_contacto": string,"p_correo": string,"p_id": string,"p_nombre": string,"p_telefono": string,"p_version": number }; Returns: string
                           },
"guardar_foto_ocupacion":
{ Args: { "p_fecha": string,"p_reconstruir": boolean,"p_servicio": string }; Returns: boolean
                           },
"guardar_juego_material":
{ Args: { "p_claves": (string)[],"p_id": string,"p_nombre": string,"p_version": number }; Returns: string
                           },
"guardar_programacion_del_servicio":
{ Args: { "p_ahora"?: string,"p_servicio": string }; Returns: boolean
                           },
"guardar_programaciones":
{ Args: { "p_ahora"?: string }; Returns: number
                           },
"guardar_rotacion":
{ Args: { "p_ancla": string,"p_desde": string,"p_orden": (string)[],"servicio": string }; Returns: string
                           },
"guardar_sistema_material":
{ Args: { "p_cie9_prefijos": (string)[],"p_id": string,"p_nombre": string,"p_para": string,"p_region": string,"p_renglones": Json,"p_version": number }; Returns: string
                           },
"guardar_telefono":
{ Args: { "p": Omit<Database["public"]['Tables']["personal"]['Row'], Database["public"]['Tables']["personal"]['ComputedFields']>,"p_autor": string,"p_telefono": string }; Returns: undefined
                           },
"guardia_anterior_del_piso":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"guardia_de":
{ Args: { "dia": string,"persona": string }; Returns: string
                           },
"guardia_de_la_unidad":
{ Args: { "p_instante": string,"p_unidad": string }; Returns: string
                           },
"guardia_del_dia":
{ Args: { "dia": string,"servicio": string }; Returns: {
              "guardia_id": string,"nombre": string,"origen": string
            }[]
                           },
"guardia_desde":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"guardia_en":
{ Args: { "instante"?: string }; Returns: Json
                           },
"guardia_en_llano":
{ Args: { "p_guardia": string }; Returns: string
                           },
"guardia_que_cierra":
{ Args: { "p_corte": string,"p_entrega": string,"p_servicio": string }; Returns: string
                           },
"hace_cuanto":
{ Args: { "p_en": string }; Returns: string
                           },
"hash_pin_ficticio":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"hay_cuenta_ligada":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"hilo_anotar_pelota":
{ Args: { "p_madre": string }; Returns: undefined
                           },
"hilo_contestar_solicitud":
{ Args: { "p_nodo": string }; Returns: Database["public"]['Tables']["pendiente_solicitudes"]['Row']
                          SetofOptions: {
        from: "*"
        to: "pendiente_solicitudes"
        isOneToOne: true
        isSetofReturn: false
      } },
"hilo_crear_pedidos":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']>,"m": Omit<Database["public"]['Tables']["pendientes"]['Row'], Database["public"]['Tables']["pendientes"]['ComputedFields']>,"p_padre": string,"p_pedidos": Json,"p_por": string,"p_vuelta": string }; Returns: Json
                           },
"hilo_decision_de":
{ Args: { "p_vuelta": string }; Returns: Database["public"]['Tables']["valoracion_decisiones"]['Row']
                          SetofOptions: {
        from: "*"
        to: "valoracion_decisiones"
        isOneToOne: true
        isSetofReturn: false
      } },
"hilo_decision_json":
{ Args: { "m": Omit<Database["public"]['Tables']["pendientes"]['Row'], Database["public"]['Tables']["pendientes"]['ComputedFields']> }; Returns: Json
                           },
"hilo_decision_respuesta":
{ Args: { "d": Omit<Database["public"]['Tables']["valoracion_decisiones"]['Row'], Database["public"]['Tables']["valoracion_decisiones"]['ComputedFields']>,"p_extra": Json }; Returns: Json
                           },
"hilo_descendientes":
{ Args: { "p_nodo": string }; Returns: {
              "hijo_id": string,"nivel": number,"padre_id": string,"pedido_en": string,"pedido_id": string,"pedido_por": string,"vuelta_id": string
            }[]
                           },
"hilo_dueno":
{ Args: { "p_estancia": string,"p_tipo": Database["public"]['Enums']["tipo_valoracion"] }; Returns: string
                           },
"hilo_fase":
{ Args: { "p": Omit<Database["public"]['Tables']["pendientes"]['Row'], Database["public"]['Tables']["pendientes"]['ComputedFields']> }; Returns: string
                           },
"hilo_linaje":
{ Args: { "p_madre": string }; Returns: (string)[]
                           },
"hilo_no_se_pudo":
{ Args: { "p": Omit<Database["public"]['Tables']["pendientes"]['Row'], Database["public"]['Tables']["pendientes"]['ComputedFields']> }; Returns: Database["public"]['Tables']["valoracion_decisiones"]['Row']
                          SetofOptions: {
        from: "pendientes"
        to: "valoracion_decisiones"
        isOneToOne: true
        isSetofReturn: false
      } },
"hilo_pelota":
{ Args: { "p": Omit<Database["public"]['Tables']["pendientes"]['Row'], Database["public"]['Tables']["pendientes"]['ComputedFields']>,"p_nivel"?: number }; Returns: Json
                           },
"hilo_quien":
{ Args: { "p": Omit<Database["public"]['Tables']["pendientes"]['Row'], Database["public"]['Tables']["pendientes"]['ComputedFields']> }; Returns: string
                           },
"hilo_respuesta":
{ Args: { "p_hijos": Json,"u": Omit<Database["public"]['Tables']["valoracion_vueltas"]['Row'], Database["public"]['Tables']["valoracion_vueltas"]['ComputedFields']> }; Returns: Json
                           },
"hilo_tomar_madre":
{ Args: { "p_pendiente": string,"v_servicio": string }; Returns: Database["public"]['Tables']["pendientes"]['Row']
                          SetofOptions: {
        from: "*"
        to: "pendientes"
        isOneToOne: true
        isSetofReturn: false
      } },
"hilo_ultima":
{ Args: { "p_nodo": string }; Returns: Json
                           },
"hilo_vuelta_madre":
{ Args: { "p": Omit<Database["public"]['Tables']["pendientes"]['Row'], Database["public"]['Tables']["pendientes"]['ComputedFields']> }; Returns: Database["public"]['Tables']["valoracion_vueltas"]['Row']
                          SetofOptions: {
        from: "pendientes"
        to: "valoracion_vueltas"
        isOneToOne: true
        isSetofReturn: false
      } },
"hilos_de_valoracion":
{ Args: { "p_estancias"?: (string)[] }; Returns: Json
                           },
"hilos_nodos":
{ Args: { "p_estancias": (string)[] }; Returns: Json
                           },
"historial_de":
{ Args: { "registro_id": string,"tabla": string }; Returns: {
              "ambito": string,"antes": Json,"campos": (string)[],"despues": Json,"id": number,"ip": unknown,"navegador": string,"ocurrido_en": string,"operacion": string,"personal_declarado_id": string,"personal_nombre": string,"sesion_id": string
            }[]
                           },
"historial_de_estancia":
{ Args: { "p_antes"?: string,"p_estancia": string,"p_limite"?: number }; Returns: Json
                           },
"historial_pendientes":
{ Args: { "p_estancia": string }; Returns: Json
                           },
"historico_laboratorios":
{ Args: { "p_estancia": string }; Returns: Json
                           },
"hoja_del_dia_contenido":
{ Args: { "p_fecha": string,"p_servicio": string,"p_unidad": string }; Returns: Json
                           },
"hoja_del_dia_entrada":
{ Args: { "p": Omit<Database["public"]['Tables']["programaciones_quirofano"]['Row'], Database["public"]['Tables']["programaciones_quirofano"]['ComputedFields']>,"p_propio": string }; Returns: Json
                           },
"hoja_reemplazada_por":
{ Args: { "p_hoja": string,"p_servicio": string }; Returns: number
                           },
"hoja_transfusion_vigente":
{ Args: { "p_estancia": string,"p_servicio": string }; Returns: Database["public"]['Tables']["pendiente_solicitudes"]['Row']
                          SetofOptions: {
        from: "*"
        to: "pendiente_solicitudes"
        isOneToOne: true
        isSetofReturn: false
      } },
"hora_corte_entrega":
{ Args: { "p_servicio": string }; Returns: string
                           },
"hora_de_texto":
{ Args: { "p": string }; Returns: string
                           },
"horas_demora_alta":
{ Args: { "p_cfg": Json }; Returns: number
                           },
"hospital_de_codigo":
{ Args: { "p_hospital": string }; Returns: string
                           },
"hospital_de_la_colegiada":
{ Args: Record<PropertyKey, never>; Returns: {
              "anfitrion": string,"codigo": string,"hospital": string
            }[]
                           },
"hoy_de_la_unidad":
{ Args: { "p_unidad": string }; Returns: string
                           },
"hoy_del_servicio":
{ Args: { "p_servicio": string }; Returns: string
                           },
"hoy_en_el_piso":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"huella_de_la_pantalla":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"huella_de_quirofano":
{ Args: { "p_desde": string,"p_hasta": string }; Returns: string
                           },
"huella_hoja_quirurgica":
{ Args: { "e": Json }; Returns: string
                           },
"huella_partes":
{ Args: { "p_huella": string }; Returns: Record<string, unknown>
                           },
"identidad_de_la_colegiada":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"identidad_textos_validos":
{ Args: { "p": Json }; Returns: boolean
                           },
"impedimento_de_ingreso":
{ Args: { "c": Omit<Database["public"]['Tables']["cirugias"]['Row'], Database["public"]['Tables']["cirugias"]['ComputedFields']>,"p_complemento"?: string,"p_ingreso": string }; Returns: string
                           },
"impreso_censo_fabrica":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"impreso_censo_valido":
{ Args: { "p": Json }; Returns: boolean
                           },
"impreso_filas_valido":
{ Args: { "p": Json }; Returns: boolean
                           },
"ingreso_tocado":
{ Args: { "c": Omit<Database["public"]['Tables']["cirugias"]['Row'], Database["public"]['Tables']["cirugias"]['ComputedFields']>,"e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']> }; Returns: string
                           },
"ingreso_tras_cirugia":
{ Args: { "c": Omit<Database["public"]['Tables']["cirugias"]['Row'], Database["public"]['Tables']["cirugias"]['ComputedFields']>,"p_complemento"?: string }; Returns: Database["public"]['Tables']["cirugias"]['Row']
                          SetofOptions: {
        from: "*"
        to: "cirugias"
        isOneToOne: true
        isSetofReturn: false
      } },
"ingresos_por_completar":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"iniciar_plazo_transicion":
{ Args: { "p_desde": string,"p_servicio": string }; Returns: string
                           },
"inicio_de_guardia":
{ Args: { "p_dia": string,"p_servicio": string }; Returns: string
                           },
"inicio_del_dia_de_guardia":
{ Args: { "p_dia": string }; Returns: string
                           },
"inicio_dia_alta":
{ Args: { "p_fecha": string,"p_zona": string }; Returns: string
                           },
"inicio_entrega":
{ Args: { "p_corte": string,"p_servicio": string }; Returns: string
                           },
"inicio_guardia_del_relevo":
{ Args: { "p_corte": string,"p_servicio": string }; Returns: string
                           },
"inicio_guardia_unidad":
{ Args: { "p_guardia": string,"p_unidad": string }; Returns: string
                           },
"insertar_archivo":
{ Args: { "p_bytes": number,"p_creado_por": string,"p_mime": string,"p_recurso_id": string,"p_recurso_tipo": string,"p_servicio": string,"p_tipo": Database["public"]['Enums']["tipo_archivo"] }; Returns: Database["public"]['Tables']["archivos"]['Row']
                          SetofOptions: {
        from: "*"
        to: "archivos"
        isOneToOne: true
        isSetofReturn: false
      } },
"instalacion_vigente":
{ Args: { "token": string }; Returns: {
              "nombre": string,"restablecer": boolean
            }[]
                           },
"instalar_avisos_de_cambios":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"instalar_en_vivo":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"instalar_en_vivo_quirofano":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"instante_en_unidad":
{ Args: { "p_fecha": string,"p_minuto": number,"p_unidad": string }; Returns: string
                           },
"instante_quirofano":
{ Args: { "p_fecha": string,"p_minuto": number }; Returns: string
                           },
"instantes_deshechos":
{ Args: { "p_estancia": string,"p_servicio": string }; Returns: (string)[]
                           },
"instantes_deshechos_fila":
{ Args: { "p_estancia": string }; Returns: (string)[][]
                           },
"intento_de_codigo":
{ Args: { "p_equipo": string,"p_huella": string,"p_unidad": string }; Returns: undefined
                           },
"invitacion_de_codigo":
{ Args: { "p_codigo": string }; Returns: {
              "hospital": string,"hospital_codigo": string,"lleno": boolean,"recibe": boolean,"servicio": string
            }[]
                           },
"invitacion_de_mi_servicio":
{ Args: Record<PropertyKey, never>; Returns: {
              "codigo": string,"esperan": number,"recibe": boolean
            }[]
                           },
"invitacion_vigente_de_codigo":
{ Args: { "p_codigo": string }; Returns: unknown
                          SetofOptions: {
        from: "*"
        to: "invitaciones_registro"
        isOneToOne: true
        isSetofReturn: false
      } },
"jefatura_de_hoy":
{ Args: { "p_servicio": string }; Returns: Record<string, unknown>
                           },
"jefatura_de_la_sesion":
{ Args: Record<PropertyKey, never>; Returns: Database["public"]['Tables']["personal"]['Row']
                          SetofOptions: {
        from: "*"
        to: "personal"
        isOneToOne: true
        isSetofReturn: false
      } },
"jefe":
{ Args: Record<PropertyKey, never>; Returns: Database["public"]['Tables']["personal"]['Row']
                          SetofOptions: {
        from: "*"
        to: "personal"
        isOneToOne: true
        isSetofReturn: false
      } },
"jefe_con_zona":
{ Args: Record<PropertyKey, never>; Returns: {
              "jefe": Database["public"]['Tables']["personal"]['Row'],"zona_horaria": string
            }[]
                           },
"juegos_material":
{ Args: Record<PropertyKey, never>; Returns: {
              "activo": boolean,"claves": Json,"id": string,"nombre": string,"sistemas": number,"version": number
            }[]
                           },
"juicio_para_programar":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']> }; Returns: Json
                           },
"lab_canonico":
{ Args: { "p": string }; Returns: string
                           },
"lab_capilar_en":
{ Args: { "p": string }; Returns: number
                           },
"lab_clave_de_nombre":
{ Args: { "p": string }; Returns: string
                           },
"lab_dias_restantes":
{ Args: { "p_ahora": string,"p_dias": number,"p_tomado_en": string }; Returns: number
                           },
"lab_es_capilar":
{ Args: { "p": string }; Returns: boolean
                           },
"lab_especial_completo":
{ Args: { "p_datos": Json }; Returns: boolean
                           },
"lab_especial_con_otros":
{ Args: { "b": Omit<Database["public"]['Tables']["baterias_laboratorio"]['Row'], Database["public"]['Tables']["baterias_laboratorio"]['ComputedFields']>,"p_de": Json,"p_pendiente": string }; Returns: undefined
                           },
"lab_especial_resumen":
{ Args: { "p_datos": Json }; Returns: string
                           },
"lab_frase":
{ Args: { "n": string }; Returns: (string)[]
                           },
"lab_leer":
{ Args: { "p": string }; Returns: Json
                           },
"lab_limite":
{ Args: { "p_clave": string,"p_unidad_pcr": string }; Returns: unknown
                           },
"lab_limite_corte":
{ Args: { "p_clave": string }; Returns: unknown
                           },
"lab_nombre_normal":
{ Args: { "p": string }; Returns: string
                           },
"lab_otro_motivo":
{ Args: { "p_nombre": string,"p_valor": string }; Returns: string
                           },
"lab_otro_valido":
{ Args: { "p_confirmado"?: boolean,"p_nombre": string,"p_nombre_antes"?: string,"p_valor": string,"p_valor_antes"?: string }; Returns: undefined
                           },
"lab_parte_pasada_por":
{ Args: { "p_anotado_en": string,"p_parte": string,"p_pendiente": string,"p_servicio": string }; Returns: string
                           },
"lab_partes_en_texto":
{ Args: { "p": Omit<Database["public"]['Tables']["pendientes"]['Row'], Database["public"]['Tables']["pendientes"]['ComputedFields']> }; Returns: {
              "anotado_en": string,"anotado_por": string,"orden": number,"parte": string,"solo_foto": boolean
            }[]
                           },
"lab_pedido_completo":
{ Args: { "p_datos": Json,"p_descripcion": string }; Returns: Json
                           },
"lab_pendiente_falta":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']>,"p": Omit<Database["public"]['Tables']["pendientes"]['Row'], Database["public"]['Tables']["pendientes"]['ComputedFields']> }; Returns: (string)[]
                           },
"lab_pendiente_respuesta":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']>,"p_pendiente": string,"p_ya": Json }; Returns: Json
                           },
"lab_personalizado_json":
{ Args: { "l": Omit<Database["public"]['Tables']["laboratorios_personalizados"]['Row'], Database["public"]['Tables']["laboratorios_personalizados"]['ComputedFields']> }; Returns: Json
                           },
"lab_personalizado_validar":
{ Args: { "p_ingreso": string,"p_nombre": string,"p_tomado_en": string,"p_unidad": string,"p_valor": string }; Returns: undefined
                           },
"lab_piezas":
{ Args: { "p": string }; Returns: (string)[]
                           },
"lab_responde_a":
{ Args: { "p_nombre": string,"p_pedido": string }; Returns: boolean
                           },
"lab_sin_relleno":
{ Args: { "p": string }; Returns: string
                           },
"lab_sin_unidades":
{ Args: { "p": string }; Returns: string
                           },
"lab_solo_de_sangre":
{ Args: { "p": string }; Returns: string
                           },
"lab_texto_de_cierre":
{ Args: { "p_datos": Json,"p_nota": string }; Returns: string
                           },
"lab_unidad_de":
{ Args: { "p_clave": string,"p_unidad": string }; Returns: string
                           },
"lab_valor_nombra":
{ Args: { "p": string }; Returns: (string)[]
                           },
"laboratorios_personalizados_de":
{ Args: { "p_estancia": string,"p_incluir_anulados"?: boolean }; Returns: Json
                           },
"labs_abiertos":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']>,"p_sin": string }; Returns: Json
                           },
"labs_alterados_con":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']> }; Returns: Json
                           },
"labs_alterados_de":
{ Args: { "p_estancia": string }; Returns: Json
                           },
"labs_alterados_json":
{ Args: { "p_cfg": Json,"p_labs": Json }; Returns: Json
                           },
"labs_claves":
{ Args: Record<PropertyKey, never>; Returns: (string)[]
                           },
"labs_de_fabrica":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"labs_en_texto":
{ Args: { "p_estancia": string }; Returns: Json
                           },
"labs_excepcion_terminar":
{ Args: { "p_estancia": string }; Returns: undefined
                           },
"labs_excepcion_vigente":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']> }; Returns: Json
                           },
"labs_exigir_jefe":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"labs_graves":
{ Args: { "cfg": Json,"labs": Json }; Returns: Json
                           },
"labs_graves_motivos":
{ Args: { "cfg": Json,"labs": Json }; Returns: Json
                           },
"labs_prequirurgicos_completos":
{ Args: { "p_estancia": string }; Returns: boolean
                           },
"labs_ultimos":
{ Args: { "p_estancia": string }; Returns: Json
                           },
"labs_ultimos_de":
{ Args: { "p_estancias": (string)[] }; Returns: {
              "estancia_id": string,"ultimos": Json
            }[]
                           },
"lado_de_cirugia":
{ Args: { "c": Omit<Database["public"]['Tables']["cirugias"]['Row'], Database["public"]['Tables']["cirugias"]['ComputedFields']> }; Returns: Database["public"]['Enums']["lado_diagnostico"]
                           },
"lado_de_texto":
{ Args: { "t": string }; Returns: Database["public"]['Enums']["lado_diagnostico"]
                           },
"le_falta_su_foto":
{ Args: { "p": Omit<Database["public"]['Tables']["pendientes"]['Row'], Database["public"]['Tables']["pendientes"]['ComputedFields']> }; Returns: boolean
                           },
"lector_de_material":
{ Args: Record<PropertyKey, never>; Returns: Record<string, unknown>
                           },
"lectores_de_tipo_archivo":
{ Args: { "t": Database["public"]['Enums']["tipo_archivo"] }; Returns: (string)[]
                           },
"lecturas_del_servicio":
{ Args: { "desde"?: string,"hasta"?: string,"limite"?: number }; Returns: {
              "accion": "ver"|"exportar"|"reimprimir"|"compartir"|"miniatura"|"imprimir","ambito": string,"id": number,"ip": unknown,"navegador": string,"objeto_id": string,"objeto_tipo": string,"ocurrido_en": string,"personal_declarado_id": string,"personal_nombre": string,"sesion_id": string
            }[]
                           },
"leer_por_cambios":
{ Args: { "p_activo": boolean,"p_modulo": string,"p_servicio": string }; Returns: undefined
                           },
"liberar_frenos_de_persona":
{ Args: { "p_persona": string,"p_unidad": string }; Returns: undefined
                           },
"libre_desde":
{ Args: { "p_clave": string,"p_maximo": number }; Returns: string
                           },
"ligar_cuenta":
{ Args: { "persona": string,"usuario": string }; Returns: undefined
                           },
"limite_bytes_bucket":
{ Args: { "bucket": string }; Returns: number
                           },
"limite_bytes_foto_perfil":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"limite_bytes_logo":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"limite_bytes_tipo_archivo":
{ Args: { "t": Database["public"]['Enums']["tipo_archivo"] }; Returns: number
                           },
"limite_censos_mb":
{ Args: { "p_servicio": string }; Returns: number
                           },
"limite_entrega":
{ Args: { "p_corte": string,"p_servicio": string }; Returns: string
                           },
"limpiar_guardados_recibidos":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"limpiar_registro_de_cambios":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"limpiar_registro_del_servicio":
{ Args: { "p_servicio": string }; Returns: number
                           },
"lista_como_quedo":
{ Args: { "p_ahora": (string)[],"p_dejo": (string)[],"p_nueva": (string)[],"p_visto": (string)[] }; Returns: boolean
                           },
"lista_diagnosticos_frecuentes":
{ Args: { "p_servicio": string }; Returns: {
              "cie10": string,"orden": number
            }[]
                           },
"lista_en_llano":
{ Args: { "p_partes": (string)[] }; Returns: string
                           },
"lista_por_confirmar":
{ Args: { "p_ahora": (string)[],"p_columnas"?: Json,"p_confirmado"?: (string)[],"p_dato": string,"p_modulo": string,"p_nueva": (string)[],"p_registro": string,"p_tabla": string,"p_visto": (string)[] }; Returns: (string)[]
                           },
"lista_protegida":
{ Args: { "p_ahora": (string)[],"p_modulo": string,"p_nueva": (string)[],"p_visto": (string)[] }; Returns: (string)[]
                           },
"lista_regresar":
{ Args: { "p_ahora": (string)[],"p_antes": (string)[],"p_quedo": (string)[] }; Returns: (string)[]
                           },
"lista_sigue":
{ Args: { "p_ahora": (string)[],"p_nueva": (string)[],"p_visto": (string)[] }; Returns: boolean
                           },
"llaves_contenido_formato":
{ Args: { "p_formato": string }; Returns: (string)[]
                           },
"llegada_urgencias":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']> }; Returns: string
                           },
"llegada_urgencias_aproximada":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']> }; Returns: boolean
                           },
"llegada_urgencias_fila":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']> }; Returns: Database["public"]['Tables']["esperas_de_cama"]['Row'][]
                          SetofOptions: {
        from: "estancias"
        to: "esperas_de_cama"
        isOneToOne: false
        isSetofReturn: true
      } },
"lo_cerro_el_egreso":
{ Args: { "p": Omit<Database["public"]['Tables']["pendientes"]['Row'], Database["public"]['Tables']["pendientes"]['ComputedFields']>,"p_captura": string }; Returns: boolean
                           },
"lo_que_dice_el_cierre":
{ Args: { "c": Omit<Database["public"]['Tables']["cirugias"]['Row'], Database["public"]['Tables']["cirugias"]['ComputedFields']> }; Returns: Json
                           },
"lugar_ahora":
{ Args: { "p": Omit<Database["public"]['Tables']["programaciones_quirofano"]['Row'], Database["public"]['Tables']["programaciones_quirofano"]['ComputedFields']>,"p_visto": Json }; Returns: Json
                           },
"lugar_json":
{ Args: { "p_completo": boolean,"p_espacio": number,"p_fecha": string,"p_sala": string,"p_turno": Database["public"]['Enums']["turno_quirurgico"] }; Returns: Json
                           },
"lugar_visto":
{ Args: { "p_visto": Json }; Returns: Json
                           },
"lunes_de":
{ Args: { "p_fecha": string }; Returns: string
                           },
"manejador_webauthn":
{ Args: { "p_sesion": string }; Returns: string
                           },
"manejo_conjunto_iniciar":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']>,"p_clave"?: string,"p_motivo": string,"p_origen": string,"p_servicio": string }; Returns: Database["public"]['Tables']["manejos_conjuntos"]['Row']
                          SetofOptions: {
        from: "*"
        to: "manejos_conjuntos"
        isOneToOne: true
        isSetofReturn: false
      } },
"manejo_conjunto_json":
{ Args: { "m": Omit<Database["public"]['Tables']["manejos_conjuntos"]['Row'], Database["public"]['Tables']["manejos_conjuntos"]['ComputedFields']> }; Returns: Json
                           },
"mantener_accesos":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"mantener_accesos_de_la_hora":
{ Args: { "p_ahora"?: string }; Returns: number
                           },
"mantener_accesos_servicio":
{ Args: { "p_servicio": string }; Returns: number
                           },
"mantener_registro_servicio":
{ Args: { "p_servicio": string }; Returns: number
                           },
"marcar_enviado":
{ Args: { "p_id": string,"p_toma_id"?: string }; Returns: boolean
                           },
"marcar_fallido":
{ Args: { "p_definitivo"?: boolean,"p_error": string,"p_id": string,"p_toma_id"?: string }; Returns: Database["public"]['Enums']["estado_mensaje"]
                           },
"marcar_segundo_factor":
{ Args: { "sesion_auth": string,"usuario": string }; Returns: undefined
                           },
"material_al_anular_cierre":
{ Args: { "p_cirugia": string,"p_estancia": string,"p_servicio": string }; Returns: number
                           },
"material_al_dia":
{ Args: { "p_solicitud": string }; Returns: undefined
                           },
"material_al_operar":
{ Args: { "c": Omit<Database["public"]['Tables']["cirugias"]['Row'], Database["public"]['Tables']["cirugias"]['ComputedFields']>,"p_quien": string }; Returns: number
                           },
"material_al_quitar_cirugia":
{ Args: { "p_cirugia": string }; Returns: string
                           },
"material_al_regresar_cirugia":
{ Args: { "p_cirugia": string }; Returns: string
                           },
"material_apartados":
{ Args: { "c": Omit<Database["public"]['Tables']["cirugias"]['Row'], Database["public"]['Tables']["cirugias"]['ComputedFields']>,"e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']> }; Returns: (string)[]
                           },
"material_cerrar_de_operados":
{ Args: { "p_servicio": string }; Returns: number
                           },
"material_claves_de_empresa":
{ Args: { "p_empresa": string,"p_servicio": string,"p_solicitud": string }; Returns: Database["public"]['Tables']["solicitud_material_claves"]['Row'][]
                          SetofOptions: {
        from: "*"
        to: "solicitud_material_claves"
        isOneToOne: false
        isSetofReturn: true
      } },
"material_con_fecha_de_empresa":
{ Args: { "p_desde": string,"p_empresa": string,"p_hasta": string,"p_hoy": string,"p_servicio": string,"p_unidad": string }; Returns: {
              "cirugia_id": string,"fecha": string,"fin": string,"inicio": string,"solicitud_id": string,"turno": Database["public"]['Enums']["turno_quirurgico"],"urgencia": boolean
            }[]
                           },
"material_contestado_de":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']> }; Returns: Json
                           },
"material_cuando":
{ Args: { "m": Omit<Database["public"]['Tables']["solicitudes_material"]['Row'], Database["public"]['Tables']["solicitudes_material"]['ComputedFields']> }; Returns: Record<string, unknown>
                           },
"material_de_estancia":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']> }; Returns: Json
                           },
"material_desde":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']> }; Returns: string
                           },
"material_destino":
{ Args: { "p_cirugia": string,"p_estancia": string,"p_servicio": string,"p_unidad": string }; Returns: Record<string, unknown>
                           },
"material_dia_sin_fecha":
{ Args: { "p_servicio": string }; Returns: string
                           },
"material_dicho":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']> }; Returns: Json
                           },
"material_es_llegada":
{ Args: { "p": Omit<Database["public"]['Tables']["pendientes"]['Row'], Database["public"]['Tables']["pendientes"]['ComputedFields']> }; Returns: boolean
                           },
"material_espera":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']> }; Returns: Database["public"]['Tables']["solicitudes_material"]['Row']
                          SetofOptions: {
        from: "estancias"
        to: "solicitudes_material"
        isOneToOne: true
        isSetofReturn: false
      } },
"material_espera_a":
{ Args: { "c": Omit<Database["public"]['Tables']["cirugias"]['Row'], Database["public"]['Tables']["cirugias"]['ComputedFields']>,"e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']> }; Returns: Database["public"]['Tables']["solicitudes_material"]['Row']
                          SetofOptions: {
        from: "*"
        to: "solicitudes_material"
        isOneToOne: true
        isSetofReturn: false
      } },
"material_esperan":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']> }; Returns: Database["public"]['Tables']["solicitudes_material"]['Row'][]
                          SetofOptions: {
        from: "estancias"
        to: "solicitudes_material"
        isOneToOne: false
        isSetofReturn: true
      } },
"material_estado_de":
{ Args: { "c": Omit<Database["public"]['Tables']["cirugias"]['Row'], Database["public"]['Tables']["cirugias"]['ComputedFields']>,"e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']>,"m": Omit<Database["public"]['Tables']["solicitudes_material"]['Row'], Database["public"]['Tables']["solicitudes_material"]['ComputedFields']> }; Returns: string
                           },
"material_firma_del_vale":
{ Args: { "p_cirugia": string,"p_estancia": string,"p_firma": Json,"p_servicio": string }; Returns: Json
                           },
"material_firma_opcion":
{ Args: { "p_renglones": Json,"p_sistema": string }; Returns: string
                           },
"material_folio":
{ Args: { "p_folio": number }; Returns: string
                           },
"material_impresion_mia":
{ Args: { "p": Omit<Database["public"]['Tables']["solicitud_material_pedidos"]['Row'], Database["public"]['Tables']["solicitud_material_pedidos"]['ComputedFields']> }; Returns: string
                           },
"material_motivo_no_cambia":
{ Args: { "c": Omit<Database["public"]['Tables']["cirugias"]['Row'], Database["public"]['Tables']["cirugias"]['ComputedFields']>,"e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']>,"m": Omit<Database["public"]['Tables']["solicitudes_material"]['Row'], Database["public"]['Tables']["solicitudes_material"]['ComputedFields']>,"p_servicio": string }; Returns: string
                           },
"material_nace_llegada":
{ Args: { "p_detencion": string,"s": Omit<Database["public"]['Tables']["pendiente_solicitudes"]['Row'], Database["public"]['Tables']["pendiente_solicitudes"]['ComputedFields']> }; Returns: string
                           },
"material_nombre_con_medida":
{ Args: { "p_medida": string,"p_nombre": string }; Returns: string
                           },
"material_nombre_de":
{ Args: { "p_clave": string,"p_servicio": string }; Returns: string
                           },
"material_nota_de_vale":
{ Args: { "p_folio": number }; Returns: string
                           },
"material_opciones_de_empresa":
{ Args: { "p_empresa": string,"p_servicio": string,"p_solicitud": string }; Returns: Json
                           },
"material_opciones_validas":
{ Args: { "p_opciones": Json,"p_servicio": string,"p_unidad": string }; Returns: Json
                           },
"material_otros":
{ Args: { "c": Omit<Database["public"]['Tables']["cirugias"]['Row'], Database["public"]['Tables']["cirugias"]['ComputedFields']>,"e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']>,"p_principal": string }; Returns: Json
                           },
"material_paciente_para_proveedor":
{ Args: { "p_servicio": string,"p_solicitud": string }; Returns: Json
                           },
"material_pedido_de":
{ Args: { "p_servicio": string,"p_solicitud": string }; Returns: Database["public"]['Tables']["solicitud_material_pedidos"]['Row']
                          SetofOptions: {
        from: "*"
        to: "solicitud_material_pedidos"
        isOneToOne: true
        isSetofReturn: false
      } },
"material_pedido_protegido":
{ Args: { "m": Omit<Database["public"]['Tables']["solicitudes_material"]['Row'], Database["public"]['Tables']["solicitudes_material"]['ComputedFields']>,"p": Omit<Database["public"]['Tables']["solicitud_material_pedidos"]['Row'], Database["public"]['Tables']["solicitud_material_pedidos"]['ComputedFields']>,"p_obs": string,"p_opciones": Json,"p_repetida": boolean,"p_servicio": string,"p_visto": Json }; Returns: Record<string, unknown>
                           },
"material_pendiente_de_detencion":
{ Args: { "p_detencion": string,"p_estancia": string,"p_servicio": string,"p_unidad": string }; Returns: Json
                           },
"material_poner_opciones":
{ Args: { "m": Omit<Database["public"]['Tables']["solicitudes_material"]['Row'], Database["public"]['Tables']["solicitudes_material"]['ComputedFields']>,"p_opciones": Json,"p_quien": string }; Returns: number
                           },
"material_quitar_pendientes":
{ Args: { "p_estancia": string,"p_servicio": string }; Returns: undefined
                           },
"material_recalcular":
{ Args: { "p_solicitud": string }; Returns: Database["public"]['Tables']["solicitudes_material"]['Row']
                          SetofOptions: {
        from: "*"
        to: "solicitudes_material"
        isOneToOne: true
        isSetofReturn: false
      } },
"material_reconfirmar":
{ Args: { "p_servicio": string,"p_solicitud": string }; Returns: undefined
                           },
"material_renglones_de":
{ Args: { "p_opcion": string,"p_servicio": string }; Returns: Json
                           },
"material_repetir_no":
{ Args: { "p_estancia": string,"p_servicio": string }; Returns: undefined
                           },
"material_resolver":
{ Args: { "p_solicitud": string }; Returns: Database["public"]['Tables']["solicitudes_material"]['Row']
                          SetofOptions: {
        from: "*"
        to: "solicitudes_material"
        isOneToOne: true
        isSetofReturn: false
      } },
"material_respuesta_protegida":
{ Args: { "p_mias": (string)[],"p_nota": string,"p_repetida": boolean,"p_servicio": string,"p_tengo": (string)[],"p_visto": Json }; Returns: Record<string, unknown>
                           },
"material_respuestas_de":
{ Args: { "p_servicio": string,"p_solicitud": string }; Returns: (string)[]
                           },
"material_revisar":
{ Args: { "p_ahora": Json,"p_de": Json,"p_nuevo": Json,"p_repetida"?: boolean,"p_visto": Json }; Returns: string
                           },
"material_revisar_repetido":
{ Args: { "p_ahora": Json,"p_columnas"?: Json,"p_nuevo": Json,"p_registro": string,"p_tabla": string,"p_visto": Json }; Returns: undefined
                           },
"material_revivir":
{ Args: { "c": Omit<Database["public"]['Tables']["cirugias"]['Row'], Database["public"]['Tables']["cirugias"]['ComputedFields']> }; Returns: number
                           },
"material_salida":
{ Args: { "c": Omit<Database["public"]['Tables']["cirugias"]['Row'], Database["public"]['Tables']["cirugias"]['ComputedFields']> }; Returns: string
                           },
"material_se_eligio":
{ Args: { "p": Omit<Database["public"]['Tables']["pendientes"]['Row'], Database["public"]['Tables']["pendientes"]['ComputedFields']> }; Returns: boolean
                           },
"material_sigue_igual":
{ Args: { "p_dejo": Json,"p_que": string,"p_version": number }; Returns: undefined
                           },
"material_sin_confirmar":
{ Args: { "c": Omit<Database["public"]['Tables']["cirugias"]['Row'], Database["public"]['Tables']["cirugias"]['ComputedFields']>,"p_dia": string }; Returns: boolean
                           },
"material_sin_senas_de_otra":
{ Args: { "c": Omit<Database["public"]['Tables']["cirugias"]['Row'], Database["public"]['Tables']["cirugias"]['ComputedFields']> }; Returns: boolean
                           },
"material_solicitado_de":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']> }; Returns: Json
                           },
"material_texto_con_fecha":
{ Args: { "p_confirmado": string,"p_solicitud": string }; Returns: undefined
                           },
"material_texto_corto":
{ Args: { "p_texto": string }; Returns: string
                           },
"material_tomar_cirugia":
{ Args: { "p_cirugia": string,"p_servicio": string,"p_unidad": string }; Returns: Database["public"]['Tables']["cirugias"]['Row']
                          SetofOptions: {
        from: "*"
        to: "cirugias"
        isOneToOne: true
        isSetofReturn: false
      } },
"material_tomar_paciente":
{ Args: { "p_estancia": string,"p_servicio": string,"p_unidad": string }; Returns: undefined
                           },
"material_usado_de":
{ Args: { "p_cirugia": string }; Returns: Json
                           },
"material_usado_falta":
{ Args: { "p_cirugia": string,"p_servicio": string }; Returns: (string)[]
                           },
"material_usado_pendiente":
{ Args: Record<PropertyKey, never>; Returns: {
              "cirugia_id": string,"dia": string,"falta": (string)[],"paciente": string,"procedimiento": string
            }[]
                           },
"material_usado_protegido":
{ Args: { "p_filas": Json,"p_no": boolean,"p_opcion": string,"p_repetida": boolean,"p_servicio": string,"p_visto": Json,"u": Omit<Database["public"]['Tables']["material_usado"]['Row'], Database["public"]['Tables']["material_usado"]['ComputedFields']> }; Returns: Record<string, unknown>
                           },
"material_usado_valores":
{ Args: { "p_filas": Json }; Returns: Json
                           },
"material_va_a_otra":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']>,"p_desde": string }; Returns: boolean
                           },
"material_ya_es_de_otra":
{ Args: { "c": Omit<Database["public"]['Tables']["cirugias"]['Row'], Database["public"]['Tables']["cirugias"]['ComputedFields']>,"e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']> }; Returns: boolean
                           },
"material_ya_le_tocaba":
{ Args: { "c": Omit<Database["public"]['Tables']["cirugias"]['Row'], Database["public"]['Tables']["cirugias"]['ComputedFields']> }; Returns: string
                           },
"matricula_de":
{ Args: { "p_persona": string,"p_servicio": string }; Returns: string
                           },
"medico_tratante_valido":
{ Args: { "medico": string,"servicio": string }; Returns: boolean
                           },
"medida_material_comparable":
{ Args: { "t": string }; Returns: string
                           },
"medidas_faltantes_material":
{ Args: { "a": (string)[],"b": (string)[] }; Returns: (string)[]
                           },
"mensajes_max_intentos":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"mesa_abierto_con":
{ Args: { "p_asignacion": Database["public"]['Enums']["asignacion_tramo"],"p_fase": string,"p_fecha": string,"p_propia": string,"p_turno": Database["public"]['Enums']["turno_quirurgico"],"p_unidad": string,"s": Omit<Database["public"]['Tables']["salas"]['Row'], Database["public"]['Tables']["salas"]['ComputedFields']> }; Returns: Json
                           },
"mesa_acta_contenido":
{ Args: { "p_ciclo": string,"p_numero": string,"p_unidad": string }; Returns: Json
                           },
"mesa_acta_contenido_1175":
{ Args: { "p_ciclo": string,"p_numero": string,"p_unidad": string }; Returns: Json
                           },
"mesa_acta_datos":
{ Args: { "p_ciclo": string }; Returns: Json
                           },
"mesa_alcance":
{ Args: { "c": Json,"p_programacion": string }; Returns: string
                           },
"mesa_anestesiologo_de":
{ Args: { "p_en"?: string,"p_fecha": string,"p_programacion": string,"p_sala": string,"p_turno": Database["public"]['Enums']["turno_quirurgico"],"p_unidad": string }; Returns: string
                           },
"mesa_apartar_interno":
{ Args: { "c": Json,"p_clave": string,"p_completo": boolean,"p_duracion_min": number,"p_espacio": number,"p_fecha": string,"p_forzar": boolean,"p_ref_id": string,"p_ref_tipo": string,"p_sala": string,"p_turno": Database["public"]['Enums']["turno_quirurgico"],"p_visto"?: Json }; Returns: Json
                           },
"mesa_avisar_moderadores":
{ Args: { "p_cuerpo": string,"p_recurso": string,"p_titulo": string,"p_unidad": string }; Returns: undefined
                           },
"mesa_aviso_mio":
{ Args: { "n": Omit<Database["public"]['Tables']["notificaciones"]['Row'], Database["public"]['Tables']["notificaciones"]['ComputedFields']>,"s": Json }; Returns: boolean
                           },
"mesa_avisos":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"mesa_avisos_1175":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"mesa_bandeja":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"mesa_bloquear_turno":
{ Args: { "p_fecha": string,"p_fecha2"?: string,"p_sala": string,"p_sala2"?: string }; Returns: undefined
                           },
"mesa_casilla_abierta":
{ Args: { "p_asignacion": Database["public"]['Enums']["asignacion_tramo"],"p_dia": number,"p_turno": Database["public"]['Enums']["turno_quirurgico"],"sa": Omit<Database["public"]['Tables']["salas"]['Row'], Database["public"]['Tables']["salas"]['ComputedFields']> }; Returns: boolean
                           },
"mesa_ciclo_json":
{ Args: { "c": Omit<Database["public"]['Tables']["colegiada_ciclos"]['Row'], Database["public"]['Tables']["colegiada_ciclos"]['ComputedFields']> }; Returns: Json
                           },
"mesa_cirugia_json":
{ Args: { "p": Omit<Database["public"]['Tables']["programaciones_quirofano"]['Row'], Database["public"]['Tables']["programaciones_quirofano"]['ComputedFields']>,"p_ver": boolean }; Returns: Json
                           },
"mesa_cirugia_json_1155":
{ Args: { "p": Omit<Database["public"]['Tables']["programaciones_quirofano"]['Row'], Database["public"]['Tables']["programaciones_quirofano"]['ComputedFields']>,"p_ver": boolean }; Returns: Json
                           },
"mesa_cirugias":
{ Args: { "p_lunes": string }; Returns: Json
                           },
"mesa_cirugias_casilla":
{ Args: { "p_dia": number,"p_hoy": string,"p_sala": string,"p_turno": Database["public"]['Enums']["turno_quirurgico"],"p_unidad": string }; Returns: number
                           },
"mesa_cola":
{ Args: { "p_servicio_hospital"?: string }; Returns: Json
                           },
"mesa_compromiso_json":
{ Args: { "k": Omit<Database["public"]['Tables']["colegiada_compromisos"]['Row'], Database["public"]['Tables']["colegiada_compromisos"]['ComputedFields']> }; Returns: Json
                           },
"mesa_compromisos":
{ Args: { "p_ciclo"?: string }; Returns: Json
                           },
"mesa_config_turnos":
{ Args: { "p_salas"?: (string)[],"p_unidad": string }; Returns: Json
                           },
"mesa_configuracion":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"mesa_configuracion_1155":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"mesa_configuracion_salas":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"mesa_configuracion_salas_1180":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"mesa_contexto":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"mesa_crear_programacion":
{ Args: { "p_aceptacion": string,"p_autorizacion": string,"p_ciclo": string,"p_clave": string,"p_completo": boolean,"p_espacio": number,"p_estado": Database["public"]['Enums']["estado_programacion"],"p_fecha": string,"p_fin": string,"p_forzada": boolean,"p_inicio": string,"p_origen": string,"p_quien": string,"p_ref_id": string,"p_ref_tipo": string,"p_sala": string,"p_sh": string,"p_turno": Database["public"]['Enums']["turno_quirurgico"],"p_unidad": string }; Returns: Database["public"]['Tables']["programaciones_quirofano"]['Row']
                          SetofOptions: {
        from: "*"
        to: "programaciones_quirofano"
        isOneToOne: true
        isSetofReturn: false
      } },
"mesa_datos_tomar":
{ Args: { "p_quien": string,"p_ref": Json,"p_unidad": string,"pr": Json }; Returns: Database["public"]['Tables']["mesa_cirugia_datos"]['Row']
                          SetofOptions: {
        from: "*"
        to: "mesa_cirugia_datos"
        isOneToOne: true
        isSetofReturn: false
      } },
"mesa_de_su_servicio":
{ Args: { "p_servicio_argus": string,"p_sh": string,"s": Json }; Returns: boolean
                           },
"mesa_dias":
{ Args: { "p_desde": string,"p_hasta": string,"s": Json,"v_ciclos": Json }; Returns: Json
                           },
"mesa_diferir":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"mesa_duracion_sugerida":
{ Args: { "p_ref_id": string,"p_ref_tipo": string,"p_unidad": string }; Returns: number
                           },
"mesa_es_suyo":
{ Args: { "c": Json,"p_servicio_argus": string,"p_sh": string }; Returns: boolean
                           },
"mesa_exigir_configurar":
{ Args: { "c": Json }; Returns: undefined
                           },
"mesa_filas_turno":
{ Args: { "p_excluir"?: string,"p_fecha": string,"p_sala": string,"p_turno": Database["public"]['Enums']["turno_quirurgico"],"p_unidad": string }; Returns: {
              "duracion_min": number,"es_bloqueo": boolean,"espacio": number,"fin_min": number,"hora_fija": boolean,"inicio_min": number,"programacion_id": string,"turno_completo": boolean
            }[]
                           },
"mesa_hhmm":
{ Args: { "p_min": number }; Returns: string
                           },
"mesa_horario":
{ Args: { "p_fecha": string,"p_sala": string,"p_turno": Database["public"]['Enums']["turno_quirurgico"],"p_unidad": string }; Returns: {
              "f": number,"l": number,"p": number,"papel0": number,"papel1": number,"s": number
            }[]
                           },
"mesa_horario_invalido":
{ Args: { "p_fin": string,"p_papel_fin": string,"p_papel_inicio": string,"p_primera": string,"p_segundo": string }; Returns: string
                           },
"mesa_horario_json":
{ Args: { "p_fin": string,"p_papel_fin": string,"p_papel_inicio": string,"p_primera": string,"p_segundo": string }; Returns: Json
                           },
"mesa_horario_vigente":
{ Args: { "p_sala": string,"p_unidad": string }; Returns: Json
                           },
"mesa_horarios_de_fabrica":
{ Args: Record<PropertyKey, never>; Returns: {
              "fin_aprovechable": string,"papel_fin": string,"papel_inicio": string,"primera": string,"segundo_no_antes": string,"turno": Database["public"]['Enums']["turno_quirurgico"]
            }[]
                           },
"mesa_horas":
{ Args: { "p_fecha": string,"p_nueva"?: Json,"p_sala": string,"p_turno": Database["public"]['Enums']["turno_quirurgico"],"p_unidad": string }; Returns: Json
                           },
"mesa_horas_con":
{ Args: { "p_fecha": string,"p_horario": Json,"p_n": number,"p_nueva": Json,"p_sala": string,"p_turno": Database["public"]['Enums']["turno_quirurgico"],"p_umbral": number,"p_unidad": string }; Returns: Json
                           },
"mesa_icono_de_fabrica":
{ Args: { "p_abreviatura": string }; Returns: string
                           },
"mesa_iniciales":
{ Args: { "p_nombre": string }; Returns: string
                           },
"mesa_item_json":
{ Args: { "p_ref_id": string,"p_ref_tipo": string,"p_unidad": string,"p_ver": boolean }; Returns: Json
                           },
"mesa_item_suspendida":
{ Args: { "p_propia": boolean,"p_unidad": string,"p_ver": boolean,"x": Json }; Returns: Json
                           },
"mesa_jornada":
{ Args: { "p_fecha": string }; Returns: Database["public"]['Enums']["jornada_quirofano"]
                           },
"mesa_junta_pasada":
{ Args: { "p_ciclo"?: string }; Returns: Json
                           },
"mesa_la_toca":
{ Args: { "c": Json,"p_ref_id": string,"p_ref_tipo": string,"p_servicio_argus": string,"p_sh": string }; Returns: boolean
                           },
"mesa_liberar_interno":
{ Args: { "antes": Omit<Database["public"]['Tables']["programaciones_quirofano"]['Row'], Database["public"]['Tables']["programaciones_quirofano"]['ComputedFields']>,"p_deshacer"?: boolean,"p_motivo": string,"p_quien": string,"p_unidad": string }; Returns: Database["public"]['Tables']["programaciones_quirofano"]['Row']
                          SetofOptions: {
        from: "*"
        to: "programaciones_quirofano"
        isOneToOne: true
        isSetofReturn: false
      } },
"mesa_libres":
{ Args: { "p_abierto": Json,"p_horas": Json }; Returns: number
                           },
"mesa_lugar":
{ Args: { "c": Json,"p_abierto": Json,"p_fecha": string,"p_sh": string }; Returns: Json
                           },
"mesa_lugar_texto":
{ Args: { "p_fecha": string,"p_sala": string,"p_turno": Database["public"]['Enums']["turno_quirurgico"],"p_unidad": string }; Returns: string
                           },
"mesa_mes":
{ Args: { "p_mes": string }; Returns: Json
                           },
"mesa_min":
{ Args: { "p": string }; Returns: number
                           },
"mesa_minuto_de":
{ Args: { "p_fecha": string,"p_instante": string,"p_unidad": string }; Returns: number
                           },
"mesa_mover_interno":
{ Args: { "c": Json,"p": Omit<Database["public"]['Tables']["programaciones_quirofano"]['Row'], Database["public"]['Tables']["programaciones_quirofano"]['ComputedFields']>,"p_completo": boolean,"p_espacio": number,"p_fecha": string,"p_forzar": boolean,"p_reglas": boolean,"p_sala": string,"p_turno": Database["public"]['Enums']["turno_quirurgico"],"p_visto"?: Json }; Returns: Json
                           },
"mesa_no_completo":
{ Args: { "p_abierto": Json }; Returns: string
                           },
"mesa_no_permitido":
{ Args: { "p_abierto": Json,"p_es_mod"?: boolean,"p_espacio"?: number,"p_servicio_hospital": string }; Returns: string
                           },
"mesa_oficial":
{ Args: { "p_dia"?: string }; Returns: Json
                           },
"mesa_paciente_json":
{ Args: { "p_edad": number,"p_nombre": string,"p_nss": string,"p_ver": boolean }; Returns: Json
                           },
"mesa_peticion_json":
{ Args: { "k": Omit<Database["public"]['Tables']["mesa_peticiones"]['Row'], Database["public"]['Tables']["mesa_peticiones"]['ComputedFields']>,"s": Json }; Returns: Json
                           },
"mesa_por_autorizar":
{ Args: { "p": Omit<Database["public"]['Tables']["programaciones_quirofano"]['Row'], Database["public"]['Tables']["programaciones_quirofano"]['ComputedFields']> }; Returns: string
                           },
"mesa_presentes":
{ Args: { "p_ciclo": string }; Returns: Json
                           },
"mesa_primer_lugar":
{ Args: { "p_desde": string,"p_duracion": number,"p_hasta": string,"p_sh": string,"p_unidad": string }; Returns: Json
                           },
"mesa_procedencia":
{ Args: { "p": Omit<Database["public"]['Tables']["programaciones_quirofano"]['Row'], Database["public"]['Tables']["programaciones_quirofano"]['ComputedFields']> }; Returns: string
                           },
"mesa_protocolo":
{ Args: { "p_ref_id": string,"p_ref_tipo": string,"p_unidad": string }; Returns: Json
                           },
"mesa_protocolo_json":
{ Args: { "pr": Json }; Returns: Json
                           },
"mesa_recalcular":
{ Args: { "p_fecha": string,"p_lote"?: string,"p_quien"?: string,"p_sala": string,"p_turno": Database["public"]['Enums']["turno_quirurgico"],"p_unidad": string }; Returns: number
                           },
"mesa_ref_de":
{ Args: { "p": Omit<Database["public"]['Tables']["programaciones_quirofano"]['Row'], Database["public"]['Tables']["programaciones_quirofano"]['ComputedFields']> }; Returns: Json
                           },
"mesa_ref_normal":
{ Args: { "p_ref_id": string,"p_ref_tipo": string,"p_unidad": string }; Returns: Json
                           },
"mesa_registrar":
{ Args: { "p_ciclo": string,"p_fecha"?: string,"p_otra": string,"p_otro_sh": string,"p_por": string,"p_prog": string,"p_sh": string,"p_texto": string,"p_tipo": string,"p_unidad": string }; Returns: undefined
                           },
"mesa_reglas":
{ Args: { "p_unidad": string }; Returns: Record<string, unknown>
                           },
"mesa_respuesta":
{ Args: { "p": Omit<Database["public"]['Tables']["programaciones_quirofano"]['Row'], Database["public"]['Tables']["programaciones_quirofano"]['ComputedFields']>,"p_avisos": Json }; Returns: Json
                           },
"mesa_revisar_destino":
{ Args: { "p_completo": boolean,"p_duracion": number,"p_espacio": number,"p_excluir": string,"p_fecha": string,"p_forzar": boolean,"p_puede_forzar": boolean,"p_sala": string,"p_turno": Database["public"]['Enums']["turno_quirurgico"],"p_unidad": string }; Returns: Json
                           },
"mesa_rol":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"mesa_rotulo_turno":
{ Args: { "p_dia": number,"p_turno": Database["public"]['Enums']["turno_quirurgico"] }; Returns: string
                           },
"mesa_semana":
{ Args: { "p_lunes": string }; Returns: Json
                           },
"mesa_servicios_json":
{ Args: { "p_unidad": string }; Returns: Json
                           },
"mesa_sesion":
{ Args: Record<PropertyKey, never>; Returns: {
              "anfitrion": string,"grupo": string,"moderador": boolean,"personal_id": string,"rol": string,"servicio_argus": string,"servicio_hospital": string,"unidad": string
            }[]
                           },
"mesa_sesion_json":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"mesa_solicitar":
{ Args: { "c": Json,"p": Omit<Database["public"]['Tables']["programaciones_quirofano"]['Row'], Database["public"]['Tables']["programaciones_quirofano"]['ComputedFields']>,"p_ciclo": string,"p_propuesta": Json,"p_tipo": string }; Returns: string
                           },
"mesa_subida":
{ Args: { "p_ref_id": string,"p_ref_tipo": string,"p_unidad": string }; Returns: boolean
                           },
"mesa_terminar":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"mesa_texto_falta":
{ Args: { "p_falta": Json,"p_inicio": string }; Returns: string
                           },
"mesa_tomar":
{ Args: { "c": Json,"p_programacion": string,"p_version": number }; Returns: Database["public"]['Tables']["programaciones_quirofano"]['Row']
                          SetofOptions: {
        from: "*"
        to: "programaciones_quirofano"
        isOneToOne: true
        isSetofReturn: false
      } },
"mesa_turno_abierto":
{ Args: { "p_fecha": string,"p_sala": string,"p_turno": Database["public"]['Enums']["turno_quirurgico"],"p_unidad": string }; Returns: Json
                           },
"mesa_turno_json":
{ Args: { "p_fecha": string,"p_sala": string,"p_turno": Database["public"]['Enums']["turno_quirurgico"],"s": Json }; Returns: Json
                           },
"mesa_turno_json_1155":
{ Args: { "p_fecha": string,"p_sala": string,"p_turno": Database["public"]['Enums']["turno_quirurgico"],"s": Json }; Returns: Json
                           },
"mesa_turno_json_1155_con":
{ Args: { "ab": Json,"h": Json,"p_cirugias": boolean,"p_fecha": string,"p_sala": string,"p_turno": Database["public"]['Enums']["turno_quirurgico"],"s": Json }; Returns: Json
                           },
"mesa_turno_json_con":
{ Args: { "ab": Json,"h": Json,"p_cirugias": boolean,"p_fecha": string,"p_sala": string,"p_turno": Database["public"]['Enums']["turno_quirurgico"],"s": Json }; Returns: Json
                           },
"mesa_turnos_de":
{ Args: { "p_desde": string,"p_hasta": string,"p_salas"?: (string)[],"p_solo_reparto"?: boolean,"p_unidad": string }; Returns: {
              "abierto": Json,"fecha": string,"horas": Json,"sala_id": string,"turno": Database["public"]['Enums']["turno_quirurgico"]
            }[]
                           },
"mesa_ve":
{ Args: { "p_ref_id": string,"p_ref_tipo": string,"p_sh": string,"s": Json }; Returns: boolean
                           },
"mesa_ve_nombre":
{ Args: { "p_sh": string,"s": Json }; Returns: boolean
                           },
"meses_de_censos":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"meta_tiempo_para":
{ Args: { "cie10": string,"servicio": string }; Returns: Database["public"]['Tables']["metas_tiempo"]['Row']
                          SetofOptions: {
        from: "*"
        to: "metas_tiempo"
        isOneToOne: true
        isSetofReturn: false
      } },
"mezclar_lista":
{ Args: { "p_ahora": (string)[],"p_nueva": (string)[],"p_visto": (string)[] }; Returns: (string)[]
                           },
"mezclar_orden":
{ Args: { "p_ahora": (string)[],"p_ciclo"?: boolean,"p_nuevo": (string)[],"p_visto": (string)[] }; Returns: (string)[]
                           },
"mezclar_renglones":
{ Args: { "p_ahora": (string)[],"p_maximo": number,"p_nuevo": (string)[],"p_visto": (string)[] }; Returns: (string)[]
                           },
"mezclar_renglones_material":
{ Args: { "p_ahora": Json,"p_en_su_lugar"?: boolean,"p_nuevo": Json,"p_repetida"?: boolean,"p_visto": Json }; Returns: Record<string, unknown>
                           },
"mi_foto":
{ Args: Record<PropertyKey, never>; Returns: {
              "obligatoria": boolean,"personal_id": string,"ruta": string
            }[]
                           },
"mi_primer_dia":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"mi_transicion":
{ Args: Record<PropertyKey, never>; Returns: {
              "enlaces_hasta": string,"migrable": boolean,"vigente": boolean
            }[]
                           },
"mimes_de_tipo_archivo":
{ Args: { "t": Database["public"]['Enums']["tipo_archivo"] }; Returns: (string)[]
                           },
"minutos_de":
{ Args: { "p_hora": string }; Returns: number
                           },
"mis_asignados":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"mis_dispositivos":
{ Args: Record<PropertyKey, never>; Returns: {
              "creado_en": string,"es_este": boolean,"navegador": string,"sesion_id": string,"ultimo_uso": string
            }[]
                           },
"mis_equipos":
{ Args: Record<PropertyKey, never>; Returns: {
              "creado_dia": string,"creado_en": string,"es_este": boolean,"hoy": string,"huella": boolean,"maximo": number,"navegador": string,"recordado": boolean,"sesion_id": string,"ultimo_uso": string,"uso_dia": string
            }[]
                           },
"mis_solicitudes":
{ Args: Record<PropertyKey, never>; Returns: {
              "agregado": string,"archivos": number,"cirugia_id": string,"diagnostico": string,"diagnostico_cie10": string,"edad": number,"enviada_el": string,"espera_dias_habiles": number,"estado": Database["public"]['Enums']["estado_cirugia"],"incapacidad_inicio": string,"incapacidad_tipo": string,"nss": string,"paciente": string,"prioritaria": boolean,"procedimiento": string,"procedimiento_cie9": string,"programada": Json,"prolongada": boolean,"retiro": Json,"ruta": string,"solicitud_id": string,"suspension": Json
            }[]
                           },
"mismo_nombre":
{ Args: { "p_otro": string,"p_uno": string }; Returns: boolean
                           },
"moderador":
{ Args: Record<PropertyKey, never>; Returns: Database["public"]['Tables']["personal"]['Row']
                          SetofOptions: {
        from: "*"
        to: "personal"
        isOneToOne: true
        isSetofReturn: false
      } },
"moderadores_de_la_colegiada":
{ Args: Record<PropertyKey, never>; Returns: {
              "de_fabrica": boolean,"desde": string,"id": string,"nombre": string,"personal_id": string,"servicio_nombre": string
            }[]
                           },
"modo_ajustes":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"modo_avanzar_tandas":
{ Args: { "p_servicio": string,"p_tandas": (string)[] }; Returns: undefined
                           },
"modo_estado":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"modo_exigir_residente":
{ Args: { "p_servicio": string }; Returns: string
                           },
"modo_sellar_caducas":
{ Args: { "p_pendientes": (string)[],"p_servicio": string }; Returns: undefined
                           },
"modo_toma_caduca":
{ Args: { "p_servicio": string,"t": Omit<Database["public"]['Tables']["pendiente_tomas"]['Row'], Database["public"]['Tables']["pendiente_tomas"]['ComputedFields']> }; Returns: boolean
                           },
"modo_version":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"momento_de_estudio":
{ Args: { "x": Omit<Database["public"]['Tables']["pendientes"]['Row'], Database["public"]['Tables']["pendientes"]['ComputedFields']> }; Returns: string
                           },
"motivo_a_la_vista":
{ Args: { "p_estancia": string }; Returns: string
                           },
"motivo_ausencia_visible":
{ Args: { "persona": string }; Returns: boolean
                           },
"motivo_choque":
{ Args: { "p_antes": string,"p_despues": string,"p_estancia": string }; Returns: undefined
                           },
"motivo_sin_protocolo_texto":
{ Args: { "p_motivo": string }; Returns: string
                           },
"motivo_urgencia_en_llano":
{ Args: { "p_motivo": string,"p_texto": string }; Returns: string
                           },
"motivos_en_evolucion":
{ Args: Record<PropertyKey, never>; Returns: (string)[]
                           },
"motivos_grave":
{ Args: Record<PropertyKey, never>; Returns: (string)[]
                           },
"ms_avisar_prestamo":
{ Args: { "k": Omit<Database["public"]['Tables']["mesa_prestamos"]['Row'], Database["public"]['Tables']["mesa_prestamos"]['ComputedFields']>,"p_unidad": string }; Returns: undefined
                           },
"ms_cirugia_json":
{ Args: { "p": Omit<Database["public"]['Tables']["programaciones_quirofano"]['Row'], Database["public"]['Tables']["programaciones_quirofano"]['ComputedFields']>,"p_ver": boolean }; Returns: Json
                           },
"ms_cirugia_json_1204":
{ Args: { "p": Omit<Database["public"]['Tables']["programaciones_quirofano"]['Row'], Database["public"]['Tables']["programaciones_quirofano"]['ComputedFields']>,"p_ver": boolean }; Returns: Json
                           },
"ms_cola":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"ms_cola_de":
{ Args: { "p_solo": (string)[] }; Returns: Json
                           },
"ms_contexto":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"ms_convertir_fijas":
{ Args: { "p_unidad": string }; Returns: number
                           },
"ms_crear_programacion":
{ Args: { "c": Json,"p_cirujano": string,"p_clave": string,"p_codigos": Json,"p_completo": boolean,"p_espacio": number,"p_fecha": string,"p_fin": string,"p_inicio": string,"p_notas": string,"p_ref_id": string,"p_ref_tipo": string,"p_sala": string,"p_sangre": Json,"p_sin_protocolo": boolean,"p_turno": Database["public"]['Enums']["turno_quirurgico"] }; Returns: Database["public"]['Tables']["programaciones_quirofano"]['Row']
                          SetofOptions: {
        from: "*"
        to: "programaciones_quirofano"
        isOneToOne: true
        isSetofReturn: false
      } },
"ms_dias":
{ Args: { "p_desde": string,"p_hasta": string,"s": Json }; Returns: Json
                           },
"ms_duracion_sugerida":
{ Args: { "p_ref_id": string,"p_ref_tipo": string,"p_unidad": string }; Returns: number
                           },
"ms_exigir_festivo":
{ Args: { "p_fecha": string,"p_ok": boolean,"p_unidad": string }; Returns: Json
                           },
"ms_exigir_programar":
{ Args: { "c": Json }; Returns: undefined
                           },
"ms_exigir_sin_junta":
{ Args: { "p_fecha": string,"p_unidad": string }; Returns: Json
                           },
"ms_festivo":
{ Args: { "p_fecha": string,"p_unidad": string }; Returns: string
                           },
"ms_heredar_ajenas":
{ Args: { "p_unidad": string }; Returns: Json
                           },
"ms_material":
{ Args: { "p_estado": string,"p_requiere": boolean,"p_solicitado": boolean }; Returns: string
                           },
"ms_mes":
{ Args: { "p_mes": string }; Returns: Json
                           },
"ms_prestamo_en":
{ Args: { "p_espacio": number,"p_fecha": string,"p_sala": string,"p_turno": Database["public"]['Enums']["turno_quirurgico"],"p_unidad": string }; Returns: Database["public"]['Tables']["mesa_prestamos"]['Row']
                          SetofOptions: {
        from: "*"
        to: "mesa_prestamos"
        isOneToOne: true
        isSetofReturn: false
      } },
"ms_prestamo_json":
{ Args: { "k": Omit<Database["public"]['Tables']["mesa_prestamos"]['Row'], Database["public"]['Tables']["mesa_prestamos"]['ComputedFields']>,"p_sh": string }; Returns: Json
                           },
"ms_prestamo_respuesta":
{ Args: { "k": Omit<Database["public"]['Tables']["mesa_prestamos"]['Row'], Database["public"]['Tables']["mesa_prestamos"]['ComputedFields']>,"p_repetido": boolean }; Returns: Json
                           },
"ms_puntos_externa":
{ Args: { "p_cirugia": string }; Returns: Json
                           },
"ms_puntos_piso":
{ Args: { "p_estancia": string }; Returns: Json
                           },
"ms_renglones":
{ Args: { "p_dias"?: (string)[],"p_ids": (string)[],"p_lunes": string }; Returns: Json
                           },
"ms_respuesta":
{ Args: { "p": Omit<Database["public"]['Tables']["programaciones_quirofano"]['Row'], Database["public"]['Tables']["programaciones_quirofano"]['ComputedFields']>,"p_avisos": Json,"p_repetido": boolean }; Returns: Json
                           },
"ms_sangre_de":
{ Args: { "p_cirugia": string,"p_estancia": string }; Returns: Json
                           },
"ms_semana":
{ Args: { "p_lunes": string }; Returns: Json
                           },
"ms_sesion_json":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"ms_subida":
{ Args: { "p_ref_id": string,"p_ref_tipo": string }; Returns: string
                           },
"ms_tiempo_sala":
{ Args: { "p_unidad": string }; Returns: number
                           },
"ms_tomar":
{ Args: { "c": Json,"p_programacion": string,"p_version": number }; Returns: Database["public"]['Tables']["programaciones_quirofano"]['Row']
                          SetofOptions: {
        from: "*"
        to: "programaciones_quirofano"
        isOneToOne: true
        isSetofReturn: false
      } },
"ms_tomar_prestamo":
{ Args: { "p_espacio": number,"p_fecha": string,"p_programacion"?: string,"p_sala": string,"p_turno": Database["public"]['Enums']["turno_quirurgico"],"p_unidad": string }; Returns: Database["public"]['Tables']["mesa_prestamos"]['Row']
                          SetofOptions: {
        from: "*"
        to: "mesa_prestamos"
        isOneToOne: true
        isSetofReturn: false
      } },
"ms_tomar_sala":
{ Args: { "p_exigir_propia": boolean,"p_sala": string,"p_version": number }; Returns: Database["public"]['Tables']["salas"]['Row']
                          SetofOptions: {
        from: "*"
        to: "salas"
        isOneToOne: true
        isSetofReturn: false
      } },
"ms_turno_json":
{ Args: { "p_fecha": string,"p_sala": string,"p_turno": Database["public"]['Enums']["turno_quirurgico"],"s": Json }; Returns: Json
                           },
"ms_turno_json_con":
{ Args: { "ab": Json,"h": Json,"p_fecha": string,"p_sala": string,"p_turno": Database["public"]['Enums']["turno_quirurgico"],"s": Json }; Returns: Json
                           },
"ms_turno_ordenado":
{ Args: { "p_fecha": string,"p_sala": string,"p_servicio": string,"p_turno": Database["public"]['Enums']["turno_quirurgico"],"p_unidad": string }; Returns: Json
                           },
"ms_validar_destino":
{ Args: { "c": Json,"p_fecha": string,"p_sala": string,"p_turno": Database["public"]['Enums']["turno_quirurgico"] }; Returns: Json
                           },
"n_esimo_lunes":
{ Args: { "p_anio": number,"p_mes": number,"p_n": number }; Returns: string
                           },
"nivel_de_tipo_hospital":
{ Args: { "t": Database["public"]['Enums']["tipo_hospital"] }; Returns: number
                           },
"no_apto_vigente":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']> }; Returns: boolean
                           },
"nombre_busqueda":
{ Args: { "t": string }; Returns: string
                           },
"nombre_clave":
{ Args: { "t": string }; Returns: string
                           },
"nombre_coincide":
{ Args: { "p_nombre": string,"p_palabras": (string)[] }; Returns: boolean
                           },
"nombre_de_programacion":
{ Args: { "p": Omit<Database["public"]['Tables']["programaciones_quirofano"]['Row'], Database["public"]['Tables']["programaciones_quirofano"]['ComputedFields']> }; Returns: Json
                           },
"nombre_del_servicio":
{ Args: { "p_personal": string }; Returns: string
                           },
"nombre_material_comparable":
{ Args: { "t": string }; Returns: string
                           },
"nombre_normalizado":
{ Args: { "p_nombre": string }; Returns: string
                           },
"nombre_oficial_cie10":
{ Args: { "p_cie10": string }; Returns: string
                           },
"nombre_oficial_cie9":
{ Args: { "p_cie9": string }; Returns: string
                           },
"nombre_palabras":
{ Args: { "t": string }; Returns: (string)[]
                           },
"nombre_para_la_tele":
{ Args: { "p_nombre": string }; Returns: string
                           },
"nombres_como_renglones":
{ Args: { "p": (string)[] }; Returns: Json
                           },
"nombres_de_proveedores_con_equipo":
{ Args: Record<PropertyKey, never>; Returns: {
              "empresa_nombre": string,"nombre": string,"personal_id": string
            }[]
                           },
"normalizar_agregado":
{ Args: { "t": string }; Returns: string
                           },
"normalizar_busqueda":
{ Args: { "t": string }; Returns: string
                           },
"normalizar_cie10":
{ Args: { "t": string }; Returns: string
                           },
"normalizar_cie9":
{ Args: { "t": string }; Returns: string
                           },
"normalizar_curp":
{ Args: { "t": string }; Returns: string
                           },
"normalizar_nss":
{ Args: { "t": string }; Returns: string
                           },
"nota_de_estudio":
{ Args: { "p": Omit<Database["public"]['Tables']["pendientes"]['Row'], Database["public"]['Tables']["pendientes"]['ComputedFields']> }; Returns: string
                           },
"nota_vigente":
{ Args: { "p_decision": string,"p_estancia": string,"p_nota": string,"p_tipo": string }; Returns: string
                           },
"novedades_del_pase":
{ Args: { "p_estancias"?: (string)[] }; Returns: Json
                           },
"nss_canonico":
{ Args: { "t": string }; Returns: string
                           },
"nss_completo":
{ Args: { "nss": string }; Returns: string
                           },
"nss_valido":
{ Args: { "t": string }; Returns: boolean
                           },
"num_corto":
{ Args: { "v": number }; Returns: string
                           },
"objetos_sin_confirmar":
{ Args: { "p_archivo": string }; Returns: {
              "bucket": string,"ruta": string
            }[]
                           },
"ocupacion_cuenta_a_cargo_de_otro":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"ocupacion_en":
{ Args: { "p_instante": string,"p_servicio": string }; Returns: {
              "a_cargo_de_otro": number,"a_cargo_de_otro_conserva_cama": number,"aproximado": (string)[],"camas_censables": number,"camas_fuente": string,"camas_propias_ocupadas": number,"camas_propias_pct": number,"carga_real": number,"carga_real_pct": number,"en_cama_propia": number,"en_vivo": boolean,"esperando_cama": number,"esperando_otro_lugar": number,"esperando_recuperacion": number,"fuera_cama_guardada": number,"fuera_cama_liberada": number,"fuera_de_catalogo": number,"instante": string,"pacientes": number,"prestadas": number
            }[]
                           },
"ocupacion_servicio":
{ Args: { "servicio": string }; Returns: {
              "a_cargo_de_otro": number,"a_cargo_de_otro_conserva_cama": number,"camas_censables": number,"camas_fuente": string,"camas_propias_ocupadas": number,"camas_propias_pct": number,"carga_real": number,"carga_real_pct": number,"en_cama_ajena": number,"en_cama_propia": number,"en_espera_cama": number,"en_espera_otro_lugar": number,"en_espera_recuperacion": number,"estancias_activas": number,"fuera_cama_guardada": number,"fuera_de_catalogo": number,"fuera_sin_cama": number,"pacientes": number,"porcentaje": number,"prestadas": number,"sobreocupacion": number
            }[]
                           },
"oficial_ahora":
{ Args: { "p_unidad": string }; Returns: string
                           },
"oficial_al_dia":
{ Args: { "p_fecha": string,"p_filas": Json,"p_siguiente": string,"p_unidad": string }; Returns: Json
                           },
"oficial_aviso":
{ Args: { "s": Json }; Returns: Json
                           },
"oficial_cambios":
{ Args: { "p_antes": Json,"p_fecha": string,"p_hoy": Json }; Returns: Json
                           },
"oficial_enlace_inventado":
{ Args: { "p_ip": string }; Returns: boolean
                           },
"oficial_fila_publica":
{ Args: { "f": Json,"p_antes": Json,"p_fecha": string }; Returns: Json
                           },
"oficial_filas":
{ Args: { "p_fecha": string,"p_unidad": string }; Returns: Json
                           },
"oficial_guardar":
{ Args: { "m": Omit<Database["public"]['Tables']["personal"]['Row'], Database["public"]['Tables']["personal"]['ComputedFields']>,"p_ahora": string,"p_fecha": string }; Returns: Database["public"]['Tables']["mesa_liberaciones"]['Row']
                          SetofOptions: {
        from: "*"
        to: "mesa_liberaciones"
        isOneToOne: true
        isSetofReturn: false
      } },
"oficial_habil":
{ Args: { "p_fecha": string,"p_unidad": string }; Returns: boolean
                           },
"oficial_habil_junto":
{ Args: { "p_fecha": string,"p_paso": number,"p_unidad": string }; Returns: string
                           },
"oficial_lugar":
{ Args: { "f": Json,"p_fecha": string }; Returns: string
                           },
"oficial_minuto":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"oficial_momento":
{ Args: { "p_unidad": string }; Returns: {
              "ahora": string,"corte": string,"hasta": string,"hoy": string,"minuto": number,"paquete": (string)[]
            }[]
                           },
"oficial_paquete":
{ Args: { "p_fecha": string,"p_unidad": string }; Returns: (string)[]
                           },
"oficial_procedencia":
{ Args: { "p_fila": Json,"p_unidad": string }; Returns: string
                           },
"oficial_publicar_primera":
{ Args: { "p_fecha": string,"p_servicio": string,"p_unidad": string }; Returns: undefined
                           },
"oficial_publicar_servicios":
{ Args: { "p_fecha": string,"p_quien": string,"p_unidad": string }; Returns: number
                           },
"oficial_quitadas_por_egreso":
{ Args: { "p_filas": Json,"p_liberadas": Json,"p_unidad": string }; Returns: Json
                           },
"opera_ese_dia":
{ Args: { "p_dia": string,"p_persona": string,"p_servicio": string }; Returns: boolean
                           },
"operacion_capturada":
{ Args: { "p_cie9": string,"p_texto": string }; Returns: Json
                           },
"orden_comun":
{ Args: { "p_ciclo"?: boolean,"p_de": (string)[],"p_lista": (string)[] }; Returns: (string)[]
                           },
"orden_con_las_de_fuera":
{ Args: { "p_orden": (string)[],"p_servicio": string }; Returns: (string)[]
                           },
"orden_con_su_lugar":
{ Args: { "p_guardia": string,"p_orden": (string)[],"p_salio_de": (string)[] }; Returns: (string)[]
                           },
"orden_del_censo":
{ Args: Record<PropertyKey, never>; Returns: (string)[]
                           },
"orden_rol":
{ Args: { "persona": string }; Returns: number
                           },
"orden_vigente":
{ Args: { "servicio": string }; Returns: (string)[]
                           },
"ordinal_femenino":
{ Args: { "p_indice": number }; Returns: string
                           },
"origen_de_ip":
{ Args: { "p_ip": unknown }; Returns: string
                           },
"oye_cambios":
{ Args: { "p_canal": string }; Returns: boolean
                           },
"paciente_por_nss":
{ Args: { "p_agregado"?: string,"p_nss": string }; Returns: Json
                           },
"palabras_de_busqueda":
{ Args: { "p_texto": string }; Returns: (string)[]
                           },
"panel_colegiada":
{ Args: { "p_ciclo": string }; Returns: Json
                           },
"parametro_acceso":
{ Args: { "clave": string,"defecto": number,"servicio": string }; Returns: number
                           },
"parametro_de":
{ Args: { "b": Json,"clave": string,"defecto": number }; Returns: number
                           },
"parecidas_a_clave_material":
{ Args: { "p_clave": string,"p_descripcion": string,"p_servicio": string }; Returns: {
              "clave": string,"motivo": string,"nombre": string,"oculta": boolean,"propia": boolean
            }[]
                           },
"parecido_material":
{ Args: { "a": (string)[],"b": (string)[] }; Returns: number
                           },
"pase_de_visita":
{ Args: { "p_estancias"?: (string)[] }; Returns: Json
                           },
"pase_de_visita_en":
{ Args: { "p_ahora": string,"p_estancias"?: (string)[] }; Returns: Json
                           },
"pase_vistos_de":
{ Args: { "p_estancia": string }; Returns: Json
                           },
"paso_a_base_con_su_turno":
{ Args: { "p": Omit<Database["public"]['Tables']["personal"]['Row'], Database["public"]['Tables']["personal"]['ComputedFields']> }; Returns: boolean
                           },
"passkey_para_olvido":
{ Args: { "contador": number,"credencial": string,"sesion": string }; Returns: boolean
                           },
"passkey_registrar":
{ Args: { "auth_user": string,"contador": number,"credencial": string,"llave": string,"sesion": string,"transportes": (string)[] }; Returns: undefined
                           },
"passkey_usada":
{ Args: { "contador": number,"credencial": string,"sesion": string }; Returns: boolean
                           },
"passkey_usada_cuenta":
{ Args: { "contador": number,"credencial": string,"usuario": string }; Returns: boolean
                           },
"passkeys_de":
{ Args: { "auth_user": string,"sesion": string }; Returns: {
              "contador": number,"id": string,"llave_publica": string,"transportes": (string)[]
            }[]
                           },
"pausar_registro":
{ Args: { "p_pausa"?: boolean,"p_servicio": string }; Returns: undefined
                           },
"pedido_material":
{ Args: { "p_cirugia": string,"p_estancia": string }; Returns: Json
                           },
"pedidos_que_cambian":
{ Args: { "p_accion": string,"p_datos": Json }; Returns: Json
                           },
"pendiente_anulable_hasta":
{ Args: { "x": Omit<Database["public"]['Tables']["pendientes"]['Row'], Database["public"]['Tables']["pendientes"]['ComputedFields']> }; Returns: string
                           },
"pendiente_anulable_hasta_de":
{ Args: { "p_es_jefe": boolean,"p_personal": string,"x": Omit<Database["public"]['Tables']["pendientes"]['Row'], Database["public"]['Tables']["pendientes"]['ComputedFields']> }; Returns: string
                           },
"pendiente_con_lo_deshecho":
{ Args: { "p": Omit<Database["public"]['Tables']["pendientes"]['Row'], Database["public"]['Tables']["pendientes"]['ComputedFields']> }; Returns: (string)[]
                           },
"pendiente_datos_de_la_pantalla":
{ Args: { "p_datos": Json }; Returns: Json
                           },
"pendiente_de_ahora":
{ Args: { "p_pendiente": string,"p_servicio": string }; Returns: string
                           },
"pendiente_de_solicitud":
{ Args: { "t": Database["public"]['Enums']["tipo_pendiente"] }; Returns: boolean
                           },
"pendiente_deshacer":
{ Args: { "p_clave": string,"p_pendiente": string,"p_su_origen": boolean,"v_servicio": string }; Returns: Json
                           },
"pendiente_deshacer_su_origen":
{ Args: { "p": Omit<Database["public"]['Tables']["pendientes"]['Row'], Database["public"]['Tables']["pendientes"]['ComputedFields']> }; Returns: Json
                           },
"pendiente_deshecho":
{ Args: { "p": Omit<Database["public"]['Tables']["pendientes"]['Row'], Database["public"]['Tables']["pendientes"]['ComputedFields']> }; Returns: boolean
                           },
"pendiente_es_cierre_de_cirugia":
{ Args: { "p": Omit<Database["public"]['Tables']["pendientes"]['Row'], Database["public"]['Tables']["pendientes"]['ComputedFields']> }; Returns: boolean
                           },
"pendiente_historial_json":
{ Args: { "p": Omit<Database["public"]['Tables']["pendientes"]['Row'], Database["public"]['Tables']["pendientes"]['ComputedFields']> }; Returns: Json
                           },
"pendiente_nace_solo":
{ Args: { "x": Omit<Database["public"]['Tables']["pendientes"]['Row'], Database["public"]['Tables']["pendientes"]['ComputedFields']> }; Returns: boolean
                           },
"pendiente_no_aplica_libre":
{ Args: { "x": Omit<Database["public"]['Tables']["pendientes"]['Row'], Database["public"]['Tables']["pendientes"]['ComputedFields']> }; Returns: boolean
                           },
"pendiente_nuevo":
{ Args: { "x": Omit<Database["public"]['Tables']["pendientes"]['Row'], Database["public"]['Tables']["pendientes"]['ComputedFields']> }; Returns: boolean
                           },
"pendiente_nuevo_de":
{ Args: { "p_personal": string,"x": Omit<Database["public"]['Tables']["pendientes"]['Row'], Database["public"]['Tables']["pendientes"]['ComputedFields']> }; Returns: boolean[]
                           },
"pendiente_pasar_quien_lo_tiene":
{ Args: { "p_a": string,"p_de": string,"p_servicio": string }; Returns: undefined
                           },
"pendiente_pedido_de_nuevo":
{ Args: { "p": Omit<Database["public"]['Tables']["pendientes"]['Row'], Database["public"]['Tables']["pendientes"]['ComputedFields']> }; Returns: boolean
                           },
"pendiente_quien_lo_dejo":
{ Args: { "p": Omit<Database["public"]['Tables']["pendientes"]['Row'], Database["public"]['Tables']["pendientes"]['ComputedFields']> }; Returns: Json
                           },
"pendiente_reabrir":
{ Args: { "p_datos": Json,"p_pendiente": string,"p_servicio": string }; Returns: Database["public"]['Tables']["pendientes"]['Row']
                          SetofOptions: {
        from: "*"
        to: "pendientes"
        isOneToOne: true
        isSetofReturn: false
      } },
"pendiente_reabrir_del_egreso":
{ Args: { "x": Omit<Database["public"]['Tables']["pendientes"]['Row'], Database["public"]['Tables']["pendientes"]['ComputedFields']> }; Returns: string
                           },
"pendiente_se_cierra_haciendo":
{ Args: { "p": Omit<Database["public"]['Tables']["pendientes"]['Row'], Database["public"]['Tables']["pendientes"]['ComputedFields']> }; Returns: string
                           },
"pendiente_se_deshizo":
{ Args: { "p": Omit<Database["public"]['Tables']["pendientes"]['Row'], Database["public"]['Tables']["pendientes"]['ComputedFields']> }; Returns: boolean
                           },
"pendiente_se_deshizo_json":
{ Args: { "p": Omit<Database["public"]['Tables']["pendientes"]['Row'], Database["public"]['Tables']["pendientes"]['ComputedFields']> }; Returns: Json
                           },
"pendiente_siguiente":
{ Args: { "p": Omit<Database["public"]['Tables']["pendientes"]['Row'], Database["public"]['Tables']["pendientes"]['ComputedFields']> }; Returns: Database["public"]['Tables']["pendientes"]['Row']
                          SetofOptions: {
        from: "pendientes"
        to: "pendientes"
        isOneToOne: true
        isSetofReturn: false
      } },
"pendiente_usa_captura":
{ Args: { "p": Omit<Database["public"]['Tables']["pendientes"]['Row'], Database["public"]['Tables']["pendientes"]['ComputedFields']>,"p_capturada_en": string,"p_labs": (string)[] }; Returns: boolean
                           },
"pendiente_vuelve_lo_que_cerro":
{ Args: { "p_a": string,"p_de": string,"p_servicio": string }; Returns: undefined
                           },
"pendiente_ya_cerrado_por_mi":
{ Args: { "p": Omit<Database["public"]['Tables']["pendientes"]['Row'], Database["public"]['Tables']["pendientes"]['ComputedFields']> }; Returns: boolean
                           },
"pendientes_antiguos":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"pendientes_con_foto":
{ Args: { "t": Database["public"]['Enums']["tipo_archivo"] }; Returns: (Database["public"]['Enums']["tipo_pendiente"])[]
                           },
"pendientes_de_externa":
{ Args: { "p_solicitud": string }; Returns: (string)[]
                           },
"pendientes_de_hoy":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"pendientes_de_hoy_en":
{ Args: { "p_ahora": string }; Returns: Json
                           },
"pendientes_del_servicio":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"pendientes_del_servicio_en":
{ Args: { "p_ahora": string }; Returns: Json
                           },
"pendientes_deshechos":
{ Args: { "p_estancia": string }; Returns: (string)[]
                           },
"pendientes_que_se_dejan":
{ Args: { "p_servicio": string }; Returns: Json
                           },
"pendientes_siguen_al_reabierto":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']>,"p_captura": string,"p_ids": Json }; Returns: undefined
                           },
"pendientes_sin_ver":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']>,"p_decisiones"?: Json,"p_visto": Json }; Returns: Json
                           },
"pendientes_vuelven_al_deshacer":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']>,"p_captura": string }; Returns: number
                           },
"periodo_de_depuracion":
{ Args: { "p_anio": number,"p_mes": number,"p_servicio": string }; Returns: {
              "bytes": number,"copias": number,"corte": string,"desde": string,"exportadas": number,"hasta": string,"motivo": string,"tipo": string
            }[]
                           },
"periodo_de_la_entrega":
{ Args: Record<PropertyKey, never>; Returns: {
              "corte": string,"desde": string,"hasta": string
            }[]
                           },
"periodo_de_serie":
{ Args: { "p_ancla": string,"p_frecuencia": Database["public"]['Enums']["frecuencia_serie"],"p_instante": string,"p_servicio": string }; Returns: Record<string, unknown>
                           },
"permisos_vuelven":
{ Args: { "p_en": string,"p_estancia": string,"p_servicio": string }; Returns: undefined
                           },
"persona_administrada":
{ Args: { "p_persona": string }; Returns: Record<string, unknown>
                           },
"persona_apariencia":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"persona_breve":
{ Args: { "p_persona": string,"p_servicio": string }; Returns: Json
                           },
"persona_de_credencial":
{ Args: { "p_credencial": string,"p_hospital": string }; Returns: {
              "contador": number,"llave_publica": string,"manejador": string,"personal_id": string,"transportes": (string)[]
            }[]
                           },
"persona_de_entrada":
{ Args: { "p_persona": string,"p_unidad": string }; Returns: boolean
                           },
"persona_de_formato":
{ Args: { "p_persona": string,"p_servicio": string }; Returns: Json
                           },
"persona_de_la_colegiada":
{ Args: { "p_persona": string,"p_unidad": string }; Returns: Database["public"]['Tables']["personal"]['Row']
                          SetofOptions: {
        from: "*"
        to: "personal"
        isOneToOne: true
        isSetofReturn: false
      } },
"persona_de_la_jefatura":
{ Args: { "j": Omit<Database["public"]['Tables']["personal"]['Row'], Database["public"]['Tables']["personal"]['ComputedFields']>,"p_persona": string }; Returns: Database["public"]['Tables']["personal"]['Row']
                          SetofOptions: {
        from: "*"
        to: "personal"
        isOneToOne: true
        isSetofReturn: false
      } },
"persona_de_mi_foto":
{ Args: Record<PropertyKey, never>; Returns: Database["public"]['Tables']["personal"]['Row']
                          SetofOptions: {
        from: "*"
        to: "personal"
        isOneToOne: true
        isSetofReturn: false
      } },
"persona_para_codigo":
{ Args: { "p_persona": string,"p_servicio": string,"p_unidad": string }; Returns: Database["public"]['Tables']["personal"]['Row']
                          SetofOptions: {
        from: "*"
        to: "personal"
        isOneToOne: true
        isSetofReturn: false
      } },
"persona_vista_censo":
{ Args: { "p_servicio": string }; Returns: Database["public"]['Tables']["personal"]['Row']
                          SetofOptions: {
        from: "*"
        to: "personal"
        isOneToOne: true
        isSetofReturn: false
      } },
"personal_actual":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"personal_ausente":
{ Args: { "fecha": string,"personal": string }; Returns: boolean
                           },
"personal_declarado":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"personal_para_piso":
{ Args: Record<PropertyKey, never>; Returns: {
              "detalle": string,"id": string,"nombre_completo": string,"tipo": Database["public"]['Enums']["tipo_personal"]
            }[]
                           },
"personal_telegram":
{ Args: Record<PropertyKey, never>; Returns: {
              "personal_id": string,"telegram_usuario": string
            }[]
                           },
"personas_de_la_colegiada":
{ Args: Record<PropertyKey, never>; Returns: {
              "activo": boolean,"codigo_tipo": string,"codigo_vence_en": string,"codigo_vencio_en": string,"envio_canal": string,"envio_en": string,"envio_estado": string,"equipos": number,"estado": string,"grupo": string,"nombre": string,"personal_id": string,"referencia": string,"servicio_origen_nombre": string,"telefono_tapado": string,"tiene_pin": boolean,"tiene_telefono": boolean,"ultimo_ingreso": string
            }[]
                           },
"personas_de_servicio_hospital":
{ Args: { "p_servicio_hospital": string,"p_unidad": string }; Returns: number
                           },
"piezas_del_censo":
{ Args: { "p_estancias": (string)[] }; Returns: Json
                           },
"pin_cuenta_comprobar":
{ Args: { "p": Omit<Database["public"]['Tables']["personal"]['Row'], Database["public"]['Tables']["personal"]['ComputedFields']>,"p_descripcion": string,"p_equipo": string,"p_pin": string }; Returns: {
              "bloqueado_hasta": string,"restantes": number,"resultado": string
            }[]
                           },
"pin_cuenta_definir":
{ Args: { "pin": string,"sesion_auth": string,"usuario": string }; Returns: undefined
                           },
"pin_cuenta_desbloquear":
{ Args: { "sesion_auth": string,"usuario": string }; Returns: undefined
                           },
"pin_cuenta_estado":
{ Args: { "equipo": string,"sesion_auth": string,"usuario": string }; Returns: {
              "bloqueado_hasta": string,"bloqueo_total": boolean,"largo": number,"tiene_pin": boolean,"verificada_con": string
            }[]
                           },
"pin_cuenta_fallos_vigentes":
{ Args: { "persona": string }; Returns: number
                           },
"pin_cuenta_intentos":
{ Args: { "sesion_auth": string,"usuario": string }; Returns: {
              "bloqueado_hasta": string,"bloqueo_total": boolean,"descripcion": string,"sin_ver": number,"ultimo": string,"veces": number,"zona": string
            }[]
                           },
"pin_cuenta_perdonar":
{ Args: { "persona": string }; Returns: undefined
                           },
"pin_cuenta_quitar":
{ Args: { "sesion_auth": string,"usuario": string }; Returns: undefined
                           },
"pin_cuenta_verificar":
{ Args: { "descripcion": string,"equipo": string,"pin": string,"sesion_auth": string,"usuario": string }; Returns: {
              "bloqueado_hasta": string,"restantes": number,"resultado": string
            }[]
                           },
"pin_cuenta_visto":
{ Args: { "sesion_auth": string,"usuario": string }; Returns: undefined
                           },
"pin_es_obvio":
{ Args: { "pin": string }; Returns: boolean
                           },
"pin_v1_vigente":
{ Args: { "p_servicio": string }; Returns: boolean
                           },
"pines_bloqueados":
{ Args: Record<PropertyKey, never>; Returns: {
              "bloqueado_hasta": string,"personal_id": string
            }[]
                           },
"plantillas_mensaje":
{ Args: Record<PropertyKey, never>; Returns: {
              "asunto": string,"canales": (Database["public"]['Enums']["canal_mensaje"])[],"clave": string,"texto": string,"variables": Json
            }[]
                           },
"poner_grupos_contrato_material":
{ Args: { "j": Omit<Database["public"]['Tables']["personal"]['Row'], Database["public"]['Tables']["personal"]['ComputedFields']>,"p_contrato": string,"p_grupos": Json }; Returns: undefined
                           },
"precios_contrato_material":
{ Args: { "p_contrato": string }; Returns: Json
                           },
"prefijos_cie10_validos":
{ Args: { "p": (string)[] }; Returns: boolean
                           },
"prefijos_cie9_de":
{ Args: { "p": (string)[] }; Returns: (string)[]
                           },
"prefijos_cie9_validos":
{ Args: { "p": (string)[] }; Returns: boolean
                           },
"prehash_partes":
{ Args: { "p_prehash": string }; Returns: Record<string, unknown>
                           },
"preparacion_asegurar":
{ Args: { "p_cirugia": string }; Returns: number
                           },
"preparacion_clave":
{ Args: { "t": Database["public"]['Enums']["tarea_preparacion"] }; Returns: string
                           },
"preparacion_del_servicio":
{ Args: { "p_servicio": string }; Returns: number
                           },
"preparacion_tareas":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']> }; Returns: (Database["public"]['Enums']["tarea_preparacion"])[]
                           },
"preparacion_texto":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']>,"p_fecha": string,"t": Database["public"]['Enums']["tarea_preparacion"] }; Returns: string
                           },
"preparar_cirugia_interna":
{ Args: { "p_cirugia": string,"p_fecha": string }; Returns: Database["public"]['Tables']["cirugia_preparacion"]['Row']
                          SetofOptions: {
        from: "*"
        to: "cirugia_preparacion"
        isOneToOne: true
        isSetofReturn: false
      } },
"preparar_cirugias_de_manana":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"primer_arranque":
{ Args: { "p_clave": string,"p_jefe": string,"p_servicio": string,"p_unidad": string,"p_usuario": string }; Returns: string
                           },
"prioridad_ajustes":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"prioridad_asignar":
{ Args: { "p_para": string,"p_pendiente": string,"p_por": string,"p_servicio": string }; Returns: boolean
                           },
"prioridad_marcar":
{ Args: { "p_clave": string,"p_dirigir": boolean,"p_nota": string,"p_para": string,"p_pendiente": string,"p_servicio": string }; Returns: Json
                           },
"prioridad_ronda":
{ Args: { "p_ahora": string,"p_marcada": string }; Returns: number
                           },
"prioridad_tomar_fila":
{ Args: { "p_prioridad": string,"p_servicio": string }; Returns: Database["public"]['Tables']["pendiente_prioridades"]['Row']
                          SetofOptions: {
        from: "*"
        to: "pendiente_prioridades"
        isOneToOne: true
        isSetofReturn: false
      } },
"prioritarios":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"prioritarios_activos_de":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']> }; Returns: Database["public"]['Tables']["pendientes"]['Row'][]
                          SetofOptions: {
        from: "estancias"
        to: "pendientes"
        isOneToOne: false
        isSetofReturn: true
      } },
"prioritarios_del_jefe":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"prioritarios_en":
{ Args: { "p_ahora": string,"p_jefe"?: boolean }; Returns: Json
                           },
"prioritarios_version":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"procedencia_normal":
{ Args: { "p": string }; Returns: string
                           },
"procedimiento_correccion_de":
{ Args: { "p": Omit<Database["public"]['Tables']["programaciones_quirofano"]['Row'], Database["public"]['Tables']["programaciones_quirofano"]['ComputedFields']> }; Returns: Json
                           },
"procedimiento_de_cirugia":
{ Args: { "p_cie9": string,"p_procedimiento_id": string,"p_texto": string }; Returns: string
                           },
"procedimiento_por_revisar":
{ Args: { "p": Omit<Database["public"]['Tables']["programaciones_quirofano"]['Row'], Database["public"]['Tables']["programaciones_quirofano"]['ComputedFields']> }; Returns: Json
                           },
"programacion_aviso_ausente":
{ Args: { "p": Omit<Database["public"]['Tables']["programaciones_quirofano"]['Row'], Database["public"]['Tables']["programaciones_quirofano"]['ComputedFields']> }; Returns: Json
                           },
"programacion_de_ref":
{ Args: { "p_apartar": boolean,"p_id": string,"p_tipo": string,"p_unidad": string }; Returns: Database["public"]['Tables']["programaciones_quirofano"]['Row']
                          SetofOptions: {
        from: "*"
        to: "programaciones_quirofano"
        isOneToOne: true
        isSetofReturn: false
      } },
"programacion_del_dia":
{ Args: { "p_hash": string,"p_ip": string }; Returns: Json
                           },
"programacion_del_dia_huella":
{ Args: { "p_hash": string,"p_ip": string }; Returns: string
                           },
"programacion_del_dia_logo":
{ Args: { "p_hash": string,"p_ip": string }; Returns: string
                           },
"programacion_enlace_de":
{ Args: { "p_hash": string }; Returns: {
              "abre": boolean,"dias": (string)[],"hoy": string,"id": string,"servicio_id": string,"unidad_id": string
            }[]
                           },
"programacion_enlace_huella":
{ Args: { "p_dias": (string)[],"p_hoy": string,"p_id": string,"p_unidad": string }; Returns: string
                           },
"programacion_enlace_vigentes":
{ Args: { "p_dias": (string)[],"p_hoy": string,"p_unidad": string }; Returns: Database["public"]['Tables']["mesa_liberaciones"]['Row'][]
                          SetofOptions: {
        from: "*"
        to: "mesa_liberaciones"
        isOneToOne: false
        isSetofReturn: true
      } },
"programacion_fijar_hora":
{ Args: { "p_hora": string,"p_programacion": string,"p_quien": string,"p_unidad": string }; Returns: undefined
                           },
"programacion_formar":
{ Args: { "p_fecha"?: string,"p_programacion": string,"p_sala"?: string,"p_servicio": string,"p_unidad": string }; Returns: undefined
                           },
"programacion_foto":
{ Args: { "p": Omit<Database["public"]['Tables']["programaciones_quirofano"]['Row'], Database["public"]['Tables']["programaciones_quirofano"]['ComputedFields']> }; Returns: Json
                           },
"programacion_logo_de":
{ Args: { "p_servicio": string,"p_unidad": string }; Returns: string
                           },
"programacion_publica":
{ Args: { "p_hash": string,"p_ip": string }; Returns: Json
                           },
"programacion_publica_huella":
{ Args: { "p_hash": string,"p_ip": string }; Returns: string
                           },
"programacion_publica_semana":
{ Args: { "c": Omit<Database["public"]['Tables']["colegiada_ciclos"]['Row'], Database["public"]['Tables']["colegiada_ciclos"]['ComputedFields']>,"p_hash": string }; Returns: Json
                           },
"programacion_repetida":
{ Args: { "p_mas"?: Json,"p_programacion": string,"p_repetido": Json,"p_unidad": string,"p_visto": Json }; Returns: Database["public"]['Tables']["programaciones_quirofano"]['Row']
                          SetofOptions: {
        from: "*"
        to: "programaciones_quirofano"
        isOneToOne: true
        isSetofReturn: false
      } },
"programacion_tomar":
{ Args: { "p_programacion": string,"p_version"?: number }; Returns: Database["public"]['Tables']["programaciones_quirofano"]['Row']
                          SetofOptions: {
        from: "*"
        to: "programaciones_quirofano"
        isOneToOne: true
        isSetofReturn: false
      } },
"programacion_vista":
{ Args: { "p": Omit<Database["public"]['Tables']["programaciones_quirofano"]['Row'], Database["public"]['Tables']["programaciones_quirofano"]['ComputedFields']> }; Returns: Json
                           },
"programacion_viva":
{ Args: { "p_programacion": string,"p_repetido": Json,"p_unidad": string }; Returns: Database["public"]['Tables']["programaciones_quirofano"]['Row']
                          SetofOptions: {
        from: "*"
        to: "programaciones_quirofano"
        isOneToOne: true
        isSetofReturn: false
      } },
"programacion_viva_de":
{ Args: { "c": Omit<Database["public"]['Tables']["cirugias"]['Row'], Database["public"]['Tables']["cirugias"]['ComputedFields']> }; Returns: Database["public"]['Tables']["programaciones_quirofano"]['Row']
                          SetofOptions: {
        from: "cirugias"
        to: "programaciones_quirofano"
        isOneToOne: true
        isSetofReturn: false
      } },
"programaciones_vivas":
{ Args: { "p_fecha": string,"p_futuras": boolean,"p_sala": string,"p_servicio_hospital": string,"p_turno": Database["public"]['Enums']["turno_quirurgico"],"p_unidad": string }; Returns: number
                           },
"programar_condicion_con":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']>,"p": Omit<Database["public"]['Tables']["pendientes"]['Row'], Database["public"]['Tables']["pendientes"]['ComputedFields']>,"p_protocolo": Json }; Returns: Json
                           },
"programar_directo_faltas":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']> }; Returns: Json
                           },
"programar_directo_fila":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']> }; Returns: Database["public"]['Tables']["programaciones_directas"]['Row'][]
                          SetofOptions: {
        from: "estancias"
        to: "programaciones_directas"
        isOneToOne: false
        isSetofReturn: true
      } },
"programar_directo_impide":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']> }; Returns: Json
                           },
"programar_directo_json":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']>,"x": Omit<Database["public"]['Tables']["programaciones_directas"]['Row'], Database["public"]['Tables']["programaciones_directas"]['ComputedFields']> }; Returns: Json
                           },
"programar_directo_ver":
{ Args: { "p_estancia": string }; Returns: Json
                           },
"programar_directo_vigente":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']> }; Returns: Json
                           },
"programar_efectos":
{ Args: { "p": Omit<Database["public"]['Tables']["programaciones_quirofano"]['Row'], Database["public"]['Tables']["programaciones_quirofano"]['ComputedFields']>,"p_d": Json,"p_lote": string,"p_notas": string,"p_quien": string }; Returns: Database["public"]['Tables']["solicitudes_material"]['Row']
                          SetofOptions: {
        from: "*"
        to: "solicitudes_material"
        isOneToOne: true
        isSetofReturn: false
      } },
"programar_evento":
{ Args: { "motivos"?: (string)[],"origen": string,"p": Omit<Database["public"]['Tables']["pendientes"]['Row'], Database["public"]['Tables']["pendientes"]['ComputedFields']>,"tipo": string }; Returns: string
                           },
"programar_exigir_codigo":
{ Args: { "p_falta": string }; Returns: undefined
                           },
"programar_hecho":
{ Args: { "desde": string,"e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']> }; Returns: boolean
                           },
"programar_json":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']> }; Returns: Json
                           },
"programar_json_de":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']>,"p_ahora": Json }; Returns: Json[]
                           },
"programar_paciente":
{ Args: { "p_cirugia": string,"p_cirujano": string,"p_diagnostico_cie10": string,"p_diagnostico_texto": string,"p_estancia": string,"p_pedir_codigo": boolean,"p_procedimiento_cie9": string,"p_procedimiento_texto": string,"p_quien": string,"p_sangre": Json,"p_servicio": string,"p_sin_protocolo": boolean,"p_unidad": string }; Returns: Json
                           },
"programar_tomar":
{ Args: { "p_pendiente": string }; Returns: Database["public"]['Tables']["pendientes"]['Row']
                          SetofOptions: {
        from: "*"
        to: "pendientes"
        isOneToOne: true
        isSetofReturn: false
      } },
"proteger_guardados":
{ Args: { "p_activo": boolean,"p_modulo": string,"p_servicio": string }; Returns: undefined
                           },
"protocolo_avisos":
{ Args: { "p_semaforo": Json }; Returns: Json
                           },
"protocolo_con":
{ Args: { "d": Json,"e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']>,"p_excepcion": Json,"p_semaforo": Json }; Returns: Json
                           },
"protocolo_de":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']>,"p_labs_abiertos": (string)[],"p_semaforo": Json }; Returns: Json
                           },
"protocolo_detalle":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']>,"p_labs_abiertos": (string)[],"p_semaforo": Json }; Returns: Json
                           },
"protocolo_detalle_con":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']>,"p_labs_abiertos": (string)[],"p_semaforo": Json,"p_valoraciones": Json }; Returns: Json
                           },
"protocolo_detenciones":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']> }; Returns: Json
                           },
"protocolo_detenciones_fila":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']> }; Returns: Json[]
                           },
"protocolo_es_aviso":
{ Args: { "p_clave": string }; Returns: boolean
                           },
"protocolo_es_grave":
{ Args: { "p_clave": string }; Returns: boolean
                           },
"protocolo_excepcion_fila":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']> }; Returns: Database["public"]['Tables']["protocolo_excepciones"]['Row'][]
                          SetofOptions: {
        from: "estancias"
        to: "protocolo_excepciones"
        isOneToOne: false
        isSetofReturn: true
      } },
"protocolo_excepcion_json":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']>,"u": Json,"x": Omit<Database["public"]['Tables']["protocolo_excepciones"]['Row'], Database["public"]['Tables']["protocolo_excepciones"]['ComputedFields']> }; Returns: Json
                           },
"protocolo_excepcion_terminar":
{ Args: { "p_estancia": string }; Returns: undefined
                           },
"protocolo_excepcion_vigente":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']> }; Returns: Json
                           },
"protocolo_faltas_de":
{ Args: { "d": Json }; Returns: Json
                           },
"protocolo_graves":
{ Args: { "p_semaforo": Json }; Returns: Json
                           },
"protocolo_graves_de":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']>,"p_semaforo": Json }; Returns: Json
                           },
"protocolo_juicio":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']>,"p_semaforo": Json }; Returns: Json
                           },
"protocolo_juicio_con":
{ Args: { "d": Json,"e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']>,"p_detenciones": Json,"p_excepcion": Json,"p_semaforo": Json }; Returns: Json
                           },
"protocolo_labs_abiertos":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']> }; Returns: (string)[]
                           },
"protocolo_material":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']>,"p_requiere": boolean }; Returns: undefined
                           },
"protocolo_para_programar":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']> }; Returns: Json
                           },
"protocolo_pendiente":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']> }; Returns: boolean
                           },
"protocolo_propuesto_de":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']> }; Returns: Json
                           },
"protocolo_quien":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']>,"p_dato": string }; Returns: Json
                           },
"protocolo_renglones":
{ Args: Record<PropertyKey, never>; Returns: (string)[]
                           },
"protocolo_revisar":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']>,"p_estado": boolean,"p_modo": string,"p_nuevo": Json,"p_visto": Json }; Returns: undefined
                           },
"protocolo_sugerido":
{ Args: { "via": Database["public"]['Enums']["via_ingreso"] }; Returns: boolean
                           },
"protocolo_tipos_regla":
{ Args: { "al_ingresar": boolean,"e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']> }; Returns: (string)[]
                           },
"protocolo_vpa_abierta":
{ Args: { "p_estancia": string }; Returns: boolean
                           },
"proveedor_de_la_sesion":
{ Args: Record<PropertyKey, never>; Returns: Record<string, unknown>
                           },
"proveedor_del_servicio":
{ Args: { "p_con_bajas"?: boolean,"p_persona": string,"p_servicio": string,"p_unidad": string }; Returns: Database["public"]['Tables']["personal"]['Row']
                          SetofOptions: {
        from: "*"
        to: "personal"
        isOneToOne: true
        isSetofReturn: false
      } },
"proveedores_de_claves":
{ Args: { "p_claves": (string)[],"p_fecha": string,"p_servicio": string }; Returns: {
              "clave": string,"contrato_id": string,"empresa": string,"empresa_id": string,"en_extension": boolean
            }[]
                           },
"proveedores_del_servicio":
{ Args: Record<PropertyKey, never>; Returns: {
              "activo": boolean,"codigo_tipo": string,"codigo_vence_en": string,"codigo_vencio_en": string,"empresa_nombre": string,"envio_canal": string,"envio_en": string,"envio_estado": string,"equipos": number,"estado": string,"nombre": string,"personal_id": string,"referencia": string,"telefono_tapado": string,"tiene_pin": boolean,"tiene_telefono": boolean,"ultimo_ingreso": string
            }[]
                           },
"proximos_por_programar":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"publicacion_vigente":
{ Args: { "p_fecha": string,"p_servicio": string }; Returns: Json
                           },
"publicaciones_rango":
{ Args: { "p_desde": string,"p_hasta": string }; Returns: Json
                           },
"puede_anular_ingreso":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']> }; Returns: boolean
                           },
"puede_anular_ingreso_de":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']>,"p_es_jefe": boolean,"p_personal": string,"p_uid": string }; Returns: boolean
                           },
"puede_anular_pendiente":
{ Args: { "x": Omit<Database["public"]['Tables']["pendientes"]['Row'], Database["public"]['Tables']["pendientes"]['ComputedFields']> }; Returns: boolean
                           },
"puede_anular_pendiente_de":
{ Args: { "p_es_jefe": boolean,"p_personal": string,"x": Omit<Database["public"]['Tables']["pendientes"]['Row'], Database["public"]['Tables']["pendientes"]['ComputedFields']> }; Returns: boolean
                           },
"puede_cerrar_relevo":
{ Args: { "p_corte": string,"p_persona": string,"p_servicio": string }; Returns: boolean
                           },
"puede_con_anuncio":
{ Args: { "p_ruta": string }; Returns: boolean
                           },
"puede_configurar_quirofano":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"puede_deshacer_anulado":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']> }; Returns: boolean
                           },
"puede_leer_foto":
{ Args: { "p_ruta": string }; Returns: boolean
                           },
"puede_leer_logo":
{ Args: { "p_ruta": string }; Returns: boolean
                           },
"puede_leer_objeto":
{ Args: { "p_bucket": string,"p_ruta": string }; Returns: boolean
                           },
"puede_no_aplica_con":
{ Args: { "p_completa": boolean,"p_es_jefe": boolean,"p_personal": string,"p_vpa_exigida": boolean,"x": Omit<Database["public"]['Tables']["pendientes"]['Row'], Database["public"]['Tables']["pendientes"]['ComputedFields']> }; Returns: boolean
                           },
"puede_no_aplica_de":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']>,"p_completa": boolean,"p_es_jefe": boolean,"p_personal": string,"x": Omit<Database["public"]['Tables']["pendientes"]['Row'], Database["public"]['Tables']["pendientes"]['ComputedFields']> }; Returns: boolean
                           },
"puede_programar_directo":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"puede_subir_logo":
{ Args: { "p_ruta": string }; Returns: boolean
                           },
"puede_subir_objeto":
{ Args: { "p_bucket": string,"p_ruta": string }; Returns: boolean
                           },
"puedo_completar":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"quien_cambio_tras_pedir":
{ Args: { "p": Omit<Database["public"]['Tables']["pendientes"]['Row'], Database["public"]['Tables']["pendientes"]['ComputedFields']>,"p_desde": string }; Returns: Json
                           },
"quien_le_puso_algo":
{ Args: { "p": Omit<Database["public"]['Tables']["pendientes"]['Row'], Database["public"]['Tables']["pendientes"]['ComputedFields']> }; Returns: Json
                           },
"quien_lo_anulo":
{ Args: { "p_registro": string,"p_tabla": string }; Returns: Json
                           },
"quirofano_anular_urgencia_de_estancia":
{ Args: { "p_estancia": string }; Returns: number
                           },
"quirofano_aviso_cirujano":
{ Args: { "p_cirujano": string,"p_fecha": string,"p_servicio": string }; Returns: Json
                           },
"quirofano_aviso_vigencia":
{ Args: { "p_cirugia": string,"p_fecha": string }; Returns: Json
                           },
"quirofano_avisos":
{ Args: { "p_excluir": (string)[],"p_fin": string,"p_inicio": string,"p_lugar": Json,"p_sala": string,"p_unidad": string }; Returns: Json
                           },
"quirofano_cambio_de_dia":
{ Args: { "p": Omit<Database["public"]['Tables']["programaciones_quirofano"]['Row'], Database["public"]['Tables']["programaciones_quirofano"]['ComputedFields']>,"p_fecha_antes": string }; Returns: Json
                           },
"quirofano_canal":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"quirofano_candados":
{ Args: { "p_claves": (string)[] }; Returns: undefined
                           },
"quirofano_cirugia_vista":
{ Args: { "p": Omit<Database["public"]['Tables']["programaciones_quirofano"]['Row'], Database["public"]['Tables']["programaciones_quirofano"]['ComputedFields']>,"p_propio": string }; Returns: Json
                           },
"quirofano_cumplir_pendiente_cierre":
{ Args: { "c": Omit<Database["public"]['Tables']["cirugias"]['Row'], Database["public"]['Tables']["cirugias"]['ComputedFields']>,"p_nota": string,"p_quien": string }; Returns: undefined
                           },
"quirofano_detener_por_causa":
{ Args: { "p_causa": string,"p_estancia": string,"p_quien": string,"p_servicio": string,"p_tipo": string }; Returns: string
                           },
"quirofano_donadores_de_piso":
{ Args: { "p_estancia": string }; Returns: Json
                           },
"quirofano_edad":
{ Args: { "p_fecha": string,"p_paciente": string,"p_respaldo": number }; Returns: number
                           },
"quirofano_enviar":
{ Args: { "p_fecha": string,"p_sala": string,"p_servicio_hospital": string,"p_unidad": string }; Returns: undefined
                           },
"quirofano_es_piso":
{ Args: { "p": Omit<Database["public"]['Tables']["programaciones_quirofano"]['Row'], Database["public"]['Tables']["programaciones_quirofano"]['ComputedFields']> }; Returns: boolean
                           },
"quirofano_exigir_configurar":
{ Args: { "p_unidad": string }; Returns: string
                           },
"quirofano_exigir_programar":
{ Args: { "p_unidad": string }; Returns: string
                           },
"quirofano_exigir_servicio":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"quirofano_libre":
{ Args: { "p_excluir": (string)[],"p_fin": string,"p_inicio": string,"p_sala": string }; Returns: boolean
                           },
"quirofano_ligar_servicios":
{ Args: { "p_anfitrion": string,"p_unidad": string }; Returns: undefined
                           },
"quirofano_lugar":
{ Args: { "p_inicio": string,"p_piso": boolean,"p_propio": string,"p_sala": string,"p_unidad": string }; Returns: Json
                           },
"quirofano_material_de_cirugia":
{ Args: { "c": Omit<Database["public"]['Tables']["cirugias"]['Row'], Database["public"]['Tables']["cirugias"]['ComputedFields']>,"p_crear": boolean }; Returns: Database["public"]['Tables']["solicitudes_material"]['Row']
                          SetofOptions: {
        from: "*"
        to: "solicitudes_material"
        isOneToOne: true
        isSetofReturn: false
      } },
"quirofano_mes":
{ Args: { "p_mes": string }; Returns: Json
                           },
"quirofano_nombre_cie9":
{ Args: { "p_cie9": string,"p_texto": string }; Returns: string
                           },
"quirofano_pendiente_sin_cierre":
{ Args: { "p_cirugia": string }; Returns: string
                           },
"quirofano_pendientes_sin_cierre_todos":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"quirofano_puede_mover":
{ Args: { "p_fecha_antes": string,"p_fecha_nueva": string,"p_unidad": string }; Returns: undefined
                           },
"quirofano_revisar":
{ Args: { "p_ahora": Json,"p_columnas"?: Json,"p_con_version"?: boolean,"p_nuevo": Json,"p_registro": string,"p_repetido": Json,"p_tabla": string,"p_visto": Json }; Returns: string
                           },
"quirofano_sembrar":
{ Args: { "p_anfitrion": string,"p_unidad": string }; Returns: undefined
                           },
"quirofano_sin_cierre_horas":
{ Args: { "p_servicio": string }; Returns: number
                           },
"quirofano_soltar_cancelada":
{ Args: { "p_causa": string,"p_estancia": string,"p_servicio": string }; Returns: Database["public"]['Enums']["estado_estancia"]
                           },
"quirofano_tomar_externa":
{ Args: { "p_cirugia": string,"p_servicio": string }; Returns: undefined
                           },
"quirofano_tomar_propia":
{ Args: { "p_programacion": string,"p_servicio": string,"p_version": number }; Returns: Database["public"]['Tables']["programaciones_quirofano"]['Row']
                          SetofOptions: {
        from: "*"
        to: "programaciones_quirofano"
        isOneToOne: true
        isSetofReturn: false
      } },
"quirofano_turno_dueno":
{ Args: { "p_minuto": number,"p_turno": Database["public"]['Enums']["turno_quirurgico"],"p_unidad": string }; Returns: Database["public"]['Enums']["turno_quirurgico"]
                           },
"quirofano_turnos_minutos":
{ Args: { "p_unidad": string }; Returns: {
              "fin": number,"ini": number,"turno": Database["public"]['Enums']["turno_quirurgico"]
            }[]
                           },
"quirofano_ubicar":
{ Args: { "p_instante": string,"p_unidad": string }; Returns: {
              "fecha": string,"minuto": number,"turno": Database["public"]['Enums']["turno_quirurgico"]
            }[]
                           },
"quirofano_valido":
{ Args: { "q": Json }; Returns: boolean
                           },
"quirofano_version":
{ Args: { "p_desde": string,"p_hasta": string }; Returns: string
                           },
"quirofano_volver_a_pedir_control":
{ Args: { "c": Omit<Database["public"]['Tables']["cirugias"]['Row'], Database["public"]['Tables']["cirugias"]['ComputedFields']>,"e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']> }; Returns: undefined
                           },
"raiz_busqueda":
{ Args: { "p": string }; Returns: string
                           },
"rango_bandera_censo":
{ Args: { "clave": string }; Returns: unknown
                           },
"rango_dias_valido":
{ Args: { "p": (number)[] }; Returns: boolean
                           },
"rango_lab_valido":
{ Args: { "p_clave": string,"p_unidad_pcr": string,"r": Json }; Returns: boolean
                           },
"raros_faltantes":
{ Args: { "p_datos": Json }; Returns: (string)[]
                           },
"recalcular_estado":
{ Args: { "estancia": string }; Returns: Database["public"]['Enums']["estado_estancia"]
                           },
"recalcular_vigencias_contrato":
{ Args: { "p_contrato": string }; Returns: undefined
                           },
"rechazar_captura_usada":
{ Args: { "p": Omit<Database["public"]['Tables']["pendientes"]['Row'], Database["public"]['Tables']["pendientes"]['ComputedFields']> }; Returns: undefined
                           },
"rechazar_por_cambio":
{ Args: { "p_que": string,"p_quien": Json }; Returns: undefined
                           },
"rechazar_si_cambio":
{ Args: { "p": Omit<Database["public"]['Tables']["pendientes"]['Row'], Database["public"]['Tables']["pendientes"]['ComputedFields']> }; Returns: undefined
                           },
"rechazar_si_lo_rehicieron":
{ Args: { "p": Omit<Database["public"]['Tables']["pendientes"]['Row'], Database["public"]['Tables']["pendientes"]['ComputedFields']> }; Returns: undefined
                           },
"rechazar_si_otra_persona_anoto":
{ Args: { "p": Omit<Database["public"]['Tables']["pendientes"]['Row'], Database["public"]['Tables']["pendientes"]['ComputedFields']> }; Returns: undefined
                           },
"rechazar_ya_hecho":
{ Args: { "p_en": string,"p_por": string,"p_servicio": string,"p_ya": string }; Returns: undefined
                           },
"recien_ingresado_hasta":
{ Args: { "p_ingreso": string,"p_servicio": string }; Returns: string
                           },
"recien_puesta":
{ Args: { "p": Omit<Database["public"]['Tables']["programaciones_quirofano"]['Row'], Database["public"]['Tables']["programaciones_quirofano"]['ComputedFields']>,"p_deshacer": Json,"p_quien": string }; Returns: boolean
                           },
"recuperacion_disponible":
{ Args: { "p_codigo_hash": string }; Returns: boolean
                           },
"recuperar_jefe":
{ Args: { "p_codigo_hash": string,"p_correo": string }; Returns: string
                           },
"regiones_sistemas_material":
{ Args: Record<PropertyKey, never>; Returns: {
              "region": string,"sistemas": number
            }[]
                           },
"registrar_entrante_telegram":
{ Args: { "p_chat_id": number,"p_comando": string,"p_resultado": string }; Returns: undefined
                           },
"registrar_evento_acceso":
{ Args: { "p_auth_user"?: string,"p_detalle"?: string,"p_personal"?: string,"p_servicio": string,"p_sesion"?: string,"p_tipo": string }; Returns: undefined
                           },
"registrar_freno_ip":
{ Args: { "p_hospital": string,"p_operacion": string }; Returns: undefined
                           },
"registrar_intento":
{ Args: { "clave": string,"maximo": number,"ventana": string }; Returns: boolean
                           },
"registrar_lectura":
{ Args: { "accion": string,"objeto_id": string,"objeto_tipo": string }; Returns: undefined
                           },
"registrar_limite_anonimos":
{ Args: { "p_boleto": string,"p_enlace": string }; Returns: undefined
                           },
"registrar_llegada_urgencias":
{ Args: { "p_aproximada"?: boolean,"p_estancia": string,"p_llegada": string }; Returns: Database["public"]['Tables']["esperas_de_cama"]['Row']
                          SetofOptions: {
        from: "*"
        to: "esperas_de_cama"
        isOneToOne: true
        isSetofReturn: false
      } },
"registrar_solicitud":
{ Args: { "p": Omit<Database["public"]['Tables']["pendientes"]['Row'], Database["public"]['Tables']["pendientes"]['ComputedFields']>,"p_clave": string,"p_folio": number,"p_formato": string,"p_modo": string }; Returns: Database["public"]['Tables']["pendiente_solicitudes"]['Row']
                          SetofOptions: {
        from: "*"
        to: "pendiente_solicitudes"
        isOneToOne: true
        isSetofReturn: false
      } },
"registro_error_cirugias":
{ Args: { "p_estancia": string }; Returns: Json
                           },
"registro_error_revisar":
{ Args: { "p_cirugia": Json,"p_cirugias": Json }; Returns: undefined
                           },
"reglas_residentes_de":
{ Args: { "p_servicio": string }; Returns: Json
                           },
"relevo_con_residentes":
{ Args: { "p_corte": string,"p_entrega": string,"p_recibe": string,"p_servicio": string }; Returns: boolean
                           },
"relevo_de_entrega":
{ Args: { "instante": string,"servicio": string }; Returns: {
              "corte": string,"entrega": string,"recibe": string
            }[]
                           },
"relevo_para":
{ Args: { "p_instante": string,"p_persona": string,"p_servicio": string }; Returns: {
              "corte": string,"entrega": string,"recibe": string
            }[]
                           },
"relevo_por_recibir":
{ Args: { "p_instante": string,"p_persona": string,"p_servicio": string }; Returns: string
                           },
"relevo_que_se_debe":
{ Args: { "p_instante": string,"p_servicio": string }; Returns: string
                           },
"renderizar_mensaje":
{ Args: { "p_plantilla": string,"p_variables": Json }; Returns: {
              "asunto": string,"texto": string
            }[]
                           },
"renglon_de_texto":
{ Args: { "t": string }; Returns: string
                           },
"renglon_identidad_valido":
{ Args: { "maximo": number,"t": Json }; Returns: boolean
                           },
"renglones_de_solicitudes":
{ Args: { "p_servicio": string,"p_solo_colegiada": boolean,"p_unidad": string }; Returns: {
              "categoria": string,"creada_en": string,"estado": string,"grado": string,"id": string,"nombre": string,"parecido_desde": string,"parecido_es_solicitud": boolean,"parecido_nombre": string,"parecido_tipo": string,"resuelta_en": string,"rotante": boolean,"servicio_hospital": string
            }[]
                           },
"reparto_claves_material":
{ Args: { "p_servicio": string }; Returns: {
              "clave": string,"desde": string,"empresa_id": string,"hasta": string
            }[]
                           },
"reparto_material_json":
{ Args: { "p_servicio": string }; Returns: Json
                           },
"reparto_sistemas_material":
{ Args: { "p_fecha"?: string }; Returns: {
              "empresas": Json,"sin_contrato": number,"sistema_id": string
            }[]
                           },
"repetido_se_retiro":
{ Args: { "p_columnas": (string)[],"p_registro": string,"p_tabla": string,"p_ya_no": boolean }; Returns: undefined
                           },
"repetido_ya_no":
{ Args: { "p_en"?: string,"p_por"?: string,"p_ya_no": boolean }; Returns: undefined
                           },
"reporte_del_piso":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"reporte_del_piso_en":
{ Args: { "p_ahora": string }; Returns: Json
                           },
"reportes_del_jefe":
{ Args: { "p_mes"?: string }; Returns: Json
                           },
"residente_activo":
{ Args: { "p_persona": string,"p_servicio": string }; Returns: Database["public"]['Tables']["personal"]['Row']
                          SetofOptions: {
        from: "*"
        to: "personal"
        isOneToOne: true
        isSetofReturn: false
      } },
"resultado_anotar":
{ Args: { "p_clase": string,"p_estancia": string,"p_id": string }; Returns: undefined
                           },
"resultado_de_pendiente":
{ Args: { "p": Omit<Database["public"]['Tables']["pendientes"]['Row'], Database["public"]['Tables']["pendientes"]['ComputedFields']> }; Returns: Json
                           },
"resultado_de_pendiente_con":
{ Args: { "p": Omit<Database["public"]['Tables']["pendientes"]['Row'], Database["public"]['Tables']["pendientes"]['ComputedFields']>,"p_cfg": Json }; Returns: Json
                           },
"resultado_de_pendiente_id":
{ Args: { "p_pendiente": string,"p_servicio": string }; Returns: Json
                           },
"resultados_ligados_desde":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"resumen_accesos_del_servicio":
{ Args: Record<PropertyKey, never>; Returns: {
              "con_enlace": number,"con_pin": number,"enlaces_hasta": string,"hoy": string,"plazo_iniciado": boolean,"total": number
            }[]
                           },
"resumen_de_persona":
{ Args: { "p_persona": string }; Returns: string
                           },
"retirar_ingreso_de_cirugia":
{ Args: { "c": Omit<Database["public"]['Tables']["cirugias"]['Row'], Database["public"]['Tables']["cirugias"]['ComputedFields']>,"e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']>,"p_motivo": string }; Returns: undefined
                           },
"reto_consumir":
{ Args: { "id": string,"proposito": string,"sujeto": string }; Returns: string
                           },
"reto_crear":
{ Args: { "proposito": string,"reto": string,"sujeto": string }; Returns: string
                           },
"revisar_cama":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']>,"p_ajena": boolean,"p_cama": string,"p_visto": Json }; Returns: string
                           },
"revisar_cambio_de_activo":
{ Args: { "p_cambio": number,"p_persona": string }; Returns: undefined
                           },
"revisar_codigo":
{ Args: { "p_equipo": string,"p_hospital": string,"p_huella": string,"p_persona": string }; Returns: Record<string, unknown>
                           },
"revisar_decision":
{ Args: { "p_pendiente": string,"p_sobre": string,"p_vista": string }; Returns: undefined
                           },
"revisar_estado":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']>,"p_estado": string,"p_motivo": string,"p_visto": Json }; Returns: string
                           },
"revisar_guardado":
{ Args: { "p_ahora": Json,"p_columnas"?: Json,"p_modulo": string,"p_nuevo": Json,"p_registro": string,"p_tabla": string,"p_visto": Json }; Returns: string
                           },
"revisar_lo_visto":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']>,"p_valoracion"?: string,"p_visto": Json }; Returns: undefined
                           },
"revisar_persona":
{ Args: { "p_compartida": boolean,"p_persona": string }; Returns: undefined
                           },
"revisar_personas_nuevas":
{ Args: { "p_nombres": (string)[] }; Returns: {
              "nombre": string,"orden": number,"persona": string
            }[]
                           },
"revisar_protocolo":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']>,"p_visto": Json }; Returns: undefined
                           },
"revisar_repetido":
{ Args: { "p_ahora": Json,"p_columnas"?: Json,"p_nuevo": Json,"p_registro": string,"p_tabla": string }; Returns: undefined
                           },
"revisar_siempre":
{ Args: { "p_ahora": Json,"p_columnas": Json,"p_nuevo": Json,"p_registro": string,"p_tabla": string,"p_visto": Json }; Returns: string
                           },
"revisar_tope_de_archivos":
{ Args: { "p_bytes": number,"p_persona": string,"p_servicio": string }; Returns: undefined
                           },
"revisar_ultimo":
{ Args: { "p_dato": string,"p_visto": Json,"p_visto_es": Json,"p_vivo": Json }; Returns: undefined
                           },
"revocar_sesion":
{ Args: { "nueva": string,"sesion": string }; Returns: undefined
                           },
"rol_del_servicio":
{ Args: { "fecha"?: string }; Returns: {
              "ausente": boolean,"ausente_hasta": string,"nombre_completo": string,"orden_rol": number,"personal_id": string,"siguiente": boolean,"ultimo": boolean
            }[]
                           },
"rota_ese_dia":
{ Args: { "p_dia": string,"p_persona": string,"p_servicio": string }; Returns: boolean
                           },
"rotacion_como_esta":
{ Args: { "r": Omit<Database["public"]['Tables']["residentes"]['Row'], Database["public"]['Tables']["residentes"]['ComputedFields']> }; Returns: Json
                           },
"rotacion_terminada":
{ Args: { "p_persona": string,"p_servicio": string }; Returns: boolean
                           },
"rotacion_vencio_desde":
{ Args: { "p_desde": string,"p_persona": string,"p_servicio": string }; Returns: boolean
                           },
"rotacion_vigente":
{ Args: { "servicio": string }; Returns: Database["public"]['Tables']["guardia_rotaciones"]['Row']
                          SetofOptions: {
        from: "*"
        to: "guardia_rotaciones"
        isOneToOne: true
        isSetofReturn: false
      } },
"rotaciones_del_servicio":
{ Args: Record<PropertyKey, never>; Returns: {
              "anteriores": Json,"cierra_en": string,"de_guardia": boolean,"residente_id": string
            }[]
                           },
"rotaciones_por_soltar":
{ Args: { "p_servicio": string }; Returns: string[]
                           },
"rotaciones_vencidas_servicio":
{ Args: { "p_servicio": string }; Returns: number
                           },
"rotaciones_vencidas_todas":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"rotar_orden":
{ Args: { "k": number,"orden": (string)[] }; Returns: (string)[]
                           },
"ruta_de_anuncio":
{ Args: { "p_imagen": string,"p_servicio": string }; Returns: string
                           },
"ruta_foto_perfil":
{ Args: { "p_id": string,"p_persona": string,"p_servicio": string,"p_unidad": string }; Returns: string
                           },
"ruta_logo_valida":
{ Args: { "p_ranura": string,"p_ruta": string,"p_servicio": string }; Returns: boolean
                           },
"sala_propia_de":
{ Args: { "p_sala": string,"p_unidad": string }; Returns: string
                           },
"sala_servicios_visto":
{ Args: { "p_servicios": (string)[],"p_todos": boolean }; Returns: Json
                           },
"sala_soltar_servicio":
{ Args: { "p_sala": string,"p_servicio": string,"p_unidad": string }; Returns: undefined
                           },
"sala_tomar":
{ Args: { "p_sala": string,"p_unidad": string,"p_version"?: number }; Returns: Database["public"]['Tables']["salas"]['Row']
                          SetofOptions: {
        from: "*"
        to: "salas"
        isOneToOne: true
        isSetofReturn: false
      } },
"salas_del_dia":
{ Args: { "p_cirugias": Json,"p_fecha": string,"p_propio": string,"p_unidad": string }; Returns: Json
                           },
"salida_tomar_cama":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']>,"p_cama": string,"p_que": string }; Returns: Database["public"]['Tables']["estancias"]['Row']
                          SetofOptions: {
        from: "*"
        to: "estancias"
        isOneToOne: true
        isSetofReturn: false
      } },
"salida_unidad_json":
{ Args: { "s": Omit<Database["public"]['Tables']["salidas_de_unidad"]['Row'], Database["public"]['Tables']["salidas_de_unidad"]['ComputedFields']> }; Returns: Json
                           },
"salidas_de_unidad_json":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']> }; Returns: Json
                           },
"salud":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"salud_acceso":
{ Args: Record<PropertyKey, never>; Returns: {
              "tarea_programada": boolean,"unidades": number,"unidades_sin_direccion": number
            }[]
                           },
"salud_acceso_del_servicio":
{ Args: Record<PropertyKey, never>; Returns: {
              "con_direccion": boolean,"fallas_de_clave": number,"limite_anonimos": number,"tarea_programada": boolean
            }[]
                           },
"semaforo_con":
{ Args: { "abiertos": (string)[],"cfg": Json,"e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']>,"labs": Json,"p_urgencia": Json,"p_vpa": Json,"p_vpo": Json,"vig": Json }; Returns: Json
                           },
"semaforo_de":
{ Args: { "abiertos": (string)[],"cfg": Json,"e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']>,"labs": Json,"p_vpa": Json,"p_vpo": Json,"vig": Json }; Returns: Json
                           },
"semaforo_espera":
{ Args: { "p_dias": number,"p_umbral": number }; Returns: string
                           },
"semaforo_prequirurgico":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']> }; Returns: Json
                           },
"sembrar_catalogos_servicio":
{ Args: { "servicio": string }; Returns: Json
                           },
"sembrar_cie9_material":
{ Args: { "p_servicio": string }; Returns: number
                           },
"sembrar_festivos":
{ Args: { "p_unidad": string }; Returns: number
                           },
"sembrar_sistemas_material":
{ Args: { "p_servicio": string }; Returns: number
                           },
"serie_cadena_de_pendiente":
{ Args: { "p_pendiente": string,"p_servicio": string }; Returns: (string)[]
                           },
"serie_cerrar_vuelta":
{ Args: { "p_motivo": string,"p_por": string,"p_resultado": string,"v": Omit<Database["public"]['Tables']["pendiente_serie_vueltas"]['Row'], Database["public"]['Tables']["pendiente_serie_vueltas"]['ComputedFields']> }; Returns: undefined
                           },
"serie_de_pendiente":
{ Args: { "p_pendiente": string,"p_servicio": string }; Returns: Json
                           },
"serie_motivo_omision":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']>,"p_desde": string,"p_hasta": string }; Returns: string
                           },
"serie_nombre":
{ Args: { "p_descripcion": string,"p_tipo": Database["public"]['Enums']["tipo_pendiente"] }; Returns: string
                           },
"serie_nota_de_cierre":
{ Args: { "p_motivo": string,"p_resultado": string }; Returns: string
                           },
"serie_nueva_vuelta":
{ Args: { "p_desde": string,"p_hasta": string,"s": Omit<Database["public"]['Tables']["pendiente_series"]['Row'], Database["public"]['Tables']["pendiente_series"]['ComputedFields']> }; Returns: Database["public"]['Tables']["pendiente_serie_vueltas"]['Row']
                          SetofOptions: {
        from: "*"
        to: "pendiente_serie_vueltas"
        isOneToOne: true
        isSetofReturn: false
      } },
"serie_poner_al_dia":
{ Args: { "p_ahora": string,"p_serie": string,"p_servicio": string }; Returns: number
                           },
"serie_resumen":
{ Args: { "s": Omit<Database["public"]['Tables']["pendiente_series"]['Row'], Database["public"]['Tables']["pendiente_series"]['ComputedFields']> }; Returns: Json
                           },
"serie_terminar_una":
{ Args: { "p_clave"?: string,"p_motivo": string,"p_por": string,"s": Omit<Database["public"]['Tables']["pendiente_series"]['Row'], Database["public"]['Tables']["pendiente_series"]['ComputedFields']> }; Returns: undefined
                           },
"series_al_dia_en":
{ Args: { "p_ahora": string,"p_servicio": string }; Returns: number
                           },
"series_al_dia_todas":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"series_de_estancia":
{ Args: { "p_estancia": string }; Returns: Json
                           },
"series_del_piso":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"series_terminar":
{ Args: { "p_estancia": string,"p_motivo": string,"p_por": string,"p_servicio": string }; Returns: number
                           },
"series_vuelven_al_deshacer":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']>,"p_captura": string }; Returns: number
                           },
"servicio_colegiada":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"servicio_de_tarea":
{ Args: Record<PropertyKey, never>; Returns: unknown
                          SetofOptions: {
        from: "*"
        to: "servicio_de_tarea"
        isOneToOne: true
        isSetofReturn: false
      } },
"servicio_hospital_no_se_quita":
{ Args: { "h": Omit<Database["public"]['Tables']["servicios_hospital"]['Row'], Database["public"]['Tables']["servicios_hospital"]['ComputedFields']>,"p_unidad": string }; Returns: string
                           },
"servicio_hospital_propio":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"servicio_hospital_que_opera":
{ Args: { "p_servicio": string,"p_unidad": string }; Returns: Database["public"]['Tables']["servicios_hospital"]['Row']
                          SetofOptions: {
        from: "*"
        to: "servicios_hospital"
        isOneToOne: true
        isSetofReturn: false
      } },
"servicio_id":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"servicio_proveedor":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"servicios_de_registro":
{ Args: { "p_codigo": string }; Returns: {
              "id": string,"nombre": string,"opera": boolean
            }[]
                           },
"servicios_del_hospital":
{ Args: { "p_unidad": string }; Returns: (string)[]
                           },
"servicios_hospital_de_fabrica":
{ Args: Record<PropertyKey, never>; Returns: {
              "abreviatura": string,"claves": (string)[],"nombre": string,"opera": boolean,"orden": number
            }[]
                           },
"sesion":
{ Args: Record<PropertyKey, never>; Returns: Database["public"]['Tables']["sesiones_dispositivo"]['Row']
                          SetofOptions: {
        from: "*"
        to: "sesiones_dispositivo"
        isOneToOne: true
        isSetofReturn: false
      } },
"sesion_auth_id":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"sesion_con_zona":
{ Args: Record<PropertyKey, never>; Returns: {
              "sesion": Database["public"]['Tables']["sesiones_dispositivo"]['Row'],"zona_horaria": string
            }[]
                           },
"sigue_desde":
{ Args: { "p_desde": string,"p_persona": string,"p_servicio": string }; Returns: boolean
                           },
"sigue_en_rotacion":
{ Args: { "p_persona": string }; Returns: boolean
                           },
"sin_acentos":
{ Args: { "t": string }; Returns: string
                           },
"sin_cierre_registrado":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"sin_empezar":
{ Args: { "persona": string }; Returns: boolean
                           },
"sincronizar_espera_cama":
{ Args: { "p_desde"?: string,"p_estancia": string,"p_evento"?: string,"p_hasta"?: string }; Returns: undefined
                           },
"sincronizar_pendientes_diagnostico":
{ Args: { "p_estancia": string }; Returns: undefined
                           },
"sincronizar_programar":
{ Args: { "estancia": string }; Returns: undefined
                           },
"sincronizar_programar_del_servicio":
{ Args: { "p_servicio": string }; Returns: number
                           },
"sincronizar_programar_todos":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"sistema_material":
{ Args: { "p_id": string }; Returns: {
              "activo": boolean,"cie9_prefijos": (string)[],"id": string,"nombre": string,"origen": string,"para": string,"por_revisar": boolean,"region": string,"renglones": Json,"version": number
            }[]
                           },
"sistemas_material":
{ Args: { "p_region"?: string,"p_texto"?: string }; Returns: {
              "activo": boolean,"cie9_prefijos": (string)[],"id": string,"juegos": number,"nombre": string,"origen": string,"para": string,"piezas": number,"por_revisar": boolean,"region": string,"version": number
            }[]
                           },
"solicitud_como_esta":
{ Args: { "p_yo": string,"s": unknown }; Returns: Json
                           },
"solicitud_json":
{ Args: { "p_solicitud": string }; Returns: Json
                           },
"solicitud_vigente":
{ Args: { "p_pendiente": string }; Returns: Database["public"]['Tables']["pendiente_solicitudes"]['Row']
                          SetofOptions: {
        from: "*"
        to: "pendiente_solicitudes"
        isOneToOne: true
        isSetofReturn: false
      } },
"solicitud_ya_registrada_por_mi":
{ Args: { "p": Omit<Database["public"]['Tables']["pendientes"]['Row'], Database["public"]['Tables']["pendientes"]['ComputedFields']> }; Returns: boolean
                           },
"solicitudes_aparte":
{ Args: { "p_unidad": string }; Returns: (string)[]
                           },
"solicitudes_de_mi_colegiada":
{ Args: Record<PropertyKey, never>; Returns: {
              "aparte": boolean,"categoria": string,"creada_en": string,"estado": string,"grado": string,"id": string,"nombre": string,"parecido_desde": string,"parecido_es_solicitud": boolean,"parecido_nombre": string,"parecido_tipo": string,"resuelta_en": string,"rotante": boolean,"servicio_hospital": string
            }[]
                           },
"solicitudes_de_mi_servicio":
{ Args: Record<PropertyKey, never>; Returns: {
              "categoria": string,"creada_en": string,"estado": string,"grado": string,"id": string,"matricula": string,"matricula_de": string,"nombre": string,"parecido_desde": string,"parecido_es_solicitud": boolean,"parecido_nombre": string,"parecido_tipo": string,"resuelta_en": string,"rotante": boolean,"servicio_hospital": string
            }[]
                           },
"solicitudes_de_pendientes":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"solicitudes_del_proveedor":
{ Args: { "p_desde"?: string,"p_hasta"?: string }; Returns: Json
                           },
"solicitudes_del_servicio":
{ Args: { "p_desde"?: string,"p_hasta"?: string }; Returns: {
              "agregado": string,"archivos": number,"cerrada_el": string,"cerrada_por": string,"cirugia_id": string,"cirujano": string,"cirujano_id": string,"diagnostico": string,"diagnostico_catalogo": string,"diagnostico_cie10": string,"diagnostico_grupo": string,"diagnostico_grupo_texto": string,"dias_incapacidad": number,"edad": number,"enviada_el": string,"enviada_en": string,"espera_corre": boolean,"espera_dias_habiles": number,"espera_semaforo": string,"estado": string,"estado_cirugia": Database["public"]['Enums']["estado_cirugia"],"estudios": Json,"fecha_cirugia": string,"historial": Json,"incapacidad_inicio": string,"incapacidad_tipo": string,"inicio": string,"laboratorios_fecha": string,"laboratorios_vence": string,"material_estado": Database["public"]['Enums']["estado_material"],"material_nombre": string,"medico": string,"medico_id": string,"mia": boolean,"motivo": string,"nss": string,"operada_el": string,"paciente": string,"paciente_id": string,"prioritaria": boolean,"procedimiento": string,"procedimiento_catalogo": string,"procedimiento_cie9": string,"programacion_estado": string,"programada_el": string,"prolongada": boolean,"que_falta": string,"requiere_material": boolean,"ruta": string,"sala": string,"sangre_paquetes": number,"sangre_tipo": string,"solicitud_id": string,"suspendida_el": string,"turno": string,"veces_suspendida": number,"version": number,"vpa_fecha": string,"vpa_vence": string,"vpo_fecha": string,"vpo_vence": string
            }[]
                           },
"solicitudes_por_comparar":
{ Args: { "p_ids": (string)[],"p_servicio": string,"p_visto": Json }; Returns: boolean
                           },
"solicitudes_servicio_cierres":
{ Args: { "p_mias"?: boolean }; Returns: {
              "abierta": boolean,"cerrada_el": string,"solicitud_id": string
            }[]
                           },
"solicitudes_servicio_detalle":
{ Args: { "p_desde": string,"p_hasta": string,"p_mias"?: boolean,"p_solicitudes": (string)[] }; Returns: {
              "agregado": string,"archivos": number,"cerrada_el": string,"cerrada_por": string,"cirugia_id": string,"cirujano": string,"cirujano_id": string,"diagnostico": string,"diagnostico_catalogo": string,"diagnostico_cie10": string,"diagnostico_grupo": string,"diagnostico_grupo_texto": string,"dias_incapacidad": number,"edad": number,"enviada_el": string,"enviada_en": string,"espera_corre": boolean,"espera_dias_habiles": number,"espera_semaforo": string,"estado": string,"estado_cirugia": Database["public"]['Enums']["estado_cirugia"],"estudios": Json,"fecha_cirugia": string,"historial": Json,"incapacidad_inicio": string,"incapacidad_tipo": string,"inicio": string,"laboratorios_fecha": string,"laboratorios_vence": string,"material_estado": Database["public"]['Enums']["estado_material"],"material_nombre": string,"medico": string,"medico_id": string,"mia": boolean,"motivo": string,"nss": string,"operada_el": string,"paciente": string,"paciente_id": string,"prioritaria": boolean,"procedimiento": string,"procedimiento_catalogo": string,"procedimiento_cie9": string,"programacion_estado": string,"programada_el": string,"prolongada": boolean,"que_falta": string,"requiere_material": boolean,"ruta": string,"sala": string,"sangre_paquetes": number,"sangre_tipo": string,"solicitud_id": string,"suspendida_el": string,"turno": string,"veces_suspendida": number,"version": number,"vpa_fecha": string,"vpa_vence": string,"vpo_fecha": string,"vpo_vence": string
            }[]
                           },
"solo_sigue_al_reabierto":
{ Args: { "antes": Json,"despues": Json }; Returns: boolean
                           },
"soltar_programado":
{ Args: { "p_estancia": string }; Returns: Database["public"]['Enums']["estado_estancia"]
                           },
"suelta_pendientes":
{ Args: { "p_personas": (string)[],"p_por": string,"p_servicio": string,"p_sola": boolean }; Returns: Record<string, unknown>
                           },
"sugerencias_laboratorio":
{ Args: { "p_prefijo"?: string }; Returns: Json
                           },
"sumar_al_minuto":
{ Args: { "p_clave": string }; Returns: undefined
                           },
"suple_ese_dia":
{ Args: { "p_dia": string,"p_persona": string,"p_servicio": string }; Returns: boolean
                           },
"suplente_de_fuera":
{ Args: { "j": Omit<Database["public"]['Tables']["personal"]['Row'], Database["public"]['Tables']["personal"]['ComputedFields']>,"p_fuera": Json }; Returns: string
                           },
"suspendida_operada_json":
{ Args: { "u": Omit<Database["public"]['Tables']["cirugias"]['Row'], Database["public"]['Tables']["cirugias"]['ComputedFields']> }; Returns: Json
                           },
"suspendida_operada_regresa":
{ Args: { "p_callado": boolean,"u": Omit<Database["public"]['Tables']["cirugias"]['Row'], Database["public"]['Tables']["cirugias"]['ComputedFields']> }; Returns: Json
                           },
"suspendida_que_se_opero":
{ Args: { "u": Omit<Database["public"]['Tables']["cirugias"]['Row'], Database["public"]['Tables']["cirugias"]['ComputedFields']> }; Returns: string
                           },
"suspendida_ya_operada":
{ Args: { "p_quien": string,"u": Omit<Database["public"]['Tables']["cirugias"]['Row'], Database["public"]['Tables']["cirugias"]['ComputedFields']> }; Returns: Json
                           },
"suspendidas_de":
{ Args: { "p_servicio": string,"p_solo"?: (string)[],"p_unidad": string }; Returns: Json
                           },
"suspension_abierta":
{ Args: { "p_ref_id": string,"p_ref_tipo": string,"p_unidad": string }; Returns: Database["public"]['Tables']["cirugia_suspensiones"]['Row']
                          SetofOptions: {
        from: "*"
        to: "cirugia_suspensiones"
        isOneToOne: true
        isSetofReturn: false
      } },
"suspension_cuenta":
{ Args: { "s": Omit<Database["public"]['Tables']["cirugia_suspensiones"]['Row'], Database["public"]['Tables']["cirugia_suspensiones"]['ComputedFields']> }; Returns: boolean
                           },
"suspension_exigir":
{ Args: { "p_abierta": string,"p_deshacer": Json }; Returns: undefined
                           },
"suspension_operada_el":
{ Args: { "s": Omit<Database["public"]['Tables']["cirugia_suspensiones"]['Row'], Database["public"]['Tables']["cirugia_suspensiones"]['ComputedFields']> }; Returns: string
                           },
"suspension_regresar":
{ Args: { "p": Omit<Database["public"]['Tables']["programaciones_quirofano"]['Row'], Database["public"]['Tables']["programaciones_quirofano"]['ComputedFields']> }; Returns: undefined
                           },
"suspension_resolver":
{ Args: { "p_ref_id": string,"p_ref_tipo": string,"p_unidad": string }; Returns: Database["public"]['Tables']["cirugia_suspensiones"]['Row']
                          SetofOptions: {
        from: "*"
        to: "cirugia_suspensiones"
        isOneToOne: true
        isSetofReturn: false
      } },
"suspension_salio_en":
{ Args: { "s": Omit<Database["public"]['Tables']["cirugia_suspensiones"]['Row'], Database["public"]['Tables']["cirugia_suspensiones"]['ComputedFields']> }; Returns: string
                           },
"suyo_o_del_jefe":
{ Args: { "p_personal": string }; Returns: boolean
                           },
"tablero_colegiado":
{ Args: { "p_desde": string,"p_hasta": string }; Returns: Json
                           },
"tablero_servicio":
{ Args: { "p_desde": string,"p_hasta": string }; Returns: Json
                           },
"tarea_de_accesos_programada":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"tele_de_turnos":
{ Args: { "p_hash": string,"p_ip": string }; Returns: Json
                           },
"telefono_de":
{ Args: { "p_persona": string }; Returns: string
                           },
"telefono_diez":
{ Args: { "p": string }; Returns: string
                           },
"telefono_normalizado":
{ Args: { "p_texto": string }; Returns: string
                           },
"telefono_tapado":
{ Args: { "p_telefono": string }; Returns: string
                           },
"telefonos_de_la_lista":
{ Args: { "p_n": number,"p_palabra": string,"p_telefonos": (string)[] }; Returns: (string)[]
                           },
"telegram_colegiada":
{ Args: { "p": string,"p_quien": string }; Returns: string
                           },
"temas_de_la_sesion":
{ Args: Record<PropertyKey, never>; Returns: {
              "alcance": string,"empresa_id": string,"persona_id": string,"servicio_id": string,"unidad_id": string
            }[]
                           },
"texto_breve_pendiente":
{ Args: { "p": Omit<Database["public"]['Tables']["pendientes"]['Row'], Database["public"]['Tables']["pendientes"]['ComputedFields']> }; Returns: string
                           },
"texto_comparable":
{ Args: { "p": string }; Returns: string
                           },
"texto_corto":
{ Args: { "t": string }; Returns: string
                           },
"texto_de_busqueda":
{ Args: { "base": string,"sinonimos": (string)[] }; Returns: string
                           },
"texto_del_egreso":
{ Args: { "p_estancia": string }; Returns: string
                           },
"texto_destino":
{ Args: { "t": string }; Returns: string
                           },
"texto_labs_vencidos":
{ Args: { "v": Json }; Returns: string
                           },
"texto_manejo_conjunto":
{ Args: { "p_motivo": string,"p_servicio": string }; Returns: string
                           },
"texto_material":
{ Args: { "mas"?: (string)[],"t": string }; Returns: string
                           },
"texto_pendiente_normalizado":
{ Args: { "t": string }; Returns: string
                           },
"texto_quien_y_cuando":
{ Args: { "p": Json,"p_el": string,"p_tu": string }; Returns: string
                           },
"texto_raices":
{ Args: { "q": string }; Returns: string
                           },
"texto_sin_cirugia":
{ Args: { "motivo": string }; Returns: string
                           },
"texto_uso_servicio":
{ Args: { "p_uso": Json }; Returns: string
                           },
"tiene_pin_v2":
{ Args: { "p_persona": string }; Returns: boolean
                           },
"tipo_hospital_servicio":
{ Args: { "p_servicio": string }; Returns: Json
                           },
"tipos_con_foto_de_vuelta":
{ Args: Record<PropertyKey, never>; Returns: (Database["public"]['Enums']["tipo_pendiente"])[]
                           },
"tipos_con_resultado_de_laboratorio":
{ Args: Record<PropertyKey, never>; Returns: (Database["public"]['Enums']["tipo_pendiente"])[]
                           },
"tipos_de_laboratorio_con_resultado":
{ Args: Record<PropertyKey, never>; Returns: (Database["public"]['Enums']["tipo_pendiente"])[]
                           },
"tipos_de_solicitud":
{ Args: Record<PropertyKey, never>; Returns: (Database["public"]['Enums']["tipo_pendiente"])[]
                           },
"tipos_por_texto":
{ Args: Record<PropertyKey, never>; Returns: (Database["public"]['Enums']["tipo_pendiente"])[]
                           },
"tipos_protocolo":
{ Args: Record<PropertyKey, never>; Returns: (Database["public"]['Enums']["tipo_pendiente"])[]
                           },
"tipos_que_cierra_la_bateria":
{ Args: Record<PropertyKey, never>; Returns: (Database["public"]['Enums']["tipo_pendiente"])[]
                           },
"tipos_que_se_repiten":
{ Args: Record<PropertyKey, never>; Returns: (Database["public"]['Enums']["tipo_pendiente"])[]
                           },
"token_cierre_nuevo":
{ Args: { "p_cirugia": string,"p_servicio": string,"p_unidad": string }; Returns: string
                           },
"toma_vigente":
{ Args: { "p_pendiente": string,"p_servicio": string }; Returns: Database["public"]['Tables']["pendiente_tomas"]['Row']
                          SetofOptions: {
        from: "*"
        to: "pendiente_tomas"
        isOneToOne: true
        isSetofReturn: false
      } },
"tomar_censo_diario_servicio":
{ Args: { "p_servicio": string }; Returns: boolean
                           },
"tomar_censos_diarios":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"tomar_fotos_ocupacion":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"tomar_fotos_ocupacion_servicio":
{ Args: { "p_servicio": string }; Returns: number
                           },
"tomar_mensajes":
{ Args: { "p_lote": number }; Returns: {
              "asunto": string,"canal": Database["public"]['Enums']["canal_mensaje"],"destino": string,"id": string,"intentos": number,"texto": string,"toma_id": string
            }[]
                           },
"tomar_turno":
{ Args: { "p_canal": Database["public"]['Enums']["canal_turno"],"p_curp": string,"p_motivo": Database["public"]['Enums']["motivo_turno"],"p_nombre": string,"p_nss": string,"p_servicio": string,"p_valvula": boolean }; Returns: Database["public"]['Tables']["turnos"]['Row']
                          SetofOptions: {
        from: "*"
        to: "turnos"
        isOneToOne: true
        isSetofReturn: false
      } },
"tomas_vuelven":
{ Args: { "p_a": string,"p_de": (string)[],"p_en": string,"p_servicio": string }; Returns: undefined
                           },
"tope_hospital_contar":
{ Args: { "p_unidad": string }; Returns: boolean
                           },
"tope_hospital_vigente":
{ Args: { "p_unidad": string }; Returns: boolean
                           },
"tramos_de_la_unidad":
{ Args: { "p_desde": string,"p_hasta": string,"p_sala"?: string,"p_unidad": string }; Returns: {
              "asignacion": Database["public"]['Enums']["asignacion_tramo"],"excepcion_id": string,"fecha": string,"ofrecido": boolean,"sala_id": string,"servicio_hospital_id": string,"turno": Database["public"]['Enums']["turno_quirurgico"]
            }[]
                           },
"tramos_quirofano":
{ Args: { "p_desde": string,"p_hasta": string }; Returns: {
              "asignacion": Database["public"]['Enums']["asignacion_tramo"],"excepcion_id": string,"fecha": string,"ofrecido": boolean,"sala_id": string,"servicio_hospital_id": string,"turno": Database["public"]['Enums']["turno_quirurgico"]
            }[]
                           },
"transicion_vigente":
{ Args: { "p_servicio": string }; Returns: boolean
                           },
"tratante_modo":
{ Args: { "servicio": string }; Returns: string
                           },
"tratante_tras_cirugia":
{ Args: { "c": Omit<Database["public"]['Tables']["cirugias"]['Row'], Database["public"]['Tables']["cirugias"]['ComputedFields']> }; Returns: string
                           },
"tsquery_diagnosticos":
{ Args: { "p_raices": boolean,"q": string }; Returns: unknown
                           },
"tsquery_prefijos":
{ Args: { "q": string }; Returns: unknown
                           },
"turno_sin_expediente":
{ Args: { "t": Omit<Database["public"]['Tables']["turnos"]['Row'], Database["public"]['Tables']["turnos"]['ComputedFields']> }; Returns: boolean
                           },
"turnos_atencion_validos":
{ Args: { "t": Json }; Returns: boolean
                           },
"turnos_del_dia":
{ Args: { "p_unidad": string }; Returns: Json
                           },
"turnos_del_servicio":
{ Args: { "p_servicio": string }; Returns: Json
                           },
"turnos_quirofano_de_fabrica":
{ Args: Record<PropertyKey, never>; Returns: {
              "fin": string,"inicio": string,"turno": Database["public"]['Enums']["turno_quirurgico"]
            }[]
                           },
"ultimo_hecho_de_estancia":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']> }; Returns: {
              "en": string,"que": string
            }[]
                           },
"ultimo_pase_de":
{ Args: { "p_ahora": string,"p_estancia": string }; Returns: Json
                           },
"umbral_espera_cama":
{ Args: { "p_servicio": string }; Returns: number
                           },
"umbral_indicador_espera_urgencias":
{ Args: { "p_servicio": string }; Returns: number
                           },
"umbral_urgencias_por_tipo":
{ Args: { "p_servicio": string }; Returns: number
                           },
"umbrales_de_fabrica":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"umbrales_validos":
{ Args: { "u": Json }; Returns: boolean
                           },
"un_digito_material":
{ Args: { "a": string,"b": string }; Returns: boolean
                           },
"unidad_de_acceso":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"unidad_de_codigo":
{ Args: { "p_hospital": string }; Returns: string
                           },
"unidad_id":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"unidad_quirofano":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"urgencia_de":
{ Args: { "p_estancia": string }; Returns: Json
                           },
"urgencia_de_fila":
{ Args: { "p_estancia": string }; Returns: Json[]
                           },
"urgencia_exigir_servicio":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"urgencia_formulario":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"urgencia_json":
{ Args: { "u": Omit<Database["public"]['Tables']["cirugia_urgencias"]['Row'], Database["public"]['Tables']["cirugia_urgencias"]['ComputedFields']> }; Returns: Json
                           },
"urgencia_solicitante":
{ Args: { "p_servicio": string }; Returns: string
                           },
"urgencias_de_la_guardia":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"uso_actualizaciones":
{ Args: { "p_desde": string,"p_hasta": string }; Returns: Json
                           },
"uso_de_servicio_hospital":
{ Args: { "p_servicio": string,"p_unidad": string }; Returns: Json
                           },
"uso_diagnosticos_servicio":
{ Args: { "p_servicio": string }; Returns: {
              "cie10": string,"n": number
            }[]
                           },
"uso_servicio_hospital":
{ Args: { "p_servicio": string }; Returns: Json
                           },
"uuid_o_nulo":
{ Args: { "p_texto": string }; Returns: string
                           },
"vale_impreso_mio":
{ Args: { "p_pedido": string }; Returns: string
                           },
"vale_material":
{ Args: { "p_cirugia": string,"p_estancia": string }; Returns: Json
                           },
"validar_contrato_material":
{ Args: { "p_anio": number,"p_desde": string,"p_hasta": string,"p_id": string,"p_monto_maximo": number,"p_monto_minimo": number,"p_numero": string,"p_partida": string,"p_servicio": string }; Returns: Record<string, unknown>
                           },
"valor_variable_valido":
{ Args: { "tipo": string,"valor": Json }; Returns: boolean
                           },
"valoraciones_del_protocolo":
{ Args: { "p_cfg": Json,"p_comorbilidades": (string)[],"p_edad": number }; Returns: (string)[]
                           },
"valoraciones_que_faltan":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']> }; Returns: Json
                           },
"valoraciones_que_faltan_fila":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']> }; Returns: Json[]
                           },
"ve_colegiada":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"ve_solicitudes":
{ Args: { "p_mias": boolean }; Returns: boolean
                           },
"vence_protocolo":
{ Args: { "p_fecha": string,"p_meses": number }; Returns: string
                           },
"vencer_laboratorios":
{ Args: { "p_estancia": string }; Returns: string
                           },
"verificada_con":
{ Args: { "sesion_auth": string,"usuario": string }; Returns: string
                           },
"verificar_pin":
{ Args: { "persona": string,"pin": string,"sesion": string }; Returns: string
                           },
"version_de_codigos_nuevos":
{ Args: { "p_huellas": (string)[],"p_version": number }; Returns: number
                           },
"vigencia_aplica":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']> }; Returns: boolean
                           },
"vigencia_aplica_de":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']>,"p_operado": boolean }; Returns: boolean
                           },
"vigencia_labs":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']> }; Returns: Json
                           },
"vigencia_labs_de":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']>,"p_aplica": boolean,"p_cfg": Json,"p_labs": Json }; Returns: Json
                           },
"vigencias_externa":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"vigilar_del_corte":
{ Args: { "p_corte": string }; Returns: Json
                           },
"vigilar_del_relevo":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"vincular_telegram_personal":
{ Args: { "p_chat_id": number,"p_codigo": string }; Returns: string
                           },
"vista_censo_valida":
{ Args: { "p": Json }; Returns: boolean
                           },
"visto_sin_lo_mio":
{ Args: { "p_ahora": Json,"p_columnas": Json,"p_registro": string,"p_tabla": string,"p_visto": Json }; Returns: Json
                           },
"vpa_exigida":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']> }; Returns: boolean
                           },
"vpa_exigida_con":
{ Args: { "e": Omit<Database["public"]['Tables']["estancias"]['Row'], Database["public"]['Tables']["estancias"]['ComputedFields']>,"p_urgencia": Json,"p_vpa": Json }; Returns: boolean
                           },
"vpa_faltante_del_protocolo":
{ Args: { "p_servicio": string }; Returns: number
                           },
"ya_lo_hizo":
{ Args: { "p_en": string,"p_por": string,"p_que": string,"p_quien"?: string,"p_si_no": string,"p_unidad": string }; Returns: string
                           },
"zona_horaria_de_fabrica":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"zona_horaria_servicio":
{ Args: { "p_servicio": string }; Returns: string
                           },
"zona_horaria_sesion":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"zona_horaria_unidad":
{ Args: { "p_unidad": string }; Returns: string
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "acuses_entrega": {
                  Row: {
                    "automatico": boolean,"entrega_id": string,"id": string,"recibido_en": string,"recibio_por": string,"servicio_id": string,"unidad_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "automatico"?: boolean,"entrega_id": string,"id"?: string,"recibido_en"?: string,"recibio_por": string,"servicio_id": string,"unidad_id": string
                  }
                  Update: {
                    "automatico"?: boolean,"entrega_id"?: string,"id"?: string,"recibido_en"?: string,"recibio_por"?: string,"servicio_id"?: string,"unidad_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "acuses_entrega_entrega_id_servicio_id_fkey"
      columns: ["entrega_id","servicio_id"]
isOneToOne: false
      referencedRelation: "entregas_guardia"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "acuses_entrega_recibio_por_servicio_id_fkey"
      columns: ["recibio_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "acuses_entrega_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "acuses_entrega_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "acuses_entrega_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"adjuntos": {
                  Row: {
                    "actualizado_en": string,"archivo_id": string,"bateria_id": string | null,"cirugia_id": string | null,"creado_en": string,"creado_por": string | null,"descripcion": string | null,"estancia_id": string,"fecha": string | null,"id": string,"modalidad": Database["public"]['Enums']["modalidad_estudio"] | null,"paciente_id": string,"paginas": number | null,"pendiente_id": string | null,"servicio_id": string,"tipo": Database["public"]['Enums']["tipo_archivo"],"titulo": string | null,"unidad_id": string,"version": number,"vista": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"archivo_id": string,"bateria_id"?: string | null,"cirugia_id"?: string | null,"creado_en"?: string,"creado_por"?: string | null,"descripcion"?: string | null,"estancia_id": string,"fecha"?: string | null,"id"?: string,"modalidad"?: Database["public"]['Enums']["modalidad_estudio"] | null,"paciente_id": string,"paginas"?: number | null,"pendiente_id"?: string | null,"servicio_id": string,"tipo": Database["public"]['Enums']["tipo_archivo"],"titulo"?: string | null,"unidad_id": string,"version"?: number,"vista"?: string | null
                  }
                  Update: {
                    "actualizado_en"?: string,"archivo_id"?: string,"bateria_id"?: string | null,"cirugia_id"?: string | null,"creado_en"?: string,"creado_por"?: string | null,"descripcion"?: string | null,"estancia_id"?: string,"fecha"?: string | null,"id"?: string,"modalidad"?: Database["public"]['Enums']["modalidad_estudio"] | null,"paciente_id"?: string,"paginas"?: number | null,"pendiente_id"?: string | null,"servicio_id"?: string,"tipo"?: Database["public"]['Enums']["tipo_archivo"],"titulo"?: string | null,"unidad_id"?: string,"version"?: number,"vista"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "adjuntos_archivo_id_fkey"
      columns: ["archivo_id","servicio_id"]
isOneToOne: false
      referencedRelation: "archivos"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "adjuntos_bateria_misma_estancia"
      columns: ["bateria_id","estancia_id","servicio_id"]
isOneToOne: false
      referencedRelation: "baterias_laboratorio"
      referencedColumns: ["id","estancia_id","servicio_id"]
    },{
      foreignKeyName: "adjuntos_cirugia_del_servicio"
      columns: ["cirugia_id","servicio_id"]
isOneToOne: false
      referencedRelation: "cirugias"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "adjuntos_creado_por_servicio_id_fkey"
      columns: ["creado_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "adjuntos_estancia_id_servicio_id_fkey"
      columns: ["estancia_id","servicio_id"]
isOneToOne: false
      referencedRelation: "estancias"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "adjuntos_paciente_id_fkey"
      columns: ["paciente_id","unidad_id"]
isOneToOne: false
      referencedRelation: "pacientes"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "adjuntos_pendiente_misma_estancia"
      columns: ["pendiente_id","estancia_id","servicio_id"]
isOneToOne: false
      referencedRelation: "pendientes"
      referencedColumns: ["id","estancia_id","servicio_id"]
    },{
      foreignKeyName: "adjuntos_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "adjuntos_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "adjuntos_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"altas_diferidas": {
                  Row: {
                    "actualizado_en": string,"alta_iniciada_id": string | null,"clave_idempotencia": string | null,"creado_en": string,"deshecha_en": string | null,"deshecha_por": string | null,"diferida_en": string,"diferida_por": string,"estado_manual_previo": boolean,"estado_motivo_previo": string | null,"estado_previo": Database["public"]['Enums']["estado_estancia"],"estancia_id": string,"grave": boolean,"grave_motivo": string | null,"grave_motivo_previo": string | null,"grave_previo": boolean,"id": string,"pendiente_id": string | null,"prealta_hasta_previo": string | null,"servicio_id": string,"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"alta_iniciada_id"?: string | null,"clave_idempotencia"?: string | null,"creado_en"?: string,"deshecha_en"?: string | null,"deshecha_por"?: string | null,"diferida_en"?: string,"diferida_por": string,"estado_manual_previo": boolean,"estado_motivo_previo"?: string | null,"estado_previo": Database["public"]['Enums']["estado_estancia"],"estancia_id": string,"grave": boolean,"grave_motivo"?: string | null,"grave_motivo_previo"?: string | null,"grave_previo": boolean,"id"?: string,"pendiente_id"?: string | null,"prealta_hasta_previo"?: string | null,"servicio_id": string,"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "actualizado_en"?: string,"alta_iniciada_id"?: string | null,"clave_idempotencia"?: string | null,"creado_en"?: string,"deshecha_en"?: string | null,"deshecha_por"?: string | null,"diferida_en"?: string,"diferida_por"?: string,"estado_manual_previo"?: boolean,"estado_motivo_previo"?: string | null,"estado_previo"?: Database["public"]['Enums']["estado_estancia"],"estancia_id"?: string,"grave"?: boolean,"grave_motivo"?: string | null,"grave_motivo_previo"?: string | null,"grave_previo"?: boolean,"id"?: string,"pendiente_id"?: string | null,"prealta_hasta_previo"?: string | null,"servicio_id"?: string,"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "altas_diferidas_alta_iniciada_id_servicio_id_fkey"
      columns: ["alta_iniciada_id","servicio_id"]
isOneToOne: false
      referencedRelation: "altas_iniciadas"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "altas_diferidas_deshecha_por_servicio_id_fkey"
      columns: ["deshecha_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "altas_diferidas_diferida_por_servicio_id_fkey"
      columns: ["diferida_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "altas_diferidas_estancia_id_servicio_id_fkey"
      columns: ["estancia_id","servicio_id"]
isOneToOne: false
      referencedRelation: "estancias"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "altas_diferidas_pendiente_id_servicio_id_fkey"
      columns: ["pendiente_id","servicio_id"]
isOneToOne: false
      referencedRelation: "pendientes"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "altas_diferidas_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "altas_diferidas_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "altas_diferidas_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"altas_iniciadas": {
                  Row: {
                    "actualizado_en": string,"cancelada_en": string | null,"cancelada_por": string | null,"clave_idempotencia": string | null,"creado_en": string,"estado_manual_previo": boolean,"estado_motivo_previo": string | null,"estado_previo": Database["public"]['Enums']["estado_estancia"],"estancia_id": string,"fecha": string,"fecha_cambiada_en": string | null,"fecha_cambiada_por": string | null,"id": string,"iniciada_en": string,"iniciada_por": string,"servicio_id": string,"terminada_como": string | null,"terminada_en": string | null,"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"cancelada_en"?: string | null,"cancelada_por"?: string | null,"clave_idempotencia"?: string | null,"creado_en"?: string,"estado_manual_previo": boolean,"estado_motivo_previo"?: string | null,"estado_previo": Database["public"]['Enums']["estado_estancia"],"estancia_id": string,"fecha": string,"fecha_cambiada_en"?: string | null,"fecha_cambiada_por"?: string | null,"id"?: string,"iniciada_en"?: string,"iniciada_por": string,"servicio_id": string,"terminada_como"?: string | null,"terminada_en"?: string | null,"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "actualizado_en"?: string,"cancelada_en"?: string | null,"cancelada_por"?: string | null,"clave_idempotencia"?: string | null,"creado_en"?: string,"estado_manual_previo"?: boolean,"estado_motivo_previo"?: string | null,"estado_previo"?: Database["public"]['Enums']["estado_estancia"],"estancia_id"?: string,"fecha"?: string,"fecha_cambiada_en"?: string | null,"fecha_cambiada_por"?: string | null,"id"?: string,"iniciada_en"?: string,"iniciada_por"?: string,"servicio_id"?: string,"terminada_como"?: string | null,"terminada_en"?: string | null,"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "altas_iniciadas_cancelada_por_servicio_id_fkey"
      columns: ["cancelada_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "altas_iniciadas_estancia_id_servicio_id_fkey"
      columns: ["estancia_id","servicio_id"]
isOneToOne: false
      referencedRelation: "estancias"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "altas_iniciadas_fecha_cambiada_por_servicio_id_fkey"
      columns: ["fecha_cambiada_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "altas_iniciadas_iniciada_por_servicio_id_fkey"
      columns: ["iniciada_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "altas_iniciadas_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "altas_iniciadas_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "altas_iniciadas_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"archivos": {
                  Row: {
                    "actualizado_en": string,"anulado_en": string | null,"anulado_motivo": string | null,"bucket": string,"bytes": number,"caduca_en": string | null,"creado_en": string,"creado_por": string | null,"creado_por_sesion": string | null,"id": string,"mime": string,"recurso_id": string | null,"recurso_tipo": string | null,"ruta": string,"servicio_id": string,"sha256": string | null,"subido_en": string | null,"tipo": Database["public"]['Enums']["tipo_archivo"],"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"anulado_en"?: string | null,"anulado_motivo"?: string | null,"bucket": string,"bytes": number,"caduca_en"?: string | null,"creado_en"?: string,"creado_por"?: string | null,"creado_por_sesion"?: string | null,"id"?: string,"mime": string,"recurso_id"?: string | null,"recurso_tipo"?: string | null,"ruta": string,"servicio_id": string,"sha256"?: string | null,"subido_en"?: string | null,"tipo": Database["public"]['Enums']["tipo_archivo"],"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "actualizado_en"?: string,"anulado_en"?: string | null,"anulado_motivo"?: string | null,"bucket"?: string,"bytes"?: number,"caduca_en"?: string | null,"creado_en"?: string,"creado_por"?: string | null,"creado_por_sesion"?: string | null,"id"?: string,"mime"?: string,"recurso_id"?: string | null,"recurso_tipo"?: string | null,"ruta"?: string,"servicio_id"?: string,"sha256"?: string | null,"subido_en"?: string | null,"tipo"?: Database["public"]['Enums']["tipo_archivo"],"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "archivos_creado_por_servicio_id_fkey"
      columns: ["creado_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "archivos_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "archivos_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "archivos_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"asignaciones_semanales": {
                  Row: {
                    "actividad": Database["public"]['Enums']["actividad_semanal"],"actualizado_en": string,"anulado_en": string | null,"creado_en": string,"dia_semana": number,"id": string,"personal_id": string,"servicio_id": string,"turno": Database["public"]['Enums']["turno_laboral"] | null,"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actividad": Database["public"]['Enums']["actividad_semanal"],"actualizado_en"?: string,"anulado_en"?: string | null,"creado_en"?: string,"dia_semana": number,"id"?: string,"personal_id": string,"servicio_id": string,"turno"?: Database["public"]['Enums']["turno_laboral"] | null,"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "actividad"?: Database["public"]['Enums']["actividad_semanal"],"actualizado_en"?: string,"anulado_en"?: string | null,"creado_en"?: string,"dia_semana"?: number,"id"?: string,"personal_id"?: string,"servicio_id"?: string,"turno"?: Database["public"]['Enums']["turno_laboral"] | null,"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "asignaciones_semanales_personal_id_servicio_id_fkey"
      columns: ["personal_id","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "asignaciones_semanales_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "asignaciones_semanales_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "asignaciones_semanales_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"atencion_anuncios": {
                  Row: {
                    "actualizado_en": string,"creado_en": string,"dibujo": string,"id": string,"imagen": string | null,"retirado": boolean,"sale": boolean,"servicio_id": string,"texto": string | null,"titulo": string | null,"unidad_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"creado_en"?: string,"dibujo": string,"id": string,"imagen"?: string | null,"retirado"?: boolean,"sale"?: boolean,"servicio_id": string,"texto"?: string | null,"titulo"?: string | null,"unidad_id": string
                  }
                  Update: {
                    "actualizado_en"?: string,"creado_en"?: string,"dibujo"?: string,"id"?: string,"imagen"?: string | null,"retirado"?: boolean,"sale"?: boolean,"servicio_id"?: string,"texto"?: string | null,"titulo"?: string | null,"unidad_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "atencion_anuncios_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "atencion_anuncios_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "atencion_anuncios_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"atencion_casos": {
                  Row: {
                    "actualizado_en": string,"atendido_en": string | null,"cirugia_id": string | null,"creado_en": string,"escrito_en": string,"id": string,"motivo": Database["public"]['Enums']["motivo_turno"],"opcion": string | null,"persona_id": string,"queja_id": string | null,"respondido_en": string | null,"respondido_por": string | null,"respuesta": string | null,"servicio_id": string,"texto": string | null,"turno_id": string | null,"unidad_id": string,"veces": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"atendido_en"?: string | null,"cirugia_id"?: string | null,"creado_en"?: string,"escrito_en"?: string,"id"?: string,"motivo": Database["public"]['Enums']["motivo_turno"],"opcion"?: string | null,"persona_id": string,"queja_id"?: string | null,"respondido_en"?: string | null,"respondido_por"?: string | null,"respuesta"?: string | null,"servicio_id": string,"texto"?: string | null,"turno_id"?: string | null,"unidad_id": string,"veces"?: number
                  }
                  Update: {
                    "actualizado_en"?: string,"atendido_en"?: string | null,"cirugia_id"?: string | null,"creado_en"?: string,"escrito_en"?: string,"id"?: string,"motivo"?: Database["public"]['Enums']["motivo_turno"],"opcion"?: string | null,"persona_id"?: string,"queja_id"?: string | null,"respondido_en"?: string | null,"respondido_por"?: string | null,"respuesta"?: string | null,"servicio_id"?: string,"texto"?: string | null,"turno_id"?: string | null,"unidad_id"?: string,"veces"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "atencion_casos_cirugia"
      columns: ["cirugia_id","servicio_id"]
isOneToOne: false
      referencedRelation: "cirugias"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "atencion_casos_persona_id_servicio_id_fkey"
      columns: ["persona_id","servicio_id"]
isOneToOne: false
      referencedRelation: "atencion_personas"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "atencion_casos_queja"
      columns: ["queja_id","servicio_id"]
isOneToOne: false
      referencedRelation: "atencion_quejas"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "atencion_casos_respondido_por_unidad_id_fkey"
      columns: ["respondido_por","unidad_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "atencion_casos_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "atencion_casos_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "atencion_casos_turno_id_servicio_id_fkey"
      columns: ["turno_id","servicio_id"]
isOneToOne: false
      referencedRelation: "turnos"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "atencion_casos_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"atencion_comprobantes": {
                  Row: {
                    "a": string | null,"actualizado_en": string,"anio": number,"creado_en": string,"de": string | null,"detalle": string | null,"empresa": string | null,"fecha": string,"id": string,"medico_id": string,"numero": number,"persona_id": string,"servicio_id": string,"tipo": string,"token_hash": string,"unidad_id": string,"vence": string,"version_clave": number
                  }
                  ComputedFields: never
                  Insert: {
                    "a"?: string | null,"actualizado_en"?: string,"anio": number,"creado_en"?: string,"de"?: string | null,"detalle"?: string | null,"empresa"?: string | null,"fecha": string,"id": string,"medico_id": string,"numero": number,"persona_id": string,"servicio_id": string,"tipo": string,"token_hash": string,"unidad_id": string,"vence": string,"version_clave": number
                  }
                  Update: {
                    "a"?: string | null,"actualizado_en"?: string,"anio"?: number,"creado_en"?: string,"de"?: string | null,"detalle"?: string | null,"empresa"?: string | null,"fecha"?: string,"id"?: string,"medico_id"?: string,"numero"?: number,"persona_id"?: string,"servicio_id"?: string,"tipo"?: string,"token_hash"?: string,"unidad_id"?: string,"vence"?: string,"version_clave"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "atencion_comprobantes_medico_id_unidad_id_fkey"
      columns: ["medico_id","unidad_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "atencion_comprobantes_persona_id_servicio_id_fkey"
      columns: ["persona_id","servicio_id"]
isOneToOne: false
      referencedRelation: "atencion_personas"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "atencion_comprobantes_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "atencion_comprobantes_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "atencion_comprobantes_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"atencion_fechas_vistas": {
                  Row: {
                    "fecha": string,"id": string,"inicio": string | null,"programacion_id": string,"servicio_id": string,"unidad_id": string,"vista_en": string
                  }
                  ComputedFields: never
                  Insert: {
                    "fecha": string,"id"?: string,"inicio"?: string | null,"programacion_id": string,"servicio_id": string,"unidad_id": string,"vista_en"?: string
                  }
                  Update: {
                    "fecha"?: string,"id"?: string,"inicio"?: string | null,"programacion_id"?: string,"servicio_id"?: string,"unidad_id"?: string,"vista_en"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "atencion_fechas_vistas_programacion_id_servicio_id_fkey"
      columns: ["programacion_id","servicio_id"]
isOneToOne: false
      referencedRelation: "programaciones_quirofano"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "atencion_fechas_vistas_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "atencion_fechas_vistas_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "atencion_fechas_vistas_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"atencion_personas": {
                  Row: {
                    "actualizado_en": string,"agregado": string | null,"aparato": string | null,"correo": string | null,"creado_en": string,"curp": string,"id": string,"nombre": string,"nombre_clave": string,"nss": string,"servicio_id": string,"telefono": string | null,"telefono_antes": string | null,"turno_id": string | null,"unidad_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"agregado"?: string | null,"aparato"?: string | null,"correo"?: string | null,"creado_en"?: string,"curp": string,"id"?: string,"nombre": string,"nombre_clave": string,"nss": string,"servicio_id": string,"telefono"?: string | null,"telefono_antes"?: string | null,"turno_id"?: string | null,"unidad_id": string
                  }
                  Update: {
                    "actualizado_en"?: string,"agregado"?: string | null,"aparato"?: string | null,"correo"?: string | null,"creado_en"?: string,"curp"?: string,"id"?: string,"nombre"?: string,"nombre_clave"?: string,"nss"?: string,"servicio_id"?: string,"telefono"?: string | null,"telefono_antes"?: string | null,"turno_id"?: string | null,"unidad_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "atencion_personas_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "atencion_personas_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "atencion_personas_turno"
      columns: ["turno_id","servicio_id"]
isOneToOne: false
      referencedRelation: "turnos"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "atencion_personas_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"atencion_quejas": {
                  Row: {
                    "actualizado_en": string,"anio": number,"cambio_fecha": string | null,"cambio_motivo": string | null,"cambio_vence": string | null,"creado_en": string,"descartada_en": string | null,"descartada_por": string | null,"fecha": string,"id": string,"medico_id": string,"numero": number,"persona_id": string,"servicio_id": string,"texto": string,"token_hash": string | null,"unidad_id": string,"version_clave": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"anio": number,"cambio_fecha"?: string | null,"cambio_motivo"?: string | null,"cambio_vence"?: string | null,"creado_en"?: string,"descartada_en"?: string | null,"descartada_por"?: string | null,"fecha": string,"id"?: string,"medico_id": string,"numero": number,"persona_id": string,"servicio_id": string,"texto": string,"token_hash"?: string | null,"unidad_id": string,"version_clave"?: number | null
                  }
                  Update: {
                    "actualizado_en"?: string,"anio"?: number,"cambio_fecha"?: string | null,"cambio_motivo"?: string | null,"cambio_vence"?: string | null,"creado_en"?: string,"descartada_en"?: string | null,"descartada_por"?: string | null,"fecha"?: string,"id"?: string,"medico_id"?: string,"numero"?: number,"persona_id"?: string,"servicio_id"?: string,"texto"?: string,"token_hash"?: string | null,"unidad_id"?: string,"version_clave"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "atencion_quejas_descartada_por_unidad_id_fkey"
      columns: ["descartada_por","unidad_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "atencion_quejas_medico_id_unidad_id_fkey"
      columns: ["medico_id","unidad_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "atencion_quejas_persona_id_servicio_id_fkey"
      columns: ["persona_id","servicio_id"]
isOneToOne: false
      referencedRelation: "atencion_personas"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "atencion_quejas_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "atencion_quejas_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "atencion_quejas_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"ausentismos": {
                  Row: {
                    "actualizado_en": string,"anulado_en": string | null,"creado_en": string,"cubre_dias": (string)[],"desde": string,"hasta": string,"id": string,"nota": string | null,"personal_id": string,"servicio_id": string,"suplente_id": string | null,"tipo": Database["public"]['Enums']["tipo_ausentismo"],"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"anulado_en"?: string | null,"creado_en"?: string,"cubre_dias"?: (string)[],"desde": string,"hasta": string,"id"?: string,"nota"?: string | null,"personal_id": string,"servicio_id": string,"suplente_id"?: string | null,"tipo": Database["public"]['Enums']["tipo_ausentismo"],"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "actualizado_en"?: string,"anulado_en"?: string | null,"creado_en"?: string,"cubre_dias"?: (string)[],"desde"?: string,"hasta"?: string,"id"?: string,"nota"?: string | null,"personal_id"?: string,"servicio_id"?: string,"suplente_id"?: string | null,"tipo"?: Database["public"]['Enums']["tipo_ausentismo"],"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "ausentismos_personal_id_servicio_id_fkey"
      columns: ["personal_id","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "ausentismos_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ausentismos_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "ausentismos_suplente_del_servicio"
      columns: ["suplente_id","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "ausentismos_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"baterias_laboratorio": {
                  Row: {
                    "capturado_por": string | null,"capturado_sesion": string | null,"cirugia_id": string | null,"clave_idempotencia": string | null,"con_hora": boolean,"contexto": Database["public"]['Enums']["contexto_laboratorio"],"creado_en": string,"estancia_id": string,"id": string,"secuencia": number,"servicio_id": string,"tomado_en": string,"unidad_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "capturado_por"?: string | null,"capturado_sesion"?: string | null,"cirugia_id"?: string | null,"clave_idempotencia"?: string | null,"con_hora"?: boolean,"contexto": Database["public"]['Enums']["contexto_laboratorio"],"creado_en"?: string,"estancia_id": string,"id"?: string,"secuencia"?: never,"servicio_id": string,"tomado_en": string,"unidad_id": string
                  }
                  Update: {
                    "capturado_por"?: string | null,"capturado_sesion"?: string | null,"cirugia_id"?: string | null,"clave_idempotencia"?: string | null,"con_hora"?: boolean,"contexto"?: Database["public"]['Enums']["contexto_laboratorio"],"creado_en"?: string,"estancia_id"?: string,"id"?: string,"secuencia"?: never,"servicio_id"?: string,"tomado_en"?: string,"unidad_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "baterias_laboratorio_capturado_por_servicio_id_fkey"
      columns: ["capturado_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "baterias_laboratorio_cirugia_id_fkey"
      columns: ["cirugia_id","servicio_id"]
isOneToOne: false
      referencedRelation: "cirugias"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "baterias_laboratorio_estancia_id_servicio_id_fkey"
      columns: ["estancia_id","servicio_id"]
isOneToOne: false
      referencedRelation: "estancias"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "baterias_laboratorio_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "baterias_laboratorio_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "baterias_laboratorio_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"camas": {
                  Row: {
                    "activa": boolean,"actualizado_en": string,"creado_en": string,"id": string,"identificador": string,"orden": number | null,"servicio_id": string,"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "activa"?: boolean,"actualizado_en"?: string,"creado_en"?: string,"id"?: string,"identificador": string,"orden"?: number | null,"servicio_id": string,"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "activa"?: boolean,"actualizado_en"?: string,"creado_en"?: string,"id"?: string,"identificador"?: string,"orden"?: number | null,"servicio_id"?: string,"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "camas_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "camas_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "camas_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"camas_por_aclarar": {
                  Row: {
                    "aclarada_en": string | null,"anotada_en": string,"cama": string,"estancia_id": string,"servicio_id": string,"unidad_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "aclarada_en"?: string | null,"anotada_en"?: string,"cama": string,"estancia_id": string,"servicio_id": string,"unidad_id": string
                  }
                  Update: {
                    "aclarada_en"?: string | null,"anotada_en"?: string,"cama"?: string,"estancia_id"?: string,"servicio_id"?: string,"unidad_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "camas_por_aclarar_estancia_id_servicio_id_fkey"
      columns: ["estancia_id","servicio_id"]
isOneToOne: false
      referencedRelation: "estancias"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "camas_por_aclarar_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    }
                  ]
                },"cambios_de_servicio": {
                  Row: {
                    "actualizacion_id": string | null,"cama_ajena_anterior": boolean,"cama_ajena_nueva": boolean,"cama_anterior": string | null,"cama_nueva": string | null,"creado_en": string,"creado_por": string | null,"deshecho_en": string | null,"deshecho_por": string | null,"estado_anterior": Database["public"]['Enums']["estado_estancia"],"estado_manual_anterior": boolean,"estado_motivo_anterior": string | null,"estancia_id": string,"id": string,"manejo_creado": boolean,"manejo_id": string | null,"motivo": string | null,"pendiente_creado": boolean,"pendiente_id": string | null,"secuencia": number,"sentido": string,"servicio_destino": string | null,"servicio_id": string,"unidad_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizacion_id"?: string | null,"cama_ajena_anterior": boolean,"cama_ajena_nueva": boolean,"cama_anterior"?: string | null,"cama_nueva"?: string | null,"creado_en"?: string,"creado_por"?: string | null,"deshecho_en"?: string | null,"deshecho_por"?: string | null,"estado_anterior": Database["public"]['Enums']["estado_estancia"],"estado_manual_anterior": boolean,"estado_motivo_anterior"?: string | null,"estancia_id": string,"id"?: string,"manejo_creado"?: boolean,"manejo_id"?: string | null,"motivo"?: string | null,"pendiente_creado"?: boolean,"pendiente_id"?: string | null,"secuencia"?: never,"sentido": string,"servicio_destino"?: string | null,"servicio_id": string,"unidad_id": string
                  }
                  Update: {
                    "actualizacion_id"?: string | null,"cama_ajena_anterior"?: boolean,"cama_ajena_nueva"?: boolean,"cama_anterior"?: string | null,"cama_nueva"?: string | null,"creado_en"?: string,"creado_por"?: string | null,"deshecho_en"?: string | null,"deshecho_por"?: string | null,"estado_anterior"?: Database["public"]['Enums']["estado_estancia"],"estado_manual_anterior"?: boolean,"estado_motivo_anterior"?: string | null,"estancia_id"?: string,"id"?: string,"manejo_creado"?: boolean,"manejo_id"?: string | null,"motivo"?: string | null,"pendiente_creado"?: boolean,"pendiente_id"?: string | null,"secuencia"?: never,"sentido"?: string,"servicio_destino"?: string | null,"servicio_id"?: string,"unidad_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "cambios_de_servicio_actualizacion_id_fkey"
      columns: ["actualizacion_id","servicio_id"]
isOneToOne: false
      referencedRelation: "pendiente_actualizaciones"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "cambios_de_servicio_creado_por_servicio_id_fkey"
      columns: ["creado_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "cambios_de_servicio_deshecho_por_servicio_id_fkey"
      columns: ["deshecho_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "cambios_de_servicio_estancia_id_servicio_id_fkey"
      columns: ["estancia_id","servicio_id"]
isOneToOne: false
      referencedRelation: "estancias"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "cambios_de_servicio_manejo_id_fkey"
      columns: ["manejo_id","servicio_id"]
isOneToOne: false
      referencedRelation: "manejos_conjuntos"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "cambios_de_servicio_pendiente_id_fkey"
      columns: ["pendiente_id","servicio_id"]
isOneToOne: false
      referencedRelation: "pendientes"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "cambios_de_servicio_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "cambios_de_servicio_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "cambios_de_servicio_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"cat_cie9": {
                  Row: {
                    "actualizado_en": string,"busqueda": unknown,"busqueda_texto": string | null,"codigo": string,"creado_en": string,"descripcion": string,"descripcion_oficial": string | null,"sexo": string | null,"sinonimos": (string)[],"tipo": string | null,"valido": boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"busqueda"?: never,"busqueda_texto"?: never,"codigo": string,"creado_en"?: string,"descripcion": string,"descripcion_oficial"?: string | null,"sexo"?: string | null,"sinonimos"?: (string)[],"tipo"?: string | null,"valido"?: boolean
                  }
                  Update: {
                    "actualizado_en"?: string,"busqueda"?: never,"busqueda_texto"?: never,"codigo"?: string,"creado_en"?: string,"descripcion"?: string,"descripcion_oficial"?: string | null,"sexo"?: string | null,"sinonimos"?: (string)[],"tipo"?: string | null,"valido"?: boolean
                  }
                  Relationships: [
                    
                  ]
                },"cat_diagnosticos": {
                  Row: {
                    "actualizado_en": string,"admite_lado": boolean,"busqueda": unknown,"busqueda_raices": unknown,"busqueda_texto": string | null,"cie10": string,"creado_en": string,"descripcion": string,"descripcion_oficial": string | null,"region_anatomica": Database["public"]['Enums']["region_anatomica"] | null,"sinonimos": (string)[],"valido": boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"admite_lado"?: boolean,"busqueda"?: never,"busqueda_raices"?: never,"busqueda_texto"?: never,"cie10": string,"creado_en"?: string,"descripcion": string,"descripcion_oficial"?: string | null,"region_anatomica"?: Database["public"]['Enums']["region_anatomica"] | null,"sinonimos"?: (string)[],"valido"?: boolean
                  }
                  Update: {
                    "actualizado_en"?: string,"admite_lado"?: boolean,"busqueda"?: never,"busqueda_raices"?: never,"busqueda_texto"?: never,"cie10"?: string,"creado_en"?: string,"descripcion"?: string,"descripcion_oficial"?: string | null,"region_anatomica"?: Database["public"]['Enums']["region_anatomica"] | null,"sinonimos"?: (string)[],"valido"?: boolean
                  }
                  Relationships: [
                    
                  ]
                },"cat_procedimientos": {
                  Row: {
                    "activo": boolean,"actualizado_en": string,"busqueda": unknown,"busqueda_texto": string | null,"cie9mc": string | null,"complejidad": Database["public"]['Enums']["complejidad_procedimiento"],"creado_en": string,"duracion_estimada_min": number | null,"hb_control": boolean,"id": string,"nombre": string,"region_anatomica": Database["public"]['Enums']["region_anatomica"],"servicio_id": string,"sinonimos": (string)[],"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "activo"?: boolean,"actualizado_en"?: string,"busqueda"?: never,"busqueda_texto"?: never,"cie9mc"?: string | null,"complejidad": Database["public"]['Enums']["complejidad_procedimiento"],"creado_en"?: string,"duracion_estimada_min"?: number | null,"hb_control": boolean,"id"?: string,"nombre": string,"region_anatomica": Database["public"]['Enums']["region_anatomica"],"servicio_id": string,"sinonimos"?: (string)[],"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "activo"?: boolean,"actualizado_en"?: string,"busqueda"?: never,"busqueda_texto"?: never,"cie9mc"?: string | null,"complejidad"?: Database["public"]['Enums']["complejidad_procedimiento"],"creado_en"?: string,"duracion_estimada_min"?: number | null,"hb_control"?: boolean,"id"?: string,"nombre"?: string,"region_anatomica"?: Database["public"]['Enums']["region_anatomica"],"servicio_id"?: string,"sinonimos"?: (string)[],"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "cat_procedimientos_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "cat_procedimientos_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "cat_procedimientos_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"cat_servicios_interconsulta": {
                  Row: {
                    "activo": boolean,"actualizado_en": string,"creado_en": string,"id": string,"nombre": string,"servicio_id": string,"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "activo"?: boolean,"actualizado_en"?: string,"creado_en"?: string,"id"?: string,"nombre": string,"servicio_id": string,"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "activo"?: boolean,"actualizado_en"?: string,"creado_en"?: string,"id"?: string,"nombre"?: string,"servicio_id"?: string,"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "cat_servicios_interconsulta_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "cat_servicios_interconsulta_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "cat_servicios_interconsulta_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"censos_diarios": {
                  Row: {
                    "contenido": NonNullable<Json>,"fecha": string,"forma": number,"id": string,"pacientes": number,"programado_para": string,"servicio_id": string,"servicio_nombre": string,"tomado_en": string,"unidad_id": string,"zona_horaria": string
                  }
                  ComputedFields: never
                  Insert: {
                    "contenido": NonNullable<Json>,"fecha": string,"forma"?: number,"id"?: string,"pacientes": number,"programado_para": string,"servicio_id": string,"servicio_nombre": string,"tomado_en"?: string,"unidad_id": string,"zona_horaria": string
                  }
                  Update: {
                    "contenido"?: NonNullable<Json>,"fecha"?: string,"forma"?: number,"id"?: string,"pacientes"?: number,"programado_para"?: string,"servicio_id"?: string,"servicio_nombre"?: string,"tomado_en"?: string,"unidad_id"?: string,"zona_horaria"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "censos_diarios_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "censos_diarios_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "censos_diarios_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"cirugia_cierres_anulados": {
                  Row: {
                    "anulado_en": string,"anulado_por": string,"cierre": NonNullable<Json>,"cierre_clave": string | null,"cirugia_id": string,"id": string,"ingreso_retirado": boolean,"motivo": string,"servicio_id": string,"unidad_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "anulado_en"?: string,"anulado_por": string,"cierre": NonNullable<Json>,"cierre_clave"?: string | null,"cirugia_id": string,"id"?: string,"ingreso_retirado"?: boolean,"motivo": string,"servicio_id": string,"unidad_id": string
                  }
                  Update: {
                    "anulado_en"?: string,"anulado_por"?: string,"cierre"?: NonNullable<Json>,"cierre_clave"?: string | null,"cirugia_id"?: string,"id"?: string,"ingreso_retirado"?: boolean,"motivo"?: string,"servicio_id"?: string,"unidad_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "cirugia_cierres_anulados_anulado_por_servicio_id_fkey"
      columns: ["anulado_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "cirugia_cierres_anulados_cirugia_id_servicio_id_fkey"
      columns: ["cirugia_id","servicio_id"]
isOneToOne: false
      referencedRelation: "cirugias"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "cirugia_cierres_anulados_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "cirugia_cierres_anulados_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"cirugia_material_usado": {
                  Row: {
                    "actualizado_en": string,"anulado_en": string | null,"cantidad": number,"cirugia_id": string,"clave": string | null,"creado_en": string,"de_solicitud": boolean,"descripcion": string,"id": string,"registrado_por": string,"servicio_id": string,"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"anulado_en"?: string | null,"cantidad": number,"cirugia_id": string,"clave"?: string | null,"creado_en"?: string,"de_solicitud"?: boolean,"descripcion": string,"id"?: string,"registrado_por": string,"servicio_id": string,"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "actualizado_en"?: string,"anulado_en"?: string | null,"cantidad"?: number,"cirugia_id"?: string,"clave"?: string | null,"creado_en"?: string,"de_solicitud"?: boolean,"descripcion"?: string,"id"?: string,"registrado_por"?: string,"servicio_id"?: string,"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "cirugia_material_usado_cirugia_id_servicio_id_fkey"
      columns: ["cirugia_id","servicio_id"]
isOneToOne: false
      referencedRelation: "cirugias"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "cirugia_material_usado_registrado_por_servicio_id_fkey"
      columns: ["registrado_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "cirugia_material_usado_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "cirugia_material_usado_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"cirugia_preparacion": {
                  Row: {
                    "actualizado_en": string,"antibiotico_en": string | null,"antibiotico_por": string | null,"ayuno_en": string | null,"ayuno_por": string | null,"cirugia_id": string,"creado_en": string,"estancia_id": string,"fecha_cirugia": string,"id": string,"indicaciones_en": string | null,"indicaciones_por": string | null,"servicio_id": string,"suspender_anticoagulante_en": string | null,"suspender_anticoagulante_por": string | null,"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"antibiotico_en"?: string | null,"antibiotico_por"?: string | null,"ayuno_en"?: string | null,"ayuno_por"?: string | null,"cirugia_id": string,"creado_en"?: string,"estancia_id": string,"fecha_cirugia": string,"id"?: string,"indicaciones_en"?: string | null,"indicaciones_por"?: string | null,"servicio_id": string,"suspender_anticoagulante_en"?: string | null,"suspender_anticoagulante_por"?: string | null,"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "actualizado_en"?: string,"antibiotico_en"?: string | null,"antibiotico_por"?: string | null,"ayuno_en"?: string | null,"ayuno_por"?: string | null,"cirugia_id"?: string,"creado_en"?: string,"estancia_id"?: string,"fecha_cirugia"?: string,"id"?: string,"indicaciones_en"?: string | null,"indicaciones_por"?: string | null,"servicio_id"?: string,"suspender_anticoagulante_en"?: string | null,"suspender_anticoagulante_por"?: string | null,"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "cirugia_preparacion_antibiotico_por_servicio_id_fkey"
      columns: ["antibiotico_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "cirugia_preparacion_ayuno_por_servicio_id_fkey"
      columns: ["ayuno_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "cirugia_preparacion_cirugia_id_fkey"
      columns: ["cirugia_id"]
isOneToOne: true
      referencedRelation: "cirugias"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "cirugia_preparacion_estancia_id_servicio_id_fkey"
      columns: ["estancia_id","servicio_id"]
isOneToOne: false
      referencedRelation: "estancias"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "cirugia_preparacion_indicaciones_por_servicio_id_fkey"
      columns: ["indicaciones_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "cirugia_preparacion_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "cirugia_preparacion_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "cirugia_preparacion_suspender_anticoagulante_por_servicio__fkey"
      columns: ["suspender_anticoagulante_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "cirugia_preparacion_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"cirugia_suspensiones": {
                  Row: {
                    "actualizado_en": string,"anulada_en": string | null,"anulada_motivo": string | null,"causa": string,"cirugia_id": string,"clave_idempotencia": string | null,"creado_en": string,"cuenta_en_estadistica": boolean,"detalle": string | null,"egreso_estancia_id": string | null,"estado_antes": Database["public"]['Enums']["estado_cirugia"] | null,"faltan": (string)[] | null,"grupo": string | null,"id": string,"operada_en_id": string | null,"programacion_id": string | null,"que_falta": string | null,"registrada_en": string,"registrada_por": string,"reprogramada_en_id": string | null,"resuelta_en": string | null,"salida_estancia_id": string | null,"servicio_id": string,"tipo": string,"unidad_id": string,"version": number,"via": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"anulada_en"?: string | null,"anulada_motivo"?: string | null,"causa": string,"cirugia_id": string,"clave_idempotencia"?: string | null,"creado_en"?: string,"cuenta_en_estadistica"?: boolean,"detalle"?: string | null,"egreso_estancia_id"?: string | null,"estado_antes"?: Database["public"]['Enums']["estado_cirugia"] | null,"faltan"?: (string)[] | null,"grupo"?: string | null,"id"?: string,"operada_en_id"?: string | null,"programacion_id"?: string | null,"que_falta"?: string | null,"registrada_en"?: string,"registrada_por": string,"reprogramada_en_id"?: string | null,"resuelta_en"?: string | null,"salida_estancia_id"?: string | null,"servicio_id": string,"tipo": string,"unidad_id": string,"version"?: number,"via": string
                  }
                  Update: {
                    "actualizado_en"?: string,"anulada_en"?: string | null,"anulada_motivo"?: string | null,"causa"?: string,"cirugia_id"?: string,"clave_idempotencia"?: string | null,"creado_en"?: string,"cuenta_en_estadistica"?: boolean,"detalle"?: string | null,"egreso_estancia_id"?: string | null,"estado_antes"?: Database["public"]['Enums']["estado_cirugia"] | null,"faltan"?: (string)[] | null,"grupo"?: string | null,"id"?: string,"operada_en_id"?: string | null,"programacion_id"?: string | null,"que_falta"?: string | null,"registrada_en"?: string,"registrada_por"?: string,"reprogramada_en_id"?: string | null,"resuelta_en"?: string | null,"salida_estancia_id"?: string | null,"servicio_id"?: string,"tipo"?: string,"unidad_id"?: string,"version"?: number,"via"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "cirugia_suspensiones_cirugia_id_servicio_id_fkey"
      columns: ["cirugia_id","servicio_id"]
isOneToOne: false
      referencedRelation: "cirugias"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "cirugia_suspensiones_egreso_estancia_id_servicio_id_fkey"
      columns: ["egreso_estancia_id","servicio_id"]
isOneToOne: false
      referencedRelation: "estancias"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "cirugia_suspensiones_operada_en_fkey"
      columns: ["operada_en_id","servicio_id"]
isOneToOne: false
      referencedRelation: "cirugias"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "cirugia_suspensiones_programacion_id_servicio_id_fkey"
      columns: ["programacion_id","servicio_id"]
isOneToOne: false
      referencedRelation: "programaciones_quirofano"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "cirugia_suspensiones_registrada_por_servicio_id_fkey"
      columns: ["registrada_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "cirugia_suspensiones_reprogramada_en_id_servicio_id_fkey"
      columns: ["reprogramada_en_id","servicio_id"]
isOneToOne: false
      referencedRelation: "programaciones_quirofano"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "cirugia_suspensiones_salida_estancia_id_servicio_id_fkey"
      columns: ["salida_estancia_id","servicio_id"]
isOneToOne: false
      referencedRelation: "estancias"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "cirugia_suspensiones_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "cirugia_suspensiones_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"cirugia_urgencias": {
                  Row: {
                    "actualizado_en": string,"anulada_en": string | null,"anulada_motivo": string | null,"cirugia_id": string,"clave_idempotencia": string,"creado_en": string,"edad": number | null,"entrada_en": string,"folio_texto": string,"guardia": string,"id": string,"motivo": string,"motivo_texto": string | null,"servicio_id": string,"solicitada_en": string,"solicitada_por": string,"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"anulada_en"?: string | null,"anulada_motivo"?: string | null,"cirugia_id": string,"clave_idempotencia": string,"creado_en"?: string,"edad"?: number | null,"entrada_en": string,"folio_texto": string,"guardia": string,"id"?: string,"motivo": string,"motivo_texto"?: string | null,"servicio_id": string,"solicitada_en"?: string,"solicitada_por": string,"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "actualizado_en"?: string,"anulada_en"?: string | null,"anulada_motivo"?: string | null,"cirugia_id"?: string,"clave_idempotencia"?: string,"creado_en"?: string,"edad"?: number | null,"entrada_en"?: string,"folio_texto"?: string,"guardia"?: string,"id"?: string,"motivo"?: string,"motivo_texto"?: string | null,"servicio_id"?: string,"solicitada_en"?: string,"solicitada_por"?: string,"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "cirugia_urgencias_cirugia_id_servicio_id_fkey"
      columns: ["cirugia_id","servicio_id"]
isOneToOne: false
      referencedRelation: "cirugias"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "cirugia_urgencias_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "cirugia_urgencias_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "cirugia_urgencias_solicitada_por_servicio_id_fkey"
      columns: ["solicitada_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "cirugia_urgencias_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"cirugias": {
                  Row: {
                    "actualizado_en": string,"cerrada_en": string | null,"cerrada_por": string | null,"cerrada_via": string | null,"cierre_clave": string | null,"cierre_tardio": boolean | null,"cirujano_id": string | null,"codigo_qr": string,"complicaciones": boolean | null,"complicaciones_texto": string | null,"consumo_por_enfermeria": boolean,"creado_en": string,"defuncion_en": string | null,"destino_tras_cirugia": string | null,"diagnostico_cie10": string | null,"diagnostico_texto": string | null,"entrada_quirofano": string | null,"estado": Database["public"]['Enums']["estado_cirugia"],"estancia_id": string | null,"folio": number | null,"fue_la_planeada": boolean | null,"herida": Database["public"]['Enums']["tipo_herida"] | null,"id": string,"ingreso_resultado": string | null,"ingreso_sale": Database["public"]['Enums']["salida_operado"] | null,"ingreso_version": number | null,"lado": Database["public"]['Enums']["lado_diagnostico"] | null,"mayor_marcada_en": string | null,"mayor_marcada_por": string | null,"mayor_medico": boolean | null,"modalidad": Database["public"]['Enums']["modalidad_cirugia"] | null,"notas": string | null,"origen": Database["public"]['Enums']["origen_cirugia"],"paciente_estable": boolean | null,"paciente_id": string,"prioridad_calculada": number,"prioridad_manual": number | null,"prioridad_solicitada": boolean,"procedimiento_planeado_cie9": string | null,"procedimiento_planeado_id": string | null,"procedimiento_planeado_texto": string | null,"procedimiento_realizado_cie9": string | null,"procedimiento_realizado_id": string | null,"procedimiento_realizado_texto": string | null,"programacion_actual_id": string | null,"requiere_material": boolean,"salida_quirofano": string | null,"sangrado": Database["public"]['Enums']["sangrado_cirugia"] | null,"sangrado_ml": number | null,"sangre_paquetes": number | null,"sangre_tipo": string | null,"separada_en": string | null,"separada_estancia_id": string | null,"servicio_id": string,"solicitada_en": string,"solicitante_id": string | null,"unidad_id": string,"valoracion_preop": Database["public"]['Enums']["valoracion_preop"] | null,"veces_suspendida": number,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"cerrada_en"?: string | null,"cerrada_por"?: string | null,"cerrada_via"?: string | null,"cierre_clave"?: string | null,"cierre_tardio"?: boolean | null,"cirujano_id"?: string | null,"codigo_qr"?: string,"complicaciones"?: boolean | null,"complicaciones_texto"?: string | null,"consumo_por_enfermeria"?: boolean,"creado_en"?: string,"defuncion_en"?: string | null,"destino_tras_cirugia"?: string | null,"diagnostico_cie10"?: string | null,"diagnostico_texto"?: string | null,"entrada_quirofano"?: string | null,"estado"?: Database["public"]['Enums']["estado_cirugia"],"estancia_id"?: string | null,"folio"?: number | null,"fue_la_planeada"?: boolean | null,"herida"?: Database["public"]['Enums']["tipo_herida"] | null,"id"?: string,"ingreso_resultado"?: string | null,"ingreso_sale"?: Database["public"]['Enums']["salida_operado"] | null,"ingreso_version"?: number | null,"lado"?: Database["public"]['Enums']["lado_diagnostico"] | null,"mayor_marcada_en"?: string | null,"mayor_marcada_por"?: string | null,"mayor_medico"?: boolean | null,"modalidad"?: Database["public"]['Enums']["modalidad_cirugia"] | null,"notas"?: string | null,"origen": Database["public"]['Enums']["origen_cirugia"],"paciente_estable"?: boolean | null,"paciente_id": string,"prioridad_calculada"?: number,"prioridad_manual"?: number | null,"prioridad_solicitada"?: boolean,"procedimiento_planeado_cie9"?: string | null,"procedimiento_planeado_id"?: string | null,"procedimiento_planeado_texto"?: string | null,"procedimiento_realizado_cie9"?: string | null,"procedimiento_realizado_id"?: string | null,"procedimiento_realizado_texto"?: string | null,"programacion_actual_id"?: string | null,"requiere_material"?: boolean,"salida_quirofano"?: string | null,"sangrado"?: Database["public"]['Enums']["sangrado_cirugia"] | null,"sangrado_ml"?: number | null,"sangre_paquetes"?: number | null,"sangre_tipo"?: string | null,"separada_en"?: string | null,"separada_estancia_id"?: string | null,"servicio_id": string,"solicitada_en"?: string,"solicitante_id"?: string | null,"unidad_id": string,"valoracion_preop"?: Database["public"]['Enums']["valoracion_preop"] | null,"veces_suspendida"?: number,"version"?: number
                  }
                  Update: {
                    "actualizado_en"?: string,"cerrada_en"?: string | null,"cerrada_por"?: string | null,"cerrada_via"?: string | null,"cierre_clave"?: string | null,"cierre_tardio"?: boolean | null,"cirujano_id"?: string | null,"codigo_qr"?: string,"complicaciones"?: boolean | null,"complicaciones_texto"?: string | null,"consumo_por_enfermeria"?: boolean,"creado_en"?: string,"defuncion_en"?: string | null,"destino_tras_cirugia"?: string | null,"diagnostico_cie10"?: string | null,"diagnostico_texto"?: string | null,"entrada_quirofano"?: string | null,"estado"?: Database["public"]['Enums']["estado_cirugia"],"estancia_id"?: string | null,"folio"?: number | null,"fue_la_planeada"?: boolean | null,"herida"?: Database["public"]['Enums']["tipo_herida"] | null,"id"?: string,"ingreso_resultado"?: string | null,"ingreso_sale"?: Database["public"]['Enums']["salida_operado"] | null,"ingreso_version"?: number | null,"lado"?: Database["public"]['Enums']["lado_diagnostico"] | null,"mayor_marcada_en"?: string | null,"mayor_marcada_por"?: string | null,"mayor_medico"?: boolean | null,"modalidad"?: Database["public"]['Enums']["modalidad_cirugia"] | null,"notas"?: string | null,"origen"?: Database["public"]['Enums']["origen_cirugia"],"paciente_estable"?: boolean | null,"paciente_id"?: string,"prioridad_calculada"?: number,"prioridad_manual"?: number | null,"prioridad_solicitada"?: boolean,"procedimiento_planeado_cie9"?: string | null,"procedimiento_planeado_id"?: string | null,"procedimiento_planeado_texto"?: string | null,"procedimiento_realizado_cie9"?: string | null,"procedimiento_realizado_id"?: string | null,"procedimiento_realizado_texto"?: string | null,"programacion_actual_id"?: string | null,"requiere_material"?: boolean,"salida_quirofano"?: string | null,"sangrado"?: Database["public"]['Enums']["sangrado_cirugia"] | null,"sangrado_ml"?: number | null,"sangre_paquetes"?: number | null,"sangre_tipo"?: string | null,"separada_en"?: string | null,"separada_estancia_id"?: string | null,"servicio_id"?: string,"solicitada_en"?: string,"solicitante_id"?: string | null,"unidad_id"?: string,"valoracion_preop"?: Database["public"]['Enums']["valoracion_preop"] | null,"veces_suspendida"?: number,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "cirugias_cerrada_por_servicio_id_fkey"
      columns: ["cerrada_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "cirugias_cirujano_del_servicio"
      columns: ["cirujano_id","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "cirugias_diagnostico_cie10_fkey"
      columns: ["diagnostico_cie10"]
isOneToOne: false
      referencedRelation: "cat_diagnosticos"
      referencedColumns: ["cie10"]
    },{
      foreignKeyName: "cirugias_estancia_id_paciente_id_servicio_id_fkey"
      columns: ["estancia_id","paciente_id","servicio_id"]
isOneToOne: false
      referencedRelation: "estancias"
      referencedColumns: ["id","paciente_id","servicio_id"]
    },{
      foreignKeyName: "cirugias_paciente_id_unidad_id_fkey"
      columns: ["paciente_id","unidad_id"]
isOneToOne: false
      referencedRelation: "pacientes"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "cirugias_procedimiento_planeado_cie9_fkey"
      columns: ["procedimiento_planeado_cie9"]
isOneToOne: false
      referencedRelation: "cat_cie9"
      referencedColumns: ["codigo"]
    },{
      foreignKeyName: "cirugias_procedimiento_planeado_id_servicio_id_fkey"
      columns: ["procedimiento_planeado_id","servicio_id"]
isOneToOne: false
      referencedRelation: "cat_procedimientos"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "cirugias_procedimiento_realizado_cie9_fkey"
      columns: ["procedimiento_realizado_cie9"]
isOneToOne: false
      referencedRelation: "cat_cie9"
      referencedColumns: ["codigo"]
    },{
      foreignKeyName: "cirugias_procedimiento_realizado_id_servicio_id_fkey"
      columns: ["procedimiento_realizado_id","servicio_id"]
isOneToOne: false
      referencedRelation: "cat_procedimientos"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "cirugias_programacion_actual"
      columns: ["programacion_actual_id","servicio_id"]
isOneToOne: false
      referencedRelation: "programaciones_quirofano"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "cirugias_separada_estancia_id_servicio_id_fkey"
      columns: ["separada_estancia_id","servicio_id"]
isOneToOne: false
      referencedRelation: "estancias"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "cirugias_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "cirugias_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "cirugias_solicitante_id_servicio_id_fkey"
      columns: ["solicitante_id","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "cirugias_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"cirugias_otros_servicios": {
                  Row: {
                    "actualizado_en": string,"agregado": string | null,"cancelada_en": string | null,"cancelada_motivo": string | null,"capturada_en": string,"capturada_por": string | null,"cirujano_nombre": string | null,"clave_idempotencia": string | null,"creado_en": string,"diagnostico_cie10": string | null,"diagnostico_texto": string | null,"edad": number | null,"id": string,"material_texto": string | null,"nss": string | null,"paciente_nombre": string,"procedencia": string | null,"procedimiento_cie9": string | null,"procedimiento_texto": string | null,"requiere_material": boolean,"sangre_paquetes": number | null,"sangre_tipo": string | null,"servicio_hospital_id": string,"servicio_id": string,"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"agregado"?: string | null,"cancelada_en"?: string | null,"cancelada_motivo"?: string | null,"capturada_en"?: string,"capturada_por"?: string | null,"cirujano_nombre"?: string | null,"clave_idempotencia"?: string | null,"creado_en"?: string,"diagnostico_cie10"?: string | null,"diagnostico_texto"?: string | null,"edad"?: number | null,"id"?: string,"material_texto"?: string | null,"nss"?: string | null,"paciente_nombre": string,"procedencia"?: string | null,"procedimiento_cie9"?: string | null,"procedimiento_texto"?: string | null,"requiere_material"?: boolean,"sangre_paquetes"?: number | null,"sangre_tipo"?: string | null,"servicio_hospital_id": string,"servicio_id": string,"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "actualizado_en"?: string,"agregado"?: string | null,"cancelada_en"?: string | null,"cancelada_motivo"?: string | null,"capturada_en"?: string,"capturada_por"?: string | null,"cirujano_nombre"?: string | null,"clave_idempotencia"?: string | null,"creado_en"?: string,"diagnostico_cie10"?: string | null,"diagnostico_texto"?: string | null,"edad"?: number | null,"id"?: string,"material_texto"?: string | null,"nss"?: string | null,"paciente_nombre"?: string,"procedencia"?: string | null,"procedimiento_cie9"?: string | null,"procedimiento_texto"?: string | null,"requiere_material"?: boolean,"sangre_paquetes"?: number | null,"sangre_tipo"?: string | null,"servicio_hospital_id"?: string,"servicio_id"?: string,"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "cirugias_otros_servicios_capturada_por_fkey"
      columns: ["capturada_por"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "cirugias_otros_servicios_capturada_por_fkey"
      columns: ["capturada_por"]
isOneToOne: false
      referencedRelation: "personal_lista"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "cirugias_otros_servicios_diagnostico_cie10_fkey"
      columns: ["diagnostico_cie10"]
isOneToOne: false
      referencedRelation: "cat_diagnosticos"
      referencedColumns: ["cie10"]
    },{
      foreignKeyName: "cirugias_otros_servicios_procedimiento_cie9_fkey"
      columns: ["procedimiento_cie9"]
isOneToOne: false
      referencedRelation: "cat_cie9"
      referencedColumns: ["codigo"]
    },{
      foreignKeyName: "cirugias_otros_servicios_servicio_hospital_id_unidad_id_fkey"
      columns: ["servicio_hospital_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios_hospital"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "cirugias_otros_servicios_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "cirugias_otros_servicios_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"claves_equivalentes": {
                  Row: {
                    "actualizado_en": string,"actualizado_por": string,"clave_a": string,"clave_b": string,"creado_en": string,"creado_por": string,"id": string,"servicio_id": string,"unidad_id": string,"veredicto": string | null,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"actualizado_por": string,"clave_a": string,"clave_b": string,"creado_en"?: string,"creado_por": string,"id"?: string,"servicio_id": string,"unidad_id": string,"veredicto"?: string | null,"version"?: number
                  }
                  Update: {
                    "actualizado_en"?: string,"actualizado_por"?: string,"clave_a"?: string,"clave_b"?: string,"creado_en"?: string,"creado_por"?: string,"id"?: string,"servicio_id"?: string,"unidad_id"?: string,"veredicto"?: string | null,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "claves_equivalentes_actualizado_por_servicio_id_fkey"
      columns: ["actualizado_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "claves_equivalentes_clave_a_fkey"
      columns: ["clave_a"]
isOneToOne: false
      referencedRelation: "claves_material_nacional"
      referencedColumns: ["clave"]
    },{
      foreignKeyName: "claves_equivalentes_clave_b_fkey"
      columns: ["clave_b"]
isOneToOne: false
      referencedRelation: "claves_material_nacional"
      referencedColumns: ["clave"]
    },{
      foreignKeyName: "claves_equivalentes_creado_por_servicio_id_fkey"
      columns: ["creado_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "claves_equivalentes_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "claves_equivalentes_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "claves_equivalentes_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"claves_material": {
                  Row: {
                    "actualizado_en": string,"actualizado_por": string,"clave": string,"creado_en": string,"creado_por": string,"id": string,"nombre_corto": string | null,"oculta": boolean,"otros_nombres": (string)[] | null,"servicio_id": string,"texto_nombre": string | null,"texto_otros": string | null,"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"actualizado_por": string,"clave": string,"creado_en"?: string,"creado_por": string,"id"?: string,"nombre_corto"?: string | null,"oculta"?: boolean,"otros_nombres"?: (string)[] | null,"servicio_id": string,"texto_nombre"?: never,"texto_otros"?: never,"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "actualizado_en"?: string,"actualizado_por"?: string,"clave"?: string,"creado_en"?: string,"creado_por"?: string,"id"?: string,"nombre_corto"?: string | null,"oculta"?: boolean,"otros_nombres"?: (string)[] | null,"servicio_id"?: string,"texto_nombre"?: never,"texto_otros"?: never,"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "claves_material_actualizado_por_servicio_id_fkey"
      columns: ["actualizado_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "claves_material_creado_por_servicio_id_fkey"
      columns: ["creado_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "claves_material_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "claves_material_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "claves_material_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"claves_material_nacional": {
                  Row: {
                    "actualizado_en": string,"categoria": string,"clave": string,"clave_digitos": string | null,"creado_en": string,"descripcion": string,"descripcion_completa": string,"edicion": string,"excluida_en": string | null,"medida_max": number | null,"medida_min": number | null,"nombre_corto": string,"nota_extraccion": string | null,"nota_nombre": string | null,"otros_nombres": (string)[],"pagina": number,"pide_medida": string | null,"por_revisar": boolean,"region": string | null,"seccion": string,"subgrupo": string | null,"texto_descripcion": string | null,"texto_nombre": string | null,"texto_otros": string | null,"texto_seccion": string | null,"tipo": string | null,"tornilleria": string | null,"unidad_medida": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"categoria": string,"clave": string,"clave_digitos"?: never,"creado_en"?: string,"descripcion": string,"descripcion_completa": string,"edicion": string,"excluida_en"?: string | null,"medida_max"?: number | null,"medida_min"?: number | null,"nombre_corto": string,"nota_extraccion"?: string | null,"nota_nombre"?: string | null,"otros_nombres"?: (string)[],"pagina": number,"pide_medida"?: string | null,"por_revisar"?: boolean,"region"?: string | null,"seccion": string,"subgrupo"?: string | null,"texto_descripcion"?: never,"texto_nombre"?: never,"texto_otros"?: never,"texto_seccion"?: never,"tipo"?: string | null,"tornilleria"?: string | null,"unidad_medida"?: string | null
                  }
                  Update: {
                    "actualizado_en"?: string,"categoria"?: string,"clave"?: string,"clave_digitos"?: never,"creado_en"?: string,"descripcion"?: string,"descripcion_completa"?: string,"edicion"?: string,"excluida_en"?: string | null,"medida_max"?: number | null,"medida_min"?: number | null,"nombre_corto"?: string,"nota_extraccion"?: string | null,"nota_nombre"?: string | null,"otros_nombres"?: (string)[],"pagina"?: number,"pide_medida"?: string | null,"por_revisar"?: boolean,"region"?: string | null,"seccion"?: string,"subgrupo"?: string | null,"texto_descripcion"?: never,"texto_nombre"?: never,"texto_otros"?: never,"texto_seccion"?: never,"tipo"?: string | null,"tornilleria"?: string | null,"unidad_medida"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"claves_material_propias": {
                  Row: {
                    "actualizado_en": string,"clave": string,"comparable": string | null,"creado_en": string,"creado_por": string,"descripcion": string,"id": string,"retirada_en": string | null,"retirada_por": string | null,"servicio_id": string,"texto_nombre": string | null,"texto_otros": string | null,"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"clave": string,"comparable"?: never,"creado_en"?: string,"creado_por": string,"descripcion": string,"id"?: string,"retirada_en"?: string | null,"retirada_por"?: string | null,"servicio_id": string,"texto_nombre"?: never,"texto_otros"?: never,"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "actualizado_en"?: string,"clave"?: string,"comparable"?: never,"creado_en"?: string,"creado_por"?: string,"descripcion"?: string,"id"?: string,"retirada_en"?: string | null,"retirada_por"?: string | null,"servicio_id"?: string,"texto_nombre"?: never,"texto_otros"?: never,"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "claves_material_propias_creado_por_servicio_id_fkey"
      columns: ["creado_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "claves_material_propias_retirada_por_servicio_id_fkey"
      columns: ["retirada_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "claves_material_propias_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "claves_material_propias_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "claves_material_propias_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"cola_orden": {
                  Row: {
                    "actualizado_en": string,"anulado_en": string | null,"cirugia_id": string | null,"cola": string,"creado_en": string,"en": string,"estancia_id": string | null,"id": string,"por": string | null,"posicion": number,"servicio_id": string,"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"anulado_en"?: string | null,"cirugia_id"?: string | null,"cola": string,"creado_en"?: string,"en"?: string,"estancia_id"?: string | null,"id"?: string,"por"?: string | null,"posicion": number,"servicio_id": string,"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "actualizado_en"?: string,"anulado_en"?: string | null,"cirugia_id"?: string | null,"cola"?: string,"creado_en"?: string,"en"?: string,"estancia_id"?: string | null,"id"?: string,"por"?: string | null,"posicion"?: number,"servicio_id"?: string,"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "cola_orden_cirugia_id_servicio_id_fkey"
      columns: ["cirugia_id","servicio_id"]
isOneToOne: false
      referencedRelation: "cirugias"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "cola_orden_estancia_id_servicio_id_fkey"
      columns: ["estancia_id","servicio_id"]
isOneToOne: false
      referencedRelation: "estancias"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "cola_orden_por_servicio_id_fkey"
      columns: ["por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "cola_orden_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "cola_orden_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"colegiada_actas": {
                  Row: {
                    "actualizado_en": string,"ciclo_id": string,"clave_idempotencia": string | null,"contenido": NonNullable<Json>,"corte_en": string,"creado_en": string,"foto_archivo_id": string | null,"foto_subida_en": string | null,"foto_subida_por": string | null,"generada_en": string,"generada_por": string | null,"id": string,"numero": string,"servicio_id": string,"tipo": string,"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"ciclo_id": string,"clave_idempotencia"?: string | null,"contenido": NonNullable<Json>,"corte_en": string,"creado_en"?: string,"foto_archivo_id"?: string | null,"foto_subida_en"?: string | null,"foto_subida_por"?: string | null,"generada_en"?: string,"generada_por"?: string | null,"id"?: string,"numero": string,"servicio_id": string,"tipo": string,"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "actualizado_en"?: string,"ciclo_id"?: string,"clave_idempotencia"?: string | null,"contenido"?: NonNullable<Json>,"corte_en"?: string,"creado_en"?: string,"foto_archivo_id"?: string | null,"foto_subida_en"?: string | null,"foto_subida_por"?: string | null,"generada_en"?: string,"generada_por"?: string | null,"id"?: string,"numero"?: string,"servicio_id"?: string,"tipo"?: string,"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "colegiada_actas_ciclo_id_unidad_id_fkey"
      columns: ["ciclo_id","unidad_id"]
isOneToOne: false
      referencedRelation: "colegiada_ciclos"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "colegiada_actas_foto_archivo_id_fkey"
      columns: ["foto_archivo_id"]
isOneToOne: false
      referencedRelation: "archivos"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "colegiada_actas_foto_subida_por_fkey"
      columns: ["foto_subida_por"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "colegiada_actas_foto_subida_por_fkey"
      columns: ["foto_subida_por"]
isOneToOne: false
      referencedRelation: "personal_lista"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "colegiada_actas_generada_por_fkey"
      columns: ["generada_por"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "colegiada_actas_generada_por_fkey"
      columns: ["generada_por"]
isOneToOne: false
      referencedRelation: "personal_lista"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "colegiada_actas_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "colegiada_actas_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"colegiada_asistencias": {
                  Row: {
                    "actualizado_en": string,"ciclo_id": string,"creado_en": string,"entro_en": string | null,"id": string,"marcada_en": string,"marcada_por": string | null,"origen": string,"personal_id": string,"presente": boolean,"servicio_id": string,"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"ciclo_id": string,"creado_en"?: string,"entro_en"?: string | null,"id"?: string,"marcada_en"?: string,"marcada_por"?: string | null,"origen"?: string,"personal_id": string,"presente": boolean,"servicio_id": string,"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "actualizado_en"?: string,"ciclo_id"?: string,"creado_en"?: string,"entro_en"?: string | null,"id"?: string,"marcada_en"?: string,"marcada_por"?: string | null,"origen"?: string,"personal_id"?: string,"presente"?: boolean,"servicio_id"?: string,"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "colegiada_asistencias_ciclo_id_unidad_id_fkey"
      columns: ["ciclo_id","unidad_id"]
isOneToOne: false
      referencedRelation: "colegiada_ciclos"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "colegiada_asistencias_marcada_por_fkey"
      columns: ["marcada_por"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "colegiada_asistencias_marcada_por_fkey"
      columns: ["marcada_por"]
isOneToOne: false
      referencedRelation: "personal_lista"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "colegiada_asistencias_personal_id_fkey"
      columns: ["personal_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "colegiada_asistencias_personal_id_fkey"
      columns: ["personal_id"]
isOneToOne: false
      referencedRelation: "personal_lista"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "colegiada_asistencias_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "colegiada_asistencias_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"colegiada_ciclos": {
                  Row: {
                    "abierta_manual": boolean,"abierta_por": string | null,"actualizado_en": string,"aviso_sin_cerrar_en": string | null,"carga_desde": string,"cerrada_en": string | null,"cerrada_por": string | null,"creado_en": string,"dia_junta": string,"id": string,"junta_en": string,"junta_id": string,"junta_movida_en": string | null,"junta_movida_por": string | null,"limite_en": string,"rango": unknown,"semana": string,"servicio_id": string,"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "abierta_manual"?: boolean,"abierta_por"?: string | null,"actualizado_en"?: string,"aviso_sin_cerrar_en"?: string | null,"carga_desde": string,"cerrada_en"?: string | null,"cerrada_por"?: string | null,"creado_en"?: string,"dia_junta": string,"id"?: string,"junta_en": string,"junta_id": string,"junta_movida_en"?: string | null,"junta_movida_por"?: string | null,"limite_en": string,"rango": unknown,"semana": string,"servicio_id": string,"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "abierta_manual"?: boolean,"abierta_por"?: string | null,"actualizado_en"?: string,"aviso_sin_cerrar_en"?: string | null,"carga_desde"?: string,"cerrada_en"?: string | null,"cerrada_por"?: string | null,"creado_en"?: string,"dia_junta"?: string,"id"?: string,"junta_en"?: string,"junta_id"?: string,"junta_movida_en"?: string | null,"junta_movida_por"?: string | null,"limite_en"?: string,"rango"?: unknown,"semana"?: string,"servicio_id"?: string,"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "colegiada_ciclos_abierta_por_fkey"
      columns: ["abierta_por"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "colegiada_ciclos_abierta_por_fkey"
      columns: ["abierta_por"]
isOneToOne: false
      referencedRelation: "personal_lista"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "colegiada_ciclos_cerrada_por_fkey"
      columns: ["cerrada_por"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "colegiada_ciclos_cerrada_por_fkey"
      columns: ["cerrada_por"]
isOneToOne: false
      referencedRelation: "personal_lista"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "colegiada_ciclos_junta_id_unidad_id_fkey"
      columns: ["junta_id","unidad_id"]
isOneToOne: false
      referencedRelation: "colegiada_juntas"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "colegiada_ciclos_junta_movida_por_fkey"
      columns: ["junta_movida_por"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "colegiada_ciclos_junta_movida_por_fkey"
      columns: ["junta_movida_por"]
isOneToOne: false
      referencedRelation: "personal_lista"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "colegiada_ciclos_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "colegiada_ciclos_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"colegiada_compromisos": {
                  Row: {
                    "actualizado_en": string,"anotado_en": string,"anotado_por": string | null,"anulado_en": string | null,"anulado_por": string | null,"ciclo_id": string,"clave_idempotencia": string | null,"creado_en": string,"estado": string,"general": boolean,"id": string,"para_fecha": string,"programacion_id": string | null,"responsable_personal_id": string | null,"responsable_servicio_hospital_id": string | null,"revisado_en": string | null,"revisado_en_ciclo_id": string | null,"revisado_por": string | null,"servicio_id": string,"texto": string,"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"anotado_en"?: string,"anotado_por"?: string | null,"anulado_en"?: string | null,"anulado_por"?: string | null,"ciclo_id": string,"clave_idempotencia"?: string | null,"creado_en"?: string,"estado"?: string,"general"?: boolean,"id"?: string,"para_fecha": string,"programacion_id"?: string | null,"responsable_personal_id"?: string | null,"responsable_servicio_hospital_id"?: string | null,"revisado_en"?: string | null,"revisado_en_ciclo_id"?: string | null,"revisado_por"?: string | null,"servicio_id": string,"texto": string,"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "actualizado_en"?: string,"anotado_en"?: string,"anotado_por"?: string | null,"anulado_en"?: string | null,"anulado_por"?: string | null,"ciclo_id"?: string,"clave_idempotencia"?: string | null,"creado_en"?: string,"estado"?: string,"general"?: boolean,"id"?: string,"para_fecha"?: string,"programacion_id"?: string | null,"responsable_personal_id"?: string | null,"responsable_servicio_hospital_id"?: string | null,"revisado_en"?: string | null,"revisado_en_ciclo_id"?: string | null,"revisado_por"?: string | null,"servicio_id"?: string,"texto"?: string,"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "colegiada_compromisos_anotado_por_fkey"
      columns: ["anotado_por"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "colegiada_compromisos_anotado_por_fkey"
      columns: ["anotado_por"]
isOneToOne: false
      referencedRelation: "personal_lista"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "colegiada_compromisos_anulado_por_fkey"
      columns: ["anulado_por"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "colegiada_compromisos_anulado_por_fkey"
      columns: ["anulado_por"]
isOneToOne: false
      referencedRelation: "personal_lista"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "colegiada_compromisos_ciclo_id_unidad_id_fkey"
      columns: ["ciclo_id","unidad_id"]
isOneToOne: false
      referencedRelation: "colegiada_ciclos"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "colegiada_compromisos_programacion_id_unidad_id_fkey"
      columns: ["programacion_id","unidad_id"]
isOneToOne: false
      referencedRelation: "programaciones_quirofano"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "colegiada_compromisos_responsable_personal_id_fkey"
      columns: ["responsable_personal_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "colegiada_compromisos_responsable_personal_id_fkey"
      columns: ["responsable_personal_id"]
isOneToOne: false
      referencedRelation: "personal_lista"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "colegiada_compromisos_responsable_servicio_hospital_id_uni_fkey"
      columns: ["responsable_servicio_hospital_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios_hospital"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "colegiada_compromisos_revisado_en_ciclo_id_unidad_id_fkey"
      columns: ["revisado_en_ciclo_id","unidad_id"]
isOneToOne: false
      referencedRelation: "colegiada_ciclos"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "colegiada_compromisos_revisado_por_fkey"
      columns: ["revisado_por"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "colegiada_compromisos_revisado_por_fkey"
      columns: ["revisado_por"]
isOneToOne: false
      referencedRelation: "personal_lista"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "colegiada_compromisos_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "colegiada_compromisos_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"colegiada_juntas": {
                  Row: {
                    "actualizado_en": string,"apertura": string,"apertura_dia": number | null,"apertura_hora": string | null,"creado_en": string,"dia_semana": number,"hora": string,"id": string,"limite_hora": string,"orden": number,"quitada_en": string | null,"quitada_por": string | null,"rango_dias": (number)[],"servicio_id": string,"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"apertura": string,"apertura_dia"?: number | null,"apertura_hora"?: string | null,"creado_en"?: string,"dia_semana": number,"hora": string,"id"?: string,"limite_hora": string,"orden"?: number,"quitada_en"?: string | null,"quitada_por"?: string | null,"rango_dias": (number)[],"servicio_id": string,"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "actualizado_en"?: string,"apertura"?: string,"apertura_dia"?: number | null,"apertura_hora"?: string | null,"creado_en"?: string,"dia_semana"?: number,"hora"?: string,"id"?: string,"limite_hora"?: string,"orden"?: number,"quitada_en"?: string | null,"quitada_por"?: string | null,"rango_dias"?: (number)[],"servicio_id"?: string,"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "colegiada_juntas_quitada_por_fkey"
      columns: ["quitada_por"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "colegiada_juntas_quitada_por_fkey"
      columns: ["quitada_por"]
isOneToOne: false
      referencedRelation: "personal_lista"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "colegiada_juntas_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "colegiada_juntas_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"colegiada_miembros": {
                  Row: {
                    "actualizado_en": string,"creado_en": string,"creado_por": string | null,"personal_id": string,"referencia_externa": string | null,"servicio_id": string,"servicio_origen_id": string | null,"servicio_origen_nombre": string | null,"tipo": Database["public"]['Enums']["tipo_personal"],"unidad_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"creado_en"?: string,"creado_por"?: string | null,"personal_id": string,"referencia_externa"?: string | null,"servicio_id": string,"servicio_origen_id"?: string | null,"servicio_origen_nombre"?: string | null,"tipo": Database["public"]['Enums']["tipo_personal"],"unidad_id": string
                  }
                  Update: {
                    "actualizado_en"?: string,"creado_en"?: string,"creado_por"?: string | null,"personal_id"?: string,"referencia_externa"?: string | null,"servicio_id"?: string,"servicio_origen_id"?: string | null,"servicio_origen_nombre"?: string | null,"tipo"?: Database["public"]['Enums']["tipo_personal"],"unidad_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "colegiada_miembros_creado_por_unidad_id_fkey"
      columns: ["creado_por","unidad_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "colegiada_miembros_personal_id_servicio_id_tipo_fkey"
      columns: ["personal_id","servicio_id","tipo"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id","tipo"]
    },{
      foreignKeyName: "colegiada_miembros_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "colegiada_miembros_servicio_origen_id_unidad_id_fkey"
      columns: ["servicio_origen_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "colegiada_miembros_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"colegiada_pausas": {
                  Row: {
                    "actualizado_en": string,"creado_en": string,"desde": string,"hasta": string | null,"id": string,"pausada_por": string | null,"reanudada_por": string | null,"servicio_id": string,"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"creado_en"?: string,"desde"?: string,"hasta"?: string | null,"id"?: string,"pausada_por"?: string | null,"reanudada_por"?: string | null,"servicio_id": string,"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "actualizado_en"?: string,"creado_en"?: string,"desde"?: string,"hasta"?: string | null,"id"?: string,"pausada_por"?: string | null,"reanudada_por"?: string | null,"servicio_id"?: string,"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "colegiada_pausas_pausada_por_fkey"
      columns: ["pausada_por"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "colegiada_pausas_pausada_por_fkey"
      columns: ["pausada_por"]
isOneToOne: false
      referencedRelation: "personal_lista"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "colegiada_pausas_reanudada_por_fkey"
      columns: ["reanudada_por"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "colegiada_pausas_reanudada_por_fkey"
      columns: ["reanudada_por"]
isOneToOne: false
      referencedRelation: "personal_lista"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "colegiada_pausas_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "colegiada_pausas_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"colegiada_pendientes": {
                  Row: {
                    "actualizado_en": string,"agregado": string,"anotada_por": string,"cirujano_nombre": string,"clave_idempotencia": string | null,"creado_en": string,"diagnostico_cie10": string,"diagnostico_texto": string | null,"duracion_min": number,"edad": number,"editada_por": string | null,"estado": string,"id": string,"material_texto": string | null,"nss": string,"paciente_nombre": string,"procedencia": string | null,"procedimiento_cie9": string,"procedimiento_texto": string | null,"programacion_id": string | null,"programada_en": string | null,"programada_por": string | null,"quitada_en": string | null,"quitada_por": string | null,"requiere_material": boolean,"sangre_paquetes": number | null,"sangre_tipo": string | null,"servicio_hospital_id": string,"servicio_id": string,"solicitud_id": string | null,"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"agregado": string,"anotada_por": string,"cirujano_nombre": string,"clave_idempotencia"?: string | null,"creado_en"?: string,"diagnostico_cie10": string,"diagnostico_texto"?: string | null,"duracion_min": number,"edad": number,"editada_por"?: string | null,"estado"?: string,"id"?: string,"material_texto"?: string | null,"nss": string,"paciente_nombre": string,"procedencia"?: string | null,"procedimiento_cie9": string,"procedimiento_texto"?: string | null,"programacion_id"?: string | null,"programada_en"?: string | null,"programada_por"?: string | null,"quitada_en"?: string | null,"quitada_por"?: string | null,"requiere_material"?: boolean,"sangre_paquetes"?: number | null,"sangre_tipo"?: string | null,"servicio_hospital_id": string,"servicio_id": string,"solicitud_id"?: string | null,"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "actualizado_en"?: string,"agregado"?: string,"anotada_por"?: string,"cirujano_nombre"?: string,"clave_idempotencia"?: string | null,"creado_en"?: string,"diagnostico_cie10"?: string,"diagnostico_texto"?: string | null,"duracion_min"?: number,"edad"?: number,"editada_por"?: string | null,"estado"?: string,"id"?: string,"material_texto"?: string | null,"nss"?: string,"paciente_nombre"?: string,"procedencia"?: string | null,"procedimiento_cie9"?: string,"procedimiento_texto"?: string | null,"programacion_id"?: string | null,"programada_en"?: string | null,"programada_por"?: string | null,"quitada_en"?: string | null,"quitada_por"?: string | null,"requiere_material"?: boolean,"sangre_paquetes"?: number | null,"sangre_tipo"?: string | null,"servicio_hospital_id"?: string,"servicio_id"?: string,"solicitud_id"?: string | null,"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "colegiada_pendientes_anotada_por_fkey"
      columns: ["anotada_por"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "colegiada_pendientes_anotada_por_fkey"
      columns: ["anotada_por"]
isOneToOne: false
      referencedRelation: "personal_lista"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "colegiada_pendientes_editada_por_fkey"
      columns: ["editada_por"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "colegiada_pendientes_editada_por_fkey"
      columns: ["editada_por"]
isOneToOne: false
      referencedRelation: "personal_lista"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "colegiada_pendientes_programacion_id_unidad_id_fkey"
      columns: ["programacion_id","unidad_id"]
isOneToOne: false
      referencedRelation: "programaciones_quirofano"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "colegiada_pendientes_programada_por_fkey"
      columns: ["programada_por"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "colegiada_pendientes_programada_por_fkey"
      columns: ["programada_por"]
isOneToOne: false
      referencedRelation: "personal_lista"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "colegiada_pendientes_quitada_por_fkey"
      columns: ["quitada_por"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "colegiada_pendientes_quitada_por_fkey"
      columns: ["quitada_por"]
isOneToOne: false
      referencedRelation: "personal_lista"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "colegiada_pendientes_servicio_hospital_id_unidad_id_fkey"
      columns: ["servicio_hospital_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios_hospital"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "colegiada_pendientes_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "colegiada_pendientes_solicitud_id_unidad_id_fkey"
      columns: ["solicitud_id","unidad_id"]
isOneToOne: false
      referencedRelation: "colegiada_solicitudes_cambio"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "colegiada_pendientes_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"colegiada_personas": {
                  Row: {
                    "actualizado_en": string,"baja_en": string | null,"baja_por": string | null,"cargo": string | null,"correo": string | null,"creado_en": string,"creado_por": string | null,"envio_enlace": string,"id": string,"personal_id": string,"personal_servicio_id": string,"servicio_hospital_id": string,"servicio_id": string,"telegram_usuario": string | null,"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"baja_en"?: string | null,"baja_por"?: string | null,"cargo"?: string | null,"correo"?: string | null,"creado_en"?: string,"creado_por"?: string | null,"envio_enlace"?: string,"id": string,"personal_id": string,"personal_servicio_id": string,"servicio_hospital_id": string,"servicio_id": string,"telegram_usuario"?: string | null,"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "actualizado_en"?: string,"baja_en"?: string | null,"baja_por"?: string | null,"cargo"?: string | null,"correo"?: string | null,"creado_en"?: string,"creado_por"?: string | null,"envio_enlace"?: string,"id"?: string,"personal_id"?: string,"personal_servicio_id"?: string,"servicio_hospital_id"?: string,"servicio_id"?: string,"telegram_usuario"?: string | null,"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "colegiada_personas_baja_por_fkey"
      columns: ["baja_por"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "colegiada_personas_baja_por_fkey"
      columns: ["baja_por"]
isOneToOne: false
      referencedRelation: "personal_lista"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "colegiada_personas_creado_por_fkey"
      columns: ["creado_por"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "colegiada_personas_creado_por_fkey"
      columns: ["creado_por"]
isOneToOne: false
      referencedRelation: "personal_lista"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "colegiada_personas_personal_id_personal_servicio_id_fkey"
      columns: ["personal_id","personal_servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "colegiada_personas_personal_servicio_id_unidad_id_fkey"
      columns: ["personal_servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "colegiada_personas_servicio_hospital_id_unidad_id_fkey"
      columns: ["servicio_hospital_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios_hospital"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "colegiada_personas_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "colegiada_personas_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"colegiada_solicitudes_cambio": {
                  Row: {
                    "actualizado_en": string,"ciclo_id": string,"clave_idempotencia": string | null,"creado_en": string,"estado": string,"id": string,"mesa": boolean,"motivo": string | null,"programacion_id": string | null,"propuesta": NonNullable<Json>,"rechazo": string | null,"rechazo_texto": string | null,"resuelta_en": string | null,"resuelta_por": string | null,"resultado_programacion_id": string | null,"servicio_hospital_id": string,"servicio_id": string,"solicitada_en": string,"solicitada_por": string,"tipo": string,"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"ciclo_id": string,"clave_idempotencia"?: string | null,"creado_en"?: string,"estado"?: string,"id"?: string,"mesa"?: boolean,"motivo"?: string | null,"programacion_id"?: string | null,"propuesta"?: NonNullable<Json>,"rechazo"?: string | null,"rechazo_texto"?: string | null,"resuelta_en"?: string | null,"resuelta_por"?: string | null,"resultado_programacion_id"?: string | null,"servicio_hospital_id": string,"servicio_id": string,"solicitada_en"?: string,"solicitada_por": string,"tipo": string,"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "actualizado_en"?: string,"ciclo_id"?: string,"clave_idempotencia"?: string | null,"creado_en"?: string,"estado"?: string,"id"?: string,"mesa"?: boolean,"motivo"?: string | null,"programacion_id"?: string | null,"propuesta"?: NonNullable<Json>,"rechazo"?: string | null,"rechazo_texto"?: string | null,"resuelta_en"?: string | null,"resuelta_por"?: string | null,"resultado_programacion_id"?: string | null,"servicio_hospital_id"?: string,"servicio_id"?: string,"solicitada_en"?: string,"solicitada_por"?: string,"tipo"?: string,"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "colegiada_solicitudes_cambio_ciclo_id_unidad_id_fkey"
      columns: ["ciclo_id","unidad_id"]
isOneToOne: false
      referencedRelation: "colegiada_ciclos"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "colegiada_solicitudes_cambio_programacion_id_unidad_id_fkey"
      columns: ["programacion_id","unidad_id"]
isOneToOne: false
      referencedRelation: "programaciones_quirofano"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "colegiada_solicitudes_cambio_resuelta_por_fkey"
      columns: ["resuelta_por"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "colegiada_solicitudes_cambio_resuelta_por_fkey"
      columns: ["resuelta_por"]
isOneToOne: false
      referencedRelation: "personal_lista"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "colegiada_solicitudes_cambio_resultado_programacion_id_uni_fkey"
      columns: ["resultado_programacion_id","unidad_id"]
isOneToOne: false
      referencedRelation: "programaciones_quirofano"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "colegiada_solicitudes_cambio_servicio_hospital_id_unidad_i_fkey"
      columns: ["servicio_hospital_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios_hospital"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "colegiada_solicitudes_cambio_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "colegiada_solicitudes_cambio_solicitada_por_fkey"
      columns: ["solicitada_por"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "colegiada_solicitudes_cambio_solicitada_por_fkey"
      columns: ["solicitada_por"]
isOneToOne: false
      referencedRelation: "personal_lista"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "colegiada_solicitudes_cambio_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"colegiada_suspendidas_mano": {
                  Row: {
                    "actualizado_en": string,"anotada_en": string,"anotada_por": string | null,"anulada_en": string | null,"anulada_por": string | null,"causa": string,"ciclo_id": string,"clave_idempotencia": string | null,"creado_en": string,"id": string,"operacion_texto": string | null,"paciente_texto": string,"servicio_hospital_id": string,"servicio_id": string,"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"anotada_en"?: string,"anotada_por"?: string | null,"anulada_en"?: string | null,"anulada_por"?: string | null,"causa": string,"ciclo_id": string,"clave_idempotencia"?: string | null,"creado_en"?: string,"id"?: string,"operacion_texto"?: string | null,"paciente_texto": string,"servicio_hospital_id": string,"servicio_id": string,"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "actualizado_en"?: string,"anotada_en"?: string,"anotada_por"?: string | null,"anulada_en"?: string | null,"anulada_por"?: string | null,"causa"?: string,"ciclo_id"?: string,"clave_idempotencia"?: string | null,"creado_en"?: string,"id"?: string,"operacion_texto"?: string | null,"paciente_texto"?: string,"servicio_hospital_id"?: string,"servicio_id"?: string,"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "colegiada_suspendidas_mano_anotada_por_fkey"
      columns: ["anotada_por"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "colegiada_suspendidas_mano_anotada_por_fkey"
      columns: ["anotada_por"]
isOneToOne: false
      referencedRelation: "personal_lista"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "colegiada_suspendidas_mano_anulada_por_fkey"
      columns: ["anulada_por"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "colegiada_suspendidas_mano_anulada_por_fkey"
      columns: ["anulada_por"]
isOneToOne: false
      referencedRelation: "personal_lista"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "colegiada_suspendidas_mano_ciclo_id_unidad_id_fkey"
      columns: ["ciclo_id","unidad_id"]
isOneToOne: false
      referencedRelation: "colegiada_ciclos"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "colegiada_suspendidas_mano_servicio_hospital_id_unidad_id_fkey"
      columns: ["servicio_hospital_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios_hospital"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "colegiada_suspendidas_mano_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "colegiada_suspendidas_mano_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"colegiadas_guardadas": {
                  Row: {
                    "ciclo_id": string,"cirugias": number,"completas": NonNullable<Json>,"contenido": NonNullable<Json>,"desde": string,"forma": number,"hasta": string,"id": string,"programado_para": string,"servicio_id": string,"tomado_en": string,"unidad_id": string,"zona_horaria": string
                  }
                  ComputedFields: never
                  Insert: {
                    "ciclo_id": string,"cirugias": number,"completas": NonNullable<Json>,"contenido": NonNullable<Json>,"desde": string,"forma"?: number,"hasta": string,"id"?: string,"programado_para": string,"servicio_id": string,"tomado_en": string,"unidad_id": string,"zona_horaria": string
                  }
                  Update: {
                    "ciclo_id"?: string,"cirugias"?: number,"completas"?: NonNullable<Json>,"contenido"?: NonNullable<Json>,"desde"?: string,"forma"?: number,"hasta"?: string,"id"?: string,"programado_para"?: string,"servicio_id"?: string,"tomado_en"?: string,"unidad_id"?: string,"zona_horaria"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "colegiadas_guardadas_ciclo_id_unidad_id_fkey"
      columns: ["ciclo_id","unidad_id"]
isOneToOne: false
      referencedRelation: "colegiada_ciclos"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "colegiadas_guardadas_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    }
                  ]
                },"configuracion_historial": {
                  Row: {
                    "contenido": NonNullable<Json>,"id": string,"servicio_id": string,"unidad_id": string,"version": number,"vigente_desde": string,"vigente_hasta": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "contenido": NonNullable<Json>,"id"?: string,"servicio_id": string,"unidad_id": string,"version": number,"vigente_desde"?: string,"vigente_hasta"?: string | null
                  }
                  Update: {
                    "contenido"?: NonNullable<Json>,"id"?: string,"servicio_id"?: string,"unidad_id"?: string,"version"?: number,"vigente_desde"?: string,"vigente_hasta"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "configuracion_historial_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "configuracion_historial_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "configuracion_historial_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"configuracion_servicio": {
                  Row: {
                    "actualizado_en": string,"anuncio_del_dia": boolean,"atencion_respuestas": Json | null,"atencion_textos": Json | null,"banderas": NonNullable<Json>,"camas_censables": number | null,"lista_en_tele": boolean,"membrete": NonNullable<Json>,"quirofano": NonNullable<Json>,"servicio_id": string,"turnos_atencion": NonNullable<Json>,"turnos_mensaje": string | null,"umbrales": NonNullable<Json>,"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"anuncio_del_dia"?: boolean,"atencion_respuestas"?: Json | null,"atencion_textos"?: Json | null,"banderas"?: NonNullable<Json>,"camas_censables"?: number | null,"lista_en_tele"?: boolean,"membrete"?: NonNullable<Json>,"quirofano"?: NonNullable<Json>,"servicio_id": string,"turnos_atencion"?: NonNullable<Json>,"turnos_mensaje"?: string | null,"umbrales"?: NonNullable<Json>,"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "actualizado_en"?: string,"anuncio_del_dia"?: boolean,"atencion_respuestas"?: Json | null,"atencion_textos"?: Json | null,"banderas"?: NonNullable<Json>,"camas_censables"?: number | null,"lista_en_tele"?: boolean,"membrete"?: NonNullable<Json>,"quirofano"?: NonNullable<Json>,"servicio_id"?: string,"turnos_atencion"?: NonNullable<Json>,"turnos_mensaje"?: string | null,"umbrales"?: NonNullable<Json>,"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "configuracion_servicio_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: true
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "configuracion_servicio_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "configuracion_servicio_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"contrato_claves": {
                  Row: {
                    "activo": boolean,"actualizado_en": string,"actualizado_por": string,"cantidad_maxima": number | null,"clave": string,"contrato_id": string,"creado_en": string,"creado_por": string,"fabricante": string | null,"grupo_id": string,"id": string,"marca": string | null,"orden": number,"pasa_en": string | null,"precio_unitario": number | null,"registro_sanitario": string | null,"servicio_id": string,"unidad_id": string,"version": number,"vigente_desde": string,"vigente_hasta": string
                  }
                  ComputedFields: never
                  Insert: {
                    "activo"?: boolean,"actualizado_en"?: string,"actualizado_por": string,"cantidad_maxima"?: number | null,"clave": string,"contrato_id": string,"creado_en"?: string,"creado_por": string,"fabricante"?: string | null,"grupo_id": string,"id"?: string,"marca"?: string | null,"orden": number,"pasa_en"?: string | null,"precio_unitario"?: number | null,"registro_sanitario"?: string | null,"servicio_id": string,"unidad_id": string,"version"?: number,"vigente_desde": string,"vigente_hasta": string
                  }
                  Update: {
                    "activo"?: boolean,"actualizado_en"?: string,"actualizado_por"?: string,"cantidad_maxima"?: number | null,"clave"?: string,"contrato_id"?: string,"creado_en"?: string,"creado_por"?: string,"fabricante"?: string | null,"grupo_id"?: string,"id"?: string,"marca"?: string | null,"orden"?: number,"pasa_en"?: string | null,"precio_unitario"?: number | null,"registro_sanitario"?: string | null,"servicio_id"?: string,"unidad_id"?: string,"version"?: number,"vigente_desde"?: string,"vigente_hasta"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "contrato_claves_actualizado_por_servicio_id_fkey"
      columns: ["actualizado_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "contrato_claves_clave_fkey"
      columns: ["clave"]
isOneToOne: false
      referencedRelation: "claves_material_nacional"
      referencedColumns: ["clave"]
    },{
      foreignKeyName: "contrato_claves_contrato_id_servicio_id_fkey"
      columns: ["contrato_id","servicio_id"]
isOneToOne: false
      referencedRelation: "contratos_material"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "contrato_claves_creado_por_servicio_id_fkey"
      columns: ["creado_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "contrato_claves_grupo_id_contrato_id_servicio_id_fkey"
      columns: ["grupo_id","contrato_id","servicio_id"]
isOneToOne: false
      referencedRelation: "contrato_grupos"
      referencedColumns: ["id","contrato_id","servicio_id"]
    },{
      foreignKeyName: "contrato_claves_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "contrato_claves_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "contrato_claves_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"contrato_discrepancias": {
                  Row: {
                    "actualizado_en": string,"actualizado_por": string,"clave": string | null,"clave_corregida": string | null,"contrato_id": string,"creado_en": string,"creado_por": string,"decidido_en": string,"decidido_por": string,"decision": string,"descripcion_catalogo": string | null,"descripcion_contrato": string | null,"fila": number | null,"grupo": string | null,"id": string,"importacion_id": string,"nota": string | null,"precio_contrato": number | null,"precio_referencia": number | null,"referencia": string | null,"renglon_id": string | null,"servicio_id": string,"tipo": string,"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"actualizado_por": string,"clave"?: string | null,"clave_corregida"?: string | null,"contrato_id": string,"creado_en"?: string,"creado_por": string,"decidido_en"?: string,"decidido_por": string,"decision": string,"descripcion_catalogo"?: string | null,"descripcion_contrato"?: string | null,"fila"?: number | null,"grupo"?: string | null,"id"?: string,"importacion_id": string,"nota"?: string | null,"precio_contrato"?: number | null,"precio_referencia"?: number | null,"referencia"?: string | null,"renglon_id"?: string | null,"servicio_id": string,"tipo": string,"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "actualizado_en"?: string,"actualizado_por"?: string,"clave"?: string | null,"clave_corregida"?: string | null,"contrato_id"?: string,"creado_en"?: string,"creado_por"?: string,"decidido_en"?: string,"decidido_por"?: string,"decision"?: string,"descripcion_catalogo"?: string | null,"descripcion_contrato"?: string | null,"fila"?: number | null,"grupo"?: string | null,"id"?: string,"importacion_id"?: string,"nota"?: string | null,"precio_contrato"?: number | null,"precio_referencia"?: number | null,"referencia"?: string | null,"renglon_id"?: string | null,"servicio_id"?: string,"tipo"?: string,"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "contrato_discrepancias_actualizado_por_servicio_id_fkey"
      columns: ["actualizado_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "contrato_discrepancias_clave_corregida_fkey"
      columns: ["clave_corregida"]
isOneToOne: false
      referencedRelation: "claves_material_nacional"
      referencedColumns: ["clave"]
    },{
      foreignKeyName: "contrato_discrepancias_contrato_id_servicio_id_fkey"
      columns: ["contrato_id","servicio_id"]
isOneToOne: false
      referencedRelation: "contratos_material"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "contrato_discrepancias_creado_por_servicio_id_fkey"
      columns: ["creado_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "contrato_discrepancias_decidido_por_servicio_id_fkey"
      columns: ["decidido_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "contrato_discrepancias_importacion_id_servicio_id_fkey"
      columns: ["importacion_id","servicio_id"]
isOneToOne: false
      referencedRelation: "importaciones_contrato"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "contrato_discrepancias_renglon_id_servicio_id_fkey"
      columns: ["renglon_id","servicio_id"]
isOneToOne: false
      referencedRelation: "importacion_renglones"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "contrato_discrepancias_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "contrato_discrepancias_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "contrato_discrepancias_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"contrato_extensiones": {
                  Row: {
                    "activo": boolean,"actualizado_en": string,"actualizado_por": string,"contrato_id": string,"creado_en": string,"creado_por": string,"desde": string,"id": string,"monto": number | null,"nota": string | null,"servicio_id": string,"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "activo"?: boolean,"actualizado_en"?: string,"actualizado_por": string,"contrato_id": string,"creado_en"?: string,"creado_por": string,"desde": string,"id"?: string,"monto"?: number | null,"nota"?: string | null,"servicio_id": string,"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "activo"?: boolean,"actualizado_en"?: string,"actualizado_por"?: string,"contrato_id"?: string,"creado_en"?: string,"creado_por"?: string,"desde"?: string,"id"?: string,"monto"?: number | null,"nota"?: string | null,"servicio_id"?: string,"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "contrato_extensiones_actualizado_por_servicio_id_fkey"
      columns: ["actualizado_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "contrato_extensiones_contrato_id_servicio_id_fkey"
      columns: ["contrato_id","servicio_id"]
isOneToOne: false
      referencedRelation: "contratos_material"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "contrato_extensiones_creado_por_servicio_id_fkey"
      columns: ["creado_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "contrato_extensiones_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "contrato_extensiones_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "contrato_extensiones_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"contrato_grupos": {
                  Row: {
                    "activo": boolean,"actualizado_en": string,"actualizado_por": string,"contrato_id": string,"creado_en": string,"creado_por": string,"id": string,"nombre": string,"nombre_comparable": string | null,"orden": number,"pasa_en": string | null,"servicio_id": string,"unidad_id": string,"version": number,"vigente_desde": string,"vigente_hasta": string
                  }
                  ComputedFields: never
                  Insert: {
                    "activo"?: boolean,"actualizado_en"?: string,"actualizado_por": string,"contrato_id": string,"creado_en"?: string,"creado_por": string,"id"?: string,"nombre": string,"nombre_comparable"?: never,"orden": number,"pasa_en"?: string | null,"servicio_id": string,"unidad_id": string,"version"?: number,"vigente_desde": string,"vigente_hasta": string
                  }
                  Update: {
                    "activo"?: boolean,"actualizado_en"?: string,"actualizado_por"?: string,"contrato_id"?: string,"creado_en"?: string,"creado_por"?: string,"id"?: string,"nombre"?: string,"nombre_comparable"?: never,"orden"?: number,"pasa_en"?: string | null,"servicio_id"?: string,"unidad_id"?: string,"version"?: number,"vigente_desde"?: string,"vigente_hasta"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "contrato_grupos_actualizado_por_servicio_id_fkey"
      columns: ["actualizado_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "contrato_grupos_contrato_id_servicio_id_fkey"
      columns: ["contrato_id","servicio_id"]
isOneToOne: false
      referencedRelation: "contratos_material"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "contrato_grupos_creado_por_servicio_id_fkey"
      columns: ["creado_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "contrato_grupos_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "contrato_grupos_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "contrato_grupos_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"contratos_material": {
                  Row: {
                    "activo": boolean,"actualizado_en": string,"actualizado_por": string,"anio": number,"creado_en": string,"creado_por": string,"desactivado_en": string | null,"empresa_id": string,"id": string,"monto_maximo": number | null,"monto_minimo": number | null,"numero": string,"numero_comparable": string | null,"partida": string | null,"servicio_id": string,"unidad_id": string,"version": number,"vigente_desde": string,"vigente_hasta": string
                  }
                  ComputedFields: never
                  Insert: {
                    "activo"?: boolean,"actualizado_en"?: string,"actualizado_por": string,"anio": number,"creado_en"?: string,"creado_por": string,"desactivado_en"?: string | null,"empresa_id": string,"id"?: string,"monto_maximo"?: number | null,"monto_minimo"?: number | null,"numero": string,"numero_comparable"?: never,"partida"?: string | null,"servicio_id": string,"unidad_id": string,"version"?: number,"vigente_desde": string,"vigente_hasta": string
                  }
                  Update: {
                    "activo"?: boolean,"actualizado_en"?: string,"actualizado_por"?: string,"anio"?: number,"creado_en"?: string,"creado_por"?: string,"desactivado_en"?: string | null,"empresa_id"?: string,"id"?: string,"monto_maximo"?: number | null,"monto_minimo"?: number | null,"numero"?: string,"numero_comparable"?: never,"partida"?: string | null,"servicio_id"?: string,"unidad_id"?: string,"version"?: number,"vigente_desde"?: string,"vigente_hasta"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "contratos_material_actualizado_por_servicio_id_fkey"
      columns: ["actualizado_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "contratos_material_creado_por_servicio_id_fkey"
      columns: ["creado_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "contratos_material_empresa_id_servicio_id_fkey"
      columns: ["empresa_id","servicio_id"]
isOneToOne: false
      referencedRelation: "empresas_proveedoras"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "contratos_material_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "contratos_material_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "contratos_material_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"decisiones_r1": {
                  Row: {
                    "actualizado_en": string,"anio": number,"creado_en": string,"decision": string | null,"id": string,"servicio_id": string,"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"anio": number,"creado_en"?: string,"decision"?: string | null,"id"?: string,"servicio_id": string,"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "actualizado_en"?: string,"anio"?: number,"creado_en"?: string,"decision"?: string | null,"id"?: string,"servicio_id"?: string,"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "decisiones_r1_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    }
                  ]
                },"depuraciones_censos": {
                  Row: {
                    "bytes": number,"copias": number,"creado_en": string,"desde": string,"hasta": string,"id": string,"persona_nombre": string,"personal_id": string,"servicio_id": string,"tipo": string,"unidad_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "bytes": number,"copias": number,"creado_en"?: string,"desde": string,"hasta": string,"id"?: string,"persona_nombre": string,"personal_id": string,"servicio_id": string,"tipo": string,"unidad_id": string
                  }
                  Update: {
                    "bytes"?: number,"copias"?: number,"creado_en"?: string,"desde"?: string,"hasta"?: string,"id"?: string,"persona_nombre"?: string,"personal_id"?: string,"servicio_id"?: string,"tipo"?: string,"unidad_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "depuraciones_censos_personal_id_servicio_id_fkey"
      columns: ["personal_id","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "depuraciones_censos_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "depuraciones_censos_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "depuraciones_censos_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"empresas_proveedoras": {
                  Row: {
                    "activo": boolean,"actualizado_en": string,"actualizado_por": string,"contacto": string | null,"correo": string | null,"creado_en": string,"creado_por": string,"id": string,"nombre": string,"nombre_comparable": string | null,"servicio_id": string,"telefono": string | null,"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "activo"?: boolean,"actualizado_en"?: string,"actualizado_por": string,"contacto"?: string | null,"correo"?: string | null,"creado_en"?: string,"creado_por": string,"id"?: string,"nombre": string,"nombre_comparable"?: never,"servicio_id": string,"telefono"?: string | null,"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "activo"?: boolean,"actualizado_en"?: string,"actualizado_por"?: string,"contacto"?: string | null,"correo"?: string | null,"creado_en"?: string,"creado_por"?: string,"id"?: string,"nombre"?: string,"nombre_comparable"?: never,"servicio_id"?: string,"telefono"?: string | null,"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "empresas_proveedoras_actualizado_por_servicio_id_fkey"
      columns: ["actualizado_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "empresas_proveedoras_creado_por_servicio_id_fkey"
      columns: ["creado_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "empresas_proveedoras_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "empresas_proveedoras_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "empresas_proveedoras_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"entrega_vigilar": {
                  Row: {
                    "actualizado_en": string,"creado_en": string,"escrito_por": string,"estancia_id": string,"etiquetas": (string)[],"id": string,"relevo": string,"servicio_id": string,"texto": string | null,"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"creado_en"?: string,"escrito_por": string,"estancia_id": string,"etiquetas"?: (string)[],"id"?: string,"relevo": string,"servicio_id": string,"texto"?: string | null,"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "actualizado_en"?: string,"creado_en"?: string,"escrito_por"?: string,"estancia_id"?: string,"etiquetas"?: (string)[],"id"?: string,"relevo"?: string,"servicio_id"?: string,"texto"?: string | null,"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "entrega_vigilar_escrito_por_servicio_id_fkey"
      columns: ["escrito_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "entrega_vigilar_estancia_id_servicio_id_fkey"
      columns: ["estancia_id","servicio_id"]
isOneToOne: false
      referencedRelation: "estancias"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "entrega_vigilar_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "entrega_vigilar_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "entrega_vigilar_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"entregas_guardia": {
                  Row: {
                    "cerro_quien_recibe": boolean,"cierre": string,"cierre_fuera_del_relevo": boolean | null,"clave_idempotencia": string,"entrega_por": string | null,"entrega_sesion": string | null,"entregada_en": string,"guardia_desde": string,"guardia_entrega_id": string | null,"guardia_recibe_id": string | null,"id": string,"pacientes": number,"pendientes_dejados": NonNullable<Json>,"recibe_id": string | null,"relevo": string | null,"secciones": NonNullable<Json>,"secuencia": number,"servicio_id": string,"tarde": boolean,"unidad_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "cerro_quien_recibe"?: boolean,"cierre"?: string,"cierre_fuera_del_relevo"?: boolean | null,"clave_idempotencia": string,"entrega_por"?: string | null,"entrega_sesion"?: string | null,"entregada_en"?: string,"guardia_desde": string,"guardia_entrega_id"?: string | null,"guardia_recibe_id"?: string | null,"id"?: string,"pacientes": number,"pendientes_dejados"?: NonNullable<Json>,"recibe_id"?: string | null,"relevo"?: string | null,"secciones"?: NonNullable<Json>,"secuencia"?: never,"servicio_id": string,"tarde"?: boolean,"unidad_id": string
                  }
                  Update: {
                    "cerro_quien_recibe"?: boolean,"cierre"?: string,"cierre_fuera_del_relevo"?: boolean | null,"clave_idempotencia"?: string,"entrega_por"?: string | null,"entrega_sesion"?: string | null,"entregada_en"?: string,"guardia_desde"?: string,"guardia_entrega_id"?: string | null,"guardia_recibe_id"?: string | null,"id"?: string,"pacientes"?: number,"pendientes_dejados"?: NonNullable<Json>,"recibe_id"?: string | null,"relevo"?: string | null,"secciones"?: NonNullable<Json>,"secuencia"?: never,"servicio_id"?: string,"tarde"?: boolean,"unidad_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "entregas_guardia_guardia_entrega"
      columns: ["guardia_entrega_id","servicio_id"]
isOneToOne: false
      referencedRelation: "guardias"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "entregas_guardia_guardia_recibe"
      columns: ["guardia_recibe_id","servicio_id"]
isOneToOne: false
      referencedRelation: "guardias"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "entregas_guardia_recibe_id_servicio_id_fkey"
      columns: ["recibe_id","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "entregas_guardia_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "entregas_guardia_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "entregas_guardia_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"entregas_pedidas": {
                  Row: {
                    "clave_idempotencia": string,"creado_en": string,"id": string,"nota": string,"pedida_en": string,"pedida_por": string,"relevo": string,"servicio_id": string,"unidad_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "clave_idempotencia": string,"creado_en"?: string,"id"?: string,"nota": string,"pedida_en"?: string,"pedida_por": string,"relevo": string,"servicio_id": string,"unidad_id": string
                  }
                  Update: {
                    "clave_idempotencia"?: string,"creado_en"?: string,"id"?: string,"nota"?: string,"pedida_en"?: string,"pedida_por"?: string,"relevo"?: string,"servicio_id"?: string,"unidad_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "entregas_pedidas_pedida_por_servicio_id_fkey"
      columns: ["pedida_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "entregas_pedidas_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "entregas_pedidas_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "entregas_pedidas_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"envios_codigo": {
                  Row: {
                    "actualizado_en": string,"canal": string,"codigo_id": string,"creado_en": string,"estado": string,"id": string,"pedido_por": string,"personal_id": string,"proveedor_id": string | null,"servicio_id": string,"telefono_final": string | null,"tipo_codigo": string,"unidad_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"canal": string,"codigo_id": string,"creado_en"?: string,"estado": string,"id"?: string,"pedido_por": string,"personal_id": string,"proveedor_id"?: string | null,"servicio_id": string,"telefono_final"?: string | null,"tipo_codigo": string,"unidad_id": string
                  }
                  Update: {
                    "actualizado_en"?: string,"canal"?: string,"codigo_id"?: string,"creado_en"?: string,"estado"?: string,"id"?: string,"pedido_por"?: string,"personal_id"?: string,"proveedor_id"?: string | null,"servicio_id"?: string,"telefono_final"?: string | null,"tipo_codigo"?: string,"unidad_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "envios_codigo_pedido_por_unidad_id_fkey"
      columns: ["pedido_por","unidad_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "envios_codigo_personal_id_servicio_id_fkey"
      columns: ["personal_id","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "envios_codigo_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "envios_codigo_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"esperas_de_cama": {
                  Row: {
                    "actualizado_en": string,"actualizado_por": string | null,"cama": string | null,"cerrada_por": string | null,"cierre": string | null,"cierre_registrado_en": string | null,"continua_de": string | null,"creado_en": string,"creado_por": string | null,"desde": string,"detalle": string | null,"estancia_id": string,"hasta": string | null,"id": string,"llegada_aproximada": boolean,"lugar": string,"origen": string,"secuencia": number,"servicio_id": string,"unidad_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"actualizado_por"?: string | null,"cama"?: string | null,"cerrada_por"?: string | null,"cierre"?: string | null,"cierre_registrado_en"?: string | null,"continua_de"?: string | null,"creado_en"?: string,"creado_por"?: string | null,"desde": string,"detalle"?: string | null,"estancia_id": string,"hasta"?: string | null,"id"?: string,"llegada_aproximada"?: boolean,"lugar"?: string,"origen": string,"secuencia"?: never,"servicio_id": string,"unidad_id": string
                  }
                  Update: {
                    "actualizado_en"?: string,"actualizado_por"?: string | null,"cama"?: string | null,"cerrada_por"?: string | null,"cierre"?: string | null,"cierre_registrado_en"?: string | null,"continua_de"?: string | null,"creado_en"?: string,"creado_por"?: string | null,"desde"?: string,"detalle"?: string | null,"estancia_id"?: string,"hasta"?: string | null,"id"?: string,"llegada_aproximada"?: boolean,"lugar"?: string,"origen"?: string,"secuencia"?: never,"servicio_id"?: string,"unidad_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "esperas_de_cama_actualizado_por_servicio_id_fkey"
      columns: ["actualizado_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "esperas_de_cama_cerrada_por_servicio_id_fkey"
      columns: ["cerrada_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "esperas_de_cama_continua_de"
      columns: ["continua_de","servicio_id"]
isOneToOne: false
      referencedRelation: "esperas_de_cama"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "esperas_de_cama_creado_por_servicio_id_fkey"
      columns: ["creado_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "esperas_de_cama_estancia_id_servicio_id_fkey"
      columns: ["estancia_id","servicio_id"]
isOneToOne: false
      referencedRelation: "estancias"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "esperas_de_cama_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "esperas_de_cama_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "esperas_de_cama_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"estancia_egresos_deshechos": {
                  Row: {
                    "deshecho_en": string,"despues_del_corte": boolean,"egreso_capturado_en": string | null,"egreso_clave": string | null,"egreso_destino": string | null,"egreso_en": string,"egreso_medio": Database["public"]['Enums']["medio_egreso"] | null,"egreso_registrado_por": string | null,"egreso_tipo": Database["public"]['Enums']["tipo_egreso"],"estancia_id": string,"id": string,"motivo": string | null,"personal_declarado_id": string | null,"servicio_id": string,"sesion_id": string | null,"unidad_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "deshecho_en"?: string,"despues_del_corte": boolean,"egreso_capturado_en"?: string | null,"egreso_clave"?: string | null,"egreso_destino"?: string | null,"egreso_en": string,"egreso_medio"?: Database["public"]['Enums']["medio_egreso"] | null,"egreso_registrado_por"?: string | null,"egreso_tipo": Database["public"]['Enums']["tipo_egreso"],"estancia_id": string,"id"?: string,"motivo"?: string | null,"personal_declarado_id"?: string | null,"servicio_id": string,"sesion_id"?: string | null,"unidad_id": string
                  }
                  Update: {
                    "deshecho_en"?: string,"despues_del_corte"?: boolean,"egreso_capturado_en"?: string | null,"egreso_clave"?: string | null,"egreso_destino"?: string | null,"egreso_en"?: string,"egreso_medio"?: Database["public"]['Enums']["medio_egreso"] | null,"egreso_registrado_por"?: string | null,"egreso_tipo"?: Database["public"]['Enums']["tipo_egreso"],"estancia_id"?: string,"id"?: string,"motivo"?: string | null,"personal_declarado_id"?: string | null,"servicio_id"?: string,"sesion_id"?: string | null,"unidad_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "estancia_egresos_deshechos_egreso_registrado_por_servicio__fkey"
      columns: ["egreso_registrado_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "estancia_egresos_deshechos_estancia_id_fkey"
      columns: ["estancia_id","servicio_id"]
isOneToOne: false
      referencedRelation: "estancias"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "estancia_egresos_deshechos_personal_declarado_id_fkey"
      columns: ["personal_declarado_id","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "estancia_egresos_deshechos_servicio_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "estancia_egresos_deshechos_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"estancia_esperada": {
                  Row: {
                    "actualizado_en": string,"cie10_prefijo": string,"creado_en": string,"dias": number,"id": string,"servicio_id": string,"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"cie10_prefijo": string,"creado_en"?: string,"dias": number,"id"?: string,"servicio_id": string,"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "actualizado_en"?: string,"cie10_prefijo"?: string,"creado_en"?: string,"dias"?: number,"id"?: string,"servicio_id"?: string,"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "estancia_esperada_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "estancia_esperada_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "estancia_esperada_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"estancia_estados": {
                  Row: {
                    "ambulancia_pedida_en": string | null,"ambulancia_pedida_por": string | null,"desde": string,"egreso_previsto": Json | null,"estado": Database["public"]['Enums']["estado_estancia"],"estancia_id": string,"hasta": string | null,"id": string,"manual": boolean,"marcado_en": string | null,"marcado_por": string | null,"motivo": string | null,"secuencia": number,"servicio_id": string,"unidad_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "ambulancia_pedida_en"?: string | null,"ambulancia_pedida_por"?: string | null,"desde": string,"egreso_previsto"?: Json | null,"estado": Database["public"]['Enums']["estado_estancia"],"estancia_id": string,"hasta"?: string | null,"id"?: string,"manual": boolean,"marcado_en"?: string | null,"marcado_por"?: string | null,"motivo"?: string | null,"secuencia"?: never,"servicio_id": string,"unidad_id": string
                  }
                  Update: {
                    "ambulancia_pedida_en"?: string | null,"ambulancia_pedida_por"?: string | null,"desde"?: string,"egreso_previsto"?: Json | null,"estado"?: Database["public"]['Enums']["estado_estancia"],"estancia_id"?: string,"hasta"?: string | null,"id"?: string,"manual"?: boolean,"marcado_en"?: string | null,"marcado_por"?: string | null,"motivo"?: string | null,"secuencia"?: never,"servicio_id"?: string,"unidad_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "estancia_estados_ambulancia_pedida_por_fk"
      columns: ["ambulancia_pedida_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "estancia_estados_estancia_id_fkey"
      columns: ["estancia_id","servicio_id"]
isOneToOne: false
      referencedRelation: "estancias"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "estancia_estados_marcado_por_fk"
      columns: ["marcado_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "estancia_estados_servicio_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "estancia_estados_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"estancias": {
                  Row: {
                    "actualizado_en": string,"anticoagulante": boolean,"anticoagulante_detalle": string | null,"cama": string | null,"cama_ajena": boolean,"clave_idempotencia": string,"comorbilidad_otra": string | null,"comorbilidades": (string)[],"creado_en": string,"diagnostico_cie10": string | null,"diagnostico_texto": string | null,"edad_al_ingreso": number,"egreso_cama_destino": string | null,"egreso_capturado_en": string | null,"egreso_clave": string | null,"egreso_destino": string | null,"egreso_en": string | null,"egreso_medio": Database["public"]['Enums']["medio_egreso"] | null,"egreso_registrado_despues": boolean | null,"egreso_registrado_por": string | null,"egreso_tipo": Database["public"]['Enums']["tipo_egreso"] | null,"envio_tercer_nivel": boolean,"envio_tercer_nivel_destino": string | null,"envio_tercer_nivel_en": string | null,"envio_tercer_nivel_folio": string | null,"estado": Database["public"]['Enums']["estado_estancia"],"estado_desde": string,"estado_manual": boolean,"estado_motivo": string | null,"estudios_imagen": (string)[],"grave": boolean,"grave_desde": string | null,"grave_motivo": string | null,"hb_ultima": number | null,"hb_ultima_en": string | null,"id": string,"impedimentos": (string)[],"ingresado_por": string | null,"ingresado_sesion": string | null,"ingreso_de_cirugia_id": string | null,"ingreso_en": string,"invalidada_en": string | null,"invalidada_motivo": string | null,"invalidada_por": string | null,"invalidada_tipo": Database["public"]['Enums']["invalidacion_estancia"] | null,"lado": Database["public"]['Enums']["lado_diagnostico"] | null,"manejo_inicial": string | null,"medico_tratante_id": string | null,"paciente_id": string,"prealta_hasta": string | null,"reingreso_de_id": string | null,"reingreso_dias": number | null,"requiere_material": boolean | null,"requiere_material_en": string | null,"requiere_material_por": string | null,"requiere_protocolo": boolean,"rol_consumido_orden": number | null,"rol_previo_orden": number | null,"rol_previo_personal_id": string | null,"servicio_id": string,"suplente_cirujano_id": string | null,"suplente_de_id": string | null,"tratamiento_requerido": string | null,"tratante_temporal": boolean,"unidad_id": string,"version": number,"via_ingreso": Database["public"]['Enums']["via_ingreso"],"via_ingreso_detalle": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"anticoagulante"?: boolean,"anticoagulante_detalle"?: string | null,"cama"?: string | null,"cama_ajena"?: boolean,"clave_idempotencia": string,"comorbilidad_otra"?: string | null,"comorbilidades"?: (string)[],"creado_en"?: string,"diagnostico_cie10"?: string | null,"diagnostico_texto"?: string | null,"edad_al_ingreso": number,"egreso_cama_destino"?: string | null,"egreso_capturado_en"?: string | null,"egreso_clave"?: string | null,"egreso_destino"?: string | null,"egreso_en"?: string | null,"egreso_medio"?: Database["public"]['Enums']["medio_egreso"] | null,"egreso_registrado_despues"?: never,"egreso_registrado_por"?: string | null,"egreso_tipo"?: Database["public"]['Enums']["tipo_egreso"] | null,"envio_tercer_nivel"?: boolean,"envio_tercer_nivel_destino"?: string | null,"envio_tercer_nivel_en"?: string | null,"envio_tercer_nivel_folio"?: string | null,"estado"?: Database["public"]['Enums']["estado_estancia"],"estado_desde"?: string,"estado_manual"?: boolean,"estado_motivo"?: string | null,"estudios_imagen"?: (string)[],"grave"?: boolean,"grave_desde"?: string | null,"grave_motivo"?: string | null,"hb_ultima"?: number | null,"hb_ultima_en"?: string | null,"id"?: string,"impedimentos"?: (string)[],"ingresado_por"?: string | null,"ingresado_sesion"?: string | null,"ingreso_de_cirugia_id"?: string | null,"ingreso_en"?: string,"invalidada_en"?: string | null,"invalidada_motivo"?: string | null,"invalidada_por"?: string | null,"invalidada_tipo"?: Database["public"]['Enums']["invalidacion_estancia"] | null,"lado"?: Database["public"]['Enums']["lado_diagnostico"] | null,"manejo_inicial"?: string | null,"medico_tratante_id"?: string | null,"paciente_id": string,"prealta_hasta"?: string | null,"reingreso_de_id"?: string | null,"reingreso_dias"?: number | null,"requiere_material"?: boolean | null,"requiere_material_en"?: string | null,"requiere_material_por"?: string | null,"requiere_protocolo"?: boolean,"rol_consumido_orden"?: number | null,"rol_previo_orden"?: number | null,"rol_previo_personal_id"?: string | null,"servicio_id": string,"suplente_cirujano_id"?: string | null,"suplente_de_id"?: string | null,"tratamiento_requerido"?: string | null,"tratante_temporal"?: boolean,"unidad_id": string,"version"?: number,"via_ingreso": Database["public"]['Enums']["via_ingreso"],"via_ingreso_detalle"?: string | null
                  }
                  Update: {
                    "actualizado_en"?: string,"anticoagulante"?: boolean,"anticoagulante_detalle"?: string | null,"cama"?: string | null,"cama_ajena"?: boolean,"clave_idempotencia"?: string,"comorbilidad_otra"?: string | null,"comorbilidades"?: (string)[],"creado_en"?: string,"diagnostico_cie10"?: string | null,"diagnostico_texto"?: string | null,"edad_al_ingreso"?: number,"egreso_cama_destino"?: string | null,"egreso_capturado_en"?: string | null,"egreso_clave"?: string | null,"egreso_destino"?: string | null,"egreso_en"?: string | null,"egreso_medio"?: Database["public"]['Enums']["medio_egreso"] | null,"egreso_registrado_despues"?: never,"egreso_registrado_por"?: string | null,"egreso_tipo"?: Database["public"]['Enums']["tipo_egreso"] | null,"envio_tercer_nivel"?: boolean,"envio_tercer_nivel_destino"?: string | null,"envio_tercer_nivel_en"?: string | null,"envio_tercer_nivel_folio"?: string | null,"estado"?: Database["public"]['Enums']["estado_estancia"],"estado_desde"?: string,"estado_manual"?: boolean,"estado_motivo"?: string | null,"estudios_imagen"?: (string)[],"grave"?: boolean,"grave_desde"?: string | null,"grave_motivo"?: string | null,"hb_ultima"?: number | null,"hb_ultima_en"?: string | null,"id"?: string,"impedimentos"?: (string)[],"ingresado_por"?: string | null,"ingresado_sesion"?: string | null,"ingreso_de_cirugia_id"?: string | null,"ingreso_en"?: string,"invalidada_en"?: string | null,"invalidada_motivo"?: string | null,"invalidada_por"?: string | null,"invalidada_tipo"?: Database["public"]['Enums']["invalidacion_estancia"] | null,"lado"?: Database["public"]['Enums']["lado_diagnostico"] | null,"manejo_inicial"?: string | null,"medico_tratante_id"?: string | null,"paciente_id"?: string,"prealta_hasta"?: string | null,"reingreso_de_id"?: string | null,"reingreso_dias"?: number | null,"requiere_material"?: boolean | null,"requiere_material_en"?: string | null,"requiere_material_por"?: string | null,"requiere_protocolo"?: boolean,"rol_consumido_orden"?: number | null,"rol_previo_orden"?: number | null,"rol_previo_personal_id"?: string | null,"servicio_id"?: string,"suplente_cirujano_id"?: string | null,"suplente_de_id"?: string | null,"tratamiento_requerido"?: string | null,"tratante_temporal"?: boolean,"unidad_id"?: string,"version"?: number,"via_ingreso"?: Database["public"]['Enums']["via_ingreso"],"via_ingreso_detalle"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "estancias_diagnostico_cie10_fkey"
      columns: ["diagnostico_cie10"]
isOneToOne: false
      referencedRelation: "cat_diagnosticos"
      referencedColumns: ["cie10"]
    },{
      foreignKeyName: "estancias_egreso_registrado_por_fk"
      columns: ["egreso_registrado_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "estancias_ingresado_por_fk"
      columns: ["ingresado_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "estancias_ingreso_de_cirugia_paciente"
      columns: ["ingreso_de_cirugia_id","paciente_id","servicio_id"]
isOneToOne: false
      referencedRelation: "cirugias"
      referencedColumns: ["id","paciente_id","servicio_id"]
    },{
      foreignKeyName: "estancias_ingreso_de_cirugia_servicio"
      columns: ["ingreso_de_cirugia_id","servicio_id"]
isOneToOne: false
      referencedRelation: "cirugias"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "estancias_invalidada_por_fk"
      columns: ["invalidada_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "estancias_medico_tratante_fk"
      columns: ["medico_tratante_id","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "estancias_paciente_id_unidad_id_fkey"
      columns: ["paciente_id","unidad_id"]
isOneToOne: false
      referencedRelation: "pacientes"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "estancias_reingreso_de_id_paciente_id_fkey"
      columns: ["reingreso_de_id","paciente_id","servicio_id"]
isOneToOne: false
      referencedRelation: "estancias"
      referencedColumns: ["id","paciente_id","servicio_id"]
    },{
      foreignKeyName: "estancias_requiere_material_por"
      columns: ["requiere_material_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "estancias_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "estancias_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "estancias_suplente_cirujano_fk"
      columns: ["suplente_cirujano_id","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "estancias_suplente_de_fk"
      columns: ["suplente_de_id","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "estancias_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"eventos_acceso": {
                  Row: {
                    "auth_user_id": string | null,"detalle": string | null,"id": number,"ocurrido_en": string,"personal_id": string | null,"servicio_id": string,"sesion_id": string | null,"tipo": string,"unidad_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "auth_user_id"?: string | null,"detalle"?: string | null,"id"?: never,"ocurrido_en"?: string,"personal_id"?: string | null,"servicio_id": string,"sesion_id"?: string | null,"tipo": string,"unidad_id": string
                  }
                  Update: {
                    "auth_user_id"?: string | null,"detalle"?: string | null,"id"?: never,"ocurrido_en"?: string,"personal_id"?: string | null,"servicio_id"?: string,"sesion_id"?: string | null,"tipo"?: string,"unidad_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "eventos_acceso_personal_id_unidad_id_fkey"
      columns: ["personal_id","unidad_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "eventos_acceso_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "eventos_acceso_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "eventos_acceso_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"eventos_servicio": {
                  Row: {
                    "actualizado_en": string,"anulado_en": string | null,"creado_en": string,"dia": string,"duracion": number,"hora": string,"id": string,"nombre": string | null,"semanal": boolean,"servicio_id": string,"sin_dias": (string)[],"tipo": string,"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"anulado_en"?: string | null,"creado_en"?: string,"dia": string,"duracion"?: number,"hora": string,"id"?: string,"nombre"?: string | null,"semanal"?: boolean,"servicio_id": string,"sin_dias"?: (string)[],"tipo": string,"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "actualizado_en"?: string,"anulado_en"?: string | null,"creado_en"?: string,"dia"?: string,"duracion"?: number,"hora"?: string,"id"?: string,"nombre"?: string | null,"semanal"?: boolean,"servicio_id"?: string,"sin_dias"?: (string)[],"tipo"?: string,"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "eventos_servicio_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    }
                  ]
                },"exportaciones_censos": {
                  Row: {
                    "copias": number,"creado_en": string,"cubre_hasta": string,"desde": string,"hasta": string,"id": string,"personal_id": string,"servicio_id": string,"tipo": string,"unidad_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "copias": number,"creado_en"?: string,"cubre_hasta": string,"desde": string,"hasta": string,"id"?: string,"personal_id": string,"servicio_id": string,"tipo": string,"unidad_id": string
                  }
                  Update: {
                    "copias"?: number,"creado_en"?: string,"cubre_hasta"?: string,"desde"?: string,"hasta"?: string,"id"?: string,"personal_id"?: string,"servicio_id"?: string,"tipo"?: string,"unidad_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "exportaciones_censos_personal_id_servicio_id_fkey"
      columns: ["personal_id","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "exportaciones_censos_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "exportaciones_censos_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "exportaciones_censos_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"fechas_sin_vacaciones": {
                  Row: {
                    "actualizado_en": string,"anulado_en": string | null,"creado_en": string,"desde": string,"hasta": string,"id": string,"motivo": string | null,"servicio_id": string,"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"anulado_en"?: string | null,"creado_en"?: string,"desde": string,"hasta": string,"id"?: string,"motivo"?: string | null,"servicio_id": string,"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "actualizado_en"?: string,"anulado_en"?: string | null,"creado_en"?: string,"desde"?: string,"hasta"?: string,"id"?: string,"motivo"?: string | null,"servicio_id"?: string,"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "fechas_sin_vacaciones_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    }
                  ]
                },"festivos": {
                  Row: {
                    "actualizado_en": string,"anulado_en": string | null,"cambio": string,"creado_en": string,"de_fabrica": boolean,"fecha": string,"id": string,"nombre": string,"servicio_id": string,"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"anulado_en"?: string | null,"cambio": string,"creado_en"?: string,"de_fabrica"?: boolean,"fecha": string,"id"?: string,"nombre": string,"servicio_id": string,"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "actualizado_en"?: string,"anulado_en"?: string | null,"cambio"?: string,"creado_en"?: string,"de_fabrica"?: boolean,"fecha"?: string,"id"?: string,"nombre"?: string,"servicio_id"?: string,"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "festivos_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "festivos_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "festivos_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"formatos_emitidos": {
                  Row: {
                    "autoriza": Json | null,"clave_idempotencia": string,"contenido": NonNullable<Json>,"emitido_en": string,"emitido_por": string,"estancia_id": string,"firma": Json | null,"folio": number,"formato": string,"id": string,"pendiente_id": string | null,"reimpresion_de": string | null,"servicio_id": string,"unidad_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "autoriza"?: Json | null,"clave_idempotencia": string,"contenido": NonNullable<Json>,"emitido_en"?: string,"emitido_por": string,"estancia_id": string,"firma"?: Json | null,"folio": number,"formato": string,"id"?: string,"pendiente_id"?: string | null,"reimpresion_de"?: string | null,"servicio_id": string,"unidad_id": string
                  }
                  Update: {
                    "autoriza"?: Json | null,"clave_idempotencia"?: string,"contenido"?: NonNullable<Json>,"emitido_en"?: string,"emitido_por"?: string,"estancia_id"?: string,"firma"?: Json | null,"folio"?: number,"formato"?: string,"id"?: string,"pendiente_id"?: string | null,"reimpresion_de"?: string | null,"servicio_id"?: string,"unidad_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "formatos_emitidos_emitido_por_servicio_id_fkey"
      columns: ["emitido_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "formatos_emitidos_estancia_id_servicio_id_fkey"
      columns: ["estancia_id","servicio_id"]
isOneToOne: false
      referencedRelation: "estancias"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "formatos_emitidos_pendiente_id_servicio_id_fkey"
      columns: ["pendiente_id","servicio_id"]
isOneToOne: false
      referencedRelation: "pendientes"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "formatos_emitidos_reimpresion_de_servicio_id_fkey"
      columns: ["reimpresion_de","servicio_id"]
isOneToOne: false
      referencedRelation: "formatos_emitidos"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "formatos_emitidos_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "formatos_emitidos_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "formatos_emitidos_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"fotos_ocupacion": {
                  Row: {
                    "a_cargo_de_otro": number,"a_cargo_de_otro_conserva_cama": number,"actualizado_en": string,"aproximado": (string)[],"camas_censables": number | null,"camas_fuente": string | null,"camas_propias_ocupadas": number,"carga_real": number,"dias_paciente": number,"egresos": number,"egresos_alta": number,"egresos_alta_voluntaria": number,"egresos_defuncion": number,"egresos_mismo_dia": number,"egresos_mismo_dia_cama_propia": number,"egresos_traslado": number,"en_cama_propia": number,"en_curso": boolean,"esperando_cama": number,"esperando_otro_lugar": number,"esperando_recuperacion": number,"fecha": string,"fuera_cama_guardada": number,"fuera_cama_liberada": number,"fuera_de_catalogo": number,"id": string,"ingresos": number,"medida_en": string,"origen": string,"pacientes": number,"prestadas": number,"servicio_id": string,"tomada_en": string,"unidad_id": string,"zona_horaria": string
                  }
                  ComputedFields: never
                  Insert: {
                    "a_cargo_de_otro": number,"a_cargo_de_otro_conserva_cama": number,"actualizado_en"?: string,"aproximado"?: (string)[],"camas_censables"?: number | null,"camas_fuente"?: string | null,"camas_propias_ocupadas": number,"carga_real": number,"dias_paciente": number,"egresos": number,"egresos_alta": number,"egresos_alta_voluntaria": number,"egresos_defuncion": number,"egresos_mismo_dia": number,"egresos_mismo_dia_cama_propia": number,"egresos_traslado": number,"en_cama_propia": number,"en_curso": boolean,"esperando_cama": number,"esperando_otro_lugar"?: number,"esperando_recuperacion"?: number,"fecha": string,"fuera_cama_guardada": number,"fuera_cama_liberada": number,"fuera_de_catalogo": number,"id"?: string,"ingresos": number,"medida_en": string,"origen": string,"pacientes": number,"prestadas": number,"servicio_id": string,"tomada_en"?: string,"unidad_id": string,"zona_horaria": string
                  }
                  Update: {
                    "a_cargo_de_otro"?: number,"a_cargo_de_otro_conserva_cama"?: number,"actualizado_en"?: string,"aproximado"?: (string)[],"camas_censables"?: number | null,"camas_fuente"?: string | null,"camas_propias_ocupadas"?: number,"carga_real"?: number,"dias_paciente"?: number,"egresos"?: number,"egresos_alta"?: number,"egresos_alta_voluntaria"?: number,"egresos_defuncion"?: number,"egresos_mismo_dia"?: number,"egresos_mismo_dia_cama_propia"?: number,"egresos_traslado"?: number,"en_cama_propia"?: number,"en_curso"?: boolean,"esperando_cama"?: number,"esperando_otro_lugar"?: number,"esperando_recuperacion"?: number,"fecha"?: string,"fuera_cama_guardada"?: number,"fuera_cama_liberada"?: number,"fuera_de_catalogo"?: number,"id"?: string,"ingresos"?: number,"medida_en"?: string,"origen"?: string,"pacientes"?: number,"prestadas"?: number,"servicio_id"?: string,"tomada_en"?: string,"unidad_id"?: string,"zona_horaria"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "fotos_ocupacion_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "fotos_ocupacion_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "fotos_ocupacion_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"fotos_perfil": {
                  Row: {
                    "bytes": number | null,"confirmada_en": string | null,"creado_en": string,"creado_por_sesion": string,"id": string,"motivo_retiro": string | null,"personal_id": string,"retirada_en": string | null,"retirada_por": string | null,"ruta": string,"servicio_id": string,"unidad_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "bytes"?: number | null,"confirmada_en"?: string | null,"creado_en"?: string,"creado_por_sesion": string,"id"?: string,"motivo_retiro"?: string | null,"personal_id": string,"retirada_en"?: string | null,"retirada_por"?: string | null,"ruta": string,"servicio_id": string,"unidad_id": string
                  }
                  Update: {
                    "bytes"?: number | null,"confirmada_en"?: string | null,"creado_en"?: string,"creado_por_sesion"?: string,"id"?: string,"motivo_retiro"?: string | null,"personal_id"?: string,"retirada_en"?: string | null,"retirada_por"?: string | null,"ruta"?: string,"servicio_id"?: string,"unidad_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "fotos_perfil_personal_id_servicio_id_fkey"
      columns: ["personal_id","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "fotos_perfil_retirada_por_servicio_id_fkey"
      columns: ["retirada_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "fotos_perfil_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "fotos_perfil_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "fotos_perfil_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"guardia_asignaciones": {
                  Row: {
                    "actualizado_en": string,"anulado_en": string | null,"creado_en": string,"desde": string,"guardia_id": string,"hasta": string | null,"id": string,"residente_id": string,"servicio_id": string,"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"anulado_en"?: string | null,"creado_en"?: string,"desde": string,"guardia_id": string,"hasta"?: string | null,"id"?: string,"residente_id": string,"servicio_id": string,"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "actualizado_en"?: string,"anulado_en"?: string | null,"creado_en"?: string,"desde"?: string,"guardia_id"?: string,"hasta"?: string | null,"id"?: string,"residente_id"?: string,"servicio_id"?: string,"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "guardia_asignaciones_guardia"
      columns: ["guardia_id","servicio_id"]
isOneToOne: false
      referencedRelation: "guardias"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "guardia_asignaciones_residente"
      columns: ["residente_id","servicio_id"]
isOneToOne: false
      referencedRelation: "residentes"
      referencedColumns: ["personal_id","servicio_id"]
    },{
      foreignKeyName: "guardia_asignaciones_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "guardia_asignaciones_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "guardia_asignaciones_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"guardia_rotaciones": {
                  Row: {
                    "actualizado_en": string,"ancla": string | null,"anulado_en": string | null,"creado_en": string,"desde": string,"id": string,"orden": (string)[],"servicio_id": string,"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"ancla"?: string | null,"anulado_en"?: string | null,"creado_en"?: string,"desde": string,"id"?: string,"orden": (string)[],"servicio_id": string,"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "actualizado_en"?: string,"ancla"?: string | null,"anulado_en"?: string | null,"creado_en"?: string,"desde"?: string,"id"?: string,"orden"?: (string)[],"servicio_id"?: string,"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "guardia_rotaciones_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "guardia_rotaciones_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "guardia_rotaciones_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"guardias": {
                  Row: {
                    "activa": boolean,"actualizado_en": string,"creado_en": string,"id": string,"nombre": string,"salio_de": (string)[] | null,"servicio_id": string,"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "activa"?: boolean,"actualizado_en"?: string,"creado_en"?: string,"id"?: string,"nombre": string,"salio_de"?: (string)[] | null,"servicio_id": string,"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "activa"?: boolean,"actualizado_en"?: string,"creado_en"?: string,"id"?: string,"nombre"?: string,"salio_de"?: (string)[] | null,"servicio_id"?: string,"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "guardias_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "guardias_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "guardias_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"importacion_renglones": {
                  Row: {
                    "actualizado_en": string,"actualizado_por": string,"cantidad_maxima": number | null,"clave": string | null,"clave_aplicada": string | null,"clave_excel": string,"contrato_clave_id": string | null,"cotejo": string,"creado_en": string,"creado_por": string,"descripcion": string | null,"fabricante": string | null,"fila": number,"grupo": string,"id": string,"importacion_id": string,"marca": string | null,"precio": number | null,"region": string | null,"registro_sanitario": string | null,"resultado": string,"servicio_id": string,"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"actualizado_por": string,"cantidad_maxima"?: number | null,"clave"?: string | null,"clave_aplicada"?: string | null,"clave_excel": string,"contrato_clave_id"?: string | null,"cotejo": string,"creado_en"?: string,"creado_por": string,"descripcion"?: string | null,"fabricante"?: string | null,"fila": number,"grupo": string,"id"?: string,"importacion_id": string,"marca"?: string | null,"precio"?: number | null,"region"?: string | null,"registro_sanitario"?: string | null,"resultado": string,"servicio_id": string,"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "actualizado_en"?: string,"actualizado_por"?: string,"cantidad_maxima"?: number | null,"clave"?: string | null,"clave_aplicada"?: string | null,"clave_excel"?: string,"contrato_clave_id"?: string | null,"cotejo"?: string,"creado_en"?: string,"creado_por"?: string,"descripcion"?: string | null,"fabricante"?: string | null,"fila"?: number,"grupo"?: string,"id"?: string,"importacion_id"?: string,"marca"?: string | null,"precio"?: number | null,"region"?: string | null,"registro_sanitario"?: string | null,"resultado"?: string,"servicio_id"?: string,"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "importacion_renglones_actualizado_por_servicio_id_fkey"
      columns: ["actualizado_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "importacion_renglones_clave_aplicada_fkey"
      columns: ["clave_aplicada"]
isOneToOne: false
      referencedRelation: "claves_material_nacional"
      referencedColumns: ["clave"]
    },{
      foreignKeyName: "importacion_renglones_contrato_clave_id_servicio_id_fkey"
      columns: ["contrato_clave_id","servicio_id"]
isOneToOne: false
      referencedRelation: "contrato_claves"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "importacion_renglones_creado_por_servicio_id_fkey"
      columns: ["creado_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "importacion_renglones_importacion_id_servicio_id_fkey"
      columns: ["importacion_id","servicio_id"]
isOneToOne: false
      referencedRelation: "importaciones_contrato"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "importacion_renglones_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "importacion_renglones_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "importacion_renglones_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"importaciones_contrato": {
                  Row: {
                    "acomodo": NonNullable<Json>,"actualizado_en": string,"actualizado_por": string,"antes": NonNullable<Json>,"archivo": string,"claves": number,"contrato_id": string,"creado_en": string,"creado_por": string,"deshecha_en": string | null,"deshecha_por": string | null,"despues": NonNullable<Json>,"discrepancias": number,"empresa_id": string,"estado": string,"fila_encabezado": number,"fuera": number,"grupos": number,"hoja": string,"id": string,"idempotencia": string,"renglones": number,"servicio_id": string,"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "acomodo": NonNullable<Json>,"actualizado_en"?: string,"actualizado_por": string,"antes"?: NonNullable<Json>,"archivo": string,"claves": number,"contrato_id": string,"creado_en"?: string,"creado_por": string,"deshecha_en"?: string | null,"deshecha_por"?: string | null,"despues"?: NonNullable<Json>,"discrepancias": number,"empresa_id": string,"estado"?: string,"fila_encabezado": number,"fuera": number,"grupos": number,"hoja": string,"id"?: string,"idempotencia": string,"renglones": number,"servicio_id": string,"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "acomodo"?: NonNullable<Json>,"actualizado_en"?: string,"actualizado_por"?: string,"antes"?: NonNullable<Json>,"archivo"?: string,"claves"?: number,"contrato_id"?: string,"creado_en"?: string,"creado_por"?: string,"deshecha_en"?: string | null,"deshecha_por"?: string | null,"despues"?: NonNullable<Json>,"discrepancias"?: number,"empresa_id"?: string,"estado"?: string,"fila_encabezado"?: number,"fuera"?: number,"grupos"?: number,"hoja"?: string,"id"?: string,"idempotencia"?: string,"renglones"?: number,"servicio_id"?: string,"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "importaciones_contrato_actualizado_por_servicio_id_fkey"
      columns: ["actualizado_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "importaciones_contrato_contrato_id_servicio_id_fkey"
      columns: ["contrato_id","servicio_id"]
isOneToOne: false
      referencedRelation: "contratos_material"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "importaciones_contrato_creado_por_servicio_id_fkey"
      columns: ["creado_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "importaciones_contrato_deshecha_por_servicio_id_fkey"
      columns: ["deshecha_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "importaciones_contrato_empresa_id_servicio_id_fkey"
      columns: ["empresa_id","servicio_id"]
isOneToOne: false
      referencedRelation: "empresas_proveedoras"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "importaciones_contrato_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "importaciones_contrato_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "importaciones_contrato_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"impresos_quirofano": {
                  Row: {
                    "cirugia_id": string | null,"clave_idempotencia": string | null,"contenido": NonNullable<Json>,"emitido_en": string,"emitido_por": string | null,"fecha": string,"id": string,"publicacion_id": string | null,"servicio_id": string,"tipo": string,"unidad_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "cirugia_id"?: string | null,"clave_idempotencia"?: string | null,"contenido": NonNullable<Json>,"emitido_en"?: string,"emitido_por"?: string | null,"fecha": string,"id"?: string,"publicacion_id"?: string | null,"servicio_id": string,"tipo": string,"unidad_id": string
                  }
                  Update: {
                    "cirugia_id"?: string | null,"clave_idempotencia"?: string | null,"contenido"?: NonNullable<Json>,"emitido_en"?: string,"emitido_por"?: string | null,"fecha"?: string,"id"?: string,"publicacion_id"?: string | null,"servicio_id"?: string,"tipo"?: string,"unidad_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "impresos_quirofano_cirugia_id_servicio_id_fkey"
      columns: ["cirugia_id","servicio_id"]
isOneToOne: false
      referencedRelation: "cirugias"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "impresos_quirofano_emitido_por_servicio_id_fkey"
      columns: ["emitido_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "impresos_quirofano_publicacion_id_servicio_id_fkey"
      columns: ["publicacion_id","servicio_id"]
isOneToOne: false
      referencedRelation: "publicaciones_dia"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "impresos_quirofano_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "impresos_quirofano_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"incapacidades": {
                  Row: {
                    "actualizado_en": string,"capturada_por": string | null,"cerrada_en": string | null,"cirugia_id": string | null,"creado_en": string,"id": string,"inicio": string,"motivo_cierre": string | null,"paciente_id": string,"servicio_id": string,"tipo": Database["public"]['Enums']["tipo_incapacidad"],"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"capturada_por"?: string | null,"cerrada_en"?: string | null,"cirugia_id"?: string | null,"creado_en"?: string,"id"?: string,"inicio": string,"motivo_cierre"?: string | null,"paciente_id": string,"servicio_id": string,"tipo": Database["public"]['Enums']["tipo_incapacidad"],"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "actualizado_en"?: string,"capturada_por"?: string | null,"cerrada_en"?: string | null,"cirugia_id"?: string | null,"creado_en"?: string,"id"?: string,"inicio"?: string,"motivo_cierre"?: string | null,"paciente_id"?: string,"servicio_id"?: string,"tipo"?: Database["public"]['Enums']["tipo_incapacidad"],"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "incapacidades_capturada_por_servicio_id_fkey"
      columns: ["capturada_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "incapacidades_cirugia_del_servicio"
      columns: ["cirugia_id","paciente_id","servicio_id"]
isOneToOne: false
      referencedRelation: "cirugias"
      referencedColumns: ["id","paciente_id","servicio_id"]
    },{
      foreignKeyName: "incapacidades_paciente_id_unidad_id_fkey"
      columns: ["paciente_id","unidad_id"]
isOneToOne: false
      referencedRelation: "pacientes"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "incapacidades_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "incapacidades_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "incapacidades_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"jefes": {
                  Row: {
                    "actualizado_en": string,"creado_en": string,"matricula": string | null,"personal_id": string,"servicio_id": string,"tipo": Database["public"]['Enums']["tipo_personal"],"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"creado_en"?: string,"matricula"?: string | null,"personal_id": string,"servicio_id": string,"tipo"?: Database["public"]['Enums']["tipo_personal"],"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "actualizado_en"?: string,"creado_en"?: string,"matricula"?: string | null,"personal_id"?: string,"servicio_id"?: string,"tipo"?: Database["public"]['Enums']["tipo_personal"],"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "jefes_personal"
      columns: ["personal_id","servicio_id","tipo"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id","tipo"]
    },{
      foreignKeyName: "jefes_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "jefes_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "jefes_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"juego_claves": {
                  Row: {
                    "activo": boolean,"actualizado_en": string,"actualizado_por": string | null,"clave": string,"creado_en": string,"creado_por": string | null,"id": string,"juego_id": string,"orden": number,"servicio_id": string,"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "activo"?: boolean,"actualizado_en"?: string,"actualizado_por"?: string | null,"clave": string,"creado_en"?: string,"creado_por"?: string | null,"id"?: string,"juego_id": string,"orden": number,"servicio_id": string,"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "activo"?: boolean,"actualizado_en"?: string,"actualizado_por"?: string | null,"clave"?: string,"creado_en"?: string,"creado_por"?: string | null,"id"?: string,"juego_id"?: string,"orden"?: number,"servicio_id"?: string,"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "juego_claves_actualizado_por_servicio_id_fkey"
      columns: ["actualizado_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "juego_claves_creado_por_servicio_id_fkey"
      columns: ["creado_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "juego_claves_juego_id_servicio_id_fkey"
      columns: ["juego_id","servicio_id"]
isOneToOne: false
      referencedRelation: "juegos_material"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "juego_claves_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "juego_claves_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "juego_claves_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"juegos_material": {
                  Row: {
                    "activo": boolean,"actualizado_en": string,"actualizado_por": string | null,"creado_en": string,"creado_por": string | null,"de_fabrica": string | null,"id": string,"nombre": string,"nombre_comparable": string | null,"servicio_id": string,"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "activo"?: boolean,"actualizado_en"?: string,"actualizado_por"?: string | null,"creado_en"?: string,"creado_por"?: string | null,"de_fabrica"?: string | null,"id"?: string,"nombre": string,"nombre_comparable"?: never,"servicio_id": string,"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "activo"?: boolean,"actualizado_en"?: string,"actualizado_por"?: string | null,"creado_en"?: string,"creado_por"?: string | null,"de_fabrica"?: string | null,"id"?: string,"nombre"?: string,"nombre_comparable"?: never,"servicio_id"?: string,"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "juegos_material_actualizado_por_servicio_id_fkey"
      columns: ["actualizado_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "juegos_material_creado_por_servicio_id_fkey"
      columns: ["creado_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "juegos_material_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "juegos_material_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "juegos_material_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"laboratorios": {
                  Row: {
                    "actualizado_en": string,"anulado_en": string | null,"anulado_motivo": string | null,"bateria_id": string | null,"capturado_por": string | null,"cirugia_id": string | null,"clave_idempotencia": string | null,"contexto": Database["public"]['Enums']["contexto_laboratorio"],"creado_en": string,"creatinina": number | null,"estancia_id": string,"glucosa": number | null,"hb": number | null,"id": string,"inr": number | null,"pcr": number | null,"pcr_unidad": string | null,"plaquetas": number | null,"procalcitonina": number | null,"secuencia": number,"servicio_id": string,"tomado_en": string,"tp_seg": number | null,"tsh": number | null,"ttpa_seg": number | null,"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"anulado_en"?: string | null,"anulado_motivo"?: string | null,"bateria_id"?: string | null,"capturado_por"?: string | null,"cirugia_id"?: string | null,"clave_idempotencia"?: string | null,"contexto": Database["public"]['Enums']["contexto_laboratorio"],"creado_en"?: string,"creatinina"?: number | null,"estancia_id": string,"glucosa"?: number | null,"hb"?: number | null,"id"?: string,"inr"?: number | null,"pcr"?: number | null,"pcr_unidad"?: string | null,"plaquetas"?: number | null,"procalcitonina"?: number | null,"secuencia"?: never,"servicio_id": string,"tomado_en": string,"tp_seg"?: number | null,"tsh"?: number | null,"ttpa_seg"?: number | null,"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "actualizado_en"?: string,"anulado_en"?: string | null,"anulado_motivo"?: string | null,"bateria_id"?: string | null,"capturado_por"?: string | null,"cirugia_id"?: string | null,"clave_idempotencia"?: string | null,"contexto"?: Database["public"]['Enums']["contexto_laboratorio"],"creado_en"?: string,"creatinina"?: number | null,"estancia_id"?: string,"glucosa"?: number | null,"hb"?: number | null,"id"?: string,"inr"?: number | null,"pcr"?: number | null,"pcr_unidad"?: string | null,"plaquetas"?: number | null,"procalcitonina"?: number | null,"secuencia"?: never,"servicio_id"?: string,"tomado_en"?: string,"tp_seg"?: number | null,"tsh"?: number | null,"ttpa_seg"?: number | null,"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "laboratorios_bateria_misma_estancia"
      columns: ["bateria_id","estancia_id","servicio_id"]
isOneToOne: false
      referencedRelation: "baterias_laboratorio"
      referencedColumns: ["id","estancia_id","servicio_id"]
    },{
      foreignKeyName: "laboratorios_capturado_por_servicio_id_fkey"
      columns: ["capturado_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "laboratorios_cirugia_id_fkey"
      columns: ["cirugia_id","servicio_id"]
isOneToOne: false
      referencedRelation: "cirugias"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "laboratorios_estancia_id_servicio_id_fkey"
      columns: ["estancia_id","servicio_id"]
isOneToOne: false
      referencedRelation: "estancias"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "laboratorios_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "laboratorios_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "laboratorios_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"laboratorios_del_texto": {
                  Row: {
                    "anotado_en": string,"creado_en": string,"id": string,"laboratorio_id": string | null,"parte": string,"pasado_por": string,"pendiente_id": string,"personalizado_id": string | null,"servicio_id": string,"unidad_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "anotado_en": string,"creado_en"?: string,"id"?: string,"laboratorio_id"?: string | null,"parte": string,"pasado_por": string,"pendiente_id": string,"personalizado_id"?: string | null,"servicio_id": string,"unidad_id": string
                  }
                  Update: {
                    "anotado_en"?: string,"creado_en"?: string,"id"?: string,"laboratorio_id"?: string | null,"parte"?: string,"pasado_por"?: string,"pendiente_id"?: string,"personalizado_id"?: string | null,"servicio_id"?: string,"unidad_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "laboratorios_del_texto_laboratorio_id_servicio_id_fkey"
      columns: ["laboratorio_id","servicio_id"]
isOneToOne: false
      referencedRelation: "laboratorios"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "laboratorios_del_texto_pasado_por_servicio_id_fkey"
      columns: ["pasado_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "laboratorios_del_texto_pendiente_id_servicio_id_fkey"
      columns: ["pendiente_id","servicio_id"]
isOneToOne: false
      referencedRelation: "pendientes"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "laboratorios_del_texto_personalizado_id_servicio_id_fkey"
      columns: ["personalizado_id","servicio_id"]
isOneToOne: false
      referencedRelation: "laboratorios_personalizados"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "laboratorios_del_texto_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "laboratorios_del_texto_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "laboratorios_del_texto_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"laboratorios_personalizados": {
                  Row: {
                    "actualizado_en": string,"anulado_en": string | null,"anulado_motivo": string | null,"anulado_por": string | null,"bateria_id": string | null,"capturado_por": string | null,"capturado_sesion": string | null,"clave_idempotencia": string | null,"corregido_en": string | null,"corregido_por": string | null,"creado_en": string,"estancia_id": string,"id": string,"nombre": string,"secuencia": number,"servicio_id": string,"tomado_en": string,"unidad": string | null,"unidad_id": string,"valor": string,"valor_numero": number | null,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"anulado_en"?: string | null,"anulado_motivo"?: string | null,"anulado_por"?: string | null,"bateria_id"?: string | null,"capturado_por"?: string | null,"capturado_sesion"?: string | null,"clave_idempotencia"?: string | null,"corregido_en"?: string | null,"corregido_por"?: string | null,"creado_en"?: string,"estancia_id": string,"id"?: string,"nombre": string,"secuencia"?: never,"servicio_id": string,"tomado_en": string,"unidad"?: string | null,"unidad_id": string,"valor": string,"valor_numero"?: never,"version"?: number
                  }
                  Update: {
                    "actualizado_en"?: string,"anulado_en"?: string | null,"anulado_motivo"?: string | null,"anulado_por"?: string | null,"bateria_id"?: string | null,"capturado_por"?: string | null,"capturado_sesion"?: string | null,"clave_idempotencia"?: string | null,"corregido_en"?: string | null,"corregido_por"?: string | null,"creado_en"?: string,"estancia_id"?: string,"id"?: string,"nombre"?: string,"secuencia"?: never,"servicio_id"?: string,"tomado_en"?: string,"unidad"?: string | null,"unidad_id"?: string,"valor"?: string,"valor_numero"?: never,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "laboratorios_personalizados_anulado_por_servicio_id_fkey"
      columns: ["anulado_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "laboratorios_personalizados_bateria_misma_estancia"
      columns: ["bateria_id","estancia_id","servicio_id"]
isOneToOne: false
      referencedRelation: "baterias_laboratorio"
      referencedColumns: ["id","estancia_id","servicio_id"]
    },{
      foreignKeyName: "laboratorios_personalizados_capturado_por_servicio_id_fkey"
      columns: ["capturado_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "laboratorios_personalizados_corregido_por_servicio_id_fkey"
      columns: ["corregido_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "laboratorios_personalizados_estancia_id_servicio_id_fkey"
      columns: ["estancia_id","servicio_id"]
isOneToOne: false
      referencedRelation: "estancias"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "laboratorios_personalizados_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "laboratorios_personalizados_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "laboratorios_personalizados_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"labs_alterados_excepciones": {
                  Row: {
                    "actualizado_en": string,"clave_idempotencia": string | null,"deshecha_en": string | null,"deshecha_por": string | null,"estancia_id": string,"id": string,"motivo": string,"nota": string | null,"puesta_en": string,"puesta_por": string,"servicio_id": string,"terminada_en": string | null,"terminada_nota": string | null,"unidad_id": string,"valores": NonNullable<Json>,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"clave_idempotencia"?: string | null,"deshecha_en"?: string | null,"deshecha_por"?: string | null,"estancia_id": string,"id"?: string,"motivo": string,"nota"?: string | null,"puesta_en"?: string,"puesta_por": string,"servicio_id": string,"terminada_en"?: string | null,"terminada_nota"?: string | null,"unidad_id": string,"valores": NonNullable<Json>,"version"?: number
                  }
                  Update: {
                    "actualizado_en"?: string,"clave_idempotencia"?: string | null,"deshecha_en"?: string | null,"deshecha_por"?: string | null,"estancia_id"?: string,"id"?: string,"motivo"?: string,"nota"?: string | null,"puesta_en"?: string,"puesta_por"?: string,"servicio_id"?: string,"terminada_en"?: string | null,"terminada_nota"?: string | null,"unidad_id"?: string,"valores"?: NonNullable<Json>,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "labs_alterados_excepciones_deshecha_por_servicio_id_fkey"
      columns: ["deshecha_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "labs_alterados_excepciones_estancia_id_servicio_id_fkey"
      columns: ["estancia_id","servicio_id"]
isOneToOne: false
      referencedRelation: "estancias"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "labs_alterados_excepciones_puesta_por_servicio_id_fkey"
      columns: ["puesta_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "labs_alterados_excepciones_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "labs_alterados_excepciones_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "labs_alterados_excepciones_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"manejos_conjuntos": {
                  Row: {
                    "actualizado_en": string,"clave_idempotencia": string | null,"concluido_en": string | null,"concluido_por": string | null,"conclusion": string | null,"creado_en": string,"estancia_id": string,"id": string,"iniciado_en": string,"iniciado_por": string | null,"motivo": string | null,"origen": string,"pendiente_origen_id": string | null,"servicio_conjunto": string,"servicio_id": string,"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"clave_idempotencia"?: string | null,"concluido_en"?: string | null,"concluido_por"?: string | null,"conclusion"?: string | null,"creado_en"?: string,"estancia_id": string,"id"?: string,"iniciado_en"?: string,"iniciado_por"?: string | null,"motivo"?: string | null,"origen": string,"pendiente_origen_id"?: string | null,"servicio_conjunto": string,"servicio_id": string,"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "actualizado_en"?: string,"clave_idempotencia"?: string | null,"concluido_en"?: string | null,"concluido_por"?: string | null,"conclusion"?: string | null,"creado_en"?: string,"estancia_id"?: string,"id"?: string,"iniciado_en"?: string,"iniciado_por"?: string | null,"motivo"?: string | null,"origen"?: string,"pendiente_origen_id"?: string | null,"servicio_conjunto"?: string,"servicio_id"?: string,"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "manejos_conjuntos_concluido_por_servicio_id_fkey"
      columns: ["concluido_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "manejos_conjuntos_estancia_id_servicio_id_fkey"
      columns: ["estancia_id","servicio_id"]
isOneToOne: false
      referencedRelation: "estancias"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "manejos_conjuntos_iniciado_por_servicio_id_fkey"
      columns: ["iniciado_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "manejos_conjuntos_pendiente_origen_id_fkey"
      columns: ["pendiente_origen_id","servicio_id"]
isOneToOne: false
      referencedRelation: "pendientes"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "manejos_conjuntos_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "manejos_conjuntos_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "manejos_conjuntos_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"material_cambios_proveedor": {
                  Row: {
                    "claves": (string)[],"creado_en": string,"creado_por": string,"empresa_anterior": string | null,"empresa_nueva": string | null,"id": string,"motivo": string,"orden": number,"servicio_id": string,"unidad_id": string,"vigente_desde": string,"vigente_hasta": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "claves": (string)[],"creado_en"?: string,"creado_por": string,"empresa_anterior"?: string | null,"empresa_nueva"?: string | null,"id"?: string,"motivo": string,"orden"?: never,"servicio_id": string,"unidad_id": string,"vigente_desde": string,"vigente_hasta"?: string | null
                  }
                  Update: {
                    "claves"?: (string)[],"creado_en"?: string,"creado_por"?: string,"empresa_anterior"?: string | null,"empresa_nueva"?: string | null,"id"?: string,"motivo"?: string,"orden"?: never,"servicio_id"?: string,"unidad_id"?: string,"vigente_desde"?: string,"vigente_hasta"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "material_cambios_proveedor_creado_por_servicio_id_fkey"
      columns: ["creado_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "material_cambios_proveedor_empresa_anterior_servicio_id_fkey"
      columns: ["empresa_anterior","servicio_id"]
isOneToOne: false
      referencedRelation: "empresas_proveedoras"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "material_cambios_proveedor_empresa_nueva_servicio_id_fkey"
      columns: ["empresa_nueva","servicio_id"]
isOneToOne: false
      referencedRelation: "empresas_proveedoras"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "material_cambios_proveedor_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "material_cambios_proveedor_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "material_cambios_proveedor_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"material_usado": {
                  Row: {
                    "actualizado_en": string,"cirugia_id": string,"clave_idempotencia": string | null,"creado_en": string,"id": string,"no_se_uso": boolean,"opcion_id": string | null,"registrado_en": string,"registrado_por": string,"servicio_id": string,"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"cirugia_id": string,"clave_idempotencia"?: string | null,"creado_en"?: string,"id"?: string,"no_se_uso"?: boolean,"opcion_id"?: string | null,"registrado_en"?: string,"registrado_por": string,"servicio_id": string,"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "actualizado_en"?: string,"cirugia_id"?: string,"clave_idempotencia"?: string | null,"creado_en"?: string,"id"?: string,"no_se_uso"?: boolean,"opcion_id"?: string | null,"registrado_en"?: string,"registrado_por"?: string,"servicio_id"?: string,"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "material_usado_cirugia_id_servicio_id_fkey"
      columns: ["cirugia_id","servicio_id"]
isOneToOne: false
      referencedRelation: "cirugias"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "material_usado_opcion_id_servicio_id_fkey"
      columns: ["opcion_id","servicio_id"]
isOneToOne: false
      referencedRelation: "solicitud_material_opciones"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "material_usado_registrado_por_servicio_id_fkey"
      columns: ["registrado_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "material_usado_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "material_usado_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "material_usado_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"material_usado_costos": {
                  Row: {
                    "contrato_id": string | null,"creado_en": string,"dia": string,"empresa_id": string | null,"id": string,"precio_unitario": number | null,"renglon_id": string,"servicio_id": string,"unidad_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "contrato_id"?: string | null,"creado_en"?: string,"dia": string,"empresa_id"?: string | null,"id"?: string,"precio_unitario"?: number | null,"renglon_id": string,"servicio_id": string,"unidad_id": string
                  }
                  Update: {
                    "contrato_id"?: string | null,"creado_en"?: string,"dia"?: string,"empresa_id"?: string | null,"id"?: string,"precio_unitario"?: number | null,"renglon_id"?: string,"servicio_id"?: string,"unidad_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "material_usado_costos_contrato_id_servicio_id_fkey"
      columns: ["contrato_id","servicio_id"]
isOneToOne: false
      referencedRelation: "contratos_material"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "material_usado_costos_empresa_id_servicio_id_fkey"
      columns: ["empresa_id","servicio_id"]
isOneToOne: false
      referencedRelation: "empresas_proveedoras"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "material_usado_costos_renglon_id_servicio_id_fkey"
      columns: ["renglon_id","servicio_id"]
isOneToOne: false
      referencedRelation: "material_usado_renglones"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "material_usado_costos_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "material_usado_costos_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "material_usado_costos_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"material_usado_renglones": {
                  Row: {
                    "anulado_en": string | null,"cantidad": number | null,"clave": string,"creado_en": string,"creado_por": string,"id": string,"medida": string | null,"nombre": string,"orden": number,"pide": string | null,"registro_id": string,"servicio_id": string,"unidad_id": string,"valor": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "anulado_en"?: string | null,"cantidad"?: number | null,"clave": string,"creado_en"?: string,"creado_por": string,"id"?: string,"medida"?: string | null,"nombre": string,"orden": number,"pide"?: string | null,"registro_id": string,"servicio_id": string,"unidad_id": string,"valor"?: number | null
                  }
                  Update: {
                    "anulado_en"?: string | null,"cantidad"?: number | null,"clave"?: string,"creado_en"?: string,"creado_por"?: string,"id"?: string,"medida"?: string | null,"nombre"?: string,"orden"?: number,"pide"?: string | null,"registro_id"?: string,"servicio_id"?: string,"unidad_id"?: string,"valor"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "material_usado_renglones_creado_por_servicio_id_fkey"
      columns: ["creado_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "material_usado_renglones_registro_id_servicio_id_fkey"
      columns: ["registro_id","servicio_id"]
isOneToOne: false
      referencedRelation: "material_usado"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "material_usado_renglones_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "material_usado_renglones_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "material_usado_renglones_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"medicos_base": {
                  Row: {
                    "actualizado_en": string,"creado_en": string,"de_fuera": boolean,"matricula": string | null,"orden_rol": number | null,"personal_id": string,"servicio_id": string,"tipo": Database["public"]['Enums']["tipo_personal"],"turno": Database["public"]['Enums']["turno_laboral"] | null,"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"creado_en"?: string,"de_fuera"?: boolean,"matricula"?: string | null,"orden_rol"?: number | null,"personal_id": string,"servicio_id": string,"tipo"?: Database["public"]['Enums']["tipo_personal"],"turno"?: Database["public"]['Enums']["turno_laboral"] | null,"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "actualizado_en"?: string,"creado_en"?: string,"de_fuera"?: boolean,"matricula"?: string | null,"orden_rol"?: number | null,"personal_id"?: string,"servicio_id"?: string,"tipo"?: Database["public"]['Enums']["tipo_personal"],"turno"?: Database["public"]['Enums']["turno_laboral"] | null,"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "medicos_base_personal"
      columns: ["personal_id","servicio_id","tipo"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id","tipo"]
    },{
      foreignKeyName: "medicos_base_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "medicos_base_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "medicos_base_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"mensajes_salientes": {
                  Row: {
                    "actualizado_en": string,"canal": Database["public"]['Enums']["canal_mensaje"],"clave_idempotencia": string,"correo_destino": string | null,"creado_en": string,"destinatario_id": string,"destinatario_tipo": Database["public"]['Enums']["destinatario_mensaje"],"enviado_en": string | null,"error": string | null,"estado": Database["public"]['Enums']["estado_mensaje"],"id": string,"intentos": number,"notificacion_id": string | null,"plantilla": string,"proximo_intento_en": string,"servicio_id": string,"toma_id": string | null,"tomado_en": string | null,"unidad_id": string,"variables": NonNullable<Json>
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"canal": Database["public"]['Enums']["canal_mensaje"],"clave_idempotencia": string,"correo_destino"?: string | null,"creado_en"?: string,"destinatario_id": string,"destinatario_tipo": Database["public"]['Enums']["destinatario_mensaje"],"enviado_en"?: string | null,"error"?: string | null,"estado"?: Database["public"]['Enums']["estado_mensaje"],"id"?: string,"intentos"?: number,"notificacion_id"?: string | null,"plantilla": string,"proximo_intento_en"?: string,"servicio_id": string,"toma_id"?: string | null,"tomado_en"?: string | null,"unidad_id": string,"variables"?: NonNullable<Json>
                  }
                  Update: {
                    "actualizado_en"?: string,"canal"?: Database["public"]['Enums']["canal_mensaje"],"clave_idempotencia"?: string,"correo_destino"?: string | null,"creado_en"?: string,"destinatario_id"?: string,"destinatario_tipo"?: Database["public"]['Enums']["destinatario_mensaje"],"enviado_en"?: string | null,"error"?: string | null,"estado"?: Database["public"]['Enums']["estado_mensaje"],"id"?: string,"intentos"?: number,"notificacion_id"?: string | null,"plantilla"?: string,"proximo_intento_en"?: string,"servicio_id"?: string,"toma_id"?: string | null,"tomado_en"?: string | null,"unidad_id"?: string,"variables"?: NonNullable<Json>
                  }
                  Relationships: [
                    {
      foreignKeyName: "mensajes_salientes_notificacion_id_servicio_id_fkey"
      columns: ["notificacion_id","servicio_id"]
isOneToOne: false
      referencedRelation: "notificaciones"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "mensajes_salientes_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mensajes_salientes_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "mensajes_salientes_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"mesa_anestesiologos": {
                  Row: {
                    "anulado_en": string | null,"anulado_por": string | null,"creado_en": string,"fecha": string,"id": string,"nombre": string,"programacion_id": string | null,"puesto_por": string,"sala_id": string,"servicio_id": string,"turno": Database["public"]['Enums']["turno_quirurgico"] | null,"unidad_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "anulado_en"?: string | null,"anulado_por"?: string | null,"creado_en"?: string,"fecha": string,"id"?: string,"nombre": string,"programacion_id"?: string | null,"puesto_por": string,"sala_id": string,"servicio_id": string,"turno"?: Database["public"]['Enums']["turno_quirurgico"] | null,"unidad_id": string
                  }
                  Update: {
                    "anulado_en"?: string | null,"anulado_por"?: string | null,"creado_en"?: string,"fecha"?: string,"id"?: string,"nombre"?: string,"programacion_id"?: string | null,"puesto_por"?: string,"sala_id"?: string,"servicio_id"?: string,"turno"?: Database["public"]['Enums']["turno_quirurgico"] | null,"unidad_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "mesa_anestesiologos_anulado_por_fkey"
      columns: ["anulado_por"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mesa_anestesiologos_anulado_por_fkey"
      columns: ["anulado_por"]
isOneToOne: false
      referencedRelation: "personal_lista"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mesa_anestesiologos_programacion_id_unidad_id_fkey"
      columns: ["programacion_id","unidad_id"]
isOneToOne: false
      referencedRelation: "programaciones_quirofano"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "mesa_anestesiologos_puesto_por_fkey"
      columns: ["puesto_por"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mesa_anestesiologos_puesto_por_fkey"
      columns: ["puesto_por"]
isOneToOne: false
      referencedRelation: "personal_lista"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mesa_anestesiologos_sala_id_unidad_id_fkey"
      columns: ["sala_id","unidad_id"]
isOneToOne: false
      referencedRelation: "salas"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "mesa_anestesiologos_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "mesa_anestesiologos_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"mesa_bloqueos": {
                  Row: {
                    "actualizado_en": string,"creado_en": string,"duracion_min": number,"espacio": number,"fecha": string,"id": string,"liberado_en": string | null,"programacion_id": string,"sala_id": string,"servicio_id": string,"solicitud_id": string,"turno": Database["public"]['Enums']["turno_quirurgico"],"turno_completo": boolean,"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"creado_en"?: string,"duracion_min": number,"espacio": number,"fecha": string,"id"?: string,"liberado_en"?: string | null,"programacion_id": string,"sala_id": string,"servicio_id": string,"solicitud_id": string,"turno": Database["public"]['Enums']["turno_quirurgico"],"turno_completo"?: boolean,"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "actualizado_en"?: string,"creado_en"?: string,"duracion_min"?: number,"espacio"?: number,"fecha"?: string,"id"?: string,"liberado_en"?: string | null,"programacion_id"?: string,"sala_id"?: string,"servicio_id"?: string,"solicitud_id"?: string,"turno"?: Database["public"]['Enums']["turno_quirurgico"],"turno_completo"?: boolean,"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "mesa_bloqueos_programacion_id_unidad_id_fkey"
      columns: ["programacion_id","unidad_id"]
isOneToOne: false
      referencedRelation: "programaciones_quirofano"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "mesa_bloqueos_sala_id_unidad_id_fkey"
      columns: ["sala_id","unidad_id"]
isOneToOne: false
      referencedRelation: "salas"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "mesa_bloqueos_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "mesa_bloqueos_solicitud_id_unidad_id_fkey"
      columns: ["solicitud_id","unidad_id"]
isOneToOne: false
      referencedRelation: "colegiada_solicitudes_cambio"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "mesa_bloqueos_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"mesa_cirugia_datos": {
                  Row: {
                    "actualizado_en": string,"actualizado_por": string | null,"adelantada_en": string | null,"adelantada_por": string | null,"creado_en": string,"donadores": number,"duracion_min": number | null,"id": string,"labs": boolean | null,"ref_id": string,"ref_tipo": string,"servicio_hospital_id": string,"servicio_id": string,"subida_en": string | null,"subida_por": string | null,"unidad_id": string,"version": number,"vpa": boolean | null,"vpo": boolean | null
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"actualizado_por"?: string | null,"adelantada_en"?: string | null,"adelantada_por"?: string | null,"creado_en"?: string,"donadores"?: number,"duracion_min"?: number | null,"id"?: string,"labs"?: boolean | null,"ref_id": string,"ref_tipo": string,"servicio_hospital_id": string,"servicio_id": string,"subida_en"?: string | null,"subida_por"?: string | null,"unidad_id": string,"version"?: number,"vpa"?: boolean | null,"vpo"?: boolean | null
                  }
                  Update: {
                    "actualizado_en"?: string,"actualizado_por"?: string | null,"adelantada_en"?: string | null,"adelantada_por"?: string | null,"creado_en"?: string,"donadores"?: number,"duracion_min"?: number | null,"id"?: string,"labs"?: boolean | null,"ref_id"?: string,"ref_tipo"?: string,"servicio_hospital_id"?: string,"servicio_id"?: string,"subida_en"?: string | null,"subida_por"?: string | null,"unidad_id"?: string,"version"?: number,"vpa"?: boolean | null,"vpo"?: boolean | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "mesa_cirugia_datos_actualizado_por_fkey"
      columns: ["actualizado_por"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mesa_cirugia_datos_actualizado_por_fkey"
      columns: ["actualizado_por"]
isOneToOne: false
      referencedRelation: "personal_lista"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mesa_cirugia_datos_adelantada_por_fkey"
      columns: ["adelantada_por"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mesa_cirugia_datos_adelantada_por_fkey"
      columns: ["adelantada_por"]
isOneToOne: false
      referencedRelation: "personal_lista"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mesa_cirugia_datos_servicio_hospital_id_unidad_id_fkey"
      columns: ["servicio_hospital_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios_hospital"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "mesa_cirugia_datos_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "mesa_cirugia_datos_subida_por_fkey"
      columns: ["subida_por"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mesa_cirugia_datos_subida_por_fkey"
      columns: ["subida_por"]
isOneToOne: false
      referencedRelation: "personal_lista"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mesa_cirugia_datos_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"mesa_horarios": {
                  Row: {
                    "actualizado_en": string,"anulado_en": string | null,"creado_en": string,"fin_aprovechable": string,"id": string,"jornada": Database["public"]['Enums']["jornada_quirofano"],"papel_fin": string,"papel_inicio": string,"primera": string,"sala_id": string | null,"segundo_no_antes": string,"servicio_id": string,"turno": Database["public"]['Enums']["turno_quirurgico"],"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"anulado_en"?: string | null,"creado_en"?: string,"fin_aprovechable": string,"id"?: string,"jornada": Database["public"]['Enums']["jornada_quirofano"],"papel_fin": string,"papel_inicio": string,"primera": string,"sala_id"?: string | null,"segundo_no_antes": string,"servicio_id": string,"turno": Database["public"]['Enums']["turno_quirurgico"],"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "actualizado_en"?: string,"anulado_en"?: string | null,"creado_en"?: string,"fin_aprovechable"?: string,"id"?: string,"jornada"?: Database["public"]['Enums']["jornada_quirofano"],"papel_fin"?: string,"papel_inicio"?: string,"primera"?: string,"sala_id"?: string | null,"segundo_no_antes"?: string,"servicio_id"?: string,"turno"?: Database["public"]['Enums']["turno_quirurgico"],"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "mesa_horarios_sala_id_unidad_id_fkey"
      columns: ["sala_id","unidad_id"]
isOneToOne: false
      referencedRelation: "salas"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "mesa_horarios_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "mesa_horarios_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"mesa_impresiones": {
                  Row: {
                    "ciclo_id": string | null,"id": string,"impresa_en": string,"impresa_por": string,"registro_hasta": number,"semana": string,"servicio_id": string,"unidad_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "ciclo_id"?: string | null,"id"?: string,"impresa_en"?: string,"impresa_por": string,"registro_hasta": number,"semana": string,"servicio_id": string,"unidad_id": string
                  }
                  Update: {
                    "ciclo_id"?: string | null,"id"?: string,"impresa_en"?: string,"impresa_por"?: string,"registro_hasta"?: number,"semana"?: string,"servicio_id"?: string,"unidad_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "mesa_impresiones_ciclo_id_unidad_id_fkey"
      columns: ["ciclo_id","unidad_id"]
isOneToOne: false
      referencedRelation: "colegiada_ciclos"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "mesa_impresiones_impresa_por_fkey"
      columns: ["impresa_por"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mesa_impresiones_impresa_por_fkey"
      columns: ["impresa_por"]
isOneToOne: false
      referencedRelation: "personal_lista"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mesa_impresiones_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "mesa_impresiones_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"mesa_liberaciones": {
                  Row: {
                    "contenido": NonNullable<Json>,"creado_en": string,"fecha": string,"id": string,"liberada_en": string,"liberada_por": string,"servicio_id": string,"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "contenido": NonNullable<Json>,"creado_en"?: string,"fecha": string,"id"?: string,"liberada_en": string,"liberada_por": string,"servicio_id": string,"unidad_id": string,"version": number
                  }
                  Update: {
                    "contenido"?: NonNullable<Json>,"creado_en"?: string,"fecha"?: string,"id"?: string,"liberada_en"?: string,"liberada_por"?: string,"servicio_id"?: string,"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "mesa_liberaciones_liberada_por_fkey"
      columns: ["liberada_por"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mesa_liberaciones_liberada_por_fkey"
      columns: ["liberada_por"]
isOneToOne: false
      referencedRelation: "personal_lista"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mesa_liberaciones_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "mesa_liberaciones_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"mesa_peticiones": {
                  Row: {
                    "actualizado_en": string,"aviso": string | null,"ciclo_id": string,"clave_idempotencia": string | null,"creado_en": string,"destino": Json | null,"duracion_min": number,"estado": string,"id": string,"pedida_en": string,"pedida_por": string,"pide_servicio_hospital_id": string,"programacion_id": string,"ref_id": string,"ref_tipo": string,"respondida_en": string | null,"respondida_por": string | null,"servicio_id": string,"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"aviso"?: string | null,"ciclo_id": string,"clave_idempotencia"?: string | null,"creado_en"?: string,"destino"?: Json | null,"duracion_min": number,"estado"?: string,"id"?: string,"pedida_en"?: string,"pedida_por": string,"pide_servicio_hospital_id": string,"programacion_id": string,"ref_id": string,"ref_tipo": string,"respondida_en"?: string | null,"respondida_por"?: string | null,"servicio_id": string,"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "actualizado_en"?: string,"aviso"?: string | null,"ciclo_id"?: string,"clave_idempotencia"?: string | null,"creado_en"?: string,"destino"?: Json | null,"duracion_min"?: number,"estado"?: string,"id"?: string,"pedida_en"?: string,"pedida_por"?: string,"pide_servicio_hospital_id"?: string,"programacion_id"?: string,"ref_id"?: string,"ref_tipo"?: string,"respondida_en"?: string | null,"respondida_por"?: string | null,"servicio_id"?: string,"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "mesa_peticiones_ciclo_id_unidad_id_fkey"
      columns: ["ciclo_id","unidad_id"]
isOneToOne: false
      referencedRelation: "colegiada_ciclos"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "mesa_peticiones_pedida_por_fkey"
      columns: ["pedida_por"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mesa_peticiones_pedida_por_fkey"
      columns: ["pedida_por"]
isOneToOne: false
      referencedRelation: "personal_lista"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mesa_peticiones_pide_servicio_hospital_id_unidad_id_fkey"
      columns: ["pide_servicio_hospital_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios_hospital"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "mesa_peticiones_programacion_id_unidad_id_fkey"
      columns: ["programacion_id","unidad_id"]
isOneToOne: false
      referencedRelation: "programaciones_quirofano"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "mesa_peticiones_respondida_por_fkey"
      columns: ["respondida_por"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mesa_peticiones_respondida_por_fkey"
      columns: ["respondida_por"]
isOneToOne: false
      referencedRelation: "personal_lista"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mesa_peticiones_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "mesa_peticiones_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"mesa_prestamos": {
                  Row: {
                    "actualizado_en": string,"clave_idempotencia": string | null,"creado_en": string,"espacio": number,"fecha": string,"heredado": boolean,"id": string,"prestado_en": string,"prestado_por": string,"recuperado_en": string | null,"recuperado_por": string | null,"sala_id": string,"servicio_hospital_id": string,"servicio_id": string,"tomado_en": string | null,"tomado_programacion_id": string | null,"turno": Database["public"]['Enums']["turno_quirurgico"],"turno_completo": boolean,"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"clave_idempotencia"?: string | null,"creado_en"?: string,"espacio": number,"fecha": string,"heredado"?: boolean,"id"?: string,"prestado_en"?: string,"prestado_por": string,"recuperado_en"?: string | null,"recuperado_por"?: string | null,"sala_id": string,"servicio_hospital_id": string,"servicio_id": string,"tomado_en"?: string | null,"tomado_programacion_id"?: string | null,"turno": Database["public"]['Enums']["turno_quirurgico"],"turno_completo"?: boolean,"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "actualizado_en"?: string,"clave_idempotencia"?: string | null,"creado_en"?: string,"espacio"?: number,"fecha"?: string,"heredado"?: boolean,"id"?: string,"prestado_en"?: string,"prestado_por"?: string,"recuperado_en"?: string | null,"recuperado_por"?: string | null,"sala_id"?: string,"servicio_hospital_id"?: string,"servicio_id"?: string,"tomado_en"?: string | null,"tomado_programacion_id"?: string | null,"turno"?: Database["public"]['Enums']["turno_quirurgico"],"turno_completo"?: boolean,"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "mesa_prestamos_prestado_por_fkey"
      columns: ["prestado_por"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mesa_prestamos_prestado_por_fkey"
      columns: ["prestado_por"]
isOneToOne: false
      referencedRelation: "personal_lista"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mesa_prestamos_recuperado_por_fkey"
      columns: ["recuperado_por"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mesa_prestamos_recuperado_por_fkey"
      columns: ["recuperado_por"]
isOneToOne: false
      referencedRelation: "personal_lista"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mesa_prestamos_sala_id_unidad_id_fkey"
      columns: ["sala_id","unidad_id"]
isOneToOne: false
      referencedRelation: "salas"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "mesa_prestamos_servicio_hospital_id_unidad_id_fkey"
      columns: ["servicio_hospital_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios_hospital"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "mesa_prestamos_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "mesa_prestamos_tomado_programacion_id_unidad_id_fkey"
      columns: ["tomado_programacion_id","unidad_id"]
isOneToOne: false
      referencedRelation: "programaciones_quirofano"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "mesa_prestamos_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"mesa_registro": {
                  Row: {
                    "ciclo_id": string | null,"en": string,"fecha": string | null,"id": string,"orden": number,"otra_programacion_id": string | null,"otro_servicio_hospital_id": string | null,"por": string | null,"programacion_id": string | null,"servicio_hospital_id": string | null,"servicio_id": string,"texto": string | null,"tipo": string,"unidad_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "ciclo_id"?: string | null,"en"?: string,"fecha"?: string | null,"id"?: string,"orden"?: never,"otra_programacion_id"?: string | null,"otro_servicio_hospital_id"?: string | null,"por"?: string | null,"programacion_id"?: string | null,"servicio_hospital_id"?: string | null,"servicio_id": string,"texto"?: string | null,"tipo": string,"unidad_id": string
                  }
                  Update: {
                    "ciclo_id"?: string | null,"en"?: string,"fecha"?: string | null,"id"?: string,"orden"?: never,"otra_programacion_id"?: string | null,"otro_servicio_hospital_id"?: string | null,"por"?: string | null,"programacion_id"?: string | null,"servicio_hospital_id"?: string | null,"servicio_id"?: string,"texto"?: string | null,"tipo"?: string,"unidad_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "mesa_registro_ciclo_id_unidad_id_fkey"
      columns: ["ciclo_id","unidad_id"]
isOneToOne: false
      referencedRelation: "colegiada_ciclos"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "mesa_registro_otra_programacion_id_unidad_id_fkey"
      columns: ["otra_programacion_id","unidad_id"]
isOneToOne: false
      referencedRelation: "programaciones_quirofano"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "mesa_registro_otro_servicio_hospital_id_unidad_id_fkey"
      columns: ["otro_servicio_hospital_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios_hospital"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "mesa_registro_por_fkey"
      columns: ["por"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mesa_registro_por_fkey"
      columns: ["por"]
isOneToOne: false
      referencedRelation: "personal_lista"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mesa_registro_programacion_id_unidad_id_fkey"
      columns: ["programacion_id","unidad_id"]
isOneToOne: false
      referencedRelation: "programaciones_quirofano"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "mesa_registro_servicio_hospital_id_unidad_id_fkey"
      columns: ["servicio_hospital_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios_hospital"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "mesa_registro_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "mesa_registro_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"metas_tiempo": {
                  Row: {
                    "activo": boolean,"actualizado_en": string,"cie10_prefijos": (string)[],"creado_en": string,"horas_amarillo": number,"horas_rojo": number,"id": string,"nombre": string,"servicio_id": string,"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "activo"?: boolean,"actualizado_en"?: string,"cie10_prefijos": (string)[],"creado_en"?: string,"horas_amarillo": number,"horas_rojo": number,"id"?: string,"nombre": string,"servicio_id": string,"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "activo"?: boolean,"actualizado_en"?: string,"cie10_prefijos"?: (string)[],"creado_en"?: string,"horas_amarillo"?: number,"horas_rojo"?: number,"id"?: string,"nombre"?: string,"servicio_id"?: string,"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "metas_tiempo_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "metas_tiempo_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "metas_tiempo_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"miniaturas_de_adjuntos": {
                  Row: {
                    "archivo_id": string,"contenido": string | null,"creado_en": string,"mime": string,"servicio_id": string,"unidad_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "archivo_id": string,"contenido"?: string | null,"creado_en"?: string,"mime"?: string,"servicio_id": string,"unidad_id": string
                  }
                  Update: {
                    "archivo_id"?: string,"contenido"?: string | null,"creado_en"?: string,"mime"?: string,"servicio_id"?: string,"unidad_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "miniaturas_de_adjuntos_archivo_id_servicio_id_fkey"
      columns: ["archivo_id","servicio_id"]
isOneToOne: false
      referencedRelation: "adjuntos"
      referencedColumns: ["archivo_id","servicio_id"]
    },{
      foreignKeyName: "miniaturas_de_adjuntos_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    }
                  ]
                },"moderadores_colegiada": {
                  Row: {
                    "anulado_en": string | null,"anulado_por": string | null,"desde": string,"id": string,"nombrado_por": string | null,"personal_id": string,"personal_servicio_id": string,"servicio_id": string,"unidad_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "anulado_en"?: string | null,"anulado_por"?: string | null,"desde"?: string,"id"?: string,"nombrado_por"?: string | null,"personal_id": string,"personal_servicio_id": string,"servicio_id": string,"unidad_id": string
                  }
                  Update: {
                    "anulado_en"?: string | null,"anulado_por"?: string | null,"desde"?: string,"id"?: string,"nombrado_por"?: string | null,"personal_id"?: string,"personal_servicio_id"?: string,"servicio_id"?: string,"unidad_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "moderadores_colegiada_anulado_por_unidad_id_fkey"
      columns: ["anulado_por","unidad_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "moderadores_colegiada_nombrado_por_unidad_id_fkey"
      columns: ["nombrado_por","unidad_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "moderadores_colegiada_personal_id_personal_servicio_id_fkey"
      columns: ["personal_id","personal_servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "moderadores_colegiada_personal_servicio_id_unidad_id_fkey"
      columns: ["personal_servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "moderadores_colegiada_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "moderadores_colegiada_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"notificaciones": {
                  Row: {
                    "actualizado_en": string,"clave_dedupe": string,"creado_en": string,"cuerpo": string | null,"destinatario_id": string | null,"id": string,"leida_en": string | null,"recurso_id": string | null,"recurso_tipo": string | null,"resuelta_en": string | null,"servicio_id": string,"severidad": Database["public"]['Enums']["severidad_notificacion"],"tipo": string,"titulo": string,"unidad_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"clave_dedupe": string,"creado_en"?: string,"cuerpo"?: string | null,"destinatario_id"?: string | null,"id"?: string,"leida_en"?: string | null,"recurso_id"?: string | null,"recurso_tipo"?: string | null,"resuelta_en"?: string | null,"servicio_id": string,"severidad"?: Database["public"]['Enums']["severidad_notificacion"],"tipo": string,"titulo": string,"unidad_id": string
                  }
                  Update: {
                    "actualizado_en"?: string,"clave_dedupe"?: string,"creado_en"?: string,"cuerpo"?: string | null,"destinatario_id"?: string | null,"id"?: string,"leida_en"?: string | null,"recurso_id"?: string | null,"recurso_tipo"?: string | null,"resuelta_en"?: string | null,"servicio_id"?: string,"severidad"?: Database["public"]['Enums']["severidad_notificacion"],"tipo"?: string,"titulo"?: string,"unidad_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notificaciones_destinatario_id_unidad_id_fkey"
      columns: ["destinatario_id","unidad_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "notificaciones_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notificaciones_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "notificaciones_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"pacientes": {
                  Row: {
                    "actualizado_en": string,"agregado": string | null,"alergias": (string)[],"creado_en": string,"curp": string | null,"fecha_nacimiento": string | null,"fusionado_en_id": string | null,"id": string,"nombre_busqueda": string | null,"nombre_completo": string,"nss": string | null,"provisional": boolean,"servicio_id": string,"sexo": Database["public"]['Enums']["sexo_paciente"] | null,"sin_alergias_conocidas": boolean,"telefono": string | null,"tipo_sangre": string | null,"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"agregado"?: string | null,"alergias"?: (string)[],"creado_en"?: string,"curp"?: string | null,"fecha_nacimiento"?: string | null,"fusionado_en_id"?: string | null,"id"?: string,"nombre_busqueda"?: never,"nombre_completo": string,"nss"?: string | null,"provisional"?: boolean,"servicio_id": string,"sexo"?: Database["public"]['Enums']["sexo_paciente"] | null,"sin_alergias_conocidas"?: boolean,"telefono"?: string | null,"tipo_sangre"?: string | null,"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "actualizado_en"?: string,"agregado"?: string | null,"alergias"?: (string)[],"creado_en"?: string,"curp"?: string | null,"fecha_nacimiento"?: string | null,"fusionado_en_id"?: string | null,"id"?: string,"nombre_busqueda"?: never,"nombre_completo"?: string,"nss"?: string | null,"provisional"?: boolean,"servicio_id"?: string,"sexo"?: Database["public"]['Enums']["sexo_paciente"] | null,"sin_alergias_conocidas"?: boolean,"telefono"?: string | null,"tipo_sangre"?: string | null,"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "pacientes_fusionado_en_id_fkey"
      columns: ["fusionado_en_id","unidad_id"]
isOneToOne: false
      referencedRelation: "pacientes"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "pacientes_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "pacientes_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "pacientes_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"pacientes_agregados_cambiados": {
                  Row: {
                    "agregado_anterior": string,"agregado_nuevo": string,"cambiado_en": string,"cambiado_por": string,"clave_idempotencia": string,"id": string,"nss": string,"paciente_id": string,"servicio_id": string,"unidad_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "agregado_anterior": string,"agregado_nuevo": string,"cambiado_en"?: string,"cambiado_por": string,"clave_idempotencia": string,"id"?: string,"nss": string,"paciente_id": string,"servicio_id": string,"unidad_id": string
                  }
                  Update: {
                    "agregado_anterior"?: string,"agregado_nuevo"?: string,"cambiado_en"?: string,"cambiado_por"?: string,"clave_idempotencia"?: string,"id"?: string,"nss"?: string,"paciente_id"?: string,"servicio_id"?: string,"unidad_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "pacientes_agregados_cambiados_cambiado_por_servicio_id_fkey"
      columns: ["cambiado_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "pacientes_agregados_cambiados_paciente_id_unidad_id_fkey"
      columns: ["paciente_id","unidad_id"]
isOneToOne: false
      referencedRelation: "pacientes"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "pacientes_agregados_cambiados_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "pacientes_agregados_cambiados_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "pacientes_agregados_cambiados_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"pase_vistos": {
                  Row: {
                    "anulado_en": string | null,"anulado_por": string | null,"aparato": string | null,"clave_idempotencia": string | null,"creado_en": string,"estancia_id": string,"fecha": string,"id": string,"pendientes_abiertos": number,"persona_id": string,"servicio_id": string,"unidad_id": string,"visto_en": string
                  }
                  ComputedFields: never
                  Insert: {
                    "anulado_en"?: string | null,"anulado_por"?: string | null,"aparato"?: string | null,"clave_idempotencia"?: string | null,"creado_en"?: string,"estancia_id": string,"fecha": string,"id"?: string,"pendientes_abiertos": number,"persona_id": string,"servicio_id": string,"unidad_id": string,"visto_en"?: string
                  }
                  Update: {
                    "anulado_en"?: string | null,"anulado_por"?: string | null,"aparato"?: string | null,"clave_idempotencia"?: string | null,"creado_en"?: string,"estancia_id"?: string,"fecha"?: string,"id"?: string,"pendientes_abiertos"?: number,"persona_id"?: string,"servicio_id"?: string,"unidad_id"?: string,"visto_en"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "pase_vistos_anulado_por_servicio_id_fkey"
      columns: ["anulado_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "pase_vistos_estancia_id_servicio_id_fkey"
      columns: ["estancia_id","servicio_id"]
isOneToOne: false
      referencedRelation: "estancias"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "pase_vistos_persona_id_servicio_id_fkey"
      columns: ["persona_id","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "pase_vistos_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "pase_vistos_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "pase_vistos_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"pendiente_actualizaciones": {
                  Row: {
                    "anulada_en": string | null,"anulada_por": string | null,"clave_idempotencia": string | null,"creado_en": string,"creado_por": string | null,"estancia_id": string,"fecha_bitacora": string,"id": string,"motivo_antes": string | null,"motivo_de": string | null,"motivo_despues": string | null,"motivo_enviado": string | null,"origen": string | null,"pendiente_id": string | null,"secuencia": number,"servicio_id": string,"texto": string | null,"unidad_id": string,"valor": Database["public"]['Enums']["valor_actualizacion"] | null
                  }
                  ComputedFields: never
                  Insert: {
                    "anulada_en"?: string | null,"anulada_por"?: string | null,"clave_idempotencia"?: string | null,"creado_en"?: string,"creado_por"?: string | null,"estancia_id": string,"fecha_bitacora": string,"id"?: string,"motivo_antes"?: string | null,"motivo_de"?: string | null,"motivo_despues"?: string | null,"motivo_enviado"?: string | null,"origen"?: string | null,"pendiente_id"?: string | null,"secuencia"?: never,"servicio_id": string,"texto"?: string | null,"unidad_id": string,"valor"?: Database["public"]['Enums']["valor_actualizacion"] | null
                  }
                  Update: {
                    "anulada_en"?: string | null,"anulada_por"?: string | null,"clave_idempotencia"?: string | null,"creado_en"?: string,"creado_por"?: string | null,"estancia_id"?: string,"fecha_bitacora"?: string,"id"?: string,"motivo_antes"?: string | null,"motivo_de"?: string | null,"motivo_despues"?: string | null,"motivo_enviado"?: string | null,"origen"?: string | null,"pendiente_id"?: string | null,"secuencia"?: never,"servicio_id"?: string,"texto"?: string | null,"unidad_id"?: string,"valor"?: Database["public"]['Enums']["valor_actualizacion"] | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "pendiente_actualizaciones_anulada_por_servicio_id_fkey"
      columns: ["anulada_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "pendiente_actualizaciones_creado_por_servicio_id_fkey"
      columns: ["creado_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "pendiente_actualizaciones_estancia_id_servicio_id_fkey"
      columns: ["estancia_id","servicio_id"]
isOneToOne: false
      referencedRelation: "estancias"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "pendiente_actualizaciones_pendiente_id_fkey"
      columns: ["pendiente_id","servicio_id"]
isOneToOne: false
      referencedRelation: "pendientes"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "pendiente_actualizaciones_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "pendiente_actualizaciones_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "pendiente_actualizaciones_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"pendiente_aplazamientos": {
                  Row: {
                    "clase": string,"clave_idempotencia": string | null,"creado_en": string,"estancia_id": string,"id": string,"motivo": string | null,"nota": string | null,"pendiente_id": string,"persona_id": string,"servicio_id": string,"unidad_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "clase": string,"clave_idempotencia"?: string | null,"creado_en"?: string,"estancia_id": string,"id"?: string,"motivo"?: string | null,"nota"?: string | null,"pendiente_id": string,"persona_id": string,"servicio_id": string,"unidad_id": string
                  }
                  Update: {
                    "clase"?: string,"clave_idempotencia"?: string | null,"creado_en"?: string,"estancia_id"?: string,"id"?: string,"motivo"?: string | null,"nota"?: string | null,"pendiente_id"?: string,"persona_id"?: string,"servicio_id"?: string,"unidad_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "pendiente_aplazamientos_estancia_id_servicio_id_fkey"
      columns: ["estancia_id","servicio_id"]
isOneToOne: false
      referencedRelation: "estancias"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "pendiente_aplazamientos_pendiente_id_fkey"
      columns: ["pendiente_id"]
isOneToOne: false
      referencedRelation: "pendientes"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "pendiente_aplazamientos_pendiente_id_servicio_id_fkey"
      columns: ["pendiente_id","servicio_id"]
isOneToOne: false
      referencedRelation: "pendientes"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "pendiente_aplazamientos_persona_id_servicio_id_fkey"
      columns: ["persona_id","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "pendiente_aplazamientos_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "pendiente_aplazamientos_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "pendiente_aplazamientos_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"pendiente_asignaciones": {
                  Row: {
                    "actualizado_en": string,"asignada_a": string,"asignada_en": string,"asignada_por": string,"clave_idempotencia": string | null,"creado_en": string,"estancia_id": string,"id": string,"origen": string,"pendiente_id": string,"retirada_en": string | null,"retirada_por": string | null,"servicio_id": string,"unidad_id": string,"version": number,"vista_en": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"asignada_a": string,"asignada_en"?: string,"asignada_por": string,"clave_idempotencia"?: string | null,"creado_en"?: string,"estancia_id": string,"id"?: string,"origen"?: string,"pendiente_id": string,"retirada_en"?: string | null,"retirada_por"?: string | null,"servicio_id": string,"unidad_id": string,"version"?: number,"vista_en"?: string | null
                  }
                  Update: {
                    "actualizado_en"?: string,"asignada_a"?: string,"asignada_en"?: string,"asignada_por"?: string,"clave_idempotencia"?: string | null,"creado_en"?: string,"estancia_id"?: string,"id"?: string,"origen"?: string,"pendiente_id"?: string,"retirada_en"?: string | null,"retirada_por"?: string | null,"servicio_id"?: string,"unidad_id"?: string,"version"?: number,"vista_en"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "pendiente_asignaciones_asignada_a_servicio_id_fkey"
      columns: ["asignada_a","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "pendiente_asignaciones_asignada_por_servicio_id_fkey"
      columns: ["asignada_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "pendiente_asignaciones_estancia_id_servicio_id_fkey"
      columns: ["estancia_id","servicio_id"]
isOneToOne: false
      referencedRelation: "estancias"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "pendiente_asignaciones_pendiente_id_fkey"
      columns: ["pendiente_id","servicio_id"]
isOneToOne: false
      referencedRelation: "pendientes"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "pendiente_asignaciones_retirada_por_servicio_id_fkey"
      columns: ["retirada_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "pendiente_asignaciones_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "pendiente_asignaciones_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "pendiente_asignaciones_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"pendiente_donadores": {
                  Row: {
                    "anulado_en": string | null,"anulado_por": string | null,"comentario": string | null,"creado_en": string,"creado_por": string,"estancia_id": string,"id": string,"llegaron": number,"pendiente_id": string,"servicio_id": string,"unidad_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "anulado_en"?: string | null,"anulado_por"?: string | null,"comentario"?: string | null,"creado_en"?: string,"creado_por": string,"estancia_id": string,"id"?: string,"llegaron": number,"pendiente_id": string,"servicio_id": string,"unidad_id": string
                  }
                  Update: {
                    "anulado_en"?: string | null,"anulado_por"?: string | null,"comentario"?: string | null,"creado_en"?: string,"creado_por"?: string,"estancia_id"?: string,"id"?: string,"llegaron"?: number,"pendiente_id"?: string,"servicio_id"?: string,"unidad_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "pendiente_donadores_anulado_por_servicio_id_fkey"
      columns: ["anulado_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "pendiente_donadores_creado_por_servicio_id_fkey"
      columns: ["creado_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "pendiente_donadores_estancia_id_servicio_id_fkey"
      columns: ["estancia_id","servicio_id"]
isOneToOne: false
      referencedRelation: "estancias"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "pendiente_donadores_pendiente_id_servicio_id_fkey"
      columns: ["pendiente_id","servicio_id"]
isOneToOne: false
      referencedRelation: "pendientes"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "pendiente_donadores_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "pendiente_donadores_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "pendiente_donadores_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"pendiente_envios": {
                  Row: {
                    "clave_idempotencia": string,"creado_en": string,"creado_por": string | null,"estancia_id": string,"id": string,"pendiente_id": string,"servicio_id": string,"unidad_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "clave_idempotencia": string,"creado_en"?: string,"creado_por"?: string | null,"estancia_id": string,"id"?: string,"pendiente_id": string,"servicio_id": string,"unidad_id": string
                  }
                  Update: {
                    "clave_idempotencia"?: string,"creado_en"?: string,"creado_por"?: string | null,"estancia_id"?: string,"id"?: string,"pendiente_id"?: string,"servicio_id"?: string,"unidad_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "pendiente_envios_creado_por_servicio_id_fkey"
      columns: ["creado_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "pendiente_envios_estancia_id_servicio_id_fkey"
      columns: ["estancia_id","servicio_id"]
isOneToOne: false
      referencedRelation: "estancias"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "pendiente_envios_pendiente_id_servicio_id_fkey"
      columns: ["pendiente_id","servicio_id"]
isOneToOne: false
      referencedRelation: "pendientes"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "pendiente_envios_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "pendiente_envios_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "pendiente_envios_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"pendiente_prioridades": {
                  Row: {
                    "actualizado_en": string,"clave_idempotencia": string | null,"creado_en": string,"estancia_id": string,"id": string,"marcada_en": string,"marcada_por": string,"nota": string | null,"pendiente_id": string,"retirada_en": string | null,"retirada_por": string | null,"servicio_id": string,"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"clave_idempotencia"?: string | null,"creado_en"?: string,"estancia_id": string,"id"?: string,"marcada_en"?: string,"marcada_por": string,"nota"?: string | null,"pendiente_id": string,"retirada_en"?: string | null,"retirada_por"?: string | null,"servicio_id": string,"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "actualizado_en"?: string,"clave_idempotencia"?: string | null,"creado_en"?: string,"estancia_id"?: string,"id"?: string,"marcada_en"?: string,"marcada_por"?: string,"nota"?: string | null,"pendiente_id"?: string,"retirada_en"?: string | null,"retirada_por"?: string | null,"servicio_id"?: string,"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "pendiente_prioridades_estancia_id_servicio_id_fkey"
      columns: ["estancia_id","servicio_id"]
isOneToOne: false
      referencedRelation: "estancias"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "pendiente_prioridades_marcada_por_servicio_id_fkey"
      columns: ["marcada_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "pendiente_prioridades_pendiente_id_fkey"
      columns: ["pendiente_id","servicio_id"]
isOneToOne: false
      referencedRelation: "pendientes"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "pendiente_prioridades_retirada_por_servicio_id_fkey"
      columns: ["retirada_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "pendiente_prioridades_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "pendiente_prioridades_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "pendiente_prioridades_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"pendiente_resultados": {
                  Row: {
                    "bateria_id": string | null,"creado_en": string,"estancia_id": string,"id": string,"pendiente_id": string,"servicio_id": string,"unidad_id": string,"valoracion_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "bateria_id"?: string | null,"creado_en"?: string,"estancia_id": string,"id"?: string,"pendiente_id": string,"servicio_id": string,"unidad_id": string,"valoracion_id"?: string | null
                  }
                  Update: {
                    "bateria_id"?: string | null,"creado_en"?: string,"estancia_id"?: string,"id"?: string,"pendiente_id"?: string,"servicio_id"?: string,"unidad_id"?: string,"valoracion_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "pendiente_resultados_bateria_id_estancia_id_fkey"
      columns: ["bateria_id","estancia_id","servicio_id"]
isOneToOne: false
      referencedRelation: "baterias_laboratorio"
      referencedColumns: ["id","estancia_id","servicio_id"]
    },{
      foreignKeyName: "pendiente_resultados_estancia_id_servicio_id_fkey"
      columns: ["estancia_id","servicio_id"]
isOneToOne: false
      referencedRelation: "estancias"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "pendiente_resultados_pendiente_id_estancia_id_fkey"
      columns: ["pendiente_id","estancia_id","servicio_id"]
isOneToOne: false
      referencedRelation: "pendientes"
      referencedColumns: ["id","estancia_id","servicio_id"]
    },{
      foreignKeyName: "pendiente_resultados_pendiente_id_servicio_id_fkey"
      columns: ["pendiente_id","servicio_id"]
isOneToOne: false
      referencedRelation: "pendientes"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "pendiente_resultados_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "pendiente_resultados_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "pendiente_resultados_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "pendiente_resultados_valoracion_id_servicio_id_fkey"
      columns: ["valoracion_id","servicio_id"]
isOneToOne: false
      referencedRelation: "valoraciones"
      referencedColumns: ["id","servicio_id"]
    }
                  ]
                },"pendiente_resultados_agregados": {
                  Row: {
                    "clave_idempotencia": string | null,"creado_en": string,"creado_por": string,"estancia_id": string,"id": string,"pendiente_id": string,"servicio_id": string,"texto": string,"unidad_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "clave_idempotencia"?: string | null,"creado_en"?: string,"creado_por": string,"estancia_id": string,"id"?: string,"pendiente_id": string,"servicio_id": string,"texto": string,"unidad_id": string
                  }
                  Update: {
                    "clave_idempotencia"?: string | null,"creado_en"?: string,"creado_por"?: string,"estancia_id"?: string,"id"?: string,"pendiente_id"?: string,"servicio_id"?: string,"texto"?: string,"unidad_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "pendiente_resultados_agregados_creado_por_servicio_id_fkey"
      columns: ["creado_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "pendiente_resultados_agregados_estancia_id_servicio_id_fkey"
      columns: ["estancia_id","servicio_id"]
isOneToOne: false
      referencedRelation: "estancias"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "pendiente_resultados_agregados_pendiente_id_estancia_id_fkey"
      columns: ["pendiente_id","estancia_id","servicio_id"]
isOneToOne: false
      referencedRelation: "pendientes"
      referencedColumns: ["id","estancia_id","servicio_id"]
    },{
      foreignKeyName: "pendiente_resultados_agregados_pendiente_id_servicio_id_fkey"
      columns: ["pendiente_id","servicio_id"]
isOneToOne: false
      referencedRelation: "pendientes"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "pendiente_resultados_agregados_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "pendiente_resultados_agregados_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "pendiente_resultados_agregados_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"pendiente_serie_cambios": {
                  Row: {
                    "accion": string,"antes": Json | null,"clave_idempotencia": string | null,"despues": Json | null,"en": string,"estancia_id": string,"id": string,"por": string | null,"serie_id": string,"servicio_id": string,"unidad_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "accion": string,"antes"?: Json | null,"clave_idempotencia"?: string | null,"despues"?: Json | null,"en"?: string,"estancia_id": string,"id"?: string,"por"?: string | null,"serie_id": string,"servicio_id": string,"unidad_id": string
                  }
                  Update: {
                    "accion"?: string,"antes"?: Json | null,"clave_idempotencia"?: string | null,"despues"?: Json | null,"en"?: string,"estancia_id"?: string,"id"?: string,"por"?: string | null,"serie_id"?: string,"servicio_id"?: string,"unidad_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "pendiente_serie_cambios_estancia_id_servicio_id_fkey"
      columns: ["estancia_id","servicio_id"]
isOneToOne: false
      referencedRelation: "estancias"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "pendiente_serie_cambios_por_servicio_id_fkey"
      columns: ["por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "pendiente_serie_cambios_serie_id_servicio_id_fkey"
      columns: ["serie_id","servicio_id"]
isOneToOne: false
      referencedRelation: "pendiente_series"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "pendiente_serie_cambios_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "pendiente_serie_cambios_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "pendiente_serie_cambios_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"pendiente_serie_vueltas": {
                  Row: {
                    "actualizado_en": string,"cerrada_en": string | null,"creado_en": string,"estancia_id": string,"id": string,"motivo": string | null,"numero": number,"pendiente_id": string | null,"periodo_desde": string,"periodo_hasta": string,"resultado": string | null,"serie_id": string,"servicio_id": string,"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"cerrada_en"?: string | null,"creado_en"?: string,"estancia_id": string,"id"?: string,"motivo"?: string | null,"numero": number,"pendiente_id"?: string | null,"periodo_desde": string,"periodo_hasta": string,"resultado"?: string | null,"serie_id": string,"servicio_id": string,"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "actualizado_en"?: string,"cerrada_en"?: string | null,"creado_en"?: string,"estancia_id"?: string,"id"?: string,"motivo"?: string | null,"numero"?: number,"pendiente_id"?: string | null,"periodo_desde"?: string,"periodo_hasta"?: string,"resultado"?: string | null,"serie_id"?: string,"servicio_id"?: string,"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "pendiente_serie_vueltas_estancia_id_servicio_id_fkey"
      columns: ["estancia_id","servicio_id"]
isOneToOne: false
      referencedRelation: "estancias"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "pendiente_serie_vueltas_pendiente_id_servicio_id_fkey"
      columns: ["pendiente_id","servicio_id"]
isOneToOne: false
      referencedRelation: "pendientes"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "pendiente_serie_vueltas_serie_id_servicio_id_fkey"
      columns: ["serie_id","servicio_id"]
isOneToOne: false
      referencedRelation: "pendiente_series"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "pendiente_serie_vueltas_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "pendiente_serie_vueltas_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "pendiente_serie_vueltas_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"pendiente_series": {
                  Row: {
                    "actualizado_en": string,"ancla": string,"asignada_a": string | null,"clave_idempotencia": string | null,"creada_en": string,"creada_por": string,"datos": NonNullable<Json>,"del_jefe": boolean,"descripcion": string | null,"estado": string,"estancia_id": string,"exige_foto": boolean,"frecuencia": Database["public"]['Enums']["frecuencia_serie"],"hasta": string,"hasta_fecha": string | null,"id": string,"servicio_id": string,"terminada_en": string | null,"terminada_motivo": string | null,"terminada_por": string | null,"tipo": Database["public"]['Enums']["tipo_pendiente"],"unidad_id": string,"veces": number | null,"version": number,"vigente_desde": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"ancla": string,"asignada_a"?: string | null,"clave_idempotencia"?: string | null,"creada_en"?: string,"creada_por": string,"datos"?: NonNullable<Json>,"del_jefe"?: boolean,"descripcion"?: string | null,"estado"?: string,"estancia_id": string,"exige_foto"?: boolean,"frecuencia"?: Database["public"]['Enums']["frecuencia_serie"],"hasta"?: string,"hasta_fecha"?: string | null,"id"?: string,"servicio_id": string,"terminada_en"?: string | null,"terminada_motivo"?: string | null,"terminada_por"?: string | null,"tipo": Database["public"]['Enums']["tipo_pendiente"],"unidad_id": string,"veces"?: number | null,"version"?: number,"vigente_desde"?: string
                  }
                  Update: {
                    "actualizado_en"?: string,"ancla"?: string,"asignada_a"?: string | null,"clave_idempotencia"?: string | null,"creada_en"?: string,"creada_por"?: string,"datos"?: NonNullable<Json>,"del_jefe"?: boolean,"descripcion"?: string | null,"estado"?: string,"estancia_id"?: string,"exige_foto"?: boolean,"frecuencia"?: Database["public"]['Enums']["frecuencia_serie"],"hasta"?: string,"hasta_fecha"?: string | null,"id"?: string,"servicio_id"?: string,"terminada_en"?: string | null,"terminada_motivo"?: string | null,"terminada_por"?: string | null,"tipo"?: Database["public"]['Enums']["tipo_pendiente"],"unidad_id"?: string,"veces"?: number | null,"version"?: number,"vigente_desde"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "pendiente_series_asignada_a_servicio_id_fkey"
      columns: ["asignada_a","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "pendiente_series_creada_por_servicio_id_fkey"
      columns: ["creada_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "pendiente_series_estancia_id_servicio_id_fkey"
      columns: ["estancia_id","servicio_id"]
isOneToOne: false
      referencedRelation: "estancias"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "pendiente_series_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "pendiente_series_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "pendiente_series_terminada_por_servicio_id_fkey"
      columns: ["terminada_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "pendiente_series_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"pendiente_solicitudes": {
                  Row: {
                    "actualizado_en": string,"clave_idempotencia": string | null,"contestada_en": string | null,"contestada_por": string | null,"creado_en": string,"desde": string,"deshecha_en": string | null,"deshecha_por": string | null,"estancia_id": string,"folio": number | null,"formato_emitido_id": string | null,"heredada_de": string | null,"id": string,"modo": string,"pendiente_id": string,"registrada_por": string,"servicio_id": string,"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"clave_idempotencia"?: string | null,"contestada_en"?: string | null,"contestada_por"?: string | null,"creado_en"?: string,"desde"?: string,"deshecha_en"?: string | null,"deshecha_por"?: string | null,"estancia_id": string,"folio"?: number | null,"formato_emitido_id"?: string | null,"heredada_de"?: string | null,"id"?: string,"modo": string,"pendiente_id": string,"registrada_por": string,"servicio_id": string,"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "actualizado_en"?: string,"clave_idempotencia"?: string | null,"contestada_en"?: string | null,"contestada_por"?: string | null,"creado_en"?: string,"desde"?: string,"deshecha_en"?: string | null,"deshecha_por"?: string | null,"estancia_id"?: string,"folio"?: number | null,"formato_emitido_id"?: string | null,"heredada_de"?: string | null,"id"?: string,"modo"?: string,"pendiente_id"?: string,"registrada_por"?: string,"servicio_id"?: string,"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "pendiente_solicitudes_contestada_por"
      columns: ["contestada_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "pendiente_solicitudes_deshecha_por_servicio_id_fkey"
      columns: ["deshecha_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "pendiente_solicitudes_estancia_id_servicio_id_fkey"
      columns: ["estancia_id","servicio_id"]
isOneToOne: false
      referencedRelation: "estancias"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "pendiente_solicitudes_formato_emitido_id_servicio_id_fkey"
      columns: ["formato_emitido_id","servicio_id"]
isOneToOne: false
      referencedRelation: "formatos_emitidos"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "pendiente_solicitudes_heredada_de_servicio_id_fkey"
      columns: ["heredada_de","servicio_id"]
isOneToOne: false
      referencedRelation: "pendiente_solicitudes"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "pendiente_solicitudes_pendiente_id_servicio_id_fkey"
      columns: ["pendiente_id","servicio_id"]
isOneToOne: false
      referencedRelation: "pendientes"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "pendiente_solicitudes_registrada_por_servicio_id_fkey"
      columns: ["registrada_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "pendiente_solicitudes_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "pendiente_solicitudes_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "pendiente_solicitudes_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"pendiente_tomas": {
                  Row: {
                    "actualizado_en": string,"creado_en": string,"estancia_id": string,"id": string,"origen": string,"pendiente_id": string,"persona_id": string,"servicio_id": string,"soltada_en": string | null,"soltada_motivo": string | null,"tanda_clave": string | null,"tomada_en": string,"ultimo_avance_en": string,"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"creado_en"?: string,"estancia_id": string,"id"?: string,"origen"?: string,"pendiente_id": string,"persona_id": string,"servicio_id": string,"soltada_en"?: string | null,"soltada_motivo"?: string | null,"tanda_clave"?: string | null,"tomada_en"?: string,"ultimo_avance_en"?: string,"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "actualizado_en"?: string,"creado_en"?: string,"estancia_id"?: string,"id"?: string,"origen"?: string,"pendiente_id"?: string,"persona_id"?: string,"servicio_id"?: string,"soltada_en"?: string | null,"soltada_motivo"?: string | null,"tanda_clave"?: string | null,"tomada_en"?: string,"ultimo_avance_en"?: string,"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "pendiente_tomas_estancia_id_servicio_id_fkey"
      columns: ["estancia_id","servicio_id"]
isOneToOne: false
      referencedRelation: "estancias"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "pendiente_tomas_pendiente_id_fkey"
      columns: ["pendiente_id","servicio_id"]
isOneToOne: false
      referencedRelation: "pendientes"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "pendiente_tomas_persona_id_servicio_id_fkey"
      columns: ["persona_id","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "pendiente_tomas_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "pendiente_tomas_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "pendiente_tomas_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"pendientera_presencias": {
                  Row: {
                    "activa_desde": string,"actualizado_en": string,"creado_en": string,"dispositivo": string,"id": string,"persona_id": string,"servicio_id": string,"unidad_id": string,"version": number,"visto_en": string
                  }
                  ComputedFields: never
                  Insert: {
                    "activa_desde"?: string,"actualizado_en"?: string,"creado_en"?: string,"dispositivo": string,"id"?: string,"persona_id": string,"servicio_id": string,"unidad_id": string,"version"?: number,"visto_en"?: string
                  }
                  Update: {
                    "activa_desde"?: string,"actualizado_en"?: string,"creado_en"?: string,"dispositivo"?: string,"id"?: string,"persona_id"?: string,"servicio_id"?: string,"unidad_id"?: string,"version"?: number,"visto_en"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "pendientera_presencias_persona_id_servicio_id_fkey"
      columns: ["persona_id","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "pendientera_presencias_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "pendientera_presencias_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "pendientera_presencias_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"pendientes": {
                  Row: {
                    "actualizado_en": string,"anterior_id": string | null,"cerrado_al_egreso": boolean,"cerrado_en": string | null,"cerrado_por": string | null,"cierre_decision": Database["public"]['Enums']["decision_pendiente"] | null,"cierre_nota": string | null,"creado_en": string,"creado_por": string | null,"datos": NonNullable<Json>,"del_jefe": boolean,"descripcion": string | null,"estado": Database["public"]['Enums']["estado_pendiente"],"estancia_id": string,"guardia_dia": string | null,"guardia_id": string | null,"id": string,"nacio_de": string | null,"nacio_en": string,"origen": Database["public"]['Enums']["origen_pendiente"],"proceso_desde": string,"regla_clave": string | null,"servicio_id": string,"tipo": Database["public"]['Enums']["tipo_pendiente"],"unidad_id": string,"version": number,"visto_en": string | null,"visto_por": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"anterior_id"?: string | null,"cerrado_al_egreso"?: boolean,"cerrado_en"?: string | null,"cerrado_por"?: string | null,"cierre_decision"?: Database["public"]['Enums']["decision_pendiente"] | null,"cierre_nota"?: string | null,"creado_en"?: string,"creado_por"?: string | null,"datos"?: NonNullable<Json>,"del_jefe"?: boolean,"descripcion"?: string | null,"estado"?: Database["public"]['Enums']["estado_pendiente"],"estancia_id": string,"guardia_dia"?: string | null,"guardia_id"?: string | null,"id"?: string,"nacio_de"?: string | null,"nacio_en"?: string,"origen": Database["public"]['Enums']["origen_pendiente"],"proceso_desde"?: string,"regla_clave"?: string | null,"servicio_id": string,"tipo": Database["public"]['Enums']["tipo_pendiente"],"unidad_id": string,"version"?: number,"visto_en"?: string | null,"visto_por"?: string | null
                  }
                  Update: {
                    "actualizado_en"?: string,"anterior_id"?: string | null,"cerrado_al_egreso"?: boolean,"cerrado_en"?: string | null,"cerrado_por"?: string | null,"cierre_decision"?: Database["public"]['Enums']["decision_pendiente"] | null,"cierre_nota"?: string | null,"creado_en"?: string,"creado_por"?: string | null,"datos"?: NonNullable<Json>,"del_jefe"?: boolean,"descripcion"?: string | null,"estado"?: Database["public"]['Enums']["estado_pendiente"],"estancia_id"?: string,"guardia_dia"?: string | null,"guardia_id"?: string | null,"id"?: string,"nacio_de"?: string | null,"nacio_en"?: string,"origen"?: Database["public"]['Enums']["origen_pendiente"],"proceso_desde"?: string,"regla_clave"?: string | null,"servicio_id"?: string,"tipo"?: Database["public"]['Enums']["tipo_pendiente"],"unidad_id"?: string,"version"?: number,"visto_en"?: string | null,"visto_por"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "pendientes_anterior_id_fkey"
      columns: ["anterior_id","servicio_id"]
isOneToOne: false
      referencedRelation: "pendientes"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "pendientes_cerrado_por_servicio_id_fkey"
      columns: ["cerrado_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "pendientes_creado_por_servicio_id_fkey"
      columns: ["creado_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "pendientes_estancia_id_servicio_id_fkey"
      columns: ["estancia_id","servicio_id"]
isOneToOne: false
      referencedRelation: "estancias"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "pendientes_guardia_que_lo_deja"
      columns: ["guardia_id","servicio_id"]
isOneToOne: false
      referencedRelation: "guardias"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "pendientes_nacio_de_fkey"
      columns: ["nacio_de","servicio_id"]
isOneToOne: false
      referencedRelation: "pendientes"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "pendientes_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "pendientes_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "pendientes_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "pendientes_visto_por_fk"
      columns: ["visto_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    }
                  ]
                },"pendientes_vistos": {
                  Row: {
                    "id": string,"pendiente_id": string,"personal_id": string,"servicio_id": string,"unidad_id": string,"visto_en": string
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: string,"pendiente_id": string,"personal_id": string,"servicio_id": string,"unidad_id": string,"visto_en"?: string
                  }
                  Update: {
                    "id"?: string,"pendiente_id"?: string,"personal_id"?: string,"servicio_id"?: string,"unidad_id"?: string,"visto_en"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "pendientes_vistos_pendiente_id_fkey"
      columns: ["pendiente_id","servicio_id"]
isOneToOne: false
      referencedRelation: "pendientes"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "pendientes_vistos_personal_id_servicio_id_fkey"
      columns: ["personal_id","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "pendientes_vistos_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "pendientes_vistos_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "pendientes_vistos_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"personal": {
                  Row: {
                    "activo": boolean,"actualizado_en": string,"auth_user_id": string | null,"creado_en": string,"id": string,"nombre_completo": string,"requiere_segundo_factor": boolean,"servicio_id": string,"telegram_usuario": string | null,"tipo": Database["public"]['Enums']["tipo_personal"],"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "activo"?: boolean,"actualizado_en"?: string,"auth_user_id"?: string | null,"creado_en"?: string,"id"?: string,"nombre_completo": string,"requiere_segundo_factor"?: boolean,"servicio_id": string,"telegram_usuario"?: string | null,"tipo": Database["public"]['Enums']["tipo_personal"],"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "activo"?: boolean,"actualizado_en"?: string,"auth_user_id"?: string | null,"creado_en"?: string,"id"?: string,"nombre_completo"?: string,"requiere_segundo_factor"?: boolean,"servicio_id"?: string,"telegram_usuario"?: string | null,"tipo"?: Database["public"]['Enums']["tipo_personal"],"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "personal_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "personal_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "personal_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"preferencias_apariencia": {
                  Row: {
                    "actualizado_en": string,"apariencia": string,"creado_en": string,"id": string,"intensidad": number,"personal_id": string,"servicio_id": string,"tema_claro": string,"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"apariencia"?: string,"creado_en"?: string,"id"?: string,"intensidad"?: number,"personal_id": string,"servicio_id": string,"tema_claro"?: string,"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "actualizado_en"?: string,"apariencia"?: string,"creado_en"?: string,"id"?: string,"intensidad"?: number,"personal_id"?: string,"servicio_id"?: string,"tema_claro"?: string,"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "preferencias_apariencia_personal_id_servicio_id_fkey"
      columns: ["personal_id","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "preferencias_apariencia_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "preferencias_apariencia_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "preferencias_apariencia_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"prioridad_avisos_vistos": {
                  Row: {
                    "creado_en": string,"desde": string,"id": string,"persona_id": string,"prioridad_id": string,"ronda": number,"servicio_id": string,"unidad_id": string,"visto_en": string
                  }
                  ComputedFields: never
                  Insert: {
                    "creado_en"?: string,"desde": string,"id"?: string,"persona_id": string,"prioridad_id": string,"ronda": number,"servicio_id": string,"unidad_id": string,"visto_en"?: string
                  }
                  Update: {
                    "creado_en"?: string,"desde"?: string,"id"?: string,"persona_id"?: string,"prioridad_id"?: string,"ronda"?: number,"servicio_id"?: string,"unidad_id"?: string,"visto_en"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "prioridad_avisos_vistos_persona_id_servicio_id_fkey"
      columns: ["persona_id","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "prioridad_avisos_vistos_prioridad_id_fkey"
      columns: ["prioridad_id","servicio_id"]
isOneToOne: false
      referencedRelation: "pendiente_prioridades"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "prioridad_avisos_vistos_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "prioridad_avisos_vistos_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "prioridad_avisos_vistos_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"prioridad_no_se_pudo": {
                  Row: {
                    "actualizado_en": string,"atendido_en": string | null,"atendido_por": string | null,"creado_en": string,"decision": string | null,"id": string,"motivo": string,"nota": string | null,"persona_id": string,"prioridad_id": string,"registrado_en": string,"servicio_id": string,"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"atendido_en"?: string | null,"atendido_por"?: string | null,"creado_en"?: string,"decision"?: string | null,"id"?: string,"motivo": string,"nota"?: string | null,"persona_id": string,"prioridad_id": string,"registrado_en"?: string,"servicio_id": string,"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "actualizado_en"?: string,"atendido_en"?: string | null,"atendido_por"?: string | null,"creado_en"?: string,"decision"?: string | null,"id"?: string,"motivo"?: string,"nota"?: string | null,"persona_id"?: string,"prioridad_id"?: string,"registrado_en"?: string,"servicio_id"?: string,"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "prioridad_no_se_pudo_atendido_por_servicio_id_fkey"
      columns: ["atendido_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "prioridad_no_se_pudo_persona_id_servicio_id_fkey"
      columns: ["persona_id","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "prioridad_no_se_pudo_prioridad_id_fkey"
      columns: ["prioridad_id","servicio_id"]
isOneToOne: false
      referencedRelation: "pendiente_prioridades"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "prioridad_no_se_pudo_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "prioridad_no_se_pudo_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "prioridad_no_se_pudo_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"procedimiento_correcciones": {
                  Row: {
                    "antes_cie9": string,"antes_texto": string | null,"cirugia_id": string | null,"cirugia_otro_id": string | null,"corregido_en": string,"corregido_por": string,"id": string,"quedo_cie9": string,"quedo_texto": string | null,"servicio_id": string,"unidad_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "antes_cie9": string,"antes_texto"?: string | null,"cirugia_id"?: string | null,"cirugia_otro_id"?: string | null,"corregido_en"?: string,"corregido_por": string,"id"?: string,"quedo_cie9": string,"quedo_texto"?: string | null,"servicio_id": string,"unidad_id": string
                  }
                  Update: {
                    "antes_cie9"?: string,"antes_texto"?: string | null,"cirugia_id"?: string | null,"cirugia_otro_id"?: string | null,"corregido_en"?: string,"corregido_por"?: string,"id"?: string,"quedo_cie9"?: string,"quedo_texto"?: string | null,"servicio_id"?: string,"unidad_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "procedimiento_correcciones_antes_cie9_fkey"
      columns: ["antes_cie9"]
isOneToOne: false
      referencedRelation: "cat_cie9"
      referencedColumns: ["codigo"]
    },{
      foreignKeyName: "procedimiento_correcciones_cirugia_id_servicio_id_fkey"
      columns: ["cirugia_id","servicio_id"]
isOneToOne: false
      referencedRelation: "cirugias"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "procedimiento_correcciones_cirugia_otro_id_servicio_id_fkey"
      columns: ["cirugia_otro_id","servicio_id"]
isOneToOne: false
      referencedRelation: "cirugias_otros_servicios"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "procedimiento_correcciones_corregido_por_unidad_id_fkey"
      columns: ["corregido_por","unidad_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "procedimiento_correcciones_quedo_cie9_fkey"
      columns: ["quedo_cie9"]
isOneToOne: false
      referencedRelation: "cat_cie9"
      referencedColumns: ["codigo"]
    },{
      foreignKeyName: "procedimiento_correcciones_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "procedimiento_correcciones_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"programacion_cambios": {
                  Row: {
                    "antes": Json | null,"deshace_lote": string | null,"despues": Json | null,"en": string,"id": string,"lote": string,"motivo": string | null,"orden": number,"por": string | null,"programacion_id": string,"servicio_id": string,"tipo": string,"tras_cierre_colegiada": boolean,"tras_publicar": boolean,"unidad_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "antes"?: Json | null,"deshace_lote"?: string | null,"despues"?: Json | null,"en"?: string,"id"?: string,"lote": string,"motivo"?: string | null,"orden"?: never,"por"?: string | null,"programacion_id": string,"servicio_id": string,"tipo": string,"tras_cierre_colegiada"?: boolean,"tras_publicar"?: boolean,"unidad_id": string
                  }
                  Update: {
                    "antes"?: Json | null,"deshace_lote"?: string | null,"despues"?: Json | null,"en"?: string,"id"?: string,"lote"?: string,"motivo"?: string | null,"orden"?: never,"por"?: string | null,"programacion_id"?: string,"servicio_id"?: string,"tipo"?: string,"tras_cierre_colegiada"?: boolean,"tras_publicar"?: boolean,"unidad_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "programacion_cambios_por_fkey"
      columns: ["por"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "programacion_cambios_por_fkey"
      columns: ["por"]
isOneToOne: false
      referencedRelation: "personal_lista"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "programacion_cambios_programacion_id_servicio_id_fkey"
      columns: ["programacion_id","servicio_id"]
isOneToOne: false
      referencedRelation: "programaciones_quirofano"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "programacion_cambios_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "programacion_cambios_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"programaciones_directas": {
                  Row: {
                    "actualizado_en": string,"cirugia_id": string | null,"clave_idempotencia": string | null,"deshecha_en": string | null,"deshecha_por": string | null,"estancia_id": string,"faltaba": NonNullable<Json>,"id": string,"puesta_en": string,"puesta_por": string,"servicio_id": string,"terminada_en": string | null,"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"cirugia_id"?: string | null,"clave_idempotencia"?: string | null,"deshecha_en"?: string | null,"deshecha_por"?: string | null,"estancia_id": string,"faltaba": NonNullable<Json>,"id"?: string,"puesta_en"?: string,"puesta_por": string,"servicio_id": string,"terminada_en"?: string | null,"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "actualizado_en"?: string,"cirugia_id"?: string | null,"clave_idempotencia"?: string | null,"deshecha_en"?: string | null,"deshecha_por"?: string | null,"estancia_id"?: string,"faltaba"?: NonNullable<Json>,"id"?: string,"puesta_en"?: string,"puesta_por"?: string,"servicio_id"?: string,"terminada_en"?: string | null,"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "programaciones_directas_cirugia_id_servicio_id_fkey"
      columns: ["cirugia_id","servicio_id"]
isOneToOne: false
      referencedRelation: "cirugias"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "programaciones_directas_deshecha_por_servicio_id_fkey"
      columns: ["deshecha_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "programaciones_directas_estancia_id_servicio_id_fkey"
      columns: ["estancia_id","servicio_id"]
isOneToOne: false
      referencedRelation: "estancias"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "programaciones_directas_puesta_por_servicio_id_fkey"
      columns: ["puesta_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "programaciones_directas_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "programaciones_directas_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "programaciones_directas_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"programaciones_guardadas": {
                  Row: {
                    "cirugias": number,"contenido": NonNullable<Json>,"fecha": string,"forma": number,"id": string,"programado_para": string,"servicio_id": string,"tomado_en": string,"unidad_id": string,"zona_horaria": string
                  }
                  ComputedFields: never
                  Insert: {
                    "cirugias": number,"contenido": NonNullable<Json>,"fecha": string,"forma"?: number,"id"?: string,"programado_para": string,"servicio_id": string,"tomado_en": string,"unidad_id": string,"zona_horaria": string
                  }
                  Update: {
                    "cirugias"?: number,"contenido"?: NonNullable<Json>,"fecha"?: string,"forma"?: number,"id"?: string,"programado_para"?: string,"servicio_id"?: string,"tomado_en"?: string,"unidad_id"?: string,"zona_horaria"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "programaciones_guardadas_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    }
                  ]
                },"programaciones_quirofano": {
                  Row: {
                    "aceptacion": string | null,"actualizado_en": string,"autorizacion": string | null,"cambio_tras_publicar_en": string | null,"ciclo_id": string | null,"cirugia_id": string | null,"cirugia_otro_id": string | null,"clave_idempotencia": string | null,"colocada_en": string | null,"colocada_por": string | null,"creado_en": string,"duracion_min": number | null,"espacio": number | null,"estado": Database["public"]['Enums']["estado_programacion"],"fecha": string,"fin": string,"forzada": boolean,"hora_fija": boolean,"id": string,"inicio": string,"liberada_en": string | null,"liberada_motivo": Database["public"]['Enums']["fin_programacion"] | null,"origen": string,"programada_en": string,"programada_por": string | null,"sala_id": string,"servicio_hospital_id": string,"servicio_id": string,"turno": Database["public"]['Enums']["turno_quirurgico"] | null,"turno_completo": boolean,"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "aceptacion"?: string | null,"actualizado_en"?: string,"autorizacion"?: string | null,"cambio_tras_publicar_en"?: string | null,"ciclo_id"?: string | null,"cirugia_id"?: string | null,"cirugia_otro_id"?: string | null,"clave_idempotencia"?: string | null,"colocada_en"?: string | null,"colocada_por"?: string | null,"creado_en"?: string,"duracion_min"?: never,"espacio"?: number | null,"estado": Database["public"]['Enums']["estado_programacion"],"fecha": string,"fin": string,"forzada"?: boolean,"hora_fija"?: boolean,"id"?: string,"inicio": string,"liberada_en"?: string | null,"liberada_motivo"?: Database["public"]['Enums']["fin_programacion"] | null,"origen"?: string,"programada_en"?: string,"programada_por"?: string | null,"sala_id": string,"servicio_hospital_id": string,"servicio_id": string,"turno"?: Database["public"]['Enums']["turno_quirurgico"] | null,"turno_completo"?: boolean,"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "aceptacion"?: string | null,"actualizado_en"?: string,"autorizacion"?: string | null,"cambio_tras_publicar_en"?: string | null,"ciclo_id"?: string | null,"cirugia_id"?: string | null,"cirugia_otro_id"?: string | null,"clave_idempotencia"?: string | null,"colocada_en"?: string | null,"colocada_por"?: string | null,"creado_en"?: string,"duracion_min"?: never,"espacio"?: number | null,"estado"?: Database["public"]['Enums']["estado_programacion"],"fecha"?: string,"fin"?: string,"forzada"?: boolean,"hora_fija"?: boolean,"id"?: string,"inicio"?: string,"liberada_en"?: string | null,"liberada_motivo"?: Database["public"]['Enums']["fin_programacion"] | null,"origen"?: string,"programada_en"?: string,"programada_por"?: string | null,"sala_id"?: string,"servicio_hospital_id"?: string,"servicio_id"?: string,"turno"?: Database["public"]['Enums']["turno_quirurgico"] | null,"turno_completo"?: boolean,"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "programaciones_ciclo_de_la_unidad"
      columns: ["ciclo_id","unidad_id"]
isOneToOne: false
      referencedRelation: "colegiada_ciclos"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "programaciones_quirofano_cirugia_id_servicio_id_fkey"
      columns: ["cirugia_id","servicio_id"]
isOneToOne: false
      referencedRelation: "cirugias"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "programaciones_quirofano_cirugia_otro_id_servicio_id_fkey"
      columns: ["cirugia_otro_id","servicio_id"]
isOneToOne: false
      referencedRelation: "cirugias_otros_servicios"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "programaciones_quirofano_colocada_por_fkey"
      columns: ["colocada_por"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "programaciones_quirofano_colocada_por_fkey"
      columns: ["colocada_por"]
isOneToOne: false
      referencedRelation: "personal_lista"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "programaciones_quirofano_programada_por_fkey"
      columns: ["programada_por"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "programaciones_quirofano_programada_por_fkey"
      columns: ["programada_por"]
isOneToOne: false
      referencedRelation: "personal_lista"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "programaciones_quirofano_sala_id_unidad_id_fkey"
      columns: ["sala_id","unidad_id"]
isOneToOne: false
      referencedRelation: "salas"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "programaciones_quirofano_servicio_hospital_id_unidad_id_fkey"
      columns: ["servicio_hospital_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios_hospital"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "programaciones_quirofano_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "programaciones_quirofano_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"programar_detenciones": {
                  Row: {
                    "clave_idempotencia": string | null,"creado_en": string,"creado_por": string | null,"estancia_id": string,"id": string,"motivo": string,"pendiente_creado": boolean,"pendiente_id": string | null,"programar_id": string,"servicio_id": string,"terminada_en": string | null,"terminada_nota": string | null,"terminada_por": string | null,"texto": string | null,"unidad_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "clave_idempotencia"?: string | null,"creado_en"?: string,"creado_por"?: string | null,"estancia_id": string,"id"?: string,"motivo": string,"pendiente_creado"?: boolean,"pendiente_id"?: string | null,"programar_id": string,"servicio_id": string,"terminada_en"?: string | null,"terminada_nota"?: string | null,"terminada_por"?: string | null,"texto"?: string | null,"unidad_id": string
                  }
                  Update: {
                    "clave_idempotencia"?: string | null,"creado_en"?: string,"creado_por"?: string | null,"estancia_id"?: string,"id"?: string,"motivo"?: string,"pendiente_creado"?: boolean,"pendiente_id"?: string | null,"programar_id"?: string,"servicio_id"?: string,"terminada_en"?: string | null,"terminada_nota"?: string | null,"terminada_por"?: string | null,"texto"?: string | null,"unidad_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "programar_detenciones_creado_por_servicio_id_fkey"
      columns: ["creado_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "programar_detenciones_estancia_id_servicio_id_fkey"
      columns: ["estancia_id","servicio_id"]
isOneToOne: false
      referencedRelation: "estancias"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "programar_detenciones_pendiente_id_servicio_id_fkey"
      columns: ["pendiente_id","servicio_id"]
isOneToOne: false
      referencedRelation: "pendientes"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "programar_detenciones_programar_id_servicio_id_fkey"
      columns: ["programar_id","servicio_id"]
isOneToOne: false
      referencedRelation: "pendientes"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "programar_detenciones_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "programar_detenciones_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "programar_detenciones_terminada_por_servicio_id_fkey"
      columns: ["terminada_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "programar_detenciones_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"programar_eventos": {
                  Row: {
                    "creado_en": string,"creado_por": string | null,"deshace_id": string | null,"estancia_id": string,"faltantes": (string)[],"id": string,"motivos": (string)[],"origen": string,"otro_texto": string | null,"pendiente_id": string,"pendientes_creados": (string)[],"pidio": string | null,"pidio_otro": string | null,"secuencia": number,"servicio_id": string,"tipo": string,"unidad_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "creado_en"?: string,"creado_por"?: string | null,"deshace_id"?: string | null,"estancia_id": string,"faltantes"?: (string)[],"id"?: string,"motivos"?: (string)[],"origen": string,"otro_texto"?: string | null,"pendiente_id": string,"pendientes_creados"?: (string)[],"pidio"?: string | null,"pidio_otro"?: string | null,"secuencia"?: never,"servicio_id": string,"tipo": string,"unidad_id": string
                  }
                  Update: {
                    "creado_en"?: string,"creado_por"?: string | null,"deshace_id"?: string | null,"estancia_id"?: string,"faltantes"?: (string)[],"id"?: string,"motivos"?: (string)[],"origen"?: string,"otro_texto"?: string | null,"pendiente_id"?: string,"pendientes_creados"?: (string)[],"pidio"?: string | null,"pidio_otro"?: string | null,"secuencia"?: never,"servicio_id"?: string,"tipo"?: string,"unidad_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "programar_eventos_creado_por_servicio_id_fkey"
      columns: ["creado_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "programar_eventos_deshace_id_fkey"
      columns: ["deshace_id","servicio_id"]
isOneToOne: false
      referencedRelation: "programar_eventos"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "programar_eventos_estancia_id_servicio_id_fkey"
      columns: ["estancia_id","servicio_id"]
isOneToOne: false
      referencedRelation: "estancias"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "programar_eventos_pendiente_id_fkey"
      columns: ["pendiente_id","servicio_id"]
isOneToOne: false
      referencedRelation: "pendientes"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "programar_eventos_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "programar_eventos_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "programar_eventos_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"proteccion_guardados": {
                  Row: {
                    "activo": boolean,"actualizado_en": string,"creado_en": string,"modulo": string,"servicio_id": string,"unidad_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "activo"?: boolean,"actualizado_en"?: string,"creado_en"?: string,"modulo": string,"servicio_id": string,"unidad_id": string
                  }
                  Update: {
                    "activo"?: boolean,"actualizado_en"?: string,"creado_en"?: string,"modulo"?: string,"servicio_id"?: string,"unidad_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "proteccion_guardados_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    }
                  ]
                },"protocolo_excepciones": {
                  Row: {
                    "actualizado_en": string,"clave_idempotencia": string | null,"deshecha_en": string | null,"deshecha_por": string | null,"estancia_id": string,"faltaba": NonNullable<Json>,"id": string,"motivo": string,"nota": string | null,"puesta_en": string,"puesta_por": string,"servicio_id": string,"terminada_en": string | null,"terminada_nota": string | null,"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"clave_idempotencia"?: string | null,"deshecha_en"?: string | null,"deshecha_por"?: string | null,"estancia_id": string,"faltaba": NonNullable<Json>,"id"?: string,"motivo": string,"nota"?: string | null,"puesta_en"?: string,"puesta_por": string,"servicio_id": string,"terminada_en"?: string | null,"terminada_nota"?: string | null,"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "actualizado_en"?: string,"clave_idempotencia"?: string | null,"deshecha_en"?: string | null,"deshecha_por"?: string | null,"estancia_id"?: string,"faltaba"?: NonNullable<Json>,"id"?: string,"motivo"?: string,"nota"?: string | null,"puesta_en"?: string,"puesta_por"?: string,"servicio_id"?: string,"terminada_en"?: string | null,"terminada_nota"?: string | null,"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "protocolo_excepciones_deshecha_por_servicio_id_fkey"
      columns: ["deshecha_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "protocolo_excepciones_estancia_id_servicio_id_fkey"
      columns: ["estancia_id","servicio_id"]
isOneToOne: false
      referencedRelation: "estancias"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "protocolo_excepciones_puesta_por_servicio_id_fkey"
      columns: ["puesta_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "protocolo_excepciones_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "protocolo_excepciones_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "protocolo_excepciones_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"protocolo_inicios": {
                  Row: {
                    "actualizado_en": string,"cerrados": (string)[],"clave_idempotencia": string | null,"creado_en": string,"creados": (string)[],"deshecho_en": string | null,"deshecho_por": string | null,"estado_manual_previo": boolean,"estado_motivo_previo": string | null,"estado_previo": Database["public"]['Enums']["estado_estancia"],"estancia_id": string,"id": string,"iniciado_en": string,"iniciado_por": string,"material": string | null,"material_previo": Json | null,"omitidos": (string)[],"pedidos": (string)[],"prealta_hasta_previa": string | null,"requeria_protocolo": boolean,"servicio_id": string,"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"cerrados"?: (string)[],"clave_idempotencia"?: string | null,"creado_en"?: string,"creados"?: (string)[],"deshecho_en"?: string | null,"deshecho_por"?: string | null,"estado_manual_previo": boolean,"estado_motivo_previo"?: string | null,"estado_previo": Database["public"]['Enums']["estado_estancia"],"estancia_id": string,"id"?: string,"iniciado_en"?: string,"iniciado_por": string,"material"?: string | null,"material_previo"?: Json | null,"omitidos"?: (string)[],"pedidos"?: (string)[],"prealta_hasta_previa"?: string | null,"requeria_protocolo": boolean,"servicio_id": string,"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "actualizado_en"?: string,"cerrados"?: (string)[],"clave_idempotencia"?: string | null,"creado_en"?: string,"creados"?: (string)[],"deshecho_en"?: string | null,"deshecho_por"?: string | null,"estado_manual_previo"?: boolean,"estado_motivo_previo"?: string | null,"estado_previo"?: Database["public"]['Enums']["estado_estancia"],"estancia_id"?: string,"id"?: string,"iniciado_en"?: string,"iniciado_por"?: string,"material"?: string | null,"material_previo"?: Json | null,"omitidos"?: (string)[],"pedidos"?: (string)[],"prealta_hasta_previa"?: string | null,"requeria_protocolo"?: boolean,"servicio_id"?: string,"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "protocolo_inicios_deshecho_por_servicio_id_fkey"
      columns: ["deshecho_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "protocolo_inicios_estancia_id_servicio_id_fkey"
      columns: ["estancia_id","servicio_id"]
isOneToOne: false
      referencedRelation: "estancias"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "protocolo_inicios_iniciado_por_servicio_id_fkey"
      columns: ["iniciado_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "protocolo_inicios_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "protocolo_inicios_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "protocolo_inicios_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"proveedores_miembros": {
                  Row: {
                    "actualizado_en": string,"creado_en": string,"creado_por": string | null,"empresa_nombre": string,"personal_id": string,"referencia_externa": string | null,"servicio_id": string,"tipo": Database["public"]['Enums']["tipo_personal"],"unidad_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"creado_en"?: string,"creado_por"?: string | null,"empresa_nombre": string,"personal_id": string,"referencia_externa"?: string | null,"servicio_id": string,"tipo"?: Database["public"]['Enums']["tipo_personal"],"unidad_id": string
                  }
                  Update: {
                    "actualizado_en"?: string,"creado_en"?: string,"creado_por"?: string | null,"empresa_nombre"?: string,"personal_id"?: string,"referencia_externa"?: string | null,"servicio_id"?: string,"tipo"?: Database["public"]['Enums']["tipo_personal"],"unidad_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "proveedores_miembros_creado_por_servicio_id_fkey"
      columns: ["creado_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "proveedores_miembros_personal_id_servicio_id_tipo_fkey"
      columns: ["personal_id","servicio_id","tipo"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id","tipo"]
    },{
      foreignKeyName: "proveedores_miembros_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "proveedores_miembros_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"publicaciones_dia": {
                  Row: {
                    "contenido": NonNullable<Json>,"fecha": string,"huella": string,"id": string,"publicada_en": string,"publicada_por": string | null,"servicio_id": string,"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "contenido": NonNullable<Json>,"fecha": string,"huella": string,"id"?: string,"publicada_en"?: string,"publicada_por"?: string | null,"servicio_id": string,"unidad_id": string,"version": number
                  }
                  Update: {
                    "contenido"?: NonNullable<Json>,"fecha"?: string,"huella"?: string,"id"?: string,"publicada_en"?: string,"publicada_por"?: string | null,"servicio_id"?: string,"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "publicaciones_dia_publicada_por_servicio_id_fkey"
      columns: ["publicada_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "publicaciones_dia_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "publicaciones_dia_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"quirofano_turnos": {
                  Row: {
                    "actualizado_en": string,"creado_en": string,"fin": string,"id": string,"inicio": string,"servicio_id": string,"turno": Database["public"]['Enums']["turno_quirurgico"],"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"creado_en"?: string,"fin": string,"id"?: string,"inicio": string,"servicio_id": string,"turno": Database["public"]['Enums']["turno_quirurgico"],"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "actualizado_en"?: string,"creado_en"?: string,"fin"?: string,"id"?: string,"inicio"?: string,"servicio_id"?: string,"turno"?: Database["public"]['Enums']["turno_quirurgico"],"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "quirofano_turnos_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "quirofano_turnos_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"quirofano_unidad": {
                  Row: {
                    "actualizado_en": string,"creado_en": string,"enlace_envio_automatico": boolean,"espacios_por_turno": number,"extra_si_sobran_min": number,"id": string,"preparacion_min": number,"servicio_id": string,"tiempo_sala_min": number,"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"creado_en"?: string,"enlace_envio_automatico"?: boolean,"espacios_por_turno"?: number,"extra_si_sobran_min"?: number,"id"?: string,"preparacion_min"?: number,"servicio_id": string,"tiempo_sala_min"?: number,"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "actualizado_en"?: string,"creado_en"?: string,"enlace_envio_automatico"?: boolean,"espacios_por_turno"?: number,"extra_si_sobran_min"?: number,"id"?: string,"preparacion_min"?: number,"servicio_id"?: string,"tiempo_sala_min"?: number,"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "quirofano_unidad_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "quirofano_unidad_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: true
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"reglas_residentes": {
                  Row: {
                    "actualizado_en": string,"creado_en": string,"dias_periodo": number,"grado_alto": string | null,"minimo_guardia": number,"periodos": number,"servicio_id": string,"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"creado_en"?: string,"dias_periodo": number,"grado_alto"?: string | null,"minimo_guardia": number,"periodos": number,"servicio_id": string,"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "actualizado_en"?: string,"creado_en"?: string,"dias_periodo"?: number,"grado_alto"?: string | null,"minimo_guardia"?: number,"periodos"?: number,"servicio_id"?: string,"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "reglas_residentes_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    }
                  ]
                },"residentes": {
                  Row: {
                    "actualizado_en": string,"creado_en": string,"fin_rotacion": string | null,"grado": string | null,"inicio_rotacion": string | null,"matricula": string | null,"personal_id": string,"rotante": boolean,"servicio_id": string,"tipo": Database["public"]['Enums']["tipo_personal"],"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"creado_en"?: string,"fin_rotacion"?: string | null,"grado"?: string | null,"inicio_rotacion"?: string | null,"matricula"?: string | null,"personal_id": string,"rotante"?: boolean,"servicio_id": string,"tipo"?: Database["public"]['Enums']["tipo_personal"],"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "actualizado_en"?: string,"creado_en"?: string,"fin_rotacion"?: string | null,"grado"?: string | null,"inicio_rotacion"?: string | null,"matricula"?: string | null,"personal_id"?: string,"rotante"?: boolean,"servicio_id"?: string,"tipo"?: Database["public"]['Enums']["tipo_personal"],"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "residentes_personal"
      columns: ["personal_id","servicio_id","tipo"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id","tipo"]
    },{
      foreignKeyName: "residentes_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "residentes_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "residentes_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"rol_tratante": {
                  Row: {
                    "actualizado_en": string,"estancia_id": string | null,"servicio_id": string,"ultimo_orden": number | null,"ultimo_personal_id": string | null,"unidad_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"estancia_id"?: string | null,"servicio_id": string,"ultimo_orden"?: number | null,"ultimo_personal_id"?: string | null,"unidad_id": string
                  }
                  Update: {
                    "actualizado_en"?: string,"estancia_id"?: string | null,"servicio_id"?: string,"ultimo_orden"?: number | null,"ultimo_personal_id"?: string | null,"unidad_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "rol_tratante_estancia_id_servicio_id_fkey"
      columns: ["estancia_id","servicio_id"]
isOneToOne: false
      referencedRelation: "estancias"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "rol_tratante_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: true
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "rol_tratante_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "rol_tratante_ultimo_personal_id_servicio_id_fkey"
      columns: ["ultimo_personal_id","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "rol_tratante_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"rotaciones_residente": {
                  Row: {
                    "actualizado_en": string,"anulado_en": string | null,"creado_en": string,"fin": string,"id": string,"inicio": string | null,"residente_id": string,"servicio_id": string,"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"anulado_en"?: string | null,"creado_en"?: string,"fin": string,"id"?: string,"inicio"?: string | null,"residente_id": string,"servicio_id": string,"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "actualizado_en"?: string,"anulado_en"?: string | null,"creado_en"?: string,"fin"?: string,"id"?: string,"inicio"?: string | null,"residente_id"?: string,"servicio_id"?: string,"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "rotaciones_residente_residente_id_servicio_id_fkey"
      columns: ["residente_id","servicio_id"]
isOneToOne: false
      referencedRelation: "residentes"
      referencedColumns: ["personal_id","servicio_id"]
    },{
      foreignKeyName: "rotaciones_residente_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    }
                  ]
                },"sala_excepciones": {
                  Row: {
                    "actualizado_en": string,"anulada_en": string | null,"asignacion": Database["public"]['Enums']["asignacion_tramo"],"creada_por": string | null,"creado_en": string,"fecha": string,"id": string,"motivo": string | null,"sala_id": string,"servicio_hospital_id": string | null,"servicio_id": string,"turno": Database["public"]['Enums']["turno_quirurgico"] | null,"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"anulada_en"?: string | null,"asignacion": Database["public"]['Enums']["asignacion_tramo"],"creada_por"?: string | null,"creado_en"?: string,"fecha": string,"id"?: string,"motivo"?: string | null,"sala_id": string,"servicio_hospital_id"?: string | null,"servicio_id": string,"turno"?: Database["public"]['Enums']["turno_quirurgico"] | null,"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "actualizado_en"?: string,"anulada_en"?: string | null,"asignacion"?: Database["public"]['Enums']["asignacion_tramo"],"creada_por"?: string | null,"creado_en"?: string,"fecha"?: string,"id"?: string,"motivo"?: string | null,"sala_id"?: string,"servicio_hospital_id"?: string | null,"servicio_id"?: string,"turno"?: Database["public"]['Enums']["turno_quirurgico"] | null,"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "sala_excepciones_creada_por_fkey"
      columns: ["creada_por"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sala_excepciones_creada_por_fkey"
      columns: ["creada_por"]
isOneToOne: false
      referencedRelation: "personal_lista"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sala_excepciones_sala_id_unidad_id_fkey"
      columns: ["sala_id","unidad_id"]
isOneToOne: false
      referencedRelation: "salas"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "sala_excepciones_servicio_hospital_id_unidad_id_fkey"
      columns: ["servicio_hospital_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios_hospital"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "sala_excepciones_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "sala_excepciones_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"sala_semana_tipo": {
                  Row: {
                    "actualizado_en": string,"asignacion": Database["public"]['Enums']["asignacion_tramo"],"creado_en": string,"dia_semana": number,"id": string,"sala_id": string,"servicio_hospital_id": string | null,"servicio_id": string,"turno": Database["public"]['Enums']["turno_quirurgico"],"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"asignacion": Database["public"]['Enums']["asignacion_tramo"],"creado_en"?: string,"dia_semana": number,"id"?: string,"sala_id": string,"servicio_hospital_id"?: string | null,"servicio_id": string,"turno": Database["public"]['Enums']["turno_quirurgico"],"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "actualizado_en"?: string,"asignacion"?: Database["public"]['Enums']["asignacion_tramo"],"creado_en"?: string,"dia_semana"?: number,"id"?: string,"sala_id"?: string,"servicio_hospital_id"?: string | null,"servicio_id"?: string,"turno"?: Database["public"]['Enums']["turno_quirurgico"],"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "sala_semana_tipo_sala_id_unidad_id_fkey"
      columns: ["sala_id","unidad_id"]
isOneToOne: false
      referencedRelation: "salas"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "sala_semana_tipo_servicio_hospital_id_unidad_id_fkey"
      columns: ["servicio_hospital_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios_hospital"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "sala_semana_tipo_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "sala_semana_tipo_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"sala_servicios_permitidos": {
                  Row: {
                    "actualizado_en": string,"anulado_en": string | null,"creado_en": string,"id": string,"sala_id": string,"servicio_hospital_id": string,"servicio_id": string,"unidad_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"anulado_en"?: string | null,"creado_en"?: string,"id"?: string,"sala_id": string,"servicio_hospital_id": string,"servicio_id": string,"unidad_id": string
                  }
                  Update: {
                    "actualizado_en"?: string,"anulado_en"?: string | null,"creado_en"?: string,"id"?: string,"sala_id"?: string,"servicio_hospital_id"?: string,"servicio_id"?: string,"unidad_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "sala_servicios_permitidos_sala_id_unidad_id_fkey"
      columns: ["sala_id","unidad_id"]
isOneToOne: false
      referencedRelation: "salas"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "sala_servicios_permitidos_servicio_hospital_id_unidad_id_fkey"
      columns: ["servicio_hospital_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios_hospital"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "sala_servicios_permitidos_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "sala_servicios_permitidos_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"salas": {
                  Row: {
                    "actualizado_en": string,"admite": Database["public"]['Enums']["admite_sala"],"creado_en": string,"fija_servicio_hospital_id": string | null,"id": string,"nombre": string,"ofrece_huecos": boolean,"ofrece_libres": boolean,"opera_fin_de_semana": boolean,"orden": number,"quitada_en": string | null,"servicio_id": string,"turnos": (Database["public"]['Enums']["turno_quirurgico"])[],"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"admite"?: Database["public"]['Enums']["admite_sala"],"creado_en"?: string,"fija_servicio_hospital_id"?: string | null,"id"?: string,"nombre": string,"ofrece_huecos"?: boolean,"ofrece_libres"?: boolean,"opera_fin_de_semana"?: boolean,"orden"?: number,"quitada_en"?: string | null,"servicio_id": string,"turnos"?: (Database["public"]['Enums']["turno_quirurgico"])[],"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "actualizado_en"?: string,"admite"?: Database["public"]['Enums']["admite_sala"],"creado_en"?: string,"fija_servicio_hospital_id"?: string | null,"id"?: string,"nombre"?: string,"ofrece_huecos"?: boolean,"ofrece_libres"?: boolean,"opera_fin_de_semana"?: boolean,"orden"?: number,"quitada_en"?: string | null,"servicio_id"?: string,"turnos"?: (Database["public"]['Enums']["turno_quirurgico"])[],"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "salas_fija_servicio_hospital_id_unidad_id_fkey"
      columns: ["fija_servicio_hospital_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios_hospital"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "salas_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "salas_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"salidas_de_unidad": {
                  Row: {
                    "cama_al_regresar": string | null,"cama_liberada": string | null,"cama_liberada_en": string | null,"cama_liberada_por": string | null,"cerrada_en": string | null,"cerrada_por": string | null,"cierre": Database["public"]['Enums']["cierre_salida_unidad"] | null,"cierre_registrado_en": string | null,"clave_liberacion": string | null,"clave_regreso": string | null,"clave_salida": string | null,"creado_en": string,"creado_por": string | null,"destino": string,"estancia_id": string,"id": string,"motivo": Database["public"]['Enums']["motivo_salida_unidad"],"motivo_texto": string | null,"salio_en": string,"secuencia": number,"servicio_id": string,"unidad_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "cama_al_regresar"?: string | null,"cama_liberada"?: string | null,"cama_liberada_en"?: string | null,"cama_liberada_por"?: string | null,"cerrada_en"?: string | null,"cerrada_por"?: string | null,"cierre"?: Database["public"]['Enums']["cierre_salida_unidad"] | null,"cierre_registrado_en"?: string | null,"clave_liberacion"?: string | null,"clave_regreso"?: string | null,"clave_salida"?: string | null,"creado_en"?: string,"creado_por"?: string | null,"destino": string,"estancia_id": string,"id"?: string,"motivo": Database["public"]['Enums']["motivo_salida_unidad"],"motivo_texto"?: string | null,"salio_en": string,"secuencia"?: never,"servicio_id": string,"unidad_id": string
                  }
                  Update: {
                    "cama_al_regresar"?: string | null,"cama_liberada"?: string | null,"cama_liberada_en"?: string | null,"cama_liberada_por"?: string | null,"cerrada_en"?: string | null,"cerrada_por"?: string | null,"cierre"?: Database["public"]['Enums']["cierre_salida_unidad"] | null,"cierre_registrado_en"?: string | null,"clave_liberacion"?: string | null,"clave_regreso"?: string | null,"clave_salida"?: string | null,"creado_en"?: string,"creado_por"?: string | null,"destino"?: string,"estancia_id"?: string,"id"?: string,"motivo"?: Database["public"]['Enums']["motivo_salida_unidad"],"motivo_texto"?: string | null,"salio_en"?: string,"secuencia"?: never,"servicio_id"?: string,"unidad_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "salidas_de_unidad_cama_liberada_por_servicio_id_fkey"
      columns: ["cama_liberada_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "salidas_de_unidad_cerrada_por_servicio_id_fkey"
      columns: ["cerrada_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "salidas_de_unidad_creado_por_servicio_id_fkey"
      columns: ["creado_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "salidas_de_unidad_estancia_id_servicio_id_fkey"
      columns: ["estancia_id","servicio_id"]
isOneToOne: false
      referencedRelation: "estancias"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "salidas_de_unidad_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "salidas_de_unidad_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "salidas_de_unidad_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"salidas_operado": {
                  Row: {
                    "cirugia_id": string,"creado_en": string,"creado_por": string | null,"estancia_id": string,"id": string,"motivo": string | null,"salida": Database["public"]['Enums']["salida_operado"],"secuencia": number,"servicio_id": string,"unidad_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "cirugia_id": string,"creado_en"?: string,"creado_por"?: string | null,"estancia_id": string,"id"?: string,"motivo"?: string | null,"salida": Database["public"]['Enums']["salida_operado"],"secuencia"?: never,"servicio_id": string,"unidad_id": string
                  }
                  Update: {
                    "cirugia_id"?: string,"creado_en"?: string,"creado_por"?: string | null,"estancia_id"?: string,"id"?: string,"motivo"?: string | null,"salida"?: Database["public"]['Enums']["salida_operado"],"secuencia"?: never,"servicio_id"?: string,"unidad_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "salidas_operado_cirugia_id_fkey"
      columns: ["cirugia_id","servicio_id"]
isOneToOne: false
      referencedRelation: "cirugias"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "salidas_operado_creado_por_servicio_id_fkey"
      columns: ["creado_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "salidas_operado_estancia_id_servicio_id_fkey"
      columns: ["estancia_id","servicio_id"]
isOneToOne: false
      referencedRelation: "estancias"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "salidas_operado_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "salidas_operado_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "salidas_operado_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"servicios": {
                  Row: {
                    "activo": boolean,"actualizado_en": string,"clave": string,"creado_en": string,"id": string,"nombre": string,"unidad_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "activo"?: boolean,"actualizado_en"?: string,"clave": string,"creado_en"?: string,"id"?: string,"nombre": string,"unidad_id": string
                  }
                  Update: {
                    "activo"?: boolean,"actualizado_en"?: string,"clave"?: string,"creado_en"?: string,"id"?: string,"nombre"?: string,"unidad_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "servicios_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"servicios_hospital": {
                  Row: {
                    "abreviatura": string,"actualizado_en": string,"color": number,"creado_en": string,"de_fabrica": boolean,"icono": string | null,"id": string,"nombre": string,"opera": boolean,"orden": number,"quitado_en": string | null,"responde_compromisos": boolean,"servicio_argus_id": string | null,"servicio_id": string,"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "abreviatura": string,"actualizado_en"?: string,"color": number,"creado_en"?: string,"de_fabrica"?: boolean,"icono"?: string | null,"id"?: string,"nombre": string,"opera": boolean,"orden"?: number,"quitado_en"?: string | null,"responde_compromisos"?: boolean,"servicio_argus_id"?: string | null,"servicio_id": string,"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "abreviatura"?: string,"actualizado_en"?: string,"color"?: number,"creado_en"?: string,"de_fabrica"?: boolean,"icono"?: string | null,"id"?: string,"nombre"?: string,"opera"?: boolean,"orden"?: number,"quitado_en"?: string | null,"responde_compromisos"?: boolean,"servicio_argus_id"?: string | null,"servicio_id"?: string,"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "servicios_hospital_servicio_argus_id_unidad_id_fkey"
      columns: ["servicio_argus_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "servicios_hospital_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "servicios_hospital_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"sesiones_dispositivo": {
                  Row: {
                    "ambito": Database["public"]['Enums']["ambito_acceso"],"compartida": boolean,"creado_en": string,"enlace_id": string | null,"equipo": string | null,"etiqueta": string | null,"id": string,"ip": unknown,"migrada_en": string | null,"navegador": string | null,"nombre_fijo": boolean,"origen": string,"personal_declarado_id": string | null,"recordado": boolean,"revocada_en": string | null,"servicio_id": string,"ultimo_uso_en": string,"unidad_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "ambito": Database["public"]['Enums']["ambito_acceso"],"compartida"?: boolean,"creado_en"?: string,"enlace_id"?: string | null,"equipo"?: string | null,"etiqueta"?: string | null,"id": string,"ip"?: unknown,"migrada_en"?: string | null,"navegador"?: string | null,"nombre_fijo"?: boolean,"origen"?: string,"personal_declarado_id"?: string | null,"recordado"?: boolean,"revocada_en"?: string | null,"servicio_id": string,"ultimo_uso_en"?: string,"unidad_id": string
                  }
                  Update: {
                    "ambito"?: Database["public"]['Enums']["ambito_acceso"],"compartida"?: boolean,"creado_en"?: string,"enlace_id"?: string | null,"equipo"?: string | null,"etiqueta"?: string | null,"id"?: string,"ip"?: unknown,"migrada_en"?: string | null,"navegador"?: string | null,"nombre_fijo"?: boolean,"origen"?: string,"personal_declarado_id"?: string | null,"recordado"?: boolean,"revocada_en"?: string | null,"servicio_id"?: string,"ultimo_uso_en"?: string,"unidad_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "sesiones_dispositivo_personal_declarado_id_fkey"
      columns: ["personal_declarado_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sesiones_dispositivo_personal_declarado_id_fkey"
      columns: ["personal_declarado_id"]
isOneToOne: false
      referencedRelation: "personal_lista"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sesiones_dispositivo_personal_declarado_id_servicio_id_fkey"
      columns: ["personal_declarado_id","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "sesiones_dispositivo_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sesiones_dispositivo_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "sesiones_dispositivo_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"sistema_renglones": {
                  Row: {
                    "activo": boolean,"actualizado_en": string,"actualizado_por": string | null,"clave": string | null,"creado_en": string,"creado_por": string | null,"id": string,"juego_id": string | null,"medida": string | null,"medida_comparable": string | null,"nota": string | null,"opcional": boolean,"orden": number,"servicio_id": string,"sistema_id": string,"tipo": string,"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "activo"?: boolean,"actualizado_en"?: string,"actualizado_por"?: string | null,"clave"?: string | null,"creado_en"?: string,"creado_por"?: string | null,"id"?: string,"juego_id"?: string | null,"medida"?: string | null,"medida_comparable"?: never,"nota"?: string | null,"opcional"?: boolean,"orden": number,"servicio_id": string,"sistema_id": string,"tipo": string,"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "activo"?: boolean,"actualizado_en"?: string,"actualizado_por"?: string | null,"clave"?: string | null,"creado_en"?: string,"creado_por"?: string | null,"id"?: string,"juego_id"?: string | null,"medida"?: string | null,"medida_comparable"?: never,"nota"?: string | null,"opcional"?: boolean,"orden"?: number,"servicio_id"?: string,"sistema_id"?: string,"tipo"?: string,"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "sistema_renglones_actualizado_por_servicio_id_fkey"
      columns: ["actualizado_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "sistema_renglones_creado_por_servicio_id_fkey"
      columns: ["creado_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "sistema_renglones_juego_id_servicio_id_fkey"
      columns: ["juego_id","servicio_id"]
isOneToOne: false
      referencedRelation: "juegos_material"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "sistema_renglones_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sistema_renglones_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "sistema_renglones_sistema_id_servicio_id_fkey"
      columns: ["sistema_id","servicio_id"]
isOneToOne: false
      referencedRelation: "sistemas_material"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "sistema_renglones_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"sistemas_material": {
                  Row: {
                    "activo": boolean,"actualizado_en": string,"actualizado_por": string | null,"cie9_prefijos": (string)[],"creado_en": string,"creado_por": string | null,"de_fabrica": string | null,"id": string,"nombre": string,"nombre_comparable": string | null,"origen": string,"para": string | null,"por_revisar": boolean,"region": string,"servicio_id": string,"texto_busqueda": string | null,"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "activo"?: boolean,"actualizado_en"?: string,"actualizado_por"?: string | null,"cie9_prefijos"?: (string)[],"creado_en"?: string,"creado_por"?: string | null,"de_fabrica"?: string | null,"id"?: string,"nombre": string,"nombre_comparable"?: never,"origen": string,"para"?: string | null,"por_revisar"?: boolean,"region": string,"servicio_id": string,"texto_busqueda"?: never,"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "activo"?: boolean,"actualizado_en"?: string,"actualizado_por"?: string | null,"cie9_prefijos"?: (string)[],"creado_en"?: string,"creado_por"?: string | null,"de_fabrica"?: string | null,"id"?: string,"nombre"?: string,"nombre_comparable"?: never,"origen"?: string,"para"?: string | null,"por_revisar"?: boolean,"region"?: string,"servicio_id"?: string,"texto_busqueda"?: never,"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "sistemas_material_actualizado_por_servicio_id_fkey"
      columns: ["actualizado_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "sistemas_material_creado_por_servicio_id_fkey"
      columns: ["creado_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "sistemas_material_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sistemas_material_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "sistemas_material_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"solicitud_externa_estudios": {
                  Row: {
                    "actualizado_en": string,"antes": string,"creado_en": string,"fecha": string,"id": string,"punto": string,"registrado_en": string,"registrado_por": string,"servicio_id": string,"solicitud_id": string,"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"antes": string,"creado_en"?: string,"fecha": string,"id"?: string,"punto": string,"registrado_en"?: string,"registrado_por": string,"servicio_id": string,"solicitud_id": string,"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "actualizado_en"?: string,"antes"?: string,"creado_en"?: string,"fecha"?: string,"id"?: string,"punto"?: string,"registrado_en"?: string,"registrado_por"?: string,"servicio_id"?: string,"solicitud_id"?: string,"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "solicitud_externa_estudios_registrado_por_servicio_id_fkey"
      columns: ["registrado_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "solicitud_externa_estudios_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "solicitud_externa_estudios_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "solicitud_externa_estudios_solicitud_id_servicio_id_fkey"
      columns: ["solicitud_id","servicio_id"]
isOneToOne: false
      referencedRelation: "solicitudes_externa"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "solicitud_externa_estudios_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"solicitud_material_claves": {
                  Row: {
                    "actualizado_en": string,"clave": string,"contrato_id": string | null,"creado_en": string,"empresa_id": string | null,"estado": string,"estado_anterior": string | null,"id": string,"nota": string | null,"nota_anterior": string | null,"opcion_id": string,"renglon_id": string,"respondida_en": string | null,"respondida_por": string | null,"servicio_id": string,"solicitud_id": string,"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"clave": string,"contrato_id"?: string | null,"creado_en"?: string,"empresa_id"?: string | null,"estado"?: string,"estado_anterior"?: string | null,"id"?: string,"nota"?: string | null,"nota_anterior"?: string | null,"opcion_id": string,"renglon_id": string,"respondida_en"?: string | null,"respondida_por"?: string | null,"servicio_id": string,"solicitud_id": string,"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "actualizado_en"?: string,"clave"?: string,"contrato_id"?: string | null,"creado_en"?: string,"empresa_id"?: string | null,"estado"?: string,"estado_anterior"?: string | null,"id"?: string,"nota"?: string | null,"nota_anterior"?: string | null,"opcion_id"?: string,"renglon_id"?: string,"respondida_en"?: string | null,"respondida_por"?: string | null,"servicio_id"?: string,"solicitud_id"?: string,"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "solicitud_material_claves_contrato_id_servicio_id_fkey"
      columns: ["contrato_id","servicio_id"]
isOneToOne: false
      referencedRelation: "contratos_material"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "solicitud_material_claves_empresa_id_servicio_id_fkey"
      columns: ["empresa_id","servicio_id"]
isOneToOne: false
      referencedRelation: "empresas_proveedoras"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "solicitud_material_claves_opcion_id_servicio_id_fkey"
      columns: ["opcion_id","servicio_id"]
isOneToOne: false
      referencedRelation: "solicitud_material_opciones"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "solicitud_material_claves_renglon_id_servicio_id_fkey"
      columns: ["renglon_id","servicio_id"]
isOneToOne: false
      referencedRelation: "solicitud_material_renglones"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "solicitud_material_claves_respondida_por_servicio_id_fkey"
      columns: ["respondida_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "solicitud_material_claves_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "solicitud_material_claves_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "solicitud_material_claves_solicitud_id_servicio_id_fkey"
      columns: ["solicitud_id","servicio_id"]
isOneToOne: false
      referencedRelation: "solicitudes_material"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "solicitud_material_claves_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"solicitud_material_opciones": {
                  Row: {
                    "actualizado_en": string,"anulada_en": string | null,"creado_en": string,"creado_por": string | null,"estado": string,"id": string,"mano": string | null,"mano_en": string | null,"mano_por": string | null,"nombre": string,"orden": number,"servicio_id": string,"sistema_id": string | null,"solicitud_id": string,"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"anulada_en"?: string | null,"creado_en"?: string,"creado_por"?: string | null,"estado"?: string,"id"?: string,"mano"?: string | null,"mano_en"?: string | null,"mano_por"?: string | null,"nombre": string,"orden": number,"servicio_id": string,"sistema_id"?: string | null,"solicitud_id": string,"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "actualizado_en"?: string,"anulada_en"?: string | null,"creado_en"?: string,"creado_por"?: string | null,"estado"?: string,"id"?: string,"mano"?: string | null,"mano_en"?: string | null,"mano_por"?: string | null,"nombre"?: string,"orden"?: number,"servicio_id"?: string,"sistema_id"?: string | null,"solicitud_id"?: string,"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "solicitud_material_opciones_creado_por_servicio_id_fkey"
      columns: ["creado_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "solicitud_material_opciones_mano_por_servicio_id_fkey"
      columns: ["mano_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "solicitud_material_opciones_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "solicitud_material_opciones_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "solicitud_material_opciones_sistema_id_servicio_id_fkey"
      columns: ["sistema_id","servicio_id"]
isOneToOne: false
      referencedRelation: "sistemas_material"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "solicitud_material_opciones_solicitud_id_servicio_id_fkey"
      columns: ["solicitud_id","servicio_id"]
isOneToOne: false
      referencedRelation: "solicitudes_material"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "solicitud_material_opciones_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"solicitud_material_pedidos": {
                  Row: {
                    "actualizado_en": string,"anulado_en": string | null,"clave_idempotencia": string | null,"creado_en": string,"creado_por": string | null,"dia": string | null,"dia_antes": string | null,"firma": Json | null,"folio": number,"hora_cambio_en": string | null,"id": string,"impresiones": NonNullable<Json>,"impreso_en": string | null,"impreso_por": string | null,"inicio": string | null,"inicio_antes": string | null,"observaciones": string | null,"sala_antes": string | null,"sala_id": string | null,"servicio_id": string,"solicitud_id": string,"turno": Database["public"]['Enums']["turno_quirurgico"] | null,"turno_antes": Database["public"]['Enums']["turno_quirurgico"] | null,"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"anulado_en"?: string | null,"clave_idempotencia"?: string | null,"creado_en"?: string,"creado_por"?: string | null,"dia"?: string | null,"dia_antes"?: string | null,"firma"?: Json | null,"folio": number,"hora_cambio_en"?: string | null,"id"?: string,"impresiones"?: NonNullable<Json>,"impreso_en"?: string | null,"impreso_por"?: string | null,"inicio"?: string | null,"inicio_antes"?: string | null,"observaciones"?: string | null,"sala_antes"?: string | null,"sala_id"?: string | null,"servicio_id": string,"solicitud_id": string,"turno"?: Database["public"]['Enums']["turno_quirurgico"] | null,"turno_antes"?: Database["public"]['Enums']["turno_quirurgico"] | null,"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "actualizado_en"?: string,"anulado_en"?: string | null,"clave_idempotencia"?: string | null,"creado_en"?: string,"creado_por"?: string | null,"dia"?: string | null,"dia_antes"?: string | null,"firma"?: Json | null,"folio"?: number,"hora_cambio_en"?: string | null,"id"?: string,"impresiones"?: NonNullable<Json>,"impreso_en"?: string | null,"impreso_por"?: string | null,"inicio"?: string | null,"inicio_antes"?: string | null,"observaciones"?: string | null,"sala_antes"?: string | null,"sala_id"?: string | null,"servicio_id"?: string,"solicitud_id"?: string,"turno"?: Database["public"]['Enums']["turno_quirurgico"] | null,"turno_antes"?: Database["public"]['Enums']["turno_quirurgico"] | null,"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "solicitud_material_pedidos_creado_por_servicio_id_fkey"
      columns: ["creado_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "solicitud_material_pedidos_impreso_por"
      columns: ["impreso_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "solicitud_material_pedidos_sala_antes_unidad_id_fkey"
      columns: ["sala_antes","unidad_id"]
isOneToOne: false
      referencedRelation: "salas"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "solicitud_material_pedidos_sala_id_unidad_id_fkey"
      columns: ["sala_id","unidad_id"]
isOneToOne: false
      referencedRelation: "salas"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "solicitud_material_pedidos_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "solicitud_material_pedidos_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "solicitud_material_pedidos_solicitud_id_servicio_id_fkey"
      columns: ["solicitud_id","servicio_id"]
isOneToOne: false
      referencedRelation: "solicitudes_material"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "solicitud_material_pedidos_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"solicitud_material_renglones": {
                  Row: {
                    "cantidad": number | null,"clave": string | null,"complemento": string | null,"creado_en": string,"id": string,"juego_id": string | null,"medida": string | null,"nombre": string,"opcion_id": string,"orden": number,"servicio_id": string,"tipo": string,"unidad_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "cantidad"?: number | null,"clave"?: string | null,"complemento"?: string | null,"creado_en"?: string,"id"?: string,"juego_id"?: string | null,"medida"?: string | null,"nombre": string,"opcion_id": string,"orden": number,"servicio_id": string,"tipo": string,"unidad_id": string
                  }
                  Update: {
                    "cantidad"?: number | null,"clave"?: string | null,"complemento"?: string | null,"creado_en"?: string,"id"?: string,"juego_id"?: string | null,"medida"?: string | null,"nombre"?: string,"opcion_id"?: string,"orden"?: number,"servicio_id"?: string,"tipo"?: string,"unidad_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "solicitud_material_renglones_juego_id_servicio_id_fkey"
      columns: ["juego_id","servicio_id"]
isOneToOne: false
      referencedRelation: "juegos_material"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "solicitud_material_renglones_opcion_id_servicio_id_fkey"
      columns: ["opcion_id","servicio_id"]
isOneToOne: false
      referencedRelation: "solicitud_material_opciones"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "solicitud_material_renglones_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "solicitud_material_renglones_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "solicitud_material_renglones_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"solicitudes_externa": {
                  Row: {
                    "actualizado_en": string,"cirugia_id": string,"clave_idempotencia": string,"creado_en": string,"declarado_en": string,"declarado_por": string,"edad": number,"enviada_el": string,"id": string,"labs_fecha": string,"observaciones": string | null,"prioritaria_en": string | null,"prioritaria_por": string | null,"retirada_en": string | null,"retirada_por": string | null,"retiro_motivo": string | null,"servicio_id": string,"telefono_contacto": string | null,"telefono_contacto_2": string | null,"unidad_id": string,"version": number,"vpa_fecha": string,"vpo_fecha": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"cirugia_id": string,"clave_idempotencia": string,"creado_en"?: string,"declarado_en"?: string,"declarado_por": string,"edad": number,"enviada_el": string,"id"?: string,"labs_fecha": string,"observaciones"?: string | null,"prioritaria_en"?: string | null,"prioritaria_por"?: string | null,"retirada_en"?: string | null,"retirada_por"?: string | null,"retiro_motivo"?: string | null,"servicio_id": string,"telefono_contacto"?: string | null,"telefono_contacto_2"?: string | null,"unidad_id": string,"version"?: number,"vpa_fecha": string,"vpo_fecha": string
                  }
                  Update: {
                    "actualizado_en"?: string,"cirugia_id"?: string,"clave_idempotencia"?: string,"creado_en"?: string,"declarado_en"?: string,"declarado_por"?: string,"edad"?: number,"enviada_el"?: string,"id"?: string,"labs_fecha"?: string,"observaciones"?: string | null,"prioritaria_en"?: string | null,"prioritaria_por"?: string | null,"retirada_en"?: string | null,"retirada_por"?: string | null,"retiro_motivo"?: string | null,"servicio_id"?: string,"telefono_contacto"?: string | null,"telefono_contacto_2"?: string | null,"unidad_id"?: string,"version"?: number,"vpa_fecha"?: string,"vpo_fecha"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "solicitudes_externa_cirugia_id_servicio_id_fkey"
      columns: ["cirugia_id","servicio_id"]
isOneToOne: false
      referencedRelation: "cirugias"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "solicitudes_externa_declarado_por_servicio_id_fkey"
      columns: ["declarado_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "solicitudes_externa_prioritaria_por"
      columns: ["prioritaria_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "solicitudes_externa_retirada_por"
      columns: ["retirada_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "solicitudes_externa_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "solicitudes_externa_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "solicitudes_externa_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"solicitudes_material": {
                  Row: {
                    "actualizado_en": string,"anulada_en": string | null,"apartada_dia": string | null,"apartada_en": string | null,"cirugia_id": string | null,"cirugia_otro_id": string | null,"clave_idempotencia": string | null,"confirmada_en": string | null,"confirmada_por": string | null,"confirmada_via": string | null,"creado_en": string,"desconfirmada_en": string | null,"desconfirmada_por": string | null,"elegida_en_cirugia": string | null,"estado": Database["public"]['Enums']["estado_material"],"estancia_id": string | null,"id": string,"nombre": string,"opcion_confirmada": number | null,"origen": Database["public"]['Enums']["origen_material"],"pendiente_id": string | null,"regresada_en": string | null,"servicio_id": string,"solicitada_en": string,"solicitada_por": string | null,"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"anulada_en"?: string | null,"apartada_dia"?: string | null,"apartada_en"?: string | null,"cirugia_id"?: string | null,"cirugia_otro_id"?: string | null,"clave_idempotencia"?: string | null,"confirmada_en"?: string | null,"confirmada_por"?: string | null,"confirmada_via"?: string | null,"creado_en"?: string,"desconfirmada_en"?: string | null,"desconfirmada_por"?: string | null,"elegida_en_cirugia"?: string | null,"estado"?: Database["public"]['Enums']["estado_material"],"estancia_id"?: string | null,"id"?: string,"nombre": string,"opcion_confirmada"?: number | null,"origen": Database["public"]['Enums']["origen_material"],"pendiente_id"?: string | null,"regresada_en"?: string | null,"servicio_id": string,"solicitada_en"?: string,"solicitada_por"?: string | null,"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "actualizado_en"?: string,"anulada_en"?: string | null,"apartada_dia"?: string | null,"apartada_en"?: string | null,"cirugia_id"?: string | null,"cirugia_otro_id"?: string | null,"clave_idempotencia"?: string | null,"confirmada_en"?: string | null,"confirmada_por"?: string | null,"confirmada_via"?: string | null,"creado_en"?: string,"desconfirmada_en"?: string | null,"desconfirmada_por"?: string | null,"elegida_en_cirugia"?: string | null,"estado"?: Database["public"]['Enums']["estado_material"],"estancia_id"?: string | null,"id"?: string,"nombre"?: string,"opcion_confirmada"?: number | null,"origen"?: Database["public"]['Enums']["origen_material"],"pendiente_id"?: string | null,"regresada_en"?: string | null,"servicio_id"?: string,"solicitada_en"?: string,"solicitada_por"?: string | null,"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "solicitudes_material_cirugia_id_servicio_id_fkey"
      columns: ["cirugia_id","servicio_id"]
isOneToOne: false
      referencedRelation: "cirugias"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "solicitudes_material_cirugia_otro"
      columns: ["cirugia_otro_id","servicio_id"]
isOneToOne: false
      referencedRelation: "cirugias_otros_servicios"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "solicitudes_material_confirmada_por_servicio_id_fkey"
      columns: ["confirmada_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "solicitudes_material_elegida_en_cirugia_fkey"
      columns: ["elegida_en_cirugia","servicio_id"]
isOneToOne: false
      referencedRelation: "cirugias"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "solicitudes_material_estancia_id_servicio_id_fkey"
      columns: ["estancia_id","servicio_id"]
isOneToOne: false
      referencedRelation: "estancias"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "solicitudes_material_pendiente_id_servicio_id_fkey"
      columns: ["pendiente_id","servicio_id"]
isOneToOne: false
      referencedRelation: "pendientes"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "solicitudes_material_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "solicitudes_material_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "solicitudes_material_solicitada_por_unidad_id_fkey"
      columns: ["solicitada_por","unidad_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "solicitudes_material_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"suplencias_guardia": {
                  Row: {
                    "actualizado_en": string,"creado_en": string,"dia": string,"id": string,"residente_id": string | null,"servicio_id": string,"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"creado_en"?: string,"dia": string,"id"?: string,"residente_id"?: string | null,"servicio_id": string,"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "actualizado_en"?: string,"creado_en"?: string,"dia"?: string,"id"?: string,"residente_id"?: string | null,"servicio_id"?: string,"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "suplencias_guardia_residente_id_servicio_id_fkey"
      columns: ["residente_id","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "suplencias_guardia_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    }
                  ]
                },"suplencias_jefatura": {
                  Row: {
                    "actualizado_en": string,"anulado_en": string | null,"creado_en": string,"desde": string,"hasta": string,"id": string,"personal_id": string,"servicio_id": string,"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"anulado_en"?: string | null,"creado_en"?: string,"desde": string,"hasta": string,"id"?: string,"personal_id": string,"servicio_id": string,"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "actualizado_en"?: string,"anulado_en"?: string | null,"creado_en"?: string,"desde"?: string,"hasta"?: string,"id"?: string,"personal_id"?: string,"servicio_id"?: string,"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "suplencias_jefatura_personal_id_servicio_id_fkey"
      columns: ["personal_id","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "suplencias_jefatura_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "suplencias_jefatura_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "suplencias_jefatura_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"telegram_entrantes": {
                  Row: {
                    "chat_id": number,"comando": string,"id": number,"recibido_en": string,"resultado": string,"servicio_id": string | null,"unidad_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "chat_id": number,"comando": string,"id"?: never,"recibido_en"?: string,"resultado": string,"servicio_id"?: string | null,"unidad_id"?: string | null
                  }
                  Update: {
                    "chat_id"?: number,"comando"?: string,"id"?: never,"recibido_en"?: string,"resultado"?: string,"servicio_id"?: string | null,"unidad_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "telegram_entrantes_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "telegram_entrantes_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "telegram_entrantes_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"telegram_vinculos": {
                  Row: {
                    "actualizado_en": string,"chat_id": number,"consentimiento_en": string,"paciente_id": string | null,"personal_id": string | null,"revocado_en": string | null,"servicio_id": string,"tipo": Database["public"]['Enums']["tipo_vinculo_telegram"],"unidad_id": string,"vinculado_en": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"chat_id": number,"consentimiento_en": string,"paciente_id"?: string | null,"personal_id"?: string | null,"revocado_en"?: string | null,"servicio_id": string,"tipo": Database["public"]['Enums']["tipo_vinculo_telegram"],"unidad_id": string,"vinculado_en"?: string
                  }
                  Update: {
                    "actualizado_en"?: string,"chat_id"?: number,"consentimiento_en"?: string,"paciente_id"?: string | null,"personal_id"?: string | null,"revocado_en"?: string | null,"servicio_id"?: string,"tipo"?: Database["public"]['Enums']["tipo_vinculo_telegram"],"unidad_id"?: string,"vinculado_en"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "telegram_vinculos_personal_id_unidad_id_fkey"
      columns: ["personal_id","unidad_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "telegram_vinculos_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "telegram_vinculos_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "telegram_vinculos_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"turnos": {
                  Row: {
                    "actualizado_en": string,"canal": Database["public"]['Enums']["canal_turno"],"cerrado_en": string | null,"creado_en": string,"curp": string | null,"entro_en": string | null,"fuera_de_cupo": boolean,"id": string,"jornada_id": string,"llamado_en": string | null,"motivo": Database["public"]['Enums']["motivo_turno"],"nombre": string,"nss": string | null,"numero": number,"quitado_en": string | null,"servicio_id": string,"tomado_en": string,"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"canal": Database["public"]['Enums']["canal_turno"],"cerrado_en"?: string | null,"creado_en"?: string,"curp"?: string | null,"entro_en"?: string | null,"fuera_de_cupo"?: boolean,"id"?: string,"jornada_id": string,"llamado_en"?: string | null,"motivo": Database["public"]['Enums']["motivo_turno"],"nombre": string,"nss"?: string | null,"numero": number,"quitado_en"?: string | null,"servicio_id": string,"tomado_en"?: string,"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "actualizado_en"?: string,"canal"?: Database["public"]['Enums']["canal_turno"],"cerrado_en"?: string | null,"creado_en"?: string,"curp"?: string | null,"entro_en"?: string | null,"fuera_de_cupo"?: boolean,"id"?: string,"jornada_id"?: string,"llamado_en"?: string | null,"motivo"?: Database["public"]['Enums']["motivo_turno"],"nombre"?: string,"nss"?: string | null,"numero"?: number,"quitado_en"?: string | null,"servicio_id"?: string,"tomado_en"?: string,"unidad_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "turnos_jornada_id_servicio_id_fkey"
      columns: ["jornada_id","servicio_id"]
isOneToOne: false
      referencedRelation: "turnos_jornadas"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "turnos_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "turnos_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "turnos_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"turnos_jornadas": {
                  Row: {
                    "actualizado_en": string,"creado_en": string,"cupo": number | null,"fecha": string,"id": string,"servicio_id": string,"siguiente_numero": number,"unidad_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"creado_en"?: string,"cupo"?: number | null,"fecha": string,"id"?: string,"servicio_id": string,"siguiente_numero"?: number,"unidad_id": string
                  }
                  Update: {
                    "actualizado_en"?: string,"creado_en"?: string,"cupo"?: number | null,"fecha"?: string,"id"?: string,"servicio_id"?: string,"siguiente_numero"?: number,"unidad_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "turnos_jornadas_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "turnos_jornadas_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "turnos_jornadas_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"unidades": {
                  Row: {
                    "actualizado_en": string,"clues": string | null,"creado_en": string,"id": string,"nivel_atencion": number,"nombre": string,"tipo_hospital": Database["public"]['Enums']["tipo_hospital"] | null,"zona_horaria": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"clues"?: string | null,"creado_en"?: string,"id"?: string,"nivel_atencion"?: number,"nombre": string,"tipo_hospital"?: Database["public"]['Enums']["tipo_hospital"] | null,"zona_horaria"?: string
                  }
                  Update: {
                    "actualizado_en"?: string,"clues"?: string | null,"creado_en"?: string,"id"?: string,"nivel_atencion"?: number,"nombre"?: string,"tipo_hospital"?: Database["public"]['Enums']["tipo_hospital"] | null,"zona_horaria"?: string
                  }
                  Relationships: [
                    
                  ]
                },"valoracion_decisiones": {
                  Row: {
                    "a_jefatura": boolean,"a_jefatura_en": string | null,"a_jefatura_por": string | null,"actualizado_en": string,"anulada_en": string | null,"anulada_motivo": string | null,"anulada_por": string | null,"clave_idempotencia": string | null,"creado_en": string,"decidida_en": string | null,"decidida_por": string | null,"decision": string | null,"estancia_id": string,"hijo_id": string | null,"id": string,"madre_id": string,"nota": string | null,"orden": number,"pasa_a": string | null,"servicio_id": string,"sobre": string,"tipo": Database["public"]['Enums']["tipo_valoracion"],"tras_orden": number,"unidad_id": string,"version": number,"vuelta_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "a_jefatura"?: boolean,"a_jefatura_en"?: string | null,"a_jefatura_por"?: string | null,"actualizado_en"?: string,"anulada_en"?: string | null,"anulada_motivo"?: string | null,"anulada_por"?: string | null,"clave_idempotencia"?: string | null,"creado_en"?: string,"decidida_en"?: string | null,"decidida_por"?: string | null,"decision"?: string | null,"estancia_id": string,"hijo_id"?: string | null,"id"?: string,"madre_id": string,"nota"?: string | null,"orden"?: never,"pasa_a"?: string | null,"servicio_id": string,"sobre": string,"tipo": Database["public"]['Enums']["tipo_valoracion"],"tras_orden"?: number,"unidad_id": string,"version"?: number,"vuelta_id"?: string | null
                  }
                  Update: {
                    "a_jefatura"?: boolean,"a_jefatura_en"?: string | null,"a_jefatura_por"?: string | null,"actualizado_en"?: string,"anulada_en"?: string | null,"anulada_motivo"?: string | null,"anulada_por"?: string | null,"clave_idempotencia"?: string | null,"creado_en"?: string,"decidida_en"?: string | null,"decidida_por"?: string | null,"decision"?: string | null,"estancia_id"?: string,"hijo_id"?: string | null,"id"?: string,"madre_id"?: string,"nota"?: string | null,"orden"?: never,"pasa_a"?: string | null,"servicio_id"?: string,"sobre"?: string,"tipo"?: Database["public"]['Enums']["tipo_valoracion"],"tras_orden"?: number,"unidad_id"?: string,"version"?: number,"vuelta_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "valoracion_decisiones_a_jefatura_por_servicio_id_fkey"
      columns: ["a_jefatura_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "valoracion_decisiones_anulada_por_servicio_id_fkey"
      columns: ["anulada_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "valoracion_decisiones_decidida_por_servicio_id_fkey"
      columns: ["decidida_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "valoracion_decisiones_estancia_id_servicio_id_fkey"
      columns: ["estancia_id","servicio_id"]
isOneToOne: false
      referencedRelation: "estancias"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "valoracion_decisiones_hijo_id_servicio_id_fkey"
      columns: ["hijo_id","servicio_id"]
isOneToOne: false
      referencedRelation: "pendientes"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "valoracion_decisiones_madre_id_servicio_id_fkey"
      columns: ["madre_id","servicio_id"]
isOneToOne: false
      referencedRelation: "pendientes"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "valoracion_decisiones_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "valoracion_decisiones_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "valoracion_decisiones_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "valoracion_decisiones_vuelta_id_servicio_id_fkey"
      columns: ["vuelta_id","servicio_id"]
isOneToOne: false
      referencedRelation: "valoracion_vueltas"
      referencedColumns: ["id","servicio_id"]
    }
                  ]
                },"valoracion_pedidos": {
                  Row: {
                    "actualizado_en": string,"creado_en": string,"creado_por": string,"estancia_id": string,"hijo_id": string,"id": string,"madre_id": string,"padre_id": string,"pedido_por": string,"retirado_en": string | null,"retirado_por": string | null,"servicio_id": string,"tipo": Database["public"]['Enums']["tipo_valoracion"],"unidad_id": string,"version": number,"vuelta_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"creado_en"?: string,"creado_por": string,"estancia_id": string,"hijo_id": string,"id"?: string,"madre_id": string,"padre_id": string,"pedido_por": string,"retirado_en"?: string | null,"retirado_por"?: string | null,"servicio_id": string,"tipo": Database["public"]['Enums']["tipo_valoracion"],"unidad_id": string,"version"?: number,"vuelta_id"?: string | null
                  }
                  Update: {
                    "actualizado_en"?: string,"creado_en"?: string,"creado_por"?: string,"estancia_id"?: string,"hijo_id"?: string,"id"?: string,"madre_id"?: string,"padre_id"?: string,"pedido_por"?: string,"retirado_en"?: string | null,"retirado_por"?: string | null,"servicio_id"?: string,"tipo"?: Database["public"]['Enums']["tipo_valoracion"],"unidad_id"?: string,"version"?: number,"vuelta_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "valoracion_pedidos_creado_por_servicio_id_fkey"
      columns: ["creado_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "valoracion_pedidos_estancia_id_servicio_id_fkey"
      columns: ["estancia_id","servicio_id"]
isOneToOne: false
      referencedRelation: "estancias"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "valoracion_pedidos_hijo_id_servicio_id_fkey"
      columns: ["hijo_id","servicio_id"]
isOneToOne: false
      referencedRelation: "pendientes"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "valoracion_pedidos_madre_id_servicio_id_fkey"
      columns: ["madre_id","servicio_id"]
isOneToOne: false
      referencedRelation: "pendientes"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "valoracion_pedidos_padre_id_servicio_id_fkey"
      columns: ["padre_id","servicio_id"]
isOneToOne: false
      referencedRelation: "pendientes"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "valoracion_pedidos_retirado_por_servicio_id_fkey"
      columns: ["retirado_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "valoracion_pedidos_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "valoracion_pedidos_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "valoracion_pedidos_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "valoracion_pedidos_vuelta_id_servicio_id_fkey"
      columns: ["vuelta_id","servicio_id"]
isOneToOne: false
      referencedRelation: "valoracion_vueltas"
      referencedColumns: ["id","servicio_id"]
    }
                  ]
                },"valoracion_pelotas": {
                  Row: {
                    "creado_en": string,"desde": string,"estancia_id": string,"hasta": string | null,"id": string,"madre_id": string,"pelota": string,"quien": string | null,"servicio_id": string,"tipo": Database["public"]['Enums']["tipo_valoracion"],"unidad_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "creado_en"?: string,"desde": string,"estancia_id": string,"hasta"?: string | null,"id"?: string,"madre_id": string,"pelota": string,"quien"?: string | null,"servicio_id": string,"tipo": Database["public"]['Enums']["tipo_valoracion"],"unidad_id": string
                  }
                  Update: {
                    "creado_en"?: string,"desde"?: string,"estancia_id"?: string,"hasta"?: string | null,"id"?: string,"madre_id"?: string,"pelota"?: string,"quien"?: string | null,"servicio_id"?: string,"tipo"?: Database["public"]['Enums']["tipo_valoracion"],"unidad_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "valoracion_pelotas_estancia_id_servicio_id_fkey"
      columns: ["estancia_id","servicio_id"]
isOneToOne: false
      referencedRelation: "estancias"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "valoracion_pelotas_madre_id_servicio_id_fkey"
      columns: ["madre_id","servicio_id"]
isOneToOne: false
      referencedRelation: "pendientes"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "valoracion_pelotas_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "valoracion_pelotas_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "valoracion_pelotas_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"valoracion_vueltas": {
                  Row: {
                    "actualizado_en": string,"anulada_en": string | null,"anulada_motivo": string | null,"anulada_por": string | null,"clave_idempotencia": string | null,"creado_en": string,"creado_por": string,"estancia_id": string,"id": string,"madre_id": string,"motivo": string | null,"nodo_id": string,"orden": number,"pasa_a": string | null,"quien": string,"respuesta": string,"servicio_id": string,"siguiente": string | null,"solicitud_id": string | null,"tipo": Database["public"]['Enums']["tipo_valoracion"],"unidad_id": string,"valoracion_id": string | null,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"anulada_en"?: string | null,"anulada_motivo"?: string | null,"anulada_por"?: string | null,"clave_idempotencia"?: string | null,"creado_en"?: string,"creado_por": string,"estancia_id": string,"id"?: string,"madre_id": string,"motivo"?: string | null,"nodo_id": string,"orden"?: never,"pasa_a"?: string | null,"quien": string,"respuesta": string,"servicio_id": string,"siguiente"?: string | null,"solicitud_id"?: string | null,"tipo": Database["public"]['Enums']["tipo_valoracion"],"unidad_id": string,"valoracion_id"?: string | null,"version"?: number
                  }
                  Update: {
                    "actualizado_en"?: string,"anulada_en"?: string | null,"anulada_motivo"?: string | null,"anulada_por"?: string | null,"clave_idempotencia"?: string | null,"creado_en"?: string,"creado_por"?: string,"estancia_id"?: string,"id"?: string,"madre_id"?: string,"motivo"?: string | null,"nodo_id"?: string,"orden"?: never,"pasa_a"?: string | null,"quien"?: string,"respuesta"?: string,"servicio_id"?: string,"siguiente"?: string | null,"solicitud_id"?: string | null,"tipo"?: Database["public"]['Enums']["tipo_valoracion"],"unidad_id"?: string,"valoracion_id"?: string | null,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "valoracion_vueltas_anulada_por_servicio_id_fkey"
      columns: ["anulada_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "valoracion_vueltas_creado_por_servicio_id_fkey"
      columns: ["creado_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "valoracion_vueltas_estancia_id_servicio_id_fkey"
      columns: ["estancia_id","servicio_id"]
isOneToOne: false
      referencedRelation: "estancias"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "valoracion_vueltas_madre_id_servicio_id_fkey"
      columns: ["madre_id","servicio_id"]
isOneToOne: false
      referencedRelation: "pendientes"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "valoracion_vueltas_nodo_id_servicio_id_fkey"
      columns: ["nodo_id","servicio_id"]
isOneToOne: false
      referencedRelation: "pendientes"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "valoracion_vueltas_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "valoracion_vueltas_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "valoracion_vueltas_solicitud_id_servicio_id_fkey"
      columns: ["solicitud_id","servicio_id"]
isOneToOne: false
      referencedRelation: "pendiente_solicitudes"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "valoracion_vueltas_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "valoracion_vueltas_valoracion"
      columns: ["valoracion_id","servicio_id"]
isOneToOne: false
      referencedRelation: "valoraciones"
      referencedColumns: ["id","servicio_id"]
    }
                  ]
                },"valoraciones": {
                  Row: {
                    "actualizado_en": string,"anulado_en": string | null,"anulado_motivo": string | null,"capturado_por": string | null,"clave_idempotencia": string | null,"creado_en": string,"estancia_id": string,"fecha": string,"id": string,"nota": string | null,"resultado": Database["public"]['Enums']["resultado_valoracion"],"riesgo": string | null,"secuencia": number,"servicio_id": string,"tipo": Database["public"]['Enums']["tipo_valoracion"],"unidad_id": string,"valoro": string | null,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"anulado_en"?: string | null,"anulado_motivo"?: string | null,"capturado_por"?: string | null,"clave_idempotencia"?: string | null,"creado_en"?: string,"estancia_id": string,"fecha": string,"id"?: string,"nota"?: string | null,"resultado": Database["public"]['Enums']["resultado_valoracion"],"riesgo"?: string | null,"secuencia"?: never,"servicio_id": string,"tipo": Database["public"]['Enums']["tipo_valoracion"],"unidad_id": string,"valoro"?: string | null,"version"?: number
                  }
                  Update: {
                    "actualizado_en"?: string,"anulado_en"?: string | null,"anulado_motivo"?: string | null,"capturado_por"?: string | null,"clave_idempotencia"?: string | null,"creado_en"?: string,"estancia_id"?: string,"fecha"?: string,"id"?: string,"nota"?: string | null,"resultado"?: Database["public"]['Enums']["resultado_valoracion"],"riesgo"?: string | null,"secuencia"?: never,"servicio_id"?: string,"tipo"?: Database["public"]['Enums']["tipo_valoracion"],"unidad_id"?: string,"valoro"?: string | null,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "valoraciones_capturado_por_servicio_id_fkey"
      columns: ["capturado_por","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "valoraciones_estancia_id_servicio_id_fkey"
      columns: ["estancia_id","servicio_id"]
isOneToOne: false
      referencedRelation: "estancias"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "valoraciones_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "valoraciones_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "valoraciones_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"vistas_de_censo": {
                  Row: {
                    "actualizado_en": string,"creado_en": string,"id": string,"impreso": Json | null,"impreso_filas": Json | null,"personal_id": string,"pestana": string,"servicio_id": string,"unidad_id": string,"version": number,"vista": Json | null
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"creado_en"?: string,"id"?: string,"impreso"?: Json | null,"impreso_filas"?: Json | null,"personal_id": string,"pestana"?: string,"servicio_id": string,"unidad_id": string,"version"?: number,"vista"?: Json | null
                  }
                  Update: {
                    "actualizado_en"?: string,"creado_en"?: string,"id"?: string,"impreso"?: Json | null,"impreso_filas"?: Json | null,"personal_id"?: string,"pestana"?: string,"servicio_id"?: string,"unidad_id"?: string,"version"?: number,"vista"?: Json | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "vistas_de_censo_personal_id_servicio_id_fkey"
      columns: ["personal_id","servicio_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id","servicio_id"]
    },{
      foreignKeyName: "vistas_de_censo_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "vistas_de_censo_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "vistas_de_censo_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            "personal_lista": {
                  Row: {
                    "grado": string | null,"guardia": string | null,"id": string,"nombre_completo": string,"tipo": Database["public"]['Enums']["tipo_personal"]
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"v_incapacidades_dias": {
                  Row: {
                    "cerrada_en": string | null,"cirugia_id": string | null,"dias": number | null,"en_espera_cirugia": boolean | null,"id": string,"inicio": string,"motivo_cierre": string | null,"nivel": string | null,"paciente_id": string,"servicio_id": string,"tipo": Database["public"]['Enums']["tipo_incapacidad"],"unidad_id": string
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "incapacidades_cirugia_del_servicio"
      columns: ["cirugia_id","paciente_id","servicio_id"]
isOneToOne: false
      referencedRelation: "cirugias"
      referencedColumns: ["id","paciente_id","servicio_id"]
    },{
      foreignKeyName: "incapacidades_paciente_id_unidad_id_fkey"
      columns: ["paciente_id","unidad_id"]
isOneToOne: false
      referencedRelation: "pacientes"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "incapacidades_servicio_id_fkey"
      columns: ["servicio_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "incapacidades_servicio_id_unidad_id_fkey"
      columns: ["servicio_id","unidad_id"]
isOneToOne: false
      referencedRelation: "servicios"
      referencedColumns: ["id","unidad_id"]
    },{
      foreignKeyName: "incapacidades_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Functions: {
            "show_limit":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"show_trgm":
{ Args: { "": string }; Returns: (string)[]
                           },
"unaccent":
{ Args: { "": string }; Returns: string
                           }
          }
          Enums: {
            "actividad_semanal": "quirofano"|"consulta","admite_sala": "todos"|"lista","ambito_acceso": "personal"|"quirofano"|"kiosko"|"pantalla"|"colegiada"|"proveedor","asignacion_tramo": "servicio"|"colegiada"|"sin_turno"|"cerrada","canal_mensaje": "telegram"|"correo","canal_turno": "qr"|"tablet"|"jefe","cierre_salida_unidad": "regreso"|"egreso"|"otro_servicio"|"deshecho","complejidad_procedimiento": "menor"|"mayor"|"alta","contexto_laboratorio": "prequirurgico"|"posquirurgico"|"control","decision_pendiente": "hecho"|"no_aplica"|"consulta_externa"|"anulado","destinatario_mensaje": "personal"|"paciente"|"proveedor","estado_cirugia": "en_cola"|"programada"|"realizada"|"suspendida"|"cancelada","estado_estancia": "recien_ingresado"|"listo_para_programar"|"programado"|"en_evolucion"|"prealta"|"listo_para_alta"|"alta_demorada","estado_material": "solicitado"|"confirmado"|"sin_existencia","estado_mensaje": "pendiente"|"enviando"|"enviado"|"fallido"|"cancelado","estado_pendiente": "abierto"|"resuelto"|"cancelado","estado_programacion": "propuesta"|"programada","fase_ciclo": "por_abrir"|"carga"|"en_sesion"|"congelada"|"cerrada"|"pausada","fin_programacion": "desprogramada"|"suspendida"|"cancelada"|"anulada","frecuencia_serie": "cada_turno"|"cada_12h"|"diario"|"cada_2_dias"|"cada_3_dias"|"semanal","invalidacion_estancia": "anulado"|"error","jornada_quirofano": "entre_semana"|"acumulada","lado_diagnostico": "derecho"|"izquierdo"|"bilateral"|"no_aplica","medio_egreso": "propios_medios"|"ambulancia","modalidad_cirugia": "ambulatoria"|"hospitalizacion","modalidad_estudio": "rx"|"tac"|"rm"|"otro","motivo_salida_unidad": "estudio"|"interconsulta"|"procedimiento"|"otro","motivo_turno": "fecha_cirugia"|"duda"|"conflicto"|"otro"|"incapacidad"|"piso"|"suspendida","origen_cirugia": "piso"|"externa"|"urgencia","origen_material": "piso"|"externa"|"colegiada"|"urgencia","origen_pendiente": "regla"|"manual"|"cadena","region_anatomica": "hombro"|"humero"|"codo"|"antebrazo"|"muneca"|"mano"|"columna"|"pelvis"|"cadera"|"femur"|"rodilla"|"tibia"|"tobillo"|"pie"|"otro","resultado_valoracion": "apto"|"no_apto"|"apto_con_recomendaciones","salida_operado": "alta"|"prealta"|"en_evolucion","sangrado_cirugia": "minimo"|"moderado"|"importante","severidad_notificacion": "info"|"atencion"|"urgente","sexo_paciente": "M"|"F","tarea_preparacion": "ayuno"|"indicaciones"|"suspender_anticoagulante"|"antibiotico"|"preparar_quirofano"|"cruzar_paquetes","tipo_archivo": "cartilla"|"hoja_consumo"|"documento_conflicto"|"pdf_snapshot"|"pdf_reporte"|"respaldo"|"importacion"|"otro"|"estudio"|"documento","tipo_ausentismo": "vacaciones"|"incapacidad"|"permiso"|"comision"|"otro"|"curso","tipo_egreso": "alta"|"defuncion"|"traslado"|"alta_voluntaria"|"registro_invalido"|"cambio_servicio","tipo_herida": "limpia"|"limpia_contaminada"|"contaminada"|"sucia_infectada","tipo_hospital": "hgs"|"hgz"|"hgr"|"umae_traumatologia"|"umae_especialidades"|"umae_pediatria"|"umae_cardiologia"|"umae_otra","tipo_incapacidad": "riesgo_trabajo"|"enfermedad_general","tipo_pendiente": "labs_prequirurgicos"|"ecg"|"rx_torax"|"vpo"|"vpa"|"tomar_tsh"|"labs_tomados"|"hb_posquirurgica"|"rx_control"|"actualizar_labs"|"donadores"|"transfundir"|"curacion"|"envio_tercer_nivel"|"a_cargo_otro_servicio"|"otro"|"preguntar_cronicas"|"preguntar_alergias"|"preguntar_anticoagulante"|"lab_especial"|"solicitar_ambulancia"|"codigo_cie10"|"complemento_diagnostico"|"rx_lesion"|"preguntar_cirugia"|"anotar_cama"|"programar_cirugia"|"interconsulta"|"otra_unidad"|"hoja_quirurgica"|"consentimiento"|"material_osteosintesis"|"estudio_gabinete"|"en_condiciones","tipo_personal": "jefe"|"medico_base"|"residente"|"colegiada_medico"|"colegiada_asistente"|"moderador"|"proveedor","tipo_valoracion": "vpo"|"vpa","tipo_vinculo_telegram": "personal"|"paciente","turno_laboral": "matutino"|"vespertino"|"nocturno"|"jornada_acumulada","turno_quirurgico": "matutino"|"vespertino"|"nocturno","valor_actualizacion": "sigue_igual"|"mejoro"|"empeoro"|"puede_irse"|"regresa_ortopedia","valoracion_preop": "si"|"no"|"no_requiere","via_ingreso": "posquirurgico"|"urgencias"|"otro_servicio"|"consulta_externa"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "app": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            "actividad_semanal": ["quirofano", "consulta"],"admite_sala": ["todos", "lista"],"ambito_acceso": ["personal", "quirofano", "kiosko", "pantalla", "colegiada", "proveedor"],"asignacion_tramo": ["servicio", "colegiada", "sin_turno", "cerrada"],"canal_mensaje": ["telegram", "correo"],"canal_turno": ["qr", "tablet", "jefe"],"cierre_salida_unidad": ["regreso", "egreso", "otro_servicio", "deshecho"],"complejidad_procedimiento": ["menor", "mayor", "alta"],"contexto_laboratorio": ["prequirurgico", "posquirurgico", "control"],"decision_pendiente": ["hecho", "no_aplica", "consulta_externa", "anulado"],"destinatario_mensaje": ["personal", "paciente", "proveedor"],"estado_cirugia": ["en_cola", "programada", "realizada", "suspendida", "cancelada"],"estado_estancia": ["recien_ingresado", "listo_para_programar", "programado", "en_evolucion", "prealta", "listo_para_alta", "alta_demorada"],"estado_material": ["solicitado", "confirmado", "sin_existencia"],"estado_mensaje": ["pendiente", "enviando", "enviado", "fallido", "cancelado"],"estado_pendiente": ["abierto", "resuelto", "cancelado"],"estado_programacion": ["propuesta", "programada"],"fase_ciclo": ["por_abrir", "carga", "en_sesion", "congelada", "cerrada", "pausada"],"fin_programacion": ["desprogramada", "suspendida", "cancelada", "anulada"],"frecuencia_serie": ["cada_turno", "cada_12h", "diario", "cada_2_dias", "cada_3_dias", "semanal"],"invalidacion_estancia": ["anulado", "error"],"jornada_quirofano": ["entre_semana", "acumulada"],"lado_diagnostico": ["derecho", "izquierdo", "bilateral", "no_aplica"],"medio_egreso": ["propios_medios", "ambulancia"],"modalidad_cirugia": ["ambulatoria", "hospitalizacion"],"modalidad_estudio": ["rx", "tac", "rm", "otro"],"motivo_salida_unidad": ["estudio", "interconsulta", "procedimiento", "otro"],"motivo_turno": ["fecha_cirugia", "duda", "conflicto", "otro", "incapacidad", "piso", "suspendida"],"origen_cirugia": ["piso", "externa", "urgencia"],"origen_material": ["piso", "externa", "colegiada", "urgencia"],"origen_pendiente": ["regla", "manual", "cadena"],"region_anatomica": ["hombro", "humero", "codo", "antebrazo", "muneca", "mano", "columna", "pelvis", "cadera", "femur", "rodilla", "tibia", "tobillo", "pie", "otro"],"resultado_valoracion": ["apto", "no_apto", "apto_con_recomendaciones"],"salida_operado": ["alta", "prealta", "en_evolucion"],"sangrado_cirugia": ["minimo", "moderado", "importante"],"severidad_notificacion": ["info", "atencion", "urgente"],"sexo_paciente": ["M", "F"],"tarea_preparacion": ["ayuno", "indicaciones", "suspender_anticoagulante", "antibiotico", "preparar_quirofano", "cruzar_paquetes"],"tipo_archivo": ["cartilla", "hoja_consumo", "documento_conflicto", "pdf_snapshot", "pdf_reporte", "respaldo", "importacion", "otro", "estudio", "documento"],"tipo_ausentismo": ["vacaciones", "incapacidad", "permiso", "comision", "otro", "curso"],"tipo_egreso": ["alta", "defuncion", "traslado", "alta_voluntaria", "registro_invalido", "cambio_servicio"],"tipo_herida": ["limpia", "limpia_contaminada", "contaminada", "sucia_infectada"],"tipo_hospital": ["hgs", "hgz", "hgr", "umae_traumatologia", "umae_especialidades", "umae_pediatria", "umae_cardiologia", "umae_otra"],"tipo_incapacidad": ["riesgo_trabajo", "enfermedad_general"],"tipo_pendiente": ["labs_prequirurgicos", "ecg", "rx_torax", "vpo", "vpa", "tomar_tsh", "labs_tomados", "hb_posquirurgica", "rx_control", "actualizar_labs", "donadores", "transfundir", "curacion", "envio_tercer_nivel", "a_cargo_otro_servicio", "otro", "preguntar_cronicas", "preguntar_alergias", "preguntar_anticoagulante", "lab_especial", "solicitar_ambulancia", "codigo_cie10", "complemento_diagnostico", "rx_lesion", "preguntar_cirugia", "anotar_cama", "programar_cirugia", "interconsulta", "otra_unidad", "hoja_quirurgica", "consentimiento", "material_osteosintesis", "estudio_gabinete", "en_condiciones"],"tipo_personal": ["jefe", "medico_base", "residente", "colegiada_medico", "colegiada_asistente", "moderador", "proveedor"],"tipo_valoracion": ["vpo", "vpa"],"tipo_vinculo_telegram": ["personal", "paciente"],"turno_laboral": ["matutino", "vespertino", "nocturno", "jornada_acumulada"],"turno_quirurgico": ["matutino", "vespertino", "nocturno"],"valor_actualizacion": ["sigue_igual", "mejoro", "empeoro", "puede_irse", "regresa_ortopedia"],"valoracion_preop": ["si", "no", "no_requiere"],"via_ingreso": ["posquirurgico", "urgencias", "otro_servicio", "consulta_externa"]
          }
        }
} as const

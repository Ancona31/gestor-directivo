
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
            "ambito":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"buscar_diagnosticos":
{ Args: { "limite"?: number,"texto": string }; Returns: {
              "cie10": string,"descripcion": string,"region_anatomica": Database["public"]['Enums']["region_anatomica"],"relevancia": number
            }[]
                           },
"buscar_procedimientos":
{ Args: { "limite"?: number,"servicio": string,"texto": string }; Returns: {
              "cie9mc": string,"complejidad": Database["public"]['Enums']["complejidad_procedimiento"],"duracion_estimada_min": number,"id": string,"nombre": string,"region_anatomica": Database["public"]['Enums']["region_anatomica"],"relevancia": number
            }[]
                           },
"canjear_enlace":
{ Args: { "ip": unknown,"navegador": string,"token": string,"usuario": string }; Returns: Database["public"]['Tables']["sesiones_dispositivo"]['Row']
                          SetofOptions: {
        from: "*"
        to: "sesiones_dispositivo"
        isOneToOne: true
        isSetofReturn: false
      } },
"cie10_empieza_con":
{ Args: { "codigo": string,"prefijo": string }; Returns: boolean
                           },
"crear_enlace":
{ Args: { "ambito": Database["public"]['Enums']["ambito_acceso"],"servicio": string }; Returns: string
                           },
"declarar_personal":
{ Args: { "personal": string }; Returns: undefined
                           },
"dias_estancia_esperados":
{ Args: { "cie10": string,"servicio": string }; Returns: number
                           },
"es_jefe":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"espera_reintento":
{ Args: { "intentos": number }; Returns: string
                           },
"expandir_termino":
{ Args: { "p": string }; Returns: string
                           },
"fecha_bitacora":
{ Args: { "instante": string }; Returns: string
                           },
"fecha_merida":
{ Args: { "instante": string }; Returns: string
                           },
"fn_encolar_mensaje":
{ Args: { "p_canal": Database["public"]['Enums']["canal_mensaje"],"p_clave_idempotencia": string,"p_correo_destino"?: string,"p_destinatario_id": string,"p_destinatario_tipo": Database["public"]['Enums']["destinatario_mensaje"],"p_enviar_desde"?: string,"p_notificacion_id"?: string,"p_plantilla": string,"p_servicio_id": string,"p_variables": Json }; Returns: string
                           },
"fn_notificar":
{ Args: { "p_clave_dedupe": string,"p_cuerpo"?: string,"p_destinatario_id"?: string,"p_recurso_id"?: string,"p_recurso_tipo"?: string,"p_servicio_id": string,"p_severidad": Database["public"]['Enums']["severidad_notificacion"],"p_tipo": string,"p_titulo": string }; Returns: string
                           },
"generar_codigo_telegram_jefe":
{ Args: { "personal": string }; Returns: string
                           },
"generar_codigo_vinculo_telegram":
{ Args: { "p_personal_id": string }; Returns: string
                           },
"jefe":
{ Args: Record<PropertyKey, never>; Returns: Database["public"]['Tables']["personal"]['Row']
                          SetofOptions: {
        from: "*"
        to: "personal"
        isOneToOne: true
        isSetofReturn: false
      } },
"marcar_enviado":
{ Args: { "p_id": string,"p_toma_id"?: string }; Returns: boolean
                           },
"marcar_fallido":
{ Args: { "p_definitivo"?: boolean,"p_error": string,"p_id": string,"p_toma_id"?: string }; Returns: Database["public"]['Enums']["estado_mensaje"]
                           },
"mensajes_max_intentos":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"meta_tiempo_para":
{ Args: { "cie10": string,"servicio": string }; Returns: Database["public"]['Tables']["metas_tiempo"]['Row']
                          SetofOptions: {
        from: "*"
        to: "metas_tiempo"
        isOneToOne: true
        isSetofReturn: false
      } },
"normalizar_busqueda":
{ Args: { "t": string }; Returns: string
                           },
"normalizar_cie10":
{ Args: { "t": string }; Returns: string
                           },
"personal_declarado":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"personal_telegram":
{ Args: Record<PropertyKey, never>; Returns: {
              "personal_id": string,"telegram_usuario": string
            }[]
                           },
"plantillas_mensaje":
{ Args: Record<PropertyKey, never>; Returns: {
              "asunto": string,"canales": (Database["public"]['Enums']["canal_mensaje"])[],"clave": string,"texto": string,"variables": Json
            }[]
                           },
"prefijos_cie10_validos":
{ Args: { "p": (string)[] }; Returns: boolean
                           },
"registrar_entrante_telegram":
{ Args: { "p_chat_id": number,"p_comando": string,"p_resultado": string }; Returns: undefined
                           },
"registrar_intento":
{ Args: { "clave": string,"maximo": number,"ventana": string }; Returns: boolean
                           },
"renderizar_mensaje":
{ Args: { "p_plantilla": string,"p_variables": Json }; Returns: {
              "asunto": string,"texto": string
            }[]
                           },
"revocar_sesion":
{ Args: { "sesion": string }; Returns: undefined
                           },
"sembrar_catalogos_servicio":
{ Args: { "servicio": string }; Returns: Json
                           },
"servicio_id":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"sesion":
{ Args: Record<PropertyKey, never>; Returns: Database["public"]['Tables']["sesiones_dispositivo"]['Row']
                          SetofOptions: {
        from: "*"
        to: "sesiones_dispositivo"
        isOneToOne: true
        isSetofReturn: false
      } },
"sin_acentos":
{ Args: { "t": string }; Returns: string
                           },
"texto_de_busqueda":
{ Args: { "base": string,"sinonimos": (string)[] }; Returns: string
                           },
"tomar_mensajes":
{ Args: { "p_lote": number }; Returns: {
              "asunto": string,"canal": Database["public"]['Enums']["canal_mensaje"],"destino": string,"id": string,"intentos": number,"texto": string,"toma_id": string
            }[]
                           },
"tsquery_prefijos":
{ Args: { "q": string }; Returns: unknown
                           },
"umbrales_de_fabrica":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"umbrales_validos":
{ Args: { "u": Json }; Returns: boolean
                           },
"unidad_id":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"valor_variable_valido":
{ Args: { "tipo": string,"valor": Json }; Returns: boolean
                           },
"vincular_telegram_personal":
{ Args: { "p_chat_id": number,"p_codigo": string }; Returns: string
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
            "cat_diagnosticos": {
                  Row: {
                    "actualizado_en": string,"busqueda": unknown,"busqueda_texto": string | null,"cie10": string,"creado_en": string,"descripcion": string,"region_anatomica": Database["public"]['Enums']["region_anatomica"] | null,"sinonimos": (string)[]
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"busqueda"?: never,"busqueda_texto"?: never,"cie10": string,"creado_en"?: string,"descripcion": string,"region_anatomica"?: Database["public"]['Enums']["region_anatomica"] | null,"sinonimos"?: (string)[]
                  }
                  Update: {
                    "actualizado_en"?: string,"busqueda"?: never,"busqueda_texto"?: never,"cie10"?: string,"creado_en"?: string,"descripcion"?: string,"region_anatomica"?: Database["public"]['Enums']["region_anatomica"] | null,"sinonimos"?: (string)[]
                  }
                  Relationships: [
                    
                  ]
                },"cat_procedimientos": {
                  Row: {
                    "activo": boolean,"actualizado_en": string,"busqueda": unknown,"busqueda_texto": string | null,"cie9mc": string | null,"complejidad": Database["public"]['Enums']["complejidad_procedimiento"],"creado_en": string,"duracion_estimada_min": number | null,"id": string,"nombre": string,"region_anatomica": Database["public"]['Enums']["region_anatomica"],"servicio_id": string,"sinonimos": (string)[],"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "activo"?: boolean,"actualizado_en"?: string,"busqueda"?: never,"busqueda_texto"?: never,"cie9mc"?: string | null,"complejidad": Database["public"]['Enums']["complejidad_procedimiento"],"creado_en"?: string,"duracion_estimada_min"?: number | null,"id"?: string,"nombre": string,"region_anatomica": Database["public"]['Enums']["region_anatomica"],"servicio_id": string,"sinonimos"?: (string)[],"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "activo"?: boolean,"actualizado_en"?: string,"busqueda"?: never,"busqueda_texto"?: never,"cie9mc"?: string | null,"complejidad"?: Database["public"]['Enums']["complejidad_procedimiento"],"creado_en"?: string,"duracion_estimada_min"?: number | null,"id"?: string,"nombre"?: string,"region_anatomica"?: Database["public"]['Enums']["region_anatomica"],"servicio_id"?: string,"sinonimos"?: (string)[],"unidad_id"?: string,"version"?: number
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
      foreignKeyName: "configuracion_historial_unidad_id_fkey"
      columns: ["unidad_id"]
isOneToOne: false
      referencedRelation: "unidades"
      referencedColumns: ["id"]
    }
                  ]
                },"configuracion_servicio": {
                  Row: {
                    "actualizado_en": string,"banderas": NonNullable<Json>,"membrete": NonNullable<Json>,"quirofano": NonNullable<Json>,"servicio_id": string,"turnos_atencion": NonNullable<Json>,"umbrales": NonNullable<Json>,"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"banderas"?: NonNullable<Json>,"membrete"?: NonNullable<Json>,"quirofano"?: NonNullable<Json>,"servicio_id": string,"turnos_atencion"?: NonNullable<Json>,"umbrales"?: NonNullable<Json>,"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "actualizado_en"?: string,"banderas"?: NonNullable<Json>,"membrete"?: NonNullable<Json>,"quirofano"?: NonNullable<Json>,"servicio_id"?: string,"turnos_atencion"?: NonNullable<Json>,"umbrales"?: NonNullable<Json>,"unidad_id"?: string,"version"?: number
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
      foreignKeyName: "mensajes_salientes_notificacion_id_fkey"
      columns: ["notificacion_id"]
isOneToOne: false
      referencedRelation: "notificaciones"
      referencedColumns: ["id"]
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
      foreignKeyName: "notificaciones_destinatario_id_fkey"
      columns: ["destinatario_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notificaciones_destinatario_id_fkey"
      columns: ["destinatario_id"]
isOneToOne: false
      referencedRelation: "personal_lista"
      referencedColumns: ["id"]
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
                },"personal": {
                  Row: {
                    "activo": boolean,"actualizado_en": string,"auth_user_id": string | null,"creado_en": string,"grado": string | null,"id": string,"matricula": string | null,"nombre_completo": string,"servicio_id": string,"telegram_usuario": string | null,"tipo": Database["public"]['Enums']["tipo_personal"],"turno": Database["public"]['Enums']["turno_laboral"] | null,"unidad_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "activo"?: boolean,"actualizado_en"?: string,"auth_user_id"?: string | null,"creado_en"?: string,"grado"?: string | null,"id"?: string,"matricula"?: string | null,"nombre_completo": string,"servicio_id": string,"telegram_usuario"?: string | null,"tipo": Database["public"]['Enums']["tipo_personal"],"turno"?: Database["public"]['Enums']["turno_laboral"] | null,"unidad_id": string,"version"?: number
                  }
                  Update: {
                    "activo"?: boolean,"actualizado_en"?: string,"auth_user_id"?: string | null,"creado_en"?: string,"grado"?: string | null,"id"?: string,"matricula"?: string | null,"nombre_completo"?: string,"servicio_id"?: string,"telegram_usuario"?: string | null,"tipo"?: Database["public"]['Enums']["tipo_personal"],"turno"?: Database["public"]['Enums']["turno_laboral"] | null,"unidad_id"?: string,"version"?: number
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
                },"sesiones_dispositivo": {
                  Row: {
                    "ambito": Database["public"]['Enums']["ambito_acceso"],"creado_en": string,"enlace_id": string,"etiqueta": string | null,"id": string,"ip": unknown,"navegador": string | null,"personal_declarado_id": string | null,"revocada_en": string | null,"servicio_id": string,"ultimo_uso_en": string,"unidad_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "ambito": Database["public"]['Enums']["ambito_acceso"],"creado_en"?: string,"enlace_id": string,"etiqueta"?: string | null,"id": string,"ip"?: unknown,"navegador"?: string | null,"personal_declarado_id"?: string | null,"revocada_en"?: string | null,"servicio_id": string,"ultimo_uso_en"?: string,"unidad_id": string
                  }
                  Update: {
                    "ambito"?: Database["public"]['Enums']["ambito_acceso"],"creado_en"?: string,"enlace_id"?: string,"etiqueta"?: string | null,"id"?: string,"ip"?: unknown,"navegador"?: string | null,"personal_declarado_id"?: string | null,"revocada_en"?: string | null,"servicio_id"?: string,"ultimo_uso_en"?: string,"unidad_id"?: string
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
      foreignKeyName: "telegram_vinculos_personal_id_fkey"
      columns: ["personal_id"]
isOneToOne: false
      referencedRelation: "personal"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "telegram_vinculos_personal_id_fkey"
      columns: ["personal_id"]
isOneToOne: false
      referencedRelation: "personal_lista"
      referencedColumns: ["id"]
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
                },"unidades": {
                  Row: {
                    "actualizado_en": string,"clues": string | null,"creado_en": string,"id": string,"nivel_atencion": number,"nombre": string,"zona_horaria": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_en"?: string,"clues"?: string | null,"creado_en"?: string,"id"?: string,"nivel_atencion"?: number,"nombre": string,"zona_horaria"?: string
                  }
                  Update: {
                    "actualizado_en"?: string,"clues"?: string | null,"creado_en"?: string,"id"?: string,"nivel_atencion"?: number,"nombre"?: string,"zona_horaria"?: string
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            "personal_lista": {
                  Row: {
                    "id": string,"nombre_completo": string,"tipo": Database["public"]['Enums']["tipo_personal"]
                  }
                  ComputedFields: never
                  Insert: {
                           "id"?: string | null,"nombre_completo"?: string | null,"tipo"?: Database["public"]['Enums']["tipo_personal"] | null
                         }
                        Update: {
                           "id"?: string | null,"nombre_completo"?: string | null,"tipo"?: Database["public"]['Enums']["tipo_personal"] | null
                         }
                        Relationships: [
                    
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
            "ambito_acceso": "personal"|"quirofano"|"kiosko"|"pantalla","canal_mensaje": "telegram"|"correo","complejidad_procedimiento": "menor"|"mayor"|"alta","destinatario_mensaje": "personal"|"paciente"|"proveedor","estado_mensaje": "pendiente"|"enviando"|"enviado"|"fallido"|"cancelado","region_anatomica": "hombro"|"humero"|"codo"|"antebrazo"|"muneca"|"mano"|"columna"|"pelvis"|"cadera"|"femur"|"rodilla"|"tibia"|"tobillo"|"pie"|"otro","severidad_notificacion": "info"|"atencion"|"urgente","tipo_personal": "jefe"|"medico_base"|"residente","tipo_vinculo_telegram": "personal"|"paciente","turno_laboral": "matutino"|"vespertino"|"nocturno"|"jornada_acumulada"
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
            "ambito_acceso": ["personal", "quirofano", "kiosko", "pantalla"],"canal_mensaje": ["telegram", "correo"],"complejidad_procedimiento": ["menor", "mayor", "alta"],"destinatario_mensaje": ["personal", "paciente", "proveedor"],"estado_mensaje": ["pendiente", "enviando", "enviado", "fallido", "cancelado"],"region_anatomica": ["hombro", "humero", "codo", "antebrazo", "muneca", "mano", "columna", "pelvis", "cadera", "femur", "rodilla", "tibia", "tobillo", "pie", "otro"],"severidad_notificacion": ["info", "atencion", "urgente"],"tipo_personal": ["jefe", "medico_base", "residente"],"tipo_vinculo_telegram": ["personal", "paciente"],"turno_laboral": ["matutino", "vespertino", "nocturno", "jornada_acumulada"]
          }
        }
} as const

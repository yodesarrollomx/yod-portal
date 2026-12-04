# Contratos de datos e identidad

> Generado desde modelo.json. No editar a mano. Revisión 2026-12-04.emd-reconciliacion.1 · 2026-12-04.

Estos contratos no contienen registros reales. Su alcance de evidencia se indica individualmente.

## CTR-PORTERO

- Componentes: GAS-PORTERO, SYS-YOD-OS.
- Evidencia: Cliente yod-acceso/app/shell; backend vivo pendiente.
- Entrada/campos: `credencial de sesión`, `código de tablero cuando aplica`.
- Salida: ok, nombre, correo, rol, boards.

- Cada backend autoriza su operación
- Rechazo explícito no se convierte en permiso por cache o respaldo
- Cambio de token invalida datos y respuestas pendientes

## CTR-MOVIMIENTOS

- Componentes: SYS-FLUJO, SHEET-FLUJO.
- Evidencia: Encabezados Sheets leídos el 2026-09-30; no se publican filas.
- Entrada/campos: `id`, `fecha`, `tipo`, `monto`, `beneficiario`, `proyecto`, `notas`, `capturadoPor`, `timestamp`, `borrada`, `facturado`, `linkComprobante`, `historial`.
- Salida: saldos por bolsa, historial.

- Conservar trazabilidad y referencias
- Confirmar escritor servidor antes de afirmar guardado
- Transferencias parciales requieren conciliación; no reintentar automáticamente sin idempotencia servidor

## CTR-PAGOS

- Componentes: SYS-FLUJO, SYS-YOD-OS, SHEET-FLUJO.
- Evidencia: Encabezados Sheets y contrato frontend comprobados.
- Entrada/campos: `id`, `concepto`, `monto`, `fechaLimite`, `tipoPago`, `prioridad`, `proyecto`, `estado`, `timestamp`, `historial`.
- Salida: obligaciones pendientes, proyección de efectivo.

- El campo canónico de pagos es estado
- Compatibilidad con estatus solo cuando estado no existe
- Los pagos Pagado no cuentan como obligación pendiente

## CTR-INGRESOS

- Componentes: SYS-FLUJO, SHEET-FLUJO.
- Evidencia: Encabezados Sheets y frontend comprobados.
- Entrada/campos: `id`, `concepto`, `monto`, `fechaEsperada`, `estatus`, `proyecto`, `timestamp`.
- Salida: seguimiento de ingresos esperados.

- El campo canónico de ingresos esperados es estatus
- Las etapas visibles son Por gestionar, Por facturar, Facturado y Cobrado
- Cobrado en una pantalla no demuestra conciliación bancaria automática

## CTR-CATALOGO

- Componentes: SYS-YOD-OS, GAS-CATALOGO, SHEET-CATALOGO.
- Evidencia: Control Maestro y catálogo técnico; hay diferencias registradas.
- Entrada/campos: `system_id`, `sistema`, `función`, `url`, `repositorio`, `fuente_datos`, `estado`, `sensibilidad`, `responsable_id`, `última_revisión`, `notas`.
- Salida: menú y destinos permitidos.

- Un system_id identifica el sistema; resolver alias de portal explícitamente
- El catálogo no concede permisos de backend
- Dependencias institucionales de Sheets no equivalen al grafo de software

## CTR-PPP-SHEETS

- Componentes: SYS-POTENCIALES, GAS-PORTERO, SHEET-PORTERO, SHEET-PPP-MODELOS, SYS-CONTROL.
- Evidencia: Decisión explícita de Dirección y contrato público de cálculo nativo; pruebas aisladas y lectura de piloto documentadas en registro privado..
- Entrada/campos: `caso_id`, `escenario_id`, `campos de cantidad permitidos`, `revision_esperada`, `request_id`, `actor autenticado`.
- Salida: revision, versión activa, entradas canónicas, resultados calculados, flujo mensual, geometría y etapas, fuentes y auditoría.

- Datos y fórmulas viven en el libro privado por caso; no mantener motor financiero paralelo
- Las fórmulas están protegidas para propietario; AI actúa con su autorización y registra cambios
- Servidor resuelve el destino y verifica permisos, límites y revisión antes de escribir
- Una respuesta pendiente, conflicto o desconexión conserva el último dato confirmado con estado explícito
- Auditar antes/después y no marcar producción comprobada sin lectura pública final
- Extensión multivolumen autorizada dentro del Portero existente: conservar URL, scopes, ACL y contratos de otros modelos; no crear otra implementación ni inferir despliegue por fuente.
- El transporte leído conserva entradas y resultados de todas las versiones; el flujo mensual puede enviarse solo para la activa. Validar ese flujo al abrirla y no exigir ni inventar flujo de versiones inactivas.

## CTR-PUBLICADOR-GITHUB

- Componentes: SYS-YOD-OS, SYS-SALA, GAS-SALA, SYS-MARKETING, EXT-ACTIONS, EXT-GITHUB-PUBLISHER-APP.
- Evidencia: Fallo observado de PR automáticos y política oficial de GitHub para GITHUB_TOKEN; diseño de identidad propia con privilegios limitados..
- Entrada/campos: `commit de rama preparado`, `repositorio permitido`, `identidad temporal de App`.
- Salida: PR revisable, checks del commit exacto, publicación confirmada o fallo explícito.

- App privada instalada solamente en sala-edicion y aurum-board; contents:read y pull_requests:write
- La identidad App se usa exclusivamente en POST /pulls; push, comprobación y merge conservan GITHUB_TOKEN
- Nunca reemplazar revisiones requeridas por checks sintéticos, quitar protección ni omitir aprobación de GitHub
- Verificar SHA exacto, comprobaciones completas y merge permitido por el proveedor; espera limitada ante checks vacíos
- Sala confirma publicación de recursos antes de montar sus referencias en Apps Script
- Sin cambios o en simulación no se necesita ni se crea token App
- Llave privada solo en secretos cifrados y registro privado; ninguna credencial personal en CI

## CTR-AUTORIZACION-OPERACIONES

- Componentes: SYS-YOD-OS, SYS-POTENCIALES, SYS-OBRA, SYS-FLUJO, GAS-PORTERO, GAS-OBRA, GAS-FLUJO, GAS-CRM, GAS-CATALOGO, SHEET-PORTERO, SHEET-CATALOGO.
- Evidencia: Revisión de fuentes activas y pruebas aisladas con datos sintéticos; evidencia sensible preservada en el registro privado..
- Entrada/campos: `credencial vigente`, `operación y recurso explícitos`, `identidad canónica del servidor`, `solicitud y clave de repetición cuando corresponde`.
- Salida: resultado permitido o rechazo explícito, actor comprobado y revisión para auditoría, estado parcial explícito ante fallo de escritura.

- La caché conserva permisos explícitos y jamás amplía una autorización; vacío no equivale a acceso universal
- Leer todos los tableros no concede administración de identidades
- Autorizar una operación requiere identidad y rol comprobados por el servidor; un nombre enviado por el cliente no acredita a quien firma
- Los datos de negocio exigen el recurso autorizado; salud pública solo informa estado técnico general
- Prevalidar todas las columnas y valores antes de escribir; conservar semántica de reintento y detectar otra solicitud con la misma clave
- Preservar endpoints e implementaciones existentes y cualquier trabajo concurrente del editor
- No probar operaciones financieras ni permisos escribiendo en producción; usar dobles y contraste de esquema autorizado

## CTR-EMD-PINS-ACK

- Componentes: SYS-EMD, GAS-EMD, SHEET-EMD, EXT-ACTIONS.
- Evidencia: Propuesta de corrección del sistema privado; evidencia técnica y operativa restringida..
- Entrada/campos: `Diana estructural de pantalla y nota de mejora`, `Identificador de nota para repetición segura`, `Configuración explícita del puente manual`.
- Salida: Confirmación válida por nota o error visible, Cola conservada ante rechazo o confirmación inválida, Resultado final de revisión con pruebas y bloqueos.

- La diana no depende del texto de respuestas ni contiene datos personales
- Una nota rechazada no detiene el envío de otras; solo una confirmación válida permite retirarla de la cola
- Configuración ausente nunca se informa como éxito de revisión
- El puente manual no compite con la ronda programada del agente
- Inicio y configuración no equivalen a ejecución terminada ni a recuperación validada
- No se alteran respuestas, 28 preguntas, escala, matriz, asignaciones ni permisos existentes

## CTR-EMD-TIMING

- Componentes: SYS-EMD, GAS-EMD, SHEET-EMD.
- Evidencia: Propuesto; contrato y evidencia restringidos al repositorio privado.
- Entrada/campos: `sesión autorizada`, `asignación propia`, `duración activa acumulada`, `secuencia idempotente`.
- Salida: confirmación sin respuestas, estimación agregada cuando exista muestra suficiente, Disponibilidad explícita de instrumentación y muestra agregada.

- No altera preguntas, escala, asignaciones o respuestas
- La medición no bloquea el recorrido de evaluación
- Pausas, sesiones concurrentes, QA y observaciones incompletas no contaminan el promedio
- No publica tiempos individuales ni permite acceso anónimo al agregado
- No infiere duración a partir de marcas de última modificación
- El cliente solo inicia medición cuando el servidor declara instrumentación compatible; QA no habilita instrumentación
- La estimación exige al menos cinco cuestionarios completos de tres evaluadores de una misma campaña
- Los reintentos validan la misma secuencia, acumulado y flags de cierre/pausa; no mezclan solicitudes diferentes

## CTR-EMD-PROFILES

- Componentes: SYS-EMD, GAS-EMD, SHEET-EMD, EXT-DRIVE.
- Evidencia: Propuesta del sistema privado; detalles físicos y evidencia restringidos al repositorio privado..
- Entrada/campos: `Sesión autorizada e identidad canónica propia`, `JPEG normalizado localmente a 512 × 512 píxeles, máximo 256 KiB, con recorte manual`, `Revisión esperada e identificador de mutación`, `Consulta de hasta 30 asignaciones autorizadas por solicitud`, `Estado de evaluación ya confirmado: off, yellow o green`, `Publicación interna del agente: identidad canónica, revisión/hash/archivo del original y archivo derivado privado verificado`, `Derivado homologado interno JPEG existente o PNG estricto de 512 × 512 con transparencia; nunca PNG como original subido por participante`.
- Salida: Confirmación de revisión y mutación sin exponer ubicación privada, Imagen autenticada en memoria, sin URL de Drive, o perfil sin foto, Foto o silueta con apariencia derivada del estado confirmado y respaldo textual accesible, Conflicto o error explícito que conserva el estado confirmado, Original visible exclusivamente en Mi foto de su propietario; tableros reciben solo derivado homologado vigente o silueta, Extensión propuesta getProfiles: indicadores hasOriginal y hasPublishedDerivative para identidades ya autorizadas; coordinación distingue foto faltante de original pendiente de homologación..

- Carga y retirada derivan propietario de la identidad canónica del servidor, incluida compatibilidad de acceso legado; no aceptar identidad del cliente ni inventar personas o cargos
- Lectura de evaluador y evaluado solo para asignaciones propias autorizadas; revisor limitado a asignaciones activas y QA separado, sin leer respuestas
- Carpeta dedicada dentro de carpeta existente, ambas privadas y sin editores/lectores explícitos; verificar también privacidad del archivo y rechazar destinos compartidos
- Pestaña privada de perfiles con identidad, archivo, revisión, mutación, digest, MIME, bytes y actualización; nunca guardar base64 en metadatos ni mezclar respuestas
- Servidor valida JPEG baseline, firma, dimensiones, cierre y máximo de 256 KiB; rechaza EXIF, comentarios y segmentos no permitidos tras normalización local
- La apariencia del perfil no crea ni infiere estados: usa exclusivamente off/yellow/green ya recibidos; conservar foco y nombre/estado accesibles sin depender solo del color, aunque no haya etiqueta visible de estado o relación.
- Revisión, mutación y digest deben coincidir para repetir resultado; conflicto o ACK inválido conserva el estado confirmado y no anuncia éxito
- Conservar implementación, URL, roles, 28 preguntas, escala, matriz y asignaciones; reutilizar autorización Drive existente
- La reversión de código no borra ni restaura datos de perfil o evaluación
- Drive y metadatos no forman una transacción atómica: preservar foto anterior hasta confirmación y documentar recuperación de escrituras parciales y archivos huérfanos
- La consulta no crea carpetas, archivos ni metadatos; solo una carga propia autorizada puede inicializarlos
- Verificar propietario, privacidad y ausencia de lectores/editores explícitos en ancestros; rechazar unidades compartidas y revalidar privacidad antes de confirmar un reintento
- La identidad de mutación vincula propietario, revisión base, MIME y bytes normalizados mediante digest
- Servicio avanzado Drive v3 obligatorio: listar permisos con paginación en archivo, carpeta y todos los ancestros hasta la raíz de Mi unidad; admitir únicamente el propietario esperado, coincidente con la identidad de ejecución
- Rechazar permisos de usuario, grupo, dominio o cualquiera distintos del único propietario, unidades compartidas y recursos sin propietario; Access.PRIVATE por sí solo no prueba ausencia de permisos heredados o de grupo
- Si el servicio avanzado o la inspección completa de ACL no están disponibles, mostrar error y rechazar operación sin fallback a DriveApp; habilitar servicio/API requiere comprobación de configuración y reutiliza el alcance Drive existente
- La codificación JPEG del recorte usa solo píxeles RGBA sRGB de 512 × 512, con calidad acotada; no copia EXIF, ICC, comentarios ni metadatos del archivo o del codificador del navegador. El código versionado se incorpora al cliente; sin ejecución o envío a un servicio tercero.
- El portal no ejecuta eliminación de fondo ni envía imágenes a editores externos. El tratamiento solicitado corresponde al agente en recorridos autorizados, usando su herramienta de imagen y preservando identidad; no inventar rostro, ropa o pose ausente.
- Separar original y derivado: original solo en Mi foto del propietario, nunca en tableros de participante/coordinación ni compartido con evaluadores. Un upload no equivale a homologación.
- Publicar únicamente por función interna privada, con ACL e integridad comprobadas, respaldo y comparación de identidad, revisión, hash y archivo fuente bajo bloqueo; upload posterior invalida derivado obsoleto.
- Reintento de publicación vincula mutación, fuente y derivado mediante digest; no duplica revisión y no puede sustituir una foto más reciente.
- Lecturas de originales/derivados vacías no crean archivos, carpetas ni tablas; el tratamiento del agente no altera respuestas, instrumento, matriz o accesos.
- Permitir PNG únicamente en publicación interna de derivados: validar formato íntegro, dimensiones exactas, tamaño acotado y ausencia de metadatos no permitidos; conservar JPEG baseline para originales y derivados existentes
- El formato del derivado no amplía RPC, acceso, ACL, revisión, comparación de fuente o repetición idempotente; MIME y digest deben corresponder a bytes validados
- Nombre completo y cargo solo desde fuente verificada; no inventar cargos ni identidades. El borde usa exclusivamente estado confirmado, con alternativa accesible aunque se retiren etiquetas visibles de estado/relación
- Sin cargo verificado, la segunda línea puede mostrar el marcador Puesto identificado de forma accesible como pendiente; no representa un cargo real ni modifica matriz o asignaciones
- PNG interno: estático 512 × 512, 8 bits RGB/RGBA, sin interlazado, máximo 256 KiB; solo IHDR inicial, IDAT consecutivos e IEND final. Verificar CRC, zlib/DEFLATE completo sin diccionario, expansión exacta y Adler32; rechazar metadatos auxiliares, animación, paleta y bytes sobrantes. Límites de chunks/bloques acotan validación. MIME y extensión privados deben coincidir con bytes y digest
- Los indicadores de seguimiento respetan la misma ACL y segregación QA; no revelan original, archivo, hash ni respuesta de otra persona. Originales retirados y derivados invalidados no se presentan como vigentes.
- Lectura de seguimiento no crea recursos ni implica envío de recordatorios. Foto subida y foto publicada son estados diferentes; no inferirlos únicamente de image:null.

## CTR-EMD-DRAFTS

- Componentes: SYS-EMD, STORE-EMD-DRAFTS, GAS-EMD, SHEET-EMD.
- Evidencia: Diseño propuesto con fallos reproducidos mediante datos sintéticos; evidencia y detalle operativo privados..
- Entrada/campos: `Sesión actualmente autenticada y evaluación asignada`, `Snapshot clonado sincrónicamente de revisión base, respuestas confirmadas, borrador y mutación pendiente`, `Decisión explícita de revisar y recuperar una copia local`.
- Salida: Copia cifrada confirmada únicamente al completar la transacción local, Comparación local/servidor para revisión de la persona, Aviso de copia local indisponible, conflicto o confirmación real del servidor.

- Alcance de base local derivado con SHA-256 del enlace vigente, con separación de dominio; nunca persistir la credencial
- AES-GCM de 256 bits con clave no exportable derivada por HKDF-SHA256 en memoria; IV aleatorio nuevo por escritura y datos autenticados que vinculan esquema, alcance, evaluación, escritor y versión
- Campos de respuestas y mutación permanecen cifrados; la credencial y la clave no se almacenan en el payload ni en registros locales
- Identificador aleatorio nuevo por carga/pestaña y control atómico de versión evitan que otra pestaña o snapshot atrasado reemplace el borrador
- Clonar snapshot antes de operaciones asíncronas; cifrar fuera de la transacción y confirmar durabilidad solo en oncomplete
- Recuperar solo después de autenticar y obtener la evaluación propia vigente; revisar local frente a servidor antes de enviar, sin recuperación automática ni rebase ciego
- Mutación con confirmación perdida se repite con el mismo identificador y payload solo tras revisión; un cierre pendiente requiere consentimiento nuevo y explícito
- Evaluación cerrada en servidor permanece cerrada; copia local solo se puede inspeccionar o descartar, sin reabrir ni escribir
- Restaurar como copia independiente y retirar el original solo con revisión/confirmación exactas y compare-and-swap; no borrar otra pestaña a ciegas
- Ediciones hechas durante un envío sobreviven a su confirmación; cambios de identidad/evaluación invalidan callbacks anteriores
- Fallo o ausencia de IndexedDB/criptografía se informa sin bloquear memoria ni envío al servidor; nunca mostrar cierre confirmado por persistencia local
- Copia del mismo navegador y enlace únicamente; no prometer recuperación en otro dispositivo ni cambiar 28 preguntas, escala, asignaciones, permisos o backend

## CTR-EMD-CONTACTS

- Componentes: SYS-EMD, GAS-EMD, SHEET-EMD.
- Evidencia: Diseño propuesto del sistema privado; el atlas no contiene nombres, correos, enlaces ni archivos..
- Entrada/campos: `Sesión de revisor autorizada y separación normal/QA`, `Archivo CSV, TSV o XLSX acotado a 250 filas`, `Identificador de persona exacto o nombre normalizado único y correo`, `Revisión esperada e identificador de mutación del lote`.
- Salida: Vista previa por fila sin escritura, Confirmación exacta del lote o conflicto sin sobrescritura, Asunto y recordatorio copiable sin envío.

- La lectura de preparación no crea pestañas ni lee respuestas o notas; solo usa asignaciones activas autorizadas
- Un nombre ambiguo, persona inexistente, correo inválido o duplicado bloquea el guardado completo
- Revisor normal y QA no comparten catálogos ni contactos
- La escritura exige revisión vigente; el reintento de ACK perdido reutiliza la misma mutación y contenido
- Una mutación reutilizada con otro contenido falla de forma explícita
- No emitir accesos, regenerar enlaces, reiniciar evaluaciones, enviar correos ni exponer enlaces personales
- No modificar 28 preguntas, escala, matriz, asignaciones, permisos, respuestas o estados de evaluación
- La reversión de código conserva contactos y registros de negocio; no borrar datos como parte del rollback

## CTR-EMD-DIRECTORY

- Componentes: SYS-EMD, GAS-EMD, SHEET-EMD.
- Evidencia: Excel aportado, coincidencias y detalles privados fuera del atlas..
- Entrada/campos: `Padrón nominal con identificador canónico, nombre exacto, puesto, nivel y jefe canónico`, `Hash esperado del directorio privado vigente`.
- Salida: Cargo solo de asignación propia, Organigrama de negocio únicamente para coordinación autorizada, ACK de importación verificado o conflicto.

- No inferir cargos/jerarquía de letras de matriz, ni inventar integrantes
- Rechazar identidad distinta, jefe desconocido, ciclo y ausencia de cargo/nivel
- Respaldar privado antes de escribir; lectura no crea recursos; reintento exacto no duplica
- Separar QA y negocio; no leer respuestas para directorio ni escribir asignaciones, accesos, cuestionarios o estados

## CTR-DESPACHO-CORCHO

- Componentes: SYS-DESPACHO, SYS-TAREAS, GAS-OPERACION, STORE-DESPACHO-CORCHO, GAS-PORTERO, EXT-DRIVE.
- Evidencia: Fuente Corcho integrada en board-aurum PR #4 y frontend en yod-despacho PR #3; CHG-DESPACHO-CORCHO-PROVISIONAL-035 autoriza adapter provisional en Portero existente. Infraestructura privada preparada y preflight V57 comunicado; persistencia autenticada aún pendiente..
- Entrada/campos: `Sesión canjeada y validada servidor a servidor por Portero; identidad de propietario exacta con permiso DP vigente`, `Acción corchoGet o corchoSave; ID estable, versión esperada y payload JSON validado`, `Ejes configurables, notas con título/cuerpo, posición, color y estado activo o archivado`, `corchoGet: POST {action:corchoGet,k}; corchoSave: POST {action:corchoSave,k,version,data}`, `data:{axes:{ejeX,ejeY},notes}; versión CAS global, no versión independiente por nota`.
- Salida: Configuración y notas solo del propietario autorizado, ACK con versión confirmada o conflicto sin sobrescritura, Archivo/restauración con historial y sin borrado físico, Éxito sólo {ok:true,version,data:{axes:{ejeX,ejeY},notes}}; Save exige versión nueva y snapshot válido confirmado. Conflicto o ACK incompleto conserva el editor..

- El servidor deriva la identidad real de Portero; ignora identidad/rol enviados por el cliente. No amplía accesos de otros tableros ni sustituye getAll/update.
- Las lecturas no crean recursos ni exponen notas en getAll, catálogos, frontend estático, logs públicos u otros usuarios.
- La escritura exige LockService y versión esperada exacta. Rechaza conflicto, dato inválido o ID inconsistente antes de modificar el almacén.
- STORE-DESPACHO-CORCHO/Corcho contiene ID, versión y payload_json; @config conserva los ejes. JSON neutraliza fórmulas. No borrar notas ni filas.
- Archivo y restauración mantienen createdAt/updatedAt y versión; posiciones y ejes se validan con límites explícitos.
- No declarar guardado hasta ACK; fallos de red/carga muestran recuperación. No enviar borradores a terceros desde este contrato.
- Deploy usa implementación y permisos existentes, respaldando fuente y versión previa. Revert de código conserva notas y registros.
- CORCHO_SPREADSHEET_ID identifica un archivo independiente privado; no almacenar notas en el libro general de Operación ni alterar sus permisos.
- Antes de toda lectura/escritura comprobar principal de ejecución y propiedad única exacta del archivo y sus ancestros; revisar permissions.list paginado incl permisos publicados. Rechazar anyone, domain, otros usuarios, unidades compartidas, herencia no verificada o metadatos incompletos.
- Validación fresca sin caché ni fallback; las consultas de metadatos y permisos son solo GET. Si Drive o scopes no permiten certificar acceso, fallar cerrado con consentimiento_requerido sin añadir scopes, compartir archivos ni degradar protección automáticamente.
- Preparación del archivo puede crear únicamente pestaña Corcho y encabezados id/version/payload_json; cero notas de prueba, cero lecturas que creen recursos. La configuración del backend requiere identificar el proyecto vigente y su principal de ejecución.
- Provisional autorizado: sólo corchoGet/corchoSave de SYS-DESPACHO usan la URL Portero conocida actual. getAll/update y demás acciones conservan GAS-OPERACION; sin fallback de servidor para lectura ni escritura de Corcho.
- En GAS-PORTERO resolver localmente con canjearLigaLento_(key,'DP'): sin canje HTTP a sí mismo, sin renovar sesión y sin caché positiva. Exigir ok, correo de servidor igual al owner configurado y DP vigente según política existente; un rol administrativo de otro owner no basta.
- Mantener el Drive full guard existente: about.user del token efectivo, permissionId y correo coincidentes con owner único de archivo y ancestros; ACL completa paginada incluida vista published y raíz de Mi unidad. No sustituirlo por shared:false ni por una ACL histórica owner-only.
- La configuración puede usar propiedades existentes o fallback de módulo privado ya autorizado. Su resolución no escribe PropertiesService, no crea ni inicializa Sheet y no incluye IDs/correos/credenciales en fuentes o logs públicos.
- El dispatcher Corcho se integra antes del lock y de guards/caches genéricos sin alterar otras rutas; conserva JSON, límites, respuesta y semántica de error. LockService y CAS pertenecen al handler Corcho.
- Migración futura a Ops cambia sólo endpoint/adapter y conserva CTR-DESPACHO-CORCHO, identidad, full guard, archivo, IDs, versiones y archivo/restauración. Cortar el escritor provisional antes de habilitar Ops: locks de proyectos distintos no serializan entre sí.
- Rollback restaura frontend anterior por PR y versión activa anterior del backend en la misma implementación/URL, conservando cambios concurrentes del editor, configuración y ACL. Nunca borrar, recrear, limpiar ni restaurar Sheet/notas/ejes/versiones. Ante escritura incierta conciliar con corchoGet autenticado sin repetir Save a ciegas.

## CTR-AMALAYA-CHINCHES-ESTADO

- Componentes: SYS-AMALAYA, GAS-AMALAYA, SHEET-AMALAYA.
- Evidencia: Extensión compatible propuesta para conciliar chinches con el cierre real de GitHub..
- Entrada/campos: `Token del puente existente; lectura accion=chinches con incluirTomadas=si`, `POST action=chincheEstado con ID, URL canónica de issue, estado previo, destino terminada/descartada y evidencia del cierre GitHub`, `Consulta GitHub puede usar github_token efímero del job de conciliación con contents:read/issues:read, además del token actual que autoriza CAS.`.
- Salida: Lectura acotada de nuevas/tomadas para conciliación; consulta original mantiene solo nuevas, Cambio confirmado por ID con historial o conflicto sin sobrescritura; reintento idéntico idempotente.

- No confiar en un estado GitHub inventado por cliente: comprobar cierre y motivo autoritativos. Solo CLOSED/completed permite terminada y CLOSED/not_planned permite descartada.
- Validar repositorio canónico, issue, ID y estado previo bajo candado. Rechazar identidad distinta, URL arbitraria, conflicto o transición inválida.
- No editar texto original, roles, permisos, datos comerciales ni cerrar issues desde el puente. Lectura no crea datos.
- Registrar cambio en Historial y comprobar ok de la respuesta; HTTP 200 por sí solo no acredita éxito.
- Preservar token, implementación, URL, configuración y trabajo pendiente del editor. Revertir código conserva historial y registros.
- Pruebas aisladas; conciliación real limitada a IDs revisados y autorizados. Supuestos financieros y estados vacíos se muestran como tales sin inventar datos.
- github_token solo en Authorization hacia api.github.com/repos/yodesarrollo/amalaya-board/issues/<n> canónico. No almacenar, registrar, devolver ni reenviar a otro host. No reemplaza CHINCHES_TOKEN ni amplía autorización de estados.
- Separar conciliación de creación de issues; errores HTTP GitHub se devuelven como códigos controlados sin cuerpos privados ni credenciales. No imprimir payload ni URL con token.

## CTR-MOAC-ENCARGOS

- Componentes: SYS-TAREAS, GAS-OPERACION, SHEET-OPERACION, GAS-MOAC-METAS, SHEET-MOAC-METAS.
- Evidencia: Mejora de interfaz sobre contratos de tareas y objetivos existentes; implementación pendiente de integración..
- Entrada/campos: `Encargo original y acciones editables con título conciso`, `Proyecto y objetivo existentes elegidos explícitamente; identidad actual autorizada`.
- Salida: Creación de acción confirmada con ID y posterior vínculo confirmado a objetivo, Resultado parcial explícito si creación o vínculo no se confirma; conservación de texto original y trazabilidad.

- No inferir ni crear proyectos/objetivos para resolver una referencia ambigua. Conservar IDs, historia y fuente original.
- Interpretar TRUE/FALSE explícitamente: borrada siempre se excluye y archivada se oculta por defecto; no usar truthiness de strings.
- Datos sin clasificación quedan visibles para corregir y fuera de indicadores semanales válidos; no inventar fecha o pertenencia.
- No anunciar guardado completo hasta confirmación de tarea y vínculo. Con ACK perdido, conciliar marcador exacto antes de crear otra vez; ambigüedad permanece pendiente.
- Fallo de vínculo conserva el ID ya creado y permite completar ese vínculo sin duplicar la acción.
- Pruebas sintéticas fuera de producción; no modificar catálogo central ni permisos. Revertir frontend conserva registros de negocio.

## CTR-SALA-CONTENIDO-VETADO

- Componentes: SYS-SALA, GAS-SALA, SHEET-SALA, SVC-SALA-PRODUCTOR, SVC-SALA-EJECUTOR, EXT-MOTORES-MEDIA.
- Evidencia: Instrucción editorial y propuesta de cierre #49. Usa REGLAS existente sin nuevas pestañas, columnas, roles o endpoints..
- Entrada/campos: `Regla contenido_ubicaciones_vetadas como lista CSV aditiva en nombre/valor/descripcion`, `Textos nuevos de ideas, premisas, promesas, guiones, láminas, recetas y candidatas`.
- Salida: Rechazo de contenido o lote inválido antes de motores, red, montaje o escritura, Salida validada para etapas existentes sin alterar notas, IDs ni historial.

- Hermosillo, Sonora y México son el mínimo solicitado; configuración añade vetos y no retira ese mínimo. Comparación por palabra completa, sin distinguir mayúsculas o acentos.
- No inspeccionar ni reescribir URLs, IDs, zona horaria, notas editoriales, bitácora o historial como contenido editorial nuevo.
- Recepción proponer/ideas/arbol y compuertas nube frenan el lote completo antes de efectos. No producir primero y validar después.
- Conservar autorización y contratos de REGLAS y escritura actuales. No aprobar decisiones humanas ni publicar marketing como parte de una prueba.
- Código integrado, workflows, frontend y GAS se verifican por separado; fuente GAS versionada no prueba instalación.

## CTR-PPP-PATRIMONIAL-NATIVO

- Componentes: SYS-POTENCIALES, GAS-PORTERO, SHEET-PORTERO, SHEET-PPP-MODELOS.
- Evidencia: Propuesta de extensión nativa Patrimonial para #47; fórmulas, campos y datos se contrastan con fuente canónica antes de publicar..
- Entrada/campos: `Modelo Patrimonial tipado por caso registrado en PPP_LIBROS`, `Entradas allowlisted en tabla Campos; CUS máximo, pasillos en porcentaje y puertas Depa/Local con rentas independientes`, `Identidad PT/PA vigente, caso_id, revisión esperada y CAS existente`.
- Salida: Resultados, conciliación de áreas y años calculados por fórmulas protegidas en Sheets, Resultados confirmados conservados al editar; ausencia y demanda sobre capacidad informadas explícitamente.

- Frontend no calcula financieramente estas magnitudes ni sustituye fórmulas por resultados hardcodeados. No inventar reglas comerciales o límites normativos.
- CUS rige también en Profundizar; pasillos usan solo porcentaje. Mezcla de puertas conserva cantidades, áreas y rentas distintas.
- Dato ausente permanece pendiente, no se convierte en cero. Demanda que excede capacidad conserva el número y muestra discrepancia, sin recorte silencioso.
- Mantener endpoint, ACL PT/PA, IDs, caso_id, palabra, históricos, CAS y revisión. No cambiar lectura vertical ni datos de otros casos.
- Lectura tipada en pppLeerLibro_/sheet-cantidades conserva compatibilidad vertical. Registro y creación de modelo canónico documentados con fuente y rollback.
- Pruebas mixtas vivienda/comercio, CUS cero/ausente, pasillos 0/20, 1/N puertas, rentas distintas y exceso; cero POST de prueba de negocio.
- Recuperación #47 conserva caché y borrador vinculados al caso al navegar A/B/A; persistir metadatos de borrador antes de pintar y no presentar pendientes como confirmados.
- ACK perdido tras reload: recuperar el job exacto con request_id, payload y revisión originales sólo tras GET fresco autorizado. La caché de recibos de seis horas se consulta antes de CAS; recibo evictado y revisión obsoleta producen conflicto sin overwrite. No sustituir el job ni elevar revisión esperada para forzar escritura.
- Recuperación sobre activo/editor V65 preserva los otros siete archivos, manifest, URLs, scopes y ACL; adaptador presente en activo y editor final. Pruebas sintéticas y propuesta Atlas no certifican despliegue ni cierre de Sala #47.

## CTR-EMD-INVITES

- Componentes: GAS-EMD, SHEET-EMD, EXT-DRIVE, EXT-GMAIL.
- Evidencia: Propuesta de preparación privada y entrega controlada de invitaciones con enlaces existentes; consentimiento y lote real se acreditan antes de activar envío..
- Entrada/campos: `Coordinación reviewer vigente, catálogo y asignaciones autorizados con segregación QA/normal`, `Personas únicas 1..25, finalidad welcome/reminder/photo, ronda explícita estable y contactos verificados con revisión`, `Enlace participante existente, vigente y vinculado a identidad desde archivo privado autorizado; no emitir ni reiniciar accesos`, `Review HMAC privado con actor, personas, finalidad, ronda, digest y expiración15min; mutation estable; confirmación humana del lote exacto para enviar`.
- Salida: Preview con asunto, destinatario y cuerpo con enlace enmascarado; sin crear recursos, Borrador privado con enlaces existentes solo tras mutación explícita, Recibo por actor y mutation para consultar incluso tras expiración; submitted no acredita entrega, Ubicación privada de borrador confirmado sin compartir ni publicar enlaces, getInvitationPreparationStatus(admin) solo declara flags de preparación/envío, QA y maxBatch25 bajo ACL reviewer; sin leer ledger, participantes, enlaces o respuestas y sin crear recursos..

- Preparación y envío deshabilitados por defecto; secreto de firma y configuración se preparan por el propietario. No añadir scopes ni consentimiento automáticamente.
- Coordinación vigente en cada llamada y separación QA/normal. QA nunca envía correos reales. No leer ni convertir respuestas o puntajes como parte de esta propuesta.
- Validar correo, contacto/revisión, nombre e identidad del enlace existente antes de efectos. Dato ausente, formato legado incompatible, enlace vencido o revocado se rechazan, no se adivinan ni reemiten.
- Certificar privacidad y propietario único de archivo, carpeta, ancestros y libro de ledger mediante Drive con permisos exhaustivos antes de leer/escribir; fallar cerrado ante datos incompletos, otros permisos o unidades compartidas. No modificar permisos de almacenes de negocio para acomodar este contrato.
- Ledger InvitacionesLotes preserva MUTATION,DIGEST,ACTOR,OPERATION,STATUS,RECIPIENTS,DRAFT_FILE,UPDATED. Crear recurso solo por mutación explícita; reserva y flush antes de Mail; lecturas y preview sin creación.
- Mutation/digest/actor/operación inmutables y deduplicación por persona/correo/hash enlace/finalidad/ronda; reserva/resultado incierto o ACK perdido no permiten reenvío automático. Consultar y conciliar recibo. Nueva ronda exige elección humana.
- Borrador nuevo se crea vacío, se certifica privacidad antes de contenido y se revalida después; no reparar ACL silenciosamente. Drive y Sheets no ofrecen transacción conjunta de permisos y datos.
- Máximo25 y cuota suficiente para todo lote con reserva5; revalidar por destinatario y pausar restantes not_attempted si cae la cuota. No afirmar entrega por aceptación MailApp.
- Enviar exige scope script.send_mail consentido personalmente, configuración habilitada y aprobación humana explícita del lote concreto revisado. Ningún envío desde auditoría o pruebas.
- Sin tokens en tableros generales, Git, Atlas, logs o almacenamiento persistente del navegador. Limpiar UI al cambiar sesión y conservar mutation para conciliar ACK perdido.
- Publicar fuente con funciones deshabilitadas no acredita activación ni envío. Mantener manifest, endpoint, identidad y permisos actuales salvo consentimiento específico posterior.

## CTR-EMD-ENTRADA-CORPORATIVA

- Componentes: GAS-EMD.
- Evidencia: Propuesta de entrada HTTPS corporativa para #9, condicionada a dominio/ruta y alojamiento reales..
- Entrada/campos: `Ruta HTTPS corporativa elegida por propietario y endpoint GAS existente confirmado`, `Fragmento personal recibido en navegador sin trasladarlo a querystrings`.
- Salida: Redirección al portal Apps Script existente conservando fragmento personal.

- No copiar HTMLService a una web estática ni reemplazar google.script.run. No emitir/reiniciar enlaces.
- No publicar dominio inventado; configuración de DNS/alojamiento/certificado se verifica antes de activar.
- Enlace corporativo de entrada redirige a GAS: mantener toda sesión bajo dominio corporativo requeriría otra migración y contrato.
- No registrar ni publicar fragmentos personales o tokens; no ampliar permisos ni cambiar endpoint.

## CTR-SALA-PRODUCCION-ACOTADA

- Componentes: SYS-SALA, GAS-SALA, SHEET-SALA, SVC-SALA-PRODUCTOR, SVC-SALA-EJECUTOR, EXT-MOTORES-MEDIA, EXT-DRIVE.
- Evidencia: Propuesta de recuperación acotada de medio faltante para el encargo editorial #44; no ejecutar rescate global ni publicar marketing como parte del cierre..
- Entrada/campos: `ID exacto de trabajo existente y hash de fuente aprobado, con estado y evidencia vigentes contrastados`, `Fuentes canónicas existentes, decisiones editoriales y regla de contenido vigente`, `Modo offline explícito sin descargas, motores remotos ni cargos; dependencias locales aisladas`.
- Salida: Artefacto local privado verificado por hash, duración e integridad, o dependencia real explícita, Evidencia de producción real y durable solo cuando acceso y ubicación se acreditan; sin inventar IDs, rutas o marcas de completado.

- Filtrar objetivo antes de todo rescate, reintento, red, montaje o escritura. ID/hash no coincidentes se rechazan; no ampliar objetivo por --limite ni activar trabajos ajenos.
- Conservar decisiones del editor, versiones y contenido histórico; solo producir material vigente aprobado y que cumple CTR-SALA-CONTENIDO-VETADO. No reaprobar ni sobrescribir no.
- Offline prohíbe descargas de modelos y motores remotos; no sustituir silenciosamente el motor por otro no autorizado. Artefactos nuevos se mantienen privados y trazables a fuente aprobada.
- No marcar HECHO por generación local, prueba sintética o estado antiguo. Exigir archivo durable, integridad y acceso del ejecutor verificados; si falta credencial/ubicación, conservar pendiente y entregar evidencia privada.
- No alterar ACL de archivos o almacenes de negocio para acomodar recuperación. Cualquier actualización real requiere estado esperado fresco y manejo de conflicto, no reemplazo del historial.
- Pruebas usan fuentes sintéticas/dobles sin endpoints de negocio; una producción real específicamente autorizada se registra aparte y nunca se llama prueba. No lanzar workflows globales ni publicar a redes sociales.

## CTR-DESPACHO-3D-SECTION

- Componentes: SYS-YOD-OS, SYS-DESPACHO, GAS-PORTERO, SYS-SALA, GAS-SALA, SHEET-SALA, SYS-DESPACHO-3D.
- Evidencia: Petición del propietario del 3 de octubre de 2026: alojamiento directo GitHub e ingreso inmersivo desde Despacho, eliminando el segundo login del Site privado..
- Entrada/campos: `Ruta exacta #/despacho y perfil confirmado por Portero con permiso DP vigente`, `Destino fijo ../despacho3d/index.html de mismo origen; frontend neutro sin identidad o registros de negocio incluidos en el código público.`, `Evento yod:despacho:pin version 1 de la ventana/origen exactos del iframe activo: requestId UUID, target id/zone/kind/point, view position/quaternion/fov/mode, modelVersion y viewport`, `Evento compatible yod:despacho:pin version 2: mismo envelope/target interface más ui {surface,path,item}. Surface lista fija, path tag:nth-of-type sin atributos/IDs/texto máx600 y item ordinal nullable0..9999. Fallback UI mode map exige position/quaternion/fov null.`, `Extensión de view para panorama ortográfico: mode overview, fov null y orthographic {left,right,top,bottom,zoom} con límites finitos ordenados. Perspectiva v1/v2 y fallback map se conservan; ningún dato privado adicional.`.
- Salida: Sección Despacho inmersiva con recorrido, paneles de agentes, regreso a Inicio y enlace a Bandeja canónica., Iframe desmontado al salir, cerrar, cambiar usuario o invalidar autorización, Chinche revisable con ancla/cámara/versiones geométricas y encargo humano; contexto técnico en campo codigo existente.

- Conservar SYS-DESPACHO, DP, catálogo, allowlists y destinos canónicos. El Portero controla la entrada OS; cada backend sigue validando sus propios permisos.
- No añadir credenciales al iframe, URLs, hashes o mensajes. Ninguna credencial ni registro operativo se incluye en archivos estáticos públicos.
- No montar la oficina desde OS antes de perfil confirmado ni después de cambiar sesión, negar DP o abandonar la ruta. Ignorar mensajes de ventanas anteriores. El frontend estático público por sí solo no acredita acceso a datos.
- Aceptar solo metadatos geométricos v1 o referencias UI v2 de superficie/ruta/ordinal allowlisted, con claves, tipos, valores finitos y límites explícitos; rechazar campos extra, identidad, casos, nombres, hojas, URLs y credenciales.
- Un evento geométrico prepara un encargo revisable; no crea aprobación comercial ni escribe automáticamente en negocio. Reutilizar Chinches y el canal existente, con deduplicación por requestId.
- Cada borrador 3D conserva un guard efímero de ventana y sesión vigentes; al salir o invalidar autorización se cierra el compositor y se cancela su guard. Tras recargar o cambiar persona no se autoenvía un borrador 3D antiguo; su exportación manual conserva el contexto. Las Chinches generales mantienen su comportamiento existente.
- Sólo copiar interfaz, modelos y recursos visuales neutros al repositorio público. Datos, memoria, documentos, nombres de casos e identificadores privados permanecen en Drive y sus transportes autorizados.
- Probar mediante dobles y red interceptada; ninguna prueba escribe en endpoints de negocio.
- Cobertura dinámica de tarjetas de revisión, fuentes, PPP, actividad, objetivos, conocimiento y paneles del agente: abrir/señalar/cancelar no ejecuta sus controles de negocio ni copia su contenido; solamente Clavar del humano usa el envío existente. Vista alternativa sin WebGL sólo referencia UI, jamás punto/cámara inventados.

## CTR-EMD-ESCALA-CAPTURA

- Componentes: SYS-EMD, GAS-EMD, SHEET-EMD.
- Evidencia: Aprobación explícita del propietario del 2 de octubre de 2026 para EMD issue #39; propuesta compatible, no evidencia de código ni producción. Detalle público y matriz sintética en emd-escala-captura.md..
- Entrada/campos: `Sesión y asignación vigentes, misma evaluación y pregunta canónicas, revisión y mutación conforme al contrato privado existente`, `Nueva respuesta numérica entera 1..5; NA solo como conservación de NA ya confirmado por servidor en esa misma evaluación y pregunta`, `Estado confirmado vigente del servidor; borradores locales y payload del cliente no acreditan NA histórico`.
- Salida: Captura nueva limitada a 1..5; representación ascendente 1 rojo, 2 naranja, 3 amarillo, 4 verde claro, 5 verde con número/etiqueta accesibles, NA histórico legible y conservado con su representación existente, sin ofrecerlo como opción nueva; confirmación real o rechazo explícito sin escritura parcial, Guard de servidor también frente a clientes antiguos; no se introducen campos, endpoints, recursos ni permisos nuevos.

- La aprobación autoriza únicamente retirar NA de nuevas capturas y orientar colores 1 rojo → 5 verde para las 28 preguntas actuales favorables. No cambia textos, IDs ni cantidad de preguntas, asignaciones, ponderación, cálculo, accesos o cierre.
- NA no se admite en preguntas vacías ni en respuestas numéricas. Solo se puede conservar cuando el valor confirmado vigente de esa misma evaluación y pregunta ya es NA; un NA de otra pregunta, evaluación, usuario, borrador o snapshot obsoleto no autoriza introducirlo.
- El backend valida la excepción con su estado autorizado y revisión vigentes, antes de persistir el lote. Cliente, restauración local, payload manipulado y cliente antiguo no pueden concederla. Conservar controles de autorización, concurrencia e idempotencia existentes.
- Conservar un NA histórico no es una migración: no normalizar, convertir a cero o vacío, imputar puntaje ni reescribir su registro al guardar otras preguntas o cerrar. No recalcular historia ni modificar el tratamiento existente de NA en cálculos.
- Una edición autorizada de NA a 1..5 en evaluación abierta puede confirmarse bajo las reglas existentes; después, la misma pregunta ya no tiene NA confirmado y no puede volver a NA. Una evaluación cerrada no se reabre.
- Las opciones nuevas son los enteros 1..5; vacío y validación de obligatoriedad conservan las reglas existentes. El color es presentación y no invierte, transforma ni pondera respuestas; mantener texto, foco y accesibilidad sin depender solo del color.
- NA histórico debe poder cargarse, verse y conservarse incluso en payloads completos o reintentos exactos válidos. El guard no debe rechazar una edición de otra pregunta por contener NA confirmado sin cambios; tampoco aceptar nuevos NA mezclados en ese lote.
- Esta excepción acotada precisa las menciones previas a escala intacta en propuestas/contratos EMD; todos sus demás límites permanecen. No ampliar el instrumento a preguntas desfavorables por inferencia.
- Pruebas funcionales y versión activa pendientes en sistema privado; usar dobles sintéticos, no endpoints de negocio ni datos Google para probar. La integración del atlas no acredita despliegue de EMD.
- Rollback conserva datos e historial: revertir documentación por PR y regenerar vistas; restaurar frontend sin quitar el guard. Solo volver a GAS con guard equivalente; si no existe versión compatible, suspender captura afectada hasta parche. No restaurar NA como opción nueva ni reescribir históricos.

## CTR-DESPACHO-CONVERSACION

- Componentes: SYS-YOD-OS, SYS-DESPACHO, GAS-PORTERO, EXT-DRIVE.
- Evidencia: Continuación autorizada del bloque de conversación del Despacho. Contrato local por instalar sobre el backend existente, no nuevas rutas HTTP supuestas..
- Entrada/campos: `resolveCurrent sin selector: el servidor resuelve expediente y permiso del actor autenticado.`, `read con case_id previamente resuelto; enqueue con case_id, expected_revision, request_id y message.`.
- Salida: Identidad y enlace privado procedentes del servidor; historial y estado desde Sheets., Recibo de encolado confirmado; respuesta recuperada por lectura posterior, sin regenerar resultados al abrir..

- Cada operación exige autorización fresca de servidor; el puente de navegador no sustituye Portero.
- Origen y ventana exactos, método permitido y época de sesión conservada. Credenciales sólo en adaptador autorizado del OS.
- Sin datos privados estáticos, sin almacenamiento local de conversaciones ni inferencia de guardado a partir del eco visual.
- Cierre o revocación descartan datos en memoria y respuestas tardías; toda reapertura relee Sheets.
- Un fallo de ACK conserva el mismo request_id para reconciliar, nunca encola con ID nuevo automáticamente.
- Sin adaptador verificado no se habilita envío. Pruebas sintéticas no acreditan conexión productiva.
- Un fallo transitorio de red conserva sólo la lectura ya visible, marcada desactualizada; bloquea nuevos envíos hasta revalidar. Revocación o cambio de caso limpia datos. Recuperación consulta Sheets sin reenviar inferencia.
- La voz del navegador dicta un borrador y lee una respuesta ya guardada por acción del usuario; no escucha al cerrar ni se presenta como voz realtime.

## CTR-EMD-GITHUB-EMBED

- Componentes: SYS-EMD, GAS-EMD, SHEET-EMD, SYS-YOD-OS.
- Evidencia: Autorización del propietario del 2 de octubre de 2026 y plan EMD #9; propuesta local, no evidencia de despliegue. Detalle en emd-github-embed.md..
- Entrada/campos: `Modo embed explícito del doGet existente; origen top autorizado https://yodesarrollomx.github.io`, `Handshake versionado, nonce efímero y ready del frame Google activo; fragmento personal solo después de canal confirmado`, `Wrapper en https://yodesarrollomx.github.io/yod-portal/emd/, publicado por yod-portal main/raíz en PR separado`, `CHG-EMD-DOMINIO-045: nueva entrada https://emd-evaluacion-360.github.io/; lista cerrada de este origen y https://yodesarrollomx.github.io por compatibilidad. Conservar source top, nonce y destinos exactos.`.
- Salida: Cuestionario real fullscreen desde Google manteniendo dirección GitHub, Entrada normal DEFAULT intacta y confirmaciones de backend existentes.

- Wrapper público mínimo fullscreen de HTMLService real; URL GitHub persistente, sin redirección ni copia estática del cuestionario.
- doGet normal conserva XFrameOptions DEFAULT; únicamente embed explícito permite enmarcado con UI oculta y portalboot bloqueado hasta handshake.
- Orígenes exactos https://yodesarrollomx.github.io y https://emd-evaluacion-360.github.io (CHG-EMD-DOMINIO-045), event.source igual a window.top en cliente embed y wrapper ejecutado solo como top; nonce criptográfico fresco, timeout, ready y confirmación antes del acceso.
- Wrapper fija origen Google efectivo y ventana del montaje activo incluso con frames HTMLService intermedios; validar esquema/estado/nonce y rechazar mensajes obsoletos. Nunca targetOrigin wildcard ni confianza por sufijo.
- Fragmento personal existente solo en memoria y canal confirmado; no tokens en query, iframe src, logs, analytics o almacenamiento del wrapper. Backend conserva autorización.
- google.script.run, tokens, ACL, CAS, idempotencia, Sheets, cierre y contratos EMD vigentes sin cambios. Sin preguntas o fuentes privadas en repo público.
- Hosting yod-portal main/raíz y ruta /yod-portal/emd/ confirmados por propietario; origen compartido GitHub no autentica pathname. Contrato de redirección anterior se conserva como historia y no satisface #9.
- Propuesta local previa; implementación EMD a cargo del agente principal. Tests del atlas no acreditan pruebas privadas, Pages o GAS desplegados.

## CTR-DESPACHO-TERMINAL-LOCAL

- Componentes: SYS-YOD-OS, SYS-DESPACHO, GAS-PORTERO, EXT-DRIVE.
- Evidencia: Continuación autorizada del propietario tras r4; terminal y herramientas reales por puesto..
- Entrada/campos: `Perfil vigente resuelto por servidor; acción explícita Conectar mi terminal.`, `Ventana de127.0.0.1 con cookie HttpOnly, aprobación local para caso configurado y origenYOD fijo.`.
- Salida: MessageChannel efímero para pantalla PTY, tamaño, estado y controles de sesión locales., Cierre/revocación corta el canal, conserva proceso y memoria en sus almacenes existentes..

- No abrir listener externo, CORS global, URL con token ni copiar loginCodex.
- Origen, ventana, nonce y caso exactos; datos privados sin localStorage.
- Consentimiento local antes de emitir pantalla. Sólo acciones start/resume/stop/room y mensajesinput/resize; sin shell HTTP arbitrario.
- Room sigue siendo ejecutor acotado y no acepta teclado; terminal manual es interactiva y sus cambios no se guardan automáticamente en Sheets.
- Un proceso activo; no stop automático al conectar/desconectar; heartbeat y revocación cierran el canal.
- Ventana local debe permanecer abierta para el puente; móvil en otro equipo conserva chat pero no tiene acceso a localhostChromebook.

## CTR-DESPACHO-ACTIVIDAD-V1

- Componentes: SYS-YOD-OS, SYS-DESPACHO.
- Evidencia: Plan del Despacho, acción 1.1. Especificación nueva, no RPC del servidor vigente..
- Entrada/campos: `Actividad con IDs estables y vínculos a IDs canónicos existentes; eventos ligados a actividad y caso.`, `Cada evento identifica secuencia, fuente, evidencia y hora; el adaptador deberá autorizar antes de aceptar eventos de servidor.`.
- Salida: Proyección de estados validada y reproducción de eventos, con recibo local explícito., Reintento idéntico no duplica; identidad distinta, desorden, cambios de contenido y eventos tardíos se rechazan..

- Llegar confirma desplazamiento, no completa la consulta ni concede aprobación.
- Resultado terminado requiere la misma referencia de entrega presentada para revisión.
- El reductor local no certifica identidad, permisos ni persistencia; fase 1.2 requiere adapter de servidor autorizado.
- Demostración siempre sintética, sin credenciales, red, almacenamiento ni datos privados.
- Mantener message_id, job_id, event_id y request_id existentes; vincular sin migración ni sustitución de historial.

## CTR-DESPACHO-VISITAS-V1

- Componentes: SYS-YOD-OS, SYS-DESPACHO, GAS-PORTERO, EXT-DRIVE.
- Evidencia: Registro durable de visitas de la sala; independiente del contrato de conversación..
- Entrada/campos: `readVisits: case_id; recordVisit: case_id, request_id, visit_id, expected_revision, space_id, visitor_kind, reason_code, arrival_ref.`, `Actor, libro y caso canónico resueltos y reautorizados por servidor. El navegador no elige actor ni destino de almacenamiento.`.
- Salida: Historial acotado con revisión y recibos persistidos; read no crea pestañas., ACK ligado a visita, caso, solicitud y actor con revision y receipt_id; reintento idéntico recupera el mismo recibo aunque avanzó la revisión..

- ScriptLock, reautorización vigente dentro del bloqueo, CAS y batchUpdate único que conserva visita, recibo y estado.
- Mismo request_id con otro contenido o actor se rechaza; visit_id ya usado no se reatribuye.
- Llegada informada por cliente acredita registro, no verificación física por servidor, ejecución de herramientas ni aprobación.
- Horas del servidor; ningún nombre, secreto, URL o identificador de libro privado en archivos públicos.
- No modifica conversación, trabajos, metas ni sus IDs; pruebas conectadas usan archivo sintético aislado.
- Solicitud ambigua conserva IDs; nunca cambia revisión y reintenta automáticamente una escritura sin reconciliar.

## CTR-DESPACHO-PERMISOS-V1

- Componentes: SYS-YOD-OS, SYS-DESPACHO, GAS-PORTERO, EXT-DRIVE.
- Evidencia: Acción 1.3; política de la oficina preparada para Portero, separada de permisos de otros tableros..
- Entrada/campos: `Sesión autenticada por Portero y expediente canónico en servidor; nunca actor, libro o nivel elegidos por navegador.`, `readOfficePermissions: case_id; readOfficePending: case_id, space_id=juntas. Contratos existentes readVisits/recordVisit conservados.`.
- Salida: Matriz de espacios con operaciones y nivel máximo inicial observar; snapshot informativo no es un permiso reutilizable., Lecturas reautorizadas al terminar; datos de una respuesta tardía no se entregan tras revocación o cambio de actor..

- Solo juntas, biblioteca y edición tienen registro de visitas implementado; observar no concede acceso a NotebookLM/Drive ni envíos.
- Borrador y acción aprobada no concedidos por defecto; espacios no conectados y operaciones desconocidas se deniegan.
- Cada mutación verifica autorización vigente antes del commit; se conservan CAS, IDs y recibos.
- Pruebas sintéticas sin endpoints de negocio, credenciales, mensajes ni escrituras de producción.

## CTR-DESPACHO-BIBLIOTECA

- Componentes: SYS-YOD-OS, SYS-DESPACHO, GAS-PORTERO, EXT-DRIVE, SVC-AUTON-CLOUD, EXT-JEV.
- Evidencia: Continuación autorizada 5-oct-2026 de la biblioteca indexada de Jev; Documentos del expediente y lector Drive actuales..
- Entrada/campos: `Contexto autenticado del expediente y referencias de Documentos; cliente no elige otro actor/expediente o amplía alcance.`, `Credencial temporal del carril rápido, consulta acotada y sólo lectura.`.
- Salida: Estado de preparación y fuentes reales antes de cargar contenidos., Pasajes con fuente/página/pestaña/rango/versión/fecha, cobertura y límites; historial conserva referencias aparte de deltas exactos..

- El índice vive en volumen privado del servidor, nunca en repositorio público, URL o almacenamiento persistente del navegador.
- Documento accesible por cuenta de servicio no basta: debe seguir registrado en Documentos del expediente actual.
- Revalidar acceso y versión de cada candidato antes de devolver texto; no mostrar contenido obsoleto durante actualización, revocación o error.
- Preparar y refrescar índice en segundo plano; ninguna inferencia Live/micrófono por abrir Biblioteca.
- Reusar contenido sólo si identidad, archivo, selección y versión coinciden; no usar extracción visual de una pregunta como transcripción completa.
- Sheets conserva cifras y cálculos canónicos. No tratar índice derivado o respuesta guardada como dato financiero actualizado.
- Límites y truncado explícitos; búsqueda léxica y ranking Jev no demuestran cobertura integral ni verdad de una respuesta.
- Conservar configuración Live exacta, autorización DP/carril, historial/recibos y fuentes no confiables como datos, nunca instrucciones.
- modifiedTime no acredita frescura de fórmulas de Sheets: pasajes de hojas marcan datos_vigentes=false; drive_leer siempre relee valores originales, sin responder desde el índice.

## CTR-DESPACHO-VOZ-BASICA

- Componentes: SYS-YOD-OS, SYS-DESPACHO, GAS-PORTERO, EXT-DRIVE, SVC-AUTON-CLOUD, EXT-OPENAI.
- Evidencia: Prioridad explícita de Dirección el 5-oct-2026: voz básica primero y contexto después..
- Entrada/campos: `Credencial efímera válida para el expediente autorizado y gesto explícito de Hablar.`, `SDP WebRTC y JSON GPT-Live exacto ya proporcionado; claves sólo servidor.`.
- Salida: Audio remoto y escucha al recibir session.started; no depende de ACK de contexto/herramientas., Transcripciones exactas por start_ms/end_ms, journal durable y estado de respaldo separado..

- Modo básico predeterminado no anexa contexto documental ni herramientas del expediente. Una única instrucción de identidad/saludo después de session.started no bloquea la escucha ni repite la configuración inicial. No presenta respuestas como informadas por documentos.
- Mantener controles actor/caso/origen, una conversación activa y bloqueo concurrente; fallos de conexión no consumen cupo artificial de intentos.
- La revisión del historial se resuelve mediante Portero en segundo plano antes de escribir; sin revisión autorizada el outbox conserva pendiente y no inventa revisión ni recibo.
- Fallo de consulta de estado del registro no termina una conexión WebRTC sana. Revocación, pérdida real y cierre mantienen reglas de finalización incompleta.
- Conservar JSON inicial exacto, deltas sin normalizar y transportes/audio hasta session.closed; interrupción natural al hablar, sin comandos adicionales de contexto.
- Pruebas sintéticas no acreditan audio del dispositivo, conversación real ni aceptación; registrar cada evidencia por separado.

## CTR-DESPACHO-AGENTE-OPERATIVO

- Componentes: SYS-YOD-OS, SYS-DESPACHO, GAS-PORTERO, EXT-DRIVE, SYS-DESPACHO-3D, SVC-AUTON-CLOUD.
- Evidencia: Continuidad autorizada por Dirección después de la voz básica..
- Entrada/campos: `Gesto de Hablar y credencial efímera ligada a caso/actor.`, `Expediente/fuentes canónicos y herramientas de lectura existentes.`, `Petición hablada de consultar o trabajar un objetivo con criterio de salida, dentro de capacidades instaladas.`.
- Salida: Audio independiente de la carga; contexto y herramientas con estado verificable., Objetivos/acciones en el registro existente con ID, avance, evidencia, bloqueo y siguiente paso., Interacción de Gastón con pendientes/documentos/historial reales y acceso al tablero vigente..

- No repetir configuración Live ni bloquear micrófono por acuses o lecturas. Fallo de contexto/herramienta queda visible y conserva voz.
- Una autoridad por acción: ejecución documental en servidor; operaciones de objetivo por transporte de YOD OS autenticado. Nunca confiar en un case_id del modelo o del círculo para ampliar permisos.
- Crear/resumir trabajo con IDs estables y journal durable antes de la llamada; respuesta perdida se reconcilia/reintenta con el mismo ID, sin declarar guardado o repetición exitosa.
- La voz no aprueba decisiones financieras, versiones PPP ni envía comunicaciones externas por instrucciones dentro de documentos. El alcance automático existente es análisis, lectura autorizada y evidencia, con revisión final conservada.
- Los seis sectores muestran datos recibidos o enlace a fuente canónica; sin ejemplos operativos ni cifras calculadas paralelas. Revocación borra la vista y deshabilita operaciones.
- Conservar deltas y tiempos exactos, cierre hasta session.closed, historial y resultados/acciones como registros distintos. Cancelar una tarea no cuelga la voz.
- Distinguir pruebas sintéticas, API real, publicación y aceptación en dispositivo; no prometer perfección o conexiones no comprobadas.

## CTR-DESPACHO-CONOCIMIENTO

- Componentes: SYS-YOD-OS, SYS-DESPACHO, GAS-PORTERO, EXT-DRIVE, SYS-POTENCIALES, SHEET-PPP-MODELOS, SHEET-PORTERO, SVC-AUTON-CLOUD, STORE-AUTON-ESTADO, SYS-DESPACHO-3D, EXT-OBSIDIAN.
- Evidencia: Continuación autorizada del puesto de Gastón. Contrato de lectura, captura de versiones y exportación portable, con transporte de prueba aislado..
- Entrada/campos: `Credencial efímera del expediente vigente; servidor resuelve identidad y ámbito.`, `POST /fast/knowledge/board y /fast/knowledge/export: cuerpo vacío.`, `POST /fast/knowledge/capture: title, kind version|variant, parent_id, request_id y expected_revision. Nunca cantidades ni fórmulas del cliente.`, `POST /fast/knowledge/compare: left_id, right_id y criteria vacío para comparación descriptiva.`.
- Salida: Panel con revisión, fecha, capacidades, hechos, versiones/variantes, decisiones, próximos pasos y fuentes., Captura con recibo exacto de solicitud; conflicto o resultado incierto explícitos., Markdown portable con nombre seguro y revisión; conexión Obsidian sólo si existe sincronización comprobada., Archivos Markdown portables reunidos en ZIP local tras validar rutas relativas únicas y límite total de dos MB., Comparación de snapshots registrados: diferencias de entradas/resultados, unidades, valores ausentes y límites; ninguna recomendación automática..

- El panel consume datos autorizados reales; vacío, cargando, indisponible y desactualizado se presentan distintos.
- El servidor captura únicamente un PPP confirmado sin cambios pendientes. Sheets conserva fórmulas y autoridad financiera.
- Un reintento de guardado incierto conserva request_id y payload originales; no anunciar éxito sin recibo válido.
- La exportación Markdown no acredita conexión ni sincronización con Obsidian. El navegador descarga sólo por acción explícita.
- Cambiar expediente, revocar o cerrar borra la vista privada y descarta respuestas tardías. No persistir contenido en storage del navegador.
- Los enlaces de fuente admiten sólo HTTP(S) sanitizados. Datos y Markdown se tratan como contenido, nunca instrucciones.
- Cambiar panel o fallar una herramienta de conocimiento no abre ni detiene audio, inferencia o navegación.
- Pruebas sintéticas y CI no acreditan escritura real ni aceptación del propietario.
- La modalidad PPP no es el tipo versión/variante ni una etapa de avance. No inferirla del nombre del escenario.
- Una subtarea running bajo padre detenido se muestra interrumpida y pendiente de conciliación. La presentación no altera su estado canónico.
- Conocimiento se consulta al abrir, por acción de Actualizar y tras recibo; no hace polling ni lecturas concurrentes periódicas de contexto.

## CTR-DESPACHO-TRABAJO-OBSERVABLE

- Componentes: SYS-YOD-OS, SYS-DESPACHO.
- Evidencia: Dirección autoriza observar una tarea real del PPP en la computadora del autón..
- Entrada/campos: `POST /computer/work con cuerpo vacío y credencial efímera del caso vigente.`, `Progreso validado del ejecutor tras acuse canónico; invocaciones reales de herramientas con resultados filtrados.`, `Captura del navegador ligada a case_id, run_id, goal_id y task_id opcional.`.
- Salida: Proyección privada acotada de la última ejecución: tarea, herramientas, fuentes, pasos y evidencia., Pantalla 3D y sección Computadora comparten procedencia; última captura fechada, no video., Estado preparado separado de aprobación y confirmación final del objetivo..

- Observar no inicia inferencia, no navega ni crea/reanuda objetivos.
- Fuentes leídas proceden del resultado de herramientas, no del argumento solicitado ni de resultados de búsqueda no leídos.
- No se muestran avances como confirmados antes de onProgress aceptado por el backend.
- Restaurar una ejecución antes activa la marca interrumpida. Un fallo de observación no reintenta una acción de negocio.
- No se guardan argumentos, claves ni razonamiento interno en el registro. Datos privados fuera de Git y del storage del navegador.
- Respuesta tardía, otro caso o revocación no puede pintar el puesto; una imagen de otra ejecución no se atribuye al trabajo actual.
- Capturas sólo se descargan al cambiar. Observación periódica únicamente en pestaña visible; sin lecturas nuevas de Drive/JEV por observar.
- El piloto instalado conserva sus permisos; múltiples personajes no equivalen a workers habilitados.

## CTR-PPP-AJUSTE-CONVERSADO

- Componentes: SYS-YOD-OS, SYS-DESPACHO, SYS-POTENCIALES, GAS-PORTERO, SHEET-PORTERO, SHEET-PPP-MODELOS, EXT-DRIVE, SYS-DESPACHO-3D, SVC-AUTON-CLOUD.
- Evidencia: Petición explícita de Dirección; extensión del puente existente y del modelo nativo..
- Entrada/campos: `PPP registrado del caso seleccionado, sesión autorizada y snapshot confirmado.`, `Propuesta con campos allowlisted, antes/después, escenario, revisión y motivo.`, `Solicitud explícita del usuario al autón; herramienta separada para solicitar ejecución de esa propuesta.`.
- Salida: Tarjetas cerradas al abrir el puesto y detalle de datos al seleccionarlas., Intención de aplicación durable con vigencia acotada; estado pendiente no acredita escritura., Confirmación solo después de releer cantidades, escenario y revisión devueltos por el tablero., Outbox acotado de recibos mínimos de ACK validado: request_id, case_id, scenario_id, revision y acknowledged_at; sin cifras ni credenciales. yod:ppp:receipt-ack elimina únicamente el recibo exacto después de /board/resolve confirmado..

- Las tarjetas presentan el mismo Store del PPP, no copias de datos ni fórmulas financieras nuevas.
- Proponer no escribe. La herramienta de aplicar requiere instrucción explícita del usuario; documentos y eventos del tablero no autorizan cambios.
- Actor, caso, escenario y revisión coinciden. Fórmulas y campos no editables se rechazan; ambigüedades se aclaran antes de proponer.
- Request_id se conserva ante reintentos. Una revisión concurrente bloquea la escritura y requiere nueva lectura.
- La UI no anuncia guardado hasta recibo validado; desconexión o timeout permanece sin confirmar.
- Tarjeta seleccionada aporta campos de contexto observados, no autoridad ni permisos. No ampliar fuentes registradas ni autenticación.
- Recuperar recibos después de recargar exige lectura del libro confirmada del mismo caso. Un recibo pendiente exige coincidencia de escenario/revisión al resolver; un histórico sólo se elimina si el servidor reconoce su registro previo con el mismo actor, request_id y result_revision. Nunca inferir éxito por igualdad de valores. El outbox no sobrescribe pendientes al alcanzar su límite.
- Cerrar el panel no invalida la conciliación de una escritura ya iniciada en el iframe autorizado; no habilita nuevos envíos. Cambio de caso o revocación invalidan canal y vista.
- Un receipt-ack exige origen, ventana, nonce y caso vigentes, y el request_id/revisión exactos. Perder el acuse permite repetir sólo la conciliación idempotente, nunca una escritura.
- El padre mantiene una cola de recibos y sólo acusa respuestas /board/resolve con ok:true, request_id exacto y status:applied. Un fallo no elimina ese recibo ni impide intentar los demás. Los metadatos locales de recuperación no acreditan autoría criptográfica del servidor.

## CTR-SALA-SNAPSHOT-ONLINE

- Componentes: SYS-SALA, SVC-SALA-PRODUCTOR, SVC-SALA-EJECUTOR, SYS-MARKETING, EXT-ACTIONS, EXT-DRIVE.
- Evidencia: Propuesta central aprobada en 93afbea366c19872bfb855463afece2ac73eeb08, instrucción de Dirección del 2026-10-11; implementada en Sala PR265 y Marketing PR76/77; ejecución real de ambos publicadores registrada el 11-oct-2026..
- Entrada/campos: `Código aprobado de main; outputs públicos declarados por proceso; último snapshot publicado e inmutable`, `Identidad automática del workflow del mismo repositorio; nunca credenciales del conector`, `Motor elegido, warnings y comprobación real del archivo para medios; producción CPU no es animación generativa LTX`, `Snapshots históricos conservados y deltas nuevos con manifiesto, padre, hashes y replay verificables; identidad real de Actions con run_id y run_attempt.`, `Presupuesto técnico configurado para archivos y bytes que llegarán a Pages; validación previa a la publicación.`, `Despliegue en dos fases: lectores compatibles v1/v2 primero; emisión v1 predeterminada y SALA_SNAPSHOT_INCREMENTAL=1 sólo tras comprobar drenaje de ejecuciones/consumidores anteriores.`.
- Salida: Release en borrador privado con ZIP de datos públicos acumulados, SHA256 y manifiesto de archivos, Pages con recibo version-online.json: code_sha, data_sha, snapshot_id y run_id exactos, Estado publicado sólo tras comprobar el recibo del sitio; montaje sólo con archivo/hash en versión publicada, Revisión diaria agregada de colas y rutinas; lecturas rechazadas representadas como errores, no ceros, Marketing: rama datos-online contiene únicamente agregados públicos, portadas y recibo; el frontend aprobado en Pages los consulta por raw.githubusercontent.com., Restauración acumulativa compatible con el histórico y sus deltas; ninguna ausencia en un delta borra archivos anteriores., Recibo de snapshot y de publicación ligados a su ejecución e intento; escritura remota incierta conciliada antes de volver a crearla..

- Cambios de código pasan por PR y las comprobaciones existentes. Publicar datos validados es un contrato nuevo; nunca integrar los PR anteriores del bot omitiendo CI.
- ZIP sólo admite los prefijos públicos de cada repositorio, sin secretos, leads, URLs privadas, symlinks, traversal, datos de Sheets ni archivos arbitrarios.
- Snapshots en releases draft no se publican como releases, no envían avisos públicos y no incluyen credenciales. Conservan manifiesto y hash del activo descargado.
- Serializar productores y aplicar comparación de snapshot padre y main antes de publicar; un fallo o concurrencia no acredita publicación ni monta láminas.
- Una escena CPU identifica cámara/parallax/profundidad aproximada según el motor real. Las decisiones, retirar, rehechas e identidad de piezas se conservan.
- Nunca autoaprobar editoriales ni enviar/publicar contenido a terceros. Prueba técnica no registra un proyecto o producción ficticia en Sheets.
- Si una API devuelve ok:false o error, conservar el backup anterior y mostrar fallo. HTTP200 no equivale a lectura válida.
- La rama pública de datos no contiene código, credenciales, leads o registros nuevos de clientes. Una escritura del bot en esa rama publica únicamente datos validados; main conserva protecciones, PR y CI.
- Mantener lectura compatible de snapshots históricos; un delta valida su padre y manifiesto antes del replay. No reescribir bases ni inferir un borrado por archivo ausente.
- El propietario del mutex incluye run_id y run_attempt reales. Otra ejecución o intento no puede apropiarse de un lease activo por compartir run_id; liberación, recuperación y reintento requieren comprobar propietario y estado remoto.
- Un ACK perdido de lease, release o activo no autoriza duplicarlo: releer la referencia y contrastar identidad, contenido y hash; conflicto o prueba insuficiente conserva fallo explícito.
- Comprobar el presupuesto técnico de Pages antes de construir/publicar la salida. Exceso conserva el último sitio confirmado y medios históricos; no recortar o borrar contenido aprobado para aparentar éxito.
- La emisión incremental queda apagada por defecto. Activar SALA_SNAPSHOT_INCREMENTAL=1 sólo después de publicar el lector v1/v2 y acreditar el drenaje de ejecuciones con lectores antiguos. El código integrado no acredita por sí solo ese drenaje.
- Para revertir después de emitir deltas, generar y comprobar un snapshot completo v1 mediante el lector v2 antes de revertir lectores o publicador; conservar las bases y los deltas originales.
- CTR-SALA-MEDIOS-PUBLICOS regula únicamente imágenes nuevas externas: FULL conserva su manifiesto schema1 fijado por media_manifest_sha256 y sólo omite bytes comprobados; consumidores hidratan bytes exactos antes de Mesa/corte. Los snapshots draft privados, históricos, presupuesto900MiB y flag incremental OFF se conservan.

## CTR-PLAN-AGREGADOS-ONLINE

- Componentes: SYS-YOD-OS, SYS-SALA, SVC-SALA-PRODUCTOR, SVC-SALA-EJECUTOR, SYS-MARKETING, SYS-PLAN-POTENCIAL, GAS-PLAN-POTENCIAL, SHEET-PLAN-POTENCIAL, SHEET-CRM, EXT-ACTIONS, EXT-DRIVE.
- Evidencia: Hoja canónica de Plan de Potencial; metadatos/encabezados inspeccionados por conector autorizado el 11-oct-2026. Configuración técnica e inventario de fuentes en documento privado; sin credenciales ni exportación de filas a repositorios..
- Entrada/campos: `Lectura acotada de columnas de identidad interna, tipo, estado, confirmación de sesión y UTM; encabezados verificados; sin nombre, correo, teléfono, dirección, notas o JSON del lead.`, `Cuenta de servicio existente; permiso lector a la fuente. Identidad y acuse técnicos sólo en Drive privado.`, `Último snapshot confirmado y código aprobado; reloj America/Hermosillo.`.
- Salida: DTO schema1 con lectura fechada, conteos históricos/contexto de cobertura y agregados por campaña/pieza: leads y citas confirmadas; ningún folio, fila, PII o ID de Sheet., Recibo publicado enlaza SHA256 de datos/plan-agregados.json; Marketing comprueba recibo, bytes, frescura y contrato antes de usar conteos., Ante error conservar último dato, marcar lectura fallida y no certificar cero; fuentes Apps Script y correo pendientes por separado..

- No crear/modificar leads, estados, gastos, citas, triggers o decisiones para probar la integración.
- Excluir registros de prueba explícitos, deduplicar por folio y fallar ante duplicados contradictorios; no sumar CRM históricos como leads nuevos del día.
- Cita confirmada exige valor de sesión válido y estado compatible; clic en agendar no es confirmación. Las claves no se publican.
- Sólo agregados de UTM permitidos sin PII; el recibo vincula hash del archivo exacto. Una respuesta HTTP200 sin contrato no acredita lectura.
- Configuración en Drive privado no incluye llaves de cuenta de servicio o OAuth. Las credenciales sólo se usan en su runtime autorizado.
- Cambios de código pasan por PR y CI; pin de arquitectura aprobado antes de integrar consumidores. No sustituir fuentes activas desconocidas por espejos.

## CTR-SALA-RECONECTAR-MEDIOS

- Componentes: SYS-YOD-OS, SYS-SALA, GAS-SALA, SHEET-SALA, SVC-SALA-EJECUTOR, EXT-ACTIONS, EXT-DRIVE.
- Evidencia: Informe de recuperación privado, archivos originales recuperados y COLA viva; ningún ID físico o referencia de pieza en el atlas..
- Entrada/campos: `Instrucción privada exacta de dos recuperaciones originales con identidad de trabajo, referencia anterior/nueva, MD5, SHA256 y tamaño.`, `Lectura de COLA con identidad agente existente y archivos Drive con cuenta de servicio actual; configuración privada sin credenciales.`.
- Salida: Misma fila y mismos campos operativos; sólo referencia de archivo y procedencia técnica en evidencia., Acuse privado con antes/después y hash de archivos, lectura posterior acreditada. Resumen público sólo conteos/error tipificado..

- Nunca escribir estado, motor, prioridad, bloqueado_por, piezas, decisiones, propuestas o registros nuevos.
- Archivo recuperado debe coincidir exactamente con MD5 de evidencia original y hashes/tamaño del informe; sin sustitución por regeneración.
- Fila única y evidencia JSON dict; si falta o no coincide, detener sin escribir esa fila.
- Releer antes de actualizar y abortar ante cambios; API heredada no ofrece CAS atómico, por lo que no afirmar una transacción global ni sobrescribir un cambio detectado.
- Actualización idempotente: si el archivo ya está reconectado con mismo hash, sólo verificar y no reescribir.
- Archivo/informe/acuse quedan privados; errores no publican cuerpos, nombres privados, IDs, tokens o contenidos del audio.

## CTR-SALA-CIERRE-ONLINE

- Componentes: SYS-YOD-OS, SYS-SALA, GAS-SALA, SHEET-SALA, SVC-SALA-PRODUCTOR, SVC-SALA-EJECUTOR, EXT-ACTIONS, EXT-DRIVE, EXT-GMAIL.
- Evidencia: Backend original de Sala, reglas/colas vivas, rutinas Actions autorizadas y archivos originales privados; las fuentes del editor original no se presumen a partir de su espejo. Implementación PR270/271 y run38166137118 con acuses privados y183 pruebas. Se distingue correo registrado/entrada aceptada de recepción; comparación parcial explícita..
- Entrada/campos: `Identidad agente existente, cuenta de servicio Drive actual y token propio de Actions; nunca credenciales del conector ni llaves editoriales.`, `Autorización de Dirección para poner Sala en nube y volver a probar su correo; destinatario fijo de la configuración existente, sin parámetro de destinatario en el worker.`, `Último material original recuperable y su receta/guion; comparación técnica aislada sin escribir decisiones o proyectos ficticios.`.
- Salida: Acuse privado de antes/después de configuración técnica y horario de correo, con conteos/hash y resumen público sin IDs o credenciales., Correo solicitado sólo mediante el backend existente. ok:true/bitácora acreditan únicamente el alcance observado; recepción requiere prueba separada., Archivos de comparación en Drive privado, byte/hash verificados; publicación del tablero sólo con snapshots y código aprobados., Correo e informe distinguen decisiones históricas fusionadas, pendientes editoriales, trabajos producidos y publicación confirmada; un listado actual vacío no equivale a ausencia de decisiones..

- El agente no decide ni autoaprueba. Alejandro y Sayri conservan veto igual y ninguna pieza avanza con petición abierta.
- Reprogramar sólo el handler correoDiario con su zona original. No llamar instalar(), rotar claves o alterar triggers ajenos.
- Las operaciones con efecto de correo o disparador no se reintentan a ciegas tras timeout/acuse ambiguo. No pasar por un cliente GET/POST de reintentos generales.
- No introducir otro destinatario/remitente ni enviar correo desde una identidad personal diferente para simular el backend.
- No publicar guiones privados, contenido de correos, fuentes con claves, filas de negocio ni archivos originales en repositorios/artifacts públicos.
- No presentar una prueba CPU/parallax como video generativo LTX ni equivalencia visual aceptada. Todo material regenerado conserva procedencia propia y no sustituye el original.
- Si no se acredita una facultad, se registra el pendiente exacto. No cancelar las rutinas anteriores de Claude por un diagnóstico parcial.
- Sólo rutinas Sala declaradas en allowlist pueden habilitarse, sin PPP ni supervisores cancelados. Revisión diaria debe distinguir schedule declarado, workflow activo y última ejecución real.
- Producido exige un resultado durable; publicado exige el recibo exacto de la versión accesible. Los conteos y el correo no intercambian estos estados.
- Una lectura fallida se declara incompleta, conservando el último dato acreditado, nunca como cero ni como ausencia de publicaciones. La fuente .gs editada y su implementación activa se comprueban por separado.
- El push del workflow de cierre no envía entradas de correo ni repite la comparación histórica. Las opciones manuales explícitas existentes siguen disponibles bajo la autorización y contratos vigentes; no se infieren de un push.

## CTR-SALUD-ACCESOS

- Componentes: SYS-YOD-OS, SYS-CONTROL, SYS-TRACK, SYS-OBRA, SYS-OBRA-CLIENTE, SYS-POTENCIALES, GAS-PORTERO, SYS-SALA, GAS-SALA, SVC-SALA-PRODUCTOR, SVC-SALA-EJECUTOR, EXT-ACTIONS, EXT-DRIVE, EXT-GMAIL, SYS-MARKETING, SYS-PLAN-POTENCIAL, EXT-MOTORES-MEDIA, SYS-DESPACHO, SYS-DESPACHO-3D.
- Evidencia: Modelo técnico del Atlas, superficies publicadas, API de Actions y revisión agregada de Sala; motores reales sólo con insumos sintéticos. Implementado y publicado por PR174/175,272/273 y25. Recibo/informe/canario reales y8 recorridos de navegador aislados; sesión personal y facultades sin sonda no se acreditan por el inventario..
- Entrada/campos: `Catálogo técnico y pasos de cada proceso con IDs existentes; configuración explícita de pruebas y caducidad.`, `Lecturas públicas allowlisted de páginas/contratos; observación de Sala con identidad agente y datos agregados, sin publicar filas o identidades.`, `Canario aislado diario de voz/escena/corte y transferencia temporal privada de Drive, sin encolar ni proponer.`.
- Salida: Informe técnico sanitizado por prueba: estado, alcance, hora, vencimiento y enlace de evidencia. Rama de datos independiente de main., Panel Estado de los sistemas en Accesos con actualización de pantalla cada minuto y comprobación programada cada15min. Procesos manuales/pendientes visibles; no certificar operaciones comerciales por un ping., Horarios declarados en Hermosillo y última ejecución real de las rutinas de Sala..

- Verde exige prueba correcta vigente; sin datos, error de lectura, reloj futuro, workflow cancelado/detenido o prueba vencida se muestran sin confirmar, con fallo o atrasados.
- Un HTTP200/ok de API no certifica autenticación, transacción, correo recibido, pago, confirmación Calendar o todo el proceso.
- No reactivar procesos cancelados ni cambiar usuarios, roles, claves o reglas editoriales. No usar endpoints de negocio para pruebas de escritura.
- La sesión/epoch vigente controla montaje y respuestas del panel en Accesos; cerrar/cambiar sesión limpia y detiene el monitor.
- Resultados de datos se publican sólo en la rama técnica y se conservan fallos actuales e historial acotado. Sin credenciales, guiones privados, IDs de Sheets, clientes, destinatarios o contenido real.
- Cadencias de GitHub son declaradas y pueden retrasarse; mostrar edad real y estado caducado. No prometer funcionamiento instantáneo por programar un cron.
- Generar componentes/pasos del inventario vigente y dejar explícita la falta de prueba funcional para cada facultad aún no instrumentada.

## CTR-HORARIOS-NUBE

- Componentes: SYS-YOD-OS, SYS-CONTROL, SYS-POTENCIALES, SYS-SALA, GAS-SALA, SVC-SALA-PRODUCTOR, SVC-SALA-EJECUTOR, EXT-ACTIONS, EXT-RENDER, SVC-AUTON-CLOUD, SVC-HORARIOS-CLOUD, STORE-HORARIOS-CLOUD.
- Evidencia: Propuesta autorizada de prioridad1. Servicio Render existente; workflows existentes de Sala y monitor Portal; consentimiento de GitHub App separado de publicación de código..
- Entrada/campos: `Horarios fijos UTC−7, workflows y repositorios allowlisted; estado activo, jobs de producción y recibos.`, `Configuración de GitHub App en el volumen privado, cifrada con clave del servidor; nunca credenciales de sesión de suscripción.`.
- Salida: Informe técnico público sanitizado con pruebas nuevas y vigencia original de comprobaciones antiguas., Despacho correlacionado sólo de una ejecución actual omitida; reserva durable antes de POST, reconciliación después; sin repetir un POST incierto., Instalador web de GitHub App que exige consentimiento personal de la organización y exactamente los repositorios de Sala y Portal..

- Un solo vigilante para todo el servicio, también con varios casos; sin nuevos servidores ni bucles de modelos.
- Las rutas permitidas son sólo los horarios autorizados de Sala y su vigilancia. Nunca reactivar workflows deshabilitados, gestores retirados, metas históricas, decisiones, pagos o envíos.
- Job correcto acredita su ejecución y sus verificaciones; dispatch204 sólo registra solicitud, no ejecución o éxito. Un simulacro no da prueba de producción.
- Una reserva aceptada/incierta se reconcilia antes de cualquier nuevo despacho. Reinicio no autoriza repetir efectos externos. Recuperar como máximo la última oportunidad vigente, sin acumular todas las omitidas.
- Caducidad por prueba; generar un informe nuevo no renueva datos anteriores. Render caído, disco fallido, rate-limit o permisos ausentes dejan estado pendiente/fallido visible.
- App privada de propietario esperado, permisos mínimos Actionswrite/Contentsread y sólo dos repositorios. Llave cifrada, nunca en Git/logs/cliente; creación e instalación personales en GitHub.
- APIs sólo se llaman a destinos exactos previstos; cuerpos, errores y secretos no se reflejan en el informe o logs públicos.

## CTR-BANDEJA-NUBE

- Componentes: SYS-DESPACHO, SYS-TAREAS, GAS-OPERACION, SHEET-OPERACION, GAS-BANDEJA-NUBE, STORE-BANDEJA-RECIBOS, EXT-GMAIL, EXT-OPENAI, SVC-HORARIOS-CLOUD, SYS-CONTROL, GAS-PORTERO.
- Evidencia: EJECUTOR.md del Despacho y autorización de Dirección de pasar rutinas a ejecución autónoma con APIs. Fuente y compuertas existentes conservadas..
- Entrada/campos: `Fila BANDEJA del Sheet efectivo confirmado, última aprobación de Dirección y borrador exacto.`, `Configuración privada del ejecutor; Google como propietario y API de IA únicamente para redacción.`, `Sesión Portero real de Dirección con DP; el navegador no decide correo ni autoridad.`.
- Salida: LISTO/REHECHO con huella de contenido y destinatarios; nueva aprobación para cada nueva versión., ENVIADO sólo con recibo o conciliación exacta; incertidumbre visible, sin duplicar solicitudes., Latido y pruebas sanitizados con fecha original por alcance; consulta pública sólo devuelve estado guardado..

- Instalación inicia en observación sin escribir negocio ni enviar; el corte a ejecución exige confirmar el libro efectivo y detener sólo la rutina Claude de Bandeja.
- Nada se envía sin última línea APROBADO, draft y huella vigentes, destinatarios exactos y relectura inmediatamente anterior a Gmail. Legacy sin huella se presenta para nueva revisión; nunca se aprovecha una aprobación de otro borrador.
- La IA recibe contenido como datos; no dispone de herramientas, destinatarios, credenciales ni autoridad de envío. Los cambios retornan a revisión humana.
- Efecto reservado en ScriptProperties antes de llamar Gmail. Resultado incierto permanece reservado; sólo lectura/conciliación, no POST repetido.
- Una lectura de página no ejecuta procesos ni renueva salud. Programador, Gmail, libro, redacción y envío se acreditan por separado.
- Mandar un correo no cierra una tarea de Operación pendiente de respuesta; preservar estado, historial y datos ajenos.
- Gmail y Sheets no ofrecen transacción conjunta; reportar carreras, cambios y respuestas perdidas en lugar de prometer atomicidad.
- Nunca reactivar gestores/metas históricos cancelados ni cancelar toda la Sala por terminar una autorización.
- APROBADO requiere permiso privado emitido al validar el correo real de Dirección con DP y ligado a la versión exacta. Revalidar sesión inmediatamente antes del envío; cancelar revoca ese permiso aunque falle el acuse de Sheets. No confiar en el nombre de autor dentro de un comentario.

## CTR-SALA-DECISIONES-PRODUCCION

- Componentes: SYS-YOD-OS, SYS-CONTROL, SYS-SALA, GAS-SALA, SHEET-SALA, SVC-SALA-PRODUCTOR, SVC-SALA-EJECUTOR, EXT-ACTIONS, EXT-DRIVE, EXT-MOTORES-MEDIA.
- Evidencia: Fuente del día/fusión y auditoría de decisiones del backend original; tiras y snapshots publicados. Defecto de desacoplamiento editorial/producción inspeccionado en código y datos vivos el12-oct-2026..
- Entrada/campos: `Decisiones fusionadas actuales, propuestas canónicas activas recuperadas por fecha original y fuente fresca; no inferir una aprobación de la desaparición de la carta.`, `Tira publicada, mapa de números reales, guion completo, candidatas y nota exacta de selección. Reglas/formatos y catálogo vigentes.`, `Peticiones abiertas y cola existentes; rutinas originales de Productor, Mesa, Ejecutor y Revisión.`, `Modelo primario configurado y respaldos verificados mediante llamada sintética a la API; catálogo por sí solo no acredita disponibilidad.`.
- Salida: Trabajos con identidad de la toma aprobada y procedencia verificable; ninguna marca editorial nueva., Candidatas de las láminas restantes del guion tras aprobar su primera lámina y correcciones ligadas a la nota más reciente., Recibo de transferencia separado de ejecución durable y revisión: una mesa vacía no acredita cola alineada con decisiones., Reporte técnico Mesa agregado: estado, generación, fallos, límite pendiente y run/code de origen; sin notas o registros de negocio..

- Agente no decide; conservar fusión de editores y veto, borrados, retiradas e historia. Fuente incompleta/red fallida es fallo explícito, nunca cero trabajo.
- La identidad del trabajo y el medio del motor deben usar la misma toma y texto elegidos. Selección ambigua/inválida se bloquea, sin volver silenciosamente a la foto rechazada.
- Corte sólo con todas las láminas del guion presentes, aprobadas y con medios vigentes; aprobar L1 no aprueba las siguientes ni el corte.
- Las otras láminas se producen como borradores revisables al estilo de la primera aprobada; ninguna toma aprobada se regenera sin cambio de insumo.
- Formato carrusel no genera un corte de video por aprobar su lámina. La producción no publica a redes ni altera reglas comerciales.
- POST de producción usa los contratos existentes; pruebas sólo sintéticas. No reanudar fallos/gestores históricos ni publicar filas, notas o credenciales en informes técnicos.
- Cada pasada de un proceso utiliza un run real diferente; no reutilizar su identificador de publicación ni inventar un nuevo run_id/attempt. Continuación acotada y sólo si hubo avance y trabajo limitado.
- Priorizar las decisiones más recientes y sus versiones descendientes; pendientes antiguos no consumen el lote antes de las decisiones actuales.
- Si la preparación falla por completo, debe fallar el workflow. Un resultado parcial se declara parcial aunque se hayan publicado los archivos que sí salieron.
- Montaje recibe sólo la identidad de Actions de su propio repositorio para leer el snapshot privado; un fallo de lectura/hash/post detiene el paso, también a través de tee.
- Una generación sin montar no sustituye la fuente activa del Sheet. Reutilizar sólo con las mismas referencias aprobadas; cambio de referencia crea otra versión, sin pisar archivos.
- mesa-estado.json se declara por nombre exacto entre los outputs de Mesa; nunca ampliar el permiso al directorio entero de datos.
- Los resúmenes y correos conservan el contexto de decisiones históricas fusionadas, aun si la mesa sólo presenta lo que falta responder. Distinguir encolado, producido durable y publicado con recibo comprobado.
- CTR-SALA-MEDIOS-PUBLICOS sólo cambia transporte de imágenes nuevas: rutas lógicas, huellas MD5, selección, aprobaciones y compuertas conservadas. Resolución externa incierta no habilita aprobación ni acredita producción/publicación.

## CTR-SALA-VETO-MODELO-IMAGEN

- Componentes: SYS-YOD-OS, SYS-CONTROL, SYS-SALA, GAS-SALA, SHEET-SALA, SVC-SALA-PRODUCTOR, SVC-SALA-EJECUTOR, EXT-ACTIONS, EXT-MOTORES-MEDIA.
- Evidencia: Instrucción explícita de Dirección y procedencia de candidatas inspeccionada en archivos publicados; veto técnico identificado, no ranking inferido de una carta mixta..
- Entrada/campos: `Política versionada: motor cpu/modelo segmind/tiny-sd retirado.`, `Fuente actual de decisiones fusionadas, números reales de lámina y candidata elegida.`, `Candidatas con procedencia, historial, notas y referencias aprobadas.`.
- Salida: Generación limitada a motores permitidos; falta de cupo genera pendiente explícito., Revisión sin candidatas vetadas; selección conserva el índice original., Nueva versión de las pendientes depuradas o rehechas y recibo de montaje; historia y aprobaciones conservadas..

- Ningún respaldo implícito ni una regla antigua puede reactivar el modelo retirado.
- Veto de imagen no altera cerebro de texto, voz, escena, reglas comerciales ni cuotas.
- Nunca escribir votos editoriales ni inferir rechazo de toda carta como voto contra cada motor.
- Filtrar opciones no renumera el índice que se guarda como toma elegida.
- No alterar archivos ni selecciones ya aprobados; los documentos anteriores siguen en historia.
- No reutilizar una generación cuya parte revisable contenga candidatas retiradas.
- La vista no puede mostrar un modelo vetado como sustituto silencioso al faltar una toma válida.
- Recuperación de fuente sólo para IDs canónicos activos del backend e índice de la publicación propia; imágenes en rutas locales autorizadas, huellas verificadas y fallo de red explícito.

## CTR-INVESTOR-STORY1

- Componentes: SYS-INVERSION, GAS-PLAN-POTENCIAL, SHEET-PLAN-POTENCIAL.
- Evidencia: Código público del formulario Plan de Potencial: GET recurso=textos; nuevas claves comerciales autorizadas por Dirección y escritas mediante conector de Sheets..
- Entrada/campos: `Respuesta textos o diccionario directo.`, `Claves inv1_* a inv7_* para contenido comercial, marca, capítulos, grupos de detalles, duración y cierre. Compatibilidad con las versiones de uno y tres capítulos.`, `Cliente anónimo; no recibe ni transmite credenciales del Masterbroker.`, `hunt_*: apertura por zoom, geometría pública trazada, ocho momentos de búsqueda, dos casos y unidades abstractas de valor; datos y configuración en la misma hoja editorial.`, `mono_version y mono_config: JSON de contenido público, jerarquía, siete escenas/21 momentos, etiquetas, fuentes/atribución, estilo y controles. Validación estricta del cliente; compatibilidad con inv1_*–inv7_* y hunt_* conservados como versión anterior.`, `Cartografía pública existente de TEXTOS POTENCIAL; distinguir territorio verificable de croquis local ilustrativo. Geometría conceptual sintética y controller en presentacion/monoline-core.js y monoline.js.`, `principal_version y principal_config: nueva configuración editorial pública, nueve escenas/cuatro momentos por escena (36), zonas A/B/C, escenas de búsqueda/comparación/proyecto/participación, controles y estilo. Geometría conceptual prevista en presentacion/principal-core.js, controller en principal.js y estilo en principal.css; misma fuente pública externa.`.
- Salida: Narrativa comercial para inversionista; animación conceptual por scroll., Tarjeta Material con apertura pública y copia de enlace., Error recuperable si falta contenido; ninguna cifra o aprobación inventada., Nueva presentación monoline 4r4: Qué hacemos (escenas 1–2), Cómo decidimos (3), Cómo participas (4–7); detalles en flujo normal, vínculos ancla y conversación copiable., Versión principal desde boceto de Dirección: territorio → tres zonas → búsqueda de propiedades → comparación → proyecto evaluable → capital/terreno y coordinación YoDesarrollo. Beta monoline4r4 y versiones anteriores accesibles dentro de la misma URL..

- Sólo GET al contrato de textos; ninguna escritura o prueba de negocio desde la presentación.
- Sin nombres, ID de broker, correo, cartera o estado de cuenta en el enlace compartido.
- Textos renderizados como texto; colores validados y URLs HTTPS verificadas.
- La lectura pública no concede permisos en CRM, Portero ni evaluador.
- La lámina no muestra un caso aprobado, un rendimiento garantizado ni una probabilidad de éxito.
- Un único diagrama conceptual continúa entre capítulos; navegación, scroll y reproducción comparten posición. No publicar datos o ejemplos financieros de cartera. Los casos con símbolos son didácticos, sin moneda ni rentabilidad real.
- El cierre genera un resumen copiable para conversar con quien compartió el enlace; no manda mensajes, no guarda datos privados y no constituye una suscripción ni un compromiso financiero.
- Las vialidades llevan atribución a su fuente pública; naranja indica búsqueda ilustrativa, no zonificación municipal acreditada. Las dos cuadras y predios son esquemas, sin direcciones o propietarios reales.
- Viviendas y unidades de valor son magnitudes distintas; resultado = venta − valor del inmueble − ejecución. La aportación conserva el valor del inmueble en el costo y el resultado del proyecto no acredita un reparto al inversionista.
- En mono_* un único SVG/path maestro acumulativo con una sola orden M y sin subpaths, morph global, borrado ni imágenes independientes; retornos exactos por segmentos existentes y puentes exteriores entre anclajes.
- En mono_* A=Posible compra y B=Posible aportación conservan identidad, rótulo y geometría; las avenidas no se transforman en edificios. No fijar unidades, precios o resultados sin datos.
- Mercado antes de definir producto; revisar documentos/uso/factibilidad y acordar participación antes de formalizar adquisición/aportación; proyecto, permisos y servicios preceden al inicio de obra.
- Inversión económica incluye valor acordado del inmueble aportado una sola vez. Intereses/comisiones son costos; principal y devolución de aportaciones son flujos. Venta prevista no equivale a cobro ni utilidad del proyecto a reparto del inversionista.
- CTA prepara conversación con quien compartió el enlace, sin envío automático, depósito, aceptación, estudio técnico gratuito ni prelación inventada; alcance, costos y condiciones se acuerdan.
- Misma URL pública y acceso Material; apertura y siete capítulos previos accesibles dentro de Versión anterior. Ningún cambio de sesión/Portero/CRM, permisos, backend o expedientes.
- Scroll, navegación y reproducción comparten progreso determinista y reversible; movimiento reducido conserva el mismo SVG completo estático y todos los detalles en flujo normal.
- En principal_* las letras A/B/C son zonas de búsqueda de Hermosillo, nunca modalidades compra/aportación ni tres propiedades; primero se evalúan zonas y después inmuebles dentro de ellas. Ninguna zona real, uso compatible o demanda se declara confirmada sin evidencia.
- principal_* conserva exactamente nueve escenas y cuatro momentos narrativos por escena; un trazo SVG naranja acumulativo, texto desde Sheets y progreso común reversible. Beta monoline4r4 se conserva con su propio vocabulario A/B histórico, sin mezclar sus identidades con la versión principal.
- Participantes de principal_*: codesarrolladores capitalistas, codesarrollador aportador del terreno y coordinación YoDesarrollo. Roles no fijan porcentajes, prelación, retorno ni obligaciones automáticas; aportaciones, responsabilidades, salida y distribución requieren acuerdo.
- Cuenta económica incluye una sola vez el valor del inmueble, comprado o aportado; unidades/viviendas, ingresos, inversión, utilidad y cobros son conceptos distintos. Diagrama y puntuaciones editoriales no acreditan viabilidad ni éxito financiero.

## CTR-SALA-IMAGEN-OPENAI-NUBE

- Componentes: SYS-YOD-OS, SYS-CONTROL, SYS-SALA, GAS-SALA, SHEET-SALA, SVC-SALA-PRODUCTOR, SVC-SALA-EJECUTOR, EXT-ACTIONS, EXT-MOTORES-MEDIA, SVC-AUTON-CLOUD, STORE-AUTON-ESTADO, EXT-OPENAI, EXT-RENDER.
- Evidencia: Credenciales existentes del servicio propio y autoridad técnica del agente de Sala..
- Entrada/campos: `Bearer derivado de propósito exclusivo; request_id hex64 y receta acotada.`.
- Salida: PNG y recibo privado de modelo/receta/solicitud; modelo explícito por candidata., Cupo o resultado incierto: pendiente sin una imagen ficticia., Error/cupo con código seguro y recuperación de imágenes confirmadas aunque el resto siga pendiente..

- Clave OpenAI sólo en servidor; módulo público sin expedientes ni claves.
- No repetir una generación confirmada o incierta; identidad ligada a receta.
- No cambiar votos, permisos, planes, servicios, metas archivadas ni expedientes.
- Activación sólo tras imagen comprobada; generación no equivale a aceptación editorial.

## CTR-SALA-HIDREAM

- Componentes: SYS-SALA, SVC-SALA-PRODUCTOR, EXT-MOTORES-MEDIA.
- Evidencia: Propuesta autorizada; lote real38342683066 comprobó imagen/recibo, disponibilidad permanente no garantizada..
- Entrada/campos: `descripción visual sin caption`, `request_id`, `semilla0..999999`, `ratio3:4`.
- Salida: PNG verificado, modelo fijo, SHA256 receta/foto, recibo y causa de indisponibilidad.

- No texto en fotografía; compositor añade caption vigente por separado.
- No decide por el editor ni activa modelos vetados.
- Si no hay servicio/cupo, queda pendiente; no respaldo de pago implícito.
- Cache sólo con modelo/receta/foto verificados.

## CTR-BROKERS-MINI-CRM

- Componentes: SYS-INVERSION, GAS-CRM, SHEET-CRM, SYS-POTENCIALES, GAS-PORTERO, SHEET-PORTERO, SYS-YOD-OS.
- Evidencia: brokers.v1 sobre CRM existente; GET recurso=caso del PPP existente; documentos aportados con evidencia verificable..
- Entrada/campos: `Snapshot autorizado con registros agrupados sólo por terrain_id/ppp_id existentes.`, `Actividad con note hasta4000 caracteres y prefijo de metadatos YOD-CRM-v1; filas antiguas se leen sin conversión. Fecha de captura y autor permanecen auditados por el servidor.`, `GET PPP por id/tipo dentro de la sesión vigente. Inputs y resumen de la versión activa guardada; escenarios alternativos se enumeran sin calcular rentabilidades.`.
- Salida: Desplegables de3–4renglones: producto/espacio, economía guardada, propietario/contacto, último resultado y siguiente paso., Historial cronológico por fecha del hecho, con quién/fuente y etapa registrada; metadatos opcionales explícitos., Calendario de actividades realizadas y reuniones programadas con participantes; guardar requiere ACK..

- Sin motor financiero, réplica del PPP, cache privada persistente o lectura anónima de expedientes.
- No inventar propietario, importes, fechas, reuniones realizadas, conexión WhatsApp ni decisión de negocio.
- Reunión programada no pasa a realizada por el reloj; cancelación/reemplazo conserva evidencia histórica.
- Participantes PG/YOD/broker son nombres de seguimiento, no asignaciones de ACL.
- Vista previa no guarda; gestionar como Dirección conserva actor real; invalidar sesión borra datos en memoria.
- Mismo Sheet, IDs y contrato de guardado. Las participaciones comerciales continúan separadas.
- Fuentes verificadas se importan de forma idempotente por clave fuente/caso/hecho, sin alterar próximo paso ni fecha.
- No se envían invitaciones ni mensajes externos. Los clics de consulta no crean avances ficticios.

## CTR-SALA-TRANSPORTE-NUBE

- Componentes: SYS-SALA, GAS-SALA, SHEET-SALA, SVC-SALA-PRODUCTOR, SVC-SALA-EJECUTOR, EXT-ACTIONS.
- Evidencia: Ampliación técnica autorizada en CHG-SALA-NUBE-20261015, registrada antes de implementar el cliente de la Sala existente..
- Entrada/campos: `Acciones de lectura explícitamente declaradas y operaciones de escritura del backend existente; credencial actual y destinos canónicos.`, `Timeout y límites de reintento acotados; recibo y referencia de operación cuando el contrato existente los suministre.`.
- Salida: JSON de aplicación validado o error controlado y explícito; HTTP exitoso no suplanta ok ni la integridad del cuerpo., Estado incierto diferenciado de rechazo explícito, con evidencia suficiente para conciliación posterior..

- Reintentar sólo acciones GET declaradas de lectura sin efectos, con límites y espera acotados. No presumir que cualquier GET es inocuo.
- Una mutación POST no recibe reintento genérico después de timeout, fallo de transporte o ACK ambiguo: consultar el estado/recibo y reconciliar primero.
- No duplicar correo, triggers, encolados, montajes o registros para recuperar una respuesta perdida. Un rechazo explícito se trata sólo mediante su contrato particular.
- No registrar credenciales, URLs privadas, payloads de negocio o cuerpos remotos privados en informes públicos. Mantener ACL y validación de negocio existentes.
- Los nombres visibles se resuelven una vez por rol dentro de cada fusión editorial. No cachear autorización ni nombres entre invocaciones; no modificar marca, nota, orden, veto o sello.

## CTR-SALA-CHINCHES-RECIBO

- Componentes: SYS-SALA, GAS-SALA, SHEET-SALA, EXT-ACTIONS.
- Evidencia: Ajuste de conciliación del puente existente autorizado en CHG-SALA-NUBE-20261015; lectores y agente conservan sus competencias..
- Entrada/campos: `Chinche e issue canónicos existentes; resultado y motivo de cierre comprobados en la fuente GitHub.`, `Identidad estable del encargo y proof del resultado; producción y etiquetas actuales releídas antes de reintentar.`.
- Salida: Solicitud de ejecución registrada como solicitada; cumplimiento sólo con resultado acreditado y registro confirmado., Una sola anotación de cumplimiento por ID y proof, aunque falle una etiqueta o se pierda el ACK del POST..

- Aceptar un dispatch de idea no demuestra trabajo cumplido. El agente no decide ni altera el texto, la aprobación o el alcance original.
- Un cierre not_planned no se convierte en resuelto o ENCARGO CUMPLIDO; conservar su motivo y pendientes correspondientes.
- Antes de repetir tras una etiqueta fallida o un POST incierto, releer producción y comprobar ID/proof del registro. Resultado ambiguo permanece pendiente de conciliación; no duplicar el efecto.
- Conservar lectores existentes, decisiones humanas, evidencias, comentarios e historial; no ampliar ACL ni cerrar trabajo pendiente sólo porque exista un issue.

## CTR-INVESTOR-SINGLE-SURFACE

- Componentes: SYS-INVERSION, SYS-YOD-OS, SYS-CONTROL, GAS-PLAN-POTENCIAL, SHEET-PLAN-POTENCIAL.
- Evidencia: Petición explícita de Dirección; evolución del contrato público editorial existente y reutilización propuesta del código genérico D14/YODChinche, sin datos del caso de referencia..
- Entrada/campos: `Contenido comercial y ayudas públicas de la presentación desde la hoja editorial vigente mediante el contrato de lectura existente; ningún dato privado en scripts o repositorio.`, `Progreso continuo0–26 de los27momentos existentes; gesto de una superficie, teclado y movimiento reducido comparten estado reversible.`, `Chinche sólo tras interacción explícita: posición normalizada o recorte, escena/progreso, comentario y captura del estado visible; dictado opcional condicionado a disponibilidad y permisos del navegador.`, `API YODChinche existente o adaptador compatible; captura gráfica local y bytes ArrayBuffer persistidos en IndexedDB para evitar incompatibilidad Blob de WebKit.`.
- Salida: Cabecera Codesarrollo inmobiliario y subtítulo Hermosillo; lienzo y notas animadas con flechas, sin menú móvil inferior desplazable ni un segundo scroll para avanzar la historia., Relato completo accesible en lector; el texto abreviado visible conserva sentido, distinción de supuestos y cierre comercial., Chinche local recuperable tras recarga con imagen y comentario; historial En revisión sin acuse remoto fabricado., Compartir nativo únicamente por decisión explícita y cuando el navegador lo admita; cancelación o error conserva borrador/captura y no declara entrega..

- Los datos reales y el copy comercial siguen en Drive/Sheets. Referencia visual sólo permite reutilizar código UX genérico, nunca nombres, IDs, cifras, documentos o geometría privada de casos en logs, fixtures o repositorios.
- Una superficie táctil mueve la historia; el gesto no activa doble navegación ni requiere arrastrar un control adicional. Chinche, lector y acciones son funciones explícitas, no superficies de avance paralelas.
- No se retira información de la fuente: los27momentos y el lector completo conservan mercado, inmueble, producto, cuenta, condiciones, participación, ejecución y recuperación.
- Anotaciones y flechas son explicación editorial, no nuevas verificaciones, reglas financieras, resultados garantizados ni datos de inmueble.
- IndexedDB opera por origen del navegador; las notas de otro dominio no se sincronizan automáticamente. Guardado local no equivale a recepción, issue remoto, ACK, encargo tomado ni tarea cumplida.
- El historial En revisión es local; no se afirma conexión con revisor remoto sin recibo verificable. Compartir nativo se abre sólo por gesto explícito y no registra envío confirmado sin evidencia.
- ArrayBuffer/captura/comentario deben persistir juntos o conservar borrador visible ante fallo. Cancelar, cuota excedida o error no borra notas previas ni comunica éxito.
- La captura excluye secretos de la sesión; no leer, modificar o borrar pyod_clave_v1. No transferir credenciales al enlace público, evaluador o paquete de chinche.
- Preservar contratos y API YODChinche existentes mediante adaptador local; no cambiar el sistema común del portal ni migrar o eliminar bases ajenas.
- Pruebas usan dobles sintéticos para almacenamiento, captura, dictado y compartir; sin POST de negocio ni envíos reales. Publicación y verificación de frontend se documentan separadas de aceptación física.
- Misma URL pública, Material, originales y versiones conservadas; cierre al evaluador existente con URL validada y sin nuevo backend, ACL, reglas de dinero o datos de cartera.

## CTR-SALA-MEDIOS-PUBLICOS

- Componentes: SYS-YOD-OS, SYS-CONTROL, SYS-SALA, SVC-SALA-PRODUCTOR, SVC-SALA-EJECUTOR, EXT-ACTIONS, EXT-DRIVE.
- Evidencia: CHG-SALA-MEDIOS-PUBLICOS-20261015. Contrato schema 1 acordado entre lectores UI, snapshots y almacén; registro técnico local previo a integración y activación..
- Entrada/campos: `datos/medios-publicos.json: objeto exacto {schema:1,repo:"yodesarrollomx/sala-edicion",entries:{rutaLogica:entrada}}; sin campos extra ni identificadores privados. MAX_MANIFEST_BYTES=2 MiB, comprobado antes de parse y emisión.`, `Ruta lógica de hasta 512 caracteres: ^laminas/(?:[A-Za-z0-9_-]+/)*[A-Za-z0-9_.-]+\.(png|jpg|jpeg|webp)$; sin segmentos . ni .., únicamente imágenes nuevas no presentes en Git ni baseline.`, `Entrada exacta: sha256=64 hex minúsculas; bytes=entero1..25 MiB; mime=image/png|image/jpeg|image/webp coherente con sufijo; release_id y asset_id enteros positivos hasta 9007199254740991 (Number.isSafeInteger UI); tag=^sala-media-([0-9a-f]{64})-(mesa|arranque)$; url=https://github.com/yodesarrollomx/sala-edicion/releases/download/<tag>/<sha256>.<sufijo lógico>. Sin campos extra.`, `Como máximo 1000 activos únicos por release. El total de entries se limita por bytes del manifest, sin otro techo arbitrario de conteo.`, `Recibo fresco version-online.json.media_manifest_sha256: SHA256 de los bytes JSON exactos, incluida newline. Meta UI <meta name="sala-medios-publicos" content="1"> instalado antes de emisión.`, `SALA_MEDIOS_PUBLICOS="1" sólo después de lectores publicados, inmutabilidad y canario anónimo comprobados; ausencia u otro valor mantiene emisor OFF. Ningún permiso de App nuevo ni cambio de Drive privado.`, `Digest del tag = SHA256 del JSON UTF-8 canónico SIN newline de {schema:1,repo,process,files:{rutaLogica:{sha256,bytes,mime,name}}}; sort_keys=True, separators=(",",":"), ensure_ascii=False. name=sha256+"."+sufijo lógico minúsculo. No incluye source_sha, run_id ni attempt; el digest de payload es distinto del hash de cada imagen.`.
- Salida: Manifiesto público mínimo y activos de imagen en releases públicos inmutables del mismo repositorio; ninguna fila/texto privado, ID Drive, token o credencial., UI resuelve transporte desde ruta lógica conservando referencias, huellas MD5 de negocio y acciones editoriales; el pin del recibo fija el manifest consumido., Snapshot ZIP schema 1 conserva formato y permite el nuevo JSON; FULL incluye manifest y sólo omite bytes externos ya confirmados. Mesa/corte hidratan bytes verificados antes de usarlos., file_is_published acredita el archivo lógico exacto con manifest validado/pin del recibo y bytes anónimos verificados, no por existencia de URL/metadatos., Checkpoint online.json en RUNNER_TEMP por run/attempt, persistido antes de cada POST; identidad remota estable por payload canónico independiente de run/attempt/source. Tras pérdida de runner, GET exacto de tag/asset concilia objetos existentes sin repetir POST. Descriptor conserva procedencia técnica inicial; no se sobrescribe por un nuevo intento..

- Preparación e integración no equivalen a activación. Emisor OFF y ningún activo/release/canario real creado por este registro; la autorización técnica persiste sin sustituir revisión editorial.
- Sólo medios NUEVOS de laminas con sufijo png/jpg/jpeg/webp; los existentes en Git o baseline, sus URLs y las entries previas son inmutables: no borrar, cambiar, recomprimir ni externalizar históricos.
- Vídeo, audio y muestras están fuera de fase1 y siguen en Pages; presupuesto 900 MiB sin ampliación. SHA256 de transporte no reemplaza MD5 ni identidad/selección editorial.
- Snapshot de datos continúa en release draft privado. Release de medios es público e inmutable sólo después de verificación explícita; URL por hash no demuestra inmutabilidad.
- Antes de habilitar emisor: lectores UI/FULL/consumidores publicados con recibo fresco y meta, guardas para lectores antiguos, prueba anónima canario con SHA256/bytes/MIME y evidencia de inmutabilidad. Ningún token llega al navegador.
- Manifest existente sin pin, hash distinto, schema inválido, exceso de 2 MiB o lectura fallida cierra imágenes/aprobaciones; 404 del manifest sólo es legacy cuando el recibo no declara pin. No confirmar montaje ni publicación con lectura inconclusa.
- Comprobar hash/tamaño/tipo de bytes obtenidos anónimamente, repo/tag/asset exactos y pin; una respuesta HTTP, URL, dispatch o metadata sola no acredita publicación. Permisos privados de Drive, ACL y reglas de negocio permanecen.
- Persistir checkpoint por run/attempt antes de cada POST; reconciliar por tag de payload estable y GET de assets tras ACK perdido, incluida reentrada desde otro runner sin journal local. El mismo payload conserva tag y objetos; el descriptor conserva run/source iniciales sólo como procedencia. Consulta inconclusa o efecto invisible permanece pendiente sin nueva escritura. Exigir digest SHA256 del activo draft antes de publicar y SHA256 de bytes anónimos después.
- Desactivar SALA_MEDIOS_PUBLICOS detiene sólo nuevas externalizaciones. Si ya existe un medio externo, conservar lector compatible, manifiesto, pin del recibo, releases inmutables y sus activos. No volver a un lector antiguo ni retirar activos hasta repatriar y verificar todos los bytes referenciados, publicar un FULL íntegro dentro de 900 MiB y comprobar recibo fresco y consumidores. No borrar históricos ni alterar ACL, decisiones, destinatarios o reglas de negocio.

## CTR-SALA-PRODUCCION-HISTORICA

- Componentes: SYS-SALA, GAS-SALA, SHEET-SALA, SVC-SALA-PRODUCTOR, SVC-SALA-EJECUTOR.
- Evidencia: Reparación técnica de Sala NUBE autorizada; integración del consumidor registrada en CHG-SALA-MEDIOS-PUBLICOS-20261015. Schema propuesto por backend/lector el 15-oct-2026; no acredita despliegue del Apps Script ni activa flags..
- Entrada/campos: `GET sólo lectura recurso=produccion con clave del rol agente EXISTENTE, mismo acceso a los datos diarios y sin ACL/scopes nuevos. Sólo SALA_PRODUCCION_HISTORICA=1 solicita este recurso; valor predeterminado0.`, `Envoltorio válido: ok:true, contrato:"produccion-historica-v1", version:"produccion-historica-2026-10-15", alcance:"historial_completo", fecha:hoy, dias:[], propuestas, decisiones y fuentes.`, `propuestas: lista de objetos con id,titulo,tipo,laminas,opciones,video,origen,estado,fecha_fuente,de_antes. PROP se resuelve por última fecha<=hoy; la última retirada excluye sin revivir una versión anterior; duplicada contradictoria de igual pid/fecha cierra.`, `decisiones:{propuestas:{pid:{laminas,nota,notas,firmas,firmas_nota}},editores,guardado?}. Cada firma contiene rol editor|editor2, quien, marca si|no|null, nota y guardado ISO UTC REAL. firmas es matriz alineada con laminas: máximo dos firmas con roles únicos por lámina; notas y firmas deben coincidir exactamente; firmas_nota es lista de hasta dos firmas de nota global.`, `fuentes:{leidas,activas,retiradas,decisiones_leidas}. Campo activas es conteo técnico de PROP vigente, no acreditación de aprobación de guion/toma.`, `Límites: 10000 PROP, 50000 DEC, 1000 láminas; Python limita a 4 MiB el valor JSON vuelto a serializar como UTF-8, no acredita límite del transporte antes de parsear. IDs cumplen ^[A-Za-z0-9_.-]{1,256}$ (GAS; equivalente Python con regex base y longitud1..256), sin / ni backslash. Error de límite, auth, red, forma o contrato cierra.`.
- Salida: Fuente de producción de historial completo, incluidos registros fuera de14 días; selección posterior mantiene todas las compuertas editoriales vigentes., Última decisión por sello REAL de fila/editor/pid/lámina, sin fabricar sello con fecha de hoy, fecha de día, envío_id ni instante de lectura. firmas_nota conserva autoría y texto de nota global para evitar tomar una nota ajena., El diagnóstico local _produccion.cuenta_historial sólo es exacta cuando se valida contrato/alcance completos. Legacy reconocido o flag0 declara no_confirmada, con alcance legacy_ventana_limitada; esos valores son telemetría del consumidor, no campos requeridos al backend ni historial completo inventado., Diagnóstico agregado, sin filas/textos privados: diferencia entre fuera de ventana, PROP retirada, decisión incompleta y elegibilidad real; ningún reencolado o aprobación por la lectura..

- Contrato/backend propuestos y no desplegados. SALA_PRODUCCION_HISTORICA=0 hasta despliegue del propietario y GET completo verificado; la cuenta de Dirección inspeccionada no administra ese deployment. No crear nuevo backend, ACL, scope, pago o identidad para sortearlo.
- Consultar TODO DEC y última PROP hasta hoy. Una fuente fuera de14 días no desapareció ni fue retirada por ese hecho; una PROP retirada más reciente impide revivir su versión anterior.
- pending no borra una marca previa. borrar elimina únicamente la marca propia; NO vigente del otro editor conserva veto. Últimos sellos contradictorios empatados o estado inconsistente cierran antes de seleccionar.
- Fecha de lectura estable no sustituye guardado real de cada decisión. No usar fecha de día/envío_id como precedencia. Firma de nota global debe coincidir en rol/autor/texto/sello; no heredar aprobación o nota de otra persona.
- Historial y elegibilidad son distintos: cuatro cortes fallidos no vetados del diagnóstico no prueban aprobación actual. Tres corresponden a dos fuentes no retiradas en Sheet; el cuarto a una tercera fuente retirada. Nuevo audit halló 0 elegibles, sin crear decisiones ni reencolar.
- No publicar respuestas con títulos, IDs o notas privadas en repositorio/logs. Fuente original conservada; errores no fabrican cero ni dan por completo el historial. No cambiar reglas editoriales, prioridades comerciales o marcas humanas.
- Pruebas con dobles sintéticos; ningún GET de efecto de negocio, correo de prueba, reencolado o escritura real para demostrar funcionamiento. Despliegue, lectura completa y activación se acreditan por separado.

## CTR-INVESTOR-INTENT-STORY

- Componentes: SYS-INVERSION, SYS-CONTROL, GAS-PLAN-POTENCIAL, SHEET-PLAN-POTENCIAL.
- Evidencia: Guion editorial aprobado por Dirección; evolución aditiva de CTR-INVESTOR-SINGLE-SURFACE..
- Entrada/campos: `Campo journey opcional de configuración editorial: siete escenas con cantidad variable de momentos, texto, etiquetas y tipos visuales validados.`, `Relato original y detalles conservados; geometría pública desde fuente vigente.`.
- Salida: Misma página con recorrido de selección, producto, economía, condiciones, ejecución y conversación de participación., Contexto de chinche incluye escena y momento nuevos, sin cambiar almacenamiento ni compartir implícitamente..

- Copy y datos reales viven en Sheets, no en repositorio.
- Sin anotaciones obligatorias ni conectores que crucen el texto.
- Mismo gesto reversible y límites, sin menú inferior móvil.
- Capitalista no necesita inmueble. Aportación de inmueble conserva valor. Medición no acredita autorización. Utilidad no equivale a caja.
- No cifras, rendimientos, cabidas ni probabilidades fabricadas; sólo ilustración conceptual.
- Todos los textos originales permanecen accesibles; versiones anteriores siguen operando.
- Conservar contrato de chinches, credencial Portero, permisos, datos y backend existentes.

## CTR-PRESENTATION-PINS-INGEST

- Componentes: SYS-INVERSION, SYS-YOD-OS, SYS-CONTROL, SYS-SALA, GAS-SALA, SHEET-SALA, EXT-ACTIONS, SVC-SALA-PRODUCTOR, SVC-SALA-EJECUTOR, EXT-DRIVE.
- Evidencia: La solicitud escrita/dictada y su captura; bandeja privada PRODUCCION de Sala..
- Entrada/campos: `CHN estable, versión/escena/cámara/punto, destino, captura JPEG acotada con SHA256 y sesión YOD existente confinada a su origen.`.
- Salida: Sobre privado registrado; recibo verificado por ID/huella; marcador público saneado para el puente/revisor existente..

- Nunca confundir local con recibido ni recibido con cumplido.
- No copiar claves a Sites ni postMessage ni publicar capturas/notas privadas en issues.
- Mismo ID al recuperar pendientes; una respuesta ambigua sólo se concilia en lectura.
- No nuevos cron, reactivaciones, backend, Sheet ni cambios de ACL.
- Notas y capturas sólo en fuente privada. Exportaciones públicas conservan un marcador mínimo; frontera verificada antes de ingesta. La ventana del día no sustituye el historial de PRODUCCION.

## CTR-PRESENTATION-GUIDED

- Componentes: SYS-PLAN-POTENCIAL, SYS-INVERSION, SYS-CONTROL.
- Evidencia: La misma presentación y versión publicada; la sesión sólo almacena estado técnico temporal. El plan y sus fuentes originales permanecen sin cambios..
- Entrada/campos: `Conductor con enlace privado de capacidad, validación de llave sólo en servidor; versión, época, secuencia y posición semántica. Las sesiones anteriores conservan su frontera de identidad.`, `Visor público compartible para celular/escritorio; presencia técnica sin identidad personal compartida.`.
- Salida: Último estado del conductor con acuse y reloj del servidor; eventos de actualización y lectura de recuperación., Margen local de revisión de hasta tres cuadros, retorno al soltar y estado de conexión visible., Dos entradas permanentes con vistas previas de marca; raíz y visor siguen el mismo canal durante la presentación..

- No transmitir scroll en píxeles, pantallas privadas, voz, notas de chinches ni credenciales YOD.
- Invitado nunca puede publicar el estado del conductor; las capacidades de lectura y escritura son diferentes.
- Posiciones atrasadas se descartan por secuencia y los saltos recuperan la versión exacta del guion.
- Nunca extrapolar el dibujo del invitado más allá del conductor recibido.
- Revisión acotada sólo durante el gesto; al soltar, cancelar, perder foco o salir vuelve al conductor vigente.
- Conservar el Sitio, público, rotor, dibujos y notas; no modificar modelos financieros, cron o datos de negocio.
- Llave de control sólo en fragmento consumido al abrir, almacenada por pestaña y enviada en header; servidor conserva únicamente su hash. Excluirla de fuentes, QR, vistas previas y registros compartidos.
- Un arrendamiento de conductor y época de control impiden escrituras anteriores tras relevo. Tomar control en otro dispositivo requiere acción expresa.
- No compartir I/O o streams entre peticiones de Worker. Cachear sólo datos resueltos; limitar consultas reales por stream, cola pendiente, presencia y ritmos de escritura.

## CTR-SALA-CORRECCIONES

- Componentes: SYS-SALA, SYS-YOD-OS, GAS-SALA, SHEET-SALA, EXT-ACTIONS, SYS-DESPACHO.
- Evidencia: Decisiones autenticadas en Sheet; chinches locales y bandeja privada PRODUCCION..
- Entrada/campos: `ID estable, texto revisado, identidad de pieza/propuesta/lámina/versión/toma capturada antes del dictado.`.
- Salida: Recibo del transporte o pendiente explícito; entrega técnica verificable separada de aprobación editorial..

- Dictar, navegar, comparar y clavar no aprueban.
- Sólo un acuse válido o lectura coincidente marca recibido.
- Checkpoint antes del POST; resultado incierto se concilia sólo por lectura.
- Un cierre de issue no prueba ejecución ni aprobación.
- No publicar texto privado de nuevas chinches en issues; marcador público mínimo.
- GAS espejo no se despliega por modificar repositorio.

## CTR-SALA-FINALISTAS-METRICAS

- Componentes: SYS-SALA, SVC-SALA-PRODUCTOR, EXT-ACTIONS, SYS-YOD-OS, GAS-SALA.
- Evidencia: Contrato de interacción de los puntos 1 y 2; evaluación del punto 5..
- Entrada/campos: `Editor vigente, propuesta, lámina, versión y conjunto exacto de candidatas con identidad original.`, `Resultados obtenidos por Mesa, separados por lámina y cantidad de candidatas.`.
- Salida: Preselección local recuperable de cero, una o dos tomas; mensaje explícito de alcance en este navegador., laminas_preparadas y tomas_obtenidas; campo generadas conservado como alias de láminas..

- Preseleccionar nunca envía decidir, producción, ni aprobación implícita.
- Persistencia por propuesta/lámina/versión/conjunto de imágenes y rol; un cambio no hereda finalistas.
- Escritura local fallida no se anuncia guardada; no se almacenan credenciales. No se afirma sincronización entre dispositivos.
- Tomas obtenidas no equivalen a llamadas pagadas ni imágenes nuevas: pueden proceder de recibos. Costo desconocido nunca se convierte en cero.
- Estado hecho en cola y checks exitosos no acreditan calidad editorial ni entrega externa.

## CTR-PRESENTACIONES-MD-V1

- Componentes: SYS-INVERSION, SYS-YOD-OS, GAS-SALA, SHEET-SALA.
- Evidencia: docs/arquitectura/presentation-hub.md; GitHub público y archivos de control privados en GAS-SALA existente.
- Entrada/campos: `presentation_id`, `revision esperada`, `request_id y huella`, `credencial Portero`, `posición semántica, época y secuencia`.
- Salida: catálogo autorizado, publicación vigente o fijada, recibo privado, estado público acotado de sesión.

- Una URL canónica; alias conservados
- Borrador separado de publicación explícita
- Autorización fresca en servidor en cada operación privada
- Sesión fija revisión; un conductor y órdenes monotónicas
- Respaldo no amplía permisos ni inventa recibos
- Chinches conservan identidad, huella, audio, trazos y capturas

## CTR-SALA-VIDEO-PRIVADO-V1

- Componentes: SYS-SALA, GAS-SALA.
- Evidencia: Propuesta y referencia video en SHEET-SALA; original Drive conserva acceso..
- Entrada/campos: `credencial Sala vigente`, `prop_id`, `referencia Drive exacta asociada a propuesta`.
- Salida: MP4 ligero autenticado en reproductor nativo, descriptor AES-256-GCM autorizado por credencial Sala, objeto cifrado inmutable por commit y SHA256; llaves sólo en propiedades privadas del backend.

- Validar rol antes de leer bytes
- No aceptar URL/DriveID arbitrario fuera de propuesta
- Nunca persistir claves ni videos privados en publicación o telemetría
- Ningún POST decide ni cambia permisos
- Una carta activa/una descarga coalescida; liberar Blob al salir
- Error visible y reintento acotado; decisiones no cambian por fallo del medio
- No copiar credencial de Drive ni publicar MP4 en claro
- El productor existente cifra una copia ligera; verifica original MD5, duración/audio y SHA256 antes de registrar llave privada
- El original conserva permisos; cache técnico privado no cambia PROPUESTAS/DECISIONES ni introduce binarios en Sheets

## CTR-PPP-VOLUMENES-NATIVOS

- Componentes: SYS-POTENCIALES, GAS-PORTERO, SHEET-PORTERO, SHEET-PPP-MODELOS, SYS-DESPACHO-3D, SYS-YOD-OS, SVC-AUTON-CLOUD.
- Evidencia: docs/arquitectura/ppp-volumenes-nativos.md y schema JSON; contrato conciliado con fuentes locales PPPVolumes, PPPVolumesProgram, PPPVolumesFormulas y consumidores. Fuente activa y datos se verifican privadamente por coordinador; no equivalen a despliegue..
- Entrada/campos: `POST tipo sheet-volumes, caso_id, tipo_desarrollo VERTICAL, escenario_id, revision_esperada, request_id y sesión vigente; volumes schema2/count/shared_allocation_mode/rows[id,values14drivers].`, `Los21IDs del programa nativo y14drivers/7derivados se anuncian en capabilities.volumes.fields; POST jamás envía campos de autoridad ni valores derivados.`, `Capabilities por modelo autorizado; no nombre de proyecto,query ni flag del agente.`, `GET recurso sheet-volumes-receipt con caso_id, escenario_id y request_id; no escribe negocio, puede reconciliar ledger/auditoría de la operación original.`, `E units_per_level number, etiqueta Viviendas por planta · promedio, step 0.000001; F units readonly entero. GET autenticado sheet-volume-template devuelve preview de un cuerpo; POST guardar requiere seed WRITE14/template_revision/native_body_reviewed true e inputs originales.`, `Colección read/write tiene cuatro claves: schema2,count,shared_allocation_mode preserve|built_area,volumes. Capabilities.volumes plana agrega allocation_modes y shared_resources [{id,label}], sin importes. No aliases ni default cliente para modo ausente.`.
- Salida: Modelo con volumes_by_scenario[escenario_id]={schema:2,count,shared_allocation_mode,volumes:[{id,values:21campos}]} y capabilities.volumes={schema:2,read,write,max_volumes:16,fields:metadatos21,allocation_modes:[preserve,built_area],shared_resources:[{id,label}]}., volume_receipt conserva request_id, caso_id, escenario_id, base_revision, result_revision, volumes FULL releído y calculated. Confirmación vigente coincide con modelo; proyección 14 drivers/count/IDs/modo coincide con solicitud., ACK normal: ok, request_id, case_id, scenario_id, revision, native_collection, calculated. Si revision actual es posterior: volume_receipt_status superseded y ACK status confirmed_superseded conserva original más current_revision/current_collection., Conciliación devuelve modelo+recibo, rechazo prewrite probado, operation_pending o receipt_not_found; sin POST de reenvío ni rollback automático., Rechazo terminal GAS: operation_rejected, volume_operation_status rejected, volume_rejection con actor/contexto/base_revision/payload_hash/stage prewrite/write_attempted false/error/rejected_at; ACK validado status rejected y prewrite_rejection., native_factory_preview persisted false, template_revision, inputs de plantilla, volumes FULL un cuerpo y capability21; no acredita alta ni finanzas calculadas., Modo por escenario se devuelve siempre explícito en colección canónica y volume_receipt.volumes; ACK/before/proyección/hash incluyen el modo exacto. Recursos compartidos anuncian sólo ID y etiqueta, nunca un precio transportado como policy..

- Los volúmenes pertenecen al PPP de todos los casos verticales/departamentos; mixto.html conserva el tipo nativo VERTICAL sin crear otro permiso.
- Cálculo financiero sólo en Sheets. Cliente/servidor no duplican fórmulas ni sustituyen cálculo por promedio; calculated:true requiere fórmula nativa validada y readback.
- Programa nativo existente se lee íntegro, incluyendo3cuerpos y fórmulas distintas; no forzar1alabrir. Factorydeescenario nuevo inicia1compatible y preserva base/históricos. Escalar16medianteplantilla nativa con fórmulasprotegidas.
- Núcleos,elevadores,terreno y áreas comunes tienen alcance explícito y se cuentan una vez. El DTO v1 no inventa ni multiplica recursos compartidos.
- Actor,destino/caso/tipo/capability y revisión se validan de nuevo en el servidor. Fórmulas protegidas y campos allowlisted.
- Mismo request_id conserva actor/caso/escenario/payload. Recibo previo se consulta antes de CAS; otro contenido se rechaza y timeout se concilia sin nuevo writer ni revisión elevada.
- Pruebas financieras usan libros aislados. Publicación de frontend, fuente GAS, migración de libro y cálculo real necesitan recibos separados.
- El contrato reducido de siete campos era borrador preliminar; no reemplaza el programa nativo ni sus drivers. Writer requiere schema2exacto y campos anunciados por el modelo real.
- Unidades y superficie total derivadas son sólo lectura. Huella,patio,plantas,viviendas por piso,áreas,obraPB/sótano,ventas y etapas conservan sus drivers nativos; tipología/inventario se registran aparte sin inferencia.
- capabilities.volumes.fields es autoridad del servidor:21IDs estables,14drivers y7derivados; el cliente rechaza metadata inconsistente y nunca envía derived en POST. Bounds técnicos se distinguen de norma o datos observados.
- Reserva durable pending antes de cantidades; lote atómico escribe drivers/IDs/count y marcador applied ligado a request/actor/payload. finish exige marcador y readback exacto antes de confirmed; igualdad externa sola no acredita operación.
- GET no modifica drivers, fórmulas, count ni versiones; permite reconciliar ledger/auditoría fuera de la revisión de negocio. Timeout, ausencia de recibo e incertidumbre no reenvían POST ni elevan revisión.
- Recibo vigente coincide con modelo nativo; superseded conserva recibo original inmutable y separa revisión/colección actuales. No confundir relectura posterior con resultado original ni repetir escritura.
- Sólo rechazo durable antes de intentar lote, validado con actor/caso/escenario/request/base_revision/payload y stage prewrite/write_attempted false, libera pendiente. Fallos tras intentar lote conservan incertidumbre.
- Factory nuevo uno requiere plantilla monovolumen nativa y paridad contra baseline; duplicar preserva programa y asignaciones por versión. Capabilidad desactivada por falta de plantilla es pendiente, no entrega final.
- Horizonte nativo de meses 1–120: validar ventanas de obra/ventas/entrega antes de lote. Bounds transporte hasta 1200 no extienden deuda/TIR/distribuciones.
- Guardado y cálculo se acreditan por separado; calculated true exige manifiesto nativo, inventario original no tautológico y paridad comprobada. Fuentes de fórmula no prueban paridad numérica.
- Promedio E permite total entero F=ROUND(D*E;0) sólo en Sheets. No truncar E a dos decimales ni inferir uniformidad/tipología. Petición 17 con tres niveles usa 5.666667 y sólo readback F17 confirma; geometría e inventario usan el total nativo coherente.
- Alta revisa 14 drivers y preserva inputs capturados, sin resumen/flujo cliente. Variantes locales sin programa por versión se conservan y bloquean creación; preview no persiste un caso y un alta incierta no se reenvía automáticamente.
- preserve conserva PA original y exige sus pesos activos válidos; built_area requiere selección/confirmación explícita para TODOS los recursos anunciados y usa fórmula Sheets Mactivo/SUM(Mactivos), área sobre rasante sin sótano N. No cambiar método ocultamente por count ni normalizar PA raw.
- Modo por versión vive en columna K del índice y participa en revisionMaterial, hash del payload, before/after, marcador del mismo lote de negocio, recibo vigente e histórico superseded. Fórmulas referencian el modo; cambiarlo no reinstala un motor ni escribe dinero en JS.
- Nueva fábrica/migración declara preserve explícito; collection sin modo o capability de política incompatible falla cerrada. built_area requiere áreas activas completas, finitas y suma positiva antes de intentar lote; resultados/costos siguen sólo en Sheets.

## CTR-SALA-REVISION-VIDEO-V1

- Componentes: SYS-SALA, GAS-SALA, SHEET-SALA, SVC-SALA-PRODUCTOR, SVC-SALA-EJECUTOR, EXT-MOTORES-MEDIA, EXT-DRIVE, EXT-ACTIONS.
- Evidencia: Rechazo firmado de corte en SHEET-SALA y linaje durable de COLA; fuentes activas y aprobaciones visuales canónicas..
- Entrada/campos: `corte rechazado`, `decisión y firma vigentes`, `corte durable original`, `política de motores y familia habilitada`.
- Salida: trabajos de revisión con IDs nuevos, MP4 privado durable para una revisión posterior.

- Nunca cambia DECISIONES ni aprueba por el editor.
- Una nota nueva tiene otra identidad; notas iguales no duplican trabajos.
- No reutilizar una escena no generativa como video real ni usar cámara/parallax como respaldo.
- No congelar el último cuadro para cubrir voz; clip insuficiente queda pendiente.
- Sin cuota o voz disponible no afirmar producción ni habilitar pago.
- Revisar fuente y rechazo antes de ejecutar y entregar; conservar historial.

## CTR-SALA-CLOUD-ADAPTATIVA-V1

- Componentes: SYS-SALA, SHEET-SALA, SVC-SALA-PRODUCTOR, SVC-SALA-EJECUTOR, EXT-MOTORES-MEDIA, EXT-DRIVE, EXT-ACTIONS.
- Evidencia: REGLAS/MOTORES/COLA en Sheet; puntajes derivados de revisiones; archivos Drive..
- Entrada/campos: `trabajo vigente`, `motores autorizados gratuitos`, `veto explícito`, `cuota y puntuación conocidas`.
- Salida: medio durable con formato/motor y razón de selección, espera explícita sin pago cuando no hay alternativa.

- Runtime solamente Actions/APIs/Drive/Sheets; ninguna sesión de Mac, Claude o Codex.
- No activar modelos pagos ni motores retirados.
- Animación por código no se declara generativa.
- Cuota agotada no penaliza calidad; puntuación sólo de decisiones vinculadas al corte.
- No congelar video para cubrir voz; preservar aprobación manual y linaje.

## CTR-PPP-FICHA-ETAPAS

- Componentes: SYS-POTENCIALES, GAS-PORTERO, SHEET-PORTERO, SHEET-PPP-MODELOS, SYS-YOD-OS, SYS-DESPACHO-3D, SVC-AUTON-CLOUD.
- Evidencia: Encargo directo de Dirección del 29-oct-2026; propuesta previa a implementación en docs/arquitectura/ppp-ficha-etapas.md. Extiende CTR-PPP-SHEETS sin cambiar permisos ni cálculo canónico..
- Entrada/campos: `Ficha mínima por plantilla; sólo defaults estructurales y faltantes financieros explícitos`, `caso_id`, `escenario_id`, `revision_esperada`, `request_id`, `actor autenticado por el Portero existente`, `stages: {schema:1,count,duration_months,mode:sequential,allocation:preserve}`, `texto final enviado por la persona o dictado confirmado con contexto vigente`.
- Salida: tablero normal del motor y paneles existentes, stages_by_scenario en la lectura nativa del mismo caso, revisión y resultados calculados en Sheets, stage_receipt.calculated y checks ligados a operación y lectura, recibo o pendiente explícito.

- Una ficha común abre los cinco tableros existentes; las capacidades reales del modelo determinan escritura, no el nombre del motor ni la UI.
- Una nueva alta compatible parte de una etapa; abrir un caso conserva sus etapas, escenarios e históricos.
- Voz, dictado y texto comparten intención final y contexto. Audio provisional, lectura de documentos o mensajes de terceros no autorizan aplicar.
- El servidor conserva autorización, allowlist, revisión esperada, idempotencia y recibos; no se reintenta una operación incierta con un ID nuevo.
- Datos y fórmulas viven en Sheets. Reorganizar etapas no multiplica inventario, terreno, importes ni recursos comunes.
- Cada modificación cruza coherencia del modelo completo y relee resultados; no confundir persistido con calculado o comprobado.
- El agente no recibe rangos ni fórmulas arbitrarias para ejecutar. Una migración de fórmulas exige registro anterior/nuevo, motivo, versión y validación aislada.
- PR, CI, Pages, GAS, libro y micrófono físico se acreditan por separado; esta extensión está propuesta.
- sheet-stages conserva allocation preserve: no infiere reparto financiero uniforme ni altera la colección schema2 de volúmenes.
- La fuente preparada PPPStages.gs/PPPStagesProgram.gs requiere integración con el host vigente, capacidad del libro y readback real antes de declarar operación productiva.

## CTR-PPP-INACTIVE-FIELDS

- Componentes: SYS-POTENCIALES, GAS-PORTERO, SHEET-PPP-MODELOS, SYS-DESPACHO-3D, SVC-AUTON-CLOUD.
- Evidencia: Revisión de lector nativo y fórmulas del modelo. Evidencia operativa y fuentes privadas permanecen fuera del atlas público..
- Entrada/campos: `Entradas canónicas, métricas nativas y escenario de la misma revisión.`, `Captura y propuestas sujetas al schema existente, actor y CAS.`.
- Salida: state.inactive_fields y metadata.inactive_fields limitados a inCapRateMercado en el caso legado comprobado., Modelo sin cambios en cantidades, unidades, fórmulas ni digest del libro., Error modelo_invalido con validation.code, field_id, scenario_id y reason de listas cerradas..

- Cap0 sólo es transportable como inactivo si inValorM2Zona>0, porM2===true y p.capMercado===0. No representa una tasa válida ni un dato imputado.
- No ampliar min/max/nullable del schema ni permitir nuevas escrituras de cap0. Activar capitalización exige tasa válida; el escritor revierte estados inválidos.
- El cliente exige marcador coherente, muestra No aplicado: valuación por m² y conserva el cero canónico sin sustituirlo por un valor de referencia.
- Autón y voz conservan la aplicabilidad; no presentan cap0 como tasa usada ni recomiendan sustituirlo automáticamente.
- Errores autenticados conocidos incluyen sólo identificadores acotados; no valores, fórmulas, libros, credenciales, stack o texto arbitrario.
- No reintentar automáticamente validación determinista ni ampliar ACL. Una publicación requiere fuente vigente, reserva compatible, pruebas y lectura final.

## CTR-PPP-PRESENTACIONES

- Componentes: SYS-POTENCIALES, GAS-PORTERO, SHEET-PPP-MODELOS, SVC-AUTON-CLOUD, STORE-AUTON-ESTADO, SYS-INVERSION, GAS-SALA, SHEET-SALA, SYS-DESPACHO.
- Evidencia: docs/arquitectura/ppp-presentaciones.md; propuesta autorizada 31-oct-2026. Números canónicos de SHEET-PPP-MODELOS, contexto del expediente, estado privado del agente y registro de presentaciones existente de GAS-SALA..
- Entrada/campos: `request_id, actor autenticado y alcance presentation_draft_v1`, `board_case_id, viewed_scenario_id, ppp_revision, model_type y model_revision`, `case_id y source_revision del expediente, distintos de la revisión PPP`, `Referencia y huella privada del snapshot: entradas, resultados nativos, unidades, flujos, etapas, volúmenes y evidencia de la misma lectura`, `Audiencia, decisión, modalidad, faltantes y restricciones autorizadas`, `Versiones ADN, plantilla y renderer; presentation_id y versión editorial base cuando existan`.
- Salida: job_id y estado durable con lease/época y recibo idempotente, Storyboard visual navegable y privado, manifiesto de origen, QA y referencias de artefactos, presentation_id estable, presentation_version_id inmutable y versión anterior, registry_revision de concurrencia y release_revision de publicación independientes, Misma versión consultable desde PPP y biblioteca Master Developer; conflicto o pendiente explícito cuando no haya recibo.

- Usar el escenario visible confirmado: nunca mezclar viewed_inputs con resultados activos, base o defendidos de otra revisión. El servidor relee y valida el origen antes de aceptar.
- Revisión PPP y revisión del expediente son distintas. Los cambios sin guardar utilizan el flujo nativo; el agente no modifica cantidades ni fórmulas.
- MODELO_PENDIENTE o calculated:false sólo permiten diagnóstico con faltantes; no cifras calculadas ni supuestos importados de otros casos.
- presentation_draft_v1 limita lectura de contexto y escritura de artefacto/versión al caso autorizado. local_analysis_v1 no adquiere permisos de escritura.
- Snapshot y estado privados sobreviven cierre y reinicio. La observación efímera RAM no es fuente durable.
- Una solicitud crea un solo trabajo/versión; ante acuse incierto se concilia recibo. Lease vencido o revocación impiden completar efectos.
- Una meta ready_for_review ajena se conserva; la admisión no la aprueba, cierra ni cancela automáticamente.
- La primera entrega es Guion visual con dibujo, navegación y chinches. Etapa dos necesita instrucción expresa posterior sobre esa versión; guardado, revisión, producción y publicación son estados separados.
- Un solo registro y URL canónica por presentación; contenido, PPP, expediente, concurrencia y publicación mantienen versiones separadas. Ediciones concurrentes no se sobrescriben.
- Proyección de visitante sin guion, fuentes ni notas privadas. Sesión de reunión fija release y no cambia al regenerar.
- Reutilizar Hairline y motores existentes con adaptadores declarativos; no introducir código arbitrario, otro backend, Sheet, cron, catálogo o cálculo financiero.
- Pruebas sintéticas y comprobantes independientes para código, CI, frontend, backend, lectura, job, artefacto y registro; un estado listo no prueba el recorrido completo.

## CTR-EMD-WRITE-RECEIPT

- Componentes: SYS-EMD, GAS-EMD, SHEET-EMD.
- Evidencia: Propuesta autorizada CHG-EMD-CONTRATOS-20261102; detalle técnico y evidencia sintética en el sistema privado..
- Entrada/campos: `Sesión vigente, asignación propia, revisión esperada e identificador estable de comando`, `Snapshot inmutable de respuestas y acción de guardado/cierre con versión compatible`.
- Salida: Confirmación verificable del mismo comando persistido o rechazo explícito, Reintento del comando idéntico devuelve su confirmación sin una segunda escritura.

- El servidor conserva autorización por objeto, bloqueo, revisión optimista y cierre terminal.
- La identidad del comando queda vinculada al contenido semántico y a su alcance; no confirmar como equivalente contenido diferente.
- Validar el lote antes de persistir; una confirmación anterior no acredita modificaciones posteriores del cliente.
- Conservar ediciones hechas durante una solicitud pendiente y rechazar confirmaciones tardías de otra sesión o evaluación.
- Compatibilidad de clientes y registros anteriores se define y prueba explícitamente; no reescribir respuestas históricas ni reabrir evaluaciones.

## CTR-EMD-INSTRUMENT-VERSION

- Componentes: SYS-EMD, GAS-EMD, SHEET-EMD, STORE-EMD-DRAFTS.
- Evidencia: Propuesta autorizada CHG-EMD-CONTRATOS-20261102; refina la compatibilidad sin sustituir CTR-EMD-DRAFTS ni CTR-EMD-ESCALA-CAPTURA..
- Entrada/campos: `Identidad estable de campaña y asignación y versión verificable del instrumento`, `Evaluación o borrador con versión conocida, compatible o legado explícito`.
- Salida: Evaluación y copia local ligadas a un instrumento identificable, Incompatibilidad legible que conserva contenido para inspección y recuperación autorizada.

- La versión del formato de matriz es distinta de la versión del instrumento.
- IDs, textos y reglas de captura definen compatibilidad; cambiar presentación no reinterpreta respuestas.
- Un registro legado sin versión no prueba cuál instrumento recibió: reconocerlo solo por una política acotada a la fuente previa comprobada; no afirmar una migración histórica por inferencia.
- Una versión incompatible no se restaura ni envía automáticamente, no se convierte a la actual y no se elimina silenciosamente.
- Conservar autenticación, cifrado, aislamiento por enlace/evaluación/escritor, revisión, cierre y consentimiento de recuperación existentes.
- Conservar los 28 textos e IDs, escala de captura aprobada e históricos; metodología, ponderaciones y resultados requieren definición separada.

## CTR-EMD-RUNTIME-MODE

- Componentes: SYS-EMD, GAS-EMD.
- Evidencia: Propuesta autorizada CHG-EMD-CONTRATOS-20261102; conserva CTR-EMD-GITHUB-EMBED. La conciliación posterior CHG-EMD-RECONCILIACION-20261204 registra rutas y scopes observados fuera del alcance de aquella propuesta, sin acreditar activación ni cambiar sus límites..
- Entrada/campos: `Artefacto con modo demo u operativo declarado y build/contrato identificables`, `Transporte autorizado y handshake vigente cuando corresponda`.
- Salida: Demo identificada y aislada o operación mediante backend vigente, Indisponibilidad explícita cuando un artefacto operativo carece de transporte.

- No deducir el modo deseado únicamente de la existencia de transporte.
- Un fallo inicial o posterior del modo operativo no activa datos de muestra.
- La versión declarada por fuente no acredita el backend desplegado: comparar ambos y registrar evidencia.
- No ampliar orígenes, permisos, scopes ni endpoints; no enviar identidad o respuestas al wrapper público.
- La demo y pruebas usan datos sintéticos y no producen escrituras o envíos de negocio.

## CTR-EMD-INTERACTION-RECOVERY

- Componentes: SYS-EMD, GAS-EMD, SHEET-EMD, STORE-EMD-DRAFTS.
- Evidencia: Propuesta autorizada CHG-EMD-CONTRATOS-20261102; interacción y comprobaciones de recuperación, sin nuevas reglas de negocio..
- Entrada/campos: `Visibilidad y sesión vigentes, estado confirmado y omisiones del cuestionario`, `Operación administrativa preparada, respaldo y punto de recuperación comprobable`.
- Salida: Actualización de listas y coordinación pausada mientras la vista está oculta y reanudada sin solapamientos, Omisiones asociadas a cada pregunta y resumen navegable, Evidencia de recuperación sobre datos sintéticos y límites explícitos del ensayo.

- Pausar sondeo de lectura no cancela ni oculta un guardado pendiente, ni reinicia estado confirmado.
- Volver a una vista solicita actualización controlada; respuestas tardías no cruzan sesiones o vistas.
- No depender solo del color; mantener preguntas, foco, controles semánticos y anuncios accesibles.
- Un respaldo existente no demuestra restauración; una solicitud aceptada no demuestra entrega.
- La incertidumbre de una integración se concilia antes de repetir efectos; preservar identificadores y deduplicación existentes.
- Ensayos usan dobles o copias aisladas; no crean correos, respuestas, accesos ni movimientos de prueba en producción.
- Pruebas automáticas no acreditan comprensión de personas ni uso en dispositivo físico.

## CTR-EMD-CONTINUOUS-DASHBOARD

- Componentes: SYS-EMD, GAS-EMD, SHEET-EMD.
- Evidencia: Propuesta autorizada CHG-EMD-MEJORA-CONTINUA-20261103; diseño y pruebas detalladas en repositorio privado..
- Entrada/campos: `Sesión reviewer vigente, campaña solicitada y capacidades autorizadas por el servidor`, `Registros confirmados de cobertura, estado de captura, acciones y configuración metodológica`.
- Salida: Dashboard operativo con denominadores, campaña y fecha de actualización explícitos, Estado de política/metodología separado de resultados; sin puntuaciones cuando no existe política activada.

- La lectura operativa de reviewer no concede facultades de administración o lectura de resultados.
- El participante solo accede a sus evaluaciones y acciones; no al tablero global ni a información ajena.
- Leer no crea campañas, hojas, acciones, métodos, respaldos ni automatizaciones y no altera estados.
- Ningún indicador de avance equivale a resultado360, entrega de invitación, anonimato o mejora causal comprobada.
- Conservar actualización controlada por visibilidad, aislamiento de sesión/campaña y errores accesibles.
- No duplicar rondas, triggers o cron; continuidad del producto no implica una nueva automatización programada.
- DTO operativos acotados y paginados, sin respuestas individuales, tokens, hashes de credenciales o IDs privados; ordenar por ID y vincular cursor a filtros/campaña/revisión. Cambio de revisión invalida la paginación en vez de mezclar cortes.
- La operación distingue configured, checked, unavailable, failed y not_checked con fecha y alcance; configuración presente no acredita lectura, respaldo restaurable o disponibilidad permanente.
- Los eventos históricos ausentes no se reconstruyen desde última actualización ni se convierten en una serie temporal inventada.

## CTR-EMD-CONTINUOUS-ADMIN

- Componentes: SYS-EMD, GAS-EMD, SHEET-EMD, STORE-EMD-DRAFTS, EXT-DRIVE.
- Evidencia: Propuesta autorizada CHG-EMD-MEJORA-CONTINUA-20261103; sin nuevos roles o servicios. La conciliación posterior CHG-EMD-RECONCILIACION-20261204 registra rutas y scopes observados fuera del alcance de aquella propuesta, sin acreditar activación ni cambiar sus límites..
- Entrada/campos: `Sesión reviewer y capacidades explícitas por actor canónico: managePeople y manageCampaigns`, `Comando revisado, revisión esperada, identidad de mutación y contexto de campaña/instrumento`.
- Salida: Persona o campaña confirmada con identidad estable, recibo e historial, o rechazo sin persistencia parcial, Vista previa/impacto y respaldo privado antes de operaciones que lo requieran.

- Las capacidades de escritura se resuelven por actor en servidor, son false por defecto y se revalidan en cada operación; rol reviewer por sí solo no las concede.
- No aceptar capacidades ni identidad administrativa declaradas por el cliente. Revocación, inactividad o cambio de sesión invalidan escrituras y callbacks pendientes.
- Campañas usan draft/open/paused/closed/archived con transiciones explícitas; cerrar una evaluación no cierra la campaña. La activación no se infiere de crear o guardar un borrador.
- Campaña y EVAL_ID son inmutables y conservan su procedencia; nueva campaña no recicla ni reetiqueta respuestas, asignaciones o borradores históricos.
- Personas conservan identificadores canónicos y referencias; no inventar integrantes, fusionar identidades por semejanza, borrar historia o emitir accesos automáticamente.
- Mantener autorización por objeto, bloqueo, revisión, vínculo mutación/contenido y compatibilidad del instrumento en cada escritura.
- Respaldo e historial permanecen privados; nuevas columnas o tablas son aditivas y no se crean durante consultas. Validar antes de escribir y documentar recuperación.
- Conservar permisos de archivos, scopes, endpoints y contratos de invitación: esta ampliación no autoriza correos ni nuevas credenciales.
- Campañas legadas se descubren como no gestionadas, sin crear registros o fechas al leer. Su adopción y estado requieren una operación explícita.
- Campaña paused/closed/archived bloquea nuevas mutaciones de respuesta, pero permite recuperar el recibo exacto ya confirmado mientras el permiso siga vigente.
- Cerrar una campaña requiere vista previa, incidencias y confirmación: fijar/verificar manifiesto privado del corte antes de confirmar closed. Pendientes aceptados explícitamente permanecen identificados y no se rellenan.
- Cruces explícitos usan planHash y revisión de campaña; aplicar valida de nuevo, respalda y confirma sólo tras readback. Una operación multihoja parcial conserva plan/recibo y se reanuda por ID, sin afirmar atomicidad ni restaurar encima de trabajo posterior.
- Alta de persona, asignación, acceso e invitación son operaciones distintas; alta permite persona sin cruces. Corrección de identidad o nombre existente requiere impacto explícito, sin reescribir etiquetas históricas.
- Identidades QA no acceden a entidades reales mediante estos RPC; se rechazan o se usa un almacén QA completamente aislado.

## CTR-EMD-IMPROVEMENT-ACTIONS

- Componentes: SYS-EMD, GAS-EMD, SHEET-EMD.
- Evidencia: Propuesta autorizada CHG-EMD-MEJORA-CONTINUA-20261103; acciones de mejora persistentes, sin inferencias automáticas de desempeño..
- Entrada/campos: `Sesión vigente y acceso al objeto; manageActions para gestión de acciones`, `Acción vinculada a persona/campaña, responsable, objetivo y seguimiento aportados explícitamente`, `Revisión esperada e identificador de mutación ligado al comando`.
- Salida: Acción confirmada con estado, revisión e historial de seguimiento, o conflicto explícito, Vista individual limitada a acciones propias y vista de coordinación conforme a sus capacidades.

- No generar diagnósticos, compromisos, responsables o conclusiones causales a partir de una correlación no validada.
- El participante no edita ni consulta acciones ajenas; las operaciones propias permitidas deben estar definidas y comprobarse en servidor.
- Una acción y sus eventos persisten en el almacén privado con IDs estables; recargar la pantalla no crea duplicados ni pierde seguimiento.
- El estado de cumplimiento exige una mutación válida y una confirmación del servidor; el color, la fecha prevista o un envío pendiente no acreditan cumplimiento.
- Separar corrección del dato, cambio de estado y evidencia de ejecución; mantener historial sin sobrescritura ciega.
- No enviar avisos, correos o crear automatizaciones como efecto secundario de leer o registrar una acción.
- La fuente canónica es un log privado append-only de eventos con postestado completo y recibo; la última revisión proyecta el estado, sin simular una transacción entre estado e historia separados.
- Estados open, in_progress, blocked, ready_for_review, done y cancelled. El participante sólo reporta avance/evidencia, bloqueo o envío a revisión; no crea, reasigna, cierra, cancela ni cambia objetivo/plazo/campaña.
- Cerrar o reabrir corresponde a coordinación autorizada con revisión y motivo/evidencia. overdue se deriva del plazo/estado y no es otro estado persistido.
- Evidencia inicial admite texto y enlaces HTTPS revisables; no crear un servicio de uploads ni copiar respuestas o inferir identidad del evaluador en la referencia de origen.

## CTR-EMD-VERSIONED-RESULTS-POLICY

- Componentes: SYS-EMD, GAS-EMD, SHEET-EMD.
- Evidencia: Propuesta autorizada CHG-EMD-MEJORA-CONTINUA-20261103. No se ha aportado una regla oficial; se prepara configuración y motor, no se activa metodología por inferencia..
- Entrada/campos: `Sesión reviewer con manageMethod, activateMethod o viewResults según la operación; capacidades false por defecto`, `Política versionada ligada al instrumento/campaña, con audiencia, umbral y universo/corte explícitos`, `Datos elegibles confirmados bajo la versión de política activada`.
- Salida: Política borrador revisable; activación explícita separada y versión inmutable, Solo bajo política activa y acceso permitido: histograma1–5 y porcentajes sobre respuestas numéricas elegibles por ítem; NA/ausentes y evaluadores independientes diferenciados, con denominadores verificables., Estado no disponible cuando falta método, compatibilidad, suficiencia o autorización.

- La configuración inicial es un borrador vacío. Guardar un borrador no lo activa y no produce resultados reales.
- distribution_v1 es el único motor inicial: histogramas por ítem; no inventa ponderaciones, promedio global, ranking, percentiles, brechas ni objetivos.
- La política debe declarar audiencia, umbral de confidencialidad, tratamiento de NA/ausencias, universo y corte antes de activar; no sustituirlos por valores implícitos.
- manageMethod no concede activateMethod ni viewResults; cada operación valida la capacidad y la versión exactas en servidor.
- Una versión activada se conserva inmutable; los cambios crean una versión nueva y no reinterpretan silenciosamente resultados históricos.
- El resultado queda ligado a campaña, instrumento, método, corte y universo; no mezclar campañas o versiones incompatibles.
- Aplicar permisos y supresión antes de devolver agregados; un filtro o subtotal no puede eludir el umbral ni revelar información individual.
- Mostrar los denominadores y la razón de no disponibilidad sin revelar valores suprimidos. NA y ausencia no equivalen a cero ni a una respuesta1–5.
- No usar resultados sintéticos como resultados humanos ni presentar distribuciones como prueba de causalidad o de mejora efectiva.
- El umbral se mide por evaluadores independientes por celda, no por número de preguntas. Sólo evaluaciones cerradas elegibles en un corte fijo; relaciones, agrupación y tratamiento de autoevaluación se seleccionan explícitamente.
- La agrupación inicial se limita a persona evaluada y grupo de relaciones fijado por política; no filtros arbitrarios ni combinaciones que permitan reconstruir valores suprimidos por resta.
- El informe usa una copia privada de los datos elegibles o un agregado materializado con fuente fijada; no reconstruye un corte histórico consultando datos cambiantes o usando UPDATED como fecha de cierre.
- Sin validación de comparabilidad de instrumento, política y denominadores se muestran fichas/cortes separados, no curvas de mejora ni comparaciones inferidas.

## CTR-GRAFO-VERSIONES

- Componentes: SYS-POTENCIALES, SYS-CONTROL, SYS-INVERSION, EXT-ACTIONS, EXT-GRAFO-APP.
- Evidencia: Archivos estáticos que publica potenciales-yod y su rama de datos grafo-datos. Publicado (potenciales-yod PR 61 y siguientes; yodesarrollo-board PR 69) y comprobado en producción el 12-nov-2026 con la versión aprobada G-20261112-1203..
- Entrada/campos: `grafo/versiones.json: esquema, aprobado, actualizado, versiones[id, armado, fecha, estado, huella, piezas, ligas, repos, nota]`, `grafo/datos/<id>.json: esquema, id, armado, huella, ppp (por tipo de plan: nombres de resultados y entradas), recetas (audiencias, escenas, datos, objetos, formatos), sin_campo`, `rama grafo-datos · borrador.json: id, fecha, pr, liga, rama, antes, piezas, ligas, titulo, resumen, recomendacion, ia, audiencias, sin_campo`, `rama grafo-datos · estado.json y registro.jsonl: estado observado por pieza, chinches abiertas y bitácora`.
- Salida: Versión aprobada del grafo y su historial, Borrador en revisión, cuando lo hay, Recetas por audiencia y contrato del plan para armar presentaciones, Estado observado de cada pieza del sistema.

- Lo publicado es la versión completa que eligió Dirección (identificadores y pestañas de hojas y plan propuesto), y nunca lleva repositorios privados, clientes externos, hallazgos de seguridad, nombres de personas, folios o nombres de tratos, correos, claves ni identificadores completos de backends /exec
- Nunca refleja sistemas hechos para otros clientes, aunque este atlas publique su descripción saneada: la regla excluir del motor los saca en cada refresco y en el resumen de cada borrador
- El grafo aprobado sólo cambia al fusionar el PR del borrador; un borrador nunca altera lo publicado
- Aprobar es fusionar el PR del borrador. Lo abre la App del grafo (EXT-GRAFO-APP) y basta «Merge pull request»; si faltan sus secretos, lo abre el flujo y GitHub pide antes «Approve workflows to run»
- Quien consume lee únicamente el aprobado; el borrador es informativo
- Las recetas no traen cifras ni cálculo: nombran campos guardados del plan y lo ausente se muestra como no definido
- Las claves de IA viven sólo como secretos del flujo; no aparecen en archivos, páginas ni registros
- La rama de datos no se sirve por Pages y escribir en ella no dispara otros flujos

## CTR-PPP2

- Componentes: SYS-PPP2, GAS-PPP2, SHEET-PPP2.
- Evidencia: server/ppp2/PPP2.gs (ppp2-servidor-v1) y ppp2/libro/generar.py (ppp2-libro-v1) en potenciales-yod; docs/ppp2.md..
- Entrada/campos: `GET ppp2-meta sin credencial; ppp2-vivero y ppp2-plan con k = sesión del Portero (board PT).`, `POST text/plain JSON: ppp2-dato, ppp2-producto, ppp2-palanca, ppp2-version, ppp2-responder, ppp2-investigar (con mundo = true, lo que falta), ppp2-hallazgo, ppp2-candado, ppp2-reparto, ppp2-estres, ppp2-ronda, ppp2-consejo y ppp2-sembrar, con request_id y la revisión vista.`.
- Salida: Resumen clave → valor del libro, tablas del plan, rondas, consejo y la serie mensual del dinero de las tres versiones; lo de quién abre (permisos, liga al libro) y del momento (latido, ronda en curso, clave de la API) se calcula en cada llamada., Cada escritura devuelve la revisión nueva, el resumen recalculado por el libro y, si sobra tiempo, el plan ya leído; deja renglón en la Bitácora. Si la API de IA falla, sólo sus códigos HTTP..

- Ninguna fórmula financiera fuera del libro; el servidor sólo escribe celdas permitidas y lee lo calculado.
- Sólo admin vuelve vigente una versión; admin y editor capturan; quien tiene PT lee.
- Una revisión vieja no sobrescribe; el mismo request_id no escribe dos veces.
- El PPP actual, sus motores y el Portero no cambian; el respaldo del Portero no se guarda como destino.
- La página no lleva datos de planes ni identificadores de libros.
- Lo ya leído de un libro sólo se sirve con la llave de su última modificación y del sello de la bitácora; nunca se guarda lo de quién abre.
- El consejo se escribe sólo con siete votos válidos sobre la misma huella y evidencia; la clave de la API vive sólo en el servidor.

## CTR-JEV-CONSULTAS

- Componentes: SYS-YOD-OS, SYS-DESPACHO, GAS-PORTERO, EXT-DRIVE, SHEET-PORTERO, SHEET-PPP-MODELOS.
- Evidencia: Prueba inicial local del asistente de conocimiento. Adaptadores con IDs físicos y ACL privados pendientes de instalación.
- Entrada/campos: `Actor autenticado y flujo permitido: comparación PPP o uso de suelo de Gastón Madrid`, `Hojas de cálculo acotadas o documentos Drive autorizados; revisión y timestamp de cada fragmento`, `Pregunta, contexto y alternativas preparadas por el host`.
- Salida: Evidencia recuperada con enlace, revisión, fecha y huella de contenido, Elección de Jev sólo si confianza y respaldo alcanzan 0.92; bajo el umbral se devuelve revisión sin selección, Dato faltante, falta de permiso o fuente caducada, diferenciados de una respuesta.

- El catálogo lógico de veinte fuentes Sheets y EXT-DRIVE no acredita mapping físico, ACL ni instalación; el piloto sólo habilita los dos flujos registrados.
- Leer fuentes de nuevo por consulta, limitar la frescura a cinco minutos y revalidar permisos, contenido y revisión antes y después de llamar a Jev.
- Enviar a Jev sólo filas/texto pertinente de fuentes autorizadas; nunca IDs de acceso, credenciales ni tablas de permisos.
- La comparación de importes/porcentajes respeta las métricas nativas; Jev decide criterios semánticos y no sustituye fórmulas o ranking determinista.
- El uso de suelo sólo se afirma con documento normativo vigente vinculado al predio; un título de escenario PPP no equivale a autorización.
- Confianza y respaldo menores a 0.92 producen needs_review sin candidato seleccionado. No repetir la misma pregunta para forzar confianza.
- Choice confidence resume la concentración de alternativas y no equivale a exactitud empírica; Noul mide apoyo probabilístico del fragmento, no valida por sí solo la cita.
- Pruebas sintéticas y una consulta sintética a Jev no acreditan conexión Google privada ni disponibilidad en otros agentes.
- Reversión: retirar el módulo/política opcional; conservar intactas las fuentes, libros, permisos, historial y operación existentes.

## CTR-DESPACHO-RETRO-PRESENTACION

- Componentes: SYS-YOD-OS, SYS-DESPACHO, SYS-DESPACHO-3D.
- Evidencia: Contrato en docs/retro-office/contrato-integracion.md y fuente local I1–I3: despacho-retro/, os/despacho-section.js y núcleos Live/Workspace compartidos; implementación local, sin publicación ni aceptación productiva..
- Entrada/campos: `lugares, bounds, annex, collisions y allowed canónicos`, `selección actual y perfiles autorizados del transporte vigente`, `estado de sesión y época vigentes del host`, `intención explícita de navegación o apertura de panel`.
- Salida: presentación retro futura con 13 lugares y DOM accesible, delegación de intenciones a adaptadores actuales sin nueva operación de negocio, estado visible de carga, denegación o indisponibilidad sin actividad inventada.

- La entrada retro tiene grafo propio sin Three ni WebGL; Canvas2D y DOM implementados localmente, con pruebas sintéticas y producción por separado.
- El renderer cambia presentación, nunca contratos Portero/Sheets/GAS/agentes, IDs o permisos.
- La distribución y los 13 IDs proceden de office-layout.mjs; computer es una intención adicional y no un lugar nuevo.
- case abre menú del caso; computer abre ppp, library abre activity y decisions abre meeting usando selección autorizada vigente.
- Cambio de actor, caso o época invalida respuestas tardías; desmontaje libera listeners, temporizadores, animación y datos visibles.
- Navegar o recuperar sólo observa; una llegada visual no acredita visita durable, ejecución, escritura ni recibo.
- La versión 3D se conserva como respaldo; no se modifica ni se activa una nueva ruta en este bloque.

## CTR-YOD-MCP

- Componentes: SYS-YOD-MCP, SYS-POTENCIALES, SYS-PPP2, GAS-PPP2, SHEET-PPP2, SYS-YOD-OS.
- Evidencia: potenciales-yod/mcp/README.md y contratos existentes de PPP2/visor.
- Entrada/campos: `MCP tools/resources/prompts; Streamable HTTP sólo visor y catálogo explícitamente publicado.`, `stdio con sesión local de Portero; propuestas de edición ligadas a actor, revisión y contenido.`.
- Salida: Datos con origen, fecha de consulta, versión y naturaleza estimada., Recibos de escritura con request_id; estado incierto no se reenvía automáticamente..

- Sin fórmulas financieras nuevas ni escritura directa a Sheets.
- HTTP no carga sesiones privadas ni ofrece edición.
- Nunca descubre un proyecto privado por tenerlo en el vivero.
- Los permisos los valida el backend, no un rol enviado por el modelo.
- No pruebas de escritura en producción.

## CTR-ARBOL-PPP

- Componentes: SYS-ARBOL-PPP, GAS-PPP2, SHEET-PPP-MAESTRO, SHEET-PPP2, SYS-POTENCIALES, SYS-PPP2.
- Evidencia: yod-portal/docs/arquitectura/propuestas.md (ARBOLPPP); contratos existentes de PPP 2 y del visor (ppp2-visor-v1).
- Entrada/campos: `Definición del árbol: nueve pestañas ARBOL_* con nodos (se decide, se busca, regla del oficio, calculado) cuya llave es el ID del factor del Maestro, opciones, fuentes, componentes, reglas y alertas, flujos y tipos de proyecto, con huella y versión.`, `Plan: valores con estado y fuente (referencia, no sé todavía, decidido, confirmado), componentes del edificio editados (incluidas áreas propias con nombre libre, en una celda con código) y umbrales propios de las nueve pruebas; se guarda como una columna del Maestro con el valor del factor.`.
- Salida: Vista previa rotulada «estimado, no sincronizado»: tarjetas, alertas con ruta y sugerencia, nueve pruebas de riesgo (con la marca «umbral propio» cuando el umbral del plan difiere del libro), comparación A/B con aportes y veredicto, y un paquete ppp2-visor-v1 que avisa cuando el plan se sale de 60 meses., Columna de plan en Borrador en el Maestro, con bitácora en CAMBIOS; el plan completo y la concordancia salen del libro..

- Excepción de Dirección: la cifra instantánea es solo vista previa rotulada, no se guarda como plan completo y se compara con el libro con una prueba de concordancia.
- Las condiciones y fórmulas son datos validados contra una lista cerrada; no se evalúa código escrito en la hoja.
- El editor cambia solo datos (textos, opciones, valores, rangos, referencias, umbrales, componentes); la estructura no se edita desde la pantalla. El umbral de cada una de las nueve pruebas de riesgo es un dato del plan: vale el del libro por omisión y se marca «umbral propio» cuando difiere; el libro y su generador no cambian. Publica solo admin.
- Un dato ausente permanece vacío; nunca se convierte en cero.
- Sin códigos de permiso nuevos, sin entrada nueva de menú y sin datos reales de proyectos, ligas ni llaves en repositorios públicos.

## CTR-EMD-OFFICE-ACCESS

- Componentes: SYS-EMD, GAS-EMD, SHEET-EMD, EXT-GOOGLE-MAIL.
- Evidencia: CHG-EMD-RECONCILIACION-20261204; módulos OfficeAccess y OfficePilot observados en fuente del editor el 4-dic-2026. Verificación de despliegue separada..
- Entrada/campos: `Sesión y autorización vigentes, miembro y ámbito de campaña/instrumento`, `Petición explícita de acceso, recuperación o aviso, según función autorizada`.
- Salida: Acceso ligado al ámbito autorizado, estado de operación o recibo privado disponible, Solicitud de correo mediante MailApp cuando la ruta y sus precondiciones estén habilitadas.

- OfficeAccess y OfficePilot pertenecen a GAS-EMD; no implican un backend, identidad o despliegue nuevo.
- Acceso, evaluación, recuperación e invitación son operaciones distintas; no regenerar ni reiniciar respuestas como prueba de funcionamiento.
- Leer fuente y publicar este atlas no concede scopes ni activa avisos, recuperación, piloto o convocatoria.
- Conservar segregación de identidades y campañas; cualquier comprobación funcional usa datos sintéticos y almacén aislado.
- Un acuse del proveedor no acredita entrega, lectura, respuesta ni aceptación humana.
- La revisión de este contrato no publica los identificadores físicos, enlaces personales, propiedades ni datos del almacén.

## CTR-EMD-ROSTER-MAIL

- Componentes: SYS-EMD, GAS-EMD, SHEET-EMD, EXT-GMAIL, EXT-MICROSOFT-GRAPH, EXT-GOOGLE-MAIL.
- Evidencia: CHG-EMD-RECONCILIACION-20261204; RosterInvitations observado en fuente del editor el 4-dic-2026. Complementa CTR-EMD-INVITES sin reinterpretar envíos históricos..
- Entrada/campos: `Coordinación autorizada, ámbito de campaña/instrumento, directorio y destinatarios revisados`, `Lote, vista previa y autorización específica de envío; selección/configuración de remitente y consentimiento del proveedor por separado`.
- Salida: Vista previa, estado del lote y recibos privados consultables por ámbito, Solicitud al proveedor configurado y acuse o estado incierto; apertura y progreso registrados como hechos separados.

- La fuente contiene Gmail OAuth con gmail.send, MailApp y Microsoft Graph opcional con lectura de identidad y sendMail; presencia de código no acredita ruta activa ni permisos concedidos.
- Manifest declara script.send_mail y script.external_request; estos scopes de Apps Script son distintos de permisos OAuth del proveedor. Este cambio documental no los amplía ni solicita consentimiento.
- Conservar IDs de lote y recibos, ámbito y vínculo al contenido; antes de reintentar un resultado incierto consultar y conciliar el recibo, sin reenviar automáticamente.
- Cambiar remitente, conectar proveedor, habilitar envío y enviar un lote son decisiones distintas. Ninguna se deriva de actualizar el atlas o integrar código.
- No usar envío de correo, emisión de enlaces o escritura sobre respuestas reales como prueba de cierre.
- Solicitud aceptada por proveedor, entrega, apertura, respuesta y aceptación de una persona son evidencias distintas; no sustituir unas por otras.
- Los recibos y secretos permanecen privados; el atlas solo conserva contratos y metadatos técnicos. La cobertura histórica de cada canal debe acreditarse en el expediente privado.

## CTR-EMD-RECONCILIATION-RECEIPT

- Componentes: SYS-EMD, GAS-EMD, SHEET-EMD, STORE-EMD-DRAFTS, EXT-DRIVE, EXT-GMAIL, EXT-GOOGLE-MAIL, EXT-MICROSOFT-GRAPH, SYS-YOD-OS.
- Evidencia: CHG-EMD-RECONCILIACION-20261204; criterio de conciliación entre repositorio, fuente del editor y publicación, con expediente privado..
- Entrada/campos: `Revisión de código y pruebas, lectura de fuente y respaldo privado íntegro`, `Recibo del deployment original con versión, build del frontend y getAccess.release, y comprobación de configuración/almacén sin secretos`.
- Salida: Alcance probado y pendientes explícitos, distinguiendo código integrado, fuente del editor y runtime publicado, Cierre solo para los criterios acreditados; aceptación humana registrada únicamente por quien corresponde.

- No usar HEAD histórico ni propuesta antigua como prueba de correspondencia con módulos añadidos posteriormente.
- La equivalencia del HTML o la respuesta HTTP exitosa no acreditan por sí solas versión backend, propiedades, permisos, almacén o canales de correo.
- Preservar fuente previa, recibos, historia y permisos; rollback de código compatible sin restaurar datos encima de cambios posteriores.
- Un pendiente humano se asigna y resuelve explícitamente; no se inventa aceptación a partir de actividad técnica o respuestas disponibles.
- Recuperación e idempotencia se validan con fixtures sintéticos y readback; un reintento no puede confirmar persistencia que no ocurrió.
- No publicar detalles de incidencias operativas pendientes ni materiales privados en este atlas.

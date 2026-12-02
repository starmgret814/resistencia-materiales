# Workspace académico

## Contador de observaciones · 2 de diciembre de 2026

Por indicación del usuario, la mejora se limita a un distintivo sobre el icono de mensaje existente. Se retiraron la campana y la persistencia remota de avisos de la propuesta inicial. El componente escucha las observaciones pendientes con las reglas privadas existentes y espera la autenticación. El aviso cuenta las notas pendientes cuyos identificadores no están registrados como vistos para esa cuenta y subtema en localStorage; se sincroniza entre pestañas del mismo navegador, sin compartir la lectura entre dispositivos. Al abrir el panel se actualiza su listado y se registran las notas cargadas del filtro activo, solo si la pestaña está visible y la carga terminó correctamente. No se marcan páginas que aún no se cargaron. Resolver sigue siendo independiente. El distintivo muestra hasta 100+; no se incorporan colecciones, índices ni reglas. Cambios locales sin publicar; el usuario solicitó detener las rondas adicionales de pruebas.

## Refinamiento local · 1 de diciembre de 2026

**Alcance autorizado:** segunda iteración de composición, interacción y densidad sobre las funciones existentes. Implementación local; esta jornada no publica la web, reglas de Firebase ni contenidos académicos. Se conservan los permisos aprobados el 30/11: revisión exclusiva de administración y respuestas de colaboradores asignados.

### Decisiones de composición

- La marca, los módulos permitidos, las guías y la cuenta comparten una única franja global. Se elimina la segunda fila de módulos. En móvil las secciones se desplazan dentro de esa franja, sin provocar desplazamiento del documento.
- La barra del documento reúne una ruta navegable compacta, estado de guardado, vistas, revisión y acciones. Desaparecen la fila de breadcrumbs y el bloque grande «Capítulos y temas / Cambiar tema». La ruta abre el selector existente, incluida su búsqueda, filtros, anterior/siguiente y enlace al panel de capítulos, pasando por la protección de cambios sin guardar.
- Las vistas forman un único grupo. En pantallas estrechas se eligen en un selector; comparar y otras acciones secundarias pasan al menú cuando no caben. Guardar y publicar/solicitar revisión conservan su flujo. La comparación también reúne sus controles en una barra; sincronización, ajuste de líneas y actualización están en Opciones de comparación.
- La edición no repite el título de la ruta: Renombrar subtema pasa a Más acciones y el campo aparece solo mientras se usa. La barra inferior de copia local se compacta, mantiene la explicación en el título y conserva sus errores visibles.
- El árbol tiene un solo encabezado, búsqueda y numeración como jerarquía. Se eliminan carpetas/documentos repetidos y separadores por capítulo. Observaciones tiene un único encabezado con pendientes, filtros discretos, autores con avatar y fecha secundaria, estados sin etiquetas saturadas y respuestas dentro del hilo. Resolver y eliminar pasan a los menús. Los mensajes de ayuda se limitan al estado vacío y a la interacción en curso.
- Se ajustan la navegación común, los espacios de encabezados, filas de capítulos, colaboradores y solicitudes, y la entrada a exámenes y guía. Analítica conserva su organización y sus métricas; recibe la franja global común, sin alterar las fuentes ni su lógica.

### Interacción y accesibilidad

Los paneles administrativos se ajustan con separadores de arrastre, captura de puntero y límites, o con flechas de teclado (16 px), Inicio y Fin. Los valores se recuerdan en la preferencia existente por cuenta y rol; no se crea almacenamiento remoto adicional. En pantallas estrechas no se ofrecen separadores: los paneles son superpuestos. El colaborador conserva su escritura sin árbol y observaciones opcionales que no reducen su ancho.

Las herramientas de comentario no reservan una barra sobre el contenido. La selección muestra una acción flotante dentro de los límites de la lectura; ecuaciones, figuras, tablas y encabezados tienen una acción al pasar el cursor o enfocarlos. Se anotan solo elementos de la vista privada, sin cambiar Markdown ni el renderer público. Ctrl + Alt + M permite comentar el elemento enfocado o el fragmento seleccionado; el selector de elementos en la esquina de Lectura ofrece acceso por teclado y táctil. Los controles siguen siendo exclusivos de administración.

Se mantiene el formato de referencia existente (tipo, fragmento, identificador). Localizar conserva la detección de ausencia y ambigüedad, distingue contenedores anidados de coincidencias ajenas y resalta durante cuatro segundos. No se guardan posiciones simuladas. Se decidió no añadir marcadores en el margen sin una correspondencia estable tras editar, ni otro modo de concentración: los paneles contraíbles y Editar/Lectura ya permiten ampliar el documento sin nuevos modos.

Las confirmaciones de borrado siguen siendo diálogos nativos, con errores visibles y foco gestionado. No cambian los permisos, el tratamiento de conflictos, la identidad del autor ni el contenido de las conversaciones. Tampoco se reemplazan las transacciones o el historial de deshacer y la comparación existentes.

### Nombres y límites de datos

Se prioriza el nombre del perfil de usuario o el nombre firmado en el token de la sesión sobre el identificador derivado del correo. Es solo presentación: el correo verificado sigue autorizando operaciones. En la consulta privada de observaciones, un administrador puede recuperar nombres disponibles de los registros de autores usando su propio token y sus permisos existentes. Son como máximo 16 autores por página, con una espera máxima de dos segundos por consulta opcional, en paralelo; fallar en nombres no impide mostrar notas. No hay escrituras de perfiles, nuevas colecciones ni credenciales privilegiadas. Un colaborador no obtiene acceso adicional a perfiles ajenos; si el nombre no está disponible o no es accesible, se conserva la presentación anterior. No se inventan tildes ni apellidos.

El modelo persistido y las reglas de observaciones no cambian. `authorNames` es metadato de respuesta privada; la sesión puede aportar `displayName`, sin usarlo para permisos. Las conversaciones siguen paginadas y sus contadores son parciales mientras quedan páginas. Los anchos no se sincronizan entre dispositivos y no se recuerdan si el navegador bloquea el almacenamiento.

### Verificación de esta iteración

**Resultado local:** compilación y tipos aprobados, sin errores; pruebas existentes de guardado/publicación, navegación, deshacer, permisos, sesiones y guías aprobadas, incluidas la prioridad de nombres y la ausencia de lecturas ajenas para colaboradores. Persisten los avisos previos de versión de Node/adaptador y tamaño de paquetes. Las reglas locales coinciden con el respaldo de la versión publicada; esta comprobación no consultó ni modificó Firebase.

El recorrido de Chromium terminó sin errores con componentes reales, persistencia aislada y Markdown del proyecto, sin escrituras de producción. Se comprobaron ambos roles a 1800, 1440, 1280, 768 y 390 px, paneles abiertos/cerrados y divididos, arrastre y teclado de separadores, preferencias tras recargar, comentario por selección/teclado/menú táctil, referencia ausente, resaltado temporal, hilos, estados, borrado y reintento. También se comprobó el selector en horizontal a 844 × 390 px y los módulos de colaboradores, solicitudes y exámenes a 1440 y 390 px, con datos de prueba vacíos en sus listas.

Se revisaron las capturas de escritorio y móvil, comparación, vista dividida y menús. La revisión detectó fechas y acciones demasiado pequeñas: se aumentó su tamaño y se repitieron compilación y recorrido. También se verificaron el menú de cuenta sobre la barra del documento y los menús de borrado sin recortes ni desalineación. Las capturas y mediciones se guardan en `.tmp/workspace-validation/`.

La fixture sustituye Monaco remoto y el transporte de autenticación, y excluye los scripts de cuenta del encabezado. No acredita una sesión real ni el CDN de Monaco. La comprobación de Analítica se limita a navegación y compilación; no se vuelven a consultar métricas externas ni se simula consumo en producción. Pendiente el recorrido del usuario con cuentas reales. La publicación de esta iteración está expresamente excluida.

---

## Antecedentes: entrega del 30 de noviembre de 2026

Las secciones siguientes describen la primera iteración. El refinamiento anterior sustituye sus decisiones de composición; los permisos y el modelo persistido se conservan.

**Entrega anterior, 30/11/2026:** se publicaron y verificaron las reglas privadas de observaciones, incluida la eliminación de mensajes propios, la moderación administrativa y la restricción de crear/resolver/reabrir a administradores. La publicación activa coincide con `firestore.rules`. Hay respaldos anteriores en `.tmp/workspace-validation/firebase-rules/remote.rules`, `before-message-deletion.rules` y `before-review-permissions.rules`. La compilación, las pruebas de permisos en emulador y el recorrido visual aislado de ambos roles terminaron correctamente. El borrado se verificó con clics de ratón y confirmación centrada sobre un historial largo, incluidos el fallo y reintento. Queda pendiente el recorrido con sesiones reales. No se desplegó la web ni se publicaron contenidos académicos.

## Alcance y decisiones

Solicitud autorizada: rediseñar el workspace privado siguiendo la composición de la referencia. El proyecto real utiliza Astro 4 y React 18, sin Next.js instalado; no existe `node_modules/next/dist/docs/`. No se sustituyó el framework ni se añadieron dependencias. Se conservan las variables de color, el tema claro administrativo y la tipografía serif del material académico; las herramientas usan sans serif. Los estilos nuevos se limitan a selectores del workspace y sus componentes.

La navegación común pasa por Contenido, Exámenes, Colaboradores, Solicitudes y Analítica. Los cuatro últimos conservan su acceso exclusivo de administración; un editor ve Contenido, su guía, el sitio público y su cuenta. La guía administrativa sigue siendo privada. El enlace de retorno a Solicitudes se conserva cuando se revisa desde esa bandeja. El editor muestra una ruta jerárquica y mantiene el selector con búsqueda y las flechas. El selector se identifica como «Capítulos y temas», tiene borde permanente y un área de clic mayor.

El árbol permite abrir cualquier subtema permitido usando la misma protección de texto sin guardar que el selector existente. El administrador inicia en Lectura con paneles de curso y observaciones en escritorio amplio; sus preferencias se guardan por cuenta y rol en este navegador, con tolerancia al almacenamiento bloqueado. La versión de preferencias v2 evita heredar los paneles invasivos anteriores. El colaborador no tiene árbol lateral: inicia en Vista dividida en escritorio y Editar en pantallas estrechas. Sus notas empiezan cerradas y se abren como panel superpuesto sin quitar anchura al documento. El selector superior conserva el acceso a los capítulos asignados. En pantallas amplias ocupan 256 y 336 px; los anchos son acotados para proteger la lectura. En pantallas menores pasan a paneles superpuestos. Se optó por no añadir tiradores de redimensión: contraer y adaptar el panel evita producir columnas de lectura demasiado estrechas. Vista dividida contrae los dos paneles.

Se conservaron las acciones principales de guardar, solicitar revisión, comparar y publicar. Importar, exportar y ayuda permanecen en el menú del documento. Ordenar/archivar capítulos y ordenar/eliminar subtemas se agrupan en un menú compartido con cierre exterior y Escape; renombrar y abrir quedan visibles. Los módulos de gestión mantienen su organización específica: listas y permisos en Colaboradores, solicitudes en su bandeja, autoría de exámenes en su editor, y métricas en Analítica. Comparten navegación, tipografía, encabezados más compactos y superficies sin sombras pronunciadas. La guía conserva su índice y su lectura documental.

## Revisión existente reutilizada

Antes del cambio se revisaron `components/content-review.tsx`, los módulos `lib/content-review*`, `lib/content-publication.ts`, `src/pages/api/content-review.ts`, solicitudes, sesiones, middleware y reglas Firestore.

Ese sistema ya ofrece comparación publicada/propuesta en código o lectura, sincronización de desplazamiento, revisión administrativa y aprobación con una revisión SHA-256 y una transacción. Detecta cambios simultáneos del borrador o de su publicación. También existen publicación directa, conservación de la copia publicada al guardar borradores, respaldo local e historial de deshacer. La comparación abre ahora mostrando las páginas publicada y propuesta; se quitó «Leer propuesta» porque duplicaba Lectura. Las salidas «Editar contenido» y «Lectura y notas» eligen el modo de destino y conservan el modelo abierto. Se conservan esos componentes y funciones; las observaciones no crean una segunda implementación de aprobación.

No existía una conversación académica persistente con notas, respuestas y estados. Se añadió como parte complementaria de ese flujo. Resolver observaciones no cambia el estado del borrador, no envía solicitudes y no publica. Se decidió no convertir las notas pendientes en un bloqueo de publicación, pues eso introduciría una regla de aprobación nueva.

## Modelo privado, API y permisos

Las conversaciones viven en `contentReviews/{chapter}/sections/{slug}/observations/{id}`. Cada documento contiene texto original, autor, fecha, referencia opcional, estado y eventos. Las respuestas eliminadas se sustituyen por un evento de eliminación, sin conservar su texto; las demás intervenciones mantienen su orden. Las notas nunca se guardan dentro de `drafts`, cuya lectura pública ya existía, ni dentro del Markdown o su exportación.

`/api/review-observations` admite GET, POST, PATCH y DELETE. El middleware verifica el token Firebase y los permisos actuales, y la API vuelve a comprobar acceso al capítulo y pertenencia al catálogo activo. Las mutaciones comprueban el origen. El servidor atribuye las intervenciones a la sesión, no a una identidad enviada por el cliente. Usa REST con el token del usuario; no necesita credenciales de administrador ni evita las reglas Firestore. Las respuestas son `private, no-store`.

Las reglas privadas permiten consultar a administradores y editores asignados al capítulo. Solo los administradores pueden crear observaciones, resolverlas y reabrirlas; los editores asignados pueden responder. La UI, la API y las reglas aplican estas restricciones. Se prohíben lecturas anónimas, suplantación y reescritura del original o historial. Las respuestas y cambios de estado agregan un evento válido. La eliminación de una respuesta requiere ser su autor o administrador: quita exactamente ese mensaje y agrega un evento con autor, fecha y referencia; las demás intervenciones no cambian. Una observación completa puede eliminarse por su autor o un administrador, incluidas todas sus respuestas. Se pide confirmación en un diálogo nativo centrado, visible incluso con un historial largo; no hay deshacer. El diálogo coloca inicialmente el foco en Cancelar, conserva el foco dentro de la ventana y lo devuelve al control de origen al cerrar. Los errores de la operación se muestran dentro del diálogo, para que no queden detrás de él. El menú de observación usa icono y texto reales en una sola fila. Las reglas también validan estos límites ante escrituras directas. La API usa la precondición `currentDocument.updateTime` al responder, resolver y eliminar para impedir pérdida de intervenciones simultáneas; en un conflicto conserva el texto local y pide actualizar.

Las reglas privadas ya se publicaron. La aplicación debe desplegarse por separado para llevar los cambios de interfaz y API a producción. Con reglas incompatibles, la operación falla de forma visible; no se utiliza almacenamiento público alternativo.

## Referencias y límites

- Se pueden guardar notas generales, seleccionar texto en Lectura o elegir ecuaciones, figuras, tablas y encabezados en «Comentar elemento». Se usa el DOM del renderer existente, sin modificar la fuente académica. El vínculo conserva tipo, fragmento y el identificador existente cuando lo hay.
- Localizar abre Lectura y resalta un elemento coincidente. Un elemento editado o una coincidencia ambigua muestran un aviso. No hay reajuste automático de posiciones después de cambios de texto, ni selección dentro del código Monaco para crear notas. El fragmento original siempre se conserva.
- Las conversaciones se actualizan al entrar o pulsar Actualizar; no hay polling ni listeners permanentes. Son 100 notas por página, con carga adicional y contadores identificados como parciales mientras quedan páginas. No se agregan índices compuestos ni contadores globales de Firestore.
- Cada texto admite 5000 caracteres; referencia de 1000; 200 eventos por conversación. Al alcanzar el límite se continúa en otra nota. No se implementó edición de mensajes. Su eliminación autorizada borra el texto y requiere confirmación; eliminar la observación elimina su conversación completa.
- Si falla el guardado, la nota o respuesta sigue en pantalla para reintentar. El respaldo local del contenido no incluye notas sin guardar; recargar o salir puede perderlas.
- Los nombres con formato `nombre.apellido.l` de los dominios exactos `uni.pe` y `uni.edu.pe` se presentan como «Nombre Apellido L.»; no se infieren nombres para otros formatos ni se inventan tildes. La identidad y los permisos siguen basados en el correo verificado. Los campos marcan su borde al recibir foco; los buscadores compuestos solo marcan el contenedor.
- Las preferencias de paneles no se sincronizan entre dispositivos. El workspace conserva su tema claro; las páginas públicas mantienen sus temas existentes.

## Verificación y publicación

Las comprobaciones se registran por separado:

- **Desarrollo:** navegación, paneles, observaciones, permisos, estilos compartidos y guías implementados localmente.
- **Compilación:** `astro check` sin errores y `astro build` completado. Persisten avisos del proyecto sobre el adaptador y el Node local 24 frente al 22 declarado; no se cambió la configuración de publicación como parte del rediseño.
- **Pruebas de lógica:** API y modelo de notas con almacenamiento aislado; autoría, validación de referencias, autorización, límites, respuestas, estados y precondiciones de concurrencia. Pruebas existentes de guardado, publicación, navegación, historial, capítulos, guías y autenticación.
- **Permisos reales en emulador:** lectura anónima y ajena rechazada; acceso asignado permitido; autoría falsa, cambios del original, truncamiento arbitrario del historial y eliminación de mensajes ajenos por editores rechazados; eliminación propia y moderación administrativa permitidas; respuesta, resolución y reapertura permitidas. Sin modificaciones de producción.
- **Verificación visual:** Chromium con persistencia aislada, componentes reales y Markdown del curso en 1800, 1440, 1280, 768 y 390 px. Notas, respuestas, filtros, resolución/reapertura, selección contextual, localización, retención tras fallo, preferencias de paneles, eliminación de notas y respuestas, arranque por rol, comparación antes/después y borde de foco. Se añadieron clics de ratón reales en la papelera y en los botones del diálogo con 19 intervenciones, comprobación de que la confirmación queda dentro de la pantalla y prueba del error de borrado y reintento. Se verifica que los colaboradores no tengan controles para crear observaciones ni resolverlas. La escritura del colaborador conserva su anchura al abrir Notas. Las capturas y mediciones se guardan en `.tmp/workspace-validation/`. Se inspeccionaron las capturas de escritorio y móvil. La fixture sustituye el editor remoto Monaco y excluye los scripts de cuenta del encabezado: no acredita una sesión real ni una carga de Monaco desde CDN.
- **Pendiente:** recorrido manual con cuentas reales y despliegue de la aplicación. La verificación visual se concentra en el editor y el encabezado común; no se acredita una revisión visual exhaustiva de cada módulo administrativo con sus datos reales.
- **Publicación:** reglas privadas actualizadas y verificadas en Firebase; no se realizó push, despliegue de la web ni publicación de contenidos académicos.

Comandos: `npm run build`, `npm run test:workspace-review`, `npm run test:workspace-browser`, `npm run test:rules`. La prueba de navegador requiere la compilación previa y Chromium local. El emulador requiere Java. Las guías de administración y colaboradores contienen instrucciones por audiencia y novedades diferenciadas de las funciones ya existentes.

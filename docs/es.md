# Asustor NAS

Supervise su NAS Asustor desde Gladys: uso de CPU y memoria, carga del sistema, tiempo de actividad, temperaturas, ventiladores y ocupación de cada volumen de datos. La integración lee el NAS **en su red local** por SNMP v2c: sin nube, sin cuenta.

## Preparar el NAS

1. En ADM, abra **Servicios** → **SNMP**.
2. Active **SNMP v1/v2** y anote la **comunidad** (`public` por defecto; es mejor elegir la suya).
3. Aplique. El NAS responde ahora en el puerto UDP 161.

## Instalación

1. En Gladys, abra **Integraciones** y luego la tienda de integraciones externas.
2. Busque **Asustor NAS** y haga clic en **Instalar**.
3. Espere a que el contenedor arranque: la integración aparece en la lista.

## Configuración

Abra la pestaña **Configuración** de la integración:

- **Dirección del NAS**: la dirección IP (o el nombre de host) del NAS, por ejemplo `192.168.1.20`. Se recomienda una IP fija (reserva DHCP).
- **Puerto SNMP**: `161`, salvo que lo haya cambiado en ADM.
- **Comunidad SNMP**: la comunidad definida en ADM.
- **Intervalo de actualización**: frecuencia de lectura del NAS, un minuto como mínimo.

Guarde y haga clic en **Probar la conexión**: el mensaje muestra el nombre del NAS, el uso de CPU y memoria y el número de volúmenes.

## Uso

Abra la pestaña **Descubrimiento** y añada el NAS. Incluye estos sensores:

- uso de CPU y de memoria (%), carga media en un minuto, tiempo de actividad (días);
- las temperaturas y la velocidad de los ventiladores (RPM) que publica el NAS, cuando el modelo las expone;
- para cada volumen de datos (`/volume1`, `/volume2`...): espacio usado (%) y espacio libre (GB).

Úselos en sus paneles y escenas, por ejemplo una notificación cuando un volumen supera el 90 %. El NAS se identifica por su dirección MAC: cambiar su nombre o su IP conserva su historial.

Un volumen, sensor o ventilador añadido más tarde aparece tras un nuevo escaneo desde la pestaña **Descubrimiento**.

## Límites

Los discos (salud SMART, temperatura) y las acciones (reinicio, apagado) no están disponibles por SNMP: no forman parte de esta primera versión.

## Ayuda

¿Una pregunta o un problema? Pregunte en el [foro de la comunidad de Gladys](https://community.gladysassistant.com) o abra una issue en el [repositorio de GitHub](https://github.com/prohand/gladys-asustor-nas/issues).

# Asustor NAS

Überwachen Sie Ihr Asustor-NAS in Gladys: CPU- und Speicherauslastung, Systemlast, Betriebszeit, Temperaturen, Lüfter und die Belegung jedes Datenvolumes. Die Integration liest das NAS **in Ihrem lokalen Netzwerk** per SNMP v2c: keine Cloud, kein Konto.

## Das NAS vorbereiten

1. Öffnen Sie in ADM **Dienste** → **SNMP**.
2. Aktivieren Sie **SNMP v1/v2** und notieren Sie die **Community** (standardmäßig `public`; besser eine eigene wählen).
3. Übernehmen. Das NAS antwortet nun auf UDP-Port 161.

## Installation

1. Öffnen Sie in Gladys **Integrationen** und dann den Store der externen Integrationen.
2. Suchen Sie **Asustor NAS** und klicken Sie auf **Installieren**.
3. Warten Sie, bis der Container gestartet ist: Die Integration erscheint in der Liste.

## Konfiguration

Öffnen Sie den Reiter **Konfiguration** der Integration:

- **Adresse des NAS**: die IP-Adresse (oder der Hostname) des NAS, z. B. `192.168.1.20`. Eine feste IP-Adresse (DHCP-Reservierung) wird empfohlen.
- **SNMP-Port**: `161`, sofern Sie ihn in ADM nicht geändert haben.
- **SNMP-Community**: die in ADM festgelegte Community.
- **Aktualisierungsintervall**: wie oft das NAS gelesen wird, mindestens eine Minute.

Speichern Sie und klicken Sie auf **Verbindung testen**: Die Meldung zeigt den Namen des NAS, seine CPU- und Speicherauslastung und die Anzahl der Volumes.

## Verwendung

Öffnen Sie den Reiter **Erkennung** und fügen Sie das NAS hinzu. Es bringt diese Sensoren mit:

- CPU- und Speicherauslastung (%), Systemlast über eine Minute, Betriebszeit (Tage);
- die Temperaturen und Lüfterdrehzahlen (U/min), die das NAS meldet, sofern das Modell sie bereitstellt;
- für jedes Datenvolume (`/volume1`, `/volume2`...): belegter Speicher (%) und freier Speicher (GB).

Nutzen Sie sie in Dashboards und Szenen, z. B. für eine Benachrichtigung, wenn ein Volume 90 % überschreitet. Das NAS wird über seine MAC-Adresse erkannt: Ein neuer Name oder eine neue IP-Adresse behält den Verlauf bei.

Ein später hinzugefügtes Volume, ein Sensor oder ein Lüfter erscheint nach einem neuen Scan im Reiter **Erkennung**.

## Grenzen

Die Festplatten (SMART-Status, Temperatur) und Aktionen (Neustart, Herunterfahren) sind per SNMP nicht verfügbar: Sie sind nicht Teil dieser ersten Version.

## Hilfe

Eine Frage oder ein Problem? Fragen Sie im [Gladys-Community-Forum](https://community.gladysassistant.com) oder eröffnen Sie ein Issue im [GitHub-Repository](https://github.com/prohand/gladys-asustor-nas/issues).

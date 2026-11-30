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
- **Volume-Warnschwelle** (standardmäßig 90 %) und **Temperatur-Warnschwelle** (standardmäßig 70 °C): die Grenzwerte der Szenen-Auslöser „Volume fast voll“ und „Hohe Temperatur“.

Speichern Sie und klicken Sie auf **Verbindung testen**: Die Meldung zeigt den Namen des NAS, seine CPU- und Speicherauslastung und die Anzahl der Volumes.

## Verwendung

Öffnen Sie den Reiter **Erkennung** und fügen Sie das NAS hinzu. Es bringt diese Sensoren mit:

- CPU- und Speicherauslastung (%), Systemlast über eine Minute, Betriebszeit (Tage);
- die Temperaturen und Lüfterdrehzahlen (U/min), die das NAS meldet, sofern das Modell sie bereitstellt;
- für jedes Datenvolume (`/volume1`, `/volume2`...): belegter Speicher (%) und freier Speicher (GB).

Nutzen Sie sie in Dashboards und Szenen, z. B. für eine Benachrichtigung, wenn ein Volume 90 % überschreitet. Das NAS wird über seine MAC-Adresse erkannt: Ein neuer Name oder eine neue IP-Adresse behält den Verlauf bei.

Ein später hinzugefügtes Volume, ein Sensor oder ein Lüfter erscheint nach einem neuen Scan im Reiter **Erkennung**.

## Szenen und Dashboards

### Szenen-Auslöser

Wählen Sie in einer Szene **Asustor NAS** als Auslöser und dann eines dieser Ereignisse. Jeder Auslöser lässt sich auf ein NAS beschränken (Feld **NAS**, leer = jedes NAS) und übergibt der Szene den Namen des NAS (`name`) sowie die aufgeführten Variablen.

| Auslöser              | Wann                                                                                             | Variablen                                      |
| --------------------- | ------------------------------------------------------------------------------------------------ | ---------------------------------------------- |
| **NAS offline**       | Das NAS antwortet nicht mehr per SNMP (einmal, bis es wieder antwortet).                         | `error`                                        |
| **NAS wieder online** | Das NAS antwortet nach einem Ausfall wieder.                                                     | `offline_minutes`                              |
| **NAS neu gestartet** | Die Laufzeit des NAS hat wieder bei null begonnen.                                               | `uptime_minutes`                               |
| **Volume fast voll**  | Ein Volume erreicht die Warnschwelle der Konfiguration. Feld **Volumes**: nur bestimmte Volumes. | `volume_name`, `usage`, `free_gb`, `threshold` |
| **Hohe Temperatur**   | Ein Temperatursensor erreicht die Warnschwelle der Konfiguration.                                | `sensor`, `temperature`, `threshold`           |
| **Lüfter gestoppt**   | Ein Lüfter, der lief, fällt auf 0 U/min.                                                         | `fan`                                          |

Die Auslöser reagieren auf eine **Änderung**, die beim regelmäßigen Lesen des NAS erkannt wird (das Gerät muss in Gladys hinzugefügt sein): Das erste Lesen nach einem Start der Integration speichert nur den aktuellen Zustand. Eine Warnung wird erneut scharf geschaltet, sobald der Wert wieder unter seine Schwelle gefallen ist (2 Punkte bei einem Volume, 3 °C bei einer Temperatur): Ein Volume um 90 % löst nicht bei jedem Lesen aus.

### Szenen-Aktionen

- **NAS aktualisieren**: liest das NAS sofort, aktualisiert seine Sensoren und übergibt der Szene `online`, `name`, `cpu_usage`, `memory_usage`, `uptime_days`, `temperature_max` und `volume_usage_max`. Ein nicht erreichbares NAS lässt die Szene nicht scheitern: `online` ist dann `false`, prüfen Sie es in einer Bedingung.
- **Volume lesen**: Wählen Sie ein Volume (`volume1`, `volume2`...); die Aktion übergibt `online`, `found` (das Volume existiert), `usage` (%), `free_gb` und `total_gb`.

Beispiel: jeden Sonntag **Volume lesen** `volume1`, dann die Nachricht „{{usage}} % belegt, {{free_gb}} GB frei“ senden.

### Dashboard-Widget

Fügen Sie das Widget **NAS-Status** einem Dashboard hinzu: der Name des NAS, Anzeigen für CPU und Speicher, die höchste Temperatur, die vollsten Volumes, eine Liste mit dem Status (online oder offline), der Laufzeit, der Last und jedem Volume mit seinem freien Speicher sowie eine Taste **Aktualisieren**, die das NAS sofort liest. Die Farben wechseln zu Orange und dann zu Rot, wenn sich die Werte den Warnschwellen nähern. Das Widget funktioniert schon, bevor das NAS als Gerät hinzugefügt wurde.

## Grenzen

Die Festplatten (SMART-Status, Temperatur) und die Befehle (Neustart, Herunterfahren) sind per SNMP nicht verfügbar: Keine Szenen-Aktion bietet sie an. Die Integration liest ein einziges NAS.

## Hilfe

Eine Frage oder ein Problem? Fragen Sie im [Gladys-Community-Forum](https://community.gladysassistant.com) oder eröffnen Sie ein Issue im [GitHub-Repository](https://github.com/prohand/gladys-asustor-nas/issues).

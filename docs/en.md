# Asustor NAS

Monitor your Asustor NAS from Gladys: CPU and memory usage, load average, uptime, temperatures, fans and the usage of each data volume. The integration reads the NAS **on your local network** over SNMP v2c: no cloud, no account.

## Prepare the NAS

1. In ADM, open **Services** → **SNMP**.
2. Enable **SNMP v1/v2** and note the **community** (`public` by default; choosing your own is better).
3. Apply. The NAS now answers on UDP port 161.

## Installation

1. In Gladys, open **Integrations**, then the external integrations store.
2. Search for **Asustor NAS** and click **Install**.
3. Wait for the container to start: the integration shows up in the list.

## Configuration

Open the **Configuration** tab of the integration:

- **NAS address**: the IP address (or host name) of the NAS, e.g. `192.168.1.20`. A fixed IP address (DHCP reservation) is recommended.
- **SNMP port**: `161` unless you changed it in ADM.
- **SNMP community**: the community set in ADM.
- **Refresh interval**: how often the NAS is read, one minute minimum.

Save, then click **Test the connection**: the message shows the name of the NAS, its CPU and memory usage and its number of volumes.

## Usage

Open the **Discovery** tab and add the NAS. It brings these sensors:

- CPU usage and memory usage (%), load average over one minute, uptime (days);
- the temperatures and the fan speeds (RPM) the NAS reports, when the model exposes them;
- for each data volume (`/volume1`, `/volume2`...): used space (%) and free space (GB).

Use them in your dashboards and scenes, e.g. a notification when a volume goes over 90 % or when the CPU temperature climbs. The NAS is identified by its MAC address: changing its name or IP address keeps its history.

A volume, sensor or fan added later shows up after a new scan from the **Discovery** tab.

## Limits

The disks (SMART health, temperature) and the actions (reboot, shutdown) are not available over SNMP: they are not part of this first version.

## Help

A question or a problem? Ask on the [Gladys community forum](https://community.gladysassistant.com) or open an issue on the [GitHub repository](https://github.com/prohand/gladys-asustor-nas/issues).

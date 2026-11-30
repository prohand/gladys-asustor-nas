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
- **Volume alert threshold** (90 % by default) and **Temperature alert threshold** (70 °C by default): the levels of the "Volume almost full" and "High temperature" scene triggers.

Save, then click **Test the connection**: the message shows the name of the NAS, its CPU and memory usage and its number of volumes.

## Usage

Open the **Discovery** tab and add the NAS. It brings these sensors:

- CPU usage and memory usage (%), load average over one minute, uptime (days);
- the temperatures and the fan speeds (RPM) the NAS reports, when the model exposes them;
- for each data volume (`/volume1`, `/volume2`...): used space (%) and free space (GB).

Use them in your dashboards and scenes, e.g. a notification when a volume goes over 90 % or when the CPU temperature climbs. The NAS is identified by its MAC address: changing its name or IP address keeps its history.

A volume, sensor or fan added later shows up after a new scan from the **Discovery** tab.

## Scenes and dashboards

### Scene triggers

In a scene, choose **Asustor NAS** as the trigger, then one of these events. Every trigger can be limited to one NAS (**NAS** field, empty = any NAS), and gives the scene the name of the NAS (`name`) plus the variables listed here.

| Trigger                | When                                                                                             | Variables                                      |
| ---------------------- | ------------------------------------------------------------------------------------------------ | ---------------------------------------------- |
| **NAS offline**        | The NAS stops answering over SNMP (once, until it answers again).                                | `error`                                        |
| **NAS back online**    | The NAS answers again after being offline.                                                       | `offline_minutes`                              |
| **NAS restarted**      | The uptime of the NAS went back to zero.                                                         | `uptime_minutes`                               |
| **Volume almost full** | A volume reaches the alert threshold of the configuration. **Volumes** field: only some volumes. | `volume_name`, `usage`, `free_gb`, `threshold` |
| **High temperature**   | A temperature sensor reaches the alert threshold of the configuration.                           | `sensor`, `temperature`, `threshold`           |
| **Fan stopped**        | A fan that was spinning drops to 0 RPM.                                                          | `fan`                                          |

The triggers fire on a **change**, seen by the periodic reading of the NAS (the device must be added in Gladys): the first reading after a start of the integration only records the current state. An alert fires again once the value went back below its threshold (2 points for a volume, 3 °C for a temperature), so a volume hovering around 90 % does not fire on every reading.

### Scene actions

- **Refresh the NAS**: reads the NAS now, updates its sensors and gives the scene `online`, `name`, `cpu_usage`, `memory_usage`, `uptime_days`, `temperature_max` and `volume_usage_max`. An unreachable NAS does not fail the scene: `online` is then `false`, test it in a condition.
- **Read a volume**: choose a volume (`volume1`, `volume2`...); the action gives `online`, `found` (the volume exists), `usage` (%), `free_gb` and `total_gb`.

Example: every Sunday, **Read a volume** `volume1`, then send a message "{{usage}} % used, {{free_gb}} GB free".

### Dashboard widget

Add the **NAS status** widget to a dashboard: the name of the NAS, gauges for the CPU and the memory, the hottest temperature, the fullest volumes, a list with the state (online or offline), the uptime, the load and every volume with its free space, and a **Refresh** button that reads the NAS at once. The colors turn orange then red as the values near the alert thresholds. The widget works even before the NAS is added as a device.

## Limits

The disks (SMART health, temperature) and the commands (reboot, shutdown) are not available over SNMP: there is no scene action for them. The integration reads one NAS.

## Help

A question or a problem? Ask on the [Gladys community forum](https://community.gladysassistant.com) or open an issue on the [GitHub repository](https://github.com/prohand/gladys-asustor-nas/issues).

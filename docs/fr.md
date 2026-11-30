# Asustor NAS

Surveillez votre NAS Asustor depuis Gladys : utilisation du CPU et de la mémoire, charge, durée de fonctionnement, températures, ventilateurs et remplissage de chaque volume de données. L'intégration lit le NAS **sur votre réseau local** en SNMP v2c : pas de cloud, pas de compte.

## Préparer le NAS

1. Dans ADM, ouvrez **Services** → **SNMP**.
2. Activez **SNMP v1/v2** et notez la **communauté** (`public` par défaut ; mieux vaut choisir la vôtre).
3. Appliquez. Le NAS répond désormais sur le port UDP 161.

## Installation

1. Dans Gladys, ouvrez **Intégrations**, puis le store des intégrations externes.
2. Cherchez **Asustor NAS** et cliquez sur **Installer**.
3. Attendez que le conteneur démarre : l'intégration apparaît dans la liste.

## Configuration

Ouvrez l'onglet **Configuration** de l'intégration :

- **Adresse du NAS** : l'adresse IP (ou le nom d'hôte) du NAS, par exemple `192.168.1.20`. Une adresse IP fixe (réservation DHCP) est conseillée.
- **Port SNMP** : `161`, sauf si vous l'avez changé dans ADM.
- **Communauté SNMP** : la communauté définie dans ADM.
- **Intervalle de rafraîchissement** : fréquence de lecture du NAS, une minute au minimum.
- **Seuil d'alerte des volumes** (90 % par défaut) et **Seuil d'alerte de température** (70 °C par défaut) : les niveaux des déclencheurs de scène « Volume presque plein » et « Température élevée ».

Enregistrez, puis cliquez sur **Tester la connexion** : le message affiche le nom du NAS, l'utilisation du CPU et de la mémoire et le nombre de volumes.

## Utilisation

Ouvrez l'onglet **Découverte** et ajoutez le NAS. Il apporte ces capteurs :

- utilisation du CPU et de la mémoire (%), charge moyenne sur une minute, durée de fonctionnement (jours) ;
- les températures et la vitesse des ventilateurs (tr/min) que le NAS publie, quand le modèle les expose ;
- pour chaque volume de données (`/volume1`, `/volume2`...) : espace utilisé (%) et espace libre (Go).

Utilisez-les dans vos tableaux de bord et vos scènes, par exemple une notification quand un volume dépasse 90 % ou quand la température du CPU grimpe. Le NAS est identifié par son adresse MAC : changer son nom ou son adresse IP conserve son historique.

Un volume, un capteur ou un ventilateur ajouté plus tard apparaît après un nouveau scan depuis l'onglet **Découverte**.

## Scènes et tableaux de bord

### Déclencheurs de scène

Dans une scène, choisissez **Asustor NAS** comme déclencheur, puis l'un de ces événements. Chaque déclencheur peut se limiter à un NAS (champ **NAS**, vide = n'importe lequel) et transmet à la scène le nom du NAS (`name`) et les variables indiquées.

| Déclencheur                 | Quand                                                                                                    | Variables                                      |
| --------------------------- | -------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| **NAS hors ligne**          | Le NAS ne répond plus en SNMP (une fois, jusqu'à ce qu'il réponde de nouveau).                           | `error`                                        |
| **NAS de nouveau en ligne** | Le NAS répond de nouveau après une coupure.                                                              | `offline_minutes`                              |
| **NAS redémarré**           | La durée de fonctionnement du NAS est repartie de zéro.                                                  | `uptime_minutes`                               |
| **Volume presque plein**    | Un volume atteint le seuil d'alerte de la configuration. Champ **Volumes** : seulement certains volumes. | `volume_name`, `usage`, `free_gb`, `threshold` |
| **Température élevée**      | Un capteur de température atteint le seuil d'alerte de la configuration.                                 | `sensor`, `temperature`, `threshold`           |
| **Ventilateur arrêté**      | Un ventilateur qui tournait tombe à 0 tr/min.                                                            | `fan`                                          |

Les déclencheurs réagissent à un **changement**, vu par la lecture périodique du NAS (l'appareil doit être ajouté dans Gladys) : la première lecture après un démarrage de l'intégration enregistre seulement l'état actuel. Une alerte se réarme quand la valeur est redescendue sous son seuil (2 points pour un volume, 3 °C pour une température) : un volume qui oscille autour de 90 % ne déclenche pas à chaque lecture.

### Actions de scène

- **Rafraîchir le NAS** : lit le NAS tout de suite, met à jour ses capteurs et transmet à la scène `online`, `name`, `cpu_usage`, `memory_usage`, `uptime_days`, `temperature_max` et `volume_usage_max`. Un NAS injoignable ne fait pas échouer la scène : `online` vaut alors `false`, testez-le dans une condition.
- **Lire un volume** : choisissez un volume (`volume1`, `volume2`...) ; l'action transmet `online`, `found` (le volume existe), `usage` (%), `free_gb` et `total_gb`.

Exemple : chaque dimanche, **Lire un volume** `volume1`, puis envoyer le message « {{usage}} % utilisés, {{free_gb}} Go libres ».

### Widget de tableau de bord

Ajoutez le widget **État du NAS** à un tableau de bord : le nom du NAS, des jauges pour le CPU et la mémoire, la température la plus haute, les volumes les plus remplis, une liste avec l'état (en ligne ou hors ligne), la durée de fonctionnement, la charge et chaque volume avec son espace libre, et un bouton **Rafraîchir** qui lit le NAS aussitôt. Les couleurs passent à l'orange puis au rouge quand les valeurs approchent des seuils d'alerte. Le widget fonctionne même avant l'ajout du NAS comme appareil.

## Limites

Les disques (santé SMART, température) et les commandes (redémarrage, arrêt) ne sont pas accessibles en SNMP : aucune action de scène ne les propose. L'intégration lit un seul NAS.

## Aide

Une question ou un problème ? Posez-la sur le [forum de la communauté Gladys](https://community.gladysassistant.com) ou ouvrez une issue sur le [dépôt GitHub](https://github.com/prohand/gladys-asustor-nas/issues).

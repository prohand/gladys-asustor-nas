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

Enregistrez, puis cliquez sur **Tester la connexion** : le message affiche le nom du NAS, l'utilisation du CPU et de la mémoire et le nombre de volumes.

## Utilisation

Ouvrez l'onglet **Découverte** et ajoutez le NAS. Il apporte ces capteurs :

- utilisation du CPU et de la mémoire (%), charge moyenne sur une minute, durée de fonctionnement (jours) ;
- les températures et la vitesse des ventilateurs (tr/min) que le NAS publie, quand le modèle les expose ;
- pour chaque volume de données (`/volume1`, `/volume2`...) : espace utilisé (%) et espace libre (Go).

Utilisez-les dans vos tableaux de bord et vos scènes, par exemple une notification quand un volume dépasse 90 % ou quand la température du CPU grimpe. Le NAS est identifié par son adresse MAC : changer son nom ou son adresse IP conserve son historique.

Un volume, un capteur ou un ventilateur ajouté plus tard apparaît après un nouveau scan depuis l'onglet **Découverte**.

## Limites

Les disques (santé SMART, température) et les actions (redémarrage, arrêt) ne sont pas accessibles en SNMP : ils ne font pas partie de cette première version.

## Aide

Une question ou un problème ? Posez-la sur le [forum de la communauté Gladys](https://community.gladysassistant.com) ou ouvrez une issue sur le [dépôt GitHub](https://github.com/prohand/gladys-asustor-nas/issues).

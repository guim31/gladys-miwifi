# Xiaomi MiWiFi

Suivez votre **routeur Xiaomi** (firmware MiWiFi : séries AX, BE, Redmi et mesh) depuis Gladys
Assistant : qui est à la maison, l'état du routeur et celui de votre connexion Internet. Tout reste sur
votre réseau local : l'intégration parle à l'interface web du routeur, sans le cloud Xiaomi.

Développée sans le matériel : vos retours sont bienvenus, dans
[les issues du projet](https://github.com/guim31/gladys-miwifi/issues). Cette intégration n'est pas
affiliée à Xiaomi.

## Présentation

- **Présence** : chaque appareil choisi (un téléphone, un portable, un NAS câblé) devient un capteur
  de présence, présent tant que le routeur le liste comme connecté, en Wi-Fi, en câble ou via un
  nœud mesh. Son adresse IP et sa connexion (Ethernet, Wi-Fi 2,4 GHz, Wi-Fi 5 GHz, Wi-Fi invité)
  l'accompagnent.
- **Routeur** : charge du processeur, mémoire, temps de fonctionnement, version du firmware, nombre
  d'appareils connectés.
- **Internet** : état de la connexion WAN, adresse IP publique, débits descendant et montant.
- **Scènes** : un appareil arrivé ou parti, le premier arrivé, tout le monde parti, un appareil
  inconnu connecté, Internet coupé et rétabli.
- **Commande, désactivée par défaut** : redémarrer le routeur.
- **Widgets** : l'état du routeur, et les appareils présents.

## Prérequis

- Un routeur Xiaomi ou Redmi avec l'interface web MiWiFi (la page `http://192.168.31.1` par
  défaut), en mode routeur.
- Son mot de passe d'administration.
- Gladys Assistant 5.1 ou plus, sur le même réseau local que le routeur.

## Configuration

Installez l'intégration (Intégrations → Installer depuis GitHub, adresse
`https://github.com/guim31/gladys-miwifi`), puis renseignez :

- **Adresse du routeur** : l'adresse IP locale du routeur, comme dans votre navigateur
  (`192.168.31.1` par défaut).
- **Mot de passe d'administration** : le mot de passe de l'interface web. Gladys le conserve, et
  seul un hachage parvient au routeur.
- **Hachage de connexion** : laissez **Automatique**. Le routeur indique celui qu'il attend ; si un
  modèle récent refuse un mot de passe correct, choisissez **SHA-256 (séries AX et BE)**, et pour un
  ancien **SHA-1 (anciens firmwares)**.
- **Intervalle de rafraîchissement** : la fréquence de lecture du routeur (10, 15, 30 ou
  60 secondes).
- **Délai de départ (minutes)** : un appareil devient absent quand le routeur ne l'a plus listé
  pendant cette durée (5 minutes par défaut) : un téléphone en veille quitte le Wi-Fi quelques
  minutes sans quitter la maison.
- **Autoriser les commandes** : permet à l'action de scène et au bouton du widget de redémarrer le
  routeur. Désactivé par défaut.
- **Langue des noms** : la langue des noms de fonctionnalités et des textes envoyés par
  l'intégration (Gladys ne lui donne pas la vôtre).

Cliquez ensuite sur **Tester la connexion** : le rapport donne le modèle, le firmware, l'état
d'Internet et le nombre d'appareils connectés.

## Appareils

Ouvrez l'onglet **Découverte** de l'intégration et ajoutez les appareils voulus.

### Le routeur

| Fonctionnalité          | Valeurs                                             |
| ----------------------- | --------------------------------------------------- |
| Charge du processeur    | %                                                   |
| Mémoire utilisée        | %                                                   |
| Temps de fonctionnement | heures                                              |
| Version du firmware     | texte                                               |
| Internet connecté       | oui / non (la connexion WAN du routeur)             |
| Adresse IP publique     | texte (l'adresse côté WAN)                          |
| Débit descendant        | Mbit/s, le trafic actuel du WAN                     |
| Débit montant           | Mbit/s                                              |
| Appareils connectés     | nombre d'appareils connectés maintenant (hors mesh) |

### Appareils du réseau (présence)

L'onglet Découverte liste les appareils listés par le routeur depuis le démarrage de l'intégration (gardés une semaine), sous leur
nom dans le routeur. Chacun a trois fonctionnalités : **Présence** (présent / absent), **Adresse
IP** et **Connexion** (Ethernet, Wi-Fi 2,4 GHz, Wi-Fi 5 GHz, Wi-Fi invité). L'adresse et la
connexion gardent leur dernière valeur pendant l'absence. Les nœuds mesh ne sont pas listés.

## Widgets

- **Routeur Xiaomi** : processeur, mémoire, débits, appareils connectés, Internet et adresse
  publique, durée, firmware. Quand les commandes sont autorisées, un bouton **Redémarrer**, avec
  confirmation ; le réglage **Afficher le bouton Redémarrer** le masque.
- **Appareils présents** : les appareils suivis, sous le nom donné dans Gladys, présents d'abord,
  avec leur connexion ou le temps écoulé depuis leur départ. Réglages : **Afficher** tous ou les
  présents seulement, **Afficher la bande de connexion**.

## Déclencheurs de scène

- **Appareil arrivé** : un appareil suivi se reconnecte (un seul appareil au choix). Variables :
  nom, adresse IP, connexion.
- **Appareil parti** : un appareil suivi est absent depuis le délai de départ.
- **Premier arrivé** : un appareil suivi arrive alors qu'aucun n'était présent.
- **Tout le monde est parti** : le dernier appareil suivi présent est parti. Variable : ce dernier.
- **Appareil inconnu connecté** : un appareil jamais vu rejoint le réseau. Variables : adresse MAC,
  adresse IP, nom dans le routeur, connexion.
- **Internet coupé** et **Internet rétabli** (avec la durée de la coupure en minutes).

Aucun événement à la première lecture après un démarrage : l'intégration apprend le réseau tel
qu'il est.

## Actions de scène

- **Redémarrer le routeur Xiaomi** : le réseau est coupé deux à trois minutes. Nécessite
  **Autoriser les commandes**.

## Actions de configuration

- **Tester la connexion** : se reconnecte et lit le routeur. Un échec s'affiche en rouge, avec sa
  raison.

## Exemples de scènes

- _Tout le monde est parti_ → baisser le chauffage et armer l'alarme.
- _Premier arrivé_ → allumer l'entrée si le soleil est couché.
- _Appareil inconnu connecté_ → envoyer un message avec son nom et sa connexion.
- Chaque lundi à 4 h → _Redémarrer le routeur Xiaomi_.

## Utilisation du réseau

Une connexion, puis trois requêtes par lecture (`misystem/status`, `misystem/devicelist`,
`xqnetwork/wan_info`) sur l'interface web locale, en HTTP simple comme votre navigateur. Rien ne
part sur Internet. Le routeur garde la session un moment ; quand elle expire, l'intégration se
reconnecte une fois. Un mot de passe refusé n'est retenté que toutes les cinq minutes.

## Dépannage

- **Mot de passe refusé** : vérifiez-le dans l'interface web du routeur. Un modèle récent (AX, BE)
  qui refuse un mot de passe correct demande **Hachage de connexion** sur **SHA-256**.
- **Le routeur ne répond pas** : vérifiez l'adresse, et que Gladys est sur le même réseau.
- **Pas d'interface web MiWiFi** : l'adresse n'est pas celle d'un routeur Xiaomi en mode routeur
  (en mode point d'accès ou répéteur, il ne liste pas les appareils).
- **Un téléphone paraît absent alors qu'il est là** : augmentez le **Délai de départ (minutes)** ;
  certains téléphones quittent le Wi-Fi en veille.
- Logs détaillés : `LOG_LEVEL=debug` sur le conteneur.

## Limites

- Développée et testée contre un routeur simulé, construit d'après les réponses publiées par le
  projet hass-miwifi, pas sur un vrai routeur.
- La présence est ce que le routeur liste comme connecté : un appareil en veille profonde peut
  disparaître jusqu'à son réveil.
- Les débits sont le trafic actuel du WAN mesuré par le routeur, pas un test de débit.
- Le Wi-Fi invité, la LED et les mises à jour du firmware ne sont pas gérés. Seul le routeur
  principal est lu : les appareils derrière ses nœuds mesh sont vus, les nœuds eux-mêmes ne sont pas
  suivis.

## Retours

Ouvrez une issue sur [GitHub](https://github.com/guim31/gladys-miwifi/issues) avec votre modèle, la
version du firmware et le rapport de **Tester la connexion**.

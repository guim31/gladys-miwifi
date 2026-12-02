# Xiaomi MiWiFi

Verfolge deinen **Xiaomi-Router** (MiWiFi-Firmware: AX-, BE-, Redmi- und Mesh-Serie) in Gladys
Assistant: wer zu Hause ist, den Zustand des Routers und deiner Internetverbindung. Alles bleibt in
deinem lokalen Netzwerk: Die Integration spricht mit der Weboberfläche des Routers, ohne die
Xiaomi-Cloud.

Ohne die Hardware entwickelt: Rückmeldungen sind willkommen, in
[den Issues des Projekts](https://github.com/guim31/gladys-miwifi/issues). Diese Integration ist
nicht mit Xiaomi verbunden.

## Überblick

- **Anwesenheit**: Jedes gewählte Gerät (ein Handy, ein Laptop, ein NAS am Kabel) wird ein
  Anwesenheitssensor, anwesend, solange der Router es als verbunden listet, im WLAN, am Kabel oder
  über einen Mesh-Knoten. Seine IP-Adresse und seine Verbindung (Ethernet, WLAN 2,4 GHz, WLAN 5 GHz,
  Gäste-WLAN) kommen dazu.
- **Router**: CPU-Last, Speicher, Betriebszeit, Firmware-Version, Anzahl verbundener Geräte.
- **Internet**: Zustand der WAN-Verbindung, öffentliche IP-Adresse, Download- und Upload-Rate.
- **Szenen**: ein Gerät angekommen oder gegangen, die erste Person zu Hause, alle weg, ein
  unbekanntes Gerät verbunden, Internet ausgefallen und wiederhergestellt.
- **Befehl, standardmäßig deaktiviert**: den Router neu starten.
- **Widgets**: der Zustand des Routers und die Geräte zu Hause.

## Voraussetzungen

- Ein Xiaomi- oder Redmi-Router mit der MiWiFi-Weboberfläche (standardmäßig die Seite
  `http://192.168.31.1`), im Router-Modus.
- Sein Administrationspasswort.
- Gladys Assistant 5.1 oder neuer, im selben lokalen Netzwerk wie der Router.

## Konfiguration

Installiere die Integration (Integrationen → Von GitHub installieren, Adresse
`https://github.com/guim31/gladys-miwifi`) und fülle dann aus:

- **Router-Adresse**: die lokale IP-Adresse des Routers, wie in deinem Browser (standardmäßig
  `192.168.31.1`).
- **Administrationspasswort**: das Passwort der Weboberfläche. Gladys speichert es, und nur ein Hash
  davon erreicht den Router.
- **Anmelde-Hash**: lass **Automatisch**. Der Router sagt, welchen er erwartet; lehnt ein neues
  Modell ein richtiges Passwort ab, wähle **SHA-256 (AX- und BE-Serie)**, für ein altes **SHA-1
  (ältere Firmware)**.
- **Aktualisierungsintervall**: wie oft der Router gelesen wird (10, 15, 30 oder 60 Sekunden).
- **Abwesenheitsverzögerung (Minuten)**: Ein Gerät gilt als abwesend, wenn der Router es so lange
  nicht mehr gelistet hat (standardmäßig 5 Minuten): Ein schlafendes Handy verlässt das WLAN für ein
  paar Minuten, ohne das Haus zu verlassen.
- **Befehle erlauben**: erlaubt der Szenenaktion und der Widget-Taste, den Router neu zu starten.
  Standardmäßig aus.
- **Sprache der Namen**: die Sprache der Funktionsnamen und der von der Integration gesendeten Texte
  (Gladys teilt ihr deine nicht mit).

Klicke dann auf **Verbindung testen**: Der Bericht nennt Modell, Firmware, Internetzustand und die
Anzahl verbundener Geräte.

## Geräte

Öffne den Tab **Entdecken** der Integration und füge die gewünschten Geräte hinzu.

### Der Router

| Funktion               | Werte                                           |
| ---------------------- | ----------------------------------------------- |
| CPU-Last               | %                                               |
| Belegter Speicher      | %                                               |
| Betriebszeit           | Stunden                                         |
| Firmware-Version       | Text                                            |
| Internet verbunden     | ja / nein (die WAN-Verbindung des Routers)      |
| Öffentliche IP-Adresse | Text (die Adresse auf der WAN-Seite)            |
| Download-Rate          | Mbit/s, der aktuelle Verkehr des WAN            |
| Upload-Rate            | Mbit/s                                          |
| Verbundene Geräte      | Anzahl der jetzt verbundenen Geräte (ohne Mesh) |

### Netzwerkgeräte (Anwesenheit)

Der Tab Entdecken listet die Geräte, die der Router seit dem Start der Integration gelistet hat (eine Woche lang), unter ihrem
Namen im Router. Jedes hat drei Funktionen: **Anwesenheit** (anwesend / abwesend), **IP-Adresse**
und **Verbindung** (Ethernet, WLAN 2,4 GHz, WLAN 5 GHz, Gäste-WLAN). Adresse und Verbindung behalten
während der Abwesenheit ihren letzten Wert. Mesh-Knoten werden nicht gelistet.

## Widgets

- **Xiaomi-Router**: CPU, Speicher, Raten, verbundene Geräte, Internet und öffentliche Adresse,
  Laufzeit, Firmware. Wenn Befehle erlaubt sind, eine Taste **Neu starten** mit Bestätigung; die
  Einstellung **Neustart-Taste anzeigen** blendet sie aus.
- **Geräte zu Hause**: die verfolgten Geräte unter dem Namen, den du ihnen in Gladys gegeben hast,
  anwesende zuerst, mit ihrer Verbindung oder der Zeit seit dem Gehen. Einstellungen: **Anzeigen**
  alle oder nur anwesende, **Verbindungsband anzeigen**.

## Szenenauslöser

- **Gerät angekommen**: Ein verfolgtes Gerät verbindet sich wieder (wahlweise nur ein Gerät).
  Variablen: Name, IP-Adresse, Verbindung.
- **Gerät gegangen**: Ein verfolgtes Gerät ist seit der Abwesenheitsverzögerung weg.
- **Erste Person zu Hause**: Ein verfolgtes Gerät kommt an, während keines anwesend war.
- **Alle sind weg**: Das letzte anwesende verfolgte Gerät ist gegangen. Variable: dieses Gerät.
- **Unbekanntes Gerät verbunden**: Ein nie gesehenes Gerät tritt dem Netzwerk bei. Variablen:
  MAC-Adresse, IP-Adresse, Name im Router, Verbindung.
- **Internet ausgefallen** und **Internet wiederhergestellt** (mit der Dauer des Ausfalls in
  Minuten).

Beim ersten Lesen nach einem Start wird kein Ereignis ausgelöst: Die Integration lernt das Netzwerk,
wie es ist.

## Szenenaktionen

- **Xiaomi-Router neu starten**: Das Netzwerk ist zwei bis drei Minuten weg. Braucht **Befehle
  erlauben**.

## Konfigurationsaktionen

- **Verbindung testen**: meldet sich neu an und liest den Router. Ein Fehler erscheint rot, mit
  seinem Grund.

## Szenenbeispiele

- _Alle sind weg_ → Heizung absenken und Alarm scharf schalten.
- _Erste Person zu Hause_ → Flurlicht einschalten, wenn die Sonne untergegangen ist.
- _Unbekanntes Gerät verbunden_ → eine Nachricht mit Name und Verbindung senden.
- Jeden Montag um 4:00 → _Xiaomi-Router neu starten_.

## Netzwerknutzung

Eine Anmeldung, dann drei Anfragen pro Lesen (`misystem/status`, `misystem/devicelist`,
`xqnetwork/wan_info`) an die lokale Weboberfläche, in einfachem HTTP wie dein Browser. Nichts geht
ins Internet. Der Router hält die Sitzung eine Weile; läuft sie ab, meldet sich die Integration
einmal neu an. Ein abgelehntes Passwort wird nur alle fünf Minuten erneut versucht.

## Fehlerbehebung

- **Passwort abgelehnt**: Prüfe es in der Weboberfläche des Routers. Ein neues Modell (AX, BE), das
  ein richtiges Passwort ablehnt, braucht **Anmelde-Hash** auf **SHA-256**.
- **Der Router antwortet nicht**: Prüfe die Adresse und ob Gladys im selben Netzwerk ist.
- **Keine MiWiFi-Weboberfläche**: Die Adresse ist nicht die eines Xiaomi-Routers im Router-Modus
  (im Access-Point- oder Repeater-Modus listet er die Geräte nicht).
- **Ein Handy erscheint abwesend, obwohl es da ist**: Erhöhe die **Abwesenheitsverzögerung
  (Minuten)**; manche Handys verlassen im Schlaf das WLAN.
- Ausführliche Protokolle: `LOG_LEVEL=debug` am Container.

## Grenzen

- Entwickelt und getestet gegen einen simulierten Router, gebaut nach den vom Projekt hass-miwifi
  veröffentlichten Antworten, nicht an echter Hardware.
- Anwesenheit ist, was der Router als verbunden listet: Ein Gerät im Tiefschlaf kann bis zum
  Aufwachen verschwinden.
- Die Raten sind der aktuelle WAN-Verkehr, wie der Router ihn misst, kein Geschwindigkeitstest.
- Gäste-WLAN, LED und Firmware-Updates werden nicht unterstützt. Nur der Hauptrouter wird gelesen:
  Die Geräte hinter seinen Mesh-Knoten werden gesehen, die Knoten selbst nicht verfolgt.

## Rückmeldungen

Öffne ein Issue auf [GitHub](https://github.com/guim31/gladys-miwifi/issues) mit deinem Modell,
deiner Firmware-Version und dem Bericht von **Verbindung testen**.

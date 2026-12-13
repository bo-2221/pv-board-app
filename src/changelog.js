// Änderungsverlauf der App – neueste Version oben. Bei jedem Update hier einen Eintrag ergänzen.
// t: 'neu' | 'besser' | 'fehler'
module.exports = [
  { v: '1.6.50', d: '14.12.2026', items: [
    { t: 'fehler', s: 'Mac: Die Verbindung zu pds reißt nicht mehr ab, wenn man länger nicht im pds-Tab ist oder das Fenster verdeckt ist.' },
  ] },
  { v: '1.6.49', d: '13.12.2026', items: [
    { t: 'besser', s: 'Mac: pds verbindet sich beim Öffnen der App im Hintergrund mit der VM und meldet sich an – ohne dass man den pds-Tab öffnen muss. Öffnet man ihn während des Starts, zeigt er den Ladebildschirm.' },
  ] },
  { v: '1.6.48', d: '09.12.2026', items: [
    { t: 'neu', s: 'Windows: Beim Beenden der App wird pds zuerst geschlossen und seine Rückfrage mit „Ja“ bestätigt. Bei einem Update läuft pds weiter.' },
  ] },
  { v: '1.6.47', d: '07.12.2026', items: [
    { t: 'besser', s: 'Wischgesten: Am Anfang oder Ende des Verlaufs erscheint kein Pfeil mehr.' },
    { t: 'besser', s: 'Wischgesten in VCOM: Schnelles Wischen hintereinander wird nach dem Laden der Seite sofort erkannt.' },
  ] },
  { v: '1.6.46', d: '07.12.2026', items: [
    { t: 'fehler', s: 'Wischgesten: Nach dem Blättern blitzt der dunkle Pfeil nicht mehr kurz auf.' },
  ] },
  { v: '1.6.45', d: '07.12.2026', items: [
    { t: 'fehler', s: 'Wischgesten in VCOM: Der gelbe Pfeil erscheint nach dem Blättern nicht mehr ein zweites Mal.' },
  ] },
  { v: '1.6.44', d: '07.12.2026', items: [
    { t: 'besser', s: 'Updates sind schneller da: Die Mac-Version wird jetzt auf einem Apple-Silicon-Rechner gebaut, und Pakete werden zwischengespeichert.' },
  ] },
  { v: '1.6.43', d: '07.12.2026', items: [
    { t: 'fehler', s: 'Wischgesten: Pfeil links und rechts gleich groß (Seiten-Design wirkt nicht mehr darauf) und verschwindet nach dem Blättern zuverlässig' }
  ] },
  { v: '1.6.42', d: '07.12.2026', items: [
    { t: 'besser', s: 'Wischgesten: Pfeil ohne Beschriftung' }
  ] },
  { v: '1.6.41', d: '07.12.2026', items: [
    { t: 'besser', s: 'Wischgesten: großer Pfeil mit „Zurück“/„Vor“ am Rand, wird gelb, sobald geblättert wird; schnelles Vor und Zurück hintereinander klappt jetzt' }
  ] },
  { v: '1.6.40', d: '07.12.2026', items: [
    { t: 'fehler', s: 'Wischgesten: funktionieren auch nach dem ersten Zurück weiter und auch in eingebetteten VCOM-Bereichen' }
  ] },
  { v: '1.6.39', d: '07.12.2026', items: [
    { t: 'fehler', s: 'Wischgesten ohne Zusatzprogramm: Richtung wie in Safari (nach rechts wischen = zurück) und schon bei kürzerem Wischen; leichtes Schräg-Wischen bricht nicht mehr ab' }
  ] },
  { v: '1.6.38', d: '07.12.2026', items: [
    { t: 'fehler', s: 'Wischgesten andersherum: Wischen nach rechts geht zurück, nach links vor – wie in Safari' }
  ] },
  { v: '1.6.37', d: '07.12.2026', items: [
    { t: 'neu', s: 'Wischen nach links/rechts auf Trackpad und Magic Mouse blättert zurück bzw. vor – mit kleinem Pfeil am Rand; nicht über Karten oder Bereichen, die selbst seitlich scrollen' },
    { t: 'besser', s: 'Neu laden sitzt jetzt zwischen den Pfeilen Zurück und Vor' }
  ] },
  { v: '1.6.36', d: '07.12.2026', items: [
    { t: 'neu', s: 'Vor-Knopf neben Zurück und Neu laden; beide werden grau, wenn es nicht weiter geht. Auch mit Cmd+] bzw. Alt+Pfeil und den Zurück/Vor-Tasten der Maus (Windows)' },
    { t: 'besser', s: 'VCOM: Mittlere Maustaste öffnet Links auch am Mac als neuen Unter-Tab' }
  ] },
  { v: '1.6.35', d: '07.12.2026', items: [
    { t: 'besser', s: 'VCOM: Der mit der mittleren Maustaste geöffnete Unter-Tab wird gleich angezeigt' }
  ] },
  { v: '1.6.34', d: '07.12.2026', items: [
    { t: 'neu', s: 'VCOM: Mittlere Maustaste (oder Strg+Klick) auf einen Link öffnet ihn als neuen Unter-Tab im Hintergrund statt in einem eigenen Fenster' },
    { t: 'fehler', s: 'Windows: Ist „pds als Tab in der App“ ausgeschaltet, ist der pds-Tab jetzt wirklich ausgeblendet – pds läuft dann wie gewohnt als eigenes Programm' }
  ] },
  { v: '1.6.33', d: '04.12.2026', items: [
    { t: 'besser', s: 'VCOM-Suche: Pfeile und Schließen-Kreuz sitzen auch unter Windows mittig in ihren Knöpfen' }
  ] },
  { v: '1.6.32', d: '04.12.2026', items: [
    { t: 'besser', s: 'VCOM-Suche: X mittig im Knopf, Pfeil-Knöpfe enger zusammen' },
    { t: 'besser', s: 'Start- und Update-Bildschirm: Kreise vor den Schritten sitzen jetzt auch unter Windows mittig zur Schrift' }
  ] },
  { v: '1.6.31', d: '04.12.2026', items: [
    { t: 'besser', s: 'VCOM-Suche: Pfeil-Knöpfe direkt neben dem Feld, Trefferzahl im Feld, und ein X zum schnellen Löschen der Eingabe' }
  ] },
  { v: '1.6.30', d: '04.12.2026', items: [
    { t: 'besser', s: 'VCOM: die Suche bleibt offen, bis du sie schließt – auch beim Wechsel zwischen Board, VCOM, pds und den VCOM-Tabs; zurück im VCOM-Tab wird gleich wieder markiert' }
  ] },
  { v: '1.6.29', d: '02.12.2026', items: [
    { t: 'fehler', s: 'Windows: pds wandert beim Verschieben der App wieder sauber mit; kein kurzes Maximieren mehr beim Wechsel in den pds-Tab (nur noch einmal nach dem Login)' },
    { t: 'fehler', s: 'Startbildschirm und Update: die Punkte vor den Schritten sind rund und mittig zur Schrift' }
  ] },
  { v: '1.6.28', d: '02.12.2026', items: [
    { t: 'fehler', s: 'Windows: die App lässt sich wieder nach vorne holen – der Helfer schiebt sie nie mehr hinter andere Fenster' }
  ] },
  { v: '1.6.27', d: '02.12.2026', items: [
    { t: 'besser', s: 'Windows: das kurze Maximieren passiert nur noch einmal beim Wechsel in den pds-Tab und einmal kurz nach dem Login – kein wiederholtes Aufblitzen' }
  ] },
  { v: '1.6.26', d: '02.12.2026', items: [
    { t: 'fehler', s: 'Windows: pds füllt den Tab über die ganze Breite – der Helfer macht selbst, was der Maximieren-Knopf bewirkt: kurz maximieren, zurückstellen, einpassen (beim Wechsel in den pds-Tab und nach dem Login)' }
  ] },
  { v: '1.6.25', d: '02.12.2026', items: [
    { t: 'fehler', s: 'Windows: pds bleibt wieder im Tab unter der Reiterleiste (1.6.24 hat es auf den ganzen Bildschirm maximiert)' },
    { t: 'fehler', s: 'Windows: pds ordnet seinen Inhalt nach dem Login und beim Wechsel in den pds-Tab über die ganze Breite an – der Helfer ändert dafür kurz die Größe' }
  ] },
  { v: '1.6.24', d: '02.12.2026', items: [
    { t: 'fehler', s: 'Windows: pds wird im pds-Tab maximiert und dann in den Tab gelegt – der Inhalt füllt jetzt die ganze Breite, ohne Klick auf Maximieren' }
  ] },
  { v: '1.6.23', d: '02.12.2026', items: [
    { t: 'fehler', s: 'Windows: pds liegt auf Board/VCOM hinter der App und im pds-Tab wieder vorne, auch nach dem Verschieben oder Vergrößern – wo Windows das Nach-vorne-Holen verweigert, schiebt der Helfer das andere Fenster nach hinten' }
  ] },
  { v: '1.6.22', d: '02.12.2026', items: [
    { t: 'fehler', s: 'Windows: der Helfer hält sich nicht mehr an einem versteckten Vorab-Fenster von pds fest – das echte pds-Fenster wird nach dem Login eingepasst und liegt auf anderen Tabs hinter der App' },
    { t: 'besser', s: 'Windows: Hintergrund im pds-Tab in der Farbe des aktiven Tabs' }
  ] },
  { v: '1.6.21', d: '02.12.2026', items: [
    { t: 'fehler', s: 'Windows: das eingetragene pds-Programm wird nicht mehr von der automatischen Suche überschrieben (Anführungszeichen um den Pfad werden entfernt); die Suche nimmt die Testumgebung nur noch, wenn es nichts anderes gibt' }
  ] },
  { v: '1.6.20', d: '02.12.2026', items: [
    { t: 'besser', s: 'Windows: nach dem Login füllt pds sicher den ganzen pds-Tab – der Helfer zieht das Fenster in den ersten 15 Sekunden immer wieder nach, wenn pds seine Größe selbst ändert' }
  ] },
  { v: '1.6.19', d: '02.12.2026', items: [
    { t: 'fehler', s: 'Windows: pds bleibt nach dem Verschieben der App sichtbar – der Helfer legt es sofort wieder über die App' },
    { t: 'besser', s: 'Windows: Hintergrund im pds-Tab in Blau (#2C4B80) statt weißem Rand' }
  ] },
  { v: '1.6.18', d: '02.12.2026', items: [
    { t: 'fehler', s: 'Windows: das angeheftete Symbol in der Taskleiste bleibt nach einem Update erhalten, und die laufende App erscheint auf dem angehefteten Symbol statt daneben' }
  ] },
  { v: '1.6.17', d: '02.12.2026', items: [
    { t: 'besser', s: 'Update-Download macht nach einem Verbindungsabbruch selbst an derselben Stelle weiter, statt von vorn zu beginnen – auch „Erneut versuchen“ und ein späterer Start setzen dort an' }
  ] },
  { v: '1.6.16', d: '02.12.2026', items: [
    { t: 'fehler', s: 'Windows: automatische pds-Anmeldung bricht nicht mehr ab, wenn pds beim Benutzernamen eine Vorschlagsliste öffnet' },
    { t: 'besser', s: 'Windows: jeder Andock-Versuch steht mit Ergebnis im Protokoll (Einstellungen → Erweitert → Protokoll öffnen)' },
    { t: 'fehler', s: 'Kein Fehlereintrag mehr beim Beenden („Object has been destroyed“)' }
  ] },
  { v: '1.6.15', d: '02.12.2026', items: [
    { t: 'neu', s: 'VCOM: geschlossene Tabs zurückholen wie im Browser – Strg+Umschalt+T (Mac: Cmd+Umschalt+T), mehrmals für die davor; Knopf neben „+“ mit Liste und „Alle wiederherstellen“' },
    { t: 'besser', s: 'VCOM: der Strich beim Verschieben von Tabs ist jetzt gerade' }
  ] },
  { v: '1.6.14', d: '02.12.2026', items: [
    { t: 'neu', s: 'VCOM: Seitensuche mit Strg+F (Mac: Cmd+F) – Treffer werden markiert, Eingabe springt zum nächsten, Esc schließt' },
    { t: 'besser', s: 'Windows: größeres App-Symbol in der Taskleiste – füllt die Kachel ganz aus, Sonne kräftiger' },
    { t: 'neu', s: 'Windows: Einstellungen → pds → „Diagnose“ zeigt, ob der Andock-Helfer läuft und welche pds-Fenster er sieht' }
  ] },
  { v: '1.6.12', d: '01.12.2026', items: [
    { t: 'fehler', s: 'pds wird beim Beenden auch dann sauber geschlossen, wenn du vorher nicht im pds-Tab warst – die App zeigt dafür kurz den pds-Tab' },
    { t: 'besser', s: 'pds-Ansicht hat auch im Hintergrund schon die richtige Größe' }
  ] },
  { v: '1.6.11', d: '01.12.2026', items: [
    { t: 'fehler', s: 'VM-Helfer 1.6: antwortet wieder sofort (seit 1.5 war seine Antwort zu groß – „Helfer antwortet nicht“, Ladebildschirm hing)' },
    { t: 'fehler', s: 'Leere Zeile „Protokoll des Helfers“ in den Einstellungen ausgeblendet' }
  ] },
  { v: '1.6.10', d: '01.12.2026', items: [
    { t: 'fehler', s: 'Beenden mit Herunterfahren der VM schließt pds vorher sauber – pds fragt beim nächsten Start nicht mehr nach dem „letzten Benutzer“' },
    { t: 'besser', s: 'Fragt pds bei der automatischen Anmeldung trotzdem nach (z. B. nach einem Absturz), bestätigt der Helfer (ab 1.6) das vorausgewählte „Ja“' }
  ] },
  { v: '1.6.9', d: '01.12.2026', items: [
    { t: 'fehler', s: 'pds-Ladebildschirm hängt nicht mehr: zeigt, was der Helfer in der VM meldet, lässt sich wegklicken und verschwindet spätestens nach 60 Sekunden mit Hinweis' }
  ] },
  { v: '1.6.8', d: '01.12.2026', items: [
    { t: 'fehler', s: 'Nach einem Neustart der pds-VM wartet der pds-Tab auf Windows („Die pds-VM startet neu …“) und verbindet sich danach selbst – statt im Ladebildschirm zu hängen' }
  ] },
  { v: '1.6.7', d: '01.12.2026', items: [
    { t: 'besser', s: 'Einstellungen → pds & VM → pds-Anmeldung zeigt das Protokoll des Helfers in der VM (gefundenes Anmeldefenster, Eintippen, Ergebnis)' }
  ] },
  { v: '1.6.6', d: '01.12.2026', items: [
    { t: 'neu', s: 'Update-Fenster: Klick auf „Update auf …“ zeigt in der Mitte, was neu ist – je Version, auch wenn du mehrere übersprungen hast' },
    { t: 'neu', s: '„Beim Beenden installieren“: Update wird gleich geladen und erst beim Beenden der App eingespielt' },
    { t: 'neu', s: 'Installation im Startcheck-Stil: Laden, Prüfen, Installieren, Neustart – danach „Version … installiert“ im Startcheck' }
  ] },
  { v: '1.6.5', d: '01.12.2026', items: [
    { t: 'besser', s: 'Mac: „Beenden“ schließt die App sichtbar ganz – kein Dock-Symbol und keine Mitteilungen mehr; nur die VM fährt nach der Wartezeit im Hintergrund herunter. Öffnest du PV-Board vorher wieder, bleibt die VM an' }
  ] },
  { v: '1.6.4', d: '01.12.2026', items: [
    { t: 'fehler', s: 'Mac: Beenden klappt wieder – die App hat das eigene Trennen der VM-Verbindung für einen Abbruch gehalten und neu verbunden' },
    { t: 'besser', s: 'Nochmal Beenden während der Wartezeit fährt die VM sofort herunter und schließt die App, statt nichts zu tun' }
  ] },
  { v: '1.6.3', d: '01.12.2026', items: [
    { t: 'fehler', s: 'Automatische pds-Anmeldung: Der Cursor steht zuerst im Feld „Benutzername“ – Benutzername und Passwort landen jetzt im richtigen Feld' }
  ] },
  { v: '1.6.2', d: '01.12.2026', items: [
    { t: 'neu', s: 'pds meldet sich automatisch an – am Mac über den Helfer in der VM (Passwort bleibt verschlüsselt in der VM), unter Windows mit Benutzer und Passwort aus Einstellungen → pds' },
    { t: 'neu', s: 'Ladebildschirm „pds meldet sich an“, bis pds offen ist; klappt die Anmeldung nicht, kommt ein Hinweis und kein zweiter Versuch' },
    { t: 'besser', s: 'pds nach vorne holen ohne Alt-Taste – sonst ging der erste Tastendruck in pds verloren' }
  ] },
  { v: '1.6.1', d: '01.12.2026', items: [
    { t: 'fehler', s: 'pds-VM-Verbindung reißt nicht mehr ab, wenn die App länger im Hintergrund ist' },
    { t: 'neu', s: 'Wird die Verbindung doch getrennt (z. B. nach dem Ruhezustand), verbindet sich der pds-Tab selbst neu – mit Ladebildschirm „pds wird neu verbunden“' }
  ] },
  { v: '1.6.0', d: '02.12.2026', items: [
    { t: 'neu', s: 'Windows: pds als Tab – das pds-Fenster liegt genau unter der Reiterleiste und wandert beim Verschieben und Vergrößern mit' },
    { t: 'neu', s: 'Windows: pds startet beim Öffnen der App mit (abschaltbar), mit „pds wird gestartet“, bis das Fenster da ist' },
    { t: 'neu', s: 'Windows: pds-Links und „in pds öffnen“ aus dem Board landen direkt im pds-Tab – der extra pds-Helfer ist dafür nicht mehr nötig' },
    { t: 'neu', s: 'Windows: rote Zahl der dringenden Alarme am Symbol in der Taskleiste' },
    { t: 'neu', s: 'Windows: pds auf Wunsch ohne eigene Titelleiste (Einstellungen → pds)' }
  ] },
  { v: '1.5.2', d: '01.12.2026', items: [
    { t: 'fehler', s: 'VCOM-Anmeldung in zwei Schritten: Benutzername wird wieder eingetragen und „Weiter“ gedrückt, danach das Passwort' }
  ] },
  { v: '1.5.1', d: '01.12.2026', items: [
    { t: 'fehler', s: 'VCOM-Zugangsdaten werden nur noch im Anmeldefenster eingetragen, nicht mehr in Such- und andere Felder' }
  ] },
  { v: '1.5.0', d: '01.12.2026', items: [
    { t: 'neu', s: 'Mitteilungen in Farben: rot dringend, gelb beobachten, grün wieder in Ordnung, blau allgemein' },
    { t: 'neu', s: 'Mehrere Ausfälle bzw. mehrere „wieder in Ordnung“ kommen als eine Sammelkarte mit einer Zeile je Anlage' },
    { t: 'neu', s: 'Neue Mitteilungen: Wieder in Ordnung, Gewitter in der Nähe, Ungelöst seit X Tagen, Guten Morgen, VCOM-Abruf hängt, pds-VM bereit' },
    { t: 'neu', s: 'Jede Mitteilung einzeln in Einstellungen → Mitteilungen abschaltbar' }
  ] },
  { v: '1.4.5', d: '01.12.2026', items: [
    { t: 'besser', s: 'Knöpfe in den Mitteilungen springen beim Darüberfahren nicht mehr' }
  ] },
  { v: '1.4.4', d: '01.12.2026', items: [
    { t: 'fehler', s: 'Mitteilungen verschwinden nicht mehr kurz, wenn die Maus darüber und wieder weg geht' },
    { t: 'besser', s: 'Mitteilungen: Knöpfe und Karte leuchten deutlich auf, wenn die Maus darauf ist' }
  ] },
  { v: '1.4.3', d: '01.12.2026', items: [
    { t: 'besser', s: 'Versuch: Hand als Mauszeiger in den Mitteilungen (unter macOS nicht möglich, in 1.4.4 zurückgenommen)' }
  ] },
  { v: '1.4.2', d: '01.12.2026', items: [
    { t: 'neu', s: 'Im Verlauf zu einer älteren Version zurückkehren (Maus über die Version → „Zu dieser Version zurück“)' }
  ] },
  { v: '1.4.1', d: '01.12.2026', items: [
    { t: 'neu', s: 'Fehlerprotokoll (Einstellungen → Erweitert → Protokoll öffnen)' },
    { t: 'fehler', s: 'App verschwand kurz nach dem Start, wenn gleich eine Mitteilung kam (z. B. „Neu in Version …“)' },
    { t: 'fehler', s: 'Ein Fehler in der App beendet sie nicht mehr, er wird ins Protokoll geschrieben' },
    { t: 'besser', s: 'Dateifenster in der VM mit runden Ecken und verstellbarer Ortsleiste (neue pvb-dateien.ps1)' }
  ] },
  { v: '1.4.0', d: '30.11.2026', items: [
    { t: 'neu', s: 'Einstellungen neu geordnet: Themen links, Inhalte als Karten mit Schaltern' },
    { t: 'neu', s: 'Verlauf mit allen Versionen in den Einstellungen' },
    { t: 'neu', s: 'Nach einem Update einmal die Karte „Neu in Version …“' }
  ] },
  { v: '1.3.2', d: '30.11.2026', items: [
    { t: 'besser', s: '„pds-Helfer testen“ zeigt Fehler des Dateifensters' }
  ] },
  { v: '1.3.1', d: '30.11.2026', items: [
    { t: 'fehler', s: 'Zahl am Dock-Symbol nur im eingestellten Zeitraum' },
    { t: 'besser', s: 'Zeitraum für Mitteilungen gilt immer, „nur werktags“ schließt zusätzlich Wochenende und Feiertage aus' }
  ] },
  { v: '1.3.0', d: '30.11.2026', items: [
    { t: 'neu', s: 'Startcheck beim App-Start: Board laden, VCOM anmelden, pds-VM starten' }
  ] },
  { v: '1.2.2', d: '30.11.2026', items: [
    { t: 'neu', s: 'Karte „Datei aus pds“ lässt sich direkt in den Finder ziehen' },
    { t: 'fehler', s: '„Dateien“ erscheint nur noch im pds-Tab, das Symbol springt nicht mehr' }
  ] },
  { v: '1.2.1', d: '30.11.2026', items: [
    { t: 'neu', s: 'Eigenes Dateifenster in der VM statt Explorer' },
    { t: 'neu', s: 'Fortschritt beim Ablegen vom Mac als eigene Karte' },
    { t: 'neu', s: 'VCOM: zuletzt offene Unter-Tabs beim Start wieder laden (einstellbar)' },
    { t: 'besser', s: '„Dateien“ hängt direkt am pds-Reiter' },
    { t: 'fehler', s: 'Anmeldefenster von pds wird nicht mehr vergrößert' }
  ] },
  { v: '1.2.0', d: '30.11.2026', items: [
    { t: 'neu', s: 'pds startet auf voller Größe, Ladefenster bleibt bis dahin' },
    { t: 'neu', s: 'Menü „Dateien“ im pds-Tab' },
    { t: 'neu', s: 'Dateien vom Mac auf den pds-Tab ziehen' },
    { t: 'neu', s: 'Dateien aus B:\\Download landen automatisch in den Mac-Downloads' }
  ] },
  { v: '1.1.4', d: '30.11.2026', items: [
    { t: 'besser', s: 'Kopfleiste im Browser-Reiter-Stil' }
  ] },
  { v: '1.1.3', d: '30.11.2026', items: [
    { t: 'neu', s: 'VCOM-Unter-Tabs per Ziehen verschieben' }
  ] },
  { v: '1.1.2', d: '30.11.2026', items: [
    { t: 'besser', s: 'Test-Mitteilung zeigt eine neue und eine dringende Meldung' }
  ] },
  { v: '1.1.1', d: '30.11.2026', items: [
    { t: 'besser', s: 'VCOM-Links aus dem Board immer im selben Unter-Tab, der erste bleibt fürs Monitoring' }
  ] },
  { v: '1.1.0', d: '30.11.2026', items: [
    { t: 'neu', s: 'VCOM mit Unter-Tabs' },
    { t: 'neu', s: 'Eigene Mitteilungen unten rechts bei neuen und dringenden Ausfällen' },
    { t: 'neu', s: 'Zahl der dringenden Alarme am Dock-Symbol' },
    { t: 'fehler', s: 'Tastenkürzel funktionieren auch im pds-Tab (Cmd/Ctrl+1–3, Ctrl+Tab)' }
  ] },
  { v: '1.0.9', d: '30.11.2026', items: [
    { t: 'fehler', s: 'Keine Schlüsselbund-Nachfrage mehr nach Updates' },
    { t: 'fehler', s: 'Board wird nach dem Zurückkehren zur App neu gezeichnet' }
  ] },
  { v: '1.0.8', d: '30.11.2026', items: [
    { t: 'fehler', s: 'Board erscheint beim Start zuverlässig' },
    { t: 'fehler', s: 'pds-Hinweis bleibt während „Verbinde …“ stehen' }
  ] },
  { v: '1.0.7', d: '30.11.2026', items: [
    { t: 'neu', s: '„pds wird gestartet“, bis das pds-Fenster erscheint' },
    { t: 'neu', s: 'VCOM meldet sich automatisch an' }
  ] },
  { v: '1.0.6', d: '30.11.2026', items: [
    { t: 'fehler', s: 'pds-Tab funktioniert: Erlaubnis „Lokales Netzwerk“ bleibt über Updates erhalten' }
  ] },
  { v: '1.0.5', d: '29.11.2026', items: [
    { t: 'besser', s: 'Updates werden alle 30 Sekunden gesucht' },
    { t: 'besser', s: 'Gerade gelbe Linie unter dem aktiven Tab' }
  ] },
  { v: '1.0.4', d: '29.11.2026', items: [
    { t: 'neu', s: 'VCOM-Zugangsdaten in den Einstellungen, Anmeldung wird ausgefüllt' },
    { t: 'besser', s: 'Trennstriche zwischen den Tabs' }
  ] },
  { v: '1.0.3', d: '29.11.2026', items: [
    { t: 'neu', s: 'Fenstergröße und -position vom letzten Mal' }
  ] },
  { v: '1.0.2', d: '29.11.2026', items: [
    { t: 'neu', s: 'Updates direkt in der App, ohne Terminal-Befehl' }
  ] },
  { v: '1.0.1', d: '29.11.2026', items: [
    { t: 'besser', s: 'Grund wird angezeigt, wenn Proxmox nicht erreichbar ist' }
  ] },
  { v: '1.0.0', d: '29.11.2026', items: [
    { t: 'neu', s: 'Erste Version: Board, VCOM und pds als Tabs in einer App' },
    { t: 'neu', s: 'pds-VM startet mit der App und fährt beim Beenden herunter' }
  ] }
];

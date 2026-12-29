# 🛏️ Matratzen Quartett

Das einzig wahre Matratzen Quartett. Werde zum Matres Master.

Ein Community-basiertes Multiplayer-Sammelkarten- und Quartettspiel. Fotografiere auf der Straße gefundene Matratzen, spiel mit Freunden Quartett und erweitere dein Deck mit jeder Partie.

---

## 🚀 Tech Stack

| Bereich | Technologie |
|---|---|
| Frontend | React 19 + TypeScript + Vite |
| Styling | Tailwind CSS + shadcn/ui |
| Animation | Framer Motion |
| Backend | Supabase (PostgreSQL + Auth + Realtime + Storage) |
| State | Zustand + TanStack Query |
| Routing | React Router DOM v7 |

---

## ✨ Features

- **🃏 Karten-Sammlung** – Vier Seltenheitsstufen (Gewöhnlich, Selten, Episch, Legendär) mit einzigartigen VFX
- **🎴 Neue Karten nach jeder Partie** – Drei für den Sieg, sonst eine; verdeckt freigeschaltet und zum Aufdecken angetippt
- **🧩 Erweiterbares Deck** – Das Standarddeck wächst um die eigenen Karten, anpassbar direkt in der Lobby
- **🏆 Best of 3, 5 oder 7 mit Augments** – Nach jedem Spiel wählt man einen von drei dauerhaften Vorteilen
- **⚡ Special Actions** – Fünf Aktionen, die man durch den Spielverlauf freischaltet
- **🛡️ Admin-Panel** – Karten-Review, Community-Reports, User-Management
- **🌙 Dark Mode** – Gaming-Look, Mobile First
- **Navigation** – Die Hauptbereiche sind über Home erreichbar. Auf allen Seiten und Unterseiten entfällt der Floating Footer samt reserviertem Leerraum; Safe-Area-Abstände bleiben erhalten.

Alle Unterseiten haben einen einheitlichen, vollständig runden Zurückknopf im violetten Neon-Design, fest unten links und mit Abstand zu den Safe Areas. Er führt direkt zu Home; Home selbst zeigt keinen Zurückknopf. Auf scrollbaren Seiten bleibt am Ende Platz für den Knopf.

---

### Core Gameloop

**Spielen → Karte aufdecken → Deck erweitern.** Die Startseite führt nur zu drei Dingen: Spielen, Karte hinzufügen, Sammlung. Es gibt einen Modus: klassisch.

**Karten pro Partie.** Jede zu Ende gespielte Partie gegen echte Menschen bringt allen, die bis zum Schluss dabei waren, neue Karten: drei für den Sieg, je zwei bei geteiltem ersten Platz, sonst eine (`MATCH_CARDS` in `src/lib/game-config.ts`). Am Spielende schreibt die Edge Function `game` je Person eine Zeile in `game_rewards`; die Aktion `reward` löst sie auf ein Konto ein (`credit_game_reward`), wiederholte Anfragen liefern dieselbe Karte. Gewürfelt wird die Seltenheit mit 78 / 17 / 4 / 1 % (gewöhnlich / selten / episch / legendär). Innerhalb der Seltenheit ist jedes Motiv gleich wahrscheinlich, egal was schon in der Sammlung liegt: Doppelte sind jederzeit möglich, auch in derselben Partie. Nur Karten des Standarddecks fallen nie (`private.draw_match_card`). Die Karte gehört sofort zum Konto, das Aufdecken (`UnlockOverlay`, `unlock-store`) ist nur die Show und lässt sich später nachholen. Gäste decken ihre Karten ohne Konto auf: Die Aktion `guest-reward` würfelt sie einmal und speichert sie bei der Partie (`open_guest_reward`), der Browser behält sie im lokalen Speicher (`pending-rewards.ts`) und zeigt sie in der Sammlung. Nach dem Aufdecken weist die App darauf hin, dass sie nur in diesem Browser liegen. Bei der Anmeldung gehen genau diese Exemplare ins Konto über. Ins Deck lassen sich eigene Karten nur mit Konto nehmen. Nicht aufgedeckte Partien verfallen nach 7 Tagen, aufgedeckte Karten nicht.

**Match.** Die Gastgeber:in wählt in der Lobby Best of 3, 5 oder 7, 8, 12 oder 16 Stiche und höchstens 20, 30 oder 40 Runden je Spiel (`MatchRules` in `src/lib/game-config.ts`, Standard 7, 16 und 30, gespeichert in `game_rooms.settings`). So viele gewonnene Stiche, wie eingestellt sind, gewinnen ein Spiel, die Mehrheit der Spiele das Match. Hat vorher nur noch eine Person Karten, gewinnt sie das Spiel sofort. Ist das Rundenlimit erreicht, gewinnen die meisten Stiche, bei Gleichstand die meisten Karten. Länger als die gewählte Zahl an Spielen dauert ein Match auch zu dritt oder viert nicht; dann zählen erst die Siege, danach alle Stiche des Matches. Ein unentschiedenes Spiel bringt niemandem einen Sieg. Zwischen den Spielen bekommen alle ihre eigenen Karten neu gemischt, freigeschaltete Special Actions und Punkte aus Augments verfallen, und wer am schlechtesten abgeschnitten hat, beginnt. Ist nach einem Spiel nur noch eine Person da, gewinnt sie das Match. Karten gibt es einmal am Ende des Matches.

**Augments** (`src/lib/augments.ts`, Texte in `augment-texts.ts`). Nach jedem Spiel wählen alle eines von drei zufälligen Augments (Phase `augment`, 45 Sekunden, sonst entscheidet der Zufall). Sie gelten für den Rest des Matches, sind für alle sichtbar und stapelbar. Was mit einem weiteren Stapel nichts mehr ändern würde, wird nicht mehr angeboten:

| Augment | Wirkung |
|---|---|
| Neu bezogen | Gewonnene Karten, auch aus dem Topf, bekommen 10 zufällig verteilte Punkte. |
| Stammplatz | Ein Wert nach Wahl zählt immer +5. |
| Letztes Laken | Mit höchstens 3 Karten zählen alle Werte +15. |
| Röntgenblick | In jeder Runde mit 20 % Chance je Stapel (`LUCK_CHANCE`) die Karten der anderen sehen, egal wer dran ist. |
| Leichtgewicht | Matratze wenden zählt Niederlagen ab 5 Punkten weniger Abstand, mindestens 5. |
| Sperrmüll-Abo | Ein Sperrmüll mehr pro Spiel, mit +30. |
| Memory-Schaum | Rettet der Schutzschild eine Karte, bekommt ihr gespielter Wert +10. |
| Black Friday | Schöner Schuss braucht eine Niederlage weniger, mindestens 2. |
| Bettwanzen | Karten, die einem jemand direkt abnimmt, verlieren 10 zufällig verteilte Punkte. |
| Seitenschläfer | In jeder Runde mit 20 % Chance je Stapel die eigene Karte einmal nach unten legen dürfen, egal wer dran ist, bis der Wert angesagt ist. |
| Decke klauen | Gleichstände und Niederlagen mit 1 Punkt Abstand werden gewonnen, jeder Stapel erhöht den Abstand um 1. |

Die Augments stehen am Rand der Arena neben der Karte ihrer Person. Was eine Karte stärker oder schwächer macht, steht mit dem Symbol der Quelle auf der Karte und an jedem Wert (`src/lib/bonus-sources.ts`); nach der Ansage zeigt die Karte nur, was für diesen Wert zählt. Punkte je Karte liegen getrennt nach Quelle in `game_bonuses`.

Löst Röntgenblick aus, erscheint zuerst groß die Ankündigung (`XrayShow`), dann drehen sich die Karten der anderen um und behalten einen türkisen Rand (`use-seen-cards.ts`). Zu zweit stehen ihre Werte direkt in den Wertezeilen, ab drei Personen zeigt sie ein Tipp auf die Karte. Die anderen erfahren davon nichts, auch nicht aus den Raumdaten; welche Karten zu sehen sind, erfährt nur der Browser dieser Person.

Der Zufall eines Matches kommt aus einem Startwert, der nur auf dem Server liegt (`seededRandom`). So liefert eine verspätete Anfrage immer dasselbe Ergebnis. Ein Match startet nur, wenn der startende Browser es kennt (`match` bei `start`); laufende Spiele enden nach den alten Regeln. Eine Migration ist nicht nötig, aber die Edge Function `game` muss neu bereitgestellt werden: Vorher läuft weiter ein einzelnes Spiel. Test: `node --test tests/match.test.mjs`.

**Das Deck.** Alle spielen mit dem Standarddeck: den 12 ältesten freigegebenen gewöhnlichen Karten. Eigene Karten (0 bis 12) ersetzen darin die jeweils schwächsten Standardkarten. Bearbeitet wird es per Tipp auf das Deck in der Lobby oder über die Sammlung (`/decks`); jede Änderung speichert sofort über `save_deck`. Zu dritt spielen 8 Karten je Person, zu viert 6, die eigenen zuerst. Die gemeinsamen Regeln stehen in `src/lib/deck.ts`, ausgeteilt wird in `dealHands`; `private.standard_deck` in der Datenbank muss dieselbe Auswahl treffen.

**Fünf gegen eine.** Unter `/exchange` (erreichbar über die Sammlung) tauschen Angemeldete fünf beliebige eigene Exemplare, auch gemischter Seltenheit, gegen eine neue Karte. Gezogen wird sie in der Datenbank wie nach einer Partie (`exchange_cards` ruft `private.grant_match_card` auf) und dann im `UnlockOverlay` aufgedeckt. Editor- und Creator-Exemplare sind ausgenommen; das letzte Exemplar eines Motivs darf weg, die Oberfläche warnt aber vorher. Wiederholte Anfragen liefern dieselbe Karte (`card_exchanges`). Reihenfolge beim Bereitstellen: Migration `20261229020310_exchange_cards.sql`, dann Frontend. Tests: `node --test tests/exchange.test.mjs`, SQL: `supabase/tests/exchange_cards.sql`.

**Abgeschaltet** sind Booster, Münzen, Recycling gegen Münzen, Handel, Bot-Training, Rangliste und die Modi „Schnell“, „Sprint“ und „Handkarten“. Die Tabellen und ihre Daten bleiben erhalten; der Zugriff auf die Funktionen ist nur entzogen.

Reihenfolge beim Bereitstellen: Migration `20261228022459_winner_gets_three_cards.sql`, Edge Function `game`, Frontend. Tests: `node --test tests/*.mjs`, SQL: `supabase/tests/game_rewards.sql` und `supabase/tests/player_decks.sql`.

Startseite, Einladung, Lobby, Spiel und Ergebnis liegen im Rahmen `PlayScreen` und kommen ohne Scrollen aus: Er ist genau `100dvh` hoch und folgt damit der ein- und ausfahrenden Adressleiste. Flexible Bereiche (Kartenfächer, Arena, Wertezeilen) wachsen und schrumpfen per CSS; passt der Inhalt trotzdem nicht, wird er bis auf 62 % verkleinert. Erst darunter, etwa auf einem Handy im Querformat, lässt er sich ohne sichtbaren Scrollbalken wischen.

Der Spielbildschirm im Mehrspieler-Raum (`GameScreen`) zeigt eine Arena, in der die Karten sichtbar gegeneinander antreten. Zu zweit liegen beide Karten nebeneinander, die gegnerische bis zur Wertewahl verdeckt; ab drei Personen liegen die Gegnerkarten oben und die eigene davor. Die fünf Wertezeilen dienen zugleich der Auswahl und dem Vergleich. Die 3,8 Sekunden der Aufdeckphase laufen in drei Schritten ab (`use-reveal-stage`): umdrehen, Aufprall, Entscheidung. Das ist reine Darstellung; Regeln, Zeiten und verdeckte Stapel bleiben auf dem Server. Bei reduzierter Bewegung erscheint sofort das Ergebnis.

Wählt gerade jemand anderes, sind die eigenen Werte ausgegraut, und direkt darüber steht mit Schloss, wer auswählt. Unter jedem Namen zeigt ein Lebensbalken, wie nahe jemand am Ausscheiden ist (`src/lib/survival.ts`): ein Segment je Karte der Starthand, grün, ab der Hälfte orange, ab zwei Karten rot mit Totenkopf und Hinweis „Nur noch 2!“ oder „Letzte Karte!“. Test: `node --test tests/survival.test.mjs`.

Die Grundwerte richten sich nach der Seltenheit (`src/lib/card-balance.ts`):

| Seltenheit | Höchster Wert | Summe der fünf Werte |
|---|---|---|
| Gewöhnlich | 55–70 | 210–235 |
| Selten | 75–84 | 230–250 |
| Episch | 88–94 | 245–265 |
| Legendär | 100 | 260–280 |

Mit dem Zustand (bis +5) bleiben gewöhnliche Karten so bei höchstens 75 und epische unter 100. Wählt die Moderation oder der Karteneditor eine Seltenheit, rechnet `fitStats` die Werte in diesen Bereich um; ihre Rangfolge bleibt. Unpassende Werte lehnt die Datenbank ab (`private.check_card_balance`). Die Werte vor der Umstellung stehen in `private.card_stats_before_balancing`. Test: `node --test tests/card-balance.test.mjs`.

Jede Karte des Standarddecks bekommt beim Start eines Spiels einen eigenen Zustand: Der Server würfelt je Wert einen Modifikator von −5 bis +5 (`rollCardCopy`), genau wie bei freigeschalteten Exemplaren. Er gilt nur für dieses Spiel; eigene Karten im Deck behalten den Zustand ihres Exemplars. Katalog und Sammlungen bleiben unverändert. Kürzel und Summe stehen am Kartenfuß, die Änderung je Wert in den Wertezeilen. Ein Tipp auf eine offene Karte öffnet `CardDetailModal` mit Beschreibung, Werten, Zustand und Fundort.

Special Actions (`src/lib/specials.ts`, Texte in `special-texts.ts`) schaltet man durch den eigenen Spielverlauf frei:

| Aktion | Freischalten | Wirkung im laufenden Stich |
|---|---|---|
| Schutzschild | Selbst 3-mal hintereinander denselben Wert ansagen; Ansagen der anderen dazwischen stören nicht | Bei einer Niederlage bleibt die gespielte Karte, und der Stich zählt für den Gewinner nicht, auch nicht mit All In. Wurde zu dritt oder viert auch jemand ohne Schutzschild geschlagen, zählt er normal. Wer den Wert ansagt und dabei den Schutzschild einsetzt, bleibt auch nach einer Niederlage am Zug. |
| Matratze wenden | 3 Stiche mit mindestens 25 Punkten Abstand zum Gewinnerwert verlieren, nicht zwingend hintereinander (`WIDE_GAP`) | Der niedrigste Wert gewinnt; zweimal Wenden hebt sich auf. |
| Sperrmüll | 3 Stiche hintereinander verlieren | Ein Wert +30. Der zweite eigene Sperrmüll des Spiels bringt +20, der dritte +10; danach ist er für diese Person verbraucht (`JUNK_BONUS`). Die Zahl am Symbol zeigt, wie viele noch übrig sind. |
| All In | 3 Stiche hintereinander gewinnen | Der Stich zählt als zwei Stiche, und auch die nächste Karte aller Beteiligten steht auf dem Spiel. |
| Schöner Schuss | 5 Stiche hintereinander verlieren | Alle Werte der eigenen Karte zählen doppelt. |

Jeder hat höchstens eine Aktion jeder Art auf Vorrat und setzt pro Stich höchstens eine ein. Ein Gleichstand unterbricht Serien. Wer dran ist, spielt sie vor der Ansage. Danach haben die anderen fünf Sekunden zum Reagieren (Phase `reacting`, `REACT_MS`), aber nur, wenn jemand eine Aktion bereit hat. Alle wählen verdeckt (`chosen`): Die anderen sehen nur, wer noch fehlt. Erst wenn alle gewählt haben oder die Zeit um ist, wird nacheinander gezeigt, wer was einsetzt. Bei Zeitablauf wird nie eine Aktion eingesetzt. Freigeschaltetes und die Aktion der Person, die ansagt, sind sofort für alle sichtbar. Der Server gibt jeder Aktion ein eigenes Zeitfenster (`showAt`) und verlängert das Aufdecken entsprechend (`introMs`, `revealMs`), damit alle die Animationen vollständig sehen. Eine Partie hat nur dann Special Actions, wenn der startende Browser sie kennt (`specials` bei `start`); so bleiben alte Tabs und laufende Spiele heil. Eine Migration ist nicht nötig, aber die Edge Function `game` muss neu bereitgestellt werden: Vorher läuft das Spiel ohne Special Actions weiter. Test: `node --test tests/specials.test.mjs`.

Miniatur und Großansicht verwenden dieselbe `StreetCard`; `CardDetailModal` zeigt sie ohne zusätzlichen Rahmen im Viewport. Der Titel steht mittig über dem Foto. Das Foto behält immer das quadratische Format (1:1) des Zuschnitts, unabhängig von Beschreibung und Werteanzeige. Der Fundort liegt als lesbarer Stempel direkt auf dem Foto; in der Großansicht folgt darunter die Beschreibung. Im Fuß steht der Fotograf. Ein separater Matratzenzustand wird weder erfasst noch gespeichert oder angezeigt; der spielrelevante Zustand der einzelnen Besitzkopie bleibt bestehen. Die Migration `20261024093433_remove_mattress_condition.sql` entfernt das alte Feld aus Karten, Einreichungen und den zugehörigen Schreibfunktionen.

Die Sammlungs-Großansicht verwendet eine abgestimmte typografische Hierarchie: Der Kartenname (regulär 17–20 px) führt, Beschreibung und Wertebezeichnungen (12–14 px) bleiben ruhiger, Zahlen (15–17 px) sind leicht hervorgehoben. Der Titel bleibt stets einzeilig; die dekorative Krone entfällt zugunsten seiner nutzbaren Breite. Bei Platzmangel verkleinert sich die Titelschrift zunächst bis auf mindestens 16 px. Erst wenn das nicht reicht, fährt er langsam mit Lesepausen hin und zurück; die Strecke passt sich an Text und Kartenbreite an. Bei reduzierter Bewegung wird er statisch mit Auslassungspunkten gekürzt. Der vollständige Name bleibt im Text und als nativer Titel erhalten. Kompakte Werte-Reihen, dezente Trennlinien und rechtsbündige Zahlen erleichtern den Vergleich. Der Fotograf sowie Exemplar und Gesamtpunkte bleiben als lesbare, nachgeordnete Metadaten erhalten; die Angaben unter der Karte sind an deren Kanten ausgerichtet. Die Beschreibung zeigt bis zu drei Zeilen (zwei bei höchstens 600 px Viewport-Höhe); längere Texte bleiben scrollbar. Bei überhohen Karten lässt sich zusätzlich die Karte vertikal scrollen, während Schließen und die Metadaten außerhalb des Scrollbereichs erreichbar bleiben. Miniaturen und Editor-Vorschau behalten ihre eigene Typografie.

In der nicht editierbaren Großansicht markiert ein Strich auf jeder Werteskala den Originalwert (Skala 0–105): grün bei positivem, rot bei negativem und neutral bei einem Modifikator von 0. Jeder Wert lässt sich per Klick, Touch oder Tastatur aufklappen. Die Details zeigen Originalwert, unveränderten Modifikator, spielbaren Endwert sowie Boni, Abzüge und Netto-Modifikator der gesamten Karte. Ein rechnerisch negativer Wert wird ausdrücklich als spielbare 0 erklärt. Erneutes Aktivieren, Fokuswechsel oder Escape schließt die Erklärung, ohne bei Escape zugleich den Kartendialog zu schließen.

Die rahmenlosen Links-/Rechts-Chevrons springen beim Öffnen einmal kurz nach außen (nicht bei reduzierter Bewegung). Direkt auf der Karte wechselt ein horizontaler Swipe beziehungsweise eine Ziehbewegung von mindestens 50 px zum benachbarten Exemplar; vertikales Scrollen und normale Klicks auf Werte und Zustand bleiben erhalten. Die Karte folgt der horizontalen Geste dezent mit seitlicher Bewegung und leichter Neigung. An den Enden ist die Bewegung gedämpft und der Wechsel stoppt. Bei reduzierter Bewegung entfällt auch diese Rückmeldung; die Swipe-Navigation bleibt aktiv. Der Zustands-Tooltip enthält nur Zustand, Kürzel, Kurzbeschreibung und den tatsächlichen Gesamtmodifikator in Klammern, etwa „Light Played (LP) - Sichtbar gespielt (-8)“. Der Modifikator bleibt im selben Font und wird fett dargestellt: negativ rot, positiv grün, bei 0 neutral. Weitere Erklärungen bleiben ausschließlich in den Wertedetails.

Bei einem erfolgreichen Wechsel verlässt das bisherige Exemplar den Bildschirm in Wischrichtung; anschließend kommt das neue von der gegenüberliegenden Seite und federt in die Mitte. Das gilt auch für Chevron- und Tastaturnavigation. Während dieses Übergangs werden weitere Wechsel ignoriert. Nur abgebrochene, zu kurze oder am Ende blockierte Swipes federn mit demselben Exemplar zurück. Bei reduzierter Bewegung erfolgt der Wechsel sofort.

Die Chevrons zeigen die Wischrichtung: links zum nächsten Exemplar (Swipe nach links), rechts zum vorherigen Exemplar (Swipe nach rechts).

Jedes neu erhaltene Nicht-Editor-Exemplar würfelt für jeden der fünf Quartettwerte unabhängig einen ganzzahligen Modifikator von −5 bis +5. Effektivwert ist `max(0, Basiswert + Modifikator)`; nach oben gibt es keine Begrenzung (bis 105). Auch ein negativen Modifikator, der den sichtbaren Wert auf 0 setzt, bleibt gespeichert und fließt in den Zustand ein. Die Zustände werden aus der Summe der fünf Modifikatoren abgeleitet: Mint ab +20, Near Mint +14 bis +19, Excellent +8 bis +13, Good −7 bis +7, Light Played −13 bis −8, Played −19 bis −14 und Poor bis −20. Die Modifikatoren und der daraus abgeleitete Zustand werden je Exemplar unveränderlich gespeichert; bestehende Nicht-Editor-Exemplare werden bei der Migration einmalig neu ausgewürfelt.

Editor-Kopien (fest zugewiesene Originale des Spielers) sind ausgenommen: Sie behalten die definierten Basiswerte, haben den eigenen Zustand „Editor“ und werden mit dem Lucide-Flag-Symbol markiert. Das Schloss-Siegel „EDITOR · NICHT HANDELBAR“ und die Handelssperre bleiben bestehen. Creator-Kopien tragen weiterhin ein Creator-Siegel; ihre Werte unterliegen wie bei anderen Nicht-Editor-Exemplaren den Zustandswürfen. Der Katalog priorisiert die eigene Editor-Kopie, dann die Creator-Kopie, sonst das neueste eigene Exemplar. Fehlende Karten sind in Miniatur und Großansicht ausgegraut und zeigen kein Zustandssymbol. Zusätzliche Besitz-/Editor-Hinweise unter den Karten entfallen.

Vor dem aktualisierten Frontend müssen die Migrationen `20261023210031_collectible_card_condition.sql`, `20261023212645_creator_copy_mint.sql` und `20261024004811_collectible_stat_modifiers.sql` angewendet sein. Tests: `node --test tests/card-condition.test.mjs`, Datenbanktest (mit vorhandenem Profil und Kartenmotiv eines Fotografen): `supabase db query --linked --file supabase/tests/collectible_card_condition.sql` (vollständig zurückgerollt).

## 🏃 Schnellstart

```bash
# Dependencies installieren
npm install

# Entwicklungs-Server starten
npm run dev

# Build
npm run build
```

### Umgebungsvariablen

Kopiere `.env.example` nach `.env.local` und trage die Projekt-URL und den öffentlichen Publishable Key ein:

```
VITE_SUPABASE_URL=https://dein-projekt.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_dein-key
```

Der bisherige `VITE_SUPABASE_ANON_KEY` bleibt als Fallback unterstützt. Ein gesetzter Publishable Key hat Vorrang. Alle `VITE_*`-Variablen gelangen ins Frontend: Secret Keys, Datenbankpasswörter und persönliche Access Tokens gehören niemals hierhin. `.env.local` bleibt lokal und wird nicht eingecheckt.

### Supabase-Verwaltungszugriff in VS Code

Zielprojekt: `kzibwksmlfoxosmkuhuk`. Die App-Anmeldung ist unabhängig vom Verwaltungszugriff.

**MCP (OAuth):** Die projektgebundene Verbindung steht in [`.mcp.json`](./.mcp.json). Diese Workspace-Root-Konfiguration wird von aktuellen VS-Code-/Copilot-Harness-Sitzungen direkt unterstützt. In VS Code über `Strg+Umschalt+P` → `MCP: List Servers` den Server `supabase` starten, dem Server vertrauen und die angebotene Browser-Anmeldung abschließen. Dabei das Supabase-Konto und die Organisation mit Zugriff auf das Zielprojekt wählen. Falls die Serverliste die neue Datei noch nicht erkennt, `Developer: Reload Window` ausführen und erneut starten. Anschließend im Chat die Supabase-Tools aktivieren und bei Bedarf eine neue Sitzung öffnen. Die Konfiguration erlaubt Schreibzugriffe, entfernt aber keine Tool-Bestätigungen und erweitert nicht die Rechte des angemeldeten Kontos.

**CLI (separate Anmeldung):** Supabase CLI muss installiert sein. Die [VS-Code-Aufgaben](./.vscode/tasks.json) verwenden das separate Profil `matratzen-quartett`, damit ein vorhandener Standard-Login für andere Projekte unverändert bleibt:

1. `Strg+Umschalt+P` → `Tasks: Run Task` → `Supabase: Login`. Im fokussierten Terminal den Dialog starten, im Browser mit dem passenden Konto anmelden und einen gegebenenfalls angezeigten Bestätigungscode ausschließlich im Terminal eingeben.
2. `Supabase: Link project` ausführen. Falls ein Datenbankpasswort abgefragt wird, ausschließlich lokal im Terminal eingeben.
3. `Supabase: List migrations` und `Supabase: Preview migrations` ausführen. Erst nach Abgleich mit dem bestehenden Remote-Schema und der Migrationshistorie `Supabase: Deploy migrations` verwenden.

Die Aufgaben leeren `SUPABASE_ACCESS_TOKEN` nur in ihrem eigenen Prozess, damit ein geerbter Token für ein anderes Konto nicht die persönliche Anmeldung übersteuert. Die globale Umgebung bleibt unverändert. Für manuelle CLI-Aufrufe ebenfalls `--profile matratzen-quartett` angeben und sicherstellen, dass kein fremder `SUPABASE_ACCESS_TOKEN` gesetzt ist. CLI- und MCP-Anmeldung sind getrennt; keine Zugangsdaten in die MCP-Datei oder den Chat kopieren. Zum Ändern geschützter Projekteinstellungen benötigt das Konto entsprechende Administratorrechte; eine Developer-Rolle deckt nicht alle Einstellungen ab.

`Supabase: Deploy Edge Function` fragt den Namen einer vorhandenen Funktion unter `supabase/functions` ab und verwendet serverseitiges Bundling ohne Docker. Für Einreichungen ist `review-submission` vorhanden. Funktions-Secrets werden separat über Supabase verwaltet, nicht im Frontend.

Die generierte [CLI-Konfiguration](./supabase/config.toml) ist zunächst für lokale Entwicklung eingerichtet (Auth-URLs auf Port 5173, kein nicht vorhandenes Seed-Skript). Sie wurde **nicht** auf das gehostete Projekt übertragen. `supabase config push` nicht ungeprüft ausführen: Lokale Standardwerte sollen bestehende Remote-Einstellungen nicht überschreiben. Produktionseinstellungen, kostenpflichtige Änderungen und CI/CD benötigen einen separaten Abgleich; es wurde kein automatischer Deployment-Trigger eingerichtet.

Dokumentation: [Supabase MCP](https://supabase.com/docs/guides/ai-tools/mcp), [VS Code MCP](https://code.visualstudio.com/docs/agent-customization/mcp-servers).

### Registrierung mit eigener E-Mail-Adresse

Über das Profilmenü → „Registrieren“ oder direkt unter `/auth/register` können Nutzer einen Account mit Benutzername, eigener E-Mail-Adresse und Passwort erstellen. Registrierung und Anmeldung (`/auth`) öffnen als Modal über Home, nicht als separate Seite. Home bleibt beim Wechsel zwischen den Dialogen im Hintergrund erhalten. Der Dialog übernimmt Graffiti-Schrift, dunkle Neonflächen und violett-cyanfarbene Akzente der App. Auf kleinen oder niedrigen Displays scrollt der Inhalt innerhalb des Dialogs; Titel und Schließenknopf bleiben erreichbar. Escape, Schließenknopf und Klick auf den Hintergrund führen nach Home zurück. Fokus wird im Modal gehalten und nach dem Schließen zum Profilmenü zurückgegeben. Direkte Auth-Links und Bestätigungslinks bleiben unterstützt. Das Passwort wird zur Kontrolle zweimal eingegeben; Anmeldung und Registrierung sind gegenseitig verlinkt.

Das Profilmenü zeigt Gästen ausschließlich „Anmelden“ und „Registrieren“. Angemeldete Nutzer sehen stattdessen das normale Menü mit Profil, „Meine Einreichungen“ und Benachrichtigungen sowie gegebenenfalls Administration. Maßgeblich ist die aktuelle Anmeldung, nicht ein lokal gespeichertes Profil.

Vorgesehen ist die Registrierung ohne Bestätigungsmail: Nach dem Absenden ist man sofort angemeldet, die E-Mail-Adresse dient nur zum Zurücksetzen des Passworts. „Passwort vergessen?“ (`/auth/reset`) verschickt einen Link; er führt über `/auth` zurück und öffnet `/auth/password`, wo man ein neues Passwort festlegt.

Ist die E-Mail-Bestätigung im Supabase-Projekt noch aktiv, zeigt die App nach dem Absenden eine Bestätigungsansicht mit erneutem Mailversand (60 Sekunden Wartezeit). Der Link in der E-Mail führt nach `/auth` zurück; Supabase übernimmt die Sitzung, anschließend wird das vorhandene Profil geladen. Abgelaufene Links und Auth-Fehler werden angezeigt. Bereits vorhandene Accounts werden in der Bestätigungsansicht bewusst nicht offengelegt.

**Gehostetes Supabase-Projekt:**

1. Unter **Authentication → Sign In / Providers → Email** E-Mail-Anmeldung und neue Registrierungen erlauben und **Confirm email** ausschalten.
2. Unter **Authentication → URL Configuration** die tatsächliche App-URL als Site URL und die exakte Rücksprungadresse `<App-URL>/auth` als Redirect URL hinterlegen. Für lokale Entwicklung beide Varianten `http://localhost:5173/auth` und `http://127.0.0.1:5173/auth` erlauben.
3. Unter **Authentication → Email → SMTP Settings** einen eigenen SMTP-Dienst mit verifiziertem Absender einrichten. Der Supabase-Standardversand ist auf Team-Adressen und derzeit zwei Mails pro Stunde beschränkt: Damit „Passwort vergessen?“ bei beliebigen privaten Adressen ankommt, ist ein eigener SMTP-Dienst erforderlich. SMTP-Passwörter und persönliche Access Tokens niemals in `VITE_*`-Variablen oder im Repository ablegen.
4. Mit einer eigenen echten Adresse registrieren, das Profil prüfen, abmelden und das Passwort über „Passwort vergessen?“ zurücksetzen.

Die CLI verwaltet das Projekt; die Registrierung selbst läuft über `supabase.auth.signUp`, die Anmeldung über `signInWithPassword`, der erneute Versand über `resend`. Vor CLI-Konfigurationsänderungen immer `supabase config --help` und `supabase config push --help` prüfen. Die lokale Konfiguration nicht ungeprüft auf Produktion übertragen; für Remote-Auth-Einstellungen sind passende Verwaltungsrechte erforderlich.

**Lokal mit der Supabase CLI:** `supabase start --help` prüfen, dann `supabase start` ausführen und die lokalen URL-/Publishable-Key-Werte in `.env.local` verwenden. In der lokalen Konfiguration ist die Registrierung ohne E-Mail-Bestätigung aktiv; Mails zum Zurücksetzen des Passworts landen ausschließlich im lokalen Mail-Postfach unter `http://127.0.0.1:54324`. Der Link führt zurück zur App auf Port 5173. Das bestehende Datenbankschema einschließlich des Profil-Triggers muss in der jeweiligen Umgebung vorhanden sein; die Registrierung schreibt keine Profile mit erhöhten Client-Rechten.

Dokumentation: [E-Mail und Passwort](https://supabase.com/docs/guides/auth/passwords), [SMTP für beliebige Empfänger](https://supabase.com/docs/guides/auth/auth-smtp), [Redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls).

#### Bestätigungsmail im App-Design

Die fertige [HTML-Vorlage](./supabase/templates/confirmation.html) übernimmt den dunklen Neon-Look mit violetten und cyanfarbenen Akzenten und „Mattress matters“-Branding ohne Krone. Primäres Logo ist der [gesprayte Schriftzug als transparentes PNG](./public/art/matratzen-quartett-mail-logo.png), aus der App-Schrift Rubik Spray Paint gerendert: einzeilig, um 7 Grad geneigt, in Weiß und Violett. Die Grafik hat 1440 × 348 Pixel für eine maximale Anzeigegröße von 480 × 116 Pixeln und skaliert auf schmalen Displays proportional herunter. Eine kleinere echte Textüberschrift darunter bleibt auch bei blockierten Bildern sichtbar; die dekorative Grafik hat deshalb einen leeren Alternativtext. Die Mail benötigt keinen Webfont.

Der Projektinhaber hat die Nutzungserlaubnis für den Schriftzug bestätigt. Die beiliegende ursprüngliche Font-Lizenzdatei bleibt unverändert; den Nachweis der zusätzlichen Erlaubnis separat aufbewahren.

Der Inhalt startet ohne Eyebrow oder zusätzliche Überschrift direkt mit „Hinter diesem Klick warten nasse Nächte und süße Träume“. Der Bestätigungsbutton übernimmt den dunklen Verlauf, den violetten Neonrand, die Rundung und einen statischen Glow der Home-Container, ohne Animation. Tabellenlayout, Inline-Styles, Ersatzschriften, ein Vorschautext fürs Postfach und ein kopierbarer Ersatzlink halten die Mail auch ohne geladenes Logo bedienbar. Mailprogramme ohne Unterstützung für Verläufe, Schatten oder Rundungen zeigen einen dunklen Button mit violettem Rand; der Bestätigungslink funktioniert auch ohne diese Effekte.

Im gehosteten Projekt unter **Authentication → Email → Templates → Confirm sign up**:

1. Betreff auf `Dein Account wartet | Matratzen Quartett` setzen.
2. Den vollständigen Inhalt von `supabase/templates/confirmation.html` in den HTML-/Source-Editor der Vorlage kopieren und speichern.
3. `{{ .ConfirmationURL }}` und `{{ .SiteURL }}` unverändert lassen. Supabase setzt den sicheren Bestätigungslink und die konfigurierte App-Adresse ein; nicht durch eine feste URL ersetzen.
4. Die App inklusive `public/art/matratzen-quartett-mail-logo.png` deployen. Das Bild wird über `{{ .SiteURL }}/art/matratzen-quartett-mail-logo.png` geladen: Bei Site URL `https://matratzen.app` muss `https://matratzen.app/art/matratzen-quartett-mail-logo.png` öffentlich ohne Anmeldung erreichbar sein. Eine absolute Site URL ohne abschließenden Schrägstrich verwenden; keine relativen Bildpfade, lokalen Dateipfade oder Base64-Bilder in die Mail eintragen.
5. Mit einer eigenen Adresse eine echte Registrierung testen, jeweils mit aktivierten und blockierten Bildern. Vorschau und Mailclient können sich unterscheiden; den Bestätigungslink erst beim eigentlichen Funktionstest öffnen.

Für lokale CLI-Instanzen ist die Vorlage bereits unter `auth.email.template.confirmation` in der [Konfiguration](./supabase/config.toml) eingebunden. Die gehostete Vorlage wurde nicht verändert. Nicht die gesamte lokale Konfiguration auf Produktion übertragen, nur um diese Mailvorlage zu aktualisieren.

Bei Versand über Resend SMTP erstellt weiterhin **Supabase** den Inhalt; Resend liefert die fertige Mail aus. In Resend angelegte Templates werden nicht automatisch verwendet. Link-Tracking für Auth-Mails beim Versandanbieter deaktiviert lassen, damit einmalige Bestätigungslinks nicht umgeschrieben werden.

### Datenbank einrichten

Die Migration `20261017193957_fix_signup_profile_search_path.sql` korrigiert den Profil-Trigger bei der Registrierung: Supabase Auth verwendet `search_path=auth`, deshalb muss die Funktion explizit in `public.profiles` schreiben. Ein unqualifiziertes `INSERT INTO profiles` erzeugt sonst `relation "profiles" does not exist` und den Auth-Fehler `Database error saving new user` (HTTP 500). Die Funktion verwendet einen festen leeren Suchpfad; Benutzername, Avatar und die bisherigen Startwerte bleiben erhalten.

Der [SQL-Regressionstest](./supabase/tests/signup_trigger.sql) prüft die Profilerstellung mit dem Auth-Suchpfad, den E-Mail-Fallback sowie unveränderte geschützte Standardwerte. Er legt nur innerhalb einer zurückgerollten Transaktion Testzeilen an und versendet keine E-Mails. Nach Prüfung des Zielprojekts ausführen:

```powershell
supabase --profile matratzen-quartett db query --linked --file supabase\tests\signup_trigger.sql
```

Ein gegebenenfalls gesetzter fremder `SUPABASE_ACCESS_TOKEN` darf dabei nicht den Projekt-Login übersteuern; siehe die Hinweise zum CLI-Profil oben. Die SQL-Probe prüft den Datenbank-Trigger, nicht die SMTP-Zustellung.

Die SQL-Migrationen stehen in `supabase/migrations/` in numerischer Reihenfolge. Für ein bereits bestehendes Projekt zuerst die Remote-Historie und das Schema abgleichen; bereits manuell ausgeführte SQL-Dateien nicht erneut ausführen. Migrationen nicht ungeprüft auf ein gemeinsam genutztes oder produktives Projekt anwenden:

```bash
# supabase/migrations/001_initial_schema.sql
# supabase/migrations/002_storage.sql
# supabase/migrations/003_update_card_stats.sql
# supabase/migrations/004_secure_game_economy.sql
# supabase/migrations/20261017193957_fix_signup_profile_search_path.sql
# supabase/migrations/20261017202515_card_submissions.sql
# supabase/migrations/20261017212221_manual_card_editor.sql
# supabase/migrations/20261017212724_manual_card_optional_owner.sql
# supabase/migrations/20261018100611_diverse_card_attributes.sql
# supabase/migrations/20261018110014_remove_uncommon_rarity.sql
# supabase/migrations/20261018112044_restore_flecken_stat.sql
```

### Matratzen einreichen, KI-Prüfung und Freigabe

`/submit` verlangt eine Anmeldung und besteht aus zwei bildschirmfüllenden Handyansichten ohne Header oder Schrittanzeige: **Live-Kamera mit Bildausschnitt → Stats, Kartenname und Beschreibung**. Der violette „Kamera“-Button startet die Kamera; das Kamerabild füllt den Viewport. Es gibt weder Galerie-/Dateiupload noch Demo-Einreichungen. Die Kamera benötigt HTTPS (oder localhost) und eine Kameraberechtigung. Nach der Aufnahme lässt sich der Ausschnitt mit einem Finger verschieben und mit zwei Fingern zoomen; zusätzliche Plus-/Minus- und Reset-Buttons sind per Tastatur bedienbar. Er bleibt immer **quadratisch (1:1)**. **Ausschnitt übernehmen** öffnet direkt die zweite Ansicht. Der bestätigte Ausschnitt wird als quadratisches JPEG mit maximal 1600 Pixel Kantenlänge und 5 MB gespeichert; Canvas entfernt dabei ursprüngliche EXIF-Metadaten. Der lila Zurückpfeil führt innerhalb des Flows zurück. Vor dem Upload lässt sich aus derselben Originalaufnahme erneut zuschneiden oder neu fotografieren; nach erfolgreichem Upload bleiben Bildänderungen für diesen Einreichungsversuch gesperrt. Der Aufnahmezeitpunkt bleibt beim Zuschneiden erhalten. Ohne Kamera bleibt die Einreichung gesperrt. Eine Web-App kann manipulierte API-Clients nicht beweissicher als echte Kameraaufnahmen authentifizieren.

Neben den Stats werden nur ein **selbst geschriebener Kartenname (2–80 Zeichen) und eine Beschreibung (10–1000 Zeichen)** eingegeben. Die Stats haben keine Einzelbeschreibungen; nur der Hinweis auf höchstens einen Maximalwert (100) bleibt sichtbar. Die Ansicht passt Abstände und Feldhöhen an den dynamischen Viewport an; bei sehr niedrigen Displays, vergrößerter Schrift oder geöffneter Tastatur bleibt der Inhalt intern scrollbar und der Absenden-Button erreichbar. Die eigenen Texte sind Pflicht und werden getrennt von der Moderationsfassung aufbewahrt. Keine Personen, Kennzeichen, privaten Adressen oder vertraulichen Inhalte aufnehmen. Vor dem Absenden ist die Zustimmung zur Veröffentlichung und KI-Verarbeitung einschließlich Kartenname und Beschreibung erforderlich.

Der Zuschnitt zeigt das aufgenommene Bild über den gesamten Viewport, außerhalb des quadratischen Ausschnitts abgedunkelt. Der gewählte Bereich bleibt klar sichtbar; Erklärtext und hervorgehobenes Raster entfallen. Plus, Minus, Zurücksetzen und Neuaufnahme verwenden ruhige violette Glasflächen mit runden Konturen passend zum Zurückpfeil.

Datenschutz, Fotoveröffentlichung und OpenAI-Prüfung werden gemeinsam **einmal pro Konto und Browser** vor dem ersten Kamerazugriff in einem Modal erklärt und ausdrücklich bestätigt. Die versionierte Zustimmung liegt im lokalen Browserspeicher; Zurücknavigation und weitere Einreichungen zeigen das Modal nicht erneut. Ein anderes Konto, ein anderer Browser, gelöschter Speicher oder eine neue Zustimmungsversion erfordern eine neue Bestätigung. Schließen/„Nicht jetzt“ führt nach Home, ohne Kamera oder Standort zu starten. Bei gesperrtem Browserspeicher wird ein sichtbarer Fehler angezeigt und keine Zustimmung vorgetäuscht. Die Stats-Ansicht enthält weder eine erneute Checkbox noch wiederholte Datenschutz-/KI-Hinweise.

Stadt, Viertel und Land werden nach einer Aufnahme über die Browser-Standortfreigabe und Nominatim ermittelt. Nur auf zwei Nachkommastellen gerundete Koordinaten werden übertragen; genaue Koordinaten und Straßenadressen werden nicht gespeichert. Falls kein Viertel geliefert wird, dient die tatsächliche Stadt/Gemeinde als Fundort. Funddatum ist das UTC-Datum der Aufnahme. Ein separater Zustand der fotografierten Matratze wird nicht erfasst. Für den bestehenden Einreichungsvertrag wird die Beschreibung zusätzlich als Auffälligkeit und der automatisch ermittelte Ort als Umgebung weitergegeben; es werden keine zusätzlichen Beobachtungen erfunden. Bei fehlender Standortfreigabe oder einem Geocoding-Fehler bleibt das Absenden gesperrt und eine sichtbare Wiederholungsaktion wird angeboten.

Der Geocoding-Endpunkt ist ohne App-Neubuild über [public/geocoding.json](./public/geocoding.json) austauschbar (HTTPS, Nominatim-kompatible Antwort). © OpenStreetMap wird in der Ansicht angezeigt. Ergebnisse werden pro geöffnetem App-Kontext gecacht, neue Anfragen dort mit mindestens 1,1 Sekunden Abstand gestartet und nur durch Aufnahmen/Wiederholungsaktionen ausgelöst. **Betriebshinweis:** Die [Nominatim-Nutzungsrichtlinie](https://operations.osmfoundation.org/policies/nominatim/) erlaubt insgesamt höchstens **eine Anfrage pro Sekunde für die gesamte Anwendung**, nicht pro Nutzer. Der öffentliche Dienst ist nur für geringes Aufkommen geeignet; vor parallelem/größerem Betrieb muss der konfigurierbare Endpunkt auf einen zentral gedrosselten/cachenden Proxy oder einen geeigneten eigenen Dienst umgestellt werden. Keine personenbezogenen oder vertraulichen Daten an den Dienst senden.

Die fünf Spielattribute sind in dieser Reihenfolge **Witterung · Flecken · Ambiente · Komfort · Charakter**. Jeder Wert ist ganzzahlig von 0 bis 100; höher gewinnt:

| Attribut | Bewertungsmaßstab |
|---|---|
| Witterung | Sichtbare Spuren von Regen, Sonne und Straßenleben. Hoch bedeutet stark verwittert; Flecken allein belegen keine Witterung. |
| Flecken | Menge, Flächenanteil und Intensität sichtbarer Flecken. Hoch bedeutet viele, große oder intensive Flecken; Muster zählen nicht. Keine Ursachen oder Gesundheitsrisiken erfinden. |
| Ambiente | Besonderheit der Fundszene: Umgebung, Platzierung und absurde Kombinationen. Keine Bewertung von Fotoqualität oder gefährlichen Fundorten. |
| Komfort | Wie intakt, eben und gepolstert die Matratze wirkt. Hoch bedeutet bequem wirkend, nicht sauber; kein Anfassen oder Liegetest. |
| Charakter | Besonderheiten der Matratze selbst: Muster, Form, Konstruktion, ungewöhnliche Reparaturen. Unabhängig von Fundort, Ekel und Seltenheit. |

Die KI bewertet die Achsen unabhängig anhand der **textlichen Fundangaben**, nicht anhand des Fotos. Fehlende Informationen ergeben vorläufig 50 mit ausdrücklichem Unsicherheitshinweis in der Begründung. Neue Matratzen können durch Komfort oder Charakter überzeugen; Verfall ist kein universeller Bonus. Flecken beweisen keine Verwitterung und senken Komfort nicht automatisch: Witterung erfordert beschriebene Wetterspuren, Komfort bewertet Formstabilität und Polsterung. Die Hinweise im Formular und im KI-Prompt verwenden dieselbe zentrale Attributdefinition.

Die neue Migration ergänzt die vier neuen Datenbankspalten und aktualisiert beide Freigabewege. **Altbestand wird nicht semantisch umetikettiert:** Witterung bleibt erhalten, die vier neuen Werte sind vorläufig 50 und werden sichtbar als prüfbedürftig markiert. Alte Datenbankspalten und die früheren Vorschlags-/Endwerte von Einreichungen bleiben als Historie erhalten; bestehende Texte und KI-Ergebnisse bleiben erhalten. Eine manuelle Werteprüfung hebt die Markierung auf. Lokale Demo-Spielstände werden unter Erhalt von Karten, Guthaben und Fortschritt migriert; neue Demo-Karten erhalten voneinander unabhängige Stärken ohne Seltenheitsbonus. Datenbankmigration, Edge Function und Frontend müssen zusammen ausgerollt werden; diese Änderung führt kein automatisches Remote-Deployment aus.

Die Folgemigration `20261018112044_restore_flecken_stat.sql` ersetzt **Format als Spielwert durch Flecken**. Die vorhandene Spalte `stat_flecken` wird wieder aktiv verwendet; archivierte Fleckenwerte von Einreichungen werden wiederhergestellt. Ohne frühere Bewertung gilt vorläufig 50 mit Prüfhinweis. Witterung, Ambiente, Komfort, Charakter, Spielertexte und Besitz bleiben erhalten; Formatwerte werden niemals als Flecken interpretiert. Frühere Formatwerte bleiben ausschließlich als Historie erhalten. Migrierte Karten und Einreichungen sind vor der nächsten Freigabe auch auf die weiterhin geltenden Balancing-Grenzen zu prüfen. Demo-Spielstände werden entsprechend migriert, ohne vorhandene andere Achsen zu überschreiben.

Die Migration `20261017202515_card_submissions.sql` benötigt Migration 004. Sie richtet ein:

- `card_submissions` mit eigenen Vorschlägen, unverändertem KI-Ergebnis samt Stil-/Modellstand, bearbeitbarem Kartenentwurf, Prüfnotiz und Status;
- den privaten Bucket `submission-images`: Spieler lesen nur ihre Fotos, Admins/Moderatoren alle eingereichten Fotos; eingereichte Originale sind für Spieler nicht mehr änder- oder löschbar;
- `card_generation_settings` mit vorläufiger Stilbeschreibung, nur durch Admins änderbar;
- geschützte RPCs und RLS: keine direkten Client-Schreibrechte auf Einreichungsstatus oder Spielkarten; höchstens 10 neue Einreichungen pro Spieler in 24 Stunden;
- eine idempotente Freigabe: erst Bildveröffentlichung, dann Kartenkatalog, genau eine Besitzkopie (`gift`), Profilzähler und Benachrichtigung in einer Datenbanktransaktion.

Die Edge Function `review-submission` verifiziert jede Anmeldung selbst über `auth.getUser`; deshalb ist die vorgeschaltete Legacy-JWT-Prüfung in der lokalen Funktionskonfiguration ausgeschaltet. Service-Role-Key und OpenAI-Key bleiben ausschließlich serverseitig.

**KI aktivieren:** Im Supabase-Dashboard unter **Edge Functions → Secrets** `OPENAI_API_KEY` setzen. Optional `OPENAI_MODEL` setzen, Standard ist `gpt-4.1-mini`; das Modell muss Structured Outputs unterstützen. Niemals einen KI- oder Service-Role-Key als `VITE_*` speichern. Für lokale Funktionen dient [supabase/functions/.env.example](./supabase/functions/.env.example) als Vorlage für die gitignorierte Datei `supabase/functions/.env`.

```powershell
$env:SUPABASE_ACCESS_TOKEN = ''
supabase --profile matratzen-quartett functions deploy review-submission --use-api
```

Nach dem Speichern startet der Client die KI-Prüfung. Ein unterbrochener oder fehlgeschlagener Aufruf lässt den Fund bestehen und kann unter `/submissions` erneut gestartet werden (maximal drei tatsächliche KI-Versuche; ein fehlender API-Key verbraucht keinen Versuch). Eine nach zwei Minuten abgebrochene Verarbeitung darf erneut beansprucht werden. Ohne erfolgreiche KI-Prüfung ist keine Freigabe möglich; es gibt keine vorgetäuschte KI-Antwort.

An OpenAI gehen **nur** der eingereichte Kartenname und Kartentext, Stadt, Fund-Stichpunkte, Stat-Vorschläge, Stilvorgabe, aggregierte Vergleichswerte der letzten maximal 200 freigegebenen Karten sowie Namen und Beschreibungen von höchstens acht dieser Karten als Stilbeispiele – nicht Foto, genauer Fundort, Benutzername oder private Chats.

Die KI **schreibt keine Ersatztexte**: Sie gibt den Spielertext unverändert oder mit notwendigen Rechtschreib-/Grammatikkorrekturen zurück. Bedeutung, Humor, Dialekt und individuelle Wortwahl müssen erhalten bleiben. Die Korrektur wird ausschließlich als Vorschlag im KI-Ergebnis gespeichert; weder die Originalfelder noch die Moderationsfassung werden automatisch überschrieben. Eine getrennte Textbewertung (`text_review.needs_review` mit Begründung) markiert deutliche Stilabweichungen, unpassende Inhalte oder Widersprüche. Auffällige Texte bleiben erhalten, damit die Moderation sie prüfen, korrigieren oder ablehnen kann. Individuelle Texte sind nicht pauschal ein Problem; die Stilvorgabe ist ein Bewertungsmaßstab und kein Umschreibauftrag. Bei alten Einreichungen ohne getrennte Originalfelder prüft die KI die vorhandene Fassung, ersatzweise die Fundbeobachtungen; diese werden nicht nachträglich als Spieleroriginal ausgewiesen.

Die KI liefert außerdem geprüfte Werte und eine separate Balancing-Begründung. Verbindlich für neue Karten: ganzzahlige Stats von 0 bis 100, insgesamt maximal **300 Punkte** und höchstens **ein Wert über 85**. Diese Grenzen werden im Backend und nochmals bei der manuellen Freigabe geprüft.

Über **Profilbild → Meine Einreichungen** sind alle eigenen Einreichungen mit Foto, Status, Funddetails, Stat-Vergleich und Moderationsrückmeldung paginiert sichtbar. Zustände: KI ausstehend, KI prüft, KI fehlgeschlagen, wartet auf Freigabe, Veröffentlichung läuft, freigegeben oder abgelehnt.

Über **Administration → Karten** können bestehende Admins und Moderatoren Entwürfe vor der Freigabe bearbeiten (Name, Text, Stats, Seltenheit und Rückmeldung) oder mit Begründung ablehnen. Veraltete Bearbeitungsstände werden abgewiesen. Nach manueller Zustimmung erhält das Foto eine serverseitig geschützte Kopie unter `card-images/approved/`. Bei einem unterbrochenen Upload bleibt der Status „Veröffentlichung läuft“; die Moderation kann die Veröffentlichung erneut abschließen. Erst nach erfolgreicher Veröffentlichung wird die Karte spielbar und die Besitzkopie vergeben. Doppeltes Freigeben erzeugt keine zweite Karte/Kopie.

Originaltext, KI-Texthinweis und Korrekturvorschlag werden getrennt angezeigt. Nur die Moderation kann den Korrekturvorschlag ausdrücklich in die bearbeitbare Fassung übernehmen; gespeichert wird anschließend über die bestehenden Moderationsaktionen. Das Spieleroriginal bleibt auch nach manuellen Änderungen erhalten.

**Ersten Admin selbst setzen:** Wie vereinbart wird kein Konto automatisch hochgestuft. Im Supabase SQL Editor mit dem eigenen registrierten Benutzernamen ausführen, anschließend das Profil neu laden:

```sql
UPDATE public.profiles SET is_admin = TRUE WHERE username = '<dein Benutzername>';
```

Über **Administration → Einstellungen** kann der Admin später eine allgemeine Stilbeschreibung und freigegebene, anonymisierte WhatsApp-Beispiele ergänzen. Keine vollständigen privaten Chats importieren. Die Stilvorgabe wird an OpenAI gesendet; Änderungen gelten nur für zukünftige KI-Prüfungen.

Angemeldete Spieler sehen in `/collection` den echten freigegebenen Supabase-Katalog und ihren tatsächlichen Besitz, einschließlich der Belohnungskopie. Gäste sehen denselben Katalog mit den Karten, die sie in diesem Browser aufgedeckt haben.

**Validierung:**

```powershell
npm run test:cards
supabase --profile matratzen-quartett db query --linked --file supabase\tests\card_attributes.sql
supabase --profile matratzen-quartett db query --linked --file supabase\tests\card_submissions.sql
npm run build
npm run lint
```

Die SQL-Probe verwendet ausschließlich reservierte Testkonten und einen abschließenden Rollback. Sie prüft unter anderem Fremdzugriff, geschützte Status-/Kartenänderungen, KI-Claim, manuelle Bearbeitung, Balancing-Grenzen, Freigabe, Ablehnung und einmalige Kartengutschrift. Sie sendet keine Bilder oder Inhalte an OpenAI.

Schema, Migration 004 und Edge Function wurden am 17.10.2026 im verknüpften Projekt „Matratzen Quartett“ eingerichtet und die SQL-Probe dort erfolgreich ausgeführt. Der echte OpenAI-Aufruf benötigt weiterhin das vom Betreiber einzurichtende Secret. Die Supabase Advisors melden keine Hinweise für die neuen Einreichungstabellen/-funktionen. Bestehende Hinweise betreffen unter anderem [die Leaderboard-View](https://supabase.com/docs/guides/database/database-linter?lint=0010_security_definer_view), [aufrufbare privilegierte RPCs](https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable) (bei den Economy-RPCs bewusst mit Anmeldung und Besitzprüfung) und [den Passwortschutz](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection); diese sind kein Bestandteil dieser Änderung.

### Manueller Karteneditor und verknüpfte Besitzer

Admins und Moderatoren sehen im Profilmenü unterhalb eines Trennstrichs den Abschnitt **Verwaltung** mit **Administration** und **Manueller Karteneditor** (`/admin/cards`). Gäste, normale Spieler und gesperrte Konten erhalten keinen Editorzugriff; die Berechtigungen werden auch serverseitig geprüft.

Der Editor ermöglicht:

- PNG- und JPG/JPEG-Dateien bis **5 MB** auszuwählen; die Oberfläche prüft Dateisignatur, MIME-Typ und Dekodierbarkeit und verlangt einen bestätigten Bildausschnitt;
- ausschließlich quadratische Ausschnitte (1:1) per Ziehen oder per tastaturbedienbaren Reglern zu verschieben und zu zoomen; Vorschau und PNG-Export bleiben auch nach dem Zurücksetzen quadratisch, auch bestehende Kartenbilder lassen sich neu zuschneiden;
- Name, Beschreibung, Fundort, Stadt, Land, Seltenheit, alle fünf Stats und optionale Notizen manuell zu setzen;
- einen registrierten, nicht gesperrten Spieler nach Benutzername zu suchen und optional als Besitzer auszuwählen;
- zuvor im Editor erstellte Karten paginiert wiederzufinden und zu bearbeiten.

**Speichern veröffentlicht die Karte direkt**, ohne Kamera- oder KI-Prüfung. Der bestehende Spielereinreichungsablauf bleibt unverändert. Die Balancing-Grenzen gelten auch hier: maximal 300 Gesamtpunkte, höchstens ein Wert über 85, jeder Stat ganzzahlig von 0 bis 100. Änderungen an Text, Bild und Werten betreffen alle Kopien dieser Karte. Der anlegende Admin/Moderator wird als Ersteller hinterlegt; ein Besitzerwechsel ändert diese Urheberschaft nicht. Manuelle Erstellung zählt nicht als fotografischer Spielerbeitrag.

**Die optionale Besitzkopie ist fest mit dem Editor-Eintrag verbunden:**

| Editor-Aktion | Wirkung |
|---|---|
| Kein Besitzer gesetzt | Die Karte ist im Katalog, es wird keine Besitzkopie vergeben. |
| Besitzer A auswählen | A erhält genau eine verknüpfte Kopie. |
| Erneut mit Besitzer A speichern | Dieselbe Kopie bleibt bestehen; keine zusätzliche Kopie. |
| Von A zu B wechseln | Genau die verknüpfte Kopie wird A entzogen und B zugeordnet; Favoritenstatus wird zurückgesetzt. |
| Besitzer leeren | Nur die verknüpfte Kopie wird entfernt; die Karte bleibt im Katalog. |

Andere Kopien derselben Karte, beispielsweise freigeschaltete, bleiben bei jedem Besitzerwechsel unverändert. Die verknüpfte Editor-Kopie ist **nicht handelbar**; Datenbankregeln verhindern Verkaufsangebote, das Entfernen der Editor-Verknüpfung durch Spieler und das Einfügen in Tauschgeschäfte. In der Sammlung wird diese Kopie entsprechend gekennzeichnet. Normale Kopien bleiben davon unberührt.

Die Migrationen `20261017212221_manual_card_editor.sql` und `20261017212724_manual_card_optional_owner.sql` wurden im verknüpften Supabase-Projekt eingerichtet. `manual_card_entries` verknüpft jede manuelle Karte mit einer eindeutigen `user_cards.manual_entry_id`. Der geschützte RPC `save_manual_card` speichert Kartendaten, Besitzwechsel, Sammlungszähler und Benachrichtigungen atomar. Eine Versionsnummer verhindert das Überschreiben parallel bearbeiteter Stände; bei Konflikten den Editor schließen, **Liste neu laden** wählen und den aktuellen Eintrag erneut öffnen. Auch nach unklarem Netzwerkfehler erst den gespeicherten Stand prüfen, statt eine zweite Karte anzulegen.

Die bestätigten Ausschnitte liegen als PNGs im öffentlichen Bucket `manual-card-images`, auch bei einer JPG/JPEG-Quelldatei. Die Umwandlung im Browser entfernt Metadaten, erhält PNG-Transparenz und begrenzt die Ausgabe auf maximal 1600 Pixel Kantenlänge und 5 MB; bei zu großer PNG-Ausgabe wird die Auflösung weiter reduziert. Der bestehende PNG-Speichervertrag bleibt unverändert, eine zusätzliche Supabase-Migration ist dafür nicht nötig. Vor dem Speichern bleibt die ausgewählte Originaldatei für erneutes Zuschneiden erhalten; Abbrechen verändert weder den bestätigten Ausschnitt noch die Besitzzuordnung. Nur Admins und Moderatoren dürfen neue Dateien hochladen. Bilder sind nach dem Upload unveränderlich; ein Bildwechsel erzeugt einen neuen Dateipfad. Ältere beziehungsweise nach Abbruch ungenutzte Uploads werden nicht automatisch gelöscht. Keine privaten Daten und nur eigene oder zur Verwendung freigegebene Bilder hochladen. Es wird kein OpenAI-Key für diesen Editor benötigt.

`npm run test:images` prüft die Ausschnittkoordinaten, Randfälle, Dateitypvalidierung, Ausgabeformate und Größenbegrenzungen (Node.js 22.18+ mit TypeScript-Type-Stripping erforderlich).

Die lokale und gehostete SQL-Probe prüft Zugriffsschutz, Erstellung ohne Besitzer, Vergabe, wiederholtes Speichern, Besitzerwechsel, Leeren des Besitzers, nicht handelbare Editor-Kopien, unveränderte normale Kopien, Balancing und veraltete Bearbeitungsstände. Alle Testdaten werden zurückgerollt:

```powershell
$env:SUPABASE_ACCESS_TOKEN = ''
supabase --profile matratzen-quartett db query --linked --file supabase\tests\manual_card_editor.sql
npm run build
npm run lint
```

---

## 📁 Projektstruktur

```
src/
├── components/
│   ├── ui/           # shadcn/ui Basis-Komponenten
│   ├── layout/       # Gemeinsames Layout und Profilmenü
│   ├── cards/        # CardDisplay (mit Rarity-VFX)
│   ├── deck/         # DeckPanel (Lobby) und DeckBuilder
│   ├── room/         # Lobby, Spiel und Ergebnis
│   └── unlock/       # Freigeschaltete Karte aufdecken
├── pages/
│   ├── HomePage.tsx
│   ├── AuthPage.tsx
│   ├── CollectionPage.tsx
│   ├── DecksPage.tsx
│   ├── RoomPage.tsx
│   ├── ProfilePage.tsx
│   ├── NotificationsPage.tsx
│   └── AdminPage.tsx
├── hooks/
│   ├── use-auth.ts
│   └── use-toast.ts
├── store/
│   ├── auth-store.ts   # Zustand Auth Store
│   └── app-store.ts    # Globaler App State
├── lib/
│   ├── supabase.ts     # Supabase Client
│   └── utils.ts        # Helper-Funktionen (cn, etc.)
└── types/
    ├── index.ts         # Domain-Typen
    └── database.ts      # Supabase DB-Typen
supabase/
└── migrations/
    └── 001_initial_schema.sql
PRD.md                   # Vollständiges Product Requirement Document
```

---

## 🗄️ Datenbankschema

Vollständige Dokumentation: **[PRD.md](./PRD.md)**

Kernentitäten:
- `profiles` – User-Profile
- `cards` – Matratzen-Karten mit 5 Stats (Witterung, Flecken, Ambiente, Komfort, Charakter)
- `user_cards` – Sammlungs-Junction-Tabelle
- `deck_cards` – Eigene Karten, die das Standarddeck erweitern
- `game_rooms` / `game_rewards` – Räume und die Karte je beendeter Partie
- `notifications` – In-App-Benachrichtigungen

---

## 🎨 Seltenheits-VFX

Es gibt ausschließlich **Gewöhnlich, Selten, Episch und Legendär**. Die frühere Stufe „Ungewöhnlich“ wird in Karten, Einreichungen und Erfolgen mit „Gewöhnlich“ zusammengeführt. Karten-IDs, Besitzkopien, Werte und Fortschritt bleiben erhalten. Die Migration ersetzt auch den Datenbank-Enum.

| Seltenheit | Farbe | Effekt |
|---|---|---|
| Gewöhnlich | Grau | Dezenter Border |
| Selten | Blau | Blauer Glow + Shimmer |
| Episch | Lila | Lila Glow + Gradient |
| Legendär | Gold | Pulsierender Glow + Partikel |

---

## 📊 Skalierung

| Nutzer | Infrastruktur |
|---|---|
| 100 | Supabase Free + Vercel |
| 1.000 | Supabase Pro + Connection Pooling |
| 10.000 | Supabase Team + Read Replicas + Redis |
| 100.000 | Supabase Enterprise + Sharding + CDN |

---

## 📄 Dokumentation

Ursprüngliches PRD: **[PRD.md](./PRD.md)**. Booster, Münzen, Handel, Rangliste und Achievements daraus sind gestrichen; es gilt der Core Gameloop oben.

Enthält: Systemarchitektur, Datenbankschema, API-Endpunkte, Komponenten-Hierarchie, User Flows, Moderationssystem, Sicherheitskonzept, Anti-Cheat, Skalierungsstrategie.

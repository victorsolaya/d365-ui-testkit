import type { LanguagePack } from ".";
import { countSentences, filterSentences, waitPatterns, webSentences, withConstants } from "../patterns";
import type { StepPattern } from "../types";

// Longer alternatives come first where a shorter one is their prefix. "ß" is not folded, so both spellings are listed.

const YOU = "[ (sie|ich)]";
const CHECK_VERBS = "(überprüfe|überprüfen|prüfe|prüfen|kontrolliere|kontrollieren|verifiziere|verifizieren|stelle sicher|sicherstellen|erwarte|erwarten|sieh|sehe)";
const DIALOG_WORD = "(bestätigungsdialog|dialogfeld|dialogfenster|dialog|popup|pop-up|meldung|bestätigung)";
const SUBGRID_WORD = "(unterraster|unterrasters|subgrid|subgrids|teilraster|teilrasters)";
const LIST_WORD = "(liste|raster|ansicht|tabelle)";
const TAB_WORD = "(registerkarte|karteikarte|reiter|tab)";

const DE = {
    open: `((öffne|öffnen|öffnet)${YOU}|(gehe|gehen|geht|navigiere|navigieren|navigiert)${YOU} (zum|zur|zu))`,
    /** In front of main clauses */
    check: `[${CHECK_VERBS}${YOU}[:] ]`,
    /** In front of subordinate clauses with the verb at the end, which "wait until" uses without any words in front */
    checkThat: `[${CHECK_VERBS}${YOU}[,] (dass|ob) ]`,
    be: "(ist|sind|bleibt|wird)",
    modal: "(soll|sollte|muss|darf)",
    atEnd: "(ist|sind|bleibt|wird|sein (soll|sollte|muss|darf))",
    field: "~[feld |feldes |spalte |attribut ]",
    valueOf: "[~wert (von|des|vom) ]",
    subgrid: `~[${SUBGRID_WORD.slice(1, -1).split("|").map(word => `${word} `).join("|")}]`,
    subgridWord: `~${SUBGRID_WORD}`,
    list: `~${LIST_WORD}`,
    ofList: `[ [(in|aus|von) ]~${LIST_WORD}]`,
    dialog: `~${DIALOG_WORD}`,
    api: "(über|per|mit|via) ~(web api|web-api|webapi|api)",
    records: "(datensätze|datensatz|zeilen|zeile|einträge|eintrag)",
    refresh: `(aktualisiere|aktualisieren|aktualisiert)${YOU}`,
    notification: "(fehlerbenachrichtigung|warnbenachrichtigung|benachrichtigung|fehlermeldung|fehler|warnung|hinweis|toast)",
    remember: "(merke dir|merke mir|merke|merken|speichere|speichern|notiere|notieren)"
};

/** "X ist leer", "X soll leer sein" and "..., dass X leer ist". The negation includes its trailing space. */
const sentences = (subject: string, predicate: string, negation = ""): Array<string> => [
    `${DE.check}${subject} ${DE.be} ${negation}${predicate}`,
    `${DE.check}${subject} ${DE.modal} ${negation}${predicate} sein`,
    `${DE.checkThat}${subject} ${negation}${predicate} ${DE.atEnd}`
];

const NOT = "(nicht mehr|nicht) ";

type State = [positive: string, negative: string, words: string, opposite?: string];

const states = (subject: string, list: Array<State>): Array<StepPattern> => list.flatMap(([positive, negative, words, opposite]) => [
    ...withConstants({ state: negative }, ...sentences(subject, words, NOT)),
    ...withConstants({ state: positive }, ...sentences(subject, words)),
    ...(opposite ? [
        ...withConstants({ state: positive }, ...sentences(subject, opposite, NOT)),
        ...withConstants({ state: negative }, ...sentences(subject, opposite))
    ] : [])
]);

const VISIBILITY: State = ["visible", "hidden", "(sichtbar|eingeblendet|angezeigt|verfügbar)", "(ausgeblendet|unsichtbar|verborgen)"];

const FIELD_STATES: Array<State> = [
    VISIBILITY,
    ["editable", "locked", "(bearbeitbar|entsperrt|aktiviert|änderbar)", "(gesperrt|schreibgeschützt|deaktiviert)"],
    ["required", "notRequired", "(geschäftlich erforderlich|erforderlich|ein pflichtfeld|verpflichtend|obligatorisch)"],
    ["optional", "notOptional", "optional"],
    ["recommended", "notRecommended", "(geschäftlich empfohlen|empfohlen)"],
    ["empty", "notEmpty", "leer", "(ausgefüllt|befüllt|gefüllt)"]
];

const HAVE = "(hat|haben|enthält|enthalten|zeigt|zeigen)";

const COUNT_WORDS = {
    min: "(mindestens|wenigstens|minimal)", max: "(höchstens|maximal|bis zu|nicht mehr als)", more: "mehr als", less: "weniger als",
    exact: "[genau ]", none: `${HAVE} (keine|keinen) ${DE.records}`, empty: "leer"
};

const counts = (subject: string, emptySubject: string): Array<StepPattern> => {
    const have = HAVE;
    const words = COUNT_WORDS;
    const final = `${DE.checkThat}${subject}`;
    const amounts: Array<[mode: string, words: string]> = [["min", words.min], ["max", words.max], ["more", words.more], ["less", words.less], ["exact", words.exact.trim()]];

    return [
        ...countSentences({ ...words, be: DE.be, have, records: DE.records }, `${DE.check}${subject}`, `${DE.check}${emptySubject}`),
        ...withConstants({ mode: "exact", count: "0" }, `${final} (keine|keinen) ${DE.records} ${have}`, `${DE.checkThat}${emptySubject} leer ${DE.atEnd}`),
        ...amounts.flatMap(([mode, amount]) => withConstants({ mode }, `${final} ${amount}${mode === "exact" ? "" : " "}{count#} ${DE.records} ${have}`))
    ];
};

const FILTERS: Array<[operator: string, words: string]> = [
    ["not-null", "[(der|die|das) ](mit daten|mit einem wert|mit wert|nicht leer ist|einen wert hat|ist nicht leer|nicht leer)"],
    ["null", "[(der|die|das) ](ohne daten|ohne wert|leer ist|keinen wert hat|ist leer|leer)"],
    ["not-like", "[(der|die|das) ](enthält nicht|nicht enthält) {values*}"],
    ["not-like", "[(der|die|das) ]{values+} nicht enthält"],
    ["not-like", "[(der|die|das) ]nicht {values+} enthält"],
    ["like", "[(der|die|das) ](enthält|mit dem text) {values*}"],
    ["like", "[(der|die|das) ]{values+} enthält"],
    ["begins-with", "[(der|die|das) ](beginnt mit|fängt an mit) {values*}"],
    ["begins-with", "[(der|die|das) ]mit {values+} beginnt"],
    ["ends-with", "[(der|die|das) ](endet mit|endet auf) {values*}"],
    ["ends-with", "[(der|die|das) ](mit|auf) {values+} endet"],
    ["on-or-after", "(seit dem|seit|ab dem|ab|von) {values*}"],
    ["on-or-before", "(bis zum|bis) {values*}"],
    ["gt", "[(der|die|das) ][ist ](größer als|grösser als|mehr als|über) {values*}"],
    ["lt", "[(der|die|das) ][ist ](kleiner als|weniger als|unter) {values*}"],
    ["ne", "[(der|die|das) ]nicht {values+} ist"],
    ["ne", "[(der|die|das) ](ist nicht|ungleich|nicht gleich|nicht) {values*}"],
    ["eq", "[(der|die|das) ](ist gleich|ist|gleich|am) {values*}"],
    ["eq", "(der|die|das) {values+} ist"],
    ["eq", "{values!}"]
];

const SAVE = `(speichere|speichern|speichert)${YOU}`;
const DUPLICATES = "~[möglichen |mögliche ](duplikate|duplikaten|dubletten|duplikatwarnung|duplikaterkennung)";
const CLICK = `(klicke|klicken|klickt|klick|drücke|drücken|drück|betätige|betätigen)${YOU}[ auf]`;
const BUTTON = "(schaltfläche|button|befehl|knopf)";
const CHOOSE = `(wähle|wählen|wähl)${YOU}`;
const SEARCH = `(suche|suchen|sucht)${YOU}[ nach]`;
const ADD = `(füge|fügen)${YOU}`;
const NEW = "(neuen|neues|neuer|neue)";
const RECORD_SUFFIX = "[(| |-)(formular|datensatz)]";

const DE_WEB = webSentences({
    on: { website: "(auf|in|im) ~(website|webseite|portal)", custom: "(auf|in) ~(benutzerdefinierten seite|canvas-app|canvas app)", dialog: `(in|im) ${DE.dialog}`, screen: "(auf|am) ~bildschirm" },
    upload: `(lade|laden)${YOU} {file!} (mit|in|bei|über) ~[schaltfläche |feld ]{name!} hoch`,
    click: `(klicke|klicken|drücke|drücken|wähle|wählen|öffne|öffnen)${YOU}[ auf] ~[schaltfläche |link |registerkarte ]`,
    set: [`(setze|setzen|fülle|füllen)${YOU} ~[feld ]{field+} (auf|mit) {value*}`, `(gib|geben|schreibe|schreiben|wähle|wählen)${YOU} {value+} (in|bei|für|als) ~[feld ]{field!}[ ein| aus]`],
    shown: "(wird angezeigt|ist sichtbar|erscheint|ist zu sehen|sehe ich)",
    notShown: "(wird nicht angezeigt|ist nicht sichtbar|erscheint nicht|ist nicht zu sehen)",
    is: "(ist|soll sein|hat den wert)",
    page: { contains: `${DE.check}(die seite|der bildschirm) (enthält|zeigt)`, containsNot: `${DE.check}(die seite|der bildschirm) (enthält|zeigt) nicht` }
});

export const de: LanguagePack = {
    "data.create": {
        description: "Legt einen Datensatz direkt über die Web API an, was viel schneller ist als über die Oberfläche. Die Spalten sind logische Namen. Mit „als <name>“ lässt er sich später als {{name}} verwenden.",
        patterns: [
            `(erstelle|erstellen|erzeuge|erzeugen|lege)${YOU} ~{entity+} ${DE.api}[ mit ~folgenden (werten|daten)] als {name}[ an]`,
            `(erstelle|erstellen|erzeuge|erzeugen|lege)${YOU} ~{entity+} ${DE.api}[ mit ~folgenden (werten|daten)][ an]`,
            `~{entity+} ${DE.api}[ mit ~folgenden (werten|daten)] als {name} (erstellen|anlegen|erzeugen)`,
            `~{entity+} ${DE.api}[ mit ~folgenden (werten|daten)] (erstellen|anlegen|erzeugen)`
        ],
        examples: ["Erstelle eine Firma über die API als Kunde"]
    },
    "data.delete": {
        description: "Löscht einen gemerkten Datensatz über die Web API. Schlägt nicht fehl, wenn er schon weg ist.",
        patterns: [
            `(lösche|löschen|löscht|entferne|entfernen)${YOU} ~[datensatz ]{record!} ${DE.api}`,
            `~[datensatz ]{record!} ${DE.api} (löschen|entfernen)`
        ],
        examples: ["Lösche {{kunde}} über die API"]
    },
    "variables.define": {
        description: "Definiert eine Variable, die in späteren Schritten als {{name}} verwendet werden kann.",
        patterns: [
            `(definiere|definieren|setze|setzen)${YOU} ~variable {name} (als|auf|=) {value*}`,
            "~variable {name} (als|auf) {value+} (definieren|setzen)"
        ],
        examples: ["Definiere die Variable firma als \"Contoso {{random}}\""]
    },
    "variables.rememberRecord": {
        description: "Merkt sich den gerade geöffneten Datensatz, um ihn wieder zu öffnen, in Nachschlagefeldern zu verwenden oder zu löschen.",
        patterns: [
            `${DE.remember}${YOU}[ sich] ~(aktuellen datensatz|datensatz-id|datensatz id|datensatz|id) als {name}`,
            "~(aktuellen datensatz|datensatz-id|datensatz id|datensatz|id) als {name} (merken|speichern|notieren)"
        ],
        examples: ["Merke dir den Datensatz als Kunde"]
    },
    "variables.rememberValue": {
        description: "Merkt sich den aktuellen Wert eines Feldes als Variable.",
        patterns: [
            `${DE.remember}${YOU}[ sich] ${DE.valueOf}${DE.field}{field+} als {name}`,
            `${DE.valueOf}${DE.field}{field+} als {name} (merken|speichern|notieren)`
        ],
        examples: ["Merke dir den Wert von Firmenname als Firma"]
    },
    "other.screenshot": {
        description: "Macht einen Screenshot der ganzen Seite.",
        patterns: [
            `(mache|machen|macht|mach|erstelle|erstellen|nimm)${YOU} ~(screenshot|bildschirmfoto|bildschirmaufnahme)[ (als|namens|mit dem namen|mit namen) {name+}][ auf]`,
            "~(screenshot|bildschirmfoto|bildschirmaufnahme)[ (als|namens) {name+}] (machen|erstellen|aufnehmen)"
        ],
        examples: ["Mache einen Screenshot", "Mache einen Screenshot als \"firma-gespeichert\""]
    },
    "wait.time": {
        description: "Wartet eine feste Zeit. Selten nötig, da jeder Schritt bereits wartet, bis D365 nichts mehr zu tun hat.",
        patterns: [
            ...withConstants({ unit: "ms" }, `(warte|warten|wartet|pausiere|pausieren)${YOU} {amount#} (millisekunden|millisekunde|ms)`, "{amount#} (millisekunden|millisekunde|ms) warten"),
            `(warte|warten|wartet|pausiere|pausieren)${YOU} {amount#} (sekunden|sekunde|sek|s)`,
            "{amount#} (sekunden|sekunde|sek|s) warten"
        ],
        examples: ["Warte 2 Sekunden"]
    },
    "wait.idle": {
        description: "Wartet, bis D365 alle ausstehenden Arbeiten erledigt hat.",
        patterns: [
            `(warte|warten|wartet)${YOU}[,] bis ~(anwendung|app|seite|formular|system|datensatz|alles) (vollständig geladen|fertig geladen|geladen|bereit|fertig) (ist|wurde|hat)`,
            `(warte|warten|wartet)${YOU} (auf das laden|bis alles geladen ist)`
        ],
        examples: ["Warte, bis das Formular bereit ist"]
    },
    "wait.until": {
        description: "Wartet, bis eine Prüfung zutrifft, z. B. bei Flows, Workflows und asynchronen Plug-ins. Ohne Zeitangabe bis zu einer Minute.",
        patterns: waitPatterns(`(warte|warten|wartet)${YOU}[,] bis {condition*}`, ["(für höchstens|für maximal|höchstens|maximal)", "(bis zu|max|für|innerhalb von)"], "(minuten|minute|min)", "(sekunden|sekunde|sek|s)"),
        examples: ["Warte, bis Status \"Genehmigt\" ist (bis zu 2 Minuten)", "Warte, bis das Unterraster Kontakte 2 Datensätze hat"]
    },
    "users.switch": {
        description: "Macht als anderer Testbenutzer weiter, dessen Sitzung mit npx d365-test login --as gespeichert wurde.",
        patterns: [
            `(melde dich|melde mich|logge dich|logge mich)${YOU} als ~[benutzer ]{user+}[ (an|ein)]`,
            "(wechsle|wechseln) (zu|zum) ~benutzer {user+}",
            "(fahre|mache|arbeite) als ~[benutzer ]{user+} (fort|weiter)",
            "als ~[benutzer ]{user+} (fortfahren|weitermachen|anmelden)",
            "als ~[benutzer ]{user+}"
        ],
        examples: ["Als Vertriebsmitarbeiter", "Fahre als \"Vertriebsleiter\" fort"]
    },
    "dialog.closeHints": {
        description: "Schließt Hinweise auf neue Funktionen und andere Meldungen von Microsoft, die die App verdecken. Wartet einige Sekunden darauf und macht nichts, wenn es keine gibt.",
        patterns: [`(schließe|schliesse|schließen|schliessen)${YOU} ~(hinweise|meldungen|tipps) von microsoft`],
        examples: ["Schließe die Hinweise von Microsoft"]
    },
    "keys.press": {
        description: "Drückt eine Taste oder eine Kombination wie Strg+S, dort wo der Cursor steht.",
        patterns: [`(drücke|drücken)${YOU} ~taste {key*}`],
        examples: ["Drücke die Taste Enter"]
    },
    "dialog.confirm": {
        description: "Bestätigt den Dialog.",
        patterns: [
            `(bestätige|bestätigen|akzeptiere|akzeptieren)${YOU} ${DE.dialog}`,
            `${DE.dialog} (bestätigen|akzeptieren)`,
            `${CLICK} ~(ok|ja|bestätigen) (im|in) ${DE.dialog}`
        ],
        examples: ["Bestätige den Dialog"]
    },
    "dialog.cancel": {
        description: "Bricht den Dialog ab.",
        patterns: [
            `(brich|breche|brechen)${YOU} ${DE.dialog} ab`,
            `(schließe|schliesse|verwirf|verwerfe)${YOU} ${DE.dialog}`,
            `${DE.dialog} (abbrechen|schließen|schliessen|verwerfen|ablehnen)`,
            `${CLICK} ~(abbrechen|nein) (im|in) ${DE.dialog}`
        ],
        examples: ["Brich den Dialog ab"]
    },
    "navigation.openApp": {
        description: "Öffnet eine App.",
        patterns: [
            `${DE.open} ~(anwendung|app) {app+}`,
            `(wechsle|wechseln)${YOU} (zur|zu|in die) ~(anwendung|app) {app+}`,
            "~(anwendung|app) {app+} öffnen",
            `${DE.open} ~{app+} (anwendung|app)`
        ],
        examples: ["Öffne die App \"Vertriebshub\""]
    },
    "navigation.cancelQuickCreate": {
        description: "Schließt die Schnellerfassung ohne zu speichern und verwirft die Eingaben.",
        patterns: [
            "~(schnellerfassungsformular|schnellerfassung|schnellerstellung) (abbrechen|schließen|verwerfen)",
            `(schließe|schließen|verwirf|verwerfen|beende|beenden)${YOU} ~(schnellerfassungsformular|schnellerfassung|schnellerstellung)`,
            "(brich|breche)[ ich] ~(schnellerfassungsformular|schnellerfassung|schnellerstellung) ab"
        ],
        examples: ["Schließe die Schnellerfassung"]
    },
    "checks.quickCreate": {
        description: "Prüft, ob die Schnellerfassung einer Tabelle offen ist, und wartet darauf.",
        patterns: [`${DE.check}~(schnellerfassung|schnellerstellung) (für|von) ~{entity+} ist (geöffnet|offen)`, `${DE.checkThat}~(schnellerfassung|schnellerstellung) (für|von) ~{entity+} (geöffnet|offen) ist`],
        examples: ["Die Schnellerfassung für Kontakt ist geöffnet"]
    },
    "navigation.quickCreate": {
        description: "Öffnet die Schnellerfassung für eine Tabelle.",
        patterns: [
            "~(schnellerfassung|schnellerstellung) (für|von) ~{entity+} (öffnen|starten)",
            `(öffne|öffnen|starte|starten|nutze|verwende)${YOU} ~(schnellerfassungsformular|schnellerfassung|schnellerstellung) (für|von) ~{entity+}`,
            "(schnellerfassung|schnellerstellung) [(für|von) ]~{entity+}"
        ],
        examples: ["Öffne die Schnellerfassung für Kontakt"]
    },
    "navigation.openRememberedRecord": {
        description: "Öffnet einen gemerkten Datensatz.",
        patterns: [`${DE.open} ~datensatz {record!}`, "~datensatz {record!} öffnen"],
        examples: ["Öffne den Datensatz {{kunde}}"]
    },
    "navigation.openView": {
        description: "Wechselt zu einer Ansicht.",
        patterns: [
            `(öffne|zeige|wechsle (zur|zu|auf)|gehe zur)${YOU} ~ansicht {view!}[ (von|für|der) ~{entity+}][ an]`,
            `(öffne|zeige|wechsle (zur|zu|auf)|gehe zur)${YOU} ~{view!} ansicht[ (von|für|der) ~{entity+}]`,
            "[(zur|zu der) ]~ansicht {view!}[ (von|für|der) ~{entity+}] (wechseln|öffnen|anzeigen)"
        ],
        examples: ["Wechsle zur Ansicht \"Aktive Firmen\"", "Öffne die Ansicht \"Aktive Firmen\" der Firmen"]
    },
    "grid.search": {
        description: "Sucht in der Liste.",
        patterns: [
            `${SEARCH} {text+} in ${DE.list}`,
            `(suche|suchen|sucht)${YOU} in ${DE.list} nach {text+}`,
            `[nach ]{text+} in ${DE.list} suchen`
        ],
        examples: ["Suche \"Contoso\" in der Liste"]
    },
    "grid.sort": {
        description: "Sortiert die Liste nach einer Spalte.",
        patterns: [
            ...withConstants({ direction: "descending" },
                `(sortiere|sortieren|sortiert)${YOU} ${DE.list} nach ~[spalte ]{column+} (absteigend|in absteigender reihenfolge)`,
                `${DE.list} nach ~[spalte ]{column+} (absteigend|in absteigender reihenfolge) sortieren`),
            ...withConstants({ direction: "ascending" },
                `(sortiere|sortieren|sortiert)${YOU} ${DE.list} nach ~[spalte ]{column+}[ (aufsteigend|in aufsteigender reihenfolge)]`,
                `${DE.list} nach ~[spalte ]{column+}[ (aufsteigend|in aufsteigender reihenfolge)] sortieren`)
        ],
        examples: ["Sortiere die Liste nach Firmenname", "Sortiere die Liste nach Firmenname absteigend"]
    },
    "grid.clearFilter": {
        description: "Entfernt den Filter einer Spalte.",
        patterns: [
            `(entferne|entfernen|lösche|löschen|hebe)${YOU} ~filter (von|für|auf|der spalte|bei) ~[spalte ]{column+}[ auf]`,
            "~filter (von|für|auf|der spalte|bei) ~[spalte ]{column+} (entfernen|löschen|aufheben)"
        ],
        examples: ["Entferne den Filter von Firmenname"]
    },
    "grid.filter": {
        description: "Filtert die Liste nach einer Spalte über das Menü der Spaltenüberschrift: ist, ist nicht, enthält, beginnt mit, endet mit, mit Daten, ohne Daten, größer als, kleiner als, seit und bis.",
        patterns: filterSentences(`(filtere|filtern|filtert)${YOU} ${DE.list} nach ~[der spalte |spalte ]{column+}[,]`, FILTERS),
        examples: ["Filtere die Liste nach Ort, der \"Madrid\" enthält", "Filtere die Liste nach Priorität ist \"Hoch\", \"Normal\"", "Filtere die Liste nach Fälligkeitsdatum seit heute", "Filtere die Liste nach Haupttelefon ohne Daten"]
    },
    "grid.selectRecords": {
        description: "Wählt mehrere oder alle Datensätze der Liste aus.",
        patterns: [
            ...withConstants({ all: "true" },
                `(wähle|wählen|markiere|markieren|selektiere)${YOU} alle ~(datensätze|zeilen)${DE.ofList}[ aus]`,
                `alle ~(datensätze|zeilen)${DE.ofList} (auswählen|markieren)`),
            `(wähle|wählen|markiere|markieren|selektiere)${YOU} ~(datensätze|zeilen) {positions+}${DE.ofList}[ aus]`,
            `~(datensätze|zeilen) {positions+}${DE.ofList} (auswählen|markieren)`
        ],
        examples: ["Wähle die Datensätze 1, 2 und 3 der Liste aus", "Wähle alle Datensätze aus"]
    },
    "grid.openRecord": {
        description: "Öffnet einen Datensatz der Liste über seine Position.",
        patterns: [
            `${DE.open} ~(datensatz|zeile) {position#}${DE.ofList}`,
            `${DE.open} ~{position} (datensatz|zeile)${DE.ofList}`,
            `~(datensatz|zeile) {position#}${DE.ofList} öffnen`,
            `~{position} (datensatz|zeile)${DE.ofList} öffnen`
        ],
        examples: ["Öffne den Datensatz 1 der Liste", "Öffne den ersten Datensatz"]
    },
    "grid.selectRecord": {
        description: "Wählt einen Datensatz der Liste über seine Position aus.",
        patterns: [
            `(wähle|wählen|markiere|markieren|selektiere)${YOU} ~(datensatz|zeile) {position#}${DE.ofList}[ aus]`,
            `(wähle|wählen|markiere|markieren|selektiere)${YOU} ~{position} (datensatz|zeile)${DE.ofList}[ aus]`,
            `~(datensatz|zeile) {position#}${DE.ofList} (auswählen|markieren)`
        ],
        examples: ["Wähle den Datensatz 2 der Liste aus"]
    },
    "subgrid.openRecord": {
        description: "Öffnet einen Datensatz eines Unterrasters.",
        patterns: [
            `${DE.open} ~(datensatz|zeile) {position#} (des|von|vom|im|in|aus) ${DE.subgrid}{subgrid+}`,
            `${DE.open} ~{position} (datensatz|zeile) (des|von|vom|im|in|aus) ${DE.subgrid}{subgrid+}`,
            `~(datensatz|zeile) {position#} (des|von|vom|im|in|aus) ${DE.subgrid}{subgrid+} öffnen`
        ],
        examples: ["Öffne den Datensatz 1 des Unterrasters Kontakte", "Öffne den ersten Datensatz von Kontakte"]
    },
    "subgrid.newRecord": {
        description: "Legt in einem Unterraster einen neuen Datensatz an.",
        patterns: [
            `(füge|fügen|erstelle|erstellen|lege)${YOU} ~[${NEW} ](datensatz|zeile|eintrag) (im|in|zum|zu) ${DE.subgrid}{subgrid+}[ (hinzu|an)]`,
            `(füge|fügen|erstelle|erstellen|lege)${YOU} ~[${NEW} ]{entity+} (im|in|zum|zu) ${DE.subgridWord} {subgrid+}[ (hinzu|an)]`,
            `~[${NEW} ](datensatz|zeile|eintrag) (im|in|zum|zu) ${DE.subgrid}{subgrid+} (hinzufügen|erstellen|anlegen)`,
            `${CLICK} ~(neu hinzufügen|hinzufügen|neu)[ button] (im|in) ${DE.subgrid}{subgrid+}`,
            `${CLICK} (im|in) ${DE.subgrid}{subgrid+} auf ~(neu hinzufügen|hinzufügen|neu)`
        ],
        examples: ["Füge einen neuen Datensatz im Unterraster Kontakte hinzu"]
    },
    "subgrid.refresh": {
        description: "Aktualisiert ein Unterraster.",
        patterns: [
            `${DE.refresh} ${DE.subgridWord} {subgrid+}`,
            `(lade|laden)${YOU} ${DE.subgridWord} {subgrid+} neu`,
            `${DE.subgridWord} {subgrid+} (aktualisieren|neu laden)`
        ],
        examples: ["Aktualisiere das Unterraster Kontakte"]
    },
    "navigation.openList": {
        description: "Öffnet die Liste einer Tabelle.",
        patterns: [
            `${DE.open} ${DE.list} (der|von|für) ~{entity+}`,
            `${DE.list} (der|von|für) ~{entity+} (öffnen|anzeigen)`,
            `${DE.open} ~{entity+}(-| )${LIST_WORD}`,
            `(zeige|zeigen|zeig|liste)${YOU} alle ~{entity+}[ (an|auf)]`,
            "alle ~{entity+} (anzeigen|auflisten)"
        ],
        examples: ["Öffne die Liste der Firmen", "Zeige alle Firmen an"]
    },
    "navigation.openTab": {
        description: "Öffnet eine Registerkarte des Formulars.",
        patterns: [
            `${DE.open} ~${TAB_WORD} {tab+}`,
            `(wechsle (zur|zum|zu|auf)|wähle|erweitere|klicke auf)${YOU} ~${TAB_WORD} {tab+}[ aus]`,
            `[(zur|zum|auf die) ]~${TAB_WORD} {tab+} (öffnen|wechseln|auswählen|erweitern)`,
            `${DE.open} ~{tab+}(-| )${TAB_WORD}`
        ],
        examples: ["Öffne die Registerkarte Details", "Gehe zur Registerkarte Details"]
    },
    "navigation.switchForm": {
        description: "Wechselt das Formular.",
        patterns: [
            `(wechsle|wechseln)${YOU} (zum|zu|auf) ~formular {form+}`,
            `(verwende|nutze|wähle|öffne)${YOU} ~formular {form+}[ aus]`,
            "[(zum|zu dem) ]~formular {form+} (wechseln|auswählen)"
        ],
        examples: ["Wechsle zum Formular \"Firma für interaktive Umgebung\""]
    },
    "navigation.newRecord": {
        description: "Öffnet das Formular für einen neuen Datensatz.",
        patterns: [
            `(erstelle|erstellen|öffne|öffnen|starte|starten|lege|füge)${YOU} ~${NEW} {entity+}${RECORD_SUFFIX}[ (an|hinzu)]`,
            `~${NEW} {entity+}${RECORD_SUFFIX} (erstellen|anlegen|öffnen|hinzufügen)`,
            `${NEW} {entity+}${RECORD_SUFFIX}`,
            `${DE.open} ~(erstellungsformular|erstellformular|formular zum erstellen) (für|von) ~{entity+}`,
            `(erstelle|erstellen|lege)${YOU} ~{entity+}[ datensatz][ an]`,
            "~{entity+}[ datensatz] (anlegen|erstellen)"
        ],
        examples: ["Erstelle eine neue Firma", "Öffne ein neues Kontaktformular"]
    },
    "navigation.openRecord": {
        description: "Öffnet einen vorhandenen Datensatz über seinen (eindeutigen) Namen, seine ID oder einen gemerkten Datensatz.",
        patterns: [
            `${DE.open} ~{entity+}[ datensatz] (namens|mit dem namen|mit namen|mit der id|mit id|genannt) {name!}`,
            `${DE.open} ~{entity+}[ datensatz] {name!}`,
            "~{entity+}[ datensatz] [(namens|mit dem namen) ]{name!} öffnen"
        ],
        examples: ["Öffne die Firma \"Contoso\"", "Öffne den Kontakt namens \"Jane Doe\""]
    },
    "fields.fill": {
        description: "Füllt mehrere Felder auf einmal. Darunter wird eine Tabelle mit je einer Zeile pro Feld benötigt: Feld und Wert.",
        patterns: [
            `(fülle|füllen|füllt)${YOU} ~(formular|felder|datensatz)[ mit ~folgenden (werten|daten)][ aus]`,
            "~(formular|felder|datensatz)[ mit ~folgenden (werten|daten)] ausfüllen",
            `(setze|trage|erfasse|gib)${YOU} ~folgende (felder|werte|daten)[ ein]`
        ],
        examples: ["Fülle das Formular aus"]
    },
    "fields.pickAdvanced": {
        description: "Sucht in der erweiterten Suche eines Nachschlagefeldes und wählt einen Datensatz aus.",
        patterns: [
            `${SEARCH} {text+} in ~(erweiterten suche|erweiterten nachschlagesuche) (von|für|zu|des feldes) ${DE.field}{field+} und ${CHOOSE} {record+}[ aus]`,
            `{text+} in ~erweiterten suche (von|für|zu) ${DE.field}{field+} suchen und {record+} auswählen`
        ],
        examples: ["Suche \"Jane\" in der erweiterten Suche von Primärer Kontakt und wähle \"Jane Doe\" aus"]
    },
    "fields.pick": {
        description: "Sucht in einem Nachschlagefeld und wählt einen Datensatz aus.",
        patterns: [
            `${SEARCH} {text+} in ${DE.field}{field+} und ${CHOOSE} {record+}[ aus]`,
            `{text+} in ${DE.field}{field+} suchen und {record+} auswählen`
        ],
        examples: ["Suche \"Jane\" in Primärer Kontakt und wähle \"Jane Doe\" aus"]
    },
    "record.saveFails": {
        description: "Versucht zu speichern und erwartet, dass das Speichern abgelehnt wird. Prüft optional die Fehlermeldung.",
        patterns: [
            "~(speichern|speicherung)[ (des datensatzes|des formulars)] (schlägt fehl|scheitert|wird abgelehnt|muss fehlschlagen|soll fehlschlagen|sollte fehlschlagen)[ mit {message*}]",
            "~(speichern|speicherung)[ (des datensatzes|des formulars)] schlägt[ mit {message+}] fehl",
            "~(datensatz|formular) (kann|darf) nicht gespeichert werden[[,] weil {message*}]"
        ],
        examples: ["Speichern schlägt fehl", "Speichern schlägt mit \"Firmenname\" fehl"]
    },
    "record.save": {
        description: "Speichert den Datensatz.",
        patterns: [
            ...withConstants({ duplicates: "ignore" },
                `${SAVE}[ ~(datensatz|formular|änderungen)] (und ignoriere|und ignorieren|ignoriere|trotz) ${DUPLICATES}`,
                `~[(datensatz|formular|änderungen) ](trotz ${DUPLICATES} speichern|speichern und ${DUPLICATES} ignorieren)`),
            `${SAVE}[ ~(datensatz|formular|änderungen)][ ab]`,
            "~(datensatz|formular|änderungen) speichern"
        ],
        examples: ["Speichern", "Speichere den Datensatz", "Speichere den Datensatz und ignoriere Duplikate"]
    },
    "record.delete": {
        description: "Löscht den geöffneten Datensatz.",
        patterns: ["(lösche|löschen|entferne|entfernen)[ (sie|ich)] ~[aktuellen ]datensatz", "~[aktuellen ]datensatz (löschen|entfernen)"],
        examples: ["Lösche den Datensatz"]
    },
    "record.deactivate": {
        description: "Deaktiviert den geöffneten Datensatz.",
        patterns: [`(deaktiviere|deaktivieren)${YOU} ~[aktuellen ]datensatz`, "~[aktuellen ]datensatz deaktivieren"],
        examples: ["Deaktiviere den Datensatz"]
    },
    "record.activate": {
        description: "Aktiviert den geöffneten Datensatz.",
        patterns: [`(reaktiviere|reaktivieren|aktiviere|aktivieren)${YOU} ~[aktuellen ]datensatz`, "~[aktuellen ]datensatz (reaktivieren|aktivieren)"],
        examples: ["Aktiviere den Datensatz"]
    },
    "process.moveTo": {
        description: "Geht im Geschäftsprozessfluss vor oder zurück, bis eine Phase aktiv ist. Der Datensatz muss gespeichert sein.",
        patterns: [`(gehe|gehen|wechsle|wechseln)${YOU} (zur|zu der|in die) (phase|stufe) {stage*}`],
        examples: ["Gehe zur Phase \"Vorschlagen\""]
    },
    "process.switch": {
        description: "Wechselt zu einem anderen Geschäftsprozessfluss.",
        patterns: [`(wechsle|wechseln)${YOU} (zum|zu dem) (geschäftsprozessfluss|geschäftsprozess|prozess) {name*}`],
        examples: ["Wechsle zum Prozess \"Überholspur\""]
    },
    "process.move": {
        description: "Wechselt die Phase des Geschäftsprozessflusses oder schließt ihn ab.",
        patterns: [
            ...withConstants({ action: "next" },
                `(gehe|gehen|wechsle|wechseln|fahre)${YOU}[ weiter] (zur|zu der|in die) ~(nächsten|nächste|folgenden) (phase|stufe)[ (weiter|fort)]`,
                "[weiter ](zur|zu der) (nächsten|folgenden) (phase|stufe)[ (gehen|wechseln)]"),
            ...withConstants({ action: "previous" },
                `(gehe|gehen|wechsle|wechseln|kehre)${YOU}[ zurück] (zur|zu der|in die) ~(vorherigen|vorherige|vorigen) (phase|stufe)[ zurück]`,
                "[zurück ](zur|zu der) (vorherigen|vorigen) (phase|stufe)[ (zurückgehen|zurückkehren|gehen|wechseln)]"),
            ...withConstants({ action: "finish" },
                `(schließe|schliesse|schließen|schliessen|beende|beenden)${YOU} ~(geschäftsprozessfluss|geschäftsprozess|prozess)[ ab]`,
                "~(geschäftsprozessfluss|geschäftsprozess|prozess) (abschließen|abschliessen|beenden)")
        ],
        examples: ["Gehe zur nächsten Phase", "Gehe zurück zur vorherigen Phase", "Schließe den Prozess ab"]
    },
    "timeline.add": {
        description: "Fügt der Zeitachse eine Notiz, eine Aufgabe oder einen Anruf hinzu.",
        patterns: ([["note", "(notiz|anmerkung)"], ["task", "aufgabe"], ["phonecall", "(telefonanruf|anruf)"]] as const).flatMap(([type, word]) => withConstants({ type },
            `${ADD} ~${word} {text!}[ (zur|zu der|zum|in die|in der|im) ~(zeitachse|datensatz)] hinzu`,
            `~${word} {text!}[ (zur|zu der|zum|in die|in der|im) ~(zeitachse|datensatz)] hinzufügen`)),
        examples: ["Füge eine Notiz \"Zurückgerufen\" hinzu", "Füge eine Aufgabe \"Angebot senden\" zur Zeitachse hinzu", "Füge einen Anruf \"Erstkontakt\" hinzu"]
    },
    "record.refresh": {
        description: "Lädt das Formular neu.",
        patterns: [
            `${DE.refresh} ~(datensatz|formular|seite)`,
            `(lade|laden)${YOU} ~(datensatz|formular|seite) neu`,
            "~(datensatz|formular|seite) (aktualisieren|neu laden)"
        ],
        examples: ["Aktualisiere das Formular"]
    },
    "fields.clear": {
        description: "Leert ein Feld.",
        patterns: [
            `(lösche|löschen|entferne|entfernen)${YOU} ~wert (von|des|vom|aus|in) ${DE.field}{field+}`,
            `(leere|leeren|leert)${YOU} ${DE.field}{field+}`,
            `${DE.field}{field+} leeren`
        ],
        examples: ["Leere Haupttelefon"]
    },
    "fields.set": {
        description: "Setzt ein Feld, gefunden über Bezeichnung oder logischen Namen. Ausgeblendete oder gesperrte Felder lassen den Schritt scheitern. Datumsangaben als 2026-12-31, 31.12.2026, heute, morgen oder heute + 7 Tage.",
        patterns: [
            `(setze|setzen|setzt|ändere|ändern|aktualisiere|aktualisieren|stelle)${YOU} ${DE.field}{field+} (auf|mit|zu|=) {value*}`,
            `(fülle|füllen)${YOU} ${DE.field}{field+} mit {value+}[ aus]`,
            `${DE.field}{field+} (auf|mit) {value+} (setzen|ändern|ausfüllen|stellen)`,
            `(gib|gebe|geben|trage|trag|tragen|schreibe|schreib|schreiben|tippe|tippen)${YOU} {value+} (in|im|ins|bei|als) ${DE.field}{field+}[ ein]`,
            `${CHOOSE} {value+} (in|im|für|als|aus|bei) ${DE.field}{field+}[ aus]`,
            `{value+} (in|im|ins|bei) ${DE.field}{field+} (eingeben|eintragen)`,
            `{value+} (in|im|für|bei) ${DE.field}{field+} auswählen`
        ],
        examples: ["Setze Firmenname auf \"Contoso\"", "Gib \"Contoso\" in Firmenname ein", "Wähle \"Kunde\" in Beziehungstyp aus", "Setze Kreditlimit auf 50000", "Setze Primärer Kontakt auf \"Jane Doe\""]
    },
    "buttons.click": {
        description: "Klickt auf eine Schaltfläche der Befehlsleiste, auch im Menü „Weitere Befehle“.",
        patterns: [
            `${CLICK} ~{button+}(-| )${BUTTON}`,
            `${CLICK} ~[schaltfläche |button |befehl |knopf ]{button+}`,
            `[auf ]~${BUTTON} {button+} (klicken|klicke|drücken|drücke|betätigen|betätige)`,
            "auf {button+} (klicken|klicke)"
        ],
        examples: ["Klicke auf die Schaltfläche \"Kredit prüfen\"", "Klicke auf Aktualisieren"]
    },
    "checks.dialog": {
        description: "Prüft, ob ein Dialog geöffnet ist und was er anzeigt.",
        patterns: [
            ...withConstants({ mode: "text" },
                `${DE.check}${DE.dialog} (sagt|meldet|zeigt|enthält|lautet|soll enthalten|sollte enthalten|mit ~text) {text*}`,
                `${DE.check}im dialog steht {text*}`,
                `${DE.checkThat}${DE.dialog} {text!} (enthält|anzeigt|zeigt|meldet)`),
            ...withConstants({ mode: "closed" },
                `${DE.check}[es (ist|wird) ]kein ${DIALOG_WORD}[[ (ist|wird)] (geöffnet|offen|sichtbar|angezeigt)]`,
                `${DE.check}es (erscheint|gibt) (kein|keinen) ${DIALOG_WORD}`,
                `${DE.check}${DE.dialog} ${DE.be} nicht [mehr ](geöffnet|offen|sichtbar|angezeigt)`,
                `${DE.checkThat}kein ${DIALOG_WORD} (geöffnet|offen|sichtbar|angezeigt) ${DE.atEnd}`,
                `${DE.checkThat}${DE.dialog} nicht (geöffnet|offen|sichtbar|angezeigt) ${DE.atEnd}`),
            ...withConstants({ mode: "open" },
                `${DE.check}[es (ist|wird) ]${DE.dialog} [(ist|wird) ](geöffnet|offen|sichtbar|angezeigt)`,
                `${DE.check}[es ]${DE.dialog} erscheint`,
                `${DE.check}es erscheint ${DE.dialog}`,
                `${DE.checkThat}${DE.dialog} ((geöffnet|offen|sichtbar|angezeigt) ${DE.atEnd}|erscheint)`)
        ],
        examples: ["Der Dialog meldet \"Möchten Sie diesen Datensatz löschen?\"", "Ein Dialog ist geöffnet", "Es ist kein Dialog geöffnet"]
    },
    "checks.notification": {
        description: "Prüft, ob eine Fehlermeldung, Warnung oder andere Benachrichtigung angezeigt wird: über dem Formular, an einem Feld, für die App, als Toast oder als Fehlerdialog eines Plug-ins.",
        patterns: [
            ...withConstants({ negate: "true" },
                `${DE.check}[es (wird|ist|erscheint|gibt) ](kein|keine|keinen) ${DE.notification}[ mit ~text]( {text!}|)[[ (wird|ist)] (angezeigt|sichtbar)]`,
                `${DE.check}~${DE.notification}[ mit ~text] {text!} ${DE.be} nicht (angezeigt|sichtbar)`,
                `${DE.checkThat}(kein|keine|keinen) ${DE.notification}[ mit ~text]( {text!}|) (angezeigt wird|sichtbar ist|erscheint)`,
                `${DE.checkThat}~${DE.notification}[ mit ~text] {text!} nicht (angezeigt wird|sichtbar ist|erscheint)`),
            `${DE.check}${DE.field}{field+} (zeigt|hat|soll anzeigen|sollte anzeigen) ~${DE.notification} {text!}[ an]`,
            `${DE.checkThat}${DE.field}{field+} ~${DE.notification} {text!} (anzeigt|zeigt|hat)`,
            `${DE.check}[es (wird|erscheint) ]~${DE.notification}[ mit ~text] {text!} [(wird|ist) ](angezeigt|sichtbar)`,
            `${DE.check}~${DE.notification}[ mit ~text] {text!} erscheint`,
            `${DE.checkThat}~${DE.notification}[ mit ~text] {text!} (angezeigt wird|sichtbar ist|erscheint)`,
            `${DE.check}~${DE.notification} (sagt|meldet|enthält|lautet|soll enthalten|sollte enthalten) {text*}`,
            `${DE.check}~${DE.notification} (wird angezeigt|ist sichtbar|erscheint)`,
            `${DE.checkThat}~${DE.notification} (angezeigt wird|sichtbar ist|erscheint)`
        ],
        examples: ["Die Benachrichtigung \"Kreditlimit überschritten\" wird angezeigt", "Ein Fehler mit dem Text \"abgelehnt\" wird angezeigt", "Haupttelefon zeigt den Fehler \"Ungültige Nummer\"", "Es wird keine Benachrichtigung angezeigt"]
    },
    "checks.stage": {
        description: "Prüft die aktive Phase des Geschäftsprozessflusses.",
        patterns: [
            ...withConstants({ negate: "true" },
                `${DE.check}~(aktive|aktuelle) (prozessphase|phase|stufe) ${DE.be} nicht {stage*}`,
                `${DE.checkThat}~(aktive|aktuelle) (prozessphase|phase|stufe) nicht {stage#} ${DE.atEnd}`),
            `${DE.check}~(aktive|aktuelle) (prozessphase|phase|stufe) (ist|soll sein|sollte sein|lautet) {stage*}`,
            `${DE.checkThat}~(aktive|aktuelle) (prozessphase|phase|stufe) {stage#} ${DE.atEnd}`
        ],
        examples: ["Die aktive Phase ist \"Qualifizieren\""]
    },
    "checks.timeline": {
        description: "Prüft, ob die Zeitachse einen Eintrag enthält.",
        patterns: [
            ...withConstants({ negate: "true" },
                `${DE.check}~zeitachse (enthält|zeigt) (nicht|kein|keine|keinen) {text*}`,
                `${DE.check}~zeitachse (enthält|zeigt) {text+} nicht[ an]`,
                `${DE.checkThat}~zeitachse {text!} nicht (enthält|anzeigt|zeigt)`),
            `${DE.check}~zeitachse (enthält|zeigt|soll enthalten|sollte enthalten) {text*}`,
            `${DE.checkThat}~zeitachse {text!} (enthält|anzeigt|zeigt)`
        ],
        examples: ["Die Zeitachse enthält \"Zurückgerufen\""]
    },
    "checks.lookupOffers": {
        description: "Prüft, welche Datensätze ein Nachschlagefeld anbietet.",
        patterns: [
            ...withConstants({ negate: "true" },
                `${DE.check}~(nachschlagefeld|suchfeld|lookup) {field+} (bietet|findet) nicht {records+}[ an]`,
                `${DE.check}~(nachschlagefeld|suchfeld|lookup) {field+} (bietet|findet|schlägt) {records+} nicht[ (an|vor)]`,
                `${DE.checkThat}~(nachschlagefeld|suchfeld|lookup) {field+} {records!} nicht (anbietet|findet|vorschlägt)`),
            `${DE.check}~(nachschlagefeld|suchfeld|lookup) {field+} (bietet|findet|schlägt) {records+}[ (an|vor)]`,
            `${DE.checkThat}~(nachschlagefeld|suchfeld|lookup) {field+} {records!} (anbietet|findet|vorschlägt)`
        ],
        examples: ["Das Nachschlagefeld Primärer Kontakt bietet \"Jane Doe\" an", "Das Nachschlagefeld Primärer Kontakt bietet \"Contoso\" nicht an"]
    },
    "checks.cell": {
        description: "Prüft den Wert einer Zelle der Liste.",
        patterns: ((): Array<StepPattern> => {
            const cell = "~(spalte|zelle) {column+} (der|in der|in|von der|von|des) (zeile|datensatzes|datensatz) {position#}" + `[ (der|in der|von der) ${LIST_WORD}]`;

            return [
                ...withConstants({ mode: "not" }, ...sentences(cell, "{value#}", NOT), `${DE.check}${cell} ${DE.be} nicht {value*}`),
                ...withConstants({ mode: "contains" }, `${DE.check}${cell} (enthält|soll enthalten|sollte enthalten) {value*}`, `${DE.checkThat}${cell} {value#} enthält`),
                ...withConstants({ mode: "is" }, `${DE.check}${cell} (ist|soll sein|sollte sein|lautet) {value*}`, ...sentences(cell, "{value#}"))
            ];
        })(),
        examples: ["Die Spalte Haupttelefon der Zeile 1 ist \"555-0100\""]
    },
    "checks.listContains": {
        description: "Prüft, ob die Liste einen Text enthält.",
        patterns: [
            ...withConstants({ negate: "true" },
                `${DE.check}${DE.list} (enthält|zeigt) (nicht|kein|keine|keinen) {text!}[ an]`,
                `${DE.check}${DE.list} (enthält|zeigt) {text!} nicht[ an]`,
                `${DE.checkThat}${DE.list} {text!} nicht (enthält|anzeigt|zeigt)`),
            `${DE.check}${DE.list} (enthält|zeigt|soll enthalten|sollte enthalten) {text!}[ an]`,
            `${DE.checkThat}${DE.list} {text!} (enthält|anzeigt|zeigt)`
        ],
        examples: ["Die Liste enthält \"Contoso\"", "Die Liste enthält \"Fabrikam\" nicht"]
    },
    "checks.quickView": {
        description: "Prüft ein Feld einer Schnellansicht.",
        patterns: ((): Array<StepPattern> => {
            const field = `${DE.valueOf}${DE.field}{field+} (der|in der|in|von der|von|im) ~(schnellansichtsformular|schnellansicht) {quickView}`;

            return [
                ...withConstants({ negate: "true" }, `${DE.check}${field} ${DE.be} nicht {value*}`, ...sentences(field, "{value#}", NOT)),
                `${DE.check}${field} (ist|soll sein|sollte sein|lautet) {value*}`,
                ...sentences(field, "{value#}")
            ];
        })(),
        examples: ["E-Mail der Schnellansicht \"Kontaktkarte\" ist \"jane.doe@example.com\""]
    },
    "checks.recordSaved": {
        description: "Prüft, ob der Datensatz gespeichert ist oder nicht gespeicherte Änderungen hat.",
        patterns: [
            ...withConstants({ state: "dirty" },
                `${DE.check}~(datensatz|formular) (hat|enthält) (nicht gespeicherte|ungespeicherte) änderungen`,
                `${DE.checkThat}~(datensatz|formular) (nicht gespeicherte|ungespeicherte) änderungen (hat|enthält)`,
                ...sentences("~(datensatz|formular)", "gespeichert", NOT),
                ...sentences("~(datensatz|formular)", "ungespeichert")),
            ...withConstants({ state: "saved" },
                ...sentences("~(datensatz|formular)", "gespeichert"),
                `${DE.check}~(datensatz|formular) wurde gespeichert`,
                `${DE.checkThat}~(datensatz|formular) gespeichert wurde`,
                `${DE.check}~(datensatz|formular) hat keine (nicht gespeicherten|ungespeicherten) änderungen`,
                `${DE.checkThat}~(datensatz|formular) keine (nicht gespeicherten|ungespeicherten) änderungen hat`)
        ],
        examples: ["Der Datensatz ist gespeichert", "Das Formular hat nicht gespeicherte Änderungen"]
    },
    "checks.listCount": {
        description: "Prüft die Anzahl der Datensätze der Liste.",
        patterns: counts(DE.list, DE.list),
        examples: ["Die Liste zeigt mindestens 3 Datensätze"]
    },
    "checks.subgridCount": {
        description: "Prüft die Anzahl der Datensätze eines Unterrasters.",
        patterns: counts(`${DE.subgrid}{subgrid+}`, `${DE.subgridWord} {subgrid+}`),
        examples: ["Das Unterraster Kontakte hat 2 Datensätze", "Kontakte hat mindestens 1 Datensatz", "Das Unterraster Verkaufschancen ist leer"]
    },
    "checks.tabState": {
        description: "Prüft, ob eine Registerkarte sichtbar, ausgeblendet, erweitert oder reduziert ist.",
        patterns: states(`~${TAB_WORD} {tab+}`, [VISIBILITY, ["expanded", "collapsed", "(erweitert|aufgeklappt|geöffnet|aktiv|ausgewählt)", "(reduziert|zugeklappt|eingeklappt|geschlossen)"]]),
        examples: ["Die Registerkarte Verwaltung ist ausgeblendet", "Die Registerkarte Details ist sichtbar"]
    },
    "checks.sectionState": {
        description: "Prüft, ob ein Abschnitt sichtbar oder ausgeblendet ist.",
        patterns: states(`~(abschnitt|bereich) {section+}[ (der|auf der|in der|von der|im|auf) ~${TAB_WORD} {tab+}]`, [VISIBILITY]),
        examples: ["Der Abschnitt \"Partnerdetails\" ist ausgeblendet", "Der Abschnitt Abrechnung der Registerkarte Details ist sichtbar"]
    },
    "checks.buttonState": {
        description: "Prüft, ob eine Schaltfläche sichtbar ist.",
        patterns: states(`~${BUTTON} {button+}`, [VISIBILITY]),
        examples: ["Die Schaltfläche \"Deaktivieren\" ist sichtbar", "Die Schaltfläche \"Aktivieren\" ist nicht sichtbar"]
    },
    "checks.options": {
        description: "Prüft die Optionen eines Auswahlfeldes.",
        patterns: [
            ...withConstants({ negate: "true" },
                `${DE.check}${DE.field}{field+} (hat|bietet|enthält) (keine|nicht die) (optionen|option) {options+}[ an]`,
                `${DE.check}${DE.field}{field+} (hat|bietet|enthält) ~(optionen|option) {options+} nicht[ an]`,
                `${DE.checkThat}${DE.field}{field+} ~(optionen|option) {options+} nicht (hat|anbietet|enthält)`,
                `${DE.checkThat}${DE.field}{field+} (keine|nicht die) (optionen|option) {options+} (hat|anbietet|enthält)`),
            `${DE.check}${DE.field}{field+} (hat|bietet|enthält|soll haben|sollte haben) ~(optionen|option) {options*}`,
            `${DE.checkThat}${DE.field}{field+} ~(optionen|option) {options+} (hat|anbietet|enthält)`
        ],
        examples: ["Versandart hat die Optionen \"DHL\", \"FedEx\"", "Versandart hat die Option \"UPS\" nicht"]
    },
    "checks.fieldState": {
        description: "Prüft den Zustand eines Feldes: sichtbar, ausgeblendet, gesperrt, bearbeitbar, erforderlich, empfohlen, optional, leer oder ausgefüllt.",
        patterns: [
            ...withConstants({ state: "empty" },
                `${DE.check}${DE.field}{field+} (hat|enthält) keinen wert`,
                `${DE.checkThat}${DE.field}{field+} keinen wert (hat|enthält)`),
            ...withConstants({ state: "notEmpty" },
                `${DE.check}${DE.field}{field+} (hat|enthält) ~wert`,
                `${DE.checkThat}${DE.field}{field+} ~wert (hat|enthält)`),
            ...withConstants({ state: "hidden" },
                `${DE.check}${DE.field}{field+} (erscheint nicht|verschwindet)`,
                `${DE.checkThat}${DE.field}{field+} (nicht erscheint|verschwindet)`),
            ...withConstants({ state: "visible" },
                `${DE.check}${DE.field}{field+} erscheint`,
                `${DE.checkThat}${DE.field}{field+} erscheint`),
            ...states(`${DE.field}{field+}`, FIELD_STATES)
        ],
        examples: ["Kreditlimit ist gesperrt", "Kreditlimit ist erforderlich", "Haupttelefon ist leer", "Prüfe, dass Kreditlimit nicht sichtbar ist"]
    },
    "checks.compare": {
        description: "Vergleicht eine Zahl oder ein Datum.",
        patterns: ([
            ["gte", "(größer oder gleich|grösser oder gleich|mindestens|nicht kleiner als|am oder nach|>=)"],
            ["lte", "(kleiner oder gleich|höchstens|nicht größer als|nicht grösser als|am oder vor|<=)"],
            ["gt", "(größer als|grösser als|mehr als|höher als|nach|>)"],
            ["lt", "(kleiner als|weniger als|niedriger als|vor|<)"]
        ] as const).flatMap(([mode, words]) => withConstants({ mode },
            `${DE.check}${DE.valueOf}${DE.field}{field+} (ist|soll|sollte|muss) ${words} {value+}[ sein]`,
            `${DE.checkThat}${DE.valueOf}${DE.field}{field+} ${words} {value+} ${DE.atEnd}`)),
        examples: ["Kreditlimit ist größer als 1000", "Letzte Sperrzeit ist kleiner oder gleich heute"]
    },
    "checks.text": {
        description: "Prüft, ob der Wert eines Feldes einen Text enthält, damit beginnt oder endet.",
        patterns: ((): Array<StepPattern> => {
            const field = `${DE.valueOf}${DE.field}{field+}`;

            return [
                ...withConstants({ mode: "notContains" },
                    `${DE.check}${field} (enthält|beinhaltet) (nicht|kein|keine|keinen) {value*}`,
                    `${DE.check}${field} (enthält|beinhaltet) {value+} nicht`,
                    `${DE.checkThat}${field} {value#} nicht (enthält|beinhaltet)`),
                ...withConstants({ mode: "contains" },
                    `${DE.check}${field} (enthält|beinhaltet|soll enthalten|sollte enthalten|muss enthalten) {value*}`,
                    `${DE.checkThat}${field} {value#} (enthält|beinhaltet)`),
                ...withConstants({ mode: "startsWith" },
                    `${DE.check}${field} (beginnt mit|fängt an mit|soll beginnen mit) {value*}`,
                    `${DE.check}${field} fängt mit {value+} an`,
                    `${DE.checkThat}${field} mit {value#} (beginnt|anfängt)`),
                ...withConstants({ mode: "endsWith" },
                    `${DE.check}${field} (endet mit|endet auf|soll enden mit) {value*}`,
                    `${DE.checkThat}${field} (mit|auf) {value#} endet`)
            ];
        })(),
        examples: ["Beschreibung enthält \"Kredit\"", "Firmenname beginnt mit \"Con\""]
    },
    "checks.value": {
        description: "Prüft den Wert eines Feldes. Optionen werden über die Bezeichnung, Nachschlagefelder über den Datensatznamen und Datumswerte taggenau verglichen.",
        patterns: ((): Array<StepPattern> => {
            const field = `${DE.valueOf}${DE.field}{field+}`;

            return [
                ...withConstants({ negate: "true" },
                    `${DE.check}${field} (ist nicht gleich|ist nicht|ist ungleich|ist anders als|weicht ab von|!=|<>) {value*}`,
                    `${DE.check}${field} ${DE.modal} nicht {value+} sein`,
                    `${DE.checkThat}${field} nicht {value#} ${DE.atEnd}`),
                `${DE.check}${field} (soll|sollte|muss) {value+} sein`,
                `${DE.check}${field} (ist gleich|ist|steht auf|zeigt|hat den wert|lautet|==|=) {value*}`,
                `${DE.checkThat}${field} {value#} ${DE.atEnd}`
            ];
        })(),
        examples: ["Firmenname ist \"Contoso\"", "Prüfe, dass Beziehungstyp \"Kunde\" ist", "Kreditlimit sollte 50000 sein", "Primärer Kontakt ist nicht \"John Smith\""]
    },
    "data.prepare": {
        description: "Legt über die Web-API einen Datensatz mit zugehörigen Datensätzen an. Sie heißen nach {{random}}, ihrer Tabelle und einer Nummer: \"{{random}} account\", \"{{random}} contact 1\". Spalten des ersten Datensatzes können unter dem Schritt stehen.",
        patterns: ["(bereite|bereiten) ~{entity+} mit {related+} als {name} vor", "(bereite|bereiten) ~{entity+} mit {related+} vor", "~{entity+} mit {related+} als {name} vorbereiten", "~{entity+} mit {related+} vorbereiten"],
        examples: ["Bereite eine Firma mit 3 Kontakten und einer Verkaufschance als Kunde vor"]
    },
    "data.update": {
        description: "Ändert Spalten eines gemerkten Datensatzes über die Web API. Die Spalten sind logische Namen. Ein offenes Formular zeigt die Änderung erst nach dem Aktualisieren.",
        patterns: [`(aktualisiere|aktualisieren|ändere|ändern)${YOU} ~[datensatz ]{record!} ${DE.api}[ mit ~folgenden (werten|daten)]`, `~[datensatz ]{record!} ${DE.api}[ mit ~folgenden (werten|daten)] (aktualisieren|ändern)`],
        examples: ["Aktualisiere {{kunde}} über die API"]
    },
    "data.check": {
        description: "Prüft Spalten eines gemerkten Datensatzes über die Web API, auch wenn sie auf keinem Formular sind. Kein Wert oder „leer“ bedeutet, dass die Spalte leer ist.",
        patterns: [`${CHECK_VERBS}${YOU} ~[datensatz ]{record!} ${DE.api}[ mit ~folgenden (werten|daten)]`, `~[datensatz ]{record!} ${DE.api}[ mit ~folgenden (werten|daten)] (prüfen|überprüfen)`],
        examples: ["Prüfe {{kunde}} über die API"]
    },
    "data.count": {
        description: "Prüft über die Web API, wie viele Datensätze einer Tabelle zu einem gemerkten Datensatz gehören.",
        patterns: countSentences({ ...COUNT_WORDS, be: DE.be, have: HAVE, none: `${HAVE} (keine|keinen) {entity+} ${DE.api}`, records: `{entity+} ${DE.api}` }, `${DE.check}{record!}`),
        examples: ["{{kunde}} hat 2 Kontakte über die API", "{{kunde}} hat keine Verkaufschancen über die API"]
    },
    "data.link": {
        description: "Verknüpft zwei gemerkte Datensätze einer n:n-Beziehung über die Web API, mit dem Namen der Beziehung.",
        patterns: ["(verknüpfe|verknüpfen|verbinde|verbinden) {record!} (mit|und) {related!} über[ ~beziehung] {relationship}", "{record!} (mit|und) {related!} über[ ~beziehung] {relationship} (verknüpfen|verbinden)"],
        examples: ["Verknüpfe {{firma}} mit {{lead}} über accountleads_association"]
    },
    "data.cleanup": {
        description: "Löscht alle Datensätze, die das Szenario über die API oder in einem Formular angelegt hat, den letzten zuerst. Ideal zum Aufräumen.",
        patterns: ["(lösche|löschen|entferne|entfernen) alle (testdaten|angelegten datensätze|erstellten datensätze)", "alle (testdaten|angelegten datensätze|erstellten datensätze) (löschen|entfernen)"],
        examples: ["Lösche alle Testdaten"]
    },
    "checks.loadTime": {
        description: "Lädt den offenen Datensatz oder die Liste neu und prüft, wie lange es dauert, bis D365 fertig ist.",
        patterns: [`${DE.check}~(formular|datensatz|liste|seite) (lädt|öffnet sich|wird geladen) (in weniger als|innerhalb von|in unter) {amount#} (sekunden|sekunde)`],
        examples: ["Das Formular lädt in weniger als 5 Sekunden"]
    },
    "checks.accessibility": {
        description: "Prüft das Formular oder die Seite mit axe auf Barrierefreiheit. Mit \"schwerwiegenden\" oder \"kritischen\" zählen nur Probleme ab dieser Stufe. Braucht das Paket axe-core.",
        patterns: [["critical", "kritischen "], ["serious", "(schwerwiegenden|ernsten) "], ["minor", ""]].flatMap(([level, word]) => [["form", "formular"], ["page", "seite"]].flatMap(([scope, name]) => withConstants({ level, scope }, `${DE.check}~${name} hat keine ${word}(probleme|fehler|verstöße|verstösse) (bei|mit|gegen) ~barrierefreiheit`))),
        examples: ["Das Formular hat keine kritischen Probleme mit der Barrierefreiheit", "Die Seite hat keine Probleme mit der Barrierefreiheit"]
    },
    "checks.looksLike": {
        description: "Vergleicht das Formular oder die Seite mit einem Bild. Der erste Lauf nimmt es auf, spätere schlagen fehl, wenn mehr als 1 % abweicht.",
        patterns: [["form", "formular"], ["page", "seite"]].flatMap(([scope, name]) => withConstants({ scope }, `${DE.check}~${name} sieht (aus wie|wie) {name!}[ aus] mit einer toleranz von {tolerance#}( prozent| %|%)`, `${DE.check}~${name} sieht (aus wie|wie) {name!}[ aus]`)),
        examples: ["Das Formular sieht aus wie \"neue Firma\"", "Die Seite sieht aus wie \"Dashboard\" mit einer Toleranz von 5%"]
    },
    "website.openPage": {
        description: "Öffnet eine benutzerdefinierte Seite der aktuellen App über ihren Namen.",
        patterns: withConstants({ target: "custom" }, `${DE.open} ~benutzerdefinierte seite {name*}`),
        examples: ["Öffne die benutzerdefinierte Seite \"Übersicht\""]
    },
    "website.signIn": {
        description: "Meldet sich mit einem lokalen Konto bei der Power-Pages-Website an. Benutzer und Kennwort stehen in D365_UI_TEST_PORTAL_USERNAME und D365_UI_TEST_PORTAL_PASSWORD, für „als Partner“ mit _PARTNER am Ende.",
        patterns: ["(melde mich|melde dich|melden sie sich|ich melde mich) (bei|an|auf|im) ~(website|webseite|portal) als {user+} an", "(melde mich|melde dich|melden sie sich|ich melde mich) (bei|an|auf|im) ~(website|webseite|portal) an"],
        examples: ["Melde dich bei der Website an", "Melde dich bei der Website als Partner an"]
    },
    "website.open": {
        description: "Öffnet die Power-Pages-Website der Konfiguration, eine ihrer Seiten oder eine beliebige Adresse. Sie bleibt bis zum Ende des Szenarios neben D365 offen.",
        patterns: [`${DE.open} ~(website|webseite|portal) {url!}`, `${DE.open} ~(website|webseite|portal)`],
        examples: ["Öffne die Website", "Öffne die Website \"/support\""]
    },
    "website.shows": {
        description: "Prüft, ob die Website oder benutzerdefinierte Seite einen Text zeigt.",
        patterns: DE_WEB.shows,
        examples: ["Auf der Website, \"Danke\" wird angezeigt", "Auf der benutzerdefinierten Seite, \"Fehler\" wird nicht angezeigt", "\"Senden\" wird angezeigt im Dialog", "Die Seite enthält \"Genehmigt\""]
    },
    "website.click": {
        description: "Klickt auf eine Schaltfläche, einen Link oder Text der Website oder benutzerdefinierten Seite.",
        patterns: DE_WEB.click,
        examples: ["Auf der Website, klicke auf \"Senden\"", "Auf der benutzerdefinierten Seite, klicke auf \"IconButton_Accept1\"", "Klicke auf \"Senden\" im Dialog", "Auf dem Bildschirm, klicke auf \"Berechnen\""]
    },
    "website.set": {
        description: "Füllt ein Feld der Website oder benutzerdefinierten Seite aus: Text, Liste oder Kontrollkästchen.",
        patterns: DE_WEB.set,
        examples: ["Auf der Website, setze \"E-Mail\" auf \"anna@example.com\"", "Auf der benutzerdefinierten Seite, gib \"Contoso\" in \"Name\" ein", "Im Dialog, setze \"Grund\" auf \"Zu teuer\""]
    },
    "website.upload": {
        description: "Lädt eine Datei mit einer Schaltfläche oder einem Feld der Website, der benutzerdefinierten Seite, des Dialogs oder des Bildschirms hoch. Der Pfad der Datei beginnt im Ordner der Tests.",
        patterns: DE_WEB.upload,
        examples: ["Im Dialog, lade \"dateien/angebot.pdf\" mit \"Datei auswählen\" hoch"]
    },
    "website.hasValue": {
        description: "Prüft den Wert eines Feldes der Website oder benutzerdefinierten Seite.",
        patterns: DE_WEB.hasValue,
        examples: ["Auf der Website, \"Land\" ist \"Spanien\""]
    }
};

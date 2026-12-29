import type { LanguagePack } from ".";
import { countSentences, filterSentences, stateSentences, StateWords, waitPatterns, webSentences, withConstants } from "../patterns";

// Longer alternatives have to come first where a shorter one is their prefix
const FR_BE = "(est|sont|soit|soient|doit être|doivent être|devrait être|devraient être|sera|seront|reste|devient|doit devenir)";

const DIALOG_WORD = "(boîte de dialogue|fenêtre de dialogue|fenêtre contextuelle|dialogue|popup|pop-up|message|alerte|confirmation)";

const FR = {
    open: "(ouvrir|ouvre|ouvrez|aller (à|au|sur|dans)|va (à|au|sur|dans)|vais (à|au|sur|dans)|allez (à|au|sur|dans)|naviguer (vers|à|au)|navigue (vers|à|au)|naviguez (vers|à|au)|accéder (à|au)|accède (à|au)|accédez (à|au))",
    check: "[(vérifier|vérifie|vérifiez|contrôler|contrôle|contrôlez|valider|valide|validez|s'assurer|m'assure|assure-toi|assurez-vous|confirmer|confirme|confirmez|voir|vois) [(que |qu')]]",
    be: FR_BE,
    notBe: "(ne |n')(est|sont|soit|soient|sera|seront|reste|doit|doivent|devrait|devraient) (pas|plus)[ être]",
    field: "~[champ |colonne |attribut ]",
    valueOf: "[~valeur (de |d'|du )]",
    of: "(de |d'|du |des )",
    inOf: "(de |d'|du |des |dans |sur )",
    subgrid: "~[sous-grille |sous grille |grille ]",
    subgridWord: "~(sous-grille|sous grille|grille)",
    list: "~(liste|grille|vue)",
    dialog: `~${DIALOG_WORD}`,
    api: "(via|par|avec|à l'aide de|en utilisant) ~(web api|webapi|api web|api)",
    records: "(enregistrements|enregistrement|lignes|ligne|éléments|élément)",
    have: "(a|ont|ait|contient|contiennent|contienne|affiche|affichent|montre|montrent|doit avoir|doit contenir|doit afficher|devrait avoir|devrait contenir|devrait afficher)",
    refresh: "(actualiser|actualise|actualisez|rafraîchir|rafraîchis|rafraîchissez|recharger|recharge|rechargez)",
    notification: "(notification d'erreur|notification d'avertissement|notification|message d'erreur|message d'avertissement|erreur|avertissement|toast)",
    add: "(ajouter|ajoute|ajoutez)",
    create: "(créer|crée|créez)",
    remove: "(supprimer|supprime|supprimez|effacer|efface|effacez)",
    search: "(rechercher|recherche|recherchez|chercher|cherche|cherchez)",
    select: "(sélectionner|sélectionne|sélectionnez|choisir|choisis|choisissez)",
    mark: "(sélectionner|sélectionne|sélectionnez|cocher|coche|cochez|marquer|marque|marquez)",
    click: "(cliquer|clique|cliquez|appuyer|appuie|appuyez)",
    switch: "(passer|passe|passez|basculer|bascule|basculez)",
    wait: "(attendre|attends|attendez|patienter|patiente|patientez)",
    remember: "(mémoriser|mémorise|mémorisez|retenir|retiens|retenez|conserver|conserve|conservez|stocker|stocke|stockez|noter|note|notez|garder|garde|gardez)",
    as: "(comme|en tant que|sous le nom)"
};

const VISIBILITY: StateWords = {
    positive: "visible", negative: "hidden",
    words: ["(visible|visibles|affiché|affichée|disponible)", "(masqué|masquée|caché|cachée|invisible|indisponible)"]
};

const FIELD_STATES: Array<StateWords> = [
    VISIBILITY,
    { positive: "editable", negative: "locked", words: ["(modifiable|éditable|déverrouillé|déverrouillée|activé|activée)", "(verrouillé|verrouillée|en lecture seule|désactivé|désactivée|grisé|grisée)"] },
    { positive: "required", negative: "notRequired", words: ["(obligatoire|requis|requise)"] },
    { positive: "optional", negative: "notOptional", words: ["(facultatif|facultative|optionnel|optionnelle)"] },
    { positive: "recommended", negative: "notRecommended", words: ["(recommandé|recommandée)"] },
    { positive: "empty", negative: "notEmpty", words: ["vide", "(rempli|remplie|renseigné|renseignée)"] }
];

const TAB_STATES: Array<StateWords> = [
    VISIBILITY,
    { positive: "expanded", negative: "collapsed", words: ["(développé|développée|déplié|dépliée|ouvert|ouverte|actif|active|sélectionné|sélectionnée)", "(réduit|réduite|replié|repliée|fermé|fermée)"] }
];

const statePatterns = (subject: string, states: Array<StateWords>) => stateSentences(FR, subject, states);

const COUNT_WORDS = {
    min: "(au moins|au minimum|un minimum de|pas moins de)",
    max: "(au maximum|au plus|un maximum de|pas plus de|jusqu'à)",
    more: "plus de",
    less: "moins de",
    exact: "[exactement ]",
    none: `(n'a|ne contient|n'affiche|ne montre|ne doit avoir|ne doit contenir|ne doit afficher) (aucun |aucune |pas d'|pas de )${FR.records}`,
    empty: "vide"
};

const countPatterns = (subject: string, emptySubject: string) => countSentences({ ...FR, ...COUNT_WORDS }, subject, emptySubject);

// Negative operators come first, as the positive ones are part of them
const FILTER_OPERATORS: Array<[operator: string, words: string]> = [
    ["not-null", "[qui ](avec des données|avec des valeurs|avec une valeur|n'est pas vide|non vide|renseigné|renseignée|a une valeur)"],
    ["null", "[qui ](sans données|sans valeur|est vide|soit vide|vide)"],
    ["not-like", "[qui ](ne contient pas|ne contenant pas|ne contienne pas) {values*}"],
    ["like", "[qui ](contient|contienne|contenant) {values*}"],
    ["begins-with", "[qui ](commence par|commençant par|débute par|débutant par) {values*}"],
    ["ends-with", "[qui ](se termine par|se terminant par|finit par|finissant par) {values*}"],
    ["on-or-after", "(depuis le |depuis |à partir du |à partir de |à partir d'){values*}"],
    ["on-or-before", "(jusqu'au |jusqu'à |jusqu'en ){values*}"],
    ["gt", "[qui est |qui soit |est ](supérieur à|supérieure à|plus grand que|plus de) {values*}"],
    ["lt", "[qui est |qui soit |est ](inférieur à|inférieure à|plus petit que|moins de) {values*}"],
    ["ne", "[qui ](n'est pas égal à|n'est pas égale à|n'est pas|différent de|différente de|autre que) {values*}"],
    ["eq", "[qui ](est égal à|est égale à|égal à|égale à|est|soit|avec la valeur|vaut|le) {values*}"],
    ["eq", "{values!}"]
];

const FR_WEB = webSentences({
    on: { website: "(sur|dans) ~(site web|site|portail)", custom: "(sur|dans) ~(page personnalisée|application canevas|application canvas)", dialog: `(dans|sur) ${FR.dialog}`, screen: "(à|sur) ~écran" },
    upload: "(téléverser|téléverse|téléversez|charger|charge|chargez|joindre|joins|joignez) {file!} (avec|dans|via) ~[bouton |champ ]{name*}",
    click: "(cliquer|clique|cliquez|appuyer|appuie|appuyez|ouvrir|ouvre|ouvrez)[ sur] ~[bouton |lien |onglet ]",
    set: ["(définir|définis|définissez|mettre|mets|mettez|remplir|remplis|remplissez) ~[champ ]{field+} (à|sur|avec|comme) {value*}", "(saisir|saisis|saisissez|entrer|entre|entrez|sélectionner|sélectionne|sélectionnez) {value+} (dans|pour|comme) ~[champ ]{field*}"],
    shown: "(s'affiche|est affiché|est affichée|est visible|apparaît)",
    notShown: "(ne s'affiche pas|n'est pas affiché|n'est pas affichée|n'est pas visible|n'apparaît pas)",
    is: "(est|doit être|a la valeur)",
    page: { contains: `${FR.check}(la page|l'écran) (contient|affiche)`, containsNot: `${FR.check}(la page|l'écran) (ne contient pas|n'affiche pas)` }
});

export const fr: LanguagePack = {
    "data.create": {
        description: "Crée un enregistrement directement par la Web API, ce qui est bien plus rapide que par l'interface. Idéal pour préparer des données de test. Les colonnes sont des noms logiques. Ajoutez \"comme <nom>\" pour réutiliser l'enregistrement plus tard avec {{nom}}.",
        patterns: [
            `(créer|crée|créez|insérer|insère|insérez) ~{entity+} ${FR.api}[ avec ~(valeurs|données)[ suivantes]] ${FR.as} {name}`,
            `(créer|crée|créez|insérer|insère|insérez) ~{entity+} ${FR.api}[ avec ~(valeurs|données)[ suivantes]]`
        ],
        examples: ["Créer un compte via l'API comme client"]
    },
    "data.delete": {
        description: "Supprime par la Web API un enregistrement mémorisé. Idéal pour le nettoyage. N'échoue pas si l'enregistrement n'existe déjà plus.",
        patterns: [`${FR.remove} ~[enregistrement ]{record!} ${FR.api}`],
        examples: ["Supprimer {{client}} via l'API"]
    },
    "variables.define": {
        description: "Définit une variable utilisable dans les étapes suivantes avec {{nom}}.",
        patterns: ["(définir|définis|définit|définissez) ~variable {name} (comme|à|sur|=) {value*}"],
        examples: ["Définir la variable entreprise comme \"Contoso {{random}}\""]
    },
    "variables.rememberRecord": {
        description: "Mémorise l'enregistrement actuellement ouvert, pour le rouvrir, l'utiliser dans des recherches ou le supprimer lors du nettoyage.",
        patterns: [`${FR.remember} ~(id de l'enregistrement|identifiant de l'enregistrement|enregistrement actuel|enregistrement|identifiant|id) ${FR.as} {name}`],
        examples: ["Mémoriser l'enregistrement comme client"]
    },
    "variables.rememberValue": {
        description: "Mémorise la valeur actuelle d'un champ dans une variable.",
        patterns: [`${FR.remember} ${FR.valueOf}${FR.field}{field+} ${FR.as} {name}`],
        examples: ["Mémoriser la valeur de Nom du compte comme entreprise"]
    },
    "other.screenshot": {
        description: "Fait une capture d'écran de toute la page.",
        patterns: ["(prendre|prends|prenez|faire|fais|faites|capturer|capture|capturez) ~(capture d'écran|copie d'écran|capture|écran|screenshot)[ (sous le nom|nommée|appelée|comme) {name+}]"],
        examples: ["Faire une capture d'écran", "Faire une capture d'écran sous le nom \"compte-enregistré\""]
    },
    "wait.time": {
        description: "Attend une durée fixe. Rarement nécessaire, car chaque étape attend déjà que D365 soit inactif.",
        patterns: [
            { pattern: `${FR.wait}[ pendant] {amount#} (millisecondes|milliseconde|ms)`, with: { unit: "ms" } },
            `${FR.wait}[ pendant] {amount#} (secondes|seconde|sec|s)`
        ],
        examples: ["Attendre 2 secondes"]
    },
    "wait.idle": {
        description: "Attend que D365 ait terminé tous les traitements en cours.",
        patterns: [
            `${FR.wait} que ~(application|page|formulaire|système|enregistrement) (soit|est) (prêt|prête|chargé|chargée|inactif|inactive|disponible)`,
            `${FR.wait} que ~(application|page|formulaire|système|enregistrement) (se charge|ait fini de charger|ait terminé de charger|finisse de charger)`,
            `${FR.wait} (que tout soit chargé|que tout soit prêt|que tout se charge)`,
            `${FR.wait} ~[fin du ]chargement[ (de |du )~(application|page|formulaire|système|enregistrement)]`
        ],
        examples: ["Attendre que le formulaire soit prêt"]
    },
    "wait.until": {
        description: "Attend qu'une vérification soit satisfaite, p. ex. pour les flux, les workflows et les plug-ins asynchrones. Toute phrase de la catégorie des vérifications convient. Le formulaire ou la liste est rechargé entre les tentatives, sauf si le formulaire a des modifications non enregistrées. Attend jusqu'à une minute si aucune durée n'est indiquée.",
        patterns: waitPatterns(`${FR.wait} (jusqu'à ce que |jusqu'à ce qu'|que |qu'){condition*}`, ["(pendant au maximum|pendant au plus|au maximum|au plus)", "(jusqu'à|maximum|max|pendant)"], "(minutes|minute|min)", "(secondes|seconde|sec|s)"),
        examples: ["Attendre que Statut soit \"Approuvé\" (jusqu'à 2 minutes)", "Attendre que la sous-grille Contacts ait 2 enregistrements"]
    },
    "users.switch": {
        description: "Continue en tant qu'un autre utilisateur de test, dont la session a été enregistrée avec : npx d365-test login --as Vendeur. Chaque utilisateur conserve la page où il se trouvait, ce qui permet les allers-retours d'approbation. Chaque scénario démarre avec l'utilisateur par défaut.",
        patterns: [
            "(se connecter|me connecter|me connecte|se connecte|connecte-toi|connectez-vous|continuer|continue|continuez|agir|agis|agit|agissez|basculer|bascule|basculez) (en tant que |en tant qu'|comme )~[utilisateur |utilisatrice ]{user+}",
            "(en tant que |en tant qu')~[utilisateur |utilisatrice ]{user+}"
        ],
        examples: ["En tant que Vendeur", "Continuer en tant que \"Directeur commercial\""]
    },
    "dialog.closeHints": {
        description: "Ferme les nouveautés et autres messages de Microsoft qui couvrent l'application. Les attend quelques secondes et ne fait rien s'il n'y en a pas.",
        patterns: ["(fermer|ferme|fermez) ~(messages|annonces|conseils) de microsoft"],
        examples: ["Fermer les messages de Microsoft"]
    },
    "keys.press": {
        description: "Appuie sur une touche ou une combinaison comme Ctrl+S, là où se trouve le curseur.",
        patterns: ["(appuyer|appuie|appuyez) sur ~touche {key*}"],
        examples: ["Appuyer sur la touche Entrée"]
    },
    "dialog.confirm": {
        description: "Confirme la boîte de dialogue ouverte (OK / Oui).",
        patterns: [
            `(confirmer|confirme|confirmez|accepter|accepte|acceptez|valider|valide|validez|approuver|approuve|approuvez) ${FR.dialog}`,
            `(${FR.click} sur|${FR.select}) (ok|oui|confirmer) (dans|sur) ${FR.dialog}`
        ],
        examples: ["Confirmer la boîte de dialogue"]
    },
    "dialog.cancel": {
        description: "Annule la boîte de dialogue ouverte.",
        patterns: [
            `(annuler|annule|annulez|fermer|ferme|fermez|rejeter|rejette|rejetez|refuser|refuse|refusez) ${FR.dialog}`,
            `(${FR.click} sur|${FR.select}) (annuler|non) (dans|sur) ${FR.dialog}`
        ],
        examples: ["Annuler la boîte de dialogue"]
    },
    "navigation.openApp": {
        description: "Ouvre une application pilotée par modèle par son nom, son nom unique ou son id.",
        patterns: [
            `${FR.open} ~(application|app) {app+}`,
            `(${FR.switch}|changer|change|changez) (à |sur |vers |pour )~(application|app) {app+}`
        ],
        examples: ["Ouvrir l'application \"Centre des ventes\""]
    },
    "navigation.cancelQuickCreate": {
        description: "Ferme la création rapide sans enregistrer et abandonne la saisie.",
        patterns: ["(annuler|annule|annulez|fermer|ferme|fermez|abandonner|abandonne|abandonnez) ~(formulaire de création rapide|création rapide)"],
        examples: ["Annuler la création rapide"]
    },
    "checks.quickCreate": {
        description: "Vérifie que la création rapide d'une table est ouverte, et l'attend.",
        patterns: [`${FR.check}~création rapide (de |d'|pour )~{entity+} (est|soit|doit être) ouverte`],
        examples: ["La création rapide de contact est ouverte"]
    },
    "navigation.quickCreate": {
        description: "Ouvre le formulaire de création rapide d'une table.",
        patterns: [
            "(ouvrir|ouvre|ouvrez|lancer|lance|lancez|utiliser|utilise|utilisez|démarrer|démarre|démarrez) ~(formulaire de création rapide|création rapide) (de |d'|pour )~{entity+}",
            "création rapide (de |d'|pour )~{entity+}"
        ],
        examples: ["Ouvrir la création rapide de contact"]
    },
    "navigation.openRememberedRecord": {
        description: "Ouvre un enregistrement mémorisé ou créé précédemment.",
        patterns: [`${FR.open} ~enregistrement {record!}`],
        examples: ["Ouvrir l'enregistrement {{client}}"]
    },
    "navigation.openView": {
        description: "Change la vue de la liste, ou ouvre la liste d'une table avec une vue.",
        patterns: [`(${FR.open}|${FR.switch} (à|sur|vers)|changer pour|afficher|affiche|affichez|montrer|montre|montrez) ~vue {view!}[ (de |d'|des |pour )~{entity+}]`],
        examples: ["Passer à la vue \"Comptes actifs\"", "Ouvrir la vue \"Comptes actifs\" des comptes"]
    },
    "grid.search": {
        description: "Recherche dans la liste par mot clé, avec la zone de recherche située au-dessus.",
        patterns: [`${FR.search} {text+} dans ${FR.list}`],
        examples: ["Rechercher \"Contoso\" dans la liste"]
    },
    "grid.sort": {
        description: "Trie la liste par une colonne.",
        patterns: [
            ...withConstants({ direction: "descending" }, `(trier|trie|triez|classer|classe|classez) ${FR.list} par ~[colonne ]{column+} (par ordre décroissant|en ordre décroissant|dans l'ordre décroissant|de manière décroissante|décroissant|desc)`),
            ...withConstants({ direction: "ascending" }, `(trier|trie|triez|classer|classe|classez) ${FR.list} par ~[colonne ]{column+}[ (par ordre croissant|en ordre croissant|dans l'ordre croissant|de manière croissante|croissant|asc)]`)
        ],
        examples: ["Trier la liste par Nom du compte", "Trier la liste par Nom du compte par ordre décroissant"]
    },
    "grid.clearFilter": {
        description: "Retire le filtre d'une colonne de la liste.",
        patterns: [`(${FR.remove}|enlever|enlève|enlevez|retirer|retire|retirez) ~filtre (de |d'|du |sur )~[colonne ]{column+}`],
        examples: ["Effacer le filtre de Nom du compte"]
    },
    "grid.filter": {
        description: "Filtre la liste sur une colonne avec le menu de son en-tête : est, n'est pas, contient, commence par, se termine par, avec des données, sans données, supérieur à, inférieur à, depuis et jusqu'à. Les choix acceptent plusieurs valeurs.",
        patterns: filterSentences(`(filtrer|filtre|filtrez) ${FR.list} (par|sur) ~[colonne ]{column+}`, FILTER_OPERATORS),
        examples: ["Filtrer la liste par Ville qui contient \"Madrid\"", "Filtrer la liste par Priorité égale à \"Élevée\", \"Normale\"", "Filtrer la liste par Date d'échéance depuis aujourd'hui", "Filtrer la liste par Téléphone principal sans données"]
    },
    "grid.selectRecords": {
        description: "Sélectionne tous les enregistrements de la liste ou plusieurs d'entre eux, pour y exécuter une commande à l'étape suivante. La numérotation commence à 1.",
        patterns: [
            ...withConstants({ all: "true" }, `${FR.mark} (tous|toutes) ~(enregistrements|lignes)[ ${FR.inOf}${FR.list}]`),
            `${FR.mark} ~(enregistrements|lignes) {positions+}[ ${FR.inOf}${FR.list}]`
        ],
        examples: ["Sélectionner les enregistrements 1, 2 et 3 de la liste", "Sélectionner tous les enregistrements"]
    },
    "grid.openRecord": {
        description: "Ouvre un enregistrement de la liste affichée. La numérotation commence à 1.",
        patterns: [
            `${FR.open} ~(enregistrement|ligne) {position#}[ ${FR.inOf}${FR.list}]`,
            `${FR.open} ~{position} (enregistrement|ligne)[ ${FR.inOf}${FR.list}]`
        ],
        examples: ["Ouvrir l'enregistrement 1 de la liste", "Ouvrir le premier enregistrement"]
    },
    "grid.selectRecord": {
        description: "Sélectionne un enregistrement de la liste affichée. La numérotation commence à 1.",
        patterns: [
            `${FR.mark} ~(enregistrement|ligne) {position#}[ ${FR.inOf}${FR.list}]`,
            `${FR.mark} ~{position} (enregistrement|ligne)[ ${FR.inOf}${FR.list}]`
        ],
        examples: ["Sélectionner l'enregistrement 2 de la liste"]
    },
    "subgrid.openRecord": {
        description: "Ouvre un enregistrement d'une sous-grille. La numérotation commence à 1.",
        patterns: [
            `${FR.open} ~(enregistrement|ligne) {position#} ${FR.inOf}${FR.subgrid}{subgrid+}`,
            `${FR.open} ~{position} (enregistrement|ligne) ${FR.inOf}${FR.subgrid}{subgrid+}`
        ],
        examples: ["Ouvrir l'enregistrement 1 de la sous-grille Contacts", "Ouvrir le premier enregistrement de Contacts"]
    },
    "subgrid.newRecord": {
        description: "Clique sur le bouton d'ajout d'un enregistrement d'une sous-grille.",
        patterns: [
            `(${FR.add}|${FR.create}) ~[nouveau |nouvel |nouvelle ](enregistrement|ligne) (dans|à|sur) ${FR.subgrid}{subgrid+}`,
            `(${FR.add}|${FR.create}) ~[nouveau |nouvel |nouvelle ]{entity+} (dans|à|sur) ${FR.subgridWord} {subgrid+}`
        ],
        examples: ["Ajouter un nouvel enregistrement dans la sous-grille Contacts"]
    },
    "subgrid.refresh": {
        description: "Actualise une sous-grille.",
        patterns: [`${FR.refresh} ${FR.subgridWord} {subgrid+}`],
        examples: ["Actualiser la sous-grille Contacts"]
    },
    "navigation.openList": {
        description: "Ouvre la liste des enregistrements d'une table.",
        patterns: [
            `${FR.open} ${FR.list} ${FR.of}~{entity+}`,
            "(afficher|affiche|affichez|montrer|montre|montrez|lister|liste|listez) (tous|toutes) ~{entity+}"
        ],
        examples: ["Ouvrir la liste des comptes", "Afficher tous les comptes"]
    },
    "navigation.openTab": {
        description: "Ouvre un onglet du formulaire, par son libellé ou son nom.",
        patterns: [
            `${FR.open} ~onglet {tab+}`,
            `(${FR.select}|${FR.click} sur|développer|développe|développez|${FR.switch} (à|sur)) ~onglet {tab+}`
        ],
        examples: ["Ouvrir l'onglet Détails", "Aller à l'onglet Détails"]
    },
    "navigation.switchForm": {
        description: "Passe à un autre formulaire de la table, par son libellé ou son id.",
        patterns: [
            `(${FR.switch}|changer|change|changez) (au |à |sur |vers |pour )~formulaire {form+}`,
            `(utiliser|utilise|utilisez|${FR.select}) ~formulaire {form+}`
        ],
        examples: ["Passer au formulaire \"Compte pour l'expérience interactive\""]
    },
    "navigation.newRecord": {
        description: "Ouvre le formulaire de création d'un nouvel enregistrement. Les tables peuvent être désignées par leur nom logique ou leur nom complet.",
        patterns: [
            `(${FR.create}|ouvrir|ouvre|ouvrez|${FR.add}) ~(nouveau|nouvel|nouvelle) formulaire (de |d')~{entity+}`,
            `(${FR.create}|ouvrir|ouvre|ouvrez|${FR.add}) ~(nouveau|nouvel|nouvelle) {entity+}`,
            "(nouveau|nouvel|nouvelle) {entity+}",
            `${FR.open} ~formulaire de (création|saisie) (de |d'|pour )~{entity+}`,
            `${FR.create} ~{entity+}`
        ],
        examples: ["Créer un nouveau compte", "Ouvrir un nouveau contact"]
    },
    "navigation.openRecord": {
        description: "Ouvre un enregistrement existant par son nom (qui doit être unique), son id ou un enregistrement mémorisé.",
        patterns: [
            `${FR.open} ~{entity+} (nommé|nommée|appelé|appelée|intitulé|intitulée|avec ~nom|avec ~identifiant|avec ~id) {name!}`,
            `${FR.open} ~{entity+} {name!}`
        ],
        examples: ["Ouvrir le compte \"Contoso\"", "Ouvrir le contact nommé \"Jane Doe\""]
    },
    "fields.fill": {
        description: "Renseigne plusieurs champs à la fois. Nécessite en dessous un tableau (ou une liste imbriquée) avec une ligne par champ : champ et valeur.",
        patterns: [
            "(remplir|remplis|remplissez|compléter|complète|complétez|renseigner|renseigne|renseignez) ~(formulaire|champs|enregistrement)[ avec ~(valeurs|données)[ suivantes]]",
            "(remplir|remplis|remplissez|renseigner|renseigne|renseignez|définir|définis|définissez|saisir|saisis|saisissez) ~(champs suivants|valeurs suivantes|données suivantes)"
        ],
        examples: ["Remplir le formulaire"]
    },
    "fields.pickAdvanced": {
        description: "Recherche un enregistrement avec la recherche avancée, la boîte de dialogue du lien situé sous les résultats d'un champ de recherche.",
        patterns: [`${FR.search} {text+} dans ~(recherche avancée|lookup avancé) (de |d'|du |pour )${FR.field}{field+} et ${FR.select} {record+}`],
        examples: ["Rechercher \"Jane\" dans la recherche avancée de Contact principal et sélectionner \"Jane Doe\""]
    },
    "fields.pick": {
        description: "Saisit dans un champ de recherche et choisit l'un des enregistrements proposés. Contrairement à la définition du champ, les filtres de la recherche sont respectés.",
        patterns: [`${FR.search} {text+} dans ${FR.field}{field+} et ${FR.select} {record+}`],
        examples: ["Rechercher \"Jane\" dans Contact principal et sélectionner \"Jane Doe\""]
    },
    "record.saveFails": {
        description: "Tente d'enregistrer et attend que l'enregistrement soit refusé, p. ex. à cause d'un champ obligatoire ou d'une validation. Vérifie éventuellement le message d'erreur.",
        patterns: [
            "~(enregistrer|enregistrement|sauvegarder|sauvegarde)[ ~(enregistrement|formulaire)| (de |d'|du )~(enregistrement|formulaire)] (échoue|doit échouer|devrait échouer|est refusé|est refusée|est rejeté|est rejetée)[ avec {message*}]",
            "~(enregistrement|formulaire) ne (peut|doit|devrait) pas (être enregistré|pouvoir être enregistré)[ (parce que|car) {message*}]"
        ],
        examples: ["L'enregistrement échoue", "L'enregistrement échoue avec \"Nom du compte\""]
    },
    "record.save": {
        description: "Enregistre l'enregistrement. Les avertissements de doublons le font échouer, sauf si vous demandez de les ignorer.",
        patterns: [
            { pattern: "(enregistrer|enregistre|enregistrez|sauvegarder|sauvegarde|sauvegardez)[ ~(enregistrement|formulaire|modifications)] (en ignorant|et ignorer|et ignore|et ignorez|en acceptant) ~[éventuels ](doublons|avertissement de doublons|détection des doublons|détection de doublons)", with: { duplicates: "ignore" } },
            "(enregistrer|enregistre|enregistrez|sauvegarder|sauvegarde|sauvegardez)[ ~(enregistrement|formulaire|modifications)]"
        ],
        examples: ["Enregistrer", "Enregistrer l'enregistrement", "Enregistrer l'enregistrement en ignorant les doublons"]
    },
    "record.delete": {
        description: "Supprime l'enregistrement ouvert, avec le bouton de suppression et la confirmation de la boîte de dialogue.",
        patterns: [`${FR.remove} ~enregistrement[ actuel| en cours]`],
        examples: ["Supprimer l'enregistrement"]
    },
    "record.deactivate": {
        description: "Désactive l'enregistrement ouvert.",
        patterns: ["(désactiver|désactive|désactivez) ~enregistrement[ actuel| en cours]"],
        examples: ["Désactiver l'enregistrement"]
    },
    "record.activate": {
        description: "Active l'enregistrement ouvert.",
        patterns: ["(activer|active|activez|réactiver|réactive|réactivez) ~enregistrement[ actuel| en cours]"],
        examples: ["Activer l'enregistrement"]
    },
    "process.moveTo": {
        description: "Avance ou recule dans le flux de processus d'entreprise jusqu'à ce qu'une étape soit active. L'enregistrement doit être enregistré.",
        patterns: [`(${FR.switch}|aller|va|allez|revenir|reviens|revenez) (à |vers )~(étape|phase) {stage*}`],
        examples: ["Passer à l'étape \"Proposer\""]
    },
    "process.switch": {
        description: "Change de flux de processus d'entreprise.",
        patterns: [`(${FR.switch}) (au|vers le) (flux de processus d'entreprise|processus d'entreprise|flux de processus|processus) {name*}`],
        examples: ["Passer au processus \"Voie rapide\""]
    },
    "process.move": {
        description: "Fait passer le flux de processus d'entreprise à l'étape suivante ou précédente, ou le termine. L'enregistrement doit être enregistré.",
        patterns: [
            ...withConstants({ action: "next" }, `(${FR.switch}|avancer|avance|avancez|aller|va|allez|vais|continuer|continue|continuez) (à |vers )~(étape suivante|phase suivante|prochaine étape|prochaine phase)`),
            ...withConstants({ action: "previous" }, `(revenir|reviens|revenez|retourner|retourne|retournez|${FR.switch}|aller|va|allez|vais) (à |vers )~(étape précédente|phase précédente)`),
            ...withConstants({ action: "finish" }, "(terminer|termine|terminez|finir|finis|finissez|finaliser|finalise|finalisez|achever|achève|achevez) ~(flux de processus d'entreprise|processus d'entreprise|flux de processus|processus)")
        ],
        examples: ["Passer à l'étape suivante", "Revenir à l'étape précédente", "Terminer le processus"]
    },
    "timeline.add": {
        description: "Ajoute une note, une tâche ou un appel téléphonique à la chronologie de l'enregistrement. Il est créé par la Web API. L'enregistrement doit être enregistré.",
        patterns: ([["note", "note"], ["task", "tâche"], ["phonecall", "(appel téléphonique|appel)"]] as const).flatMap(([type, word]) => withConstants({ type }, `${FR.add} ~${word} {text!}[ (à |au |dans )~(chronologie|enregistrement)]`)),
        examples: ["Ajouter une note \"Rappelé\"", "Ajouter une tâche \"Envoyer l'offre\" à la chronologie", "Ajouter un appel téléphonique \"Premier contact\""]
    },
    "record.refresh": {
        description: "Recharge les données du formulaire sans enregistrer.",
        patterns: [`${FR.refresh} ~(enregistrement|formulaire|page)`],
        examples: ["Actualiser le formulaire"]
    },
    "fields.clear": {
        description: "Vide la valeur d'un champ.",
        patterns: [
            `(${FR.remove}|vider|vide|videz) ~valeur (de |d'|du )${FR.field}{field+}`,
            `(${FR.remove}|vider|vide|videz) ${FR.field}{field+}`
        ],
        examples: ["Vider Téléphone principal"]
    },
    "fields.set": {
        description: "Définit un champ, trouvé par son libellé ou son nom logique. Fonctionne comme un utilisateur : les champs masqués ou verrouillés le font échouer. Les options sont indiquées par leur libellé, les recherches par le nom de l'enregistrement et les dates comme 2026-12-31, 31/12/2026, aujourd'hui, demain ou aujourd'hui + 7 jours. Utilisez vide pour effacer.",
        patterns: [
            `(définir|définis|définissez|mettre à jour|mets à jour|mettez à jour|mettre|mets|mettez|régler|règle|réglez|modifier|modifie|modifiez|changer|change|changez|remplir|remplis|remplissez|renseigner|renseigne|renseignez) ${FR.field}{field+} (à|sur|avec|comme|en|=) {value*}`,
            `(saisir|saisis|saisissez|écrire|écris|écrivez|entrer|entre|entrez|taper|tape|tapez|mettre|mets|mettez|inscrire|inscris|inscrivez) {value+} (dans|en|comme) ${FR.field}{field+}`,
            `${FR.select} {value+} (dans|pour|comme) ${FR.field}{field+}`
        ],
        examples: ["Définir Nom du compte sur \"Contoso\"", "Saisir \"Contoso\" dans Nom du compte", "Sélectionner \"Client\" dans Type de relation", "Mettre Limite de crédit à 50000", "Définir Contact principal sur \"Jane Doe\""]
    },
    "buttons.click": {
        description: "Clique sur un bouton de la barre de commandes par son libellé. Trouve aussi les boutons du menu \"plus de commandes\".",
        patterns: [`(${FR.click}|presser|presse|pressez)[ sur] ~[bouton |commande ]{button+}`],
        examples: ["Cliquer sur le bouton \"Vérifier le crédit\"", "Cliquer sur Actualiser"]
    },
    "checks.dialog": {
        description: "Vérifie si une boîte de dialogue est ouverte et, éventuellement, ce qu'elle dit.",
        patterns: [
            { pattern: `${FR.check}${FR.dialog} (dit|affiche|contient|indique|doit dire|doit afficher|doit contenir|doit indiquer|avec ~texte) {text*}`, with: { mode: "text" } },
            ...withConstants({ mode: "closed" },
                `${FR.check}(aucun|aucune) ${DIALOG_WORD} (n'est|ne doit être) (ouvert|ouverte|affiché|affichée|visible)`,
                `${FR.check}(aucun|aucune) ${DIALOG_WORD} (n'apparaît|ne s'affiche|ne s'ouvre)`,
                `${FR.check}${FR.dialog} ${FR.notBe} (ouvert|ouverte|affiché|affichée|visible)`,
                `${FR.check}il n'y a (pas de|aucun|aucune) ${DIALOG_WORD}`),
            ...withConstants({ mode: "open" },
                `${FR.check}${FR.dialog} ${FR.be} (ouvert|ouverte|affiché|affichée|visible)`,
                `${FR.check}${FR.dialog} (apparaît|s'affiche|s'ouvre)`,
                `${FR.check}il y a ${FR.dialog}`)
        ],
        examples: ["La boîte de dialogue dit \"Voulez-vous supprimer cet enregistrement ?\"", "Une boîte de dialogue est ouverte", "Aucune boîte de dialogue n'est ouverte"]
    },
    "checks.notification": {
        description: "Vérifie si une erreur, un avertissement ou une autre notification est affiché : au-dessus du formulaire, sur un champ, pour toute l'application, en toast ou dans la boîte d'erreur d'un plug-in.",
        patterns: [
            ...withConstants({ negate: "true" },
                `${FR.check}(aucun |aucune |pas de |pas d'|il n'y a pas de |il n'y a pas d'|il n'y a aucun |il n'y a aucune )${FR.notification}[ avec ~texte]( {text!}|)[ (n'est|ne doit être) (affiché|affichée|visible)| n'apparaît| ne s'affiche]`,
                `${FR.check}~${FR.notification}[ avec ~texte] {text!} ${FR.notBe} (affiché|affichée|visible)`,
                `${FR.check}~${FR.notification}[ avec ~texte] {text!} (n'apparaît pas|ne s'affiche pas)`),
            `${FR.check}${FR.field}{field+} (affiche|a|montre|doit afficher|doit avoir|devrait afficher) ~${FR.notification} {text!}`,
            `${FR.check}~${FR.notification}[ avec ~texte] {text!} (${FR.be} (affiché|affichée|visible)|apparaît|s'affiche)`,
            `${FR.check}il y a ~${FR.notification}[ avec ~texte]( {text!}|)`,
            `${FR.check}~${FR.notification} (dit|affiche|contient|indique|doit dire|doit afficher|doit contenir) {text*}`,
            `${FR.check}~${FR.notification} (${FR.be} (affiché|affichée|visible)|apparaît|s'affiche)`
        ],
        examples: ["La notification \"Limite de crédit dépassée\" est affichée", "Une erreur avec le texte \"refusé\" s'affiche", "Téléphone principal affiche l'erreur \"Numéro non valide\"", "Aucune notification n'est affichée"]
    },
    "checks.stage": {
        description: "Vérifie l'étape active du flux de processus d'entreprise.",
        patterns: [
            { pattern: `${FR.check}~(étape|phase) (active|actuelle|en cours)[ du processus] ${FR.notBe} {stage*}`, with: { negate: "true" } },
            `${FR.check}~(étape|phase) (active|actuelle|en cours)[ du processus] ${FR.be} {stage*}`
        ],
        examples: ["L'étape active est \"Qualifier\""]
    },
    "checks.timeline": {
        description: "Vérifie si une entrée de la chronologie contient un texte. Seules les entrées chargées comptent, c'est-à-dire les plus récentes.",
        patterns: [
            { pattern: `${FR.check}~chronologie (ne contient pas|n'affiche pas|ne montre pas|ne doit pas contenir|ne doit pas afficher) {text*}`, with: { negate: "true" } },
            `${FR.check}~chronologie (contient|contienne|affiche|montre|doit contenir|doit afficher) {text*}`
        ],
        examples: ["La chronologie contient \"Rappelé\""]
    },
    "checks.lookupOffers": {
        description: "Vérifie quels enregistrements propose un champ de recherche, p. ex. parce qu'il est filtré. Le champ doit être vide.",
        patterns: [
            { pattern: `${FR.check}~(champ de recherche|recherche|lookup) {field+} (ne propose pas|n'offre pas|ne trouve pas|ne doit pas proposer) {records*}`, with: { negate: "true" } },
            `${FR.check}~(champ de recherche|recherche|lookup) {field+} (propose|offre|trouve|doit proposer) {records*}`
        ],
        examples: ["La recherche Contact principal propose \"Jane Doe\"", "La recherche Contact principal ne propose pas \"Contoso\""]
    },
    "checks.cell": {
        description: "Vérifie le texte d'une cellule de la liste, exactement tel qu'il est affiché. La numérotation commence à 1.",
        patterns: [
            { pattern: `${FR.check}~(colonne|cellule) {column+} (de |d'|du |dans )~(ligne|enregistrement) {position#}[ ${FR.inOf}${FR.list}] ${FR.notBe} {value*}`, with: { mode: "not" } },
            { pattern: `${FR.check}~(colonne|cellule) {column+} (de |d'|du |dans )~(ligne|enregistrement) {position#}[ ${FR.inOf}${FR.list}] (contient|doit contenir) {value*}`, with: { mode: "contains" } },
            { pattern: `${FR.check}~(colonne|cellule) {column+} (de |d'|du |dans )~(ligne|enregistrement) {position#}[ ${FR.inOf}${FR.list}] ${FR.be} {value*}`, with: { mode: "is" } }
        ],
        examples: ["La colonne Téléphone principal de la ligne 1 est \"555-0100\""]
    },
    "checks.listContains": {
        description: "Vérifie si la liste affiche un texte dans une cellule. Seules les lignes visibles à l'écran comptent ; dans les longues listes, recherchez d'abord l'enregistrement.",
        patterns: [
            { pattern: `${FR.check}${FR.list} (ne contient pas|n'affiche pas|ne montre pas|ne doit pas contenir|ne doit pas afficher) {text!}`, with: { negate: "true" } },
            `${FR.check}${FR.list} (contient|contienne|affiche|montre|doit contenir|doit afficher) {text!}`
        ],
        examples: ["La liste contient \"Contoso\"", "La liste ne contient pas \"Fabrikam\""]
    },
    "checks.quickView": {
        description: "Vérifie la valeur d'un champ d'une vue rapide, trouvée par son nom ou son libellé.",
        patterns: [
            { pattern: `${FR.check}${FR.field}{field+} (de |d'|dans )~vue rapide {quickView} ${FR.notBe} {value*}`, with: { negate: "true" } },
            `${FR.check}${FR.field}{field+} (de |d'|dans )~vue rapide {quickView} ${FR.be} {value*}`
        ],
        examples: ["L'adresse de messagerie de la vue rapide \"Fiche contact\" est \"jane.doe@example.com\""]
    },
    "checks.recordSaved": {
        description: "Vérifie que l'enregistrement est enregistré, c'est-à-dire qu'il existe et n'a pas de modifications non enregistrées.",
        patterns: [
            ...withConstants({ state: "dirty" },
                `${FR.check}~(enregistrement|formulaire) (a|contient|doit avoir) ~(modifications|changements) (non enregistrées|non enregistrés|en attente)`,
                `${FR.check}~(enregistrement|formulaire) (n'est pas|n'a pas été|ne doit pas être) enregistré`),
            ...withConstants({ state: "saved" },
                `${FR.check}~(enregistrement|formulaire) (est|soit|a été|doit être) [bien ]enregistré`,
                `${FR.check}~(enregistrement|formulaire) (n'a pas de|n'a aucune|n'a aucun) (modifications|modification|changements|changement) (non enregistrées|non enregistrée|non enregistrés|non enregistré|en attente)`)
        ],
        examples: ["L'enregistrement est enregistré", "Le formulaire a des modifications non enregistrées"]
    },
    "checks.listCount": {
        description: "Vérifie combien d'enregistrements affiche la liste ouverte.",
        patterns: countPatterns(`${FR.check}${FR.list}`, `${FR.check}${FR.list}`),
        examples: ["La liste affiche au moins 3 enregistrements"]
    },
    "checks.subgridCount": {
        description: "Vérifie combien d'enregistrements contient une sous-grille.",
        patterns: countPatterns(`${FR.check}${FR.subgrid}{subgrid+}`, `${FR.check}${FR.subgridWord} {subgrid+}`),
        examples: ["La sous-grille Contacts a 2 enregistrements", "Contacts a au moins 1 enregistrement", "La sous-grille Opportunités est vide"]
    },
    "checks.tabState": {
        description: "Vérifie si un onglet est visible, masqué, développé ou réduit.",
        patterns: statePatterns(`${FR.check}~onglet {tab+}`, TAB_STATES),
        examples: ["L'onglet Administration est masqué", "L'onglet Détails est visible"]
    },
    "checks.sectionState": {
        description: "Vérifie si une section est visible ou masquée.",
        patterns: statePatterns(`${FR.check}~section {section+}[ (de |d'|dans |sur )~onglet {tab+}]`, [VISIBILITY]),
        examples: ["La section \"Détails du partenaire\" est masquée", "La section Facturation de l'onglet Détails est visible"]
    },
    "checks.buttonState": {
        description: "Vérifie si un bouton de la barre de commandes est disponible.",
        patterns: statePatterns(`${FR.check}~(bouton|commande) {button+}`, [VISIBILITY]),
        examples: ["Le bouton \"Désactiver\" est visible", "Le bouton \"Activer\" n'est pas visible"]
    },
    "checks.options": {
        description: "Vérifie si un champ de choix propose certaines options.",
        patterns: [
            { pattern: `${FR.check}${FR.field}{field+} (n'a pas|n'offre pas|ne propose pas|ne contient pas|ne doit pas avoir|ne doit pas proposer|ne doit pas contenir) [d'|de ]~(options|option) {options*}`, with: { negate: "true" } },
            `${FR.check}${FR.field}{field+} (a|offre|propose|contient|doit avoir|doit proposer|doit contenir) ~(options|option) {options*}`
        ],
        examples: ["Mode de livraison a les options \"DHL\", \"FedEx\"", "Mode de livraison n'a pas l'option \"UPS\""]
    },
    "checks.fieldState": {
        description: "Vérifie l'état d'un champ : visible, masqué, verrouillé, modifiable, obligatoire, recommandé, facultatif, vide ou rempli.",
        patterns: [
            ...withConstants({ state: "empty" }, `${FR.check}${FR.field}{field+} (n'a pas de|n'a aucune|ne doit pas avoir de) valeur`),
            ...withConstants({ state: "notEmpty" }, `${FR.check}${FR.field}{field+} (a|doit avoir|devrait avoir) ~valeur`),
            ...withConstants({ state: "hidden" }, `${FR.check}${FR.field}{field+} (n'apparaît pas|n'apparaît plus|ne s'affiche pas|ne s'affiche plus|disparaît)`),
            ...withConstants({ state: "visible" }, `${FR.check}${FR.field}{field+} (apparaît|s'affiche)`),
            ...statePatterns(`${FR.check}${FR.field}{field+}`, FIELD_STATES)
        ],
        examples: ["Limite de crédit est verrouillée", "Limite de crédit est obligatoire", "Téléphone principal est vide", "Vérifier que Limite de crédit n'est pas visible"]
    },
    "checks.compare": {
        description: "Compare un champ numérique ou de date avec une valeur.",
        patterns: [
            { pattern: `${FR.check}${FR.valueOf}${FR.field}{field+} (est supérieur ou égal à|est supérieure ou égale à|est au moins|doit être au moins|doit être supérieur ou égal à|doit être supérieure ou égale à|n'est pas inférieur à|n'est pas inférieure à|>=) {value*}`, with: { mode: "gte" } },
            { pattern: `${FR.check}${FR.valueOf}${FR.field}{field+} (est inférieur ou égal à|est inférieure ou égale à|est au plus|est au maximum|doit être au plus|doit être inférieur ou égal à|doit être inférieure ou égale à|n'est pas supérieur à|n'est pas supérieure à|<=) {value*}`, with: { mode: "lte" } },
            { pattern: `${FR.check}${FR.valueOf}${FR.field}{field+} (est supérieur à|est supérieure à|est plus grand que|est postérieur à|est postérieure à|doit être supérieur à|doit être supérieure à|doit être postérieur à|doit être postérieure à|>) {value*}`, with: { mode: "gt" } },
            { pattern: `${FR.check}${FR.valueOf}${FR.field}{field+} (est inférieur à|est inférieure à|est plus petit que|est antérieur à|est antérieure à|doit être inférieur à|doit être inférieure à|doit être antérieur à|doit être antérieure à|<) {value*}`, with: { mode: "lt" } }
        ],
        examples: ["Limite de crédit est supérieure à 1000", "Heure de la dernière mise en attente est inférieure ou égale à aujourd'hui"]
    },
    "checks.text": {
        description: "Vérifie si le texte d'un champ contient, commence par ou se termine par un texte. Ne tient pas compte de la casse.",
        patterns: [
            { pattern: `${FR.check}${FR.valueOf}${FR.field}{field+} (ne contient pas|ne doit pas contenir|n'inclut pas) {value*}`, with: { mode: "notContains" } },
            { pattern: `${FR.check}${FR.valueOf}${FR.field}{field+} (contient|contienne|doit contenir|devrait contenir|inclut) {value*}`, with: { mode: "contains" } },
            { pattern: `${FR.check}${FR.valueOf}${FR.field}{field+} (commence par|débute par|doit commencer par) {value*}`, with: { mode: "startsWith" } },
            { pattern: `${FR.check}${FR.valueOf}${FR.field}{field+} (se termine par|finit par|doit se terminer par|doit finir par) {value*}`, with: { mode: "endsWith" } }
        ],
        examples: ["Description contient \"crédit\"", "Nom du compte commence par \"Con\""]
    },
    "checks.value": {
        description: "Vérifie la valeur d'un champ. Les options sont comparées par leur libellé, les recherches par le nom de l'enregistrement et les dates au jour près. La vérification attend quelques secondes que la valeur apparaisse.",
        patterns: [
            { pattern: `${FR.check}${FR.valueOf}${FR.field}{field+} (n'est pas égal à|n'est pas égale à|n'est pas|ne vaut pas|ne doit pas être|ne devrait pas être|ne soit pas|est différent de|est différente de|!=|<>) {value*}`, with: { negate: "true" } },
            `${FR.check}${FR.valueOf}${FR.field}{field+} (est égal à|est égale à|est|vaut|soit|doit être égal à|doit être égale à|doit être|devrait être|a ~valeur|doit avoir ~valeur|affiche|doit afficher|==|=) {value*}`
        ],
        examples: ["Nom du compte est \"Contoso\"", "Vérifier que Type de relation est \"Client\"", "Limite de crédit doit être 50000", "Contact principal n'est pas \"John Smith\""]
    },
    "data.prepare": {
        description: "Crée par l'API Web un enregistrement avec des enregistrements liés. Leur nom se compose de {{random}}, de leur table et d'un numéro : \"{{random}} account\", \"{{random}} contact 1\". Les colonnes du premier enregistrement peuvent être indiquées sous l'étape.",
        patterns: ["(préparer|prépare|préparez) ~{entity+} avec {related+} comme {name}", "(préparer|prépare|préparez) ~{entity+} avec {related+}"],
        examples: ["Préparer un compte avec 3 contacts et une opportunité comme client"]
    },
    "data.update": {
        description: "Modifie par la Web API des colonnes d'un enregistrement mémorisé. Les colonnes sont des noms logiques. Un formulaire ouvert n'affiche la modification qu'après actualisation.",
        patterns: [`(modifier|modifie|modifiez|mettre à jour|mets à jour|mettez à jour) ~[enregistrement ]{record!} ${FR.api}[ avec ~(valeurs|données)[ suivantes]]`],
        examples: ["Modifier {{client}} via l'API"]
    },
    "data.check": {
        description: "Vérifie par la Web API des colonnes d'un enregistrement mémorisé, même absentes des formulaires. Aucune valeur ou \"vide\" signifie que la colonne est vide.",
        patterns: [`(vérifier|vérifie|vérifiez|contrôler|contrôle|contrôlez) ~[enregistrement ]{record!} ${FR.api}[ avec ~(valeurs|données)[ suivantes]]`],
        examples: ["Vérifier {{client}} via l'API"]
    },
    "data.count": {
        description: "Vérifie par la Web API combien d'enregistrements d'une table appartiennent à un enregistrement mémorisé.",
        patterns: countSentences({ ...FR, ...COUNT_WORDS, none: `(n'a|n'ont|ne contient|ne doit avoir) (aucun|aucune) {entity+} ${FR.api}`, records: `{entity+} ${FR.api}` }, `${FR.check}{record!}`),
        examples: ["{{client}} a 2 contacts via l'API", "{{client}} n'a aucune opportunité via l'API"]
    },
    "data.link": {
        description: "Lie par l'API Web deux enregistrements mémorisés d'une relation plusieurs à plusieurs, avec le nom de la relation.",
        patterns: ["(lier|lie|liez|associer|associe|associez|relier|relie|reliez) {record!} (avec|et|à) {related!} (via|par|avec)[ ~relation] {relationship}"],
        examples: ["Lier {{compte}} à {{prospect}} via accountleads_association"]
    },
    "data.cleanup": {
        description: "Supprime tous les enregistrements créés par l'API ou dans un formulaire pendant le scénario, le dernier en premier. Idéal pour le nettoyage.",
        patterns: [`${FR.remove} (toutes les données de test|tous les enregistrements créés)`],
        examples: ["Supprimer toutes les données de test"]
    },
    "checks.loadTime": {
        description: "Recharge l'enregistrement ou la liste et vérifie le temps nécessaire jusqu'à ce que D365 soit inactif.",
        patterns: [`${FR.check}~(formulaire|enregistrement|liste|page) (se charge|charge|s'ouvre|doit se charger|doit s'ouvrir) en moins de {amount#} (secondes|seconde)`],
        examples: ["Le formulaire se charge en moins de 5 secondes"]
    },
    "checks.accessibility": {
        description: "Vérifie l'accessibilité du formulaire ou de la page avec axe. Avec « graves » ou « critiques », seuls les problèmes de ce niveau ou plus comptent. Nécessite le paquet axe-core.",
        patterns: [["critical", " critique[s]"], ["serious", " (graves|grave|sérieux)"], ["minor", ""]].flatMap(([level, word]) => [["form", "formulaire"], ["page", "page"]].flatMap(([scope, name]) => withConstants({ level, scope }, `${FR.check}~${name} (n'a|ne doit avoir) (pas de|aucun) (problèmes|problème|erreurs|erreur)${word} d'accessibilité`))),
        examples: ["Le formulaire n'a aucun problème critique d'accessibilité", "La page n'a aucun problème d'accessibilité"]
    },
    "checks.looksLike": {
        description: "Compare le formulaire ou la page avec une image. La première exécution la prend, les suivantes échouent si plus de 1 % diffère.",
        patterns: [["form", "formulaire"], ["page", "page"]].flatMap(([scope, name]) => withConstants({ scope }, `${FR.check}~${name} (ressemble à|doit ressembler à) {name+} avec une tolérance de {tolerance#}( pour cent| %|%)`, `${FR.check}~${name} (ressemble à|doit ressembler à) {name*}`)),
        examples: ["Le formulaire ressemble à \"nouveau compte\"", "La page ressemble à \"tableau de bord\" avec une tolérance de 5%"]
    },
    "website.openPage": {
        description: "Ouvre une page personnalisée de l'application actuelle par son nom.",
        patterns: withConstants({ target: "custom" }, `${FR.open} ~page personnalisée {name*}`),
        examples: ["Ouvrir la page personnalisée \"Aperçu\""]
    },
    "website.signIn": {
        description: "Se connecte au site Power Pages avec un compte local. L'utilisateur et le mot de passe viennent de D365_UI_TEST_PORTAL_USERNAME et D365_UI_TEST_PORTAL_PASSWORD, pour « comme Partenaire » avec _PARTENAIRE à la fin.",
        patterns: ["(se connecter|connecte-toi|connectez-vous|me connecter) (au|à|sur) ~(site web|site|portail) (comme|en tant que) {user*}", "(se connecter|connecte-toi|connectez-vous|me connecter) (au|à|sur) ~(site web|site|portail)"],
        examples: ["Se connecter au site web", "Se connecter au site web comme Partenaire"]
    },
    "website.open": {
        description: "Ouvre le site Power Pages de la configuration, une de ses pages ou une adresse quelconque. Il reste ouvert à côté de D365 jusqu'à la fin du scénario.",
        patterns: [`${FR.open} ~(site web|site|portail) {url!}`, `${FR.open} ~(site web|site|portail)`],
        examples: ["Ouvrir le site web", "Ouvrir le site web \"/support\""]
    },
    "website.shows": {
        description: "Vérifie si le site web ou la page personnalisée affiche un texte.",
        patterns: FR_WEB.shows,
        examples: ["Sur le site web, \"Merci\" est affiché", "Sur la page personnalisée, \"Erreur\" n'est pas affiché", "\"Envoyer\" est affiché dans la boîte de dialogue", "La page contient \"Approuvé\""]
    },
    "website.click": {
        description: "Clique sur un bouton, un lien ou un texte du site web ou de la page personnalisée.",
        patterns: FR_WEB.click,
        examples: ["Sur le site web, cliquer sur \"Envoyer\"", "Sur la page personnalisée, cliquer sur \"IconButton_Accept1\"", "Cliquer sur \"Envoyer\" dans la boîte de dialogue", "Sur l'écran, cliquer sur \"Calculer\""]
    },
    "website.set": {
        description: "Remplit un champ du site web ou de la page personnalisée : texte, liste ou case à cocher.",
        patterns: FR_WEB.set,
        examples: ["Sur le site web, définir \"E-mail\" à \"anne@example.com\"", "Sur la page personnalisée, saisir \"Contoso\" dans \"Nom\"", "Dans la boîte de dialogue, définir \"Motif\" à \"Trop cher\""]
    },
    "website.upload": {
        description: "Téléverse un fichier avec un bouton ou un champ du site web, de la page personnalisée, de la boîte de dialogue ou de l'écran. Le chemin du fichier part du dossier des tests.",
        patterns: FR_WEB.upload,
        examples: ["Dans la boîte de dialogue, téléverser \"fichiers/offre.pdf\" avec \"Choisir un fichier\""]
    },
    "website.hasValue": {
        description: "Vérifie la valeur d'un champ du site web ou de la page personnalisée.",
        patterns: FR_WEB.hasValue,
        examples: ["Sur le site web, \"Pays\" est \"Espagne\""]
    }
};

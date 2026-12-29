import type { LanguagePack } from ".";
import { countSentences, CountWords, filterSentences, stateSentences, StateWords, waitPatterns, webSentences, withConstants } from "../patterns";

// Longer alternatives come first where a shorter one is their prefix. Accents are folded, so "é" and "e" are the same.
// Contractions (do, na, ao, ...) contain the article, so they are written out instead of using ~
const BE = "(é|está|são|estão|seja|sejam|esteja|estejam|deve ser|deve estar|devem ser|devem estar|deveria ser|deveria estar|tem de ser|tem que ser|tem de estar|tem que estar|fica|fique|deve ficar|passa a ser|passa a estar)";

const PT = {
    open: "(abrir|abre|abra|abro|(ir|vai|vá|vou) (para|ao|a)|(navegar|navega|navegue|navego) (para|até|ao|a)|(aceder|acede|aceda|acedo) (ao|a)|acessar|acessa|acesse|acesso)",
    check: "[(verificar|verifica|verifique|verifico|confirmar|confirma|confirme|confirmo|validar|valida|valide|valido|comprovar|comprova|comprove|comprovo|garantir|garante|garanta|garanto|assegurar|assegura|assegure|asseguro|certificar-se de|certifique-se de|certifica-te de|conferir|confere|confira|confiro|ver|vejo|veja)[ se| que| de que] ]",
    be: BE,
    notBe: `(não|já não|não mais) ${BE}`,
    field: "~[campo |coluna |atributo ]",
    valueOf: "[~valor (do|da|de) ]",
    subgrid: "~[subgrelha |sub-grelha |subgrade |sub-grade |subgrid |sub-grid |grelha |grade ]",
    subgridWord: "~(subgrelha|sub-grelha|subgrade|sub-grade|subgrid|sub-grid|grelha|grade)",
    list: "~(listagem|lista|grelha|grade|vista|exibição|visualização)",
    dialog: "~(caixa de diálogo de confirmação|caixa de diálogo|diálogo de confirmação|diálogo|mensagem|aviso|alerta|confirmação|janela pop-up|janela popup|janela|pop-up|popup)",
    api: "(via|através de|através da|através do|por|pela|usando|com) ~(web api|webapi|api)",
    records: "(registos|registo|registros|registro|linhas|linha|itens|item|elementos|elemento)",
    have: "(tem|têm|tenha|contém|contêm|contenha|mostra|mostre|apresenta|exibe|exiba|lista|deve ter|deve conter|deve mostrar|deve exibir|deveria ter|deveria conter|deveria mostrar)",
    refresh: "(atualizar|atualiza|atualize|atualizo|actualizar|actualiza|actualize|actualizo|recarregar|recarrega|recarregue|recarrego|refrescar|refresca|refresque|refresco)",
    notification: "(notificação de erro|notificação de aviso|notificação|mensagem de erro|erro|advertência|aviso)",
    record: "(registo|registro)",
    tab: "~(separador|aba|guia)",
    create: "(criar|cria|crie|crio)",
    add: "(adicionar|adiciona|adicione|adiciono|acrescentar|acrescenta|acrescente|acrescento)",
    save: "(guardar|guarda|guarde|guardo|salvar|salva|salve|salvo|gravar|grava|grave|gravo)",
    remember: "(memorizar|memoriza|memorize|memorizo|lembrar|lembra|lembre|lembro|recordar|recorda|recorde|recordo|guardar|guarda|guarde|guardo|salvar|salva|salve|salvo|armazenar|armazena|armazene|armazeno|anotar|anota|anote|anoto)",
    remove: "(eliminar|elimina|elimine|elimino|excluir|exclui|exclua|excluo|apagar|apaga|apague|apago|remover|remove|remova|removo)",
    clear: "(limpar|limpa|limpe|limpo)",
    select: "(selecionar|seleciona|selecione|seleciono|seleccionar|selecciona|seleccione|selecciono|marcar|marca|marque|marco)",
    pick: "(selecionar|seleciona|selecione|seleciono|seleccionar|selecciona|seleccione|selecciono|escolher|escolhe|escolha|escolho)",
    search: "(procurar|procura|procure|procuro|pesquisar|pesquisa|pesquise|pesquiso|buscar|busca|busque|busco)[ por]",
    click: "(clicar|clica|clique|clico|fazer clique|faz clique|faça clique|faço clique|premir|prime|prima|premo|pressionar|pressiona|pressione|pressiono|carregar|carrega|carregue|carrego)",
    wait: "(esperar|espera|espere|espero|aguardar|aguarda|aguarde|aguardo)",
    change: "(mudar|muda|mude|mudo|trocar|troca|troque|troco|alterar|altera|altere|altero)",
    show: "(mostrar|mostra|mostre|mostro|exibir|exibe|exiba|exibo)",
    shown: "(aparece|apareça|surge|é mostrada|é mostrado|é exibida|é exibido|é apresentada|é apresentado|se mostra|há|haja|existe)"
};

const FILTER_OPERATORS: Array<[operator: string, words: string]> = [
    ["not-null", "[que ](com dados|com valor|não está vazio|não está vazia|não esteja vazio|não esteja vazia|não vazio|preenchido|preenchida)"],
    ["null", "[que ](sem dados|sem valor|está vazio|está vazia|esteja vazio|esteja vazia|vazio|vazia)"],
    ["not-like", "[que ](não contém|não contenha|não contendo) {values*}"],
    ["like", "[que ](contém|contenha|contendo) {values*}"],
    ["begins-with", "[que ](começa por|comece por|começa com|comece com|começando com|inicia com|inicie com) {values*}"],
    ["ends-with", "[que ](termina em|termine em|terminando em|termina com|termine com|acaba em|acabe em) {values*}"],
    ["on-or-after", "(desde|a partir de|a partir do|a partir da) {values*}"],
    ["on-or-before", "(até ao|até o|até) {values*}"],
    ["gt", "[que seja |que é |é ](maior que|maior do que|mais de|superior a) {values*}"],
    ["lt", "[que seja |que é |é ](menor que|menor do que|menos de|inferior a) {values*}"],
    ["ne", "[que ](não é|não seja|diferente de|diferente do|diferente da|não igual a) {values*}"],
    ["eq", "[que ](é|seja|igual a|com o valor|com valor|em) {values*}"],
    ["eq", "{values!}"]
];

const VISIBILITY: StateWords = {
    positive: "visible", negative: "hidden",
    words: ["(visível|visíveis|disponível|mostrado|mostrada|exibido|exibida|apresentado|apresentada)", "(oculto|oculta|ocultado|ocultada|escondido|escondida|invisível)"]
};

const FIELD_STATES: Array<StateWords> = [
    VISIBILITY,
    {
        positive: "editable", negative: "locked",
        words: ["(editável|desbloqueado|desbloqueada|habilitado|habilitada|ativado|ativada|modificável)", "(bloqueado|bloqueada|só de leitura|somente leitura|apenas de leitura|apenas leitura|desativado|desativada|desabilitado|desabilitada)"]
    },
    { positive: "required", negative: "notRequired", words: ["(obrigatório|obrigatória|requerido|requerida)"] },
    { positive: "optional", negative: "notOptional", words: ["(opcional|opcionais)"] },
    { positive: "recommended", negative: "notRecommended", words: ["(recomendado|recomendada)"] },
    { positive: "empty", negative: "notEmpty", words: ["(vazio|vazia|em branco)", "(preenchido|preenchida|informado|informada)"] }
];

const TAB_STATES: Array<StateWords> = [
    VISIBILITY,
    {
        positive: "expanded", negative: "collapsed",
        words: ["(expandido|expandida|aberto|aberta|ativo|ativa|activo|activa|selecionado|selecionada|seleccionado|seleccionada)", "(recolhido|recolhida|fechado|fechada|contraído|contraída|colapsado|colapsada)"]
    }
];

const COUNT_WORDS: CountWords = {
    min: "(pelo menos|no mínimo|ao menos|mínimo de)", max: "(no máximo|até|não mais de|não mais que)", more: "(mais de|mais do que)", less: "(menos de|menos do que)", exact: "[(exatamente|exactamente) ]",
    none: `não ${PT.have} [(nenhum|nenhuma) ]${PT.records}`, empty: "(vazia|vazio)"
};

const countPatterns = (subject: string, emptySubject: string) => countSentences({ ...PT, ...COUNT_WORDS }, subject, emptySubject);

const DUPLICATES = "~[possíveis ](duplicados|duplicatas|aviso de duplicados|aviso de duplicidade|deteção de duplicados|detecção de duplicados|detecção de duplicatas)";
const SAVE_TARGET = `${PT.save}[ ~(registo|registro|formulário|alterações|mudanças)]`;
const TIMELINE = "~(cronologia|linha do tempo|linha cronológica|escala de tempo)";
const UNSAVED = "(alterações|mudanças) (por guardar|por gravar|por salvar|não guardadas|não gravadas|não salvas|pendentes)";
const SAVED = "(guardado|gravado|salvo)";
const NOTIFICATION_STATE = "(mostrada|mostrado|exibida|exibido|apresentada|apresentado|visível)";
const CELL = `${PT.check}~(coluna|célula) {column+} (de|da|do|na|no|em) ~(linha|registo|registro) {position#}[ (de|da|na|em) ${PT.list}]`;
const LOOKUP = `${PT.check}~(lookup|campo de pesquisa|pesquisa|procura) {field+}`;
const QUICK_VIEW = `${PT.check}${PT.field}{field+} (da|na|de|em) ~(vista rápida|exibição rápida|visualização rápida) {quickView}`;
const OPTIONS = `${PT.check}${PT.field}{field+}`;
const VALUE = `${PT.check}${PT.valueOf}${PT.field}{field+}`;

const PT_WEB = webSentences({
    on: { website: "(no|na|em) ~(site web|website|site|portal)", custom: "(no|na|em) ~(página personalizada|aplicação de tela|aplicativo de tela|app canvas)", dialog: `(no|na|em) ${PT.dialog}`, screen: "(no|na|em) ~(ecrã|tela)" },
    upload: "(carregar|carrega|carregue|anexar|anexa|anexe|enviar|envia|envie) {file!} (com|em|no|na) ~[botão |campo ]{name*}",
    click: `${PT.click}[ em| no| na] ~[botão |ligação |link |separador ]`,
    set: ["(definir|define|defina|defino|preencher|preenche|preencha|preencho) ~[campo ]{field+} (como|para|com|a) {value*}", "(escrever|escreve|escreva|escrevo|introduzir|introduz|introduza|inserir|insere|insira|selecionar|seleciona|selecione) {value+} (em|no campo|para|como) {field*}"],
    shown: "(é mostrado|é mostrada|é exibido|é exibida|está visível|é visível|aparece)",
    notShown: "(não é mostrado|não é mostrada|não é exibido|não é exibida|não está visível|não é visível|não aparece)",
    is: "(é|está|deve ser|tem o valor)",
    page: { contains: `${PT.check}(a página|o ecrã|a tela) (contém|mostra)`, containsNot: `${PT.check}(a página|o ecrã|a tela) não (contém|mostra)` }
});

export const pt: LanguagePack = {
    "data.create": {
        description: "Cria um registo diretamente via Web API, muito mais rápido do que pela interface. Ideal para preparar dados de teste. As colunas são nomes lógicos. Acrescente \"como <nome>\" para usar o registo depois como {{nome}}.",
        patterns: [
            `(criar|cria|crie|crio|inserir|insere|insira|insiro) ~{entity+} ${PT.api}[ com ~seguintes (valores|dados)] como {name}`,
            `(criar|cria|crie|crio|inserir|insere|insira|insiro) ~{entity+} ${PT.api}[ com ~seguintes (valores|dados)]`
        ],
        examples: ["Criar uma conta por API como cliente"]
    },
    "data.delete": {
        description: "Elimina via Web API um registo memorizado. Ideal para a limpeza. Não falha se o registo já não existir.",
        patterns: [`${PT.remove} ~[registo |registro ]{record!} ${PT.api}`],
        examples: ["Eliminar {{cliente}} por API"]
    },
    "variables.define": {
        description: "Define uma variável que pode ser usada em passos posteriores como {{nome}}.",
        patterns: ["(definir|define|defina|defino|estabelecer|estabelece|estabeleça|estabeleço) ~variável {name} (como|com|a|=) {value*}"],
        examples: ["Definir a variável empresa como \"Contoso {{random}}\""]
    },
    "variables.rememberRecord": {
        description: "Memoriza o registo atualmente aberto, para o voltar a abrir, usar em lookups ou eliminar na limpeza.",
        patterns: [`${PT.remember} ~(id do registo|id do registro|identificador|registo|registro|id)[ atual] como {name}`],
        examples: ["Memorizar o registo como cliente"]
    },
    "variables.rememberValue": {
        description: "Memoriza o valor atual de um campo como variável.",
        patterns: [`${PT.remember} ${PT.valueOf}${PT.field}{field+} como {name}`],
        examples: ["Memorizar o valor de Nome da Conta como empresa"]
    },
    "other.screenshot": {
        description: "Faz uma captura de ecrã de toda a página.",
        patterns: ["(fazer|faz|faça|faço|tirar|tira|tire|tiro|capturar|captura|capture|capturo) ~(captura de ecrã|captura do ecrã|captura de tela|captura da tela|captura|screenshot|print)[ (como|chamada|com o nome|com nome|em) {name+}]"],
        examples: ["Fazer uma captura de ecrã", "Fazer uma captura de ecrã como \"conta-guardada\""]
    },
    "wait.time": {
        description: "Espera um tempo fixo. Raramente é necessário, pois cada passo já espera até o D365 estar inativo.",
        patterns: [
            { pattern: "(esperar|espera|espere|espero|aguardar|aguarda|aguarde|aguardo|pausar|pausa|pause|pauso)[ durante| por] {amount#} (milissegundos|milissegundo|milisegundos|milisegundo|ms)", with: { unit: "ms" } },
            "(esperar|espera|espere|espero|aguardar|aguarda|aguarde|aguardo|pausar|pausa|pause|pauso)[ durante| por] {amount#} (segundos|segundo|seg|s)"
        ],
        examples: ["Esperar 2 segundos"]
    },
    "wait.idle": {
        description: "Espera até o D365 terminar todo o trabalho pendente.",
        patterns: [
            `${PT.wait} (até que|que|até) ~(aplicação|aplicativo|app|página|formulário|sistema|registo|registro) (esteja|está|fique|termine|acabe|carregue|tenha carregado)[ (pronto|pronta|inativo|inativa|carregado|carregada|de carregar|a carregar)]`,
            `${PT.wait} (que termine de carregar|que tudo carregue|que carregue|que esteja pronto|o carregamento|pelo carregamento)`
        ],
        examples: ["Esperar que o formulário esteja pronto"]
    },
    "wait.until": {
        description: "Espera até que uma verificação se cumpra, p. ex. por fluxos, fluxos de trabalho e plug-ins assíncronos. Serve qualquer frase da categoria de verificações. Entre tentativas o formulário ou a lista é carregado de novo, salvo se o formulário tiver alterações por guardar. Sem tempo indicado espera até um minuto.",
        patterns: waitPatterns(`${PT.wait} (até que|que|até) {condition*}`, ["(no máximo de|no máximo|máximo de)", "(até|máximo|durante)"], "(minutos|minuto|min)", "(segundos|segundo|seg|s)"),
        examples: ["Esperar que o Estado seja \"Aprovado\" (até 2 minutos)", "Esperar que a subgrelha Contactos tenha 2 registos"]
    },
    "users.switch": {
        description: "Continua como outro utilizador de teste, cuja sessão foi guardada com: npx d365-test login --as Comercial. Cada utilizador mantém a página onde estava, por isso as aprovações podem ir e voltar. Cada cenário começa com o utilizador predefinido.",
        patterns: [
            "(iniciar sessão|inicia sessão|inicie sessão|inicio sessão|fazer login|faz login|faça login|entrar|entra|entre|entro|continuar|continua|continue|continuo|atuar|atua|atue|atuo|actuar) como ~[utilizador |utilizadora |usuário |usuária ]{user+}",
            `${PT.change} (para o|para a|para|de) (utilizador|utilizadora|usuário|usuária) {user+}`,
            "como ~[utilizador |utilizadora |usuário |usuária ]{user+}"
        ],
        examples: ["Como Comercial", "Continuar como \"Gestor de vendas\""]
    },
    "dialog.closeHints": {
        description: "Fecha as novidades e outros avisos da Microsoft que cobrem a aplicação. Espera alguns segundos por eles e não faz nada se não houver nenhum.",
        patterns: ["(fechar|fecha|feche|fecho) ~(avisos|mensagens|sugestões|anúncios) da microsoft"],
        examples: ["Fechar os avisos da Microsoft"]
    },
    "keys.press": {
        description: "Prime uma tecla ou uma combinação como Ctrl+S, onde estiver o cursor.",
        patterns: ["(premir|prime|prima|pressionar|pressiona|pressione) ~tecla {key*}"],
        examples: ["Premir a tecla Enter"]
    },
    "dialog.confirm": {
        description: "Confirma a caixa de diálogo que está aberta (OK / Sim).",
        patterns: [
            `(confirmar|confirma|confirme|confirmo|aceitar|aceita|aceite|aceito) ${PT.dialog}`,
            `(${PT.click}|${PT.pick})[ em| no| na] ~(ok|sim|aceitar|confirmar) (no|na|em) ${PT.dialog}`
        ],
        examples: ["Confirmar o diálogo"]
    },
    "dialog.cancel": {
        description: "Cancela a caixa de diálogo que está aberta.",
        patterns: [
            `(cancelar|cancela|cancele|cancelo|fechar|fecha|feche|fecho|rejeitar|rejeita|rejeite|rejeito|recusar|recusa|recuse|recuso|descartar|descarta|descarte|descarto) ${PT.dialog}`,
            `(${PT.click}|${PT.pick})[ em| no| na] ~(cancelar|não) (no|na|em) ${PT.dialog}`
        ],
        examples: ["Cancelar o diálogo"]
    },
    "navigation.openApp": {
        description: "Abre uma aplicação baseada em modelo pelo nome, nome único ou id.",
        patterns: [`${PT.open} ~(aplicação|aplicativo|app) {app+}`, `${PT.change} (para|de) ~(aplicação|aplicativo|app) {app+}`],
        examples: ["Abrir a aplicação \"Centro de Vendas\""]
    },
    "navigation.cancelQuickCreate": {
        description: "Fecha a criação rápida sem guardar e descarta o que foi escrito.",
        patterns: ["(cancelar|cancela|cancele|cancelo|fechar|fecha|feche|fecho|descartar|descarta|descarte|descarto) ~(formulário de criação rápida|criação rápida)"],
        examples: ["Cancelar a criação rápida"]
    },
    "checks.quickCreate": {
        description: "Verifica se a criação rápida de uma tabela está aberta, e espera por ela.",
        patterns: [`${PT.check}~criação rápida (de|do|da|para) ~{entity+} (está|esteja|deve estar) aberta`],
        examples: ["A criação rápida de contacto está aberta"]
    },
    "navigation.quickCreate": {
        description: "Abre o formulário de criação rápida de uma tabela.",
        patterns: [
            "(abrir|abre|abra|abro|iniciar|inicia|inicie|inicio|usar|usa|use|uso) ~(formulário de criação rápida|criação rápida|criar rápido) (de|do|da|para) ~{entity+}",
            "criação rápida (de|do|da) ~{entity+}"
        ],
        examples: ["Abrir a criação rápida de contacto"]
    },
    "navigation.openRememberedRecord": {
        description: "Abre um registo memorizado ou criado anteriormente.",
        patterns: [`${PT.open} ~${PT.record} {record!}`],
        examples: ["Abrir o registo {{cliente}}"]
    },
    "navigation.openView": {
        description: "Muda a vista da lista, ou abre a lista de uma tabela com uma vista.",
        patterns: [`(${PT.open}|${PT.change} para|${PT.show}) ~(vista|exibição|visualização) {view!}[ (das|dos|de|da|do|para) ~{entity+}]`],
        examples: ["Mudar para a vista \"Contas Ativas\"", "Abrir a vista \"Contas Ativas\" de contas"]
    },
    "grid.search": {
        description: "Pesquisa na lista por palavra-chave, com a caixa de pesquisa que está por cima.",
        patterns: [`${PT.search} {text+} (na|no|em) ${PT.list}`],
        examples: ["Pesquisar \"Contoso\" na lista"]
    },
    "grid.sort": {
        description: "Ordena a lista por uma coluna.",
        patterns: [
            ...withConstants({ direction: "descending" }, `(ordenar|ordena|ordene|ordeno|classificar|classifica|classifique|classifico) ${PT.list} (por|pela) ~[coluna ]{column+} (descendente|decrescente|desc|por ordem descendente|por ordem decrescente|em ordem decrescente|de forma descendente|de forma decrescente)`),
            ...withConstants({ direction: "ascending" }, `(ordenar|ordena|ordene|ordeno|classificar|classifica|classifique|classifico) ${PT.list} (por|pela) ~[coluna ]{column+}[ (ascendente|crescente|asc|por ordem ascendente|por ordem crescente|em ordem crescente|de forma ascendente|de forma crescente)]`)
        ],
        examples: ["Ordenar a lista por Nome da Conta", "Ordenar a lista por Nome da Conta descendente"]
    },
    "grid.clearFilter": {
        description: "Remove o filtro de uma coluna da lista.",
        patterns: [`(${PT.remove}|${PT.clear}|tirar|tira|tire|tiro) ~filtro (de|do|da|por) ~[coluna ]{column+}`],
        examples: ["Remover o filtro de Nome da Conta"]
    },
    "grid.filter": {
        description: "Filtra a lista por uma coluna com o menu do cabeçalho: é, não é, contém, começa por, termina em, com dados, sem dados, maior que, menor que, desde e até. As opções aceitam vários valores.",
        patterns: filterSentences(`(filtrar|filtra|filtre|filtro) ${PT.list} (por|pela) ~[coluna ]{column+}`, FILTER_OPERATORS),
        examples: ["Filtrar a lista por Cidade que contenha \"Madrid\"", "Filtrar a lista por Prioridade igual a \"Alta\", \"Normal\"", "Filtrar a lista por Data de Conclusão desde hoje", "Filtrar a lista por Telefone Principal sem dados"]
    },
    "grid.selectRecords": {
        description: "Seleciona todos ou vários registos da lista, para executar um comando sobre eles no passo seguinte. A contagem começa em 1.",
        patterns: [
            ...withConstants({ all: "true" }, `${PT.select} (todos|todas) ~(registos|registros|linhas|itens)[ (da|de|na|em) ${PT.list}]`),
            `${PT.select} ~(registos|registros|linhas|itens) {positions+}[ (da|de|na|em) ${PT.list}]`
        ],
        examples: ["Selecionar os registos 1, 2 e 3 da lista", "Selecionar todos os registos"]
    },
    "grid.openRecord": {
        description: "Abre um registo da lista apresentada. A contagem começa em 1.",
        patterns: [
            `${PT.open} ~(registo|registro|linha) {position#}[ (da|de|na|em) ${PT.list}]`,
            `${PT.open} ~{position} (registo|registro|linha)[ (da|de|na|em) ${PT.list}]`
        ],
        examples: ["Abrir o registo 1 da lista", "Abrir o primeiro registo"]
    },
    "grid.selectRecord": {
        description: "Seleciona um registo da lista apresentada. A contagem começa em 1.",
        patterns: [
            `${PT.select} ~(registo|registro|linha) {position#}[ (da|de|na|em) ${PT.list}]`,
            `${PT.select} ~{position} (registo|registro|linha)[ (da|de|na|em) ${PT.list}]`
        ],
        examples: ["Selecionar o registo 2 da lista"]
    },
    "subgrid.openRecord": {
        description: "Abre um registo de uma subgrelha. A contagem começa em 1.",
        patterns: [
            `${PT.open} ~(registo|registro|linha) {position#} (da|de|do|na|no|em) ${PT.subgrid}{subgrid+}`,
            `${PT.open} ~{position} (registo|registro|linha) (da|de|do|na|no|em) ${PT.subgrid}{subgrid+}`
        ],
        examples: ["Abrir o registo 1 da subgrelha Contactos", "Abrir o primeiro registo de Contactos"]
    },
    "subgrid.newRecord": {
        description: "Clica no botão de novo registo de uma subgrelha.",
        patterns: [
            `(${PT.add}|${PT.create}) ~[novo |nova ](registo|registro|linha) (na|no|em|ao|a) ${PT.subgrid}{subgrid+}`,
            `(${PT.add}|${PT.create}) ~[novo |nova ]{entity+} (na|no|em|ao|a) ${PT.subgridWord} {subgrid+}`
        ],
        examples: ["Adicionar um novo registo na subgrelha Contactos"]
    },
    "subgrid.refresh": {
        description: "Atualiza uma subgrelha.",
        patterns: [`${PT.refresh} ${PT.subgridWord} {subgrid+}`],
        examples: ["Atualizar a subgrelha Contactos"]
    },
    "navigation.openList": {
        description: "Abre a lista de registos de uma tabela.",
        patterns: [`${PT.open} ${PT.list} (das|dos|de) ~{entity+}`, `(${PT.show}|listar|lista|liste|listo|ver) (todos|todas) ~{entity+}`],
        examples: ["Abrir a lista de contas", "Mostrar todas as contas"]
    },
    "navigation.openTab": {
        description: "Abre um separador do formulário, pela etiqueta ou nome.",
        patterns: [
            `${PT.open} ${PT.tab} {tab+}`,
            `(${PT.select}|expandir|expande|expanda|expando|${PT.change} para|${PT.click} em|${PT.click} no|${PT.click} na) ${PT.tab} {tab+}`
        ],
        examples: ["Abrir o separador Detalhes", "Ir para o separador Detalhes"]
    },
    "navigation.switchForm": {
        description: "Muda para outro formulário da tabela, pela etiqueta ou id.",
        patterns: [
            `${PT.change} para ~formulário {form+}`,
            "(usar|usa|use|uso|selecionar|seleciona|selecione|seleciono|seleccionar) ~formulário {form+}",
            "(abrir|abre|abra|abro) ~formulário {form!}"
        ],
        examples: ["Mudar para o formulário \"Conta para experiência interativa\""]
    },
    "navigation.newRecord": {
        description: "Abre o formulário para criar um registo novo. As tabelas podem ser indicadas pelo nome lógico ou pelo nome a apresentar.",
        patterns: [
            `(${PT.create}|abrir|abre|abra|abro|${PT.add}) ~(novo|nova) {entity+}`,
            "(novo|nova) {entity+}",
            `${PT.open} ~formulário de (criação|novo registo|novo registro) (de|do|da) ~{entity+}`,
            `${PT.create} ~{entity+}`
        ],
        examples: ["Criar uma nova conta", "Abrir um novo contacto"]
    },
    "navigation.openRecord": {
        description: "Abre um registo existente pelo nome (tem de ser único), pelo id ou um registo memorizado.",
        patterns: [
            `${PT.open} ~{entity+} (chamado|chamada|denominado|denominada|de nome|com ~nome|com ~identificador|com ~id) {name!}`,
            `${PT.open} ~{entity+} {name!}`
        ],
        examples: ["Abrir a conta \"Contoso\"", "Abrir o contacto chamado \"Jane Doe\""]
    },
    "fields.fill": {
        description: "Define vários campos de uma vez. Precisa de uma tabela (ou de uma lista aninhada) por baixo com uma linha por campo: campo e valor.",
        patterns: [
            "(preencher|preenche|preencha|preencho|completar|completa|complete|completo) ~(formulário|campos|registo|registro)[ com ~seguintes (valores|dados)]",
            "(preencher|preenche|preencha|preencho|definir|define|defina|defino|introduzir|introduz|introduza|introduzo|inserir|insere|insira|insiro|informar|informa|informe|informo) ~seguintes (campos|valores|dados)"
        ],
        examples: ["Preencher o formulário"]
    },
    "fields.pickAdvanced": {
        description: "Procura um registo com a pesquisa avançada, a caixa de diálogo da ligação que está por baixo dos resultados de um lookup.",
        patterns: [`${PT.search} {text+} (na|no|em) ~(pesquisa avançada|procura avançada|busca avançada|lookup avançado) (de|do|da) ${PT.field}{field+} e ${PT.pick} {record+}`],
        examples: ["Procurar \"Jane\" na pesquisa avançada de Contacto Principal e escolher \"Jane Doe\""]
    },
    "fields.pick": {
        description: "Escreve num lookup e escolhe um dos registos que ele oferece. Ao contrário de definir o campo, respeita os filtros do lookup.",
        patterns: [`${PT.search} {text+} (em|no|na) ${PT.field}{field+} e ${PT.pick} {record+}`],
        examples: ["Procurar \"Jane\" em Contacto Principal e escolher \"Jane Doe\""]
    },
    "record.saveFails": {
        description: "Tenta guardar e espera que a gravação seja recusada, p. ex. por um campo obrigatório ou uma validação. Opcionalmente verifica a mensagem de erro.",
        patterns: [
            "~(guardar|salvar|gravar|guardado|gravação|salvamento)[ ~(registo|registro|formulário)] (falha|deve falhar|deveria falhar|dá erro|é recusado|é recusada|é rejeitado|é rejeitada)[ com {message*}]",
            `~(registo|registro|formulário) não (pode|deve poder|deveria poder) ser ${SAVED}[ porque {message*}]`
        ],
        examples: ["Guardar falha", "Guardar falha com \"Nome da Conta\""]
    },
    "record.save": {
        description: "Guarda o registo. Os avisos de duplicados fazem falhar o passo, salvo se pedir para os ignorar.",
        patterns: [
            { pattern: `${SAVE_TARGET} (ignorando|e ignorar|e ignora|e ignore|e ignoro|aceitando) ${DUPLICATES}`, with: { duplicates: "ignore" } },
            SAVE_TARGET
        ],
        examples: ["Guardar", "Guardar o registo", "Guardar o registo ignorando duplicados"]
    },
    "record.delete": {
        description: "Elimina o registo aberto, com o botão eliminar e confirmando o diálogo.",
        patterns: [`${PT.remove} ~${PT.record}[ atual]`],
        examples: ["Eliminar o registo"]
    },
    "record.deactivate": {
        description: "Desativa o registo aberto.",
        patterns: [`(desativar|desativa|desative|desativo|desactivar|desactiva|inativar|inativa|inative|inativo) ~${PT.record}[ atual]`],
        examples: ["Desativar o registo"]
    },
    "record.activate": {
        description: "Ativa o registo aberto.",
        patterns: [`(ativar|ativa|ative|ativo|activar|activa|reativar|reativa|reative|reativo|reactivar) ~${PT.record}[ atual]`],
        examples: ["Ativar o registo"]
    },
    "process.moveTo": {
        description: "Avança ou recua no fluxo do processo de negócio até uma fase estar ativa. O registo tem de estar guardado.",
        patterns: ["(passar|passa|passe|avançar|avança|avance|mudar|mude|ir|vai|vá|voltar|volta|volte) (para|a) ~(fase|etapa) {stage*}"],
        examples: ["Passar para a fase \"Propor\""]
    },
    "process.switch": {
        description: "Muda para outro fluxo do processo de negócio.",
        patterns: ["(mudar|muda|mude|trocar|troca|troque) (para|a) ~(fluxo do processo de negócio|processo de negócio|processo) {name*}"],
        examples: ["Mudar para o processo \"Via rápida\""]
    },
    "process.move": {
        description: "Avança o fluxo do processo de negócio para a fase seguinte ou anterior, ou finaliza-o. O registo tem de estar guardado.",
        patterns: [
            ...withConstants({ action: "next" }, "(passar|passa|passe|passo|avançar|avança|avance|avanço|continuar|continua|continue|continuo|mudar|mude|mover|mova|ir|vai|vá|vou) (para|a) ~(seguinte (fase|etapa)|próxima (fase|etapa)|(fase|etapa) seguinte)"),
            ...withConstants({ action: "previous" }, "(voltar|volta|volte|volto|recuar|recua|recue|recuo|retroceder|retrocede|retroceda|regressar|regressa|regresse|ir|vai|vá|vou) (para|a) ~((fase|etapa) anterior|anterior (fase|etapa))"),
            ...withConstants({ action: "finish" }, "(finalizar|finaliza|finalize|finalizo|concluir|conclui|conclua|concluo|terminar|termina|termine|termino|completar|completa|complete) ~(fluxo do processo de negócio|fluxo de processo de negócio|fluxo do processo empresarial|processo de negócio|processo)")
        ],
        examples: ["Passar para a fase seguinte", "Voltar para a fase anterior", "Finalizar o processo"]
    },
    "timeline.add": {
        description: "Adiciona uma nota, uma tarefa ou uma chamada à cronologia do registo. É criada através da Web API. O registo tem de estar guardado.",
        patterns: ([["note", "nota"], ["task", "tarefa"], ["phonecall", "(chamada telefónica|chamada telefônica|chamada|ligação|telefonema)"]] as const).flatMap(([type, word]) =>
            withConstants({ type }, `${PT.add} ~${word} {text!}[ (ao|a|na|no|em) ~(cronologia|linha do tempo|linha cronológica|escala de tempo|registo|registro)]`)),
        examples: ["Adicionar uma nota \"Chamada devolvida\"", "Adicionar uma tarefa \"Enviar a proposta\" à cronologia", "Adicionar uma chamada \"Primeiro contacto\""]
    },
    "record.refresh": {
        description: "Recarrega os dados do formulário sem guardar.",
        patterns: [`${PT.refresh} ~(registo|registro|formulário|página)`],
        examples: ["Atualizar o formulário"]
    },
    "fields.clear": {
        description: "Limpa o valor de um campo.",
        patterns: [
            `(${PT.remove}|${PT.clear}) ~valor (do|da|de) ${PT.field}{field+}`,
            `(${PT.clear}|esvaziar|esvazia|esvazie|esvazio|apagar|apaga|apague|apago) ${PT.field}{field+}`
        ],
        examples: ["Limpar Telefone Principal"]
    },
    "fields.set": {
        description: "Define um campo, encontrado pela etiqueta ou nome lógico. Funciona como um utilizador: campos ocultos ou bloqueados fazem-no falhar. As opções são indicadas pela etiqueta, os lookups pelo nome do registo e as datas como 2026-12-31, 31/12/2026, hoje, amanhã ou hoje + 7 dias. Use vazio para limpar.",
        patterns: [
            `(definir|define|defina|defino|estabelecer|estabelece|estabeleça|preencher|preenche|preencha|preencho|${PT.change}|atualizar|atualiza|atualize|atualizo|actualizar|atribuir|atribui|atribua|atribuo|fixar|fixa|fixe|pôr|põe|ponha|ponho|colocar|coloca|coloque|coloco) ${PT.field}{field+} (como|com|para|a|=) {value*}`,
            `(escrever|escreve|escreva|escrevo|introduzir|introduz|introduza|introduzo|inserir|insere|insira|insiro|digitar|digita|digite|digito|teclar|tecla|tecle|informar|informa|informe|informo|pôr|põe|ponha|ponho|colocar|coloca|coloque|coloco) {value+} (em|no|na) ${PT.field}{field+}`,
            `${PT.pick} {value+} (em|no|na|para|como) ${PT.field}{field+}`
        ],
        examples: ["Definir Nome da Conta como \"Contoso\"", "Escrever \"Contoso\" em Nome da Conta", "Selecionar \"Cliente\" em Tipo de Relação", "Colocar Limite de Crédito a 50000", "Definir Contacto Principal como \"Jane Doe\""]
    },
    "buttons.click": {
        description: "Clica num botão da barra de comandos pela etiqueta. Também encontra os botões do menu \"mais comandos\".",
        patterns: [`${PT.click}[ em| no| na| sobre] ~[botão |comando ]{button+}`],
        examples: ["Clicar no botão \"Verificar Crédito\"", "Clicar em Atualizar"]
    },
    "checks.dialog": {
        description: "Verifica se há uma caixa de diálogo aberta e, opcionalmente, o que diz.",
        patterns: [
            { pattern: `${PT.check}${PT.dialog} (diz|mostra|contém|indica|apresenta|exibe|deve dizer|deve mostrar|deve conter|deve indicar|com ~texto) {text*}`, with: { mode: "text" } },
            ...withConstants({ mode: "closed" },
                `${PT.check}não (${PT.shown}|se abre|abre) [(nenhum|nenhuma) ]${PT.dialog}`,
                `${PT.check}(nenhum|nenhuma) ${PT.dialog} ${PT.be} (aberto|aberta|visível)`,
                `${PT.check}${PT.dialog} ${PT.notBe} (aberto|aberta|visível)`),
            ...withConstants({ mode: "open" },
                `${PT.check}${PT.dialog} ${PT.be} (aberto|aberta|visível)`,
                `${PT.check}(${PT.shown}|se abre|abre-se) ${PT.dialog}`,
                `${PT.check}${PT.dialog} (aparece|abre-se|abre)`)
        ],
        examples: ["O diálogo diz \"Deseja eliminar este registo?\"", "Aparece um diálogo", "Não aparece nenhum diálogo"]
    },
    "checks.notification": {
        description: "Verifica se é mostrado um erro, um aviso ou outra notificação: por cima do formulário, num campo, para toda a aplicação, como notificação pop-up ou como diálogo de erro de um plug-in.",
        patterns: [
            ...withConstants({ negate: "true" },
                `${PT.check}não ${PT.shown} [(nenhum|nenhuma) ]~${PT.notification}[ com ~texto| que diz]( {text!}|)`,
                `${PT.check}(nenhum|nenhuma) ${PT.notification}[ com ~texto]( {text!}|)[ ${PT.be} ${NOTIFICATION_STATE}]`,
                `${PT.check}~${PT.notification}[ com ~texto] {text!} (não (aparece|é mostrada|é mostrado|é exibida|é exibido)|${PT.notBe} ${NOTIFICATION_STATE})`),
            `${PT.check}${PT.field}{field+} (mostra|apresenta|exibe|tem|deve mostrar|deve apresentar|deve exibir|mostre) ~${PT.notification} {text!}`,
            `${PT.check}${PT.shown} ~${PT.notification}[ com ~texto| que diz]( {text!}|)`,
            `${PT.check}~${PT.notification}[ com ~texto] {text!} (aparece|é mostrada|é mostrado|é exibida|é exibido|é apresentada|${PT.be} ${NOTIFICATION_STATE})`,
            `${PT.check}~${PT.notification} (diz|contém|indica|deve dizer|deve conter) {text*}`
        ],
        examples: ["Aparece a notificação \"Limite de crédito excedido\"", "Aparece um erro com o texto \"recusado\"", "Telefone Principal mostra o erro \"Número inválido\"", "Não aparece nenhuma notificação"]
    },
    "checks.stage": {
        description: "Verifica a fase ativa do fluxo do processo de negócio.",
        patterns: [
            { pattern: `${PT.check}~(fase|etapa)[ do processo] (ativa|atual|activa|actual) ${PT.notBe} {stage*}`, with: { negate: "true" } },
            `${PT.check}~(fase|etapa)[ do processo] (ativa|atual|activa|actual) ${PT.be} {stage*}`
        ],
        examples: ["A fase ativa é \"Qualificar\""]
    },
    "checks.timeline": {
        description: "Verifica se uma entrada da cronologia contém um texto. Só contam as entradas carregadas, ou seja, as mais recentes.",
        patterns: [
            { pattern: `${PT.check}${TIMELINE} não (contém|mostra|apresenta|exibe|deve conter|deve mostrar) {text*}`, with: { negate: "true" } },
            `${PT.check}${TIMELINE} (contém|contenha|mostra|mostre|apresenta|exibe|deve conter|deve mostrar) {text*}`
        ],
        examples: ["A cronologia contém \"Chamada devolvida\""]
    },
    "checks.lookupOffers": {
        description: "Verifica que registos um lookup oferece, p. ex. porque está filtrado. O lookup tem de estar vazio.",
        patterns: [
            { pattern: `${LOOKUP} não (oferece|encontra|apresenta|deve oferecer|deve apresentar) {records*}`, with: { negate: "true" } },
            `${LOOKUP} (oferece|encontra|apresenta|deve oferecer|deve apresentar) {records*}`
        ],
        examples: ["O lookup Contacto Principal oferece \"Jane Doe\"", "O lookup Contacto Principal não oferece \"Contoso\""]
    },
    "checks.cell": {
        description: "Verifica o texto de uma célula da lista, tal como é apresentado. A contagem começa em 1.",
        patterns: [
            { pattern: `${CELL} ${PT.notBe} {value*}`, with: { mode: "not" } },
            { pattern: `${CELL} (contém|deve conter) {value*}`, with: { mode: "contains" } },
            { pattern: `${CELL} ${PT.be} {value*}`, with: { mode: "is" } }
        ],
        examples: ["A coluna Telefone Principal da linha 1 é \"555-0100\""]
    },
    "checks.listContains": {
        description: "Verifica se a lista mostra um texto em alguma célula. Só contam as linhas que cabem no ecrã, por isso em listas longas convém pesquisar primeiro o registo.",
        patterns: [
            { pattern: `${PT.check}${PT.list} não (contém|mostra|apresenta|exibe|deve conter|deve mostrar) {text!}`, with: { negate: "true" } },
            `${PT.check}${PT.list} (contém|contenha|mostra|mostre|apresenta|exibe|deve conter|deve mostrar) {text!}`
        ],
        examples: ["A lista contém \"Contoso\"", "A lista não contém \"Fabrikam\""]
    },
    "checks.quickView": {
        description: "Verifica o valor de um campo de uma vista rápida, encontrada pelo nome ou etiqueta.",
        patterns: [
            { pattern: `${QUICK_VIEW} ${PT.notBe} {value*}`, with: { negate: "true" } },
            `${QUICK_VIEW} ${PT.be} {value*}`
        ],
        examples: ["E-mail da vista rápida \"Cartão de Contacto\" é \"jane.doe@example.com\""]
    },
    "checks.recordSaved": {
        description: "Verifica se o registo está guardado, ou seja, existe e não tem alterações por guardar.",
        patterns: [
            ...withConstants({ state: "dirty" },
                `${PT.check}~(registo|registro|formulário) (tem|deve ter) ${UNSAVED}`,
                `${PT.check}~(registo|registro|formulário) não (está|esteja|foi|deve estar) ${SAVED}`),
            ...withConstants({ state: "saved" },
                `${PT.check}~(registo|registro|formulário) (está|esteja|foi|fica|fique|deve estar|deve ficar) ${SAVED}`,
                `${PT.check}~(registo|registro|formulário) não (tem|deve ter) ${UNSAVED}`)
        ],
        examples: ["O registo está guardado", "O formulário tem alterações por guardar"]
    },
    "checks.listCount": {
        description: "Verifica quantos registos mostra a lista que está aberta.",
        patterns: countPatterns(`${PT.check}${PT.list}`, `${PT.check}${PT.list}`),
        examples: ["A lista mostra pelo menos 3 registos"]
    },
    "checks.subgridCount": {
        description: "Verifica quantos registos contém uma subgrelha.",
        patterns: countPatterns(`${PT.check}${PT.subgrid}{subgrid+}`, `${PT.check}${PT.subgridWord} {subgrid+}`),
        examples: ["A subgrelha Contactos tem 2 registos", "Contactos tem pelo menos 1 registo", "A subgrelha Oportunidades está vazia"]
    },
    "checks.tabState": {
        description: "Verifica se um separador está visível, oculto, expandido ou recolhido.",
        patterns: stateSentences(PT, `${PT.check}${PT.tab} {tab+}`, TAB_STATES),
        examples: ["O separador Administração está oculto", "O separador Detalhes está visível"]
    },
    "checks.sectionState": {
        description: "Verifica se uma secção está visível ou oculta.",
        patterns: stateSentences(PT, `${PT.check}~(secção|seção) {section+}[ (do|da|de|no|na|em) ${PT.tab} {tab+}]`, [VISIBILITY]),
        examples: ["A secção \"Detalhes do Parceiro\" está oculta", "A secção Faturação do separador Detalhes está visível"]
    },
    "checks.buttonState": {
        description: "Verifica se um botão da barra de comandos está disponível.",
        patterns: stateSentences(PT, `${PT.check}~(botão|comando) {button+}`, [VISIBILITY]),
        examples: ["O botão \"Desativar\" está visível", "O botão \"Ativar\" não está visível"]
    },
    "checks.options": {
        description: "Verifica se um campo de opções oferece determinadas opções.",
        patterns: [
            { pattern: `${OPTIONS} não (tem|oferece|contém|apresenta|deve ter|deve oferecer|deve conter|deveria ter) ~(opções|opção) {options*}`, with: { negate: "true" } },
            `${OPTIONS} (tem|oferece|contém|apresenta|deve ter|deve oferecer|deve conter|deveria ter) ~(opções|opção) {options*}`
        ],
        examples: ["Método de Envio tem as opções \"DHL\", \"FedEx\"", "Método de Envio não tem a opção \"UPS\""]
    },
    "checks.fieldState": {
        description: "Verifica o estado de um campo: visível, oculto, bloqueado, editável, obrigatório, recomendado, opcional, vazio ou preenchido.",
        patterns: [
            ...withConstants({ state: "empty" }, `${PT.check}${PT.field}{field+} não (tem|tenha|deve ter|deveria ter) [(nenhum|qualquer) ]valor`),
            ...withConstants({ state: "notEmpty" }, `${PT.check}${PT.field}{field+} (tem|tenha|deve ter|deveria ter) ~valor`),
            ...withConstants({ state: "hidden" }, `${PT.check}${PT.field}{field+} (não|já não) (aparece|apareça|é mostrado|é mostrada|é exibido|é exibida|se mostra|se vê|se veja)`),
            ...withConstants({ state: "visible" }, `${PT.check}${PT.field}{field+} (aparece|apareça|é mostrado|é mostrada|é exibido|é exibida|se mostra|se vê|se veja)`),
            ...stateSentences(PT, `${PT.check}${PT.field}{field+}`, FIELD_STATES)
        ],
        examples: ["Limite de Crédito está bloqueado", "Limite de Crédito é obrigatório", "Telefone Principal está vazio", "Verificar que Limite de Crédito não está visível"]
    },
    "checks.compare": {
        description: "Compara um campo numérico ou de data com um valor.",
        patterns: [
            { pattern: `${VALUE} (é maior ou igual a|é maior ou igual que|é pelo menos|é no mínimo|deve ser maior ou igual a|deve ser maior ou igual que|deve ser pelo menos|não é menor que|>=) {value*}`, with: { mode: "gte" } },
            { pattern: `${VALUE} (é menor ou igual a|é menor ou igual que|é no máximo|deve ser menor ou igual a|deve ser menor ou igual que|deve ser no máximo|não é maior que|<=) {value*}`, with: { mode: "lte" } },
            { pattern: `${VALUE} (é maior que|é maior do que|é superior a|é posterior a|deve ser maior que|deve ser superior a|deve ser posterior a|>) {value*}`, with: { mode: "gt" } },
            { pattern: `${VALUE} (é menor que|é menor do que|é inferior a|é anterior a|deve ser menor que|deve ser inferior a|deve ser anterior a|<) {value*}`, with: { mode: "lt" } }
        ],
        examples: ["Limite de Crédito é maior que 1000", "Última Suspensão é menor ou igual a hoje"]
    },
    "checks.text": {
        description: "Verifica se o texto de um campo contém, começa ou termina com um texto. Não distingue maiúsculas.",
        patterns: [
            { pattern: `${VALUE} não (contém|deve conter|deveria conter|inclui|deve incluir) {value*}`, with: { mode: "notContains" } },
            { pattern: `${VALUE} (contém|deve conter|deveria conter|inclui|deve incluir) {value*}`, with: { mode: "contains" } },
            { pattern: `${VALUE} (começa por|começa com|inicia por|inicia com|deve começar por|deve começar com) {value*}`, with: { mode: "startsWith" } },
            { pattern: `${VALUE} (termina em|termina com|acaba em|acaba com|deve terminar em|deve terminar com) {value*}`, with: { mode: "endsWith" } }
        ],
        examples: ["Descrição contém \"crédito\"", "Nome da Conta começa por \"Con\""]
    },
    "checks.value": {
        description: "Verifica o valor de um campo. As opções são comparadas pela etiqueta, os lookups pelo nome do registo e as datas por dia. A verificação espera alguns segundos até o valor aparecer.",
        patterns: [
            { pattern: `${VALUE} (não é igual a|não é|não vale|não deve ser|não deveria ser|não seja|é diferente de|é diferente do|é diferente da|difere de|!=|<>) {value*}`, with: { negate: "true" } },
            `${VALUE} (é igual a|é|está definido como|está definida como|seja|deve ser igual a|deve ser|deveria ser|tem de ser|tem que ser|tem ~valor|deve ter ~valor|mostra|deve mostrar|==|=) {value*}`
        ],
        examples: ["Nome da Conta é \"Contoso\"", "Verificar que Tipo de Relação é \"Cliente\"", "Limite de Crédito deve ser 50000", "Contacto Principal não é \"John Smith\""]
    },
    "data.prepare": {
        description: "Cria pela API Web um registo com registos relacionados. O nome é composto por {{random}}, a tabela e um número: \"{{random}} account\", \"{{random}} contact 1\". As colunas do primeiro registo podem ser indicadas por baixo do passo.",
        patterns: ["(preparar|prepara|prepare|preparo) ~{entity+} com {related+} como {name}", "(preparar|prepara|prepare|preparo) ~{entity+} com {related+}"],
        examples: ["Preparar uma conta com 3 contactos e uma oportunidade como cliente"]
    },
    "data.update": {
        description: "Altera via Web API colunas de um registo memorizado. As colunas são nomes lógicos. Um formulário aberto só mostra a alteração depois de atualizado.",
        patterns: [`(atualizar|atualiza|atualize|atualizo|alterar|altera|altere|altero|modificar|modifica|modifique|modifico) ~[registo |registro ]{record!} ${PT.api}[ com ~seguintes (valores|dados)]`],
        examples: ["Atualizar {{cliente}} por API"]
    },
    "data.check": {
        description: "Verifica via Web API colunas de um registo memorizado, mesmo que não estejam num formulário. Nenhum valor ou \"vazio\" significa que a coluna está vazia.",
        patterns: [`(verificar|verifica|verifique|verifico|validar|valida|valide|valido|comprovar|comprova|comprove|comprovo) ~[registo |registro ]{record!} ${PT.api}[ com ~seguintes (valores|dados)]`],
        examples: ["Verificar {{cliente}} por API"]
    },
    "data.count": {
        description: "Verifica via Web API quantos registos de uma tabela pertencem a um registo memorizado.",
        patterns: countSentences({ ...PT, ...COUNT_WORDS, none: `não ${PT.have} [(nenhum|nenhuma) ]{entity+} ${PT.api}`, records: `{entity+} ${PT.api}` }, `${PT.check}{record!}`),
        examples: ["{{cliente}} tem 2 contactos por API", "{{cliente}} não tem oportunidades por API"]
    },
    "data.link": {
        description: "Associa pela Web API dois registos memorizados de uma relação de muitos para muitos, com o nome da relação.",
        patterns: ["(associar|associa|associe|associo|ligar|liga|ligue|ligo|vincular|vincula|vincule|vinculo) {record!} (com|e|a) {related!} (através de|através da|via|por|pela)[ ~(relação|relacionamento)] {relationship}"],
        examples: ["Associar {{conta}} com {{lead}} através de accountleads_association"]
    },
    "data.cleanup": {
        description: "Elimina todos os registos que o cenário criou pela API ou num formulário, começando pelo último. Ideal para a limpeza.",
        patterns: [`${PT.remove} todos ~(dados de teste|registos criados|registros criados)`],
        examples: ["Eliminar todos os dados de teste"]
    },
    "checks.loadTime": {
        description: "Volta a carregar o registo ou a lista e verifica quanto tempo o D365 demora a ficar inativo.",
        patterns: [`${PT.check}~(formulário|registo|registro|lista|página) (carrega|abre|deve carregar|deve abrir) em menos de {amount#} (segundos|segundo)`],
        examples: ["O formulário carrega em menos de 5 segundos"]
    },
    "checks.accessibility": {
        description: "Verifica a acessibilidade do formulário ou da página com o axe. Com \"graves\" ou \"críticos\" só contam os problemas desse nível ou superior. Precisa do pacote axe-core.",
        patterns: [["critical", " críticos"], ["serious", " (graves|sérios)"], ["minor", ""]].flatMap(([level, word]) => [["form", "formulário"], ["page", "página"]].flatMap(([scope, name]) => withConstants({ level, scope }, `${PT.check}~${name} não (tem|deve ter) (problemas|erros)${word} de acessibilidade`))),
        examples: ["O formulário não tem problemas críticos de acessibilidade", "A página não tem problemas de acessibilidade"]
    },
    "checks.looksLike": {
        description: "Compara o formulário ou a página com uma imagem. A primeira execução captura-a, as seguintes falham se mais de 1% for diferente.",
        patterns: [["form", "formulário"], ["page", "página"]].flatMap(([scope, name]) => withConstants({ scope }, `${PT.check}~${name} (parece-se com|se parece com|deve parecer-se com|tem o aspeto de) {name+} com uma tolerância de {tolerance#}( por cento|%)`, `${PT.check}~${name} (parece-se com|se parece com|deve parecer-se com|tem o aspeto de) {name*}`)),
        examples: ["O formulário parece-se com \"nova conta\"", "A página parece-se com \"painel\" com uma tolerância de 5%"]
    },
    "website.openPage": {
        description: "Abre uma página personalizada da aplicação atual pelo nome.",
        patterns: withConstants({ target: "custom" }, `${PT.open} ~página personalizada {name*}`),
        examples: ["Abrir a página personalizada \"Resumo\""]
    },
    "website.signIn": {
        description: "Inicia sessão no site do Power Pages com uma conta local. Utilizador e palavra-passe vêm de D365_UI_TEST_PORTAL_USERNAME e D365_UI_TEST_PORTAL_PASSWORD, para \"como Parceiro\" com _PARCEIRO no fim.",
        patterns: ["(iniciar sessão|inicia sessão|inicie sessão|entrar|entra|entre|fazer login|faça login) (no|na|em) ~(site web|website|site|portal) como {user*}", "(iniciar sessão|inicia sessão|inicie sessão|entrar|entra|entre|fazer login|faça login) (no|na|em) ~(site web|website|site|portal)"],
        examples: ["Iniciar sessão no site", "Iniciar sessão no site como Parceiro"]
    },
    "website.open": {
        description: "Abre o site do Power Pages da configuração, uma das suas páginas ou qualquer endereço. Fica aberto ao lado do D365 até ao fim do cenário.",
        patterns: [`${PT.open} ~(site web|website|site|portal) {url!}`, `${PT.open} ~(site web|website|site|portal)`],
        examples: ["Abrir o site", "Abrir o site \"/suporte\""]
    },
    "website.shows": {
        description: "Verifica se o site ou a página personalizada mostra um texto.",
        patterns: PT_WEB.shows,
        examples: ["No site, \"Obrigado\" é mostrado", "Na página personalizada, \"Erro\" não é mostrado", "\"Enviar\" é mostrado na caixa de diálogo", "A página contém \"Aprovado\""]
    },
    "website.click": {
        description: "Clica num botão, ligação ou texto do site ou da página personalizada.",
        patterns: PT_WEB.click,
        examples: ["No site, clicar em \"Enviar\"", "Na página personalizada, clicar em \"IconButton_Accept1\"", "Clicar em \"Enviar\" na caixa de diálogo", "No ecrã, clicar em \"Calcular\""]
    },
    "website.set": {
        description: "Preenche um campo do site ou da página personalizada: texto, lista ou caixa de verificação.",
        patterns: PT_WEB.set,
        examples: ["No site, definir \"Email\" como \"ana@example.com\"", "Na página personalizada, escrever \"Contoso\" em \"Nome\"", "Na caixa de diálogo, definir \"Motivo\" como \"Demasiado caro\""]
    },
    "website.upload": {
        description: "Carrega um ficheiro com um botão ou campo do site, da página personalizada, da caixa de diálogo ou do ecrã. O caminho do ficheiro começa na pasta dos testes.",
        patterns: PT_WEB.upload,
        examples: ["Na caixa de diálogo, carregar \"ficheiros/proposta.pdf\" com \"Escolher ficheiro\""]
    },
    "website.hasValue": {
        description: "Verifica o valor de um campo do site ou da página personalizada.",
        patterns: PT_WEB.hasValue,
        examples: ["No site, \"País\" é \"Espanha\""]
    }
};

/*
 * Fake Unified Interface.
 *
 * A tiny stand-in for a Dynamics 365 model-driven app which implements the parts of the Xrm client API and of the UCI DOM
 * that d365-ui-testkit relies on. It allows trying out and testing the library without a Dynamics 365 organization.
 * It is NOT a faithful copy of Dynamics 365, so always validate your real tests against a real organization.
 */
(function () {
    "use strict";

    const config = window.__fakeUci || {};
    const lang = config.language === "es" ? "es" : "en";
    const t = (label) => (label && typeof label === "object") ? (label[lang] || label.en) : label;

    // ---------------------------------------------------------------- metadata

    const metadata = {
        account: {
            displayName: { en: "Account", es: "Cuenta" },
            collectionName: { en: "Accounts", es: "Cuentas" },
            primaryName: "name",
            primaryId: "accountid",
            forms: [
                { id: "8448b78f-8f42-454e-8e2a-f8196b0419af", label: { en: "Account", es: "Cuenta" } },
                { id: "b053a39a-041a-4356-acef-ddf00182762b", label: { en: "Account for Interactive experience", es: "Cuenta para experiencia interactiva" } }
            ],
            attributes: {
                name: { type: "string", required: "required", label: { en: "Account Name", es: "Nombre de cuenta" } },
                telephone1: { type: "string", format: "phone", label: { en: "Main Phone", es: "Teléfono principal" } },
                websiteurl: { type: "string", format: "url", label: { en: "Website", es: "Sitio web" } },
                customertypecode: {
                    type: "optionset", label: { en: "Relationship Type", es: "Tipo de relación" },
                    options: [
                        { value: 1, text: { en: "Competitor", es: "Competidor" } },
                        { value: 3, text: { en: "Customer", es: "Cliente" } },
                        { value: 8, text: { en: "Partner", es: "Socio" } },
                        { value: 10, text: { en: "Preferred Customer", es: "Cliente preferido" } }
                    ]
                },
                primarycontactid: { type: "lookup", targets: ["contact"], label: { en: "Primary Contact", es: "Contacto principal" } },
                creditonhold: {
                    type: "boolean", label: { en: "Credit Hold", es: "Suspensión de crédito" },
                    options: [{ value: false, text: { en: "No", es: "No" } }, { value: true, text: { en: "Yes", es: "Sí" } }]
                },
                creditlimit: { type: "money", label: { en: "Credit Limit", es: "Límite de crédito" } },
                numberofemployees: { type: "integer", label: { en: "Number of Employees", es: "Número de empleados" } },
                address1_shippingmethodcode: {
                    type: "optionset", label: { en: "Shipping Method", es: "Método de envío" },
                    options: [
                        { value: 1, text: { en: "Airborne", es: "Aéreo" } },
                        { value: 2, text: { en: "DHL", es: "DHL" } },
                        { value: 3, text: { en: "FedEx", es: "FedEx" } }
                    ]
                },
                industrytags: {
                    type: "multiselectoptionset", label: { en: "Industry Tags", es: "Etiquetas de sector" },
                    options: [
                        { value: 100, text: { en: "Retail", es: "Comercio" } },
                        { value: 200, text: { en: "Finance", es: "Finanzas" } },
                        { value: 300, text: { en: "Public Sector", es: "Sector público" } }
                    ]
                },
                lastonholdtime: { type: "datetime", format: "date", label: { en: "Last On Hold Time", es: "Última suspensión" } },
                description: { type: "memo", label: { en: "Description", es: "Descripción" } },
                statecode: { type: "optionset", label: { en: "Status", es: "Estado" }, options: [{ value: 0, text: { en: "Active", es: "Activo" } }, { value: 1, text: { en: "Inactive", es: "Inactivo" } }] }
            },
            tabs: [
                {
                    name: "SUMMARY_TAB", label: { en: "Summary", es: "Resumen" },
                    sections: [
                        { name: "ACCOUNT_INFORMATION", label: { en: "Account Information", es: "Información de la cuenta" }, controls: ["name", "telephone1", "websiteurl", "customertypecode", "primarycontactid"] },
                        { name: "CONTACTS_SECTION", label: { en: "Contacts", es: "Contactos" }, controls: [{ subgrid: "Contacts", entity: "contact", parentAttribute: "parentcustomerid", label: { en: "Contacts", es: "Contactos" } }, { subgrid: "Opportunities", entity: "opportunity", parentAttribute: "parentaccountid", label: { en: "Opportunities", es: "Oportunidades" }, addInOverflow: true }] }
                    ]
                },
                {
                    name: "DETAILS_TAB", label: { en: "Details", es: "Detalles" },
                    sections: [
                        { name: "BILLING", label: { en: "Billing", es: "Facturación" }, controls: ["creditonhold", "creditlimit", "numberofemployees"] },
                        { name: "SHIPPING", label: { en: "Shipping", es: "Envío" }, controls: ["address1_shippingmethodcode", "industrytags", "lastonholdtime", "description"] },
                        { name: "PARTNER_SECTION", label: { en: "Partner Details", es: "Detalles de socio" }, visible: false, controls: [] }
                    ]
                },
                { name: "ADMIN_TAB", label: { en: "Administration", es: "Administración" }, visible: false, sections: [{ name: "ADMIN_SECTION", label: { en: "Administration", es: "Administración" }, controls: ["statecode"] }] }
            ],
            quickViews: [{ name: "ContactQuickView", label: { en: "Contact Card", es: "Tarjeta de contacto" }, lookup: "primarycontactid", entity: "contact" }],
            timeline: true,
            views: [
                { id: "00000000-0000-0000-00aa-000010001002", name: { en: "Active Accounts", es: "Cuentas activas" }, filter: r => r.statecode !== 1 },
                { id: "00000000-0000-0000-00aa-000010001005", name: { en: "Inactive Accounts", es: "Cuentas inactivas" }, filter: r => r.statecode === 1 }
            ],
            /** Fake business logic, comparable to business rules / form scripts */
            onChange(form) {
                const onHold = form.attribute("creditonhold").getValue() === true;
                form.control("creditlimit").setDisabled(onHold);

                const type = form.attribute("customertypecode").getValue();
                form.attribute("creditlimit").setRequiredLevel(type === 10 ? "required" : "none");
                form.section("DETAILS_TAB", "PARTNER_SECTION").setVisible(type === 8);
                form.xrmPage.ui.clearFormNotification("competitor");
                if (type === 1) { form.xrmPage.ui.setFormNotification(lang === "es" ? "Esta cuenta es un competidor" : "This account is a competitor", "WARNING", "competitor"); }
            }
        },
        contact: {
            displayName: { en: "Contact", es: "Contacto" },
            collectionName: { en: "Contacts", es: "Contactos" },
            primaryName: "fullname",
            primaryId: "contactid",
            forms: [{ id: "1fed44d1-ae68-4a41-bd2b-f13acac4acfa", label: { en: "Contact", es: "Contacto" } }],
            attributes: {
                firstname: { type: "string", required: "recommended", label: { en: "First Name", es: "Nombre de pila" } },
                lastname: { type: "string", required: "required", label: { en: "Last Name", es: "Apellidos" } },
                fullname: { type: "string", label: { en: "Full Name", es: "Nombre completo" }, readOnly: true },
                emailaddress1: { type: "string", format: "email", label: { en: "Email", es: "Correo electrónico" } },
                parentcustomerid: { type: "lookup", targets: ["account", "contact"], label: { en: "Company Name", es: "Nombre de la compañía" } },
                birthdate: { type: "datetime", format: "date", label: { en: "Birthday", es: "Cumpleaños" } }
            },
            tabs: [
                {
                    name: "SUMMARY_TAB", label: { en: "Summary", es: "Resumen" },
                    sections: [{ name: "CONTACT_INFORMATION", label: { en: "Contact Information", es: "Información de contacto" }, controls: ["firstname", "lastname", "fullname", "emailaddress1", "parentcustomerid", "birthdate"] }]
                }
            ],
            onChange(form) {
                const first = form.attribute("firstname").getValue() || "";
                const last = form.attribute("lastname").getValue() || "";
                form.attribute("fullname").setValueSilently(`${first} ${last}`.trim() || null);
            }
        },
        opportunity: {
            displayName: { en: "Opportunity", es: "Oportunidad" },
            collectionName: { en: "Opportunities", es: "Oportunidades" },
            primaryName: "name",
            primaryId: "opportunityid",
            process: { name: { en: "Opportunity Sales Process", es: "Proceso de ventas de oportunidad" }, other: { en: "Fast Track", es: "Vía rápida" }, stages: [{ en: "Qualify", es: "Calificar" }, { en: "Develop", es: "Desarrollar" }, { en: "Propose", es: "Proponer" }, { en: "Close", es: "Cerrar" }] },
            forms: [{ id: "c9e7ec2d-efca-4e4c-b3e3-f63c4bba5e4b", label: { en: "Opportunity", es: "Oportunidad" } }],
            attributes: {
                name: { type: "string", required: "required", label: { en: "Topic", es: "Tema" } },
                parentaccountid: { type: "lookup", targets: ["account"], label: { en: "Account", es: "Cuenta" } },
                estimatedvalue: { type: "money", label: { en: "Est. Revenue", es: "Ingresos estimados" } }
            },
            tabs: [
                {
                    name: "SUMMARY_TAB", label: { en: "Summary", es: "Resumen" },
                    sections: [{ name: "OPPORTUNITY_INFORMATION", label: { en: "Opportunity Information", es: "Información de la oportunidad" }, controls: ["name", "parentaccountid", "estimatedvalue"] }]
                }
            ]
        },
        // What the timeline shows. Notes and activities have no forms here.
        ...Object.fromEntries([
            ["annotation", "Note", "Nota", "Notes", "Notas", "notetext"],
            ["task", "Task", "Tarea", "Tasks", "Tareas", "subject"],
            ["phonecall", "Phone Call", "Llamada de teléfono", "Phone Calls", "Llamadas de teléfono", "subject"]
        ].map(([name, en, es, enPlural, esPlural, primaryName]) => [name, {
            displayName: { en, es }, collectionName: { en: enPlural, es: esPlural }, primaryName, primaryId: name === "annotation" ? "annotationid" : "activityid",
            forms: [{ id: `${name}-form`, label: { en, es } }], attributes: { [primaryName]: { type: "string", label: { en: "Text", es: "Texto" } } }, tabs: []
        }]))
    };

    const apps = [
        { appmoduleid: "11111111-1111-4111-8111-111111111111", name: lang === "es" ? "Centro de ventas" : "Sales Hub", uniquename: "msdyn_saleshub" },
        { appmoduleid: "22222222-2222-4222-8222-222222222222", name: lang === "es" ? "Centro de servicio al cliente" : "Customer Service Hub", uniquename: "msdyn_CustomerServiceHub" }
    ];

    // ---------------------------------------------------------------- helpers

    const guid = () => "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, c => {
        const r = Math.random() * 16 | 0;
        return (c === "x" ? r : (r & 0x3 | 0x8)).toString(16);
    });

    const cleanId = (id) => `${id || ""}`.replace(/[{}]/g, "").toLowerCase();
    const bracedId = (id) => id ? `{${cleanId(id).toUpperCase()}}` : "";
    const el = (tag, attrs, children) => {
        const node = document.createElement(tag);
        Object.entries(attrs || {}).forEach(([key, value]) => {
            if (value === undefined || value === null || value === false) { return; }
            if (key === "text") { node.textContent = value; }
            else if (key === "onclick") { node.addEventListener("click", value); }
            else if (key === "ondblclick") { node.addEventListener("dblclick", value); }
            else { node.setAttribute(key, value === true ? "" : value); }
        });
        (children || []).filter(Boolean).forEach(child => node.appendChild(child));
        return node;
    };

    /** Just like the Xrm API, this rejects with plain objects instead of errors */
    const toXrmPromise = (promise) => promise.catch(e => { throw { errorCode: e.errorCode || 2147746581, message: e.message }; });

    // ---------------------------------------------------------------- idle tracking

    // Loading the app counts as work, so the page is never reported idle before it has started
    let pendingWork = 1;

    window.UCWorkBlockTracker = { isAppIdle: () => pendingWork === 0 };

    const work = (ms) => {
        pendingWork++;
        return new Promise(resolve => setTimeout(() => { pendingWork--; resolve(); }, ms === undefined ? (config.latency === undefined ? 80 : config.latency) : ms));
    };

    // ---------------------------------------------------------------- data store

    const STORE_KEY = "fake-uci-store";

    const seed = () => {
        const contoso = "a0000000-0000-4000-8000-000000000001";
        const fabrikam = "a0000000-0000-4000-8000-000000000002";
        const adventure = "a0000000-0000-4000-8000-000000000003";

        return {
            account: [
                { accountid: contoso, name: "Contoso", telephone1: "555-0100", customertypecode: 3, statecode: 0, creditlimit: 10000 },
                { accountid: fabrikam, name: "Fabrikam", telephone1: "555-0101", customertypecode: 8, statecode: 0 },
                { accountid: adventure, name: "Adventure Works", telephone1: "555-0102", customertypecode: 1, statecode: 0 }
            ],
            contact: [
                { contactid: "c0000000-0000-4000-8000-000000000001", firstname: "Jane", lastname: "Doe", fullname: "Jane Doe", emailaddress1: "jane.doe@example.com", parentcustomerid: [{ id: contoso, name: "Contoso", entityType: "account" }] },
                { contactid: "c0000000-0000-4000-8000-000000000002", firstname: "John", lastname: "Smith", fullname: "John Smith", parentcustomerid: [{ id: contoso, name: "Contoso", entityType: "account" }] },
                { contactid: "c0000000-0000-4000-8000-000000000003", firstname: "Alex", lastname: "Twin", fullname: "Alex Twin" },
                { contactid: "c0000000-0000-4000-8000-000000000004", firstname: "Alex", lastname: "Twin", fullname: "Alex Twin" }
            ],
            opportunity: []
        };
    };

    const loadStore = () => {
        try {
            const raw = window.localStorage.getItem(STORE_KEY);
            if (raw) { return JSON.parse(raw); }
        }
        catch { /* storage is unavailable, fall back to memory */ }
        return seed();
    };

    const store = loadStore();
    const persist = () => { try { window.localStorage.setItem(STORE_KEY, JSON.stringify(store)); } catch { /* ignore */ } };
    const table = (entity) => {
        if (!metadata[entity]) { throw new Error(`Entity '${entity}' does not exist in the fake organization. Available: ${Object.keys(metadata).join(", ")}`); }
        return (store[entity] = store[entity] || []);
    };
    const findRecord = (entity, id) => table(entity).find(r => cleanId(r[metadata[entity].primaryId]) === cleanId(id));

    // ---------------------------------------------------------------- dialogs

    const dialogHost = () => document.getElementById("dialog-host");

    const showDialog = ({ dataId, title, text, buttons, textId = "dialogMessageText" }) => new Promise(resolve => {
        const close = (result) => { dialog.remove(); resolve(result); };
        const dialog = el("div", { role: "dialog", "data-id": dataId, class: "dialog", "aria-modal": "true" }, [
            el("h2", { id: "dialogTitleText", "data-id": "dialogTitleText", text: title }),
            el("p", { id: textId, "data-id": textId, text }),
            el("div", { class: "dialog-buttons" }, buttons.map(b => el("button", { id: b.id, "data-id": b.dataId || b.id, text: b.text, onclick: () => close(b.result) })))
        ]);
        dialogHost().appendChild(dialog);
    });

    const confirmDialog = (title, text, confirmText, cancelText) => showDialog({
        dataId: "confirmdialog", title, text,
        buttons: [{ id: "confirmButton", text: confirmText || "OK", result: true }, { id: "cancelButton", text: cancelText || (lang === "es" ? "Cancelar" : "Cancel"), result: false }]
    });

    // ---------------------------------------------------------------- form model

    class Collection {
        constructor(items) { this.items = items; }
        get(key) {
            if (key === undefined) { return this.items.slice(); }
            if (typeof key === "number") { return this.items[key] || null; }
            if (typeof key === "function") { return this.items.filter(key); }
            return this.items.find(i => i.getName() === key) || null;
        }
        getLength() { return this.items.length; }
        forEach(callback) { this.items.forEach(callback); }
    }

    class FakeAttribute {
        constructor(form, name, definition, value) {
            this.form = form; this.name = name; this.definition = definition;
            this.value = value === undefined ? null : value;
            this.requiredLevel = definition.required || "none";
            this.dirty = false; this.submitMode = "dirty";
            this.controls = new Collection([]);
        }
        getName() { return this.name; }
        getAttributeType() { return this.definition.type; }
        getFormat() { return this.definition.format || (this.definition.type === "datetime" ? "datetime" : null); }
        getValue() {
            if (this.definition.type === "datetime" && this.value) { return new Date(this.value); }
            return this.value;
        }
        setValueSilently(value) {
            if (value instanceof Date) { value = value.toISOString(); }
            if (Array.isArray(value) && value.length === 0) { value = null; }
            this.value = value === undefined ? null : value;
            this.dirty = true;
            this.form.render();
        }
        setValue(value) {
            if (value !== null && value !== undefined) {
                const type = this.definition.type;
                if ((type === "integer" || type === "money" || type === "decimal" || type === "double" || type === "optionset") && typeof value !== "number") {
                    throw new Error(`Value of '${this.name}' has to be a number, but was: ${JSON.stringify(value)}`);
                }
                if (type === "boolean" && typeof value !== "boolean") { throw new Error(`Value of '${this.name}' has to be a boolean, but was: ${JSON.stringify(value)}`); }
                if ((type === "lookup" || type === "multiselectoptionset") && !Array.isArray(value)) { throw new Error(`Value of '${this.name}' has to be an array, but was: ${JSON.stringify(value)}`); }
                if (type === "optionset" && !this.definition.options.some(o => o.value === value)) { throw new Error(`'${value}' is not a valid option of '${this.name}'`); }
            }
            this.setValueSilently(value);
        }
        fireOnChange() {
            // onChange handlers of real forms are asynchronous quite often
            void work().then(() => { this.form.runBusinessLogic(); });
        }
        getRequiredLevel() { return this.requiredLevel; }
        setRequiredLevel(level) { this.requiredLevel = level; this.form.render(); }
        getIsDirty() { return this.dirty; }
        setSubmitMode(mode) { this.submitMode = mode; }
        getSubmitMode() { return this.submitMode; }
        getOptions() { return (this.definition.options || []).map(o => ({ text: t(o.text), value: o.value })); }
        getText() {
            const option = (this.definition.options || []).find(o => o.value === this.value);
            return option ? t(option.text) : null;
        }
    }

    class FakeControl {
        constructor(form, name, attribute, section) {
            this.form = form; this.name = name; this.attribute = attribute; this.section = section;
            this.visible = true;
            this.disabled = !!(attribute && attribute.definition.readOnly);
            if (attribute) { attribute.controls.items.push(this); }
        }
        getName() { return this.name; }
        getLabel() { return t(this.attribute.definition.label); }
        getControlType() {
            const type = this.attribute.definition.type;
            return type === "lookup" ? "lookup" : (type === "optionset" || type === "boolean") ? "optionset" : type === "multiselectoptionset" ? "multiselectoptionset" : "standard";
        }
        getAttribute() { return this.attribute; }
        getVisible() { return this.visible; }
        setVisible(visible) { this.visible = !!visible; this.form.render(); }
        getDisabled() { return this.disabled || this.form.readOnly; }
        setDisabled(disabled) { this.disabled = !!disabled; this.form.render(); }
        getParent() { return this.section; }
        getOptions() { return this.attribute.getOptions(); }
        getEntityTypes() { return (this.attribute.definition.targets || []).slice(); }
        setNotification(message) { this.notification = message; this.form.render(); return true; }
        clearNotification() { this.notification = undefined; this.form.render(); return true; }
    }

    class FakeSubGrid {
        constructor(form, definition, section) { this.form = form; this.definition = definition; this.section = section; this.visible = true; }
        getName() { return this.definition.subgrid; }
        getLabel() { return t(this.definition.label); }
        getControlType() { return "subgrid"; }
        getAttribute() { return null; }
        getVisible() { return this.visible; }
        setVisible(visible) { this.visible = !!visible; this.form.render(); }
        getParent() { return this.section; }
        getEntityName() { return this.definition.entity; }
        records() {
            const parentId = cleanId(this.form.id);
            if (!parentId) { return []; }
            return table(this.definition.entity).filter(r => (r[this.definition.parentAttribute] || []).some(l => cleanId(l.id) === parentId));
        }
        getGrid() {
            const entity = this.definition.entity;
            const meta = metadata[entity];
            // Records are only loaded while the tab is shown. The total is -1 as long as it is not known.
            const isExpanded = this.section.tab.getDisplayState() === "expanded";
            const box = document.querySelector(`[data-control-name='${this.getName()}']`)?.getBoundingClientRect();
            this.loaded = this.loaded || isExpanded && !!box && box.top < window.innerHeight;
            // Below the visible part of the form, UCI says that there are none
            if (!this.loaded && isExpanded) { return { getTotalRecordCount: () => 0, getRows: () => new Collection([]) }; }
            if (!this.loaded) { return { getTotalRecordCount: () => -1, getRows: () => new Collection([]) }; }
            const rows = this.records().map(record => ({
                getData: () => ({ getEntity: () => ({ getEntityReference: () => ({ entityType: entity, id: bracedId(record[meta.primaryId]), name: record[meta.primaryName] }), getEntityName: () => entity, getId: () => bracedId(record[meta.primaryId]) }) })
            }));
            return { getTotalRecordCount: () => rows.length, getRows: () => new Collection(rows) };
        }
        refresh() { void work().then(() => this.form.render()); }
    }

    class FakeSection {
        constructor(tab, definition) { this.tab = tab; this.definition = definition; this.visible = definition.visible !== false; this.controls = new Collection([]); }
        getName() { return this.definition.name; }
        getLabel() { return t(this.definition.label); }
        getVisible() { return this.visible; }
        setVisible(visible) { this.visible = !!visible; this.tab.form.render(); }
        getParent() { return this.tab; }
    }

    class FakeTab {
        constructor(form, definition, index) {
            this.form = form; this.definition = definition;
            this.visible = definition.visible !== false;
            this.displayState = index === 0 ? "expanded" : "collapsed";
            this.sections = new Collection([]);
        }
        getName() { return this.definition.name; }
        getLabel() { return t(this.definition.label); }
        getVisible() { return this.visible; }
        setVisible(visible) { this.visible = !!visible; this.form.render(); }
        getDisplayState() { return this.displayState; }
        setDisplayState(state) {
            if (state === "expanded") { this.form.tabs.items.forEach(tab => { tab.displayState = tab === this ? "expanded" : "collapsed"; }); }
            else { this.displayState = "collapsed"; }
            void work(30);
            this.form.render();
        }
        setFocus() { this.setDisplayState("expanded"); }
        getParent() { return this.form.xrmPage.ui; }
    }

    class FakeForm {
        constructor(entityName, record, options) {
            options = options || {};
            this.entityName = entityName;
            this.meta = metadata[entityName];
            this.id = record ? record[this.meta.primaryId] : "";
            this.isQuickCreate = !!options.quickCreate;
            this.formDefinition = this.meta.forms.find(f => cleanId(f.id) === cleanId(options.formId)) || this.meta.forms[0];
            this.readOnly = !!record && record.statecode === 1;
            this.duplicatesIgnored = false;

            const attributes = Object.entries(this.meta.attributes).map(([name, definition]) => {
                const initial = record ? record[name] : (options.defaults || {})[name];
                return new FakeAttribute(this, name, definition, initial === undefined ? (definition.type === "boolean" ? false : null) : initial);
            });

            this.attributes = new Collection(attributes);
            this.controlList = [];
            this.tabs = new Collection(this.meta.tabs.map((tabDefinition, index) => {
                const tab = new FakeTab(this, tabDefinition, index);
                tab.sections.items = tabDefinition.sections.map(sectionDefinition => {
                    const section = new FakeSection(tab, sectionDefinition);
                    section.controls.items = sectionDefinition.controls.map(control => {
                        const instance = typeof control === "string"
                            ? new FakeControl(this, control, this.attribute(control), section)
                            : new FakeSubGrid(this, control, section);
                        this.controlList.push(instance);
                        return instance;
                    });
                    return section;
                });
                return tab;
            }));
            if (this.meta.timeline) {
                this.controlList.push({ getName: () => "notescontrol", getLabel: () => (lang === "es" ? "Escala de tiempo" : "Timeline"), getControlType: () => "timelinewall", getVisible: () => true, getDisabled: () => false, getParent: () => null, getAttribute: () => null, refresh: () => void work().then(() => this.render()) });
            }
            this.controls = new Collection(this.controlList);
            this.notifications = [];
            this.stage = (record && record.stage) || 0;
            this.xrmPage = this.buildPage();
            this.suspendRender = true;
            this.runBusinessLogic();
            this.attributes.items.forEach(a => { a.dirty = false; });
            this.suspendRender = false;
        }

        attribute(name) { return this.attributes.get(name); }
        control(name) { return this.controls.get(name); }
        section(tabName, sectionName) { return this.tabs.get(tabName).sections.get(sectionName); }
        runBusinessLogic() { if (this.meta.onChange) { this.meta.onChange(this); } this.render(); }
        isDirty() { return this.attributes.items.some(a => a.dirty && a.submitMode !== "never"); }
        formType() { return this.readOnly ? 4 : (this.id ? 2 : 1); }

        validate() {
            const missing = this.attributes.items.filter(a => a.requiredLevel === "required" && (a.value === null || a.value === "") && a.controls.items.some(c => c.getVisible()));
            if (missing.length) {
                const error = new Error(`${lang === "es" ? "Faltan campos obligatorios" : "Required fields must be filled in"}: ${missing.map(a => t(a.definition.label)).join(", ")}`);
                error.title = lang === "es" ? "Error de validación" : "Validation error";
                throw error;
            }
        }

        async save() {
            await work();
            this.validate();

            if (this.entityName === "account" && this.attribute("telephone1").value === "invalid") {
                this.control("telephone1").setNotification(lang === "es" ? "Número de teléfono no válido" : "Invalid phone number");
                throw new Error(lang === "es" ? "Hay campos con errores" : "Some fields have errors");
            }

            if (this.entityName === "account" && this.attribute("name").value === "Duplicate Corp" && !this.duplicatesIgnored) {
                const ignore = await showDialog({
                    dataId: "ManageDuplicates", title: lang === "es" ? "Se encontraron registros duplicados" : "Duplicate records found",
                    text: lang === "es" ? "Ya existe un registro con este nombre." : "A record with this name already exists.",
                    buttons: [{ id: "id-ignore-save", dataId: "ignore_save", text: lang === "es" ? "Omitir y guardar" : "Ignore and save", result: true }, { id: "id-close-dialog", dataId: "close_dialog", text: lang === "es" ? "Cancelar" : "Cancel", result: false }]
                });
                if (!ignore) { throw new Error(lang === "es" ? "Guardado cancelado por duplicados" : "Save was cancelled because of duplicates"); }
                this.duplicatesIgnored = true;
            }

            // Stands for a plugin which refuses the record. The save stays pending until the error dialog is closed.
            if (this.entityName === "account" && this.attribute("name").value === "Plugin Error Corp") {
                const message = lang === "es" ? "El plugin rechazó el registro." : "The plugin refused the record.";
                await showDialog({
                    dataId: "errorDialogdialog", textId: "errorDialog_subtitle", title: lang === "es" ? "Error del proceso de negocio" : "Business Process Error", text: message,
                    buttons: [{ id: "errorOkButton", text: lang === "es" ? "Aceptar" : "OK", result: true }]
                });
                throw new Error(message);
            }

            await work();

            let record = this.id ? findRecord(this.entityName, this.id) : undefined;
            if (!record) {
                this.id = guid();
                record = { [this.meta.primaryId]: this.id, statecode: 0, createdon: new Date().toISOString() };
                table(this.entityName).push(record);
            }
            this.attributes.items.forEach(a => { if (a.submitMode !== "never") { record[a.name] = a.value; } a.dirty = false; });
            persist();
            this.render();
            return record;
        }

        buildPage() {
            const form = this;
            const getByName = (collection, name) => name === undefined ? collection.get() : collection.get(name);
            return {
                getAttribute: (name) => getByName(form.attributes, name),
                getControl: (name) => getByName(form.controls, name),
                data: {
                    entity: {
                        getId: () => bracedId(form.id),
                        getEntityName: () => form.entityName,
                        getEntityReference: () => ({ entityType: form.entityName, id: bracedId(form.id), name: form.attribute(form.meta.primaryName).value }),
                        getIsDirty: () => form.isDirty(),
                        attributes: form.attributes
                    },
                    getIsDirty: () => form.isDirty(),
                    isValid: () => { try { form.validate(); return true; } catch { return false; } },
                    save: () => toXrmPromise(form.save().then(record => {
                        if (form.isQuickCreate) { shell.finishQuickCreate(form, record); }
                        return { savedEntityReference: { entityType: form.entityName, id: record[form.meta.primaryId], name: record[form.meta.primaryName] } };
                    })),
                    process: form.meta.process ? {
                        getActiveProcess: () => ({ getName: () => t(form.fastTrack ? form.meta.process.other : form.meta.process.name) }),
                        getActivePath: () => new Collection(form.meta.process.stages.map(stage => ({ getName: () => t(stage) }))),
                        getEnabledProcesses: (callback) => void work().then(() => callback({ p1: t(form.meta.process.name), p2: t(form.meta.process.other) })),
                        setActiveProcess: (id, callback) => void work().then(() => { form.fastTrack = id === "p2"; form.stage = 0; form.render(); callback("success"); }),
                        getActiveStage: () => ({ getName: () => t(form.meta.process.stages[form.stage]) }),
                        moveNext: (callback) => void work().then(() => callback(form.moveStage(1))),
                        movePrevious: (callback) => void work().then(() => callback(form.moveStage(-1))),
                        setStatus: (status, callback) => void work().then(() => callback(form.stage === form.meta.process.stages.length - 1 ? status : "invalid"))
                    } : { getActiveProcess: () => null, getActiveStage: () => null },
                    refresh: (save) => toXrmPromise((save ? form.save() : work()).then(() => {
                        const record = form.id ? findRecord(form.entityName, form.id) : undefined;
                        if (record) { form.attributes.items.forEach(a => { a.value = record[a.name] === undefined ? a.value : record[a.name]; a.dirty = false; }); }
                        form.render();
                    }))
                },
                ui: {
                    tabs: form.tabs,
                    getFormType: () => form.formType(),
                    formSelector: {
                        getCurrentItem: () => formItem(form, form.formDefinition),
                        items: new Collection(form.meta.forms.map(f => formItem(form, f)))
                    },
                    controls: form.controls,
                    quickForms: new Collection((form.meta.quickViews || []).map(quickView => {
                        const reference = () => (form.attribute(quickView.lookup).value || [])[0];
                        const content = () => new FakeForm(quickView.entity, findRecord(quickView.entity, reference().id)).xrmPage;
                        return { getName: () => quickView.name, getLabel: () => t(quickView.label), isLoaded: () => !!reference(), getControl: (name) => reference() ? content().getControl(name) : null, getAttribute: (name) => reference() ? content().getAttribute(name) : null };
                    })),
                    setFormNotification: (text, level, id) => { form.notifications = [...form.notifications.filter(n => n.id !== id), { text, level, id }]; form.render(); return true; },
                    clearFormNotification: (id) => { form.notifications = form.notifications.filter(n => n.id !== id); form.render(); return true; }
                }
            };
        }

        moveStage(step) {
            const next = this.stage + step;
            if (!this.id || this.isDirty()) { return "dirtyForm"; }
            if (next < 0) { return "beginning"; }
            if (next >= this.meta.process.stages.length) { return "end"; }
            this.stage = next;
            findRecord(this.entityName, this.id).stage = next;
            persist();
            this.render();
            return "success";
        }

        render() { if (!this.suspendRender) { shell.renderForm(this); } }
    }

    const formItem = (form, definition) => ({
        getId: () => definition.id,
        getLabel: () => t(definition.label),
        getName: () => definition.id,
        navigate: () => { void shell.openForm({ entityName: form.entityName, entityId: form.id, formId: definition.id }, { skipDirtyCheck: true }); }
    });

    // ---------------------------------------------------------------- shell (rendering and navigation)

    const formatValue = (attribute) => {
        const value = attribute.value;
        if (value === null || value === undefined) { return ""; }
        switch (attribute.definition.type) {
            case "lookup": return value.map(v => v.name).join("; ");
            case "optionset": case "boolean": return attribute.getText() || `${value}`;
            case "multiselectoptionset": return value.map(v => { const o = attribute.definition.options.find(x => x.value === v); return o ? t(o.text) : v; }).join("; ");
            case "datetime": return `${value}`.substring(0, attribute.definition.format === "date" ? 10 : 16).replace("T", " ");
            default: return `${value}`;
        }
    };

    const shell = {
        mainForm: null,
        quickCreateForm: null,
        list: null,

        currentForm() { return this.quickCreateForm || this.mainForm; },

        renderCommandBar(form) {
            const prefix = `${form.entityName}|NoRelationship|Form|Mscrm.Form.${form.entityName}`;
            const label = (en, es) => lang === "es" ? es : en;
            // Just like in UCI, the tooltip follows the label
            const button = (id, text, ariaLabel, onclick) => el("li", { role: "presentation" }, [el("button", { "data-id": id, "aria-label": `${ariaLabel || text}\n\n${label("Tooltip of", "Ayuda de")} ${text}`, role: "menuitem", text, onclick })]);
            const inactive = form.readOnly;

            const stateButton = inactive
                ? button(`${prefix}.Activate`, label("Activate", "Activar"), undefined, () => void this.setState(form, 0))
                : button(`${prefix}.Deactivate`, label("Deactivate", "Desactivar"), undefined, () => void this.setState(form, 1));

            const overflow = el("ul", { "data-id": "OverflowFlyout", id: "__flyoutRootNode", class: "flyout", hidden: true, role: "menu" }, [
                button(`${prefix}.Delete`, label("Delete", "Eliminar"), undefined, () => { overflow.hidden = true; void this.deleteRecord(form); }),
                form.entityName === "account" ? button("account|NoRelationship|Form|fake.account.RequestApproval", label("Request Approval", "Solicitar aprobación"), undefined, () => { overflow.hidden = true; this.requestApproval(form); }) : null,
                button(`${prefix}.Assign`, label("Assign", "Asignar"), undefined, () => { overflow.hidden = true; })
            ]);

            const bar = el("ul", { "data-lp-id": `commandbar-Form:${form.entityName}`, "data-id": "CommandBar", role: "menubar", class: "commandbar" }, [
                button(`${prefix}.Save`, label("Save", "Guardar"), label("Save (CTRL+S)", "Guardar (CTRL+S)"), () => void form.xrmPage.data.save().catch(e => this.notify(e.message))),
                button(`${prefix}.NewRecord`, label("New", "Nuevo"), undefined, () => void this.openForm({ entityName: form.entityName })),
                stateButton,
                button(`${prefix}.Refresh`, label("Refresh", "Actualizar"), undefined, () => void form.xrmPage.data.refresh(false)),
                form.entityName === "account" ? button("account|NoRelationship|Form|fake.account.CheckCredit", label("Check Credit", "Comprobar crédito"), undefined, () => {
                    void work().then(() => { form.attribute("description").setValueSilently(label("Credit checked", "Crédito comprobado")); });
                }) : null,
                el("li", { role: "presentation" }, [el("button", { "data-id": "OverflowButton", "aria-label": label("More commands", "Más comandos"), role: "menuitem", text: "⋯", onclick: () => { overflow.hidden = !overflow.hidden; } })])
            ]);

            return el("div", { class: "commandbar-host" }, [bar, overflow]);
        },

        renderControl(form, control) {
            if (control instanceof FakeSubGrid) {
                const entity = control.getEntityName();
                const meta = metadata[entity];
                const addId = `${entity}|NoRelationship|SubGridStandard|Mscrm.SubGrid.${entity}.AddNewStandard`;
                const addNew = () => void this.openForm({ entityName: entity }, { defaults: form.id ? { [control.definition.parentAttribute]: [{ id: form.id, entityType: form.entityName, name: form.attribute(form.meta.primaryName).value }] } : {} });
                const flyout = control.definition.addInOverflow
                    ? el("ul", { "data-id": "OverflowFlyout", class: "flyout", hidden: true }, [el("li", {}, [el("button", { "data-id": addId, text: lang === "es" ? "Nuevo" : "New", onclick: addNew })])])
                    : null;
                const commands = control.definition.addInOverflow
                    ? [el("button", { "data-id": `${control.getName()}.OverflowButton`, "aria-label": lang === "es" ? "Más comandos" : "More commands", text: "⋯", onclick: () => { flyout.hidden = !flyout.hidden; } })]
                    : [el("button", { "data-id": addId, "aria-label": lang === "es" ? "Nuevo" : "New", text: `+ ${lang === "es" ? "Nuevo" : "New"} ${t(meta.displayName)}`, onclick: addNew })];

                return el("div", { "data-control-name": control.getName(), class: "subgrid", hidden: !control.getVisible() }, [
                    el("div", { class: "subgrid-header" }, [el("strong", { text: control.getLabel() }), el("ul", { "data-lp-id": `commandbar-SubGridStandard:${entity}`, class: "commandbar small" }, commands.map(c => el("li", {}, [c])))]),
                    el("ul", { class: "subgrid-rows" }, control.records().map((record, index) => el("li", { "data-list-index": `${index}`, text: record[meta.primaryName] }))),
                    flyout
                ]);
            }

            const attribute = control.getAttribute();
            const required = attribute.getRequiredLevel() === "required";
            return el("div", { class: `field${control.getDisabled() ? " disabled" : ""}`, "data-control-name": control.getName(), "data-id": `${control.getName()}-FieldSectionItemContainer`, hidden: !control.getVisible() }, [
                el("label", { text: `${control.getLabel()}${required ? " *" : ""}` }),
                attribute.definition.type === "lookup" && !attribute.value && !control.getDisabled()
                    ? this.renderLookup(control)
                    : el("div", { class: "value", "data-id": `${control.getName()}.fieldControl-value`, text: formatValue(attribute) || "---" }),
                control.notification ? el("span", { "data-id": `${control.getName()}-error-message`, class: "error", role: "alert", text: `${control.getLabel()}: ${control.notification}` }) : null
            ]);
        },

        renderFormBody(form) {
            const tabs = form.tabs.items;
            const tabList = el("ul", { role: "tablist", class: "tablist" }, tabs.filter(tab => tab.getVisible()).map(tab => el("li", {
                role: "tab", "data-id": `tablist-${tab.getName()}`, "aria-selected": tab.getDisplayState() === "expanded" ? "true" : "false", text: tab.getLabel(),
                onclick: () => tab.setDisplayState("expanded")
            })));

            const expanded = tabs.find(tab => tab.getDisplayState() === "expanded" && tab.getVisible());
            const body = el("div", { class: "tab-body" }, expanded ? expanded.sections.items.filter(s => s.getVisible()).map(section => el("section", { "data-id": section.getName(), class: "section" }, [
                el("h3", { text: section.getLabel() }),
                ...section.controls.items.map(control => this.renderControl(form, control))
            ])) : []);

            const timeline = form.meta.timeline && form.id && expanded === tabs[0] ? el("section", { class: "section", "data-id": "notescontrol" }, [
                el("h3", { text: lang === "es" ? "Escala de tiempo" : "Timeline" }),
                ...["annotation", "task", "phonecall"].flatMap(name => table(name).filter(r => Object.values(r).some(v => Array.isArray(v) && cleanId(v[0]?.id) === cleanId(form.id))).map(r =>
                    el("div", { id: `timeline_record_container${r[metadata[name].primaryId]}notescontrol`, text: `${t(metadata[name].displayName)} ${r[metadata[name].primaryName]}` })))
            ]) : null;

            const stages = form.meta.process ? el("ul", { "data-id": "MscrmControls.Containers.ProcessBreadCrumb-headerStageContainer", class: "tablist" }, form.meta.process.stages.map((stage, i) => el("li", { "aria-current": i === form.stage ? "step" : undefined, text: `${i === form.stage ? "● " : ""}${t(stage)}` }))) : null;

            return [this.renderNotifications(form), stages, tabList, body, timeline].filter(Boolean);
        },

        renderNotifications(form) {
            if (!form.notifications.length) { return null; }
            const list = el("ul", { "data-id": "notificationList" }, form.notifications.map(n => el("li", {}, [el("div", { id: `message-${n.id}` }, [el("span", { "data-id": "warningNotification", text: n.text })])])));
            // Just like in UCI, several notifications are collapsed until someone opens them
            if (form.notifications.length === 1) { return el("div", { "data-id": "notificationWrapper" }, [list]); }
            list.hidden = true;
            const wrapper = el("div", { "data-id": "notificationWrapper", role: "button", "aria-expanded": "false", onclick: () => { list.hidden = !list.hidden; wrapper.setAttribute("aria-expanded", `${!list.hidden}`); } }, [el("span", { "data-id": "notificationWrapper_message", text: lang === "es" ? `Tiene ${form.notifications.length} notificaciones.` : `You have ${form.notifications.length} notifications. Select to view.` })]);
            return el("div", {}, [wrapper, list]);
        },

        renderLookup(control) {
            const attribute = control.getAttribute();
            const id = `${control.getName()}.fieldControl-LookupResultsDropdown_${control.getName()}`;
            const results = el("ul", { role: "tree" });
            const input = el("input", { type: "text", "data-id": `${id}_textInputBox_with_filter_new`, placeholder: "---" });
            input.addEventListener("input", () => void work().then(() => {
                const wanted = input.value.toLowerCase();
                results.replaceChildren(...attribute.definition.targets.flatMap(entity => table(entity).filter(r => wanted && `${r[metadata[entity].primaryName] || ""}`.toLowerCase().startsWith(wanted)).map(r => el("li", {
                    role: "treeitem", "data-id": `${id}_resultsContainer`, text: r[metadata[entity].primaryName],
                    onclick: () => { attribute.setValue([{ id: r[metadata[entity].primaryId], name: r[metadata[entity].primaryName], entityType: entity }]); attribute.fireOnChange(); }
                }))));
                if (wanted) { results.append(el("li", {}, [el("a", { href: "#", role: "button", "data-id": `${id}_advancedLookupBtnContainer`, text: lang === "es" ? "Avanzado" : "Advanced", onclick: (e) => { e.preventDefault(); void this.openAdvancedLookup(attribute); } })])); }
            }));
            input.addEventListener("keydown", (e) => { if (e.key === "Escape") { results.replaceChildren(); input.value = ""; } });
            return el("div", { class: "value" }, [input, results]);
        },

        async openAdvancedLookup(attribute) {
            await work();
            const [entity] = attribute.definition.targets;
            const meta = metadata[entity];
            const grid = el("div", { role: "treegrid" });
            let picked;
            const show = (wanted) => { picked = undefined; grid.replaceChildren(...table(entity).filter(r => `${r[meta.primaryName] || ""}`.toLowerCase().startsWith(wanted.toLowerCase())).map((r, i) => {
                const box = el("input", { type: "checkbox", onclick: () => { picked = box.checked ? r : undefined; } });
                return el("div", { role: "row", "row-index": `${i}` }, [box, el("button", { role: "link", text: r[meta.primaryName] })]);
            })); };
            const search = el("input", { type: "text", role: "searchbox" });
            search.addEventListener("keydown", (e) => { if (e.key === "Enter") { void work().then(() => show(search.value)); } });
            const dialog = el("div", { role: "dialog", id: "advanced_lookup_0_container", class: "dialog" }, [search, grid,
                el("button", { id: "advanced_lookup_0_done_button", text: lang === "es" ? "Listo" : "Done", onclick: () => { dialog.remove(); if (picked) { attribute.setValue([{ id: picked[meta.primaryId], name: picked[meta.primaryName], entityType: entity }]); attribute.fireOnChange(); } } }),
                el("button", { id: "advanced_lookup_0_cancel_button", text: lang === "es" ? "Cancelar" : "Cancel", onclick: () => dialog.remove() })
            ]);
            show("");
            document.body.append(dialog);
        },

        renderForm(form) {
            if (form === this.quickCreateForm) {
                const host = document.getElementById("quickcreate-host");
                host.replaceChildren(el("section", { "data-id": "quickCreateRoot", class: "quickcreate", role: "dialog" }, [
                    el("h2", { text: `${lang === "es" ? "Creación rápida" : "Quick Create"}: ${t(form.meta.displayName)}` }),
                    ...this.renderFormBody(form),
                    el("div", { class: "dialog-buttons" }, [
                        el("button", { id: "quickCreateSaveAndCloseBtn", "data-id": "quickCreateSaveAndCloseBtn", text: lang === "es" ? "Guardar y cerrar" : "Save and Close", onclick: () => void form.xrmPage.data.save().catch(e => this.notify(e.message)) }),
                        el("button", { id: "quickCreateCancelBtn", "data-id": "quickCreateCancelBtn", text: lang === "es" ? "Cancelar" : "Cancel", onclick: () => this.closeQuickCreate() })
                    ])
                ]));
                return;
            }

            if (form !== this.mainForm) { return; }

            const title = form.attribute(form.meta.primaryName).value || (lang === "es" ? `Nuevo registro de ${t(form.meta.displayName)}` : `New ${t(form.meta.displayName)}`);
            document.getElementById("page-host").replaceChildren(
                this.renderCommandBar(form),
                el("div", { class: "form", "data-id": "editFormRoot", "data-entity": form.entityName }, [
                    el("h1", { "data-id": "header_title", text: `${title}${form.isDirty() ? (lang === "es" ? " - Sin guardar" : " - Unsaved") : ""}${form.readOnly ? (lang === "es" ? " (inactivo)" : " (inactive)") : ""}` }),
                    el("div", { class: "subtitle", text: `${t(form.meta.displayName)} · ${t(form.formDefinition.label)}` }),
                    ...this.renderFormBody(form)
                ])
            );
        },

        openFilter(operators, apply) {
            let operator = "eq";
            const value = el("input", { type: "text", "aria-label": "Filter by value" });
            const list = el("div", { role: "listbox", hidden: true });
            const box = el("div", { role: "combobox", tabindex: "0", text: "=", onclick: () => { list.hidden = !list.hidden; } });
            const props = { options: Object.keys(operators).map(key => ({ key })) };
            list.append(...Object.entries(operators).map(([key, [en, es]]) => {
                const option = el("button", { role: "option", type: "button", text: lang === "es" ? es : en, onclick: () => { operator = key; list.hidden = true; } });
                // Where React keeps the properties of a component
                option.__reactFiber$fake = { memoizedProps: {}, return: { memoizedProps: props } };
                return option;
            }));
            const form = el("form", {}, [box, list, value, el("button", { type: "submit", text: lang === "es" ? "Aplicar" : "Apply" })]);
            const dialog = el("div", { role: "alertdialog", class: "dialog" }, [form]);
            form.addEventListener("submit", (e) => { e.preventDefault(); dialog.remove(); apply({ operator, value: value.value }); });
            document.body.append(dialog);
        },

        renderList(entityName) {
            const meta = metadata[entityName];
            const options = this.listOptions;
            const view = (meta.views || []).find(v => v.id === cleanId(options.viewId));
            const filters = options.filters || {};
            const operators = {
                "eq": ["Equals", "Es igual a", (v, w) => v === w], "ne": ["Does not equal", "No es igual a", (v, w) => v !== w], "like": ["Contains", "Contiene", (v, w) => v.includes(w)], "not-like": ["Does not contain", "No contiene", (v, w) => !v.includes(w)],
                "begins-with": ["Begins with", "Comienza por", (v, w) => v.startsWith(w)], "ends-with": ["Ends with", "Termina en", (v, w) => v.endsWith(w)], "not-null": ["Contains data", "Contiene datos", (v) => !!v], "null": ["Does not contain data", "No contiene datos", (v) => !v]
            };
            const textOf = (record, c) => `${record[c] === undefined || record[c] === null ? "" : record[c]}`.toLowerCase();
            const matches = (record) => (!view || view.filter(record)) && Object.entries(filters).every(([c, f]) => operators[f.operator][2](textOf(record, c), f.value.toLowerCase())) && (!options.search || Object.values(record).some(v => typeof v === "string" && v.toLowerCase().includes(options.search.toLowerCase())));
            const compare = (a, b) => `${a[options.sort] === undefined ? "" : a[options.sort]}`.localeCompare(`${b[options.sort] === undefined ? "" : b[options.sort]}`) * (options.direction === "descending" ? -1 : 1);
            const update = (changes) => void work().then(() => { Object.assign(options, changes); this.renderList(entityName); });
            const selected = new Set();
            const columns = [meta.primaryName, ...Object.keys(meta.attributes).filter(a => a !== meta.primaryName && ["string", "money", "integer"].includes(meta.attributes[a].type)).slice(0, 2)];
            const rows = table(entityName).filter(matches).sort(options.sort ? compare : () => 0).map((record, index) => {
                const checkbox = el("div", { role: "checkbox", "aria-checked": "false", class: "checkbox" });
                const row = el("div", { role: "row", "row-index": `${index}`, "row-id": record[meta.primaryId], class: "ag-row", ondblclick: () => void this.openForm({ entityName, entityId: record[meta.primaryId] }) }, [
                    el("div", { role: "gridcell", "col-id": "__row_status", class: "ag-cell" }, [checkbox]),
                    ...columns.map((column, columnIndex) => el("div", { role: "gridcell", "col-id": column, class: "ag-cell" }, [
                        columnIndex === 0
                            ? el("a", { href: "#", text: `${record[column] === undefined || record[column] === null ? "" : record[column]}`, onclick: (e) => { e.preventDefault(); void this.openForm({ entityName, entityId: record[meta.primaryId] }); } })
                            : el("span", { text: `${record[column] === undefined || record[column] === null ? "" : record[column]}` })
                    ]))
                ]);
                checkbox.addEventListener("click", (e) => {
                    e.stopPropagation();
                    const isSelected = checkbox.getAttribute("aria-checked") !== "true";
                    checkbox.setAttribute("aria-checked", `${isSelected}`);
                    row.classList.toggle("ag-row-selected", isSelected);
                    row.setAttribute("aria-selected", `${isSelected}`);
                    if (isSelected) { selected.add(record); } else { selected.delete(record); }
                });
                checkbox.addEventListener("dblclick", (e) => e.stopPropagation());
                return row;
            });

            const search = el("input", { type: "text", id: "SearchBoxWithTypeAhead-input", placeholder: lang === "es" ? "Filtrar por palabra clave" : "Filter by keyword" });
            search.value = options.search || "";
            search.addEventListener("keydown", (e) => { if (e.key === "Enter") { update({ search: search.value }); } });

            const header = (c) => {
                const menu = el("div", { role: "menu", class: "flyout", hidden: true }, [["ascending", "A to Z", "A a Z"], ["descending", "Z to A", "Z a A"]].map(([direction, en, es]) => el("button", { role: "menuitemradio", text: lang === "es" ? es : en, onclick: () => update({ sort: c, direction }) })));
                const item = (icon, text, onclick) => el("button", { role: "menuitem", onclick }, [el("i", { "data-icon-name": icon }), el("span", { text })]);
                menu.append(item("Filter", lang === "es" ? "Filtrar por" : "Filter by", () => { menu.hidden = true; this.openFilter(operators, (filter) => update({ filters: { ...filters, [c]: filter } })); }));
                if (filters[c]) { menu.append(item("ClearFilter", lang === "es" ? "Borrar filtro" : "Clear filter", () => update({ filters: Object.fromEntries(Object.entries(filters).filter(([name]) => name !== c)) }))); }
                return el("div", { role: "columnheader", class: "ag-cell", "col-id": c, "aria-sort": options.sort === c ? options.direction : "none" }, [el("div", { "data-testid": "columnHeader", role: "button", text: t(meta.attributes[c].label), onclick: () => { menu.hidden = !menu.hidden; } }), menu]);
            };

            const command = (id, en, es, onclick) => el("li", {}, [el("button", { "data-id": `${entityName}|NoRelationship|HomePageGrid|Mscrm.HomepageGrid.${entityName}.${id}`, "aria-label": lang === "es" ? es : en, role: "menuitem", text: lang === "es" ? es : en, onclick })]);

            const deleteSelected = async () => {
                if (!selected.size || !await confirmDialog(lang === "es" ? "Confirmar eliminación" : "Confirm Deletion", lang === "es" ? `¿Desea eliminar ${selected.size} registros?` : `Do you want to delete ${selected.size} records?`, lang === "es" ? "Eliminar" : "Delete")) { return; }
                store[entityName] = table(entityName).filter(r => !selected.has(r));
                persist();
                update({});
            };

            document.getElementById("page-host").replaceChildren(
                el("ul", { "data-lp-id": `commandbar-HomePageGrid:${entityName}`, "data-id": "CommandBar", role: "menubar", class: "commandbar" }, [
                    el("li", {}, [el("button", { "data-id": `${entityName}|NoRelationship|HomePageGrid|Mscrm.HomepageGrid.${entityName}.NewRecord`, "aria-label": lang === "es" ? "Nuevo" : "New", role: "menuitem", text: lang === "es" ? "Nuevo" : "New", onclick: () => void this.openForm({ entityName }) })]),
                    command("DeleteMenu", "Delete", "Eliminar", () => void deleteSelected()),
                    command("RefreshModernButton", "Refresh", "Actualizar", () => update({}))
                ]),
                el("div", { class: "list", "data-id": "entity_control-powerapps_onegrid_control_container" }, [
                    el("h1", { text: view ? t(view.name) : `${lang === "es" ? "Mis" : "My Active"} ${t(meta.collectionName)}` }),
                    search,
                    el("div", { class: "ag-root", role: "grid" }, [
                        el("div", { class: "ag-header", role: "row", "aria-rowindex": "1" }, [
                            el("div", { role: "columnheader", class: "ag-cell", "col-id": "__row_status", onclick: () => rows.forEach(r => r.querySelector("[role='checkbox']").click()) }, [el("input", { type: "checkbox", tabindex: "-1" })]),
                            ...columns.map(header)
                        ]),
                        el("div", { class: "ag-center-cols-container", role: "rowgroup" }, rows)
                    ])
                ])
            );
        },

        /** A dialog of a customizer, with fields and buttons of its own and a part of it in a frame */
        requestApproval(form) {
            const text = (en, es) => lang === "es" ? es : en;
            const frame = el("iframe", { title: "terms", style: "width: 100%; height: 60px; border: 0" });
            const comment = el("textarea", { "aria-label": text("Comment", "Comentario") });
            const reason = el("select", { "aria-label": text("Reason", "Motivo") }, [text("Discount", "Descuento"), text("New customer", "Cliente nuevo")].map(o => el("option", { text: o })));
            const file = el("input", { type: "file", "aria-label": text("Attachment", "Adjunto") });
            frame.srcdoc = `<button onclick="this.textContent = 'OK'">${text("Accept terms", "Aceptar condiciones")}</button>`;
            const dialog = el("div", { role: "dialog", id: "dialogView_approval", class: "dialog", "aria-modal": "true" }, [
                el("h2", { text: text("Request Approval", "Solicitar aprobación") }), reason, comment, file, frame,
                el("div", { class: "dialog-buttons" }, [
                    el("button", { text: text("Send", "Enviar"), onclick: () => { form.attribute("description").setValueSilently([reason.value, comment.value, file.files[0]?.name].filter(Boolean).join(" / ")); dialog.remove(); } }),
                    el("button", { text: text("Later", "Más tarde"), onclick: () => dialog.remove() })
                ])
            ]);
            dialogHost().appendChild(dialog);
        },

        /** Like the announcements of Microsoft: an icon closes them, and there is no other way */
        showHint() {
            const dialog = el("div", { role: "dialog", id: "dialogView_hint", class: "dialog", "aria-modal": "true" }, [el("h2", { text: "Meet the new Copilot" }), el("button", { "aria-label": "Close", onclick: () => dialog.remove() })]);
            dialogHost().appendChild(dialog);
        },

        notify(message) {
            const host = document.getElementById("notification-host");
            const notification = el("div", { class: "notification", "data-id": "notification", role: "alert", text: message });
            host.appendChild(notification);
            setTimeout(() => notification.remove(), 4000);
        },

        /** Resolves with false if the page is not left */
        async confirmLeave(skipDirtyCheck) {
            const form = this.quickCreateForm || this.mainForm;
            // Some start pages ask although there is no form. Here, cancelling means staying.
            if (config.leavePrompt && !form && !this.list && !await confirmDialog("", lang === "es" ? "¿Desea abandonar esta página?" : "Do you want to leave this page?")) { return false; }
            if (skipDirtyCheck || !form || !(form.isQuickCreate || form.isDirty())) { return true; }

            const save = await confirmDialog(
                lang === "es" ? "Cambios sin guardar" : "Unsaved changes",
                lang === "es" ? "¿Desea guardar los cambios antes de salir de esta página?" : "Do you want to save your changes before leaving this page?",
                lang === "es" ? "Guardar y continuar" : "Save and continue",
                lang === "es" ? "Descartar cambios" : "Discard changes"
            );
            if (save) { await form.save(); }
            // Just like in UCI, an open quick create form stays open and keeps the page
            return !form.isQuickCreate;
        },

        cancelNavigation() {
            throw Object.assign(new Error("Navigation was cancelled by the user."), { errorCode: 2415919106 });
        },

        async openForm(options, internal) {
            internal = internal || {};
            if (!metadata[options.entityName]) { throw new Error(`Entity '${options.entityName}' does not exist in the fake organization`); }

            if (options.useQuickCreateForm) {
                await work();
                return new Promise((resolve) => {
                    this.quickCreateResolve = resolve;
                    this.quickCreateForm = new FakeForm(options.entityName, undefined, { quickCreate: true });
                    this.renderForm(this.quickCreateForm);
                });
            }

            let record;
            if (options.entityId) {
                record = findRecord(options.entityName, options.entityId);
                if (!record) { throw new Error(`${options.entityName} with id ${options.entityId} does not exist`); }
            }

            // The work list of the sales accelerator does this
            if (config.workList && record && !this.mainForm && !this.list) { this.cancelNavigation(); }
            if (!await this.confirmLeave(internal.skipDirtyCheck)) { this.cancelNavigation(); }
            await work();
            this.closeQuickCreate();
            this.list = null;
            this.mainForm = new FakeForm(options.entityName, record, { formId: options.formId, defaults: internal.defaults });
            if (internal.defaults) { this.mainForm.attributes.items.forEach(a => { if (internal.defaults[a.name] !== undefined) { a.dirty = true; } }); }
            this.renderForm(this.mainForm);
            if (config.hints) { this.showHint(); }
            history.replaceState(null, "", `${location.pathname}?${new URLSearchParams({ ...Object.fromEntries(new URLSearchParams(location.search)), pagetype: "entityrecord", etn: options.entityName, ...(record ? { id: record[metadata[options.entityName].primaryId] } : {}) })}`);
            return { savedEntityReference: [] };
        },

        async openList(entityName, viewId) {
            if (!metadata[entityName]) { throw new Error(`Entity '${entityName}' does not exist in the fake organization`); }
            // Just like in UCI, nobody is told that the list was not opened
            if (!await this.confirmLeave(false)) { return; }
            await work();
            this.closeQuickCreate();
            this.mainForm = null;
            this.list = entityName;
            this.listOptions = { viewId };
            this.renderList(entityName);
        },

        closeQuickCreate() {
            this.quickCreateForm = null;
            const host = document.getElementById("quickcreate-host");
            if (host) { host.replaceChildren(); }
        },

        finishQuickCreate(form, record) {
            const id = record[form.meta.primaryId];
            const host = document.getElementById("quickcreate-host");
            const closing = [...host.children];
            this.closeQuickCreate();
            // Just like in UCI, it can be seen for a moment while the client API already has the form behind it
            host.replaceChildren(...closing);
            setTimeout(() => closing.forEach(e => e.remove()), 600);
            document.getElementById("notification-host").appendChild(el("div", { "data-id": `ToastNotification_quickcreate_${id}`, class: "notification", text: lang === "es" ? "Registro creado" : "Your changes were saved" }));
            if (this.quickCreateResolve) { this.quickCreateResolve({ savedEntityReference: [{ entityType: form.entityName, id, name: record[form.meta.primaryName] }] }); }
            if (this.mainForm) { this.mainForm.render(); }
        },

        async deleteRecord(form) {
            const confirmed = await confirmDialog(
                lang === "es" ? "Confirmar eliminación" : "Confirm Deletion",
                lang === "es" ? "¿Desea eliminar este registro? Esta acción no se puede deshacer." : "Do you want to delete this record? You can't undo this action.",
                lang === "es" ? "Eliminar" : "Delete"
            );
            if (!confirmed) { return; }
            await work();
            const records = table(form.entityName);
            const index = records.findIndex(r => cleanId(r[form.meta.primaryId]) === cleanId(form.id));
            if (index >= 0) { records.splice(index, 1); persist(); }
            this.mainForm = null;
            this.list = form.entityName;
            this.listOptions = {};
            this.renderList(form.entityName);
        },

        async setState(form, state) {
            const confirmed = await showDialog({
                dataId: "SetStateDialog",
                title: state === 1 ? (lang === "es" ? "Confirmar desactivación" : "Confirm Deactivation") : (lang === "es" ? "Confirmar activación" : "Confirm Activation"),
                text: lang === "es" ? "¿Desea cambiar el estado del registro?" : "Do you want to change the status of this record?",
                buttons: [{ id: "id-ok", dataId: "ok_id", text: state === 1 ? (lang === "es" ? "Desactivar" : "Deactivate") : (lang === "es" ? "Activar" : "Activate"), result: true }, { id: "id-cancel", dataId: "cancel_id", text: lang === "es" ? "Cancelar" : "Cancel", result: false }]
            });
            if (!confirmed) { return; }
            await work();
            const record = findRecord(form.entityName, form.id);
            if (record) { record.statecode = state; persist(); }
            await this.openForm({ entityName: form.entityName, entityId: form.id }, { skipDirtyCheck: true });
        }
    };

    // ---------------------------------------------------------------- Xrm

    const noForm = () => { throw new Error("No form is open"); };

    /** Writes what the Web API gets into a record */
    const applyData = (meta, record, data) => {
        Object.entries(data).forEach(([key, value]) => {
            // "parentcustomerid_account@odata.bind": "/accounts(id)"
            const bind = /^(\w+?)_(\w+)@odata\.bind$/.exec(key);
            if (!bind) {
                if (meta.attributes[key]?.type === "lookup") { throw new Error(`An undeclared property '${key}' which only has property annotations in the payload but no property value was found in the payload.`); }
                if (typeof value === "number" && ["string", "memo"].includes(meta.attributes[key]?.type)) { throw new Error(`Cannot convert the literal '${value}' to the expected type 'Edm.String'.`); }
                record[key] = value;
                return;
            }
            const [, target, id] = /^\/(\w+)s\(([^)]+)\)$/.exec(value);
            const related = findRecord(target, id);
            if (!related) { throw new Error(`${target} with id ${id} does not exist`); }
            record[bind[1]] = [{ id: cleanId(id), name: related[metadata[target].primaryName], entityType: target }];
        });
    };

    /** Like the Web API, columns without a value are null and lookups are only an id */
    const toApi = (entity, record) => ({
        ...Object.fromEntries(Object.entries(metadata[entity].attributes).flatMap(([name, a]) => a.type === "lookup"
            ? [[`_${name}_value`, record[name]?.[0] ? cleanId(record[name][0].id) : null], ...(record[name]?.[0] ? [[`_${name}_value@OData.Community.Display.V1.FormattedValue`, record[name][0].name]] : [])]
            : [[name, null], ...(a.options && record[name] !== undefined && record[name] !== null && !Array.isArray(record[name]) ? [[`${name}@OData.Community.Display.V1.FormattedValue`, t(a.options.find(o => o.value === record[name])?.text ?? { en: "", es: "" })]] : [])])),
        ...record
    });

    const parseOptions = (options) => {
        const params = new URLSearchParams(`${options || ""}`.replace(/^\?/, ""));
        const filter = params.get("$filter");
        const top = params.get("$top");
        let predicate = () => true;
        if (filter) {
            const match = /^\s*([a-z0-9_]+)\s+eq\s+(?:'((?:[^']|'')*)'|([^\s]+))\s*$/i.exec(filter);
            if (!match) { throw new Error(`The fake Web API only supports filters like "name eq 'value'", but got: ${filter}`); }
            const lookup = /^_(\w+)_value$/.exec(match[1]);
            if (lookup) { return { predicate: record => (record[lookup[1]] || []).some(l => cleanId(l.id) === cleanId(match[3])), top: top ? parseInt(top, 10) : undefined }; }
            const expected = match[2] !== undefined ? match[2].replace(/''/g, "'") : JSON.parse(match[3]);
            predicate = (record) => record[match[1]] === expected;
        }
        return { predicate, top: top ? parseInt(top, 10) : undefined };
    };

    window.Xrm = {
        Internal: { isUci: () => true },
        get Page() {
            const form = shell.currentForm();
            if (form) { return form.xrmPage; }
            // Just like in UCI, the object exists on list pages, but has no data
            return { getAttribute: () => null, getControl: () => null, data: null, ui: { tabs: new Collection([]), getFormType: noForm, formSelector: { getCurrentItem: noForm, items: new Collection([]) } } };
        },
        Navigation: {
            openForm: (options) => toXrmPromise(shell.openForm(options || {})),
            navigateTo: (pageInput, navigationOptions) => {
                if (pageInput.pageType === "entitylist") { return toXrmPromise(shell.openList(pageInput.entityName, pageInput.viewId)); }
                if (pageInput.pageType === "entityrecord") {
                    if (navigationOptions && navigationOptions.target === 2) {
                        // Dialogs resolve once they are closed, which never happens automatically
                        return toXrmPromise(shell.openForm({ entityName: pageInput.entityName, entityId: pageInput.entityId }).then(() => new Promise(() => undefined)));
                    }
                    return toXrmPromise(shell.openForm({ entityName: pageInput.entityName, entityId: pageInput.entityId, formId: pageInput.formId }));
                }
                if (pageInput.pageType === "custom") {
                    return toXrmPromise(shell.confirmLeave(false).then(() => work()).then(() => {
                        shell.closeQuickCreate();
                        shell.mainForm = null;
                        shell.list = null;
                        const frame = el("iframe", { name: "fullscreen-app-host", style: "width: 100%; height: 400px; border: 0" });
                        frame.srcdoc = `<div data-control-name="Title1"><div>Overview</div></div>
                            <div data-control-name="TextInput1"><input type="text" aria-label="Account Name"></div>
                            <div data-control-name="Dropdown1"><div role="combobox" tabindex="0" aria-label="Region" onclick="document.getElementById('list').hidden = false">Pick one</div><div id="list" role="listbox" hidden><div role="option" onclick="document.querySelector('[role=combobox]').textContent = this.textContent; this.parentElement.hidden = true">North</div><div role="option">South</div></div></div>
                            <div data-control-name="IconButton_Accept1"><div role="button" tabindex="0" onclick="document.getElementById('result').textContent = 'Saved ' + document.querySelector('input').value">&#10003;</div></div>
                            <div data-control-name="Label1"><span id="result"></span></div>`;
                        document.getElementById("page-host").replaceChildren(frame);
                    }));
                }
                return toXrmPromise(Promise.reject(new Error(`The fake UCI does not support pageType '${pageInput.pageType}'`)));
            },
            openConfirmDialog: (strings) => toXrmPromise(confirmDialog(strings.title || "", strings.text || "", strings.confirmButtonLabel, strings.cancelButtonLabel).then(confirmed => ({ confirmed }))),
            openAlertDialog: (strings) => toXrmPromise(showDialog({ dataId: "alertdialog", title: strings.title || "", text: strings.text || "", buttons: [{ id: "okButton", text: strings.confirmButtonLabel || "OK", result: true }] }))
        },
        WebApi: {
            createRecord: (entity, data) => toXrmPromise(work().then(() => {
                const meta = metadata[entity];
                const record = { statecode: 0, createdon: new Date().toISOString(), [meta.primaryId]: guid() };
                applyData(meta, record, data);
                if (entity === "contact" && !record.fullname) { record.fullname = `${record.firstname || ""} ${record.lastname || ""}`.trim(); }
                table(entity).push(record);
                persist();
                return { entityType: entity, id: record[meta.primaryId] };
            })),
            retrieveRecord: (entity, id) => toXrmPromise(work().then(() => {
                const record = findRecord(entity, id);
                if (!record) { throw new Error(`${entity} with id ${id} does not exist`); }
                return toApi(entity, record);
            })),
            retrieveMultipleRecords: (entity, options, maxPageSize) => toXrmPromise(work().then(() => {
                const { predicate, top } = parseOptions(options);
                const limit = top || maxPageSize;
                const records = table(entity).filter(predicate);
                return { entities: (limit ? records.slice(0, limit) : records).map(r => ({ ...r })), nextLink: undefined };
            })),
            updateRecord: (entity, id, data) => toXrmPromise(work().then(() => {
                const record = findRecord(entity, id);
                if (!record) { throw new Error(`${entity} with id ${id} does not exist`); }
                applyData(metadata[entity], record, data);
                persist();
                return { entityType: entity, id: cleanId(id) };
            })),
            deleteRecord: (entity, id) => toXrmPromise(work().then(() => {
                const records = table(entity);
                const index = records.findIndex(r => cleanId(r[metadata[entity].primaryId]) === cleanId(id));
                if (index < 0) { throw Object.assign(new Error(lang === "es" ? "El registro no está disponible" : `${entity} with id ${id} does not exist`), { errorCode: 2147746327 }); }
                records.splice(index, 1);
                persist();
                return { entityType: entity, id: cleanId(id) };
            }))
        },
        Utility: {
            getGlobalContext: () => ({
                getClientUrl: () => location.origin,
                getVersion: () => "9.2.fake",
                userSettings: { languageId: lang === "es" ? 3082 : 1033, userName: "Fake User" }
            }),
            getEntityMetadata: (entity) => toXrmPromise(work(10).then(() => {
                const meta = metadata[entity];
                if (!meta) { throw new Error(`Entity '${entity}' does not exist in the fake organization`); }
                return { LogicalName: entity, PrimaryNameAttribute: meta.primaryName, PrimaryIdAttribute: meta.primaryId, DisplayName: t(meta.displayName), DisplayCollectionName: t(meta.collectionName), EntitySetName: `${entity}s` };
            })),
            getPageContext: () => ({ input: shell.mainForm ? { pageType: "entityrecord", entityName: shell.mainForm.entityName, entityId: shell.mainForm.id } : { pageType: shell.list ? "entitylist" : "dashboard", entityName: shell.list || undefined } })
        }
    };

    // The few Web API endpoints which the library calls directly are answered right here
    const realFetch = window.fetch.bind(window);

    window.fetch = (input, init) => {
        const url = new URL(typeof input === "string" ? input : input.url, location.href);

        if (!url.pathname.startsWith("/api/data/")) { return realFetch(input, init); }

        const resource = url.pathname.split("/").pop();
        const json = (body, status) => new Response(JSON.stringify(body), { status: status || 200, headers: { "Content-Type": "application/json" } });

        return work(20).then(() => {
            if (resource === "canvasapps") { return json({ value: [{ name: "demo_overview_1a2b3", displayname: "Overview" }] }); }
            if (resource === "appmodules") { return json({ value: apps }); }
            if (resource === "RetrieveProvisionedLanguages") { return json({ RetrieveProvisionedLanguages: [1033, 3082] }); }

            const labels = (label) => ({ LocalizedLabels: [{ Label: label.en, LanguageCode: 1033 }, { Label: label.es, LanguageCode: 3082 }], UserLocalizedLabel: { Label: t(label) } });
            if (resource === "savedqueries") {
                const owner = /returnedtypecode eq '(\w+)'/.exec(url.searchParams.get("$filter"))[1];
                return json({ value: (metadata[owner].views || []).map(v => ({ savedqueryid: v.id, name: t(v.name) })) });
            }
            if (resource === "userqueries") { return json({ value: [] }); }
            if (resource.startsWith("RetrieveLocLabels")) {
                const id = /savedqueries\(([^)]+)\)/.exec(url.searchParams.get("@m"))[1];
                return json({ Label: labels(Object.values(metadata).flatMap(m => m.views || []).find(v => v.id === id).name) });
            }
            const entity = /EntityDefinitions\(LogicalName='(\w+)'\)\/Attributes(?:\/Microsoft\.Dynamics\.CRM\.(\w+)AttributeMetadata)?$/.exec(decodeURIComponent(url.pathname));
            if (entity) {
                const type = { Picklist: "optionset", MultiSelectPicklist: "multiselectoptionset", Boolean: "boolean" }[entity[2]];
                const toOption = (o) => ({ Value: Number(o.value), Label: labels(o.text) });
                return json({
                    value: Object.entries(metadata[entity[1]].attributes)
                        .filter(([, a]) => !entity[2] || a.type === type)
                        .map(([LogicalName, a]) => ({
                            LogicalName,
                            AttributeType: { string: "String", memo: "Memo", optionset: "Picklist", boolean: "Boolean", lookup: "Lookup", money: "Money", datetime: "DateTime" }[a.type] || "Virtual",
                            DisplayName: labels(a.label),
                            ...(type === "boolean" ? { OptionSet: { FalseOption: toOption(a.options.find(o => !o.value)), TrueOption: toOption(a.options.find(o => o.value)) } } : {}),
                            ...(type && type !== "boolean" ? { OptionSet: { Options: a.options.map(toOption) } } : {})
                        }))
                });
            }
            if (resource === "EntityDefinitions") {
                return json({
                    value: Object.entries(metadata).map(([logicalName, meta]) => ({
                        LogicalName: logicalName,
                        DisplayName: labels(meta.displayName),
                        DisplayCollectionName: labels(meta.collectionName),
                        PrimaryNameAttribute: meta.primaryName,
                        PrimaryIdAttribute: meta.primaryId,
                        EntitySetName: `${logicalName}s`
                    }))
                });
            }
            const relationships = /EntityDefinitions\(LogicalName='(\w+)'\)\/ManyToOneRelationships$/.exec(decodeURIComponent(url.pathname));
            if (relationships) {
                const [, by, wanted] = /(ReferencingAttribute|ReferencedEntity) eq '(\w+)'/.exec(url.searchParams.get("$filter"));
                const { attributes } = metadata[relationships[1]];
                if (by === "ReferencedEntity") {
                    return json({ value: Object.keys(attributes).filter(name => attributes[name].targets?.includes(wanted)).map(name => ({ ReferencingAttribute: name, ReferencedEntity: wanted })) });
                }
                const attribute = wanted;
                return json({ value: (attributes[attribute]?.targets || []).map(target => ({ ReferencingAttribute: attribute, ReferencedEntity: target, ReferencingEntityNavigationPropertyName: `${attribute}_${target}` })) });
            }
            const link = /\/(\w+)s\(([^)]+)\)\/(\w+)\/\$ref$/.exec(decodeURIComponent(url.pathname));
            if (link && init?.method === "POST") {
                if (!link[3].endsWith("_association")) { return json({ error: { message: `Resource not found for the segment '${link[3]}'.` } }, 404); }
                (window.__fakeUciLinks ||= []).push({ from: `${link[1]}(${link[2]})`, relationship: link[3], to: JSON.parse(init.body)["@odata.id"].split("/").pop() });
                return new Response(null, { status: 204 });
            }
            if (resource === "solutions") {
                return json({ value: ["SalesDemo", "ScriptsDemo"].filter(name => url.searchParams.get("$filter").includes(`'${name}'`)).map(name => ({ solutionid: name })) });
            }
            if (resource === "msdyn_solutioncomponentsummaries") {
                return json({ value: [{ msdyn_componenttype: 1, msdyn_name: "account" }, { msdyn_componenttype: 60, msdyn_name: "Main form", msdyn_primaryentityname: "account" }, ...(url.searchParams.get("$filter").includes("ScriptsDemo") ? [{ msdyn_componenttype: 61, msdyn_name: "script.js" }] : [])] });
            }
            return json({ error: { message: `'${resource}' is not supported by the fake UCI` } }, 404);
        });
    };

    /** Handy for debugging and for resetting the data between tests */
    window.__fakeUciInternals = { metadata, apps, store, shell, reset: () => { try { window.localStorage.removeItem(STORE_KEY); } catch { /* ignore */ } } };

    // ---------------------------------------------------------------- start up

    const start = async () => {
        const appId = new URLSearchParams(location.search).get("appid");
        const app = apps.find(a => a.appmoduleid === appId) || apps[0];
        document.getElementById("app-name").textContent = app.name;
        document.getElementById("app-name").setAttribute("data-app-id", app.appmoduleid);
        // The header has a "New" button as well, it comes before the one of the form
        const newLabel = lang === "es" ? "Nuevo" : "New";
        document.getElementById("global-commands").replaceChildren(el("li", {}, [el("button", { "data-id": "quickCreateLauncher", "aria-label": `${newLabel}\n\n${lang === "es" ? "Crear un registro" : "Create a new record"}`, role: "menuitem", text: "+" })]));
        document.getElementById("page-host").replaceChildren(el("div", { class: "dashboard" }, [el("h1", { text: lang === "es" ? "Panel" : "Dashboard" }), el("p", { text: lang === "es" ? "Organización de demostración sin conexión." : "Offline demo organization." })]));
        // Loading an app takes a moment in real life as well
        setTimeout(() => { pendingWork--; }, config.latency === undefined ? 150 : config.latency);

        // The list of apps is not an app itself
        if (config.appSelection) { delete window.Xrm; delete window.UCWorkBlockTracker; }
    };

    document.addEventListener("keydown", (e) => {
        if (e.key === "Escape") { document.querySelectorAll(".flyout").forEach(flyout => { flyout.hidden = true; }); }
    });

    if (document.readyState === "loading") { document.addEventListener("DOMContentLoaded", () => void start()); }
    else { void start(); }
})();

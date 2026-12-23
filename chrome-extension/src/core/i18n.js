"use strict";

// All UI strings and language selection. Kept identical to ArenaAiLogs v1.2.0
// (en/ru/de/es/pt) plus the new keys for the Simple/Advanced widget.

export const LANGUAGE = {
  EN: "en",
  RU: "ru",
  DE: "de",
  ES: "es",
  PT: "pt"
};

export const PRIMARY_LANGUAGES = [
  { id: LANGUAGE.EN, label: "EN" },
  { id: LANGUAGE.RU, label: "RU" }
];

export const OTHER_LANGUAGES = [
  { id: LANGUAGE.DE, label: "DE" },
  { id: LANGUAGE.ES, label: "ES" },
  { id: LANGUAGE.PT, label: "PT" }
];

export const LANGUAGES = [...PRIMARY_LANGUAGES, ...OTHER_LANGUAGES];

export const I18N = {
  en: {
    "action.directFull": "Export: Full chat",
    "action.directUserOnly": "Export: User prompts",
    "action.directModelOnly": "Export: Model answers",
    "action.battleFull": "Export: Full battle thread",
    "action.battleLeftChat": "Export: Left chat only",
    "action.battleRightChat": "Export: Right chat only",
    "action.battleUserOnly": "Export: User prompts",
    "action.battleLeftOnly": "Export: Left model answers",
    "action.battleRightOnly": "Export: Right model answers",
    "action.download": "Download",
    "action.inbox": "To Inbox",
    "badge.detecting": "Mode: Detecting",
    "badge.direct": "Mode: Direct",
    "badge.battle": "Mode: Side-by-Side",
    "button.open": "Open export menu",
    "button.close": "Close export menu",
    "field.format": "Format",
    "field.naming": "Model naming",
    "hint": "Exports TXT, Markdown, or PDF directly from the page. Media attachments are represented as placeholders.",
    "lang.en": "EN",
    "lang.ru": "RU",
    "media": "[Media {index}]",
    "naming.anonymous": "Anonymous AI label",
    "naming.header": "Model name in file header",
    "naming.perMessage": "Model name per message",
    "status.creating": "Creating download...",
    "status.preparing": "Preparing export...",
    "status.saved": "Saved: {filename}",
    "status.inboxSaved": "Saved to inbox: {filename}",
    "error.chatContainer": "Chat container was not found.",
    "error.mode": "Chat mode could not be detected.",
    "error.noMessages": "No exportable chat messages were found in the current page.",
    "error.emptySelection": "Nothing matched the selected export option.",
    "error.download": "Download request failed.",
    "fallback.noText": "[No text captured]",
    "label.user": "User",
    "label.ai": "AI",
    "label.leftAI": "Left AI",
    "label.rightAI": "Right AI",
    "model.left": "Left Model",
    "model.right": "Right Model",
    "title.direct": "Arena Direct Chat",
    "title.battle": "Arena Side-by-Side Chat",
    "title.ui": "Export Chat",
    "label.variant": "option {index} of {total}",
    "badge.directUnsure": "Mode: Direct (?)",
    "badge.battleUnsure": "Mode: Side-by-Side (?)",
    "badge.hint": "reason: {reason}, confidence: {confidence}",
    "field.mode": "Chat mode",
    "mode.auto": "Auto-detect",
    "mode.direct": "Direct chat",
    "mode.battle": "Side-by-Side",
    "button.diagnostics": "Diagnostics",
    "button.diagnosticsHide": "Hide diagnostics",
    "button.diagnosticsCopy": "Copy report",
    "status.diagnosticsCopied": "Diagnostics copied to clipboard.",
    "status.modeUncertain": "Mode detection is uncertain: the page gave no clear marker. If the export looks wrong, set Chat mode manually.",
    "status.modeFallback": "mode fallback applied ({mode})",
    "error.diagnosticsCopy": "Could not copy the diagnostics report.",
    "view.simple": "Simple",
    "view.advanced": "Advanced"
  },
  ru: {
    "action.directFull": "Экспорт: весь чат",
    "action.directUserOnly": "Экспорт: запросы пользователя",
    "action.directModelOnly": "Экспорт: ответы модели",
    "action.battleFull": "Экспорт: вся ветка",
    "action.battleLeftChat": "Экспорт: левый чат",
    "action.battleRightChat": "Экспорт: правый чат",
    "action.battleUserOnly": "Экспорт: запросы пользователя",
    "action.battleLeftOnly": "Экспорт: ответы левой модели",
    "action.battleRightOnly": "Экспорт: ответы правой модели",
    "action.download": "Скачать",
    "action.inbox": "В Inbox",
    "badge.detecting": "Режим: определяется",
    "badge.direct": "Режим: Direct",
    "badge.battle": "Режим: Side-by-Side",
    "button.open": "Открыть меню экспорта",
    "button.close": "Закрыть меню экспорта",
    "field.format": "Формат",
    "field.naming": "Подпись модели",
    "hint": "Экспортирует TXT, Markdown или PDF прямо со страницы. Медиафайлы заменяются плейсхолдерами.",
    "lang.en": "EN",
    "lang.ru": "RU",
    "media": "[Медиа {index}]",
    "naming.anonymous": "Обезличенная подпись AI",
    "naming.header": "Имя модели в заголовке файла",
    "naming.perMessage": "Имя модели у каждого сообщения",
    "status.creating": "Создаю скачивание...",
    "status.preparing": "Готовлю экспорт...",
    "status.saved": "Сохранено: {filename}",
    "status.inboxSaved": "Сохранено в inbox: {filename}",
    "error.chatContainer": "Контейнер чата не найден.",
    "error.mode": "Не удалось определить режим чата.",
    "error.noMessages": "На текущей странице не найдены сообщения для экспорта.",
    "error.emptySelection": "Выбранная опция экспорта не содержит сообщений.",
    "error.download": "Не удалось запустить скачивание.",
    "fallback.noText": "[Текст не найден]",
    "label.user": "User",
    "label.ai": "AI",
    "label.leftAI": "Left AI",
    "label.rightAI": "Right AI",
    "model.left": "Левая модель",
    "model.right": "Правая модель",
    "title.direct": "Arena Direct Chat",
    "title.battle": "Arena Side-by-Side Chat",
    "title.ui": "Экспорт чата",
    "label.variant": "вариант {index} из {total}",
    "badge.directUnsure": "Режим: Direct (?)",
    "badge.battleUnsure": "Режим: Side-by-Side (?)",
    "badge.hint": "причина: {reason}, уверенность: {confidence}",
    "field.mode": "Режим чата",
    "mode.auto": "Определять автоматически",
    "mode.direct": "Direct чат",
    "mode.battle": "Side-by-Side",
    "button.diagnostics": "Диагностика",
    "button.diagnosticsHide": "Скрыть диагностику",
    "button.diagnosticsCopy": "Копировать отчёт",
    "status.diagnosticsCopied": "Отчёт диагностики скопирован.",
    "status.modeUncertain": "Режим определён неуверенно: на странице нет явного маркера. Если экспорт выглядит неправильно, выберите режим чата вручную.",
    "status.modeFallback": "применён запасной разбор ({mode})",
    "error.diagnosticsCopy": "Не удалось скопировать отчёт диагностики.",
    "view.simple": "Простой",
    "view.advanced": "Расширенный"
  }
};

Object.assign(I18N.en, {
  "action.battleLeftOnly": "Export: Left answers",
  "action.battleRightOnly": "Export: Right answers",
  "field.customSeparator": "Custom separator",
  "field.naming": "Assistant labels",
  "field.saveAs": "Ask where to save",
  "field.separator": "Message separator",
  "field.useSeparator": "Add spacing",
  "language.other": "Other",
  "hint": "Exports TXT, Markdown, PDF, or HTML directly from the page. HTML keeps Side-by-Side layout and selectable text.",
  "naming.generic": "Generic: AI",
  "naming.header": "Real names in file header",
  "naming.numbered": "Message numbers: #1, #2",
  "naming.perMessage": "Real name per message",
  "naming.side": "Side labels: Left model / Right model",
  "separator.blank": "Blank line",
  "separator.custom": "Custom",
  "separator.line": "Normal spacing",
  "separator.wide": "Large spacing",
  "label.left": "Left model",
  "label.one": "1",
  "label.right": "Right model",
  "label.two": "2"
});

Object.assign(I18N.ru, {
  "action.battleLeftOnly": "Экспорт: левые ответы",
  "action.battleRightOnly": "Экспорт: правые ответы",
  "field.customSeparator": "Свой разделитель",
  "field.naming": "Подписи ответов",
  "field.saveAs": "Спрашивать папку сохранения",
  "field.separator": "Разделитель сообщений",
  "field.useSeparator": "Добавлять отступы",
  "language.other": "Other",
  "hint": "Экспортирует TXT, Markdown, PDF или HTML прямо со страницы. HTML сохраняет Side-by-Side разметку и копируемый текст.",
  "media": "[Медиа {index}]",
  "naming.generic": "Обезличенно: AI",
  "naming.header": "Реальные имена в заголовке",
  "naming.numbered": "Номера сообщений: #1, #2",
  "naming.perMessage": "Реальное имя у каждого ответа",
  "naming.side": "Стороны: Left model / Right model",
  "separator.blank": "Пустая строка",
  "separator.custom": "Свой",
  "separator.line": "Обычный отступ",
  "separator.wide": "Большой отступ",
  "label.left": "Left model",
  "label.one": "1",
  "label.right": "Right model",
  "label.two": "2",
  "model.left": "Левая модель",
  "model.right": "Правая модель",
  "title.ui": "Экспорт чата"
});

I18N.de = {
  ...I18N.en,
  "action.directFull": "Export: ganzer Chat",
  "action.directUserOnly": "Export: Nutzeranfragen",
  "action.directModelOnly": "Export: Modellantworten",
  "action.battleFull": "Export: kompletter Vergleich",
  "action.battleLeftChat": "Export: linker Chat",
  "action.battleRightChat": "Export: rechter Chat",
  "action.battleUserOnly": "Export: Nutzeranfragen",
  "action.battleLeftOnly": "Export: linke Antworten",
  "action.battleRightOnly": "Export: rechte Antworten",
  "action.download": "Herunterladen",
  "action.inbox": "Ins Inbox",
  "badge.detecting": "Modus: Erkennung",
  "badge.direct": "Modus: Direct",
  "badge.battle": "Modus: Side-by-Side",
  "button.open": "Exportmenu offnen",
  "button.close": "Exportmenu schliessen",
  "field.customSeparator": "Eigener Abstand",
  "field.format": "Format",
  "field.naming": "Beschriftung",
  "field.saveAs": "Speicherort abfragen",
  "field.separator": "Abstand zwischen Nachrichten",
  "field.useSeparator": "Abstand einfugen",
  "language.other": "Other",
  "hint": "Exportiert TXT, Markdown, PDF oder HTML direkt von der Seite. HTML behalt das Side-by-Side-Layout.",
  "media": "[Medium {index}]",
  "naming.generic": "Neutral: AI",
  "naming.header": "Echte Namen im Dateikopf",
  "naming.numbered": "Nachrichtennummern: #1, #2",
  "naming.perMessage": "Echter Name pro Nachricht",
  "naming.side": "Seiten: Left model / Right model",
  "separator.blank": "Leerzeile",
  "separator.custom": "Eigener",
  "separator.line": "Normaler Abstand",
  "separator.wide": "Grosser Abstand",
  "status.creating": "Download wird erstellt...",
  "status.preparing": "Export wird vorbereitet...",
  "status.saved": "Gespeichert: {filename}",
  "status.inboxSaved": "Ins Inbox gespeichert: {filename}",
  "error.chatContainer": "Chat-Container wurde nicht gefunden.",
  "error.mode": "Chat-Modus konnte nicht erkannt werden.",
  "error.noMessages": "Keine exportierbaren Nachrichten gefunden.",
  "error.emptySelection": "Diese Exportoption enthalt keine Nachrichten.",
  "error.download": "Download konnte nicht gestartet werden.",
  "fallback.noText": "[Kein Text gefunden]",
  "title.ui": "Chat exportieren",
  "label.variant": "Variante {index} von {total}",
  "badge.directUnsure": "Modus: Direct (?)",
  "badge.battleUnsure": "Modus: Side-by-Side (?)",
  "badge.hint": "Grund: {reason}, Sicherheit: {confidence}",
  "field.mode": "Chat-Modus",
  "mode.auto": "Automatisch erkennen",
  "mode.direct": "Direct-Chat",
  "mode.battle": "Side-by-Side",
  "button.diagnostics": "Diagnose",
  "button.diagnosticsHide": "Diagnose ausblenden",
  "button.diagnosticsCopy": "Bericht kopieren",
  "status.diagnosticsCopied": "Diagnosebericht kopiert.",
  "status.modeUncertain": "Der Modus ist unsicher erkannt. Falls der Export falsch aussieht, Chat-Modus manuell wahlen.",
  "status.modeFallback": "Ersatz-Parsing aktiv ({mode})",
  "error.diagnosticsCopy": "Diagnosebericht konnte nicht kopiert werden.",
  "view.simple": "Einfach",
  "view.advanced": "Erweitert"
};

I18N.es = {
  ...I18N.en,
  "action.directFull": "Exportar: chat completo",
  "action.directUserOnly": "Exportar: prompts del usuario",
  "action.directModelOnly": "Exportar: respuestas del modelo",
  "action.battleFull": "Exportar: comparacion completa",
  "action.battleLeftChat": "Exportar: chat izquierdo",
  "action.battleRightChat": "Exportar: chat derecho",
  "action.battleUserOnly": "Exportar: prompts del usuario",
  "action.battleLeftOnly": "Exportar: respuestas izquierdas",
  "action.battleRightOnly": "Exportar: respuestas derechas",
  "action.download": "Descargar",
  "action.inbox": "A Inbox",
  "badge.detecting": "Modo: detectando",
  "badge.direct": "Modo: Direct",
  "badge.battle": "Modo: Side-by-Side",
  "button.open": "Abrir menu de exportacion",
  "button.close": "Cerrar menu de exportacion",
  "field.customSeparator": "Separador personalizado",
  "field.format": "Formato",
  "field.naming": "Etiquetas",
  "field.saveAs": "Preguntar donde guardar",
  "field.separator": "Espacio entre mensajes",
  "field.useSeparator": "Agregar espacio",
  "language.other": "Other",
  "hint": "Exporta TXT, Markdown, PDF o HTML directamente desde la pagina. HTML conserva el diseno Side-by-Side.",
  "media": "[Medio {index}]",
  "naming.generic": "Generico: AI",
  "naming.header": "Nombres reales en el encabezado",
  "naming.numbered": "Numeros de mensaje: #1, #2",
  "naming.perMessage": "Nombre real por mensaje",
  "naming.side": "Lados: Left model / Right model",
  "separator.blank": "Linea vacia",
  "separator.custom": "Personalizado",
  "separator.line": "Espacio normal",
  "separator.wide": "Espacio grande",
  "status.creating": "Creando descarga...",
  "status.preparing": "Preparando exportacion...",
  "status.saved": "Guardado: {filename}",
  "status.inboxSaved": "Guardado en inbox: {filename}",
  "error.chatContainer": "No se encontro el contenedor del chat.",
  "error.mode": "No se pudo detectar el modo del chat.",
  "error.noMessages": "No se encontraron mensajes exportables.",
  "error.emptySelection": "La opcion elegida no contiene mensajes.",
  "error.download": "No se pudo iniciar la descarga.",
  "fallback.noText": "[Texto no encontrado]",
  "title.ui": "Exportar chat",
  "label.variant": "opcion {index} de {total}",
  "badge.directUnsure": "Modo: Direct (?)",
  "badge.battleUnsure": "Modo: Side-by-Side (?)",
  "badge.hint": "motivo: {reason}, confianza: {confidence}",
  "field.mode": "Modo del chat",
  "mode.auto": "Detectar automaticamente",
  "mode.direct": "Chat directo",
  "mode.battle": "Side-by-Side",
  "button.diagnostics": "Diagnostico",
  "button.diagnosticsHide": "Ocultar diagnostico",
  "button.diagnosticsCopy": "Copiar informe",
  "status.diagnosticsCopied": "Informe copiado.",
  "status.modeUncertain": "El modo se detecto con poca confianza. Si la exportacion no es correcta, elige el modo manualmente.",
  "status.modeFallback": "analisis alternativo aplicado ({mode})",
  "error.diagnosticsCopy": "No se pudo copiar el informe.",
  "view.simple": "Simple",
  "view.advanced": "Avanzado"
};

I18N.pt = {
  ...I18N.en,
  "action.directFull": "Exportar: chat completo",
  "action.directUserOnly": "Exportar: prompts do usuario",
  "action.directModelOnly": "Exportar: respostas do modelo",
  "action.battleFull": "Exportar: comparacao completa",
  "action.battleLeftChat": "Exportar: chat esquerdo",
  "action.battleRightChat": "Exportar: chat direito",
  "action.battleUserOnly": "Exportar: prompts do usuario",
  "action.battleLeftOnly": "Exportar: respostas esquerdas",
  "action.battleRightOnly": "Exportar: respostas direitas",
  "action.download": "Baixar",
  "action.inbox": "Para Inbox",
  "badge.detecting": "Modo: detectando",
  "badge.direct": "Modo: Direct",
  "badge.battle": "Modo: Side-by-Side",
  "button.open": "Abrir menu de exportacao",
  "button.close": "Fechar menu de exportacao",
  "field.customSeparator": "Separador personalizado",
  "field.format": "Formato",
  "field.naming": "Rotulos",
  "field.saveAs": "Perguntar onde salvar",
  "field.separator": "Espaco entre mensagens",
  "field.useSeparator": "Adicionar espaco",
  "language.other": "Other",
  "hint": "Exporta TXT, Markdown, PDF ou HTML diretamente da pagina. HTML preserva o layout Side-by-Side.",
  "media": "[Midia {index}]",
  "naming.generic": "Generico: AI",
  "naming.header": "Nomes reais no cabecalho",
  "naming.numbered": "Numeros de mensagem: #1, #2",
  "naming.perMessage": "Nome real por mensagem",
  "naming.side": "Lados: Left model / Right model",
  "separator.blank": "Linha vazia",
  "separator.custom": "Personalizado",
  "separator.line": "Espaco normal",
  "separator.wide": "Espaco grande",
  "status.creating": "Criando download...",
  "status.preparing": "Preparando exportacao...",
  "status.saved": "Salvo: {filename}",
  "status.inboxSaved": "Salvo no inbox: {filename}",
  "error.chatContainer": "Container do chat nao encontrado.",
  "error.mode": "Nao foi possivel detectar o modo do chat.",
  "error.noMessages": "Nenhuma mensagem exportavel encontrada.",
  "error.emptySelection": "A opcao escolhida nao contem mensagens.",
  "error.download": "Nao foi possivel iniciar o download.",
  "fallback.noText": "[Texto nao encontrado]",
  "title.ui": "Exportar chat",
  "label.variant": "opcao {index} de {total}",
  "badge.directUnsure": "Modo: Direct (?)",
  "badge.battleUnsure": "Modo: Side-by-Side (?)",
  "badge.hint": "motivo: {reason}, confianca: {confidence}",
  "field.mode": "Modo do chat",
  "mode.auto": "Detectar automaticamente",
  "mode.direct": "Chat direto",
  "mode.battle": "Side-by-Side",
  "button.diagnostics": "Diagnostico",
  "button.diagnosticsHide": "Ocultar diagnostico",
  "button.diagnosticsCopy": "Copiar relatorio",
  "status.diagnosticsCopied": "Relatorio copiado.",
  "status.modeUncertain": "O modo foi detectado com pouca confianca. Se a exportacao estiver errada, escolha o modo manualmente.",
  "status.modeFallback": "analise alternativa aplicada ({mode})",
  "error.diagnosticsCopy": "Nao foi possivel copiar o relatorio.",
  "view.simple": "Simples",
  "view.advanced": "Avancado"
};

export function detectInitialLanguage() {
  const browserLanguage = (globalThis.navigator?.language || "").toLowerCase();
  if (browserLanguage.startsWith("ru")) {
    return LANGUAGE.RU;
  }
  if (browserLanguage.startsWith("de")) {
    return LANGUAGE.DE;
  }
  if (browserLanguage.startsWith("es")) {
    return LANGUAGE.ES;
  }
  if (browserLanguage.startsWith("pt")) {
    return LANGUAGE.PT;
  }

  return LANGUAGE.EN;
}

let currentLanguage = detectInitialLanguage();

export function getLanguage() {
  return currentLanguage;
}

/** Switch UI language. Returns false when the language is unknown. */
export function setLanguage(language) {
  if (!I18N[language] || currentLanguage === language) {
    return false;
  }

  currentLanguage = language;
  return true;
}

export function t(key, replacements) {
  const dictionary = I18N[currentLanguage] || I18N.en;
  let value = dictionary[key] || I18N.en[key] || key;

  Object.entries(replacements || {}).forEach(([name, replacement]) => {
    value = value.replace(new RegExp(`\\{${name}\\}`, "g"), String(replacement));
  });

  return value;
}

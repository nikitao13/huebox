/*
 * The color theme for VS Code and the editors built from it, worked out from a palette. The color ids are
 * the ones in https://code.visualstudio.com/api/references/theme-color.
 *
 * Canvas is for the editor and terminal, surface for the bars around them and raised for popups. The accent
 * marks focus and the few things to notice, and never fills a large area. Highlights that lie over text
 * are translucent, so the text stays readable.
 */
import { contrast, mix } from './color.mjs';

const WHITE = '#FFFFFF';
const BLACK = '#000000';

/** What names the extension; lib/vscode.mjs installs it under these. */
export const EXTENSION = { publisher: 'nokeeffe', name: 'huebox-theme', version: '1.0.0' };
export const THEME_PATH = 'themes/huebox-color-theme.json';

export const EXTENSION_PACKAGE = {
  name: EXTENSION.name,
  displayName: 'huebox',
  description: 'Colors the editor and its terminal with the theme huebox applied.',
  version: EXTENSION.version,
  publisher: EXTENSION.publisher,
  license: 'MIT',
  engines: { vscode: '^1.70.0' },
  categories: ['Themes'],
  contributes: {
    // _watch: open windows pick up the theme file when it is rewritten, without a restart.
    themes: [{ id: 'huebox', label: 'huebox', uiTheme: 'vs-dark', path: `./${THEME_PATH}`, _watch: true }],
  },
  // Without installedTimestamp, an open VS Code replaces the entry in extensions.json and drops `pinned`.
  __metadata: { installedTimestamp: 1, pinned: true, isMachineScoped: true },
};

const alpha = (color, opacity) => `${color}${opacity}`;

/** The text that goes on a solid fill: whichever of these reaches 4.5:1. */
const onFill = (fill, canvas) => [canvas, WHITE, BLACK].find((color) => contrast(color, fill) >= 4.5);

/** A pointed-at fill, a shade toward the page as long as its label stays readable. */
function hoverFill(fill, on, canvas) {
  const darker = mix(fill, canvas, 0.12);
  return contrast(on, darker) >= 4.5 ? darker : mix(fill, WHITE, 0.1);
}

const terminalName = (name) => {
  const plain = name.replace('Purple', 'Magenta').replace('purple', 'magenta');
  return `terminal.ansi${plain[0].toUpperCase()}${plain.slice(1)}`;
};

function baseColors({ core: c, ui: u }) {
  const onAccent = onFill(c.accent, c.canvas);
  return {
    foreground: c.text,
    disabledForeground: c.textMuted,
    focusBorder: c.accent,
    descriptionForeground: c.textSecondary,
    errorForeground: u.error,
    'icon.foreground': c.textSecondary,
    'selection.background': alpha(c.accent, '55'),
    'widget.border': c.border,
    'widget.shadow': alpha(BLACK, '66'),
    'sash.hoverBorder': c.accent,
    'textLink.foreground': u.link,
    'textLink.activeForeground': u.link,
    'textPreformat.foreground': c.text,
    'textPreformat.background': c.card,
    'textBlockQuote.background': c.surface,
    'textBlockQuote.border': c.border,
    'textCodeBlock.background': c.surface,
    'textSeparator.foreground': c.border,

    'button.background': c.accent,
    'button.foreground': onAccent,
    'button.hoverBackground': hoverFill(c.accent, onAccent, c.canvas),
    'button.separator': alpha(onAccent, '55'),
    'button.secondaryBackground': c.raised,
    'button.secondaryForeground': c.text,
    'button.secondaryHoverBackground': c.hover,

    'input.background': c.card,
    'input.foreground': c.text,
    'input.border': c.border,
    'input.placeholderForeground': c.textMuted,
    'inputOption.activeBackground': alpha(c.accent, '40'),
    'inputOption.activeBorder': c.accent,
    'inputOption.activeForeground': c.text,
    'inputValidation.errorBackground': c.card,
    'inputValidation.errorBorder': u.error,
    'inputValidation.warningBackground': c.card,
    'inputValidation.warningBorder': u.warning,
    'inputValidation.infoBackground': c.card,
    'inputValidation.infoBorder': u.info,
    'dropdown.background': c.card,
    'dropdown.listBackground': c.raised,
    'dropdown.foreground': c.text,
    'dropdown.border': c.border,
    'checkbox.background': c.card,
    'checkbox.foreground': c.text,
    'checkbox.border': c.border,
    'checkbox.selectBackground': c.raised,
    'radio.activeBackground': alpha(c.accent, '40'),
    'radio.activeForeground': c.text,
    'radio.activeBorder': c.accent,

    'badge.background': c.accent,
    'badge.foreground': onAccent,
    'progressBar.background': c.accent,
    'scrollbar.shadow': alpha(BLACK, '66'),
    'scrollbarSlider.background': alpha(c.textMuted, '40'),
    'scrollbarSlider.hoverBackground': alpha(c.textMuted, '66'),
    'scrollbarSlider.activeBackground': alpha(c.textMuted, '80'),
  };
}

function workbenchColors({ core: c, ui: u, shades: x }) {
  const onAccent = onFill(c.accent, c.canvas);
  const bar = c.surface;
  return {
    'list.activeSelectionBackground': c.raised,
    'list.activeSelectionForeground': c.text,
    'list.activeSelectionIconForeground': c.text,
    'list.inactiveSelectionBackground': c.card,
    'list.inactiveSelectionForeground': c.text,
    'list.focusBackground': c.raised,
    'list.focusForeground': c.text,
    'list.focusOutline': c.accent,
    'list.hoverBackground': c.hover,
    'list.hoverForeground': c.text,
    'list.dropBackground': alpha(c.accent, '33'),
    'list.highlightForeground': c.accent,
    'list.errorForeground': u.error,
    'list.warningForeground': u.warning,
    'listFilterWidget.background': c.raised,
    'listFilterWidget.outline': c.accent,
    'tree.indentGuidesStroke': c.border,

    'activityBar.background': bar,
    'activityBar.foreground': c.text,
    'activityBar.inactiveForeground': c.textMuted,
    'activityBar.border': c.border,
    'activityBar.activeBorder': c.accent,
    'activityBarBadge.background': c.accent,
    'activityBarBadge.foreground': onAccent,
    'activityBarTop.background': bar,
    'activityBarTop.foreground': c.text,
    'activityBarTop.inactiveForeground': c.textMuted,
    'activityBarTop.activeBorder': c.accent,

    'sideBar.background': bar,
    'sideBar.foreground': c.text,
    'sideBar.border': c.border,
    'sideBarTitle.foreground': c.textSecondary,
    'sideBarSectionHeader.background': bar,
    'sideBarSectionHeader.foreground': c.textSecondary,
    'sideBarSectionHeader.border': c.border,

    'editorGroup.border': c.border,
    'editorGroup.dropBackground': alpha(c.accent, '22'),
    'editorGroupHeader.tabsBackground': bar,
    'editorGroupHeader.tabsBorder': c.border,
    'editorGroupHeader.noTabsBackground': c.canvas,
    'tab.activeBackground': c.canvas,
    'tab.activeForeground': c.text,
    'tab.activeBorderTop': c.accent,
    'tab.inactiveBackground': bar,
    'tab.inactiveForeground': c.textSecondary,
    'tab.hoverBackground': c.hover,
    'tab.border': c.border,
    'tab.unfocusedActiveForeground': c.textSecondary,
    'tab.unfocusedInactiveForeground': c.textMuted,
    'tab.unfocusedActiveBorderTop': c.border,
    'breadcrumb.background': c.canvas,
    'breadcrumb.foreground': c.textSecondary,
    'breadcrumb.focusForeground': c.text,
    'breadcrumb.activeSelectionForeground': c.text,
    'breadcrumbPicker.background': c.raised,

    'titleBar.activeBackground': bar,
    'titleBar.activeForeground': c.text,
    'titleBar.inactiveBackground': bar,
    'titleBar.inactiveForeground': c.textMuted,
    'titleBar.border': c.border,
    'menubar.selectionBackground': c.hover,
    'menubar.selectionForeground': c.text,
    'menu.background': c.raised,
    'menu.foreground': c.text,
    'menu.selectionBackground': c.hover,
    'menu.selectionForeground': c.text,
    'menu.separatorBackground': c.border,
    'menu.border': c.border,
    'commandCenter.background': c.card,
    'commandCenter.foreground': c.textSecondary,
    'commandCenter.activeBackground': c.hover,
    'commandCenter.activeForeground': c.text,
    'commandCenter.border': c.border,

    'statusBar.background': bar,
    'statusBar.foreground': c.textSecondary,
    'statusBar.border': c.border,
    'statusBar.noFolderBackground': bar,
    'statusBar.noFolderForeground': c.textSecondary,
    'statusBar.debuggingBackground': bar,
    'statusBar.debuggingForeground': c.text,
    'statusBar.debuggingBorder': u.warning,
    'statusBar.focusBorder': c.accent,
    'statusBarItem.hoverBackground': c.hover,
    'statusBarItem.activeBackground': c.raised,
    'statusBarItem.prominentBackground': c.card,
    'statusBarItem.prominentForeground': c.text,
    'statusBarItem.remoteBackground': c.raised,
    'statusBarItem.remoteForeground': c.text,
    'statusBarItem.errorBackground': u.error,
    'statusBarItem.errorForeground': onFill(u.error, c.canvas),
    'statusBarItem.warningBackground': u.warning,
    'statusBarItem.warningForeground': onFill(u.warning, c.canvas),

    'panel.background': c.canvas,
    'panel.border': c.border,
    'panelTitle.activeForeground': c.text,
    'panelTitle.activeBorder': c.accent,
    'panelTitle.inactiveForeground': c.textSecondary,
    'panelSectionHeader.background': bar,
    'panelSectionHeader.border': c.border,
    'panelInput.border': c.border,

    'notifications.background': c.raised,
    'notifications.foreground': c.text,
    'notifications.border': c.border,
    'notificationCenterHeader.background': c.raised,
    'notificationCenterHeader.foreground': c.text,
    'notificationCenter.border': c.border,
    'notificationToast.border': c.border,
    'notificationLink.foreground': u.link,
    'notificationsErrorIcon.foreground': u.error,
    'notificationsWarningIcon.foreground': u.warning,
    'notificationsInfoIcon.foreground': u.info,

    'quickInput.background': c.raised,
    'quickInput.foreground': c.text,
    'quickInputTitle.background': c.raised,
    'quickInputList.focusBackground': c.hover,
    'quickInputList.focusForeground': c.text,
    'quickInputList.focusIconForeground': c.text,
    'pickerGroup.foreground': c.textSecondary,
    'pickerGroup.border': c.border,

    'settings.headerForeground': c.text,
    'settings.modifiedItemIndicator': c.accent,
    'settings.rowHoverBackground': c.hover,
    'settings.focusedRowBackground': c.hover,
    'settings.dropdownBackground': c.card,
    'settings.dropdownBorder': c.border,
    'settings.checkboxBackground': c.card,
    'settings.checkboxBorder': c.border,
    'settings.textInputBackground': c.card,
    'settings.textInputBorder': c.border,
    'settings.numberInputBackground': c.card,
    'settings.numberInputBorder': c.border,
    'keybindingLabel.background': c.card,
    'keybindingLabel.foreground': c.text,
    'keybindingLabel.border': c.border,
    'keybindingLabel.bottomBorder': c.border,
    'keybindingTable.headerBackground': c.surface,

    'peekView.border': c.accent,
    'peekViewTitle.background': c.raised,
    'peekViewTitleLabel.foreground': c.text,
    'peekViewTitleDescription.foreground': c.textSecondary,
    'peekViewEditor.background': c.surface,
    'peekViewEditor.matchHighlightBackground': alpha(u.warning, '40'),
    'peekViewResult.background': c.surface,
    'peekViewResult.fileForeground': c.text,
    'peekViewResult.lineForeground': c.textSecondary,
    'peekViewResult.selectionBackground': c.raised,
    'peekViewResult.selectionForeground': c.text,
    'peekViewResult.matchHighlightBackground': alpha(u.warning, '40'),

    'minimap.findMatchHighlight': alpha(u.warning, 'AA'),
    'minimap.selectionHighlight': alpha(c.accent, 'AA'),
    'minimap.errorHighlight': u.error,
    'minimap.warningHighlight': u.warning,
    'minimapSlider.background': alpha(c.textMuted, '26'),
    'minimapSlider.hoverBackground': alpha(c.textMuted, '40'),
    'minimapSlider.activeBackground': alpha(c.textMuted, '55'),
    'minimapGutter.addedBackground': u.success,
    'minimapGutter.modifiedBackground': u.info,
    'minimapGutter.deletedBackground': u.error,

    'gitDecoration.addedResourceForeground': u.success,
    'gitDecoration.modifiedResourceForeground': u.warning,
    'gitDecoration.deletedResourceForeground': u.error,
    'gitDecoration.renamedResourceForeground': u.success,
    'gitDecoration.untrackedResourceForeground': u.success,
    'gitDecoration.ignoredResourceForeground': c.textMuted,
    'gitDecoration.conflictingResourceForeground': x.purple300,
    'gitDecoration.stageModifiedResourceForeground': u.warning,
    'gitDecoration.stageDeletedResourceForeground': u.error,
    'gitDecoration.submoduleResourceForeground': u.info,

    'debugToolBar.background': c.raised,
    'debugToolBar.border': c.border,
    'banner.background': c.raised,
    'banner.foreground': c.text,
    'banner.iconForeground': u.info,

    'chat.requestBackground': c.surface,
    'chat.requestBorder': c.border,
    'chat.slashCommandBackground': c.raised,
    'chat.slashCommandForeground': c.text,
    'chat.avatarBackground': c.raised,
    'chat.avatarForeground': c.text,
    'inlineChat.background': c.raised,
    'inlineChat.foreground': c.text,
    'inlineChat.border': c.border,
    'inlineChatInput.background': c.card,
    'inlineChatInput.border': c.border,
    'inlineChatInput.focusBorder': c.accent,
    'inlineChatDiff.inserted': alpha(u.success, '26'),
    'inlineChatDiff.removed': alpha(u.error, '26'),

    'merge.currentHeaderBackground': alpha(u.success, '55'),
    'merge.currentContentBackground': alpha(u.success, '22'),
    'merge.incomingHeaderBackground': alpha(u.info, '55'),
    'merge.incomingContentBackground': alpha(u.info, '22'),
    'merge.commonHeaderBackground': alpha(c.textMuted, '55'),
    'merge.commonContentBackground': alpha(c.textMuted, '22'),
    'editorOverviewRuler.currentContentForeground': u.success,
    'editorOverviewRuler.incomingContentForeground': u.info,
  };
}

function editorColors({ core: c, ui: u, syntax: s, diff: d, shades: x }) {
  const brackets = [u.warning, x.purple300, x.cyan300, u.info, u.success, c.accent];
  return {
    'editor.background': c.canvas,
    'editor.foreground': c.text,
    'editorLineNumber.foreground': c.lineNumber,
    'editorLineNumber.activeForeground': c.text,
    'editorCursor.foreground': c.accent,
    'editorCursor.background': c.canvas,
    'editor.selectionBackground': alpha(c.accent, '40'),
    'editor.inactiveSelectionBackground': alpha(c.accent, '26'),
    'editor.selectionHighlightBackground': alpha(c.accent, '26'),
    'editor.wordHighlightBackground': alpha(u.info, '26'),
    'editor.wordHighlightStrongBackground': alpha(u.info, '40'),
    'editor.findMatchBackground': alpha(u.warning, '55'),
    'editor.findMatchBorder': u.warning,
    'editor.findMatchHighlightBackground': alpha(u.warning, '2E'),
    'editor.findRangeHighlightBackground': alpha(c.textMuted, '22'),
    'editor.hoverHighlightBackground': alpha(u.info, '22'),
    'editor.rangeHighlightBackground': alpha(c.textMuted, '1A'),
    'editor.lineHighlightBackground': alpha(c.text, '0A'),
    'editorLink.activeForeground': u.link,
    'editorWhitespace.foreground': alpha(c.textMuted, '55'),
    'editorIndentGuide.background1': c.border,
    'editorIndentGuide.activeBackground1': c.textMuted,
    'editorRuler.foreground': c.border,
    'editorCodeLens.foreground': c.textMuted,
    'editorInlayHint.foreground': c.textSecondary,
    'editorInlayHint.background': c.card,
    'editorBracketMatch.background': alpha(c.accent, '26'),
    'editorBracketMatch.border': c.accent,
    ...Object.fromEntries(brackets.map((color, i) => [`editorBracketHighlight.foreground${i + 1}`, color])),
    'editorBracketHighlight.unexpectedBracket.foreground': u.error,
    'editorStickyScroll.background': c.canvas,
    'editorStickyScroll.border': c.border,
    'editorStickyScrollHover.background': c.hover,
    'editorGutter.background': c.canvas,
    'editorGutter.addedBackground': u.success,
    'editorGutter.modifiedBackground': u.info,
    'editorGutter.deletedBackground': u.error,
    'editorOverviewRuler.border': c.border,
    'editorOverviewRuler.errorForeground': u.error,
    'editorOverviewRuler.warningForeground': u.warning,
    'editorOverviewRuler.infoForeground': u.info,
    'editorError.foreground': u.error,
    'editorWarning.foreground': u.warning,
    'editorInfo.foreground': u.info,
    'editorWidget.background': c.raised,
    'editorWidget.foreground': c.text,
    'editorWidget.border': c.border,
    'editorHoverWidget.background': c.raised,
    'editorHoverWidget.foreground': c.text,
    'editorHoverWidget.border': c.border,
    'editorHoverWidget.statusBarBackground': c.card,
    'editorSuggestWidget.background': c.raised,
    'editorSuggestWidget.border': c.border,
    'editorSuggestWidget.foreground': c.text,
    'editorSuggestWidget.selectedBackground': c.hover,
    'editorSuggestWidget.selectedForeground': c.text,
    'editorSuggestWidget.highlightForeground': c.accent,
    'editorSuggestWidget.focusHighlightForeground': c.accent,
    'editorGhostText.foreground': s.comment,

    'diffEditor.insertedTextBackground': alpha(d.added, '33'),
    'diffEditor.removedTextBackground': alpha(d.removed, '33'),
    'diffEditor.insertedLineBackground': alpha(d.added, '1F'),
    'diffEditor.removedLineBackground': alpha(d.removed, '1F'),
    'diffEditorGutter.insertedLineBackground': alpha(d.added, '26'),
    'diffEditorGutter.removedLineBackground': alpha(d.removed, '26'),
    'diffEditorOverview.insertedForeground': alpha(d.added, '99'),
    'diffEditorOverview.removedForeground': alpha(d.removed, '99'),
    'diffEditor.diagonalFill': alpha(c.textMuted, '33'),
    'diffEditor.unchangedRegionBackground': c.surface,
    'diffEditor.unchangedRegionForeground': c.textSecondary,
    'diffEditor.unchangedCodeBackground': alpha(c.textMuted, '14'),
  };
}

// The terminal shows the same colors as in the other terminals huebox themes.
function terminalTheme({ core: c }, { background, foreground, cursor, selection, ansi }) {
  return {
    'terminal.background': background,
    'terminal.foreground': foreground,
    'terminalCursor.foreground': cursor,
    'terminalCursor.background': background,
    'terminal.selectionBackground': selection,
    'terminal.border': c.border,
    'terminal.tab.activeBorder': c.accent,
    ...Object.fromEntries(Object.entries(ansi).map(([name, color]) => [terminalName(name), color])),
  };
}

const rule = (scope, foreground, fontStyle) => ({
  scope,
  settings: { ...(foreground && { foreground }), ...(fontStyle && { fontStyle }) },
});

// Where two rules match the same scope, the more specific one wins.
function tokenColors({ core: c, ui: u, syntax: s, diff: d }) {
  return [
    rule(['comment', 'punctuation.definition.comment'], s.comment),
    rule(['string', 'punctuation.definition.string'], s.string),
    rule(['keyword', 'storage', 'storage.type', 'storage.modifier'], s.keyword),
    rule(['keyword.operator'], s.operator),
    rule(['constant', 'constant.numeric', 'constant.language', 'support.constant'], s.number),
    rule(['constant.character.escape', 'string.regexp', 'constant.regexp'], s.regex),
    rule(['support.type', 'support.class', 'entity.name.type', 'entity.name.class', 'entity.name.namespace'], s.type),
    rule(['entity.name.function', 'support.function', 'meta.function-call'], s.function),
    rule(['variable', 'variable.parameter', 'variable.other', 'support.variable'], s.variable),
    rule(['punctuation', 'meta.brace'], s.punctuation),
    rule(['entity.name.tag', 'meta.tag'], s.tag),
    rule(['punctuation.definition.tag'], s.punctuation),
    rule(['entity.other.attribute-name'], s.attrName),
    rule(['support.type.property-name.json', 'support.type.property-name.css'], s.tag),
    rule(['meta.decorator', 'punctuation.decorator', 'meta.annotation'], s.function),
    rule(['invalid', 'invalid.illegal'], u.error),
    rule(['markup.heading', 'entity.name.section'], s.keyword, 'bold'),
    rule(['markup.bold'], undefined, 'bold'),
    rule(['markup.italic'], undefined, 'italic'),
    rule(['markup.underline.link', 'string.other.link'], u.link),
    rule(['markup.inline.raw', 'markup.fenced_code'], s.string),
    rule(['beginning.punctuation.definition.list.markdown'], s.keyword),
    rule(['markup.quote'], c.textSecondary, 'italic'),
    rule(['markup.inserted'], d.added),
    rule(['markup.deleted'], d.removed),
    rule(['markup.changed'], u.warning),
    rule(['meta.diff.header', 'meta.diff.range'], u.info),
  ];
}

function semanticTokenColors({ syntax: s }) {
  return {
    namespace: s.type,
    class: s.type,
    interface: s.type,
    struct: s.type,
    enum: s.type,
    type: s.type,
    typeParameter: s.type,
    enumMember: s.number,
    function: s.function,
    method: s.function,
    macro: s.function,
    decorator: s.function,
    variable: s.variable,
    parameter: s.variable,
    'variable.readonly': s.number,
    'variable.defaultLibrary': s.variable,
    property: s.tag,
  };
}

/** The whole color theme. `terminal` is what the other terminals get: background, cursor, ANSI colors and so on. */
export function buildColorTheme(palette, terminal) {
  return {
    $schema: 'vscode://schemas/color-theme',
    name: palette.displayName,
    type: 'dark',
    semanticHighlighting: true,
    colors: {
      ...baseColors(palette),
      ...workbenchColors(palette),
      ...editorColors(palette),
      ...terminalTheme(palette, terminal),
    },
    tokenColors: tokenColors(palette),
    semanticTokenColors: semanticTokenColors(palette),
  };
}

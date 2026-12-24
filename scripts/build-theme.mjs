#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { fromOklch, mix, toOklch } from '../lib/color.mjs';
import { desktopColors } from '../lib/desktop-colors.mjs';
import { findContrastWarnings, formatContrastWarnings, resolvePalette } from '../lib/palette.mjs';
import { buildColorTheme, EXTENSION_PACKAGE } from '../lib/vscode-theme.mjs';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(SCRIPT_DIR, '..');
const MANIFEST_NAME = '.theme-manifest.json';

const OPENCODE_BASE = {
  categorical: ['purple', 'orange', 'green', 'blue', 'red', 'cyan'],
  text: {
    base: '$hue.neutral.100',
    muted: '$hue.neutral.200',
    faint: '$hue.neutral.300',
    action: {
      primary: {
        base: '$text.base',
        $disabled: '$text.faint',
        $focused: '$text.base',
        $selected: '$hue.interactive.400',
      },
      secondary: {
        base: '$text.muted',
        $hovered: '$text.base',
        $focused: '$hue.interactive.200',
      },
      destructive: {
        base: '$hue.neutral.900',
        $disabled: '$text.faint',
      },
    },
    formfield: {
      base: '$text.base',
      $hovered: '$hue.interactive.400',
      $focused: '$hue.interactive.400',
      $pressed: '$hue.interactive.400',
      $disabled: '$text.faint',
      $selected: '$hue.interactive.400',
    },
    feedback: {
      error: {
        base: '$hue.red.400',
      },
      warning: {
        base: '$hue.accent.400',
      },
      success: {
        base: '$hue.green.400',
      },
      info: {
        base: '$hue.cyan.400',
      },
    },
  },
  background: {
    base: '$hue.neutral.900',
    raised: {
      base: '$hue.neutral.700',
      high: '$hue.neutral.600',
      max: '$hue.neutral.500',
    },
    action: {
      primary: {
        base: 'transparent',
        $hovered: '$hue.neutral.700',
        $focused: '$hue.interactive.600',
        $selected: 'transparent',
      },
      secondary: {
        base: 'transparent',
      },
      destructive: {
        base: '$hue.red.400',
      },
    },
    formfield: {
      base: '$background.base',
    },
    feedback: {
      error: {
        base: '$background.base',
      },
      warning: {
        base: '$background.base',
      },
      success: {
        base: '$background.base',
      },
      info: {
        base: '$background.base',
      },
    },
  },
  border: {
    base: '#b7b5ac',
  },
  scrollbar: {
    base: '#878580',
  },
  diff: {
    text: {
      added: '$hue.green.400',
      removed: '$hue.red.400',
      context: '$hue.neutral.300',
      hunkHeader: '$hue.interactive.400',
    },
    background: {
      added: '#d5e5d5',
      removed: '#f7d8db',
      context: '#f2f0e5',
    },
    highlight: {
      added: '$hue.green.400',
      removed: '$hue.red.400',
    },
    lineNumber: {
      text: '#5a5955',
      background: {
        added: '#c5d5c5',
        removed: '#e7c8cb',
      },
    },
  },
  syntax: {
    comment: '$hue.neutral.300',
    keyword: '$hue.green.400',
    function: '$hue.accent.400',
    variable: '$hue.interactive.400',
    string: '$hue.cyan.400',
    number: '$hue.purple.400',
    type: '#ad8301',
    operator: '$hue.neutral.300',
    punctuation: '$hue.neutral.300',
  },
  markdown: {
    text: '$hue.neutral.100',
    heading: '$hue.purple.400',
    link: '$hue.interactive.400',
    linkText: '$hue.cyan.400',
    code: '$hue.cyan.400',
    blockQuote: '#ad8301',
    emphasis: '#ad8301',
    strong: '$hue.accent.400',
    horizontalRule: '$hue.neutral.300',
    listItem: '$hue.accent.400',
    listEnumeration: '$hue.cyan.400',
    image: '#a02f6f',
    imageText: '$hue.cyan.400',
    codeBlock: '$hue.neutral.100',
  },
  '@dialog': {
    background: {
      base: '$background.raised.base',
      action: {
        primary: {
          $hovered: '$background.raised.max',
        },
        secondary: {
          $hovered: '$background.raised.max',
        },
      },
    },
  },
};

function jsonFile(value) {
  return `${JSON.stringify(value, null, 2)}\n`;
}

function escapeXml(value) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function buildOpencodeTheme(palette) {
  const { core: c, ui: u, syntax: s, diff: d } = palette;
  const x = palette.shades;

  const hue = {
    gray: {
      100: c.text,
      200: c.textSecondary,
      300: c.textMuted,
      400: c.lineNumber,
      500: x.gray500,
      600: c.raised,
      700: c.surface,
      800: d.contextBg,
      900: c.canvas,
    },
    red: {
      100: x.red100,
      200: x.red200,
      300: u.error,
      400: u.destructive,
      500: x.red500,
      600: x.red600,
      700: x.red700,
      800: x.red800,
      900: x.red900,
    },
    orange: {
      100: x.accent100,
      200: c.accentTint,
      300: c.accentSoft,
      400: c.accent,
      500: c.accentHover,
      600: x.accent600,
      700: x.accent700,
      800: x.accent800,
      900: x.accent900,
    },
    yellow: {
      100: x.yellow100,
      200: x.yellow200,
      300: u.warning,
      400: x.yellow400,
      500: x.yellow500,
      600: x.yellow600,
      700: x.yellow700,
      800: x.yellow800,
      900: x.yellow900,
    },
    green: {
      100: x.green100,
      200: x.green200,
      300: u.success,
      400: x.green400,
      500: x.green500,
      600: x.green600,
      700: x.green700,
      800: x.green800,
      900: x.green900,
    },
    cyan: {
      100: x.cyan100,
      200: x.cyan200,
      300: x.cyan300,
      400: x.cyan400,
      500: x.cyan500,
      600: x.cyan600,
      700: x.cyan700,
      800: x.cyan800,
      900: x.cyan900,
    },
    blue: {
      100: x.blue100,
      200: u.link,
      300: u.info,
      400: x.blue400,
      500: x.blue500,
      600: x.blue600,
      700: x.blue700,
      800: x.blue800,
      900: x.blue900,
    },
    purple: {
      100: x.purple100,
      200: x.purple200,
      300: x.purple300,
      400: x.purple400,
      500: x.purple500,
      600: x.purple600,
      700: x.purple700,
      800: x.purple800,
      900: x.purple900,
    },
    accent: '$hue.orange',
    interactive: '$hue.orange',
    neutral: '$hue.gray',
  };

  return {
    $schema: 'https://opencode.ai/theme.json',
    base: OPENCODE_BASE,
    dark: {
      hue,
      categorical: ['orange', 'purple', 'green', 'blue', 'red', 'cyan'],
      text: {
        base: '$hue.neutral.100',
        muted: '$hue.neutral.200',
        faint: '$hue.neutral.300',
        action: {
          primary: {
            base: '$text.base',
            $disabled: '$text.faint',
            $focused: '$text.base',
            $selected: '$hue.interactive.400',
          },
          secondary: {
            base: '$text.muted',
            $hovered: '$text.base',
            $focused: '$hue.interactive.200',
          },
          destructive: {
            base: '$hue.neutral.900',
            $disabled: '$text.faint',
          },
        },
        formfield: {
          base: '$text.base',
          $hovered: '$hue.interactive.400',
          $focused: '$hue.interactive.400',
          $pressed: '$hue.interactive.400',
          $disabled: '$text.faint',
          $selected: '$hue.interactive.400',
        },
        feedback: {
          error: {
            base: '$hue.red.300',
          },
          warning: {
            base: '$hue.yellow.300',
          },
          success: {
            base: '$hue.green.300',
          },
          info: {
            base: '$hue.blue.300',
          },
        },
      },
      background: {
        base: '$hue.neutral.900',
        raised: {
          base: '$hue.neutral.700',
          high: '$hue.neutral.600',
          max: '$hue.neutral.500',
        },
        action: {
          primary: {
            base: 'transparent',
            $hovered: '$hue.neutral.700',
            $focused: '$hue.interactive.600',
            $selected: 'transparent',
          },
          secondary: {
            base: 'transparent',
          },
          destructive: {
            base: '$hue.red.400',
          },
        },
        formfield: {
          base: '$background.base',
        },
        feedback: {
          error: {
            base: '$background.base',
          },
          warning: {
            base: '$background.base',
          },
          success: {
            base: '$background.base',
          },
          info: {
            base: '$background.base',
          },
        },
      },
      border: {
        base: c.border,
      },
      scrollbar: {
        base: '$hue.neutral.500',
      },
      diff: {
        text: {
          added: d.added,
          removed: d.removed,
          context: d.context,
          hunkHeader: '$hue.orange.400',
        },
        background: {
          added: d.addedBg,
          removed: d.removedBg,
          context: d.contextBg,
        },
        highlight: {
          added: '$hue.green.300',
          removed: '$hue.red.300',
        },
        lineNumber: {
          text: '$hue.neutral.400',
          background: {
            added: d.addedLineNumberBg,
            removed: d.removedLineNumberBg,
          },
        },
      },
      syntax: {
        comment: s.comment,
        keyword: s.keyword,
        function: s.function,
        variable: s.variable,
        string: s.string,
        number: s.number,
        type: s.type,
        operator: s.operator,
        punctuation: s.punctuation,
      },
      markdown: {
        text: '$hue.neutral.100',
        heading: '$hue.neutral.100',
        link: '$hue.blue.200',
        linkText: '$hue.neutral.100',
        code: '$hue.neutral.100',
        blockQuote: '$hue.neutral.200',
        emphasis: '$hue.neutral.100',
        strong: '$hue.neutral.100',
        horizontalRule: '$hue.neutral.500',
        listItem: '$hue.neutral.200',
        listEnumeration: '$hue.neutral.200',
        image: '$hue.neutral.300',
        imageText: '$hue.neutral.200',
        codeBlock: '$hue.neutral.100',
      },
      '@dialog': {
        background: {
          base: '$hue.neutral.600',
          action: {
            primary: {
              $hovered: '$hue.neutral.500',
            },
            secondary: {
              $hovered: '$hue.neutral.500',
            },
          },
        },
      },
    },
  };
}

function buildAntigravityCliTheme(palette) {
  const { core: c, ui: u, syntax: s, diff: d } = palette;
  return {
    name: palette.name,
    light: false,
    base: 'dark',
    paintScreen: true,
    cursor: c.accent,
    colors: {
      bg: c.canvas,
      fg: c.text,
      accent: c.accent,
      border: c.border,
      userFg: c.text,
      agentFg: u.success,
      addFg: d.added,
      addBg: d.addedBg,
      removeFg: d.removed,
      removeBg: d.removedBg,
      lineNumFg: c.lineNumber,
      toolFg: c.textSecondary,
      taskFg: c.textSecondary,
      errorFg: u.error,
      warningFg: u.warning,
      linkFg: u.link,
      mutedFg: c.textSecondary,
      dimFg: c.textMuted,
      hoverBg: c.hover,
      searchBg: u.search,
      searchActiveBg: u.searchActive,
    },
    code: {
      comment: s.comment,
      keyword: s.keyword,
      string: s.string,
      number: s.number,
      type: s.type,
      func: s.function,
      atom: s.number,
      variable: s.variable,
      builtin: s.function,
      operator: s.operator,
      meta: s.comment,
      property: s.tag,
      tag: s.tag,
    },
  };
}

function buildAntigravityAppTheme(palette) {
  const { core: c, ui: u, alpha: a, syntax: s, diff: d } = palette;
  return {
    id: `${palette.name}-dark`,
    label: palette.displayName,
    mode: 'dark',
    seeds: {
      background: c.canvas,
      foreground: c.text,
      primary: c.accent,
      primaryForeground: c.canvas,
      codeForeground: c.text,
      sidebar: c.surface,
      card: c.card,
      border: a.border,
      cardBorder: a.cardBorder,
      link: u.link,
      success: u.success,
      warning: u.warning,
      error: u.error,
      sidebarStrong: c.surface,
      cardStrong: c.card,
      borderStrong: a.borderStrong,
      cardBorderStrong: a.cardBorderStrong,
    },
    syntax: {
      comment: s.comment,
      punctuation: s.punctuation,
      property: s.tag,
      deleted: d.removed,
      inserted: d.added,
      tag: s.tag,
      constant: s.number,
      number: s.number,
      string: s.string,
      attrName: s.attrName,
      builtin: s.function,
      operator: s.operator,
      variable: s.variable,
      attrValue: s.string,
      keyword: s.keyword,
      function: s.function,
      className: s.type,
      regex: s.regex,
    },
  };
}

function buildAntigravityPlugin(palette) {
  const { plugin } = palette;
  return {
    $schema: 'https://antigravity.google/schemas/v1/plugin.json',
    name: `${palette.name}-theme`,
    displayName: palette.displayName,
    description: palette.description,
    version: plugin.version,
    logo: 'assets/huebox.svg',
    suggestedPrompts: [
      `Preview the ${palette.displayName} theme palette`,
      `Show the ${palette.displayName} syntax colors`,
      `Open Appearance settings to apply ${palette.displayName}`,
    ],
    author: plugin.author,
    homepage: plugin.homepage,
    repository: plugin.repository,
    license: plugin.license,
    keywords: ['theme', palette.name, 'dark', ...plugin.tags],
  };
}

function buildClaudeCodeTheme(palette) {
  const { core: c, ui: u, syntax: s, diff: d } = palette;
  const x = palette.shades;
  return {
    name: palette.displayName,
    base: 'dark',
    overrides: {
      claude: c.accent,
      claudeShimmer: c.accentSoft,
      text: c.text,
      inverseText: c.canvas,
      inactive: c.textSecondary,
      inactiveShimmer: c.text,
      subtle: c.lineNumber,
      suggestion: u.link,
      permission: u.info,
      permissionShimmer: u.link,
      remember: u.link,
      success: u.success,
      error: u.error,
      warning: u.warning,
      warningShimmer: x.yellow200,
      merged: x.purple300,
      promptBorder: c.lineNumber,
      promptBorderShimmer: c.textSecondary,
      planMode: x.cyan300,
      autoAccept: x.purple300,
      bashBorder: s.tag,
      ide: u.info,
      fastMode: c.accent,
      fastModeShimmer: c.accentSoft,
      diffAdded: d.addedBg,
      diffRemoved: d.removedBg,
      diffAddedDimmed: d.addedLineNumberBg,
      diffRemovedDimmed: d.removedLineNumberBg,
      diffAddedWord: x.green500,
      diffRemovedWord: x.red500,
      userMessageBackground: c.raised,
      userMessageBackgroundHover: u.searchActive,
      bashMessageBackgroundColor: c.card,
      memoryBackgroundColor: c.card,
      selectionBg: x.accent600,
      composerSidebarBackground: c.surface,
      rate_limit_fill: c.accent,
      rate_limit_empty: x.gray500,
      briefLabelYou: u.link,
      briefLabelClaude: c.accent,
      // pink keeps its default: the palette has no pink that stands apart from red
      red_FOR_SUBAGENTS_ONLY: u.error,
      blue_FOR_SUBAGENTS_ONLY: u.info,
      green_FOR_SUBAGENTS_ONLY: u.success,
      yellow_FOR_SUBAGENTS_ONLY: u.warning,
      purple_FOR_SUBAGENTS_ONLY: x.purple300,
      orange_FOR_SUBAGENTS_ONLY: c.accent,
      cyan_FOR_SUBAGENTS_ONLY: x.cyan300,
    },
  };
}

function buildCodexTmTheme(palette) {
  const { core: c, syntax: s, diff: d } = palette;
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>name</key><string>${escapeXml(palette.displayName)}</string>
  <key>settings</key>
  <array>
    <dict><key>settings</key><dict><key>foreground</key><string>${c.text}</string></dict></dict>
    <dict>
      <key>scope</key><string>codex.accent</string>
      <key>settings</key><dict><key>foreground</key><string>${c.accent}</string></dict>
    </dict>
    <dict>
      <key>scope</key><string>comment, punctuation.definition.comment</string>
      <key>settings</key><dict><key>foreground</key><string>${s.comment}</string></dict>
    </dict>
    <dict>
      <key>scope</key><string>string, punctuation.definition.string</string>
      <key>settings</key><dict><key>foreground</key><string>${s.string}</string></dict>
    </dict>
    <dict>
      <key>scope</key><string>keyword, storage, markup.heading</string>
      <key>settings</key><dict><key>foreground</key><string>${s.keyword}</string></dict>
    </dict>
    <dict>
      <key>scope</key><string>support.type, support.class, entity.name.type</string>
      <key>settings</key><dict><key>foreground</key><string>${s.type}</string></dict>
    </dict>
    <dict>
      <key>scope</key><string>constant, constant.numeric</string>
      <key>settings</key><dict><key>foreground</key><string>${s.number}</string></dict>
    </dict>
    <dict>
      <key>scope</key><string>punctuation</string>
      <key>settings</key><dict><key>foreground</key><string>${s.punctuation}</string></dict>
    </dict>
    <dict>
      <key>scope</key><string>keyword.operator</string>
      <key>settings</key><dict><key>foreground</key><string>${s.operator}</string></dict>
    </dict>
    <dict>
      <key>scope</key><string>entity.name.function, support.function, meta.function-call</string>
      <key>settings</key><dict><key>foreground</key><string>${s.function}</string></dict>
    </dict>
    <dict>
      <key>scope</key><string>variable, variable.parameter, variable.other, support.variable</string>
      <key>settings</key><dict><key>foreground</key><string>${s.variable}</string></dict>
    </dict>
    <dict>
      <key>scope</key><string>entity.name.tag, meta.tag</string>
      <key>settings</key><dict><key>foreground</key><string>${s.tag}</string></dict>
    </dict>
    <dict>
      <key>scope</key><string>markup.inserted</string>
      <key>settings</key><dict>
        <key>foreground</key><string>${d.added}</string>
        <key>background</key><string>${d.addedBg}</string>
      </dict>
    </dict>
    <dict>
      <key>scope</key><string>markup.deleted</string>
      <key>settings</key><dict>
        <key>foreground</key><string>${d.removed}</string>
        <key>background</key><string>${d.removedBg}</string>
      </dict>
    </dict>
  </array>
</dict>
</plist>
`;
}

function buildPiTheme(palette) {
  const { core: c, ui: u, syntax: s, diff: d, shades: x } = palette;
  return {
    $schema: 'https://pi.dev/schemas/theme.schema.json',
    name: palette.name,
    appearance: 'dark',
    colors: {
      accent: c.accent,
      border: c.lineNumber,
      borderAccent: c.accent,
      borderMuted: x.gray500,
      success: u.success,
      error: u.error,
      warning: u.warning,
      muted: c.textSecondary,
      dim: c.textMuted,
      text: c.text,
      thinkingText: c.textSecondary,
      scrollbarTrack: x.gray500,
      scrollbarThumb: c.lineNumber,
      selectedBg: c.raised,
      searchMatchBg: x.yellow600,
      searchMatchText: c.text,
      userMessageBg: c.raised,
      userMessageText: c.text,
      customMessageBg: x.accent700,
      customMessageText: c.text,
      customMessageLabel: c.accent,
      toolPendingBg: c.card,
      toolSuccessBg: x.green700,
      toolErrorBg: x.red700,
      toolTitle: c.text,
      toolOutput: c.textSecondary,
      mdHeading: s.type,
      mdLink: u.link,
      mdLinkUrl: c.textSecondary,
      mdCode: s.keyword,
      mdCodeBlock: s.string,
      mdCodeBlockBorder: c.lineNumber,
      mdQuote: c.textSecondary,
      mdQuoteBorder: c.lineNumber,
      mdHr: c.lineNumber,
      mdListBullet: s.keyword,
      toolDiffAdded: d.added,
      toolDiffRemoved: d.removed,
      toolDiffContext: d.context,
      syntaxComment: s.comment,
      syntaxKeyword: s.keyword,
      syntaxFunction: s.function,
      syntaxVariable: s.variable,
      syntaxString: s.string,
      syntaxNumber: s.number,
      syntaxType: s.type,
      syntaxOperator: s.operator,
      syntaxPunctuation: s.punctuation,
      thinkingOff: c.lineNumber,
      thinkingMinimal: c.textMuted,
      thinkingLow: u.info,
      thinkingMedium: x.purple300,
      thinkingHigh: s.keyword,
      thinkingXhigh: s.tag,
      thinkingMax: u.error,
      bashMode: u.success,
    },
    export: {
      pageBg: c.canvas,
      cardBg: c.card,
      infoBg: u.search,
    },
  };
}

function buildChatGptShareTheme(palette) {
  const { core: c, syntax: s, diff: d } = palette;
  const share = {
    codeThemeId: 'codex',
    theme: {
      accent: c.accent,
      accentSource: 'custom',
      contrast: 60,
      fonts: {
        code: null,
        content: null,
        ui: null,
      },
      ink: c.text,
      opaqueWindows: true,
      semanticColors: {
        diffAdded: d.added,
        diffRemoved: d.removed,
        skill: s.keyword,
      },
      surface: c.canvas,
    },
    variant: 'dark',
  };
  return `codex-theme-v1:${JSON.stringify(share)}\n`;
}

const ANSI_NAMES = ['black', 'red', 'green', 'yellow', 'blue', 'purple', 'cyan', 'white'];

/*
 * A little lighter and more saturated, not mixed with white: iTerm2 and others draw bold text in the
 * bright colors, and a pale one is hard to tell from plain text.
 */
function brighten(hex) {
  const [lightness, chroma, hue] = toOklch(hex);
  return fromOklch(lightness + 0.03, chroma * 1.15, hue);
}

/** The colors of a terminal theme. `ansi` lists the 16 in their numbered order, named as Windows Terminal does. */
function terminalColors({ core: c, shades: x }, colors) {
  const white = mix(c.textSecondary, c.text, 0.5);
  // The hues are the typed ones: overrides are tuned to one app each, and a terminal shows every app.
  const hues = ['red', 'green', 'yellow', 'blue', 'purple', 'cyan'].map((name) => colors[name]);
  const normal = [c.raised, ...hues, white];
  // Bright black is what command-line tools print dim text in, so it has to be readable.
  const bright = [c.textMuted, ...hues.map(brighten), c.text];
  const brightName = (name) => `bright${name[0].toUpperCase()}${name.slice(1)}`;
  return {
    background: c.canvas,
    foreground: c.text,
    cursor: c.accent,
    selection: x.accent600,
    ansi: Object.fromEntries([
      ...ANSI_NAMES.map((name, index) => [name, normal[index]]),
      ...ANSI_NAMES.map((name, index) => [brightName(name), bright[index]]),
    ]),
  };
}

function buildWindowsTerminalFragment(palette, colors) {
  const { background, foreground, cursor, selection, ansi } = terminalColors(palette, colors);
  const scheme = {
    name: palette.displayName,
    background,
    foreground,
    cursorColor: cursor,
    selectionBackground: selection,
    ...ansi,
  };
  return { schemes: [scheme] };
}

function itermColor(hex) {
  const component = (start) => Number((parseInt(hex.slice(start, start + 2), 16) / 255).toFixed(6));
  return {
    'Red Component': component(1),
    'Green Component': component(3),
    'Blue Component': component(5),
    'Alpha Component': 1,
    'Color Space': 'sRGB',
  };
}

function buildItermProfile(palette, colors) {
  const { background, foreground, cursor, selection, ansi } = terminalColors(palette, colors);
  const attributes = {
    ...Object.fromEntries(Object.values(ansi).map((hex, index) => [`Ansi ${index} Color`, hex])),
    'Foreground Color': foreground,
    'Background Color': background,
    'Cursor Color': cursor,
    'Cursor Text Color': background,
    'Selection Color': selection,
    'Selected Text Color': foreground,
    'Bold Color': foreground,
    'Link Color': palette.ui.link,
  };
  // Attributes left out, such as the font, come from the user's default profile.
  const profile = {
    Name: palette.displayName,
    // The same for every huebox theme on purpose: iTerm2 tracks profiles by Guid, so whoever makes
    // this one their default keeps it when they switch huebox themes.
    Guid: 'huebox',
    'Use Separate Colors for Light and Dark Mode': false,
    ...Object.fromEntries(Object.entries(attributes).map(([key, hex]) => [key, itermColor(hex)])),
  };
  return { Profiles: [profile] };
}

/** Ghostty runs what some options say, so nothing from the palette goes in but its colors, which are checked. */
function buildGhosttyTheme(palette, colors) {
  const { background, foreground, cursor, selection, ansi } = terminalColors(palette, colors);
  return [
    '# Colors for Ghostty, by huebox (https://github.com/nikitao13/huebox).',
    `background = ${background}`,
    `foreground = ${foreground}`,
    `cursor-color = ${cursor}`,
    `cursor-text = ${background}`,
    `selection-background = ${selection}`,
    `selection-foreground = ${foreground}`,
    ...Object.values(ansi).map((hex, index) => `palette = ${index}=${hex}`),
    '',
  ].join('\n');
}

function buildSwatchSvg(title, items) {
  const tiles = items
    .map(([label, hex], index) => {
      const x = 26 + index * 100;
      return `    <g transform="translate(${x} 22)">
      <rect width="88" height="44" rx="10" fill="${hex}" stroke="#FFFFFF" stroke-opacity="0.14"/>
      <text x="0" y="63" font-size="12" fill="#EFEFEF">${escapeXml(label)}</text>
      <text x="0" y="80" font-size="11" fill="#9C9C9C" font-family="ui-monospace, SFMono-Regular, Consolas, monospace">${hex}</text>
    </g>`;
    })
    .join('\n');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 840 128" width="840" height="128" role="img" aria-label="${escapeXml(title)}">
  <title>${escapeXml(title)}</title>
  <rect x="1" y="1" width="838" height="126" rx="18" fill="#191919" stroke="#303030" stroke-width="2"/>
  <g font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif">
${tiles}
  </g>
</svg>
`;
}

function buildPaletteSvg(palette) {
  const { core: c } = palette;
  return buildSwatchSvg(`${palette.displayName} core palette`, [
    ['Canvas', c.canvas],
    ['Surface', c.surface],
    ['Raised', c.raised],
    ['Border', c.border],
    ['Text', c.text],
    ['Muted text', c.textSecondary],
    ['Accent', c.accent],
    ['Accent hover', c.accentHover],
  ]);
}

function buildSyntaxSvg(palette) {
  const { syntax: s, diff: d } = palette;
  const sharesColor = s.variable.toLowerCase() === s.type.toLowerCase();
  return buildSwatchSvg(`${palette.displayName} syntax colors`, [
    ['Keywords', s.keyword],
    ['Functions', s.function],
    [sharesColor ? 'Vars / types' : 'Variables', s.variable],
    ['Strings', s.string],
    ['Numbers', s.number],
    ['Comments', s.comment],
    ['Additions', d.added],
    ['Removals', d.removed],
  ]);
}

// The Claude desktop app is colored by a mod: a plugin whose code Claude Code runs.
const DESKTOP_PLUGIN = {
  name: 'huebox-theme',
  version: '1.0.0',
  description: 'Colors the Claude desktop app with the theme huebox applied.',
};
const DESKTOP_HOOKS = { modules: ['./register.js'] };

/** The longest start of a text that fits, without cutting a character in two. */
function cut(text, length) {
  let kept = '';
  for (const character of text) {
    if (kept.length + character.length > length) break;
    kept += character;
  }
  return kept;
}

function buildDesktopMod(palette) {
  const theme = {
    v: 1,
    id: `huebox-${palette.name}`,
    // The app refuses a longer name.
    label: cut(`huebox ${palette.displayName}`, 64),
    inputs: { dark: desktopColors(palette) },
  };
  // Claude Code refuses a mod that hands `$` around, so `$.theme.set` is spelled out where it is called.
  return `// Written by huebox (https://github.com/nikitao13/huebox). Colors the Code tab of the Claude desktop app.
const THEME = ${JSON.stringify(theme, null, 2)};

export function register(on) {
  on('session.start', async ($, e, next) => {
    try {
      await $.theme.set({ colors: THEME, overrideColorScheme: 'dark' });
    } catch {
      // This Claude Code cannot be themed. The session starts as usual.
    }
    return next(e);
  });
}
`;
}

// The roles of the line you type, as [key of PSReadLine, color].
function powerShellRoles({ core: c, ui, syntax: s }) {
  return [
    ['Command', s.function],
    ['Comment', s.comment],
    ['ContinuationPrompt', c.textSecondary],
    ['Default', c.text],
    ['Emphasis', c.accent],
    ['Error', ui.error],
    ['Keyword', s.keyword],
    ['Member', s.variable],
    ['Number', s.number],
    ['Operator', s.operator],
    ['Parameter', c.textSecondary],
    ['String', s.string],
    ['Type', s.type],
    ['Variable', s.variable],
  ];
}

/*
 * A script that sets the colors of PSReadLine, to run on its own or from a profile, in Windows PowerShell
 * 5.1 and later. Only colors of the theme go into it: its text could break out of a comment or a string.
 */
function buildPowerShellColors(palette) {
  const { core, shades } = palette;
  const quoted = (hex) => `'${hex}'`;
  const rgb = (hex) => [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16)).join(';');
  // Backgrounds are written as escape sequences. Windows PowerShell has no `e, so the character is named.
  const escape = (codes) => `"$([char]27)[${codes}m"`;
  const colors = [
    ...powerShellRoles(palette).map(([key, hex]) => [key, quoted(hex)]),
    ['Selection', escape(`38;2;${rgb(core.text)};48;2;${rgb(shades.accent600)}`)],
  ].sort(([a], [b]) => a.localeCompare(b));
  const suggestions = [
    ['InlinePrediction', quoted(core.textMuted)],
    ['ListPrediction', quoted(core.accent)],
    ['ListPredictionSelected', escape(`48;2;${rgb(shades.accent600)}`)],
  ];
  return [
    '# Colors for the line you type in PowerShell, by huebox (https://github.com/nikitao13/huebox).',
    'if (Get-Module -Name PSReadLine) {',
    '    try {',
    '        Set-PSReadLineOption -Colors @{',
    ...colors.map(([key, color]) => `            ${key.padEnd(18)} = ${color}`),
    '        }',
    '        # Suggestions, in versions of PSReadLine that have them.',
    '        & {',
    '            $options = Get-PSReadLineOption',
    ...suggestions.flatMap(([key, color]) => [
      `            if ($options.PSObject.Properties['${key}Color']) {`,
      `                Set-PSReadLineOption -Colors @{ ${key} = ${color} }`,
      '            }',
    ]),
    '        }',
    '    } catch { }',
    '}',
    '',
  ].join('\n');
}

export function generateThemeFiles(input) {
  const palette = resolvePalette(input);
  const slug = palette.name;
  const files = {
    [`opencode/${slug}.json`]: jsonFile(buildOpencodeTheme(palette)),
    [`antigravity/cli/${slug}.json`]: jsonFile(buildAntigravityCliTheme(palette)),
    [`antigravity/app/themes/${slug}-dark.json`]: jsonFile(buildAntigravityAppTheme(palette)),
    'antigravity/app/plugin.json': jsonFile(buildAntigravityPlugin(palette)),
    [`claude/${slug}.json`]: jsonFile(buildClaudeCodeTheme(palette)),
    'claude/desktop/plugin.json': jsonFile(DESKTOP_PLUGIN),
    'claude/desktop/hooks.json': jsonFile(DESKTOP_HOOKS),
    [`claude/desktop/${slug}.js`]: buildDesktopMod(palette),
    [`codex/${slug}.tmTheme`]: buildCodexTmTheme(palette),
    [`codex/${slug}-theme.txt`]: buildChatGptShareTheme(palette),
    [`pi/${slug}.json`]: jsonFile(buildPiTheme(palette)),
    [`windows-terminal/${slug}.json`]: jsonFile(buildWindowsTerminalFragment(palette, input.colors)),
    [`iterm2/${slug}.json`]: jsonFile(buildItermProfile(palette, input.colors)),
    [`ghostty/${slug}`]: buildGhosttyTheme(palette, input.colors),
    [`vscode/${slug}-color-theme.json`]: jsonFile(buildColorTheme(palette, terminalColors(palette, input.colors))),
    'vscode/package.json': jsonFile(EXTENSION_PACKAGE),
    // docs/install-by-hand.md has people download this file from the repo, so it stays at this path.
    [`powershell/${slug}.ps1`]: buildPowerShellColors(palette),
    'assets/palette.svg': buildPaletteSvg(palette),
    'assets/syntax.svg': buildSyntaxSvg(palette),
  };
  return Object.fromEntries(Object.entries(files).sort(([a], [b]) => a.localeCompare(b)));
}

function manifestContent(files) {
  return jsonFile({
    generatedBy: 'scripts/build-theme.mjs',
    files: Object.keys(files).sort(),
  });
}

function normalizeEol(value) {
  return value.replaceAll('\r\n', '\n');
}

function readIfExists(filePath) {
  try {
    return fs.readFileSync(filePath, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

function readPreviousManifest(manifestPath) {
  const raw = readIfExists(manifestPath);
  if (raw === null) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.files)) return [];
    return parsed.files.filter((entry) => typeof entry === 'string');
  } catch {
    return [];
  }
}

function safeResolve(outDir, relativePath) {
  const resolvedRoot = path.resolve(outDir);
  const resolved = path.resolve(resolvedRoot, relativePath);
  if (resolved !== resolvedRoot && !resolved.startsWith(`${resolvedRoot}${path.sep}`)) {
    return null;
  }
  return resolved;
}

// Stages every file next to its target before swapping any of them in, so a write that fails
// (full disk, no permission) leaves the existing theme as it was.
function writeFiles(outDir, contents) {
  const staged = [];
  try {
    for (const [relativePath, content] of contents) {
      const target = path.join(outDir, relativePath);
      const temp = `${target}.${process.pid}.tmp`;
      fs.mkdirSync(path.dirname(target), { recursive: true });
      staged.push({ temp, target });
      fs.writeFileSync(temp, content, 'utf8');
    }
    for (const { temp, target } of staged) fs.renameSync(temp, target);
  } finally {
    for (const { temp } of staged) fs.rmSync(temp, { force: true });
  }
}

export function buildTheme({ palette, outDir, check = false }) {
  const files = generateThemeFiles(palette);
  const manifestPath = path.join(outDir, MANIFEST_NAME);
  const expectedManifest = manifestContent(files);

  const previousManifestFiles = readPreviousManifest(manifestPath);
  const staleFiles = previousManifestFiles
    .filter((entry) => !(entry in files))
    .map((entry) => ({ entry, absolutePath: safeResolve(outDir, entry) }))
    .filter(({ absolutePath }) => absolutePath && fs.existsSync(absolutePath));

  if (check) {
    const mismatches = [];
    for (const [relativePath, content] of Object.entries(files)) {
      const absolutePath = safeResolve(outDir, relativePath);
      const current = absolutePath ? readIfExists(absolutePath) : null;
      if (current === null) {
        mismatches.push(`${relativePath} (missing)`);
      } else if (normalizeEol(current) !== normalizeEol(content)) {
        mismatches.push(`${relativePath} (out of date)`);
      }
    }
    const currentManifest = readIfExists(manifestPath);
    if (currentManifest === null) {
      mismatches.push(`${MANIFEST_NAME} (missing)`);
    } else if (normalizeEol(currentManifest) !== normalizeEol(expectedManifest)) {
      mismatches.push(`${MANIFEST_NAME} (out of date)`);
    }
    for (const { entry } of staleFiles) {
      mismatches.push(`${entry} (stale)`);
    }
    return { ok: mismatches.length === 0, files, mismatches, staleFiles: staleFiles.map(({ entry }) => entry) };
  }

  const changed = Object.entries(files).filter(([relativePath, content]) => {
    const absolutePath = safeResolve(outDir, relativePath);
    if (!absolutePath) throw new Error(`Output path escapes out directory: ${relativePath}`);
    const current = readIfExists(absolutePath);
    return current === null || normalizeEol(current) !== normalizeEol(content);
  });
  writeFiles(outDir, changed);
  const written = changed.map(([relativePath]) => relativePath);

  const removed = [];
  for (const { entry, absolutePath } of staleFiles) {
    fs.rmSync(absolutePath, { force: true });
    removed.push(entry);
  }

  // The manifest goes last: until then the old one still lists any stale file left to remove.
  const currentManifest = readIfExists(manifestPath);
  if (currentManifest === null || normalizeEol(currentManifest) !== normalizeEol(expectedManifest)) {
    writeFiles(outDir, [[MANIFEST_NAME, expectedManifest]]);
    written.push(MANIFEST_NAME);
  }

  return { ok: true, files, written, removed };
}

function parseArgs(argv) {
  const options = {
    palettePath: path.join(REPO_ROOT, 'themes', 'clawd.json'),
    outDir: REPO_ROOT,
    check: false,
    quiet: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--check') {
      options.check = true;
    } else if (arg === '--quiet' || arg === '-q') {
      options.quiet = true;
    } else if (arg === '--palette') {
      const value = argv[i + 1];
      if (!value) throw new Error('--palette requires a path.');
      options.palettePath = path.resolve(value);
      i += 1;
    } else if (arg === '--out') {
      const value = argv[i + 1];
      if (!value) throw new Error('--out requires a directory.');
      options.outDir = path.resolve(value);
      i += 1;
    } else if (arg === '--help' || arg === '-h') {
      options.help = true;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return options;
}

function printHelp() {
  console.log(`Usage: node scripts/build-theme.mjs [options]

Reads themes/clawd.json and generates every supported theme file.

Options:
  --palette <path>  Palette JSON to read (default: ./themes/clawd.json)
  --out <dir>       Directory to write generated files into (default: repo root)
  --check           Verify generated files are up to date without writing
  --quiet, -q       Suppress success output
  --help, -h        Show this help`);
}

function main() {
  try {
    const options = parseArgs(process.argv.slice(2));
    if (options.help) {
      printHelp();
      return;
    }

    const raw = fs.readFileSync(options.palettePath, 'utf8');
    let palette;
    try {
      palette = JSON.parse(raw);
    } catch (error) {
      throw new Error(`Could not parse ${options.palettePath}: ${error.message}`);
    }

    const result = buildTheme({
      palette,
      outDir: options.outDir,
      check: options.check,
    });

    if (options.check) {
      if (result.ok) {
        if (!options.quiet) console.log('Theme files are up to date.');
      } else {
        console.error('Theme files are out of date:');
        for (const item of result.mismatches) console.error(`  - ${item}`);
        console.error('Run: node scripts/build-theme.mjs');
        process.exitCode = 1;
      }
    } else if (!options.quiet) {
      const warnings = findContrastWarnings(palette);
      if (warnings.length > 0) console.error(formatContrastWarnings(warnings));
      const count = Object.keys(result.files).length;
      const wrote = result.written.length;
      const removed = result.removed.length;
      console.log(
        `Generated ${count} theme files (${wrote} updated${removed ? `, ${removed} removed` : ''}).`,
      );
    }
  } catch (error) {
    console.error(`Error: ${error.message}`);
    process.exitCode = 1;
  }
}

// Compare real paths: Node resolves links in import.meta.url but not in argv[1].
function isMainModule() {
  if (!process.argv[1]) return false;
  try {
    return fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isMainModule()) {
  main();
}

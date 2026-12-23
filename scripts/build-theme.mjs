#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(SCRIPT_DIR, '..');
const MANIFEST_NAME = '.theme-manifest.json';

const COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const ALPHA_COLOR_RE = /^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/;
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const REQUIRED_COLORS = {
  core: [
    'canvas',
    'surface',
    'raised',
    'card',
    'hover',
    'border',
    'lineNumber',
    'text',
    'textSecondary',
    'textMuted',
    'accent',
    'accentHover',
    'accentSoft',
    'accentTint',
  ],
  ui: ['link', 'success', 'warning', 'error', 'info', 'destructive', 'search', 'searchActive'],
  alpha: ['border', 'cardBorder', 'borderStrong', 'cardBorderStrong'],
  syntax: [
    'comment',
    'keyword',
    'function',
    'variable',
    'string',
    'number',
    'type',
    'operator',
    'punctuation',
    'tag',
    'attrName',
    'regex',
  ],
  diff: [
    'added',
    'removed',
    'addedBg',
    'removedBg',
    'context',
    'contextBg',
    'addedLineNumberBg',
    'removedLineNumberBg',
  ],
};

const OPENCODE_HUE_EXTRAS = [
  'gray500',
  'accent100',
  'accent600',
  'accent700',
  'accent800',
  'accent900',
  'red100',
  'red200',
  'red500',
  'red600',
  'red700',
  'red800',
  'red900',
  'yellow100',
  'yellow200',
  'yellow400',
  'yellow500',
  'yellow600',
  'yellow700',
  'yellow800',
  'yellow900',
  'green100',
  'green200',
  'green400',
  'green500',
  'green600',
  'green700',
  'green800',
  'green900',
  'cyan100',
  'cyan200',
  'cyan300',
  'cyan400',
  'cyan500',
  'cyan600',
  'cyan700',
  'cyan800',
  'cyan900',
  'blue100',
  'blue400',
  'blue500',
  'blue600',
  'blue700',
  'blue800',
  'blue900',
  'purple100',
  'purple200',
  'purple300',
  'purple400',
  'purple500',
  'purple600',
  'purple700',
  'purple800',
  'purple900',
];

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

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function validatePalette(palette) {
  if (!isObject(palette)) {
    throw new Error('Palette must be a JSON object.');
  }

  if (typeof palette.name !== 'string' || !SLUG_RE.test(palette.name)) {
    throw new Error(
      'palette.name must be a lowercase slug (letters, numbers, and single hyphens), e.g. "clawd".',
    );
  }
  if (typeof palette.displayName !== 'string' || palette.displayName.trim() === '') {
    throw new Error('palette.displayName must be a non-empty string.');
  }
  if (typeof palette.description !== 'string' || palette.description.trim() === '') {
    throw new Error('palette.description must be a non-empty string.');
  }

  for (const [section, keys] of Object.entries(REQUIRED_COLORS)) {
    if (!isObject(palette[section])) {
      throw new Error(`palette.${section} must be an object.`);
    }
    const pattern = section === 'alpha' ? ALPHA_COLOR_RE : COLOR_RE;
    for (const key of keys) {
      const value = palette[section][key];
      if (typeof value !== 'string' || !pattern.test(value)) {
        const expected = section === 'alpha' ? '#RRGGBB or #RRGGBBAA' : '#RRGGBB';
        throw new Error(`palette.${section}.${key} must be a ${expected} color.`);
      }
    }
  }

  const hueExtras = palette.opencode?.hueExtras;
  if (!isObject(hueExtras)) {
    throw new Error('palette.opencode.hueExtras must be an object.');
  }
  for (const key of OPENCODE_HUE_EXTRAS) {
    const value = hueExtras[key];
    if (typeof value !== 'string' || !COLOR_RE.test(value)) {
      throw new Error(`palette.opencode.hueExtras.${key} must be a #RRGGBB color.`);
    }
  }

  const plugin = palette.plugin;
  if (!isObject(plugin)) {
    throw new Error('palette.plugin must be an object.');
  }
  if (typeof plugin.version !== 'string' || plugin.version.trim() === '') {
    throw new Error('palette.plugin.version must be a non-empty string.');
  }
  if (!isObject(plugin.author) || typeof plugin.author.name !== 'string' || typeof plugin.author.url !== 'string') {
    throw new Error('palette.plugin.author must have string name and url fields.');
  }
  for (const key of ['homepage', 'repository', 'license']) {
    if (typeof plugin[key] !== 'string' || plugin[key].trim() === '') {
      throw new Error(`palette.plugin.${key} must be a non-empty string.`);
    }
  }
  if (!Array.isArray(plugin.tags) || plugin.tags.some((tag) => typeof tag !== 'string' || tag.trim() === '')) {
    throw new Error('palette.plugin.tags must be an array of non-empty strings.');
  }
}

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
  const x = palette.opencode.hueExtras;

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
  const x = palette.opencode.hueExtras;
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
  return buildSwatchSvg(`${palette.displayName} syntax colors`, [
    ['Keywords', s.keyword],
    ['Functions', s.function],
    ['Vars / types', s.variable],
    ['Strings', s.string],
    ['Numbers', s.number],
    ['Comments', s.comment],
    ['Additions', d.added],
    ['Removals', d.removed],
  ]);
}

export function generateThemeFiles(palette) {
  validatePalette(palette);
  const slug = palette.name;
  const files = {
    [`opencode/${slug}.json`]: jsonFile(buildOpencodeTheme(palette)),
    [`antigravity/cli/${slug}.json`]: jsonFile(buildAntigravityCliTheme(palette)),
    [`antigravity/app/themes/${slug}-dark.json`]: jsonFile(buildAntigravityAppTheme(palette)),
    'antigravity/app/plugin.json': jsonFile(buildAntigravityPlugin(palette)),
    [`claude/${slug}.json`]: jsonFile(buildClaudeCodeTheme(palette)),
    [`codex/${slug}.tmTheme`]: buildCodexTmTheme(palette),
    [`codex/${slug}-theme.txt`]: buildChatGptShareTheme(palette),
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
  validatePalette(palette);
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
    palettePath: path.join(REPO_ROOT, 'palette.json'),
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

Reads palette.json and generates every supported theme file.

Options:
  --palette <path>  Palette JSON to read (default: ./palette.json)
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

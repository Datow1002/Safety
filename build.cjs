// Produce a portable index.html. No runtime CSS compiler, remote fonts or export CDN.
const fs = require('node:fs');
const vm = require('node:vm');
const postcss = require('postcss');
const read = (file) => fs.readFileSync(file, 'utf8');
const dep = (file) => read('node_modules/' + file);
const iconDir = '@fortawesome/fontawesome-free/';
const styles = { solid: true, regular: true, brands: true, spin: true, fw: true };
const COPYRIGHT_NOTICE =
  'Copyright (c) 2026 SafeSite TBM. All Rights Reserved. Proprietary software; unauthorized copying, redistribution, or commercial reuse is prohibited.';

function iconCss(source) {
  const names = new Set([...source.matchAll(/\bfa-([a-z\d-]+)\b/g)].map((match) => match[1]));
  let result =
    '/* Font Awesome Free 6.5.1 • https://fontawesome.com • CC BY 4.0 • SVGs converted to masks */\n' +
    '.fa-solid,.fa-regular,.fa-brands{display:inline-block;flex-shrink:0;width:1.1em;height:1em;vertical-align:-.125em;background-color:currentColor;-webkit-mask:var(--svg) center/contain no-repeat;mask:var(--svg) center/contain no-repeat}.fa-spin{animation:spin 1s linear infinite}\n';
  for (const key of [...names].sort()) {
    if (styles[key]) continue;
    const name = key;
    const type = fs.existsSync('node_modules/' + iconDir + 'svgs/brands/' + name + '.svg') ? 'brands' : 'solid';
    const svg = dep(iconDir + 'svgs/' + type + '/' + name + '.svg')
      .replace(/<!--.*?-->/gs, '')
      .trim();
    result += '.fa-' + key + '{--svg:url("data:image/svg+xml,' + encodeURIComponent(svg) + '")}\n';
  }
  return result;
}

function minifyCss(css) {
  const root = postcss.parse(css);
  root.walkComments((comment) => {
    if (!comment.text.startsWith('!')) comment.remove();
  });
  let out = '';
  postcss.stringify(root, (part, node, type) => {
    if (!node) {
      out += part;
      return;
    }
    if (node.type === 'decl') {
      out += node.prop + ':' + node.value.replace(/\s+/g, ' ').trim() + (node.important ? '!important' : '') + ';';
      return;
    }
    if (node.type === 'rule') {
      if (type === 'start') out += node.selector.replace(/\s*,\s*/g, ',').replace(/\s+/g, ' ').trim() + '{';
      else out += '}';
      return;
    }
    if (node.type === 'atrule') {
      if (type === 'start') {
        const params = node.params ? ' ' + node.params.replace(/\s+/g, ' ').trim() : '';
        out += '@' + node.name + params + '{';
      } else if (type === 'end') {
        out += '}';
      } else {
        const params = node.params ? ' ' + node.params.replace(/\s+/g, ' ').trim() : '';
        out += '@' + node.name + params + ';';
      }
      return;
    }
    out += part;
  });
  return out.replace(/;}/g, '}').trim();
}

// Strip JS comments and redundant indentation while preserving strings, template literals,
// regex literals, and all global function names referenced by inline HTML onclick handlers.
function minifyJsPreserveGlobals(source) {
  const len = source.length;
  let out = '';
  let i = 0;
  let prevToken = '';
  const exprDepthStack = [];
  const regexAllowedAfter = new Set([
    '', '(', '[', '{', ',', ';', ':', '?', '=', '!', '&', '|', '^', '~', '+', '-', '*', '/', '%', '<', '>', '\n',
  ]);
  const regexAllowedKeywords = new Set([
    'return', 'case', 'throw', 'else', 'do', 'typeof', 'void', 'delete', 'in', 'of', 'instanceof', 'new', 'yield', 'await',
  ]);

  function canStartRegex() {
    if (regexAllowedAfter.has(prevToken)) return true;
    return regexAllowedKeywords.has(prevToken);
  }

  function recordToken(ch) {
    if (/[A-Za-z0-9_$]/.test(ch)) {
      prevToken = /[A-Za-z0-9_$]$/.test(prevToken) ? prevToken + ch : ch;
    } else if (!/\s/.test(ch)) {
      prevToken = ch;
    }
  }

  while (i < len) {
    const ch = source[i];
    const next = source[i + 1];

    // Single-line comment
    if (ch === '/' && next === '/') {
      i += 2;
      while (i < len && source[i] !== '\n') i++;
      continue;
    }
    // Block comment
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < len && !(source[i] === '*' && source[i + 1] === '/')) i++;
      i += 2;
      out += ' ';
      continue;
    }
    // Single or double quoted string
    if (ch === "'" || ch === '"') {
      const quote = ch;
      out += ch;
      i++;
      while (i < len) {
        const c = source[i];
        out += c;
        i++;
        if (c === '\\' && i < len) {
          out += source[i];
          i++;
        } else if (c === quote) {
          break;
        }
      }
      prevToken = quote;
      continue;
    }
    // Template literal
    if (ch === '`') {
      out += ch;
      i++;
      while (i < len) {
        const c = source[i];
        if (c === '\\' && i + 1 < len) {
          out += c + source[i + 1];
          i += 2;
          continue;
        }
        if (c === '$' && source[i + 1] === '{') {
          out += '${';
          i += 2;
          exprDepthStack.push(0);
          prevToken = '{';
          break;
        }
        out += c;
        i++;
        if (c === '`') {
          prevToken = '`';
          break;
        }
      }
      continue;
    }
    // Resume template literal after closing } of ${...}
    if (ch === '}' && exprDepthStack.length > 0) {
      if (exprDepthStack[exprDepthStack.length - 1] === 0) {
        exprDepthStack.pop();
        out += '}';
        i++;
        while (i < len) {
          const c = source[i];
          if (c === '\\' && i + 1 < len) {
            out += c + source[i + 1];
            i += 2;
            continue;
          }
          if (c === '$' && source[i + 1] === '{') {
            out += '${';
            i += 2;
            exprDepthStack.push(0);
            prevToken = '{';
            break;
          }
          out += c;
          i++;
          if (c === '`') {
            prevToken = '`';
            break;
          }
        }
        continue;
      } else {
        exprDepthStack[exprDepthStack.length - 1]--;
      }
    } else if (ch === '{' && exprDepthStack.length > 0) {
      exprDepthStack[exprDepthStack.length - 1]++;
    }
    // Regex literal
    if (ch === '/' && next !== '/' && next !== '*' && canStartRegex()) {
      out += ch;
      i++;
      let inClass = false;
      while (i < len) {
        const c = source[i];
        out += c;
        i++;
        if (c === '\\' && i < len) {
          out += source[i];
          i++;
          continue;
        }
        if (c === '[') inClass = true;
        else if (c === ']') inClass = false;
        else if (c === '/' && !inClass) break;
      }
      while (i < len && /[a-z]/i.test(source[i])) {
        out += source[i];
        i++;
      }
      prevToken = '/';
      continue;
    }

    out += ch;
    recordToken(ch);
    i++;
  }

  // Trim indentation and collapse empty lines outside template literals by line-safe trimming
  // while preserving template literal internal newlines.
  const compact = [];
  let inTpl = false;
  let braceDepth = [];
  let line = '';
  for (let idx = 0; idx < out.length; idx++) {
    const c = out[idx];
    if (!inTpl) {
      if (c === "'" || c === '"') {
        const q = c;
        line += c;
        idx++;
        while (idx < out.length) {
          const sc = out[idx];
          line += sc;
          if (sc === '\\' && idx + 1 < out.length) {
            idx++;
            line += out[idx];
          } else if (sc === q) break;
          idx++;
        }
        continue;
      }
      if (c === '`') {
        inTpl = true;
        line += c;
        continue;
      }
      if (c === '\n') {
        const trimmed = line.trim();
        if (trimmed) compact.push(trimmed);
        line = '';
        continue;
      }
      line += c;
    } else {
      if (c === '\\' && idx + 1 < out.length) {
        line += c + out[idx + 1];
        idx++;
        continue;
      }
      if (c === '$' && out[idx + 1] === '{') {
        line += '${';
        idx++;
        braceDepth.push(0);
        inTpl = false;
        continue;
      }
      if (c === '`') {
        inTpl = false;
        line += c;
        continue;
      }
      line += c;
    }
    if (!inTpl && braceDepth.length > 0) {
      if (c === '{') braceDepth[braceDepth.length - 1]++;
      else if (c === '}') {
        if (braceDepth[braceDepth.length - 1] === 0) {
          braceDepth.pop();
          inTpl = true;
        } else {
          braceDepth[braceDepth.length - 1]--;
        }
      }
    }
  }
  const lastTrimmed = line.trim();
  if (lastTrimmed) compact.push(lastTrimmed);
  return compact.join('\n');
}

async function build() {
  const template = read('src/page.html');
  const sourceEntry = /<!-- SOURCE_ENTRY -->[\s\S]*?<!-- END_SOURCE_ENTRY -->/;
  if (!sourceEntry.test(template) || !template.includes('<!-- APP -->')) {
    throw new Error('Missing page template markers for styles or scripts');
  }
  const scripts = [
    'presets',
    'app',
    'roster',
    'voice',
    'drive',
    'meeting',
    'meeting-form',
    'signing',
    'pads',
    'reports',
    'report-view',
    'live-doc-preview',
    'relay',
    'guest',
    'crypto',
    'plan-examples',
    'plan-emergency-diagram',
    'plan-crane-diagram',
    'plan-task-guide',
    'plan-assist',
    'plans',
    'qualifications',
    'site-compliance',
    'field-form-examples',
    'form-library',
    'notices',
    'coordination',
    'notice-qr',
    'submission-pack',
    'owner-submissions',
    'permits',
    'workflow-guide',
    'projects',
  ]
    .map((name) => read('src/' + name + '.js'))
    .join('\n');
  const content = template + '\n' + scripts;
  const utilities = await postcss([
    require('tailwindcss')({
      content: [{ raw: content, extension: 'html' }],
      corePlugins: { preflight: true },
    }),
  ]).process('@tailwind base;\n@tailwind components;\n@tailwind utilities;', { from: undefined });
  const rawCss = [utilities.css, iconCss(content), read('src/base.css'), read('src/field.css'), read('src/document-status-colors.css'), read('src/report-iso.css')].join('\n');
  const css = minifyCss(rawCss);
  const minifiedScripts = minifyJsPreserveGlobals(scripts);
  // Fail the build immediately if minified JS has any syntax error.
  new vm.Script(minifiedScripts, { filename: 'safesite-app.min.js' });

  const vendors = ['html2canvas/dist/html2canvas.min.js', 'jspdf/dist/jspdf.umd.min.js', 'qrcodejs/qrcode.min.js', 'fflate/umd/index.js']
    .map((path) => dep(path).replace(/^\/\/# sourceMappingURL=.*$/gm, ''))
    .join('\n;\n');
  const licenses = [
    'tailwindcss/LICENSE',
    iconDir + 'LICENSE.txt',
    'jspdf/LICENSE',
    'qrcodejs/LICENSE',
    'html2canvas/LICENSE',
    'fflate/LICENSE',
  ]
    .map((path) => path + '\n' + dep(path))
    .join('\n\n')
    .replaceAll('*/', '* /');
  const html =
    '<!-- ' +
    COPYRIGHT_NOTICE +
    ' -->\n' +
    template
      .replace(sourceEntry, () => '<style>\n' + css + '\n</style>')
      .replace(
        '<!-- APP -->',
        () =>
          '<script>\n/*! ' +
          COPYRIGHT_NOTICE +
          ' */\n' +
          minifiedScripts +
          '\n</script>\n<script>\n/*\n' +
          licenses +
          '\n*/\n' +
          vendors.replace(/<\/script/gi, '<\\/script') +
          '\n</script>'
      );
  fs.writeFileSync('index.html', html);
  console.log(
    `Built index.html, ${Buffer.byteLength(html)} bytes (JS ${Buffer.byteLength(scripts)} -> ${Buffer.byteLength(minifiedScripts)}, CSS ${Buffer.byteLength(rawCss)} -> ${Buffer.byteLength(css)})`
  );
}
build().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});

// Produce a portable index.html. No runtime CSS compiler, remote fonts or export CDN.
const fs = require('node:fs');
const read = (file) => fs.readFileSync(file, 'utf8');
const dep = (file) => read('node_modules/' + file);
const iconDir = '@fortawesome/fontawesome-free/';
const styles = { solid: true, regular: true, brands: true, spin: true, fw: true };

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

async function build() {
  const template = read('src/page.html');
  const scripts = [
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
    'relay',
    'guest',
    'crypto',
  ]
    .map((name) => read('src/' + name + '.js'))
    .join('\n');
  const content = template + '\n' + scripts;
  const utilities = await require('postcss')([
    require('tailwindcss')({
      content: [{ raw: content, extension: 'html' }],
      corePlugins: { preflight: true },
    }),
  ]).process('@tailwind base;\n@tailwind components;\n@tailwind utilities;', { from: undefined });
  const css = [utilities.css, iconCss(content), read('src/base.css'), read('src/field.css'), read('src/report-iso.css')].join('\n');
  const vendors = ['html2canvas/dist/html2canvas.min.js', 'jspdf/dist/jspdf.umd.min.js', 'qrcodejs/qrcode.min.js']
    .map((path) => dep(path).replace(/^\/\/# sourceMappingURL=.*$/gm, ''))
    .join('\n;\n');
  const licenses = [
    'tailwindcss/LICENSE',
    iconDir + 'LICENSE.txt',
    'jspdf/LICENSE',
    'qrcodejs/LICENSE',
    'html2canvas/LICENSE',
  ]
    .map((path) => path + '\n' + dep(path))
    .join('\n\n')
    .replaceAll('*/', '* /');
  const html = template
    .replace('<!-- CSS -->', () => '<style>\n' + css + '\n</style>')
    .replace(
      '<!-- APP -->',
      () =>
        '<script>\n' +
        scripts +
        '\n</script>\n<script>\n/*\n' +
        licenses +
        '\n*/\n' +
        vendors.replace(/<\/script/gi, '<\\/script') +
        '\n</script>'
    );
  fs.writeFileSync('index.html', html);
  console.log('Built index.html, ' + Buffer.byteLength(html) + ' bytes');
}
build().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});

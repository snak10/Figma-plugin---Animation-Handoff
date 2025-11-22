const fs = require('fs');
const path = require('path');

// Read the built HTML and ui.js files
const htmlPath = path.join(__dirname, 'dist', 'ui.html');
const jsPath = path.join(__dirname, 'dist', 'ui.js');

if (!fs.existsSync(htmlPath) || !fs.existsSync(jsPath)) {
  console.error('Error: ui.html or ui.js not found in dist/');
  process.exit(1);
}

let html = fs.readFileSync(htmlPath, 'utf8');
const js = fs.readFileSync(jsPath, 'utf8');

// Remove the external script tag
html = html.replace(/<script[^>]*src=["']ui\.js["'][^>]*><\/script>/i, '');

// Inline the JavaScript before </body>
html = html.replace('</body>', `<script>${js}</script></body>`);

// Write the modified HTML
fs.writeFileSync(htmlPath, html, 'utf8');

console.log('✓ Inlined ui.js into ui.html');


// Copies the shared engine and plan catalog from the web app into the functions folder before deploy.
const fs = require('fs'), path = require('path');
const from = path.join(__dirname, '..', '..', 'v2', 'shared'), to = path.join(__dirname, '..', 'shared');
fs.mkdirSync(to, { recursive: true });
for (const f of ['engine.js', 'plans.js']) fs.copyFileSync(path.join(from, f), path.join(to, f));
console.log('shared files synced');

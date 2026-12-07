#!/usr/bin/env node
// node bump.js [patch|minor|major]  ->  increment manifest.json version (top-level + every scraper, kept in sync)
const fs = require('fs');
const path = require('path');
const file = path.join(__dirname, 'manifest.json');
const m = JSON.parse(fs.readFileSync(file, 'utf8'));
const part = { patch: 2, minor: 1, major: 0 }[process.argv[2] || 'patch'];
const v = String(m.version || '0.0.0').split('.').map(n => parseInt(n, 10) || 0);
while (v.length < 3) v.push(0);
v[part]++;
for (let i = part + 1; i < 3; i++) v[i] = 0;
const next = v.join('.');
m.version = next;
for (const s of m.scrapers) s.version = next;
fs.writeFileSync(file, JSON.stringify(m, null, 2) + '\n');
console.log(next);

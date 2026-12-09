// Копирует сайт в apk/www — эти файлы упаковываются внутрь APK
import fs from 'fs'; import path from 'path';
const root = process.env.SITE || path.resolve(import.meta.dirname, '..'), out = path.join(import.meta.dirname, 'www');
const items = ['index.html', 'manifest.webmanifest', 'icon.svg', 'favicon.ico', 'apple-touch-icon.png', 'css', 'js', 'fonts', 'img', 'models', 'sounds', 'vendor'];
fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out);
for (const it of items) fs.cpSync(path.join(root, it), path.join(out, it), { recursive: true });
console.log('www готова:', items.join(', '));

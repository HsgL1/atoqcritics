// Собирает страницу сайта: берёт page/index.html и вставляет на место строк
// <!-- include: файл --> сами файлы из папки page/.
const fs = require('fs');
const path = require('path');

const PAGE_DIR = path.join(__dirname, '..', 'page');
const INCLUDE = /^[ \t]*<!-- include: ([a-z-]+\/[a-z-]+\.[a-z]+) -->\n/gm;

function buildPage() {
  const read = name => fs.readFileSync(path.join(PAGE_DIR, name), 'utf8');
  return read('index.html').replace(INCLUDE, (line, name) => read(name));
}

module.exports = { PAGE_DIR, buildPage };

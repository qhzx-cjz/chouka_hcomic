// Mihon exports may contain quoted line breaks, delimiters and doubled quotes.
function* csvRows(text) {
  const csv = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < csv.length; i++) {
    const c = csv[i];
    if (quoted) {
      if (c !== '"') field += c;
      else if (csv[i + 1] === '"') {
        field += '"';
        i++;
      } else quoted = false;
    } else if (c === '"' && !field) {
      quoted = true;
    } else if (c === ',' || c === '\n') {
      row.push(field.trim());
      field = '';
      if (c === '\n') {
        yield row;
        row = [];
      }
    } else field += c;
  }
  if (quoted) throw new Error('CSV 中有未闭合的双引号');
  if (row.length || field) yield [...row, field.trim()];
}

// A persistent key for each title/credit pair, independent of CSV row order.
const utf8 = new TextEncoder();
function bookId(title, author) {
  let hash = 0xcbf29ce484222325n;
  for (const byte of utf8.encode(title + '\0' + author)) {
    hash = BigInt.asUintN(64, (hash ^ BigInt(byte)) * 0x100000001b3n);
  }
  return hash.toString(16).padStart(16, '0');
}

export function parseLibrary(text, isExcluded = () => false) {
  const books = [];
  const occurrences = new Map();
  let excluded = 0;
  let first = true;
  for (const [title, credit, artist] of csvRows(text)) {
    if (!title) continue;
    if (first) {
      first = false;
      if (/^(title|标题|書名|书名)$/i.test(title) && /^(author|作者)$/i.test(credit)) continue;
    }
    if (isExcluded(title)) {
      excluded++;
      continue;
    }
    const author = credit || artist || '';
    const key = bookId(title, author);
    const count = (occurrences.get(key) || 0) + 1;
    occurrences.set(key, count);
    books.push({ id: count === 1 ? key : key + '-' + count, title, author });
  }
  return { books, excluded };
}

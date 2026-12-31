const MAX_COVER = 5 * 1024 * 1024;
const MAX_PACK = 80 * 1024 * 1024;
const ID = /^(?:[a-f0-9]{16}(?:-\d+)?|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i;
const FIELDS = new Set(['id', 'title', 'author', 'cover', 'circle']);
const verified = new WeakMap();

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('midnight-manga', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('books', { keyPath: 'id' });
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
}

// Queue every operation synchronously. Only resolve after the transaction commits.
async function transact(mode, enqueue) {
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('books', mode);
      let readRequest;
      tx.oncomplete = () => resolve(readRequest?.result);
      tx.onabort = () => reject(tx.error || new Error('书库操作已取消'));
      try {
        readRequest = enqueue(tx.objectStore('books'));
      } catch (error) {
        tx.abort();
        reject(error);
      }
    });
  } finally {
    db.close();
  }
}

export async function readBooks() {
  return transact('readonly', store => store.getAll());
}

export async function saveBooks(books) {
  const rows = await checkBooks(books);
  return transact('readwrite', store => {
    for (const row of rows) store.put(row);
  });
}

export async function removeBook(id) {
  if (typeof id !== 'string' || !ID.test(id)) throw new Error('无效的书籍 ID');
  return transact('readwrite', store => { store.delete(id); });
}

function imageType(bytes) {
  if (bytes.startsWith('\xff\xd8\xff')) return 'image/jpeg';
  if (bytes.startsWith('\x89PNG\r\n\x1a\n')) return 'image/png';
  if (bytes.startsWith('RIFF') && bytes.slice(8, 12) === 'WEBP') return 'image/webp';
  throw new Error('封面须为 JPEG、PNG 或 WebP 图片');
}

async function decodeCover(url) {
  const image = new Image();
  image.src = url;
  try {
    await image.decode();
  } catch {
    throw new Error('封面图片损坏，无法解码');
  }
}

export async function asCover(file) {
  if (!file?.size || file.size > MAX_COVER) throw new Error('请选择 5 MB 以内的封面图片');
  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const mime = imageType(String.fromCharCode(...header));
  if (file.type && file.type !== 'application/octet-stream' && file.type !== mime) {
    throw new Error('封面文件类型与内容不符');
  }
  const url = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file.slice(0, file.size, mime));
  });
  await decodeCover(url);
  return url;
}

async function checkCover(url) {
  const prefix = /^data:(image\/(?:jpeg|png|webp));base64,/.exec(url);
  if (!prefix) throw new Error('封面必须是内嵌的 JPEG、PNG 或 WebP 图片');
  const encoded = url.slice(prefix[0].length);
  if (encoded.length > 4 * Math.ceil(MAX_COVER / 3)) throw new Error('封面超过 5 MB');
  let bytes;
  try {
    bytes = atob(encoded);
  } catch {
    throw new Error('封面编码无效');
  }
  if (bytes.length > MAX_COVER) throw new Error('封面超过 5 MB');
  if (btoa(bytes) !== encoded || imageType(bytes) !== prefix[1]) {
    throw new Error('封面编码或文件类型有误');
  }
  await decodeCover(url);
}

export function validCircle(c) {
  return Array.isArray(c) && c.length === 3 && c.every(Number.isInteger) &&
    c[0] >= 0 && c[0] < 240 && c[1] >= 0 && c[1] < 330 && c[2] >= 8 && c[2] <= 96;
}

function bookFields(book) {
  if (!book || typeof book !== 'object' || Array.isArray(book) ||
      Object.keys(book).some(key => !FIELDS.has(key)) ||
      !['id', 'title', 'cover'].every(key => Object.hasOwn(book, key))) {
    throw new Error('书籍字段无效');
  }
  const { id, title, cover } = book;
  const author = Object.hasOwn(book, 'author') ? book.author : '';
  if (typeof id !== 'string' || !ID.test(id)) throw new Error('无效的书籍 ID');
  if (typeof title !== 'string' || !title.trim()) throw new Error('请填写书名');
  if (typeof author !== 'string') throw new Error('作者应为文本');
  if (typeof cover !== 'string' || !cover) throw new Error('请添加封面');
  const row = { id, title: title.trim(), author: author.trim(), cover };
  if (Object.hasOwn(book, 'circle')) {
    if (book.circle !== null && !validCircle(book.circle)) throw new Error('封面选区无效');
    row.circle = book.circle;
  }
  return row;
}

async function checkBooks(books) {
  if (!Array.isArray(books)) throw new Error('书库应为 JSON 数组');
  const ids = new Set();
  const result = [];
  for (const [index, book] of books.entries()) {
    try {
      const row = bookFields(book);
      if (ids.has(row.id)) throw new Error('书籍 ID 重复');
      ids.add(row.id);
      // Reuse validation only when saving a parsed row with its unchanged image.
      if (verified.get(book) !== row.cover) await checkCover(row.cover);
      verified.set(row, row.cover);
      result.push(row);
    } catch (error) {
      throw new Error('第 ' + (index + 1) + ' 条记录有误，' + error.message);
    }
  }
  return result;
}

export async function parsePack(file, allowedIds) {
  if (!file?.size || file.size > MAX_PACK) throw new Error('请选择 80 MB 以内的 JSON 书库');
  const text = await file.text();
  let books;
  try {
    books = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    throw new Error('无法解析书库，请检查 JSON 格式');
  }
  if (allowedIds && books?.format === 'manga-night-library-2') {
    if (!Array.isArray(books.titles) || !books.titles.length) throw new Error('缺少书名表');
    const titleMap = {}, authorMap={};
    for (const entry of books.titles) {
      if (!entry || !ID.test(entry.id) || !allowedIds.has(entry.id) ||
          Object.hasOwn(titleMap, entry.id) || typeof entry.title !== 'string' ||
          !entry.title.trim() || entry.title.length > 2000) throw new Error('书名与当前书库不匹配');
      titleMap[entry.id] = entry.title.trim();
      if (entry.author !== undefined) {
        if (typeof entry.author !== 'string' || entry.author.length > 1000) throw new Error('无效的署名');
        authorMap[entry.id]=entry.author.trim();
      }
    }
    const covers = await checkBooks(books.covers);
    if (covers.some(row => titleMap[row.id] !== row.title)) throw new Error('封面与书名不一致');
    return { titleMap, authorMap, covers };
  }
  return checkBooks(books);
}

export function exportPack(books) {
  const blob = new Blob([JSON.stringify(books.map(bookFields))], { type: 'application/json' });
  if (blob.size > MAX_PACK) throw new Error('书库超过 80 MB，请分批导出');
  const link = document.createElement('a');
  link.download = 'hcomic.json';
  link.href = URL.createObjectURL(blob);
  try {
    link.click();
  } finally {
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
}

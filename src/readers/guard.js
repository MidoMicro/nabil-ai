// فحص نوع الملف وحجمه قبل المعالجة، وحدود قراءة الملفات المضغوطة (DOCX).
import JSZip from 'jszip';

export const LIMITS = {
  maxFileBytes: 30 * 1024 * 1024, // 30 MB لكل ملف
  maxZipEntries: 2000,
  maxEntryBytes: 60 * 1024 * 1024, // حجم أي جزء بعد فك الضغط
  maxTotalUncompressed: 200 * 1024 * 1024,
};

export class FileRejected extends Error {
  constructor(code, messageAr, messageEn) {
    super(messageEn);
    this.code = code;
    this.messageAr = messageAr;
  }
}

/** يحدد النوع من التوقيع الفعلي لا من الامتداد. */
export function sniffType(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (b.length >= 5 && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46 && b[4] === 0x2d) return 'pdf';
  if (b.length >= 4 && b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04) return 'zip';
  if (b.length >= 8 && b[0] === 0xd0 && b[1] === 0xcf && b[2] === 0x11 && b[3] === 0xe0) return 'ole'; // .doc قديم
  return 'unknown';
}

export function checkSize(byteLength) {
  if (byteLength === 0) throw new FileRejected('empty', 'الملف فارغ.', 'File is empty.');
  if (byteLength > LIMITS.maxFileBytes) {
    throw new FileRejected('too_large', `حجم الملف يتجاوز الحد المسموح (${LIMITS.maxFileBytes / 1024 / 1024} ميجابايت).`, 'File exceeds size limit.');
  }
}

/** يفتح DOCX بأمان: يتحقق من الحدود قبل فك أي جزء. */
export async function openDocxSafely(buf) {
  checkSize(buf.byteLength);
  const kind = sniffType(new Uint8Array(buf.slice(0, 8)));
  if (kind === 'ole') throw new FileRejected('legacy_doc', 'صيغة ‎.doc القديمة غير مدعومة. احفظ الملف بصيغة ‎.docx ثم ارفعه.', 'Legacy .doc not supported.');
  if (kind !== 'zip') throw new FileRejected('not_docx', 'الملف ليس مستند Word بصيغة DOCX.', 'Not a DOCX file.');
  let zip;
  try {
    zip = await JSZip.loadAsync(buf, { checkCRC32: false });
  } catch {
    throw new FileRejected('corrupt', 'تعذر فتح الملف؛ قد يكون تالفًا أو محميًا بكلمة مرور.', 'Cannot open file.');
  }
  const entries = Object.values(zip.files);
  if (entries.length > LIMITS.maxZipEntries) throw new FileRejected('zip_entries', 'الملف يحتوي عددًا غير معتاد من الأجزاء الداخلية، وأوقفت قراءته احتياطًا.', 'Too many zip entries.');
  let total = 0;
  for (const e of entries) {
    const size = e._data?.uncompressedSize ?? 0;
    if (size > LIMITS.maxEntryBytes) throw new FileRejected('zip_entry_size', 'جزء داخلي في الملف كبير بشكل غير معتاد، وأوقفت قراءته احتياطًا.', 'Zip entry too large.');
    total += size;
  }
  if (total > LIMITS.maxTotalUncompressed) throw new FileRejected('zip_total', 'حجم الملف بعد فك الضغط كبير بشكل غير معتاد، وأوقفت قراءته احتياطًا.', 'Zip bomb guard.');
  if (!zip.file('word/document.xml')) throw new FileRejected('not_docx', 'الملف مضغوط لكنه ليس مستند Word (لا يحتوي word/document.xml).', 'Missing word/document.xml');
  return zip;
}

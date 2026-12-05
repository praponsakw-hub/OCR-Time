const READING = 'date time meter value1 value2 editStatus qualityStatus ocrConf ocrRaw1 ocrRaw2 groundTruth1 groundTruth2 exactMatch1 charErrors1 cer1 exactMatch2 charErrors2 cer2 photoName photoUrl rowId truthSource anomaly'.split(' ');
const PAIR = 'id date shift meter firstMethod manualSeconds appSeconds recordId'.split(' ');
const REVIEW = 'rowId result note date'.split(' ');
const RESEARCH_TABLES = {
  readings: ['Readings', READING],
  timing: ['Timing', PAIR],
  reviews: ['Reviews', REVIEW]
};

function archiveResearch(book, categories) {
  if (!Array.isArray(categories) || !categories.length ||
      categories.some(category => !Object.prototype.hasOwnProperty.call(RESEARCH_TABLES, category))) {
    throw Error('เลือกประเภทข้อมูลทดลองให้ถูกต้อง');
  }
  const sources = [...new Set(categories)].map(category => {
    const [name, fields] = RESEARCH_TABLES[category];
    return { source: table(book, name, fields), archive: table(book, 'Archive_' + name, fields), fields };
  });
  const counts = {};
  for (const {source, archive, fields} of sources) {
    const count = source.getLastRow() - 1;
    if (count) {
      const endRow = archive.getLastRow() + count;
      if (endRow > archive.getMaxRows()) {
        archive.insertRowsAfter(archive.getMaxRows(), endRow - archive.getMaxRows());
      }
      const range = source.getRange(2, 1, count, fields.length);
      range.copyTo(archive.getRange(archive.getLastRow()+1, 1, count, fields.length));
      SpreadsheetApp.flush();
      range.clearContent();
    }
    counts[source.getName()] = count;
  }
  return counts;
}

function wasArchived(sheet, fields, obj, key) {
  const archive = sheet.getParent().getSheetByName('Archive_' + sheet.getName());
  const count = archive ? archive.getLastRow() - 1 : 0;
  if (!count || !obj[key]) return false;
  const matches = archive.getRange(2,fields.indexOf(key)+1,count,1)
    .createTextFinder(String(obj[key])).matchEntireCell(true).findAll();
  if (sheet.getName() !== 'Reviews') return matches.length > 0;
  return matches.some(match => archive.getRange(match.getRow(),fields.indexOf('date')+1).getDisplayValue() >= String(obj.date || ''));
}

// Run once from the spreadsheet's bound Apps Script editor.
function setupResearch() {
  const props = PropertiesService.getScriptProperties();
  const book = SpreadsheetApp.getActiveSpreadsheet();
  props.setProperty('book', book.getId());
  if (!props.getProperty('key')) props.setProperty('key', Utilities.getUuid());
  if (!props.getProperty('folder')) props.setProperty('folder', DriveApp.createFolder('KBS Research Photos').getId());
  table(book, 'Readings', READING);
  table(book, 'Timing', PAIR);
  table(book, 'Reviews', REVIEW);
  console.log('เติมท้าย URL /exec ด้วย ?key=' + props.getProperty('key'));
}

function table(book, name, fields) {
  const sheet = book.getSheetByName(name) || book.insertSheet(name);
  if (!sheet.getLastRow()) sheet.appendRow(fields);
  if (sheet.getRange(1, 1, 1, fields.length).getDisplayValues()[0].join('|') !== fields.join('|')) throw Error('หัวตารางไม่ตรง ' + name);
  return sheet;
}

function put(sheet, fields, obj, key) {
  if (!obj[key]) throw Error('ไม่มีรหัสรายการ');
  if (wasArchived(sheet, fields, obj, key)) return;
  const col = fields.indexOf(key) + 1;
  const count = sheet.getLastRow() - 1;
  const found = count && sheet.getRange(2,col,count,1).createTextFinder(String(obj[key])).matchEntireCell(true).findNext();
  const range = sheet.getRange(found ? found.getRow() : sheet.getLastRow()+1, 1, 1, fields.length);
  const old = found ? range.getDisplayValues()[0] : [];
  const values = fields.map((field,i) => {
    const value = obj[field] ?? old[i] ?? '';
    if (typeof value === 'number') return value;
    const text = typeof value === 'object' ? JSON.stringify(value) : String(value);
    return text.startsWith('=') ? "'" + text : text;
  });
  range.setNumberFormat('@').setValues([values]);
}

function doGet(e) { return respond(e, false); }
function doPost(e) { return respond(e, true); }
function respond(e, write) {
  let result;
  const lock = LockService.getScriptLock();
  try {
    const p = PropertiesService.getScriptProperties();
    if (!p.getProperty('key') || e.parameter.key !== p.getProperty('key')) throw Error('ตรวจสอบ key ในลิงก์');
    const book = SpreadsheetApp.openById(p.getProperty('book'));
    if (write) lock.waitLock(25000);
    const sheet = table(book, 'Readings', READING);
    if (!write) {
      const count = sheet.getLastRow()-1;
      const rows = count ? sheet.getRange(2,1,count,READING.length).getDisplayValues() : [];
      result = {status:'ok',sheet:'Readings',count,rows};
    } else {
      const data = JSON.parse(e.postData.contents);
      if (data.action === 'clearResearch') {
        const cleared = archiveResearch(book, data.categories);
        SpreadsheetApp.flush();
        result = {status:'ok',cleared};
      } else if (data.action === 'research') {
        const pairs = table(book,'Timing',PAIR), reviews = table(book,'Reviews',REVIEW);
        for (const pair of data.pairs) put(pairs,PAIR,pair,'id');
        for (const review of data.reviews) put(reviews,REVIEW,review,'rowId');
      } else if (data.action === 'review') {
        put(sheet,READING,{rowId:data.rowId,qualityStatus:data.qualityStatus},'rowId');
      } else {
        if (!data.rowId || !data.date || !data.meter) throw Error('ข้อมูลมิเตอร์ไม่ครบ');
        if (data.photoBase64) {
          const folder = DriveApp.getFolderById(p.getProperty('folder'));
          const name = String(data.rowId) + '.jpg';
          const files = folder.getFilesByName(name);
          const file = files.hasNext() ? files.next() : folder.createFile(Utilities.newBlob(Utilities.base64Decode(data.photoBase64),'image/jpeg',name));
          data.photoUrl = file.getUrl();
        }
        put(sheet,READING,data,'rowId');
      }
      SpreadsheetApp.flush();
      result = result || {status:'ok'};
    }
  } catch (err) { result = {status:'error',message:String(err.message)}; }
  finally { if (lock.hasLock()) lock.releaseLock(); }
  return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
}

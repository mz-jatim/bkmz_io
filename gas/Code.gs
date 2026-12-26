/**
 * BKMZ — API Google Apps Script
 * Data: Google Spreadsheet (dibuat otomatis: "BKMZ Database")
 * Foto: Google Drive folder "BKMZ Foto MZ" (dibuat otomatis)
 *
 * Cara pasang:
 * 1. script.google.com -> Proyek baru -> tempel seluruh file ini sebagai Code.gs
 * 2. Project Settings -> Script Properties -> tambah ADMIN_TOKEN = kata sandi pengelola
 * 3. Deploy -> New deployment -> Web app
 *    Execute as: Me | Who has access: Anyone
 * 4. Salin URL Web App (.../exec) ke public/config.js pada GAS_URL,
 *    dan ADMIN_TOKEN yang sama ke GAS_ADMIN_TOKEN.
 * Setiap mengubah kode ini: Deploy -> Manage deployments -> Edit -> New version.
 */
var MAJELIS_COLS = ['id','owner_key','name','region','address','wirid_days','wirid_time',
  'description','contact','iqomah_minutes','running_text','jumat_info','latitude','longitude',
  'pengurus','capacity_male','capacity_female','facilities','facility_note','panorama_url',
  'photo_url','photos','updated_at'];
var AGENDA_COLS = ['id','kind','title','date','time','place','description'];
var NDY_COLS = ['id','title','body'];
var SEBARAN_COLS = ['id','place','note'];
var JSON_COLS = { wirid_days:1, pengurus:1, facilities:1, photos:1 };
/* ID Spreadsheet & folder Drive BKMZ (boleh diganti, kosongkan untuk buat baru) */
var SPREADSHEET_ID_TETAP = '1JuLQg0j20SrHn98LkvgDvctyoNFG3Z7Kk8D0xYRa7Sk';
var PHOTO_FOLDER_ID_TETAP = '1d0-_xBA1B6lu1bQ-d7fS87QrRZCBfgxL';
/* Jalankan fungsi setup() ini SEKALI dari editor untuk membuat sheet
   majelis, agenda, ndy. Fungsi lain jangan dijalankan manual. */
function setup() {
  sheet('majelis', MAJELIS_COLS);
  sheet('agenda', AGENDA_COLS);
  sheet('ndy', NDY_COLS);
  sheet('sebaran', SEBARAN_COLS);
  photoFolder();
  Logger.log('Setup selesai. Sheet dan folder foto siap.');
}

function doGet() { return out({ ok:true, data:'BKMZ API aktif' }); }
function doPost(e) {
  try {
    var req = JSON.parse(e.postData.contents || '{}');
    var a = req.action;
    if (a === 'listMajelis') return out({ ok:true, data: readAll('majelis', MAJELIS_COLS) });
    if (a === 'saveMajelis') return out({ ok:true, data: saveMajelis(req.row || {}) });
    if (a === 'deleteMajelis') return out({ ok:true, data: deleteBy('majelis', MAJELIS_COLS, 'owner_key', req.ownerKey) });
    if (a === 'uploadPhoto') return out({ ok:true, data: uploadPhoto(req) });
    if (a === 'deletePhoto') return out({ ok:true, data: deletePhoto(req) });
    if (a === 'listAgenda') return out({ ok:true, data: readAll('agenda', AGENDA_COLS).reverse() });
    if (a === 'listSebaran') return out({ ok:true, data: readAll('sebaran', SEBARAN_COLS) });
    if (a === 'listNdy') return out({ ok:true, data: readAll('ndy', NDY_COLS) });
    if (a === 'addAgenda' || a === 'deleteAgenda' || a === 'updateNdy' || a === 'saveSebaran' || a === 'deleteSebaran') {
      checkAdmin(req);
      if (a === 'addAgenda') return out({ ok:true, data: insertRow('agenda', AGENDA_COLS, req.row || {}) });
      if (a === 'deleteAgenda') return out({ ok:true, data: deleteBy('agenda', AGENDA_COLS, 'id', req.id) });
      if (a === 'deleteSebaran') return out({ ok:true, data: deleteBy('sebaran', SEBARAN_COLS, 'id', req.id) });
      if (a === 'saveSebaran') { var sr = req.row || {};
        if (sr.id) { var si = findRowIndex('sebaran', SEBARAN_COLS, 'id', sr.id);
          if (si > 0) { writeRow('sebaran', SEBARAN_COLS, si, sr); return out({ ok:true, data: sr }); } }
        sr.id = null; return out({ ok:true, data: insertRow('sebaran', SEBARAN_COLS, sr) }); }
      return out({ ok:true, data: upsertBy('ndy', NDY_COLS, 'id', req.row || {}) });
    }
    return out({ ok:false, error:'Action tidak dikenal: ' + a });
  } catch (err) {
    return out({ ok:false, error:String(err && err.message || err) });
  }
}
function out(o) {
  return ContentService.createTextOutput(JSON.stringify(o))
    .setMimeType(ContentService.MimeType.JSON);
}
function checkAdmin(req) {
  var token = PropertiesService.getScriptProperties().getProperty('ADMIN_TOKEN') || '';
  if (token && req.adminToken !== token) throw new Error('Token pengelola salah. Periksa GAS_ADMIN_TOKEN di config.js.');
}
/* ---------- Spreadsheet ---------- */
function db() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('SPREADSHEET_ID') || SPREADSHEET_ID_TETAP;
  var ss = id ? SpreadsheetApp.openById(id) : SpreadsheetApp.create('BKMZ Database');
  if (!id) props.setProperty('SPREADSHEET_ID', ss.getId());
  return ss;
}
function sheet(name, cols) {
  var ss = db(), sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.appendRow(cols);
    sh.setFrozenRows(1);
    if (name === 'ndy') {
      var seed = [
        [1,'Bahagia mematuhi Allah Swt','Ingat mati dan setia pada kebenaran.'],
        [2,'Bersyukur, rendah hati dan sederhana','Mensyukuri nikmat Allah dengan hati yang rendah dan hidup yang sederhana.'],
        [3,'Patuh pemimpin dan taat peraturan','Taat kepada pemimpin dan menaati peraturan yang berlaku.'],
        [4,'Cinta ilmu dan suka diskusi','Gemar menuntut ilmu dan berdiskusi untuk menambah pemahaman.'],
        [5,'Suka membantu, melayani dan memudahkan orang lain','Hadir untuk membantu, melayani, dan memudahkan urusan sesama.'],
        [6,'Responsif, solutif dan tidak pemarah','Cepat tanggap, mencari jalan keluar, dan menjaga emosi.'],
        [7,'Pembersih, bersih diri dan bersih lingkungan','Menjaga kebersihan diri dan lingkungan sekitar.']];
      sh.getRange(2,1,seed.length,3).setValues(seed);
    }
  }
  return sh;
}
function cellOut(col, v) {
  if (JSON_COLS[col]) { try { return JSON.parse(v || '[]'); } catch (e) { return []; } }
  return v === '' ? null : v;
}
function cellIn(col, v) {
  if (JSON_COLS[col]) return JSON.stringify(v || []);
  return v == null ? '' : v;
}
function readAll(name, cols) {
  var sh = sheet(name, cols), values = sh.getDataRange().getValues(), rows = [];
  for (var i = 1; i < values.length; i++) {
    if (values[i][0] === '' ) continue;
    var row = {};
    cols.forEach(function (c, j) { row[c] = cellOut(c, values[i][j]); });
    rows.push(row);
  }
  return rows;
}
function findRowIndex(name, cols, key, val) {
  var sh = sheet(name, cols), values = sh.getDataRange().getValues(), ki = cols.indexOf(key);
  for (var i = 1; i < values.length; i++) {
    if (String(values[i][ki]) === String(val)) return i + 1; // nomor baris sheet
  }
  return -1;
}
function writeRow(name, cols, rowIndex, row) {
  var sh = sheet(name, cols);
  sh.getRange(rowIndex, 1, 1, cols.length)
    .setValues([cols.map(function (c) { return cellIn(c, row[c]); })]);
}
function nextId(name, cols) {
  var rows = readAll(name, cols), max = 0;
  rows.forEach(function (r) { if (Number(r.id) > max) max = Number(r.id); });
  return max + 1;
}
function insertRow(name, cols, row) {
  row.id = nextId(name, cols);
  sheet(name, cols).appendRow(cols.map(function (c) { return cellIn(c, row[c]); }));
  return row;
}
function upsertBy(name, cols, key, row) {
  var idx = findRowIndex(name, cols, key, row[key]);
  if (idx > 0) writeRow(name, cols, idx, row); else insertRow(name, cols, row);
  return row;
}
function deleteBy(name, cols, key, val) {
  var idx = findRowIndex(name, cols, key, val);
  if (idx > 0) sheet(name, cols).deleteRow(idx);
  return { ok:true };
}
function majelisByOwner(ownerKey) {
  var rows = readAll('majelis', MAJELIS_COLS);
  for (var i = 0; i < rows.length; i++) if (rows[i].owner_key === ownerKey) return rows[i];
  return null;
}
function saveMajelis(row) {
  if (!row.owner_key) throw new Error('owner_key kosong.');
  var old = majelisByOwner(row.owner_key);
  row.id = old ? old.id : nextId('majelis', MAJELIS_COLS);
  row.photo_url = old ? (old.photo_url || '') : '';
  row.photos = old ? (old.photos || []) : [];
  row.updated_at = new Date().toISOString();
  var idx = findRowIndex('majelis', MAJELIS_COLS, 'owner_key', row.owner_key);
  if (idx > 0) writeRow('majelis', MAJELIS_COLS, idx, row);
  else sheet('majelis', MAJELIS_COLS).appendRow(MAJELIS_COLS.map(function (c) { return cellIn(c, row[c]); }));
  return majelisByOwner(row.owner_key);
}
/* ---------- Foto ke Google Drive ---------- */
function photoFolder() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('PHOTO_FOLDER_ID') || PHOTO_FOLDER_ID_TETAP;
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) {} }
  var folder = DriveApp.createFolder('BKMZ Foto MZ');
  props.setProperty('PHOTO_FOLDER_ID', folder.getId());
  return folder;
}
function uploadPhoto(req) {
  var mine = majelisByOwner(req.ownerKey);
  if (!mine) throw new Error('Simpan profil MZ dulu sebelum upload foto.');
  var m = /^data:([^;]+);base64,(.+)$/.exec(req.dataUrl || '');
  if (!m) throw new Error('Data foto tidak terbaca.');
  var ext = m[1] === 'image/png' ? 'png' : m[1] === 'image/webp' ? 'webp' : 'jpg';
  var blob = Utilities.newBlob(Utilities.base64Decode(m[2]), m[1],
    'mz-' + mine.id + '-' + Date.now() + '.' + ext);
  var file = photoFolder().createFile(blob);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  var url = 'https://drive.google.com/thumbnail?id=' + file.getId() + '&sz=w1200';
  if (req.purpose === 'pengurus') {
    mine.pengurus = (mine.pengurus || []).map(function (x) {
      if (x.name === req.pengurusName) x.photoUrl = url; return x; });
  } else {
    var photos = mine.photos || [];
    photos.push({ id: Date.now(), caption: req.caption || '', url: url, fileId: file.getId() });
    mine.photos = photos;
    if (req.asProfile) mine.photo_url = url;
  }
  var idx = findRowIndex('majelis', MAJELIS_COLS, 'owner_key', req.ownerKey);
  writeRow('majelis', MAJELIS_COLS, idx, mine);
  return majelisByOwner(req.ownerKey);
}
function deletePhoto(req) {
  var mine = majelisByOwner(req.ownerKey);
  if (!mine) throw new Error('Mikroweb MZ Anda belum ada.');
  var gone = null;
  mine.photos = (mine.photos || []).filter(function (p) {
    if (Number(p.id) === Number(req.photoId)) { gone = p; return false; }
    return true;
  });
  if (gone && gone.fileId) { try { DriveApp.getFileById(gone.fileId).setTrashed(true); } catch (e) {} }
  if (gone && mine.photo_url === gone.url) mine.photo_url = mine.photos.length ? mine.photos[0].url : '';
  var idx = findRowIndex('majelis', MAJELIS_COLS, 'owner_key', req.ownerKey);
  writeRow('majelis', MAJELIS_COLS, idx, mine);
  return majelisByOwner(req.ownerKey);
}

/**
 * EMPLOYEE EXIT FORM - 2026  (Google Apps Script Web App)
 * Files: Code.gs + Index.html
 * Ye script alag (standalone) hai. Master sheet ko sirf PADHTA hai. Likhta sirf apne
 * banaye hue RESPONSE_TAB me hai, baaki kisi tab me kuch nahi badalta.
 * Yahi Web App link Android app (APK) ka server bhi hai.
 */

// ===================== SETTINGS (sirf yahan badlav karein) =====================
const CONFIG = {
  // Master sheet jisme employee data hai
  MASTER_SPREADSHEET_ID: '19E2QbXXogSRJEmGXxPe25DTZ7kKTocFFqMCpxeAQBJk',
  MASTER_TAB: 'Resources Exc SD',
  EMPLOYEE_COLUMN: 'L',
  EMAIL_COLUMN: 'O',

  // Submission kahan save ho. ID khali '' = master spreadsheet me hi naya tab
  RESPONSE_SPREADSHEET_ID: '',
  RESPONSE_TAB: 'Exit Form Responses',

  // Submit hone par kis team ko mail jaye. Kai email comma se: 'hr@x.in,it@x.in'
  // Khali '' = koi mail nahi jayega
  TEAM_EMAILS: '',

  FORM_TITLE: 'EMPLOYEE EXIT FORM - 2026',
  DIVISIONS: ['CATTLE', 'PET']
};
// ===============================================================================

const OTP_VALID_SECONDS = 10 * 60;
const OTP_RESEND_SECONDS = 60;
const OTP_MAX_PER_HOUR = 5;
const MAX_WRONG_TRIES = 5;
const MAX_DEVICES = 5;           // ek email kitne phone/browser me login reh sakti hai
const HISTORY_LIMIT = 500;
var MEMO_ = {};
const REFRESH_MINUTES = 10;      // employee list itni der me apne aap taaza hoti hai
const RESPONSE_HEADERS = ['Timestamp', 'Email', 'Resignation Date', 'Employee', 'Division', 'Reason of Exit'];

/** Deploy karne se pehle ise EK BAAR Run karein (permission + checking + speed). */
function setup() {
  getSecret_();
  const emails = Object.keys(refreshIndex_()).length;
  getResponseSheet_();
  // List pehle se taiyar rakhne wala timer. Purana hata kar ek hi rakhta hai.
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'warmUp') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('warmUp').timeBased().everyMinutes(REFRESH_MINUTES).create();
  console.log('Setup OK. Email ID mile: ' + emails + ' | Submission tab: ' + CONFIG.RESPONSE_TAB +
    ' | Mail quota baki: ' + MailApp.getRemainingDailyQuota());
  if (!emails) console.warn('Column ' + CONFIG.EMAIL_COLUMN + ' me koi email nahi mila.');
}

/** Timer ise chalata hai. Kuch lautata nahi, taki list bahar se na dikhe. */
function warmUp() {
  refreshIndex_();
}

/** App khulte hi chalta hai, taki login ke waqt server taiyar mile. */
function ping() {
  try { getIndex_(); } catch (e) { console.error(e.message); }
  return 'employee-exit';
}

function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle(CONFIG.FORM_TITLE)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/** Android app isi se baat karta hai. Sirf neeche likhe function hi bahar se chal sakte hain. */
function doPost(e) {
  const api = {
    ping: ping,
    checkEmail: checkEmail, requestOtp: requestOtp, verifyOtp: verifyOtp,
    createPassword: createPassword, login: login, logout: logout, home: home, submitForm: submitForm
  };
  let out;
  try {
    const req = JSON.parse(e.postData.contents);
    if (!Object.prototype.hasOwnProperty.call(api, req.fn)) throw new Error('Unknown request.');
    const result = api[req.fn].apply(null, Array.isArray(req.args) ? req.args : []);
    out = { ok: true, result: result === undefined ? null : result };
  } catch (err) {
    out = { ok: false, error: err.message };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

// ------------------------------- LOGIN -----------------------------------------

/** Step 1: email check. Password bana hai to password mango, nahi to OTP bhejo. */
function checkEmail(email) {
  email = requireListedEmail_(email);
  if (getUser_(email)) return { next: 'password', email: email };
  return sendOtp_(email);
}

/** Forgot password / Resend OTP */
function requestOtp(email) {
  return sendOtp_(requireListedEmail_(email));
}

function verifyOtp(email, otp) {
  email = cleanEmail_(email);
  otp = String(otp || '').trim();
  return withLock_(function () {
    const cache = CacheService.getScriptCache();
    const key = 'OTP_' + email;
    const rec = JSON.parse(cache.get(key) || 'null');
    if (!rec || rec.expires < Date.now()) throw new Error('OTP has expired. Please request a new OTP.');
    if (hash_('otp|' + email + '|' + otp) !== rec.hash) {
      rec.tries++;
      if (rec.tries >= MAX_WRONG_TRIES) {
        cache.remove(key);
        throw new Error('Too many wrong attempts. Please request a new OTP.');
      }
      cache.put(key, JSON.stringify(rec), Math.max(1, Math.ceil((rec.expires - Date.now()) / 1000)));
      throw new Error('Incorrect OTP. ' + (MAX_WRONG_TRIES - rec.tries) + ' attempt(s) left.');
    }
    cache.remove(key);
    const token = newToken_();
    cache.put('RESET_' + token, email, OTP_VALID_SECONDS);
    return { resetToken: token };
  });
}

function createPassword(resetToken, password) {
  password = String(password || '');
  if (!/^\d{4}$/.test(password)) throw new Error('Password must be exactly 4 digits.');
  const cache = CacheService.getScriptCache();
  const key = 'RESET_' + String(resetToken || '');
  const email = cache.get(key);
  if (!email) throw new Error('Time expired. Please verify OTP again.');
  withLock_(function () {
    const salt = newToken_();
    const old = getUser_(email) || {};
    // Naya password bante hi purane sabhi phone logout ho jate hain
    saveUser_(email, { salt: salt, hash: hash_('pw|' + salt + '|' + password), fails: 0, sessions: [], reqs: old.reqs || [] });
  });
  cache.remove(key);
  return startSession_(email);
}

function login(email, password) {
  email = requireListedEmail_(email);
  withLock_(function () {
    const user = getUser_(email);
    if (!user) throw new Error('Password is not created yet. Please verify your email first.');
    if (user.fails >= MAX_WRONG_TRIES) {
      throw new Error('Account locked. Please use "Forgot password" to set a new password.');
    }
    if (hash_('pw|' + user.salt + '|' + String(password || '')) !== user.hash) {
      user.fails++;
      saveUser_(email, user);
      const left = MAX_WRONG_TRIES - user.fails;
      throw new Error(left > 0
        ? 'Incorrect password. ' + left + ' attempt(s) left.'
        : 'Account locked. Please use "Forgot password" to set a new password.');
    }
    if (user.fails) { user.fails = 0; saveUser_(email, user); }
  });
  return startSession_(email);
}

/** Login tab tak chalta hai jab tak user Logout na kare ya password na badle. */
function startSession_(email) {
  const employees = employeesFor_(email);
  const token = newToken_() + newToken_() + '.' + email;
  withLock_(function () {
    const user = getUser_(email);
    user.sessions = (user.sessions || []).concat(hash_('ses|' + token)).slice(-MAX_DEVICES);
    saveUser_(email, user);
  });
  return {
    token: token, email: email, employees: employees,
    divisions: CONFIG.DIVISIONS, notifiesTeam: !!CONFIG.TEAM_EMAILS
  };
}

function requireSession_(token) {
  token = String(token || '');
  const email = token.slice(token.indexOf('.') + 1);
  const user = token.indexOf('.') > 0 && getUser_(email);
  if (!user || (user.sessions || []).indexOf(hash_('ses|' + token)) === -1) throw new Error('SESSION_EXPIRED');
  // Email master sheet se hat gayi to login bhi band
  if (!has_(getIndex_(), email)) throw new Error('SESSION_EXPIRED');
  return email;
}

function logout(token) {
  token = String(token || '');
  const email = token.slice(token.indexOf('.') + 1);
  withLock_(function () {
    const user = token.indexOf('.') > 0 && getUser_(email);
    if (!user || !user.sessions) return;
    user.sessions = user.sessions.filter(function (h) { return h !== hash_('ses|' + token); });
    saveUser_(email, user);
  });
}

/** Home screen: taaza employee list aur is user ki apni purani entries. */
function home(token) {
  const email = requireSession_(token);
  return {
    email: email, employees: employeesFor_(email), divisions: CONFIG.DIVISIONS,
    notifiesTeam: !!CONFIG.TEAM_EMAILS, history: historyFor_(email)
  };
}

// ------------------------------- FORM ------------------------------------------

function submitForm(token, data) {
  const email = requireSession_(token);
  data = data || {};

  const date = String(data.resignationDate || '');
  const employee = String(data.employee || '').trim();
  const division = String(data.division || '');
  const reason = String(data.reason || '').trim().slice(0, 2000);

  if (!isRealDate_(date)) throw new Error('Please select a valid resignation date.');
  if (employeesFor_(email).indexOf(employee) === -1) throw new Error('Please select an employee from the list.');
  if (CONFIG.DIVISIONS.indexOf(division) === -1) throw new Error('Please select a division.');

  // Network tootne par dubara bhejne se entry do baar na ho
  const requestId = String(data.requestId || newToken_()).slice(0, 40);
  const isNew = withLock_(function () {
    const user = getUser_(email);
    const done = user.reqs || [];
    if (done.indexOf(requestId) !== -1) return false;
    const sheet = getResponseSheet_();
    const tz = sheet.getParent().getSpreadsheetTimeZone();
    sheet.appendRow([new Date(), email, Utilities.parseDate(date, tz, 'yyyy-MM-dd'),
      safeText_(employee), division, safeText_(reason)]);
    SpreadsheetApp.flush();
    user.reqs = done.concat(requestId).slice(-40);
    saveUser_(email, user);
    return true;
  });
  if (!isNew) return { ok: true, mailFailed: false };

  let mailFailed = false;
  if (CONFIG.TEAM_EMAILS) {
    try {
      MailApp.sendEmail({
        to: CONFIG.TEAM_EMAILS,
        replyTo: email,
        subject: 'Employee Exit - ' + employee + ' (' + division + ')',
        body: 'Employee exit details:\n\n' +
          'Employee: ' + employee + '\n' +
          'Division: ' + division + '\n' +
          'Resignation Date: ' + date.split('-').reverse().join('/') + '\n' +
          'Reason of Exit: ' + (reason || '-') + '\n' +
          'Submitted by: ' + email + '\n\n' +
          'Please update your records accordingly.'
      });
    } catch (e) {
      mailFailed = true;
      console.error('Team mail failed: ' + e.message);
    }
  }
  return { ok: true, mailFailed: mailFailed };
}

// ------------------------------- HELPERS ---------------------------------------

function sendOtp_(email) {
  const cache = CacheService.getScriptCache();
  const key = 'OTP_' + email;
  const countKey = 'OTPCOUNT_' + email;
  const otp = String(parseInt(Utilities.getUuid().replace(/-/g, '').slice(0, 12), 16) % 1000000).padStart(6, '0');
  const hash = hash_('otp|' + email + '|' + otp);

  const wait = withLock_(function () {
    const now = Date.now();
    const old = JSON.parse(cache.get(key) || 'null');
    if (old && now - old.sent < OTP_RESEND_SECONDS * 1000) {
      return Math.ceil(OTP_RESEND_SECONDS - (now - old.sent) / 1000);
    }
    const sent = JSON.parse(cache.get(countKey) || '[]')
      .filter(function (t) { return now - t < 3600 * 1000; });
    if (sent.length >= OTP_MAX_PER_HOUR) throw new Error('Too many OTP requests. Please try again after 1 hour.');
    sent.push(now);
    cache.put(key, JSON.stringify({ hash: hash, tries: 0, sent: now, expires: now + OTP_VALID_SECONDS * 1000 }), OTP_VALID_SECONDS);
    cache.put(countKey, JSON.stringify(sent), 3600);
    return 0;
  });
  if (wait) return { next: 'otp', email: email, wait: wait };

  // Mail lock ke bahar jata hai, taki ek user ki mail se doosre na rukein
  try {
    MailApp.sendEmail({
      to: email,
      name: 'Employee Exit Form',
      subject: 'Your OTP for Employee Exit Form',
      body: 'Your OTP is ' + otp + '\n\nIt is valid for 10 minutes. Do not share it with anyone.'
    });
  } catch (e) {
    cache.remove(key);
    console.error('OTP mail failed: ' + e.message);
    throw new Error('OTP mail could not be sent. Please try again later.');
  }
  return { next: 'otp', email: email, wait: OTP_RESEND_SECONDS };
}

function historyFor_(email) {
  const sheet = getResponseSheet_();
  const last = sheet.getLastRow();
  if (last < 2) return [];
  const tz = sheet.getParent().getSpreadsheetTimeZone();
  const day = function (v) { return v instanceof Date ? Utilities.formatDate(v, tz, 'yyyy-MM-dd') : String(v); };
  return sheet.getRange(2, 1, last - 1, RESPONSE_HEADERS.length).getValues()
    .filter(function (r) { return cleanEmail_(r[1]) === email; })
    .slice(-HISTORY_LIMIT).reverse()
    .map(function (r) {
      return {
        at: r[0] instanceof Date ? r[0].getTime() : 0, date: day(r[2]),
        employee: String(r[3]), division: String(r[4]), reason: String(r[5])
      };
    });
}

function cleanEmail_(email) {
  return String(email || '').trim().toLowerCase();
}

function requireListedEmail_(email) {
  email = cleanEmail_(email);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Please enter a valid email ID.');
  // List me na mile to ek baar seedha sheet se dekho (abhi abhi jodi gayi email ke liye)
  if (!has_(getIndex_(), email) && !has_(refreshIndex_(), email)) throw new Error('This email ID is not registered. Please contact HR.');
  return email;
}

function employeesFor_(email) {
  const index = getIndex_();
  return has_(index, email) ? index[email] : [];
}

function has_(obj, key) {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

/** { email: [employees] } - cache se, warna sheet se */
function getIndex_() {
  if (MEMO_.index) return MEMO_.index;   // ek request me ek hi baar padho
  const cache = CacheService.getScriptCache();
  const parts = Number(cache.get('IDX_N') || 0);
  if (parts) {
    const keys = [];
    for (let i = 0; i < parts; i++) keys.push('IDX_' + i);
    const got = cache.getAll(keys);
    if (keys.every(function (k) { return got[k]; })) {
      try {
        const bytes = Utilities.base64Decode(keys.map(function (k) { return got[k]; }).join(''));
        MEMO_.index = JSON.parse(Utilities.ungzip(Utilities.newBlob(bytes, 'application/x-gzip')).getDataAsString());
        return MEMO_.index;
      } catch (e) { console.warn('Cache reload: ' + e.message); }
    }
  }
  return refreshIndex_();
}

/** Master sheet ko ek hi baar me padh kar list cache me rakhta hai. Sheet me kuch likhta nahi. */
function refreshIndex_() {
  const index = {};
  readMaster_().forEach(function (r) {
    r.emails.forEach(function (m) {
      if (!has_(index, m)) index[m] = [];
      if (r.employee) index[m].push(r.employee);
    });
  });
  Object.keys(index).forEach(function (m) {
    index[m] = Array.from(new Set(index[m])).sort(function (a, b) { return a.localeCompare(b); });
  });
  const text = Utilities.base64Encode(Utilities.gzip(Utilities.newBlob(JSON.stringify(index))).getBytes());
  const values = {};
  let n = 0;
  for (let i = 0; i < text.length; i += 90000) values['IDX_' + n++] = text.slice(i, i + 90000);
  values.IDX_N = String(n);
  CacheService.getScriptCache().putAll(values, (REFRESH_MINUTES * 2 + 5) * 60);
  MEMO_.index = index;
  return index;
}

/** Sirf padhta hai. */
function readMaster_() {
  const ss = SpreadsheetApp.openById(CONFIG.MASTER_SPREADSHEET_ID);
  const want = CONFIG.MASTER_TAB.trim().toLowerCase();
  const sheet = ss.getSheetByName(CONFIG.MASTER_TAB) ||
    ss.getSheets().filter(function (s) { return s.getName().trim().toLowerCase() === want; })[0];
  if (!sheet) throw new Error('Tab "' + CONFIG.MASTER_TAB + '" not found in master sheet.');
  const last = sheet.getLastRow();
  if (last < 2) return [];
  const a = colNumber_(CONFIG.EMPLOYEE_COLUMN), b = colNumber_(CONFIG.EMAIL_COLUMN), first = Math.min(a, b);
  return sheet.getRange(2, first, last - 1, Math.abs(a - b) + 1).getDisplayValues().map(function (row) {
    return {
      employee: row[a - first].trim(),
      emails: row[b - first].toLowerCase().split(/[\s,;]+/).filter(function (m) { return m.indexOf('@') > 0; })
    };
  });
}

function colNumber_(letters) {
  return letters.toUpperCase().split('').reduce(function (n, c) { return n * 26 + c.charCodeAt(0) - 64; }, 0);
}

/**
 * Sirf hamara apna tab lautata hai. Tab na ho to sabse aakhir me naya banata hai.
 * Isi naam ka koi aur tab pehle se ho to use chhuta nahi, error deta hai.
 */
function getResponseSheet_() {
  const props = PropertiesService.getScriptProperties();
  const ssId = CONFIG.RESPONSE_SPREADSHEET_ID || CONFIG.MASTER_SPREADSHEET_ID;
  const ss = SpreadsheetApp.openById(ssId);
  let sheet = ss.getSheetByName(CONFIG.RESPONSE_TAB);
  if (sheet) {
    const mine = ssId + '|' + sheet.getSheetId();
    if (props.getProperty('RESPONSE_SHEET') === mine) return sheet;
    const head = sheet.getRange(1, 1, 1, RESPONSE_HEADERS.length).getDisplayValues()[0];
    if (head.join('|') !== RESPONSE_HEADERS.join('|')) {
      throw new Error('Tab "' + CONFIG.RESPONSE_TAB + '" already has other data. Please set a different RESPONSE_TAB name.');
    }
    props.setProperty('RESPONSE_SHEET', mine);
    return sheet;
  }
  sheet = ss.insertSheet(CONFIG.RESPONSE_TAB, ss.getSheets().length);
  sheet.appendRow(RESPONSE_HEADERS);
  sheet.getRange('A1:F1').setFontWeight('bold').setBackground('#4caf50').setFontColor('#ffffff');
  sheet.getRange('A2:A').setNumberFormat('dd/mm/yyyy hh:mm:ss');
  sheet.getRange('C2:C').setNumberFormat('dd/mm/yyyy');
  sheet.setFrozenRows(1);
  props.setProperty('RESPONSE_SHEET', ssId + '|' + sheet.getSheetId());
  return sheet;
}

function getUser_(email) {
  return JSON.parse(PropertiesService.getScriptProperties().getProperty('USER_' + email) || 'null');
}

function saveUser_(email, user) {
  PropertiesService.getScriptProperties().setProperty('USER_' + email, JSON.stringify(user));
}

function getSecret_() {
  if (MEMO_.secret) return MEMO_.secret;
  const props = PropertiesService.getScriptProperties();
  let s = props.getProperty('SECRET');
  if (!s) { s = newToken_() + newToken_(); props.setProperty('SECRET', s); }
  MEMO_.secret = s;
  return s;
}

function hash_(text) {
  return Utilities.base64Encode(Utilities.computeHmacSha256Signature(text, getSecret_()));
}

function newToken_() {
  return Utilities.getUuid().replace(/-/g, '');
}

function isRealDate_(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return +m[1] >= 2000 && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}

/** Text ko sheet me formula banne se rokta hai */
function safeText_(s) {
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

function withLock_(fn) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) throw new Error('Server is busy. Please try again.');
  try { return fn(); } finally { lock.releaseLock(); }
}
